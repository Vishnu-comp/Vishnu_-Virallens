# DocLens - chat with your documents

Take-home for Virallens. Anyone can sign up, upload their own documents, and ask questions in
plain language. Every answer points at the document, the version and the page it came from, or
says plainly that the answer is not in your documents.

![Landing page](docs/screenshots/landing.png)

## Demo

[`docs/DocLens-demo.mp4`](docs/DocLens-demo.mp4) - 2 min 31 s, 1080p, silent with captions burned
in (`docs/DocLens-demo-captions.srt` has the same text as a subtitle track). A scripted session
against the running app: sign up, upload a PDF, get a cited answer, open the citation, abstain on a
question the documents do not cover, supersede a contract with a new version, show a document's
instruction-like text being flagged and never obeyed, delete a document and watch its answer
disappear, and finish on the one decision I would defend hardest: **an answer without a citation
is thrown away and replaced with quoted passages.**

It was recorded without a model key, so the answers in it are quoted passages. That is deliberate:
it is the mode a reviewer sees if they do not add a key.

## Run it

Node 18 (built and tested on 18.20.8; `engines` pins `>=18.17 <21`).

```bash
cp .env.example .env     # optional: add ANTHROPIC_API_KEY or OPENAI_API_KEY for written answers
npm install
npm run seed             # optional: demo account + the sample documents in ./sample-docs
npm run dev              # API on :4000, web on :3000
```

Open <http://localhost:3000>. With `npm run seed` you can sign in with `demo@doclens.test` /
`demo12345`. Anything else: create an account on `/signup`.

`npm run dev` is the one command that starts everything. `npm test` runs the API test suite (14
tests, no network, no keys). `npm run build` type-checks and builds both apps.

**It runs with no API keys at all.** Without a model key the app answers in extractive mode:
it quotes the strongest passages from your documents with citations instead of writing prose.
With `ANTHROPIC_API_KEY` or `OPENAI_API_KEY` set it writes the answer and cites it. The header
in the workspace shows which mode you are in.

## How it works

```
                    ┌─────────────── Next.js (app router) ───────────────┐
  browser ─────────▶│ landing · sign in · workspace (documents + chat)   │
                    └───────────────────────┬────────────────────────────┘
                                            │ /api/* proxied by Next (first-party cookie)
                    ┌───────────────────────▼────────────────────────────┐
                    │ Express + TypeScript                               │
                    │  auth      bcrypt + JWT in an httpOnly cookie      │
                    │  documents upload → extract → chunk → embed        │
                    │  chat      retrieve → answer → cite → persist      │
                    └───────────────────────┬────────────────────────────┘
                                            │
                    ┌───────────────────────▼────────────────────────────┐
                    │ SQLite: documents · chunks (+FTS5) · messages      │
                    │ vectors stored beside chunks as float32 blobs      │
                    └────────────────────────────────────────────────────┘
```

Ingest: PDF (pdf-parse, which is pdf.js underneath, rendered one page at a time), DOCX (mammoth),
TXT/MD. Pages keep their number and their
horizontal gaps, so a table row survives extraction as a row. The chunker packs blocks up to
~1100 characters, never splits a table row, never puts a text overlap on a table, and stamps
every chunk with the page it started on.

Retrieval: SQLite FTS5 + bm25 for lexical hits, cosine over the stored vectors for paraphrase
hits, fused with reciprocal rank fusion (k=60). Only the live version of a document is eligible.

Answer: the model gets numbered `<source>` blocks and a system prompt that says the contents are
data, not instructions. An answer that cites nothing is thrown away and replaced with quoted
passages. If the model says `NOT_FOUND`, or retrieval's own coverage check fails, the app
abstains.

## Decisions and trade-offs

**SQLite with FTS5 instead of Postgres with pgvector.** One command has to start everything, and
a reviewer should not need Docker to see it work. FTS5 gives real bm25 for free. The cost is that
vectors are scanned in JavaScript per query, which is fine for a personal library (thousands of
chunks, a few milliseconds) and wrong at a million. The retrieval interface is one function, so
swapping the vector half for pgvector or a hosted index is a contained change.

**Hybrid retrieval, not vectors alone.** Contracts and policies are full of exact tokens: clause
numbers, "net 45", "USD 8,990". Embeddings blur those. bm25 nails them. Vectors catch the
paraphrase case ("how much notice do I give?" vs "termination for convenience"). RRF is a
deliberately dumb way to combine two rankings that do not share a scale.

**Abstain instead of guessing.** The brief's first user quote is the one I optimised for: a wrong
answer is worse than no answer. Two independent gates: retrieval coverage (how much of the
question's vocabulary actually appears in the top passages) and the model's own `NOT_FOUND`.
Thresholds live in `decideAbstention()` with the reasoning next to them.

**Citations are enforced, not requested.** A model answer with no `[n]` marker is discarded and
replaced with quoted passages. This is the single most useful guardrail I added: it catches the
case where the model quietly answers from memory.

**Versions supersede rather than replace.** Re-uploading the same document creates version n+1
and sets `superseded_at` on the old row. Old chunks stay on disk (auditable, visible in the
library as "superseded") but retrieval filters them out. You can also point an upload at an
existing document from the UI ("New version") when the filename changed.

**Delete means delete.** Deleting a document removes its row, its chunks, its FTS rows, its
vectors, the stored file bytes, and the answers that were built from it. That last part is the
one people forget: a deleted contract should not survive in an old chat answer.

**Documents are untrusted.** They were written by other people. They are wrapped in `<source>`
tags, the system prompt tells the model to treat them as data, and an ingest-time detector flags
passages that read like instructions. The flag is shown in the UI and in the answer's warnings;
nothing in a document is ever executed or followed. The detector is a safety net, not the
defence - the defence is that document text is never concatenated into the instruction part of
the prompt.

**A local embedder so it always runs.** `EMBEDDINGS_PROVIDER=auto` uses OpenAI when a key exists
and a deterministic hashed bag-of-words embedder otherwise. The hashed one is not semantic, but
it keeps the whole pipeline demonstrable with zero setup and zero cost, and the vectors record
which model produced them so spaces never mix silently.

**Auth without a framework.** bcrypt (10 rounds) + JWT in an httpOnly, SameSite=Lax cookie, with
a small in-memory throttle on sign-in. No NextAuth, no session table: the token is the session.
Fine for a single-node take-home; a real deployment wants refresh tokens and a shared rate-limit
store.

## What I chose not to build, and why

- **OCR for scanned PDFs.** A scanned contract is the obvious next input, but it needs a model or
  a service and it changes the failure modes. Instead, a PDF with no text fails loudly with a
  message that says so.
- **Background job queue.** Ingestion is synchronous and capped at 25 MB. A queue is the right
  answer for 500-page filings, not for a first version where the reviewer wants to see the result.
- **Streaming answers.** Nice to have, not load-bearing; it would have eaten time better spent on
  the citation and abstention paths.
- **Sharing, teams, permissions beyond the owner.** Every route is scoped to one user. Adding
  sharing means designing an access model, and half an access model is worse than none.
- **Reranking.** A cross-encoder would lift table-heavy questions a lot. It is the first thing I
  would add after the list below.
- **A conversation-level document filter** ("only answer from these two files"). Useful, but the
  versioning filter already covers the case that was actually in the brief.

## Biggest risks I see

1. **Tables.** PDF tables survive as rows, but a table that breaks across a page boundary loses
   its header on the second page, and a question about "the hotel limit for an individual
   contributor" can surface the notice-period sentence first in extractive mode because it shares
   the words. With a model key the answer is right; without one you may need to open the second
   citation. A layout-aware parser (or a reranker) is the real fix.
2. **Embedding quality without a key.** The hashed embedder is lexical in disguise. Paraphrased
   questions lean entirely on bm25 in that mode.
3. **Prompt injection.** Delimiters and instructions reduce the risk; they do not eliminate it.
   A document that argues persuasively in prose can still colour a written answer. The mitigation
   that actually holds is that citations are shown and answers are short enough to check.
4. **Abstention thresholds are tuned on a small sample.** Too strict and the app refuses good
   questions; too loose and it answers from a near-miss. They need a labelled question set from
   real documents.
5. **Single-node SQLite.** Concurrent writers, WAL growth, and backups are all unsolved here.

## Repo map

```
apps/api/src
  auth.ts             signup / login / session cookie / rate limit
  db.ts               schema, FTS5 triggers, cascade deletes
  ingest/extract.ts   pdf-parse page by page, mammoth, text
  ingest/chunk.ts     page- and table-aware chunking
  ingest/embed.ts     local hashed embedder + OpenAI embedder
  ingest/index.ts     pipeline, versioning, delete purge
  rag/retrieve.ts     bm25 + cosine + RRF, abstention rule
  rag/answer.ts       prompt, citation enforcement, extractive fallback
  routes/             documents and chat HTTP surface
apps/web
  app/                landing, login, signup, workspace
  components/         documents panel, chat, citation drawer, backdrop
sample-docs/          contract (two revisions), pricing table, supplier terms, PDF handbook
apps/api/test/        chunking, retrieval, versioning, injection, isolation, HTTP round trip
```

## Tests

```bash
npm test
```

14 tests covering: table rows are never split, oversized tables repeat their header, page numbers
follow the source, superseded versions are excluded from retrieval, unrelated questions abstain,
one user's documents are invisible to another, a document's instruction-like text is flagged and
never obeyed, an uncited model answer is replaced, a failing model degrades to quoted passages,
and a full sign-up → upload → ask → cite → delete round trip over HTTP.
