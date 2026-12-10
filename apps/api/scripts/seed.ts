/**
 * Seeds a demo account with the sample documents in ./sample-docs.
 * Usage: npm run seed   (then sign in with the printed credentials)
 */
import bcrypt from "bcryptjs";
import fs from "node:fs";
import path from "node:path";
import { config, repoRoot } from "../src/config";
import { createDb } from "../src/db";
import { ingestDocument } from "../src/ingest";
import { createEmbedder } from "../src/ingest/embed";
import { newId, nowIso } from "../src/lib/ids";

const DEMO_EMAIL = "demo@doclens.test";
const DEMO_PASSWORD = "demo12345";

async function main() {
  const db = createDb(config.dbPath);
  const embedder = createEmbedder();

  const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(DEMO_EMAIL) as
    | { id: string }
    | undefined;

  let userId: string;
  if (existing) {
    userId = existing.id;
    console.log(`demo user already exists (${DEMO_EMAIL}), adding any missing documents`);
  } else {
    userId = newId("usr");
    db.prepare("INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)").run(
      userId,
      DEMO_EMAIL,
      await bcrypt.hash(DEMO_PASSWORD, 10),
      nowIso(),
    );
    console.log(`created ${DEMO_EMAIL} / ${DEMO_PASSWORD}`);
  }

  const samples = path.join(repoRoot, "sample-docs");
  const order = [
    "acme-msa.md",
    "acme-msa-v2.md",
    "northwind-pricing.md",
    "supplier-terms.md",
    "employee-handbook.pdf",
  ];

  let msaId: string | undefined;
  for (const name of order) {
    const filePath = path.join(samples, name);
    if (!fs.existsSync(filePath)) {
      console.warn(`missing ${name}, skipped`);
      continue;
    }
    const already = db
      .prepare("SELECT id FROM documents WHERE user_id = ? AND filename = ?")
      .get(userId, name);
    if (already) {
      console.log(`${name} already ingested, skipped`);
      continue;
    }
    const document = await ingestDocument({
      db,
      embedder,
      userId,
      filename: name,
      mime: name.endsWith(".pdf") ? "application/pdf" : "text/markdown",
      buffer: fs.readFileSync(filePath),
      replacesDocumentId: name === "acme-msa-v2.md" ? msaId : undefined,
      storageDir: config.uploadDir,
    });
    if (name === "acme-msa.md") msaId = document.id;
    console.log(
      `ingested ${name} as ${document.title} v${document.version} (${document.chunk_count} passages, ${document.page_count} pages)`,
    );
  }

  console.log(`\ndone. sign in with ${DEMO_EMAIL} / ${DEMO_PASSWORD}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
