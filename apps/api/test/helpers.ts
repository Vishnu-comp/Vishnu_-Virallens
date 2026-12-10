import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createDb, type Db } from "../src/db";
import { LocalEmbedder } from "../src/ingest/embed";
import { ingestDocument } from "../src/ingest";
import { newId, nowIso } from "../src/lib/ids";

export interface TestContext {
  db: Db;
  embedder: LocalEmbedder;
  storageDir: string;
  userId: string;
}

export function makeContext(): TestContext {
  const storageDir = fs.mkdtempSync(path.join(os.tmpdir(), "doclens-test-"));
  const db = createDb(":memory:");
  const userId = newId("usr");
  db.prepare("INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)").run(
    userId,
    `${userId}@example.com`,
    "x",
    nowIso(),
  );
  return { db, embedder: new LocalEmbedder(), storageDir, userId };
}

export async function addTextDocument(
  ctx: TestContext,
  filename: string,
  text: string,
  userId = ctx.userId,
) {
  return ingestDocument({
    db: ctx.db,
    embedder: ctx.embedder,
    userId,
    filename,
    mime: "text/markdown",
    buffer: Buffer.from(text, "utf8"),
    storageDir: ctx.storageDir,
  });
}

export const MSA_V1 = [
  "Master Services Agreement between Acme Corp and Northwind Ltd.",
  "",
  "Section 9. Termination. Either party may terminate this agreement for convenience with thirty (30) days written notice.",
  "",
  "Section 10. Fees. The annual subscription fee is USD 48,000 payable quarterly in advance.",
].join("\n");

export const MSA_V2 = [
  "Master Services Agreement between Acme Corp and Northwind Ltd.",
  "",
  "Section 9. Termination. Either party may terminate this agreement for convenience with ninety (90) days written notice.",
  "",
  "Section 10. Fees. The annual subscription fee is USD 56,000 payable quarterly in advance.",
].join("\n");

export const PRICING = [
  "Northwind pricing sheet",
  "",
  "Plan        Seats      Monthly      Annual",
  "Starter     1-5        USD 49       USD 490",
  "Growth      6-25       USD 199      USD 1990",
  "Enterprise  unlimited  USD 899      USD 8990",
  "",
  "All plans include email support. Enterprise adds a dedicated success manager.",
].join("\n");
