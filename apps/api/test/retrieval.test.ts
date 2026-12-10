import assert from "node:assert/strict";
import test from "node:test";
import { decideAbstention, retrieve } from "../src/rag/retrieve";
import { MSA_V1, MSA_V2, PRICING, addTextDocument, makeContext } from "./helpers";

test("the passage that answers the question ranks first", async () => {
  const ctx = makeContext();
  const msa = await addTextDocument(ctx, "acme-msa.md", MSA_V1);
  await addTextDocument(ctx, "northwind-pricing.md", PRICING);

  const result = await retrieve(ctx.db, ctx.embedder, ctx.userId, "what is the termination notice period?");
  assert.equal(result.chunks[0].documentId, msa.id);
  assert.match(result.chunks[0].text, /thirty \(30\) days/);
  assert.equal(decideAbstention(result.metrics, result.chunks).abstain, false);
});

test("only the newest version of a document is retrievable", async () => {
  const ctx = makeContext();
  await addTextDocument(ctx, "acme-msa.md", MSA_V1);
  const v2 = await addTextDocument(ctx, "acme-msa.md", MSA_V2);
  assert.equal(v2.version, 2);

  const result = await retrieve(ctx.db, ctx.embedder, ctx.userId, "how much notice is needed to terminate?");
  assert.ok(result.chunks.length > 0);
  assert.ok(result.chunks.every((chunk) => chunk.documentId === v2.id));
  assert.match(result.chunks[0].text, /ninety \(90\) days/);
  assert.ok(!result.chunks.some((chunk) => /thirty \(30\) days/.test(chunk.text)));
});

test("an unrelated question abstains instead of inventing an answer", async () => {
  const ctx = makeContext();
  await addTextDocument(ctx, "acme-msa.md", MSA_V1);
  const result = await retrieve(ctx.db, ctx.embedder, ctx.userId, "who won the 1998 football world cup?");
  const decision = decideAbstention(result.metrics, result.chunks);
  assert.equal(decision.abstain, true, `expected abstention, got ${JSON.stringify(result.metrics)}`);
});

test("one user's documents are invisible to another user", async () => {
  const ctx = makeContext();
  await addTextDocument(ctx, "acme-msa.md", MSA_V1);
  const other = await retrieve(ctx.db, ctx.embedder, "usr_someone_else", "what is the termination notice period?");
  assert.equal(other.chunks.length, 0);
  assert.equal(decideAbstention(other.metrics, other.chunks).abstain, true);
});
