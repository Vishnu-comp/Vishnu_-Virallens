# How this was built, and where the AI got it wrong

## The setup

I pair-built this with an AI coding agent (Claude, running as an agent in my terminal) rather
than autocompleting with it. The working agreement I gave it, which is what made the output
reviewable:

1. **Read the brief as a product spec, not a feature list.** The six user quotes in the brief are
   the requirements. Each one maps to a decision in the README (citations, isolation, versions,
   tables, untrusted documents, delete).
2. **No ready-made RAG framework.** No LangChain, no LlamaIndex, no chat-with-docs template. The
   retrieval, chunking and prompting are written out in this repo so every line can be defended.
3. **Small dependency surface.** Express, better-sqlite3, pdf-parse, mammoth, bcryptjs,
   jsonwebtoken, zod, multer, Next, Tailwind. Nothing else. No SDKs for the model providers -
   they are two `fetch` calls.
4. **Every retrieval or chunking change comes with a test.** That rule is what caught both bugs
   below.
5. **Nothing secret in the repo.** The session secret is generated into `data/.jwt-secret` on
   first boot; `.env` is ignored; `.env.example` carries empty keys.
6. **Commit in slices.** One concern per commit, message says why, not what.

Prompts that earned their keep (paraphrased):

- "You are building a take-home for a company that will test it with documents you have never
  seen. Optimise for the failure mode, not the demo."
- "Before you write the answer path, write down what happens when retrieval returns nothing
  relevant. That is the path they will test."
- "Do not claim anything in the README you have not run."

## Where the AI was wrong, and how I caught it

**It wrote the FTS query against the table alias.**

```ts
FROM chunks_fts f ... WHERE f MATCH ?
```

SQLite rejects that with `no such column: f` - `MATCH` has to name the FTS table, not its alias.
The first run of `npm test` failed with ten red tests and the same error, which pointed straight
at the line. Fix: `WHERE chunks_fts MATCH ?`. One line, but it would have shipped a chat that
returned nothing and looked like "the documents do not contain the answer" - the worst possible
failure for this product, because it is silent and plausible.

**It gave table chunks the prose overlap.**

The chunker keeps ~160 characters of the previous chunk as a running overlap so a sentence split
across a boundary can still be read. The first version applied that to tables too, so the second
part of a long table started with a tail of the first part and no header row - `A Executive USD
320` arriving without `Band Role Hotel per night`. A test I wrote for exactly that case
(`an oversized table is split by rows and repeats the header`) failed, and the fix was to skip
the overlap whenever the block is a table.

Two smaller ones worth naming, both caught by reading output rather than by a test:

- The first prompt builder assembled the source attributes with string surgery
  (`pages.replace(" ", '="')`), which produced `<source ... page="2">` by accident and would have
  broken the moment a page range was used. Rewritten to build the attribute explicitly.
- The instruction-like-text warning fired on every answer, including answers that had nothing to
  do with the flagged document, because it looked at the retrieved set instead of the cited set.
  Running the seeded library and reading six answers by hand is what surfaced it.

## What I would tell the next person using AI on this

Give it the acceptance tests first. Every real defect above was caught by an executable check or
by reading output against a fixed question list, and none of them were caught by the code looking
plausible - which it did.
