import fs from "node:fs";
import path from "node:path";
import type { Db } from "../db";
import { newId, nowIso } from "../lib/ids";
import { slugify } from "../lib/text";
import type { DocumentRow } from "../types";
import { chunkDocument } from "./chunk";
import { extensionOf, extractDocument } from "./extract";
import { toBuffer, type Embedder } from "./embed";

export interface IngestInput {
  db: Db;
  embedder: Embedder;
  userId: string;
  filename: string;
  mime: string;
  buffer: Buffer;
  /** Optional explicit "this replaces document X" from the UI. */
  replacesDocumentId?: string;
  storageDir: string;
}

function titleFromFilename(filename: string): string {
  const ext = extensionOf(filename);
  const base = ext ? filename.slice(0, -ext.length) : filename;
  return base.replace(/[_-]+/g, " ").trim() || filename;
}

/**
 * Ingest = extract -> chunk -> embed -> store, all in one transaction-ish flow.
 * A re-upload of the same document becomes version n+1 and the previous
 * version stops being eligible for retrieval.
 */
export async function ingestDocument(input: IngestInput): Promise<DocumentRow> {
  const { db, embedder, userId, filename, mime, buffer, storageDir } = input;
  let title = titleFromFilename(filename);
  let docKey = slugify(filename);

  if (input.replacesDocumentId) {
    const target = db
      .prepare("SELECT * FROM documents WHERE id = ? AND user_id = ?")
      .get(input.replacesDocumentId, userId) as DocumentRow | undefined;
    if (!target) throw new Error("The document you asked to replace no longer exists.");
    docKey = target.doc_key;
    // A new revision keeps the original title so the library reads as one document.
    title = target.title;
  }

  const previous = db
    .prepare(
      "SELECT * FROM documents WHERE user_id = ? AND doc_key = ? ORDER BY version DESC LIMIT 1",
    )
    .get(userId, docKey) as DocumentRow | undefined;

  const version = (previous?.version ?? 0) + 1;
  const id = newId("doc");
  const now = nowIso();

  db.prepare(
    `INSERT INTO documents
      (id, user_id, doc_key, title, filename, mime, version, superseded_at, byte_size,
       page_count, chunk_count, flagged_chunks, status, error, embed_model, storage_path, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, 0, 0, 0, 'processing', NULL, ?, NULL, ?)`,
  ).run(id, userId, docKey, title, filename, mime, version, buffer.byteLength, embedder.name, now);

  try {
    const extracted = await extractDocument(buffer, filename);
    const chunks = chunkDocument(extracted.pages);
    if (chunks.length === 0) {
      throw new Error("No readable text found. Scanned PDFs need OCR, which this build does not do.");
    }

    const embedInputs = chunks.map(
      (chunk) => `${title}\npage ${chunk.page}\n${chunk.text}`,
    );
    const vectors = await embedder.embed(embedInputs);
    if (vectors.length !== chunks.length) {
      throw new Error("Embedding provider returned a different number of vectors than chunks.");
    }

    const insertChunk = db.prepare(
      `INSERT INTO chunks (id, document_id, user_id, ordinal, page, page_end, text, flagged, embedding, embed_dim)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );

    const flaggedCount = chunks.filter((c) => c.flagged).length;

    const commit = db.transaction(() => {
      chunks.forEach((chunk, index) => {
        const vector = vectors[index];
        insertChunk.run(
          newId("chk"),
          id,
          userId,
          chunk.ordinal,
          chunk.page,
          chunk.pageEnd,
          chunk.text,
          chunk.flagged ? 1 : 0,
          toBuffer(vector),
          vector.length,
        );
      });
      db.prepare(
        "UPDATE documents SET status = 'ready', page_count = ?, chunk_count = ?, flagged_chunks = ? WHERE id = ?",
      ).run(extracted.pageCount, chunks.length, flaggedCount, id);
      if (previous) {
        db.prepare("UPDATE documents SET superseded_at = ? WHERE id = ?").run(now, previous.id);
      }
    });
    commit();

    const userDir = path.join(storageDir, userId);
    fs.mkdirSync(userDir, { recursive: true });
    const storagePath = path.join(userDir, `${id}${extensionOf(filename) || ".bin"}`);
    fs.writeFileSync(storagePath, buffer);
    db.prepare("UPDATE documents SET storage_path = ? WHERE id = ?").run(storagePath, id);

    return db.prepare("SELECT * FROM documents WHERE id = ?").get(id) as DocumentRow;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Ingestion failed.";
    db.prepare("UPDATE documents SET status = 'failed', error = ? WHERE id = ?").run(message, id);
    throw error;
  }
}

/** Deleting a document must leave nothing behind: chunks, vectors, file bytes. */
export function deleteDocument(db: Db, userId: string, documentId: string): boolean {
  const doc = db
    .prepare("SELECT * FROM documents WHERE id = ? AND user_id = ?")
    .get(documentId, userId) as DocumentRow | undefined;
  if (!doc) return false;

  const purge = db.transaction(() => {
    // Answers that were built from this document go with it.
    db.prepare(
      "DELETE FROM messages WHERE user_id = ? AND citations IS NOT NULL AND citations LIKE ?",
    ).run(userId, `%${documentId}%`);
    db.prepare("DELETE FROM documents WHERE id = ? AND user_id = ?").run(documentId, userId);
  });
  purge();

  if (doc.storage_path && fs.existsSync(doc.storage_path)) {
    fs.rmSync(doc.storage_path, { force: true });
  }
  return true;
}
