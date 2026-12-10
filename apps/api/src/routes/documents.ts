import multer from "multer";
import { Router, type Request, type Response } from "express";
import { requireUser } from "../auth";
import type { Db } from "../db";
import { deleteDocument, ingestDocument } from "../ingest";
import type { Embedder } from "../ingest/embed";
import { SUPPORTED_EXTENSIONS, extensionOf } from "../ingest/extract";
import type { DocumentRow } from "../types";

export interface DocumentsDeps {
  db: Db;
  embedder: Embedder;
  storageDir: string;
  maxUploadBytes: number;
}

interface DocumentListItem {
  id: string;
  title: string;
  filename: string;
  version: number;
  latestVersion: number;
  isLatest: boolean;
  supersededAt: string | null;
  status: string;
  error: string | null;
  pages: number;
  chunks: number;
  flaggedChunks: number;
  sizeBytes: number;
  createdAt: string;
  embedModel: string;
}

function toListItem(row: DocumentRow & { latest_version: number }): DocumentListItem {
  return {
    id: row.id,
    title: row.title,
    filename: row.filename,
    version: row.version,
    latestVersion: row.latest_version,
    isLatest: row.superseded_at === null,
    supersededAt: row.superseded_at,
    status: row.status,
    error: row.error,
    pages: row.page_count,
    chunks: row.chunk_count,
    flaggedChunks: row.flagged_chunks,
    sizeBytes: row.byte_size,
    createdAt: row.created_at,
    embedModel: row.embed_model,
  };
}

export function documentsRouter(deps: DocumentsDeps): Router {
  const router = Router();

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: deps.maxUploadBytes, files: 1 },
    fileFilter: (_req, file, callback) => {
      const ext = extensionOf(file.originalname);
      if (!SUPPORTED_EXTENSIONS.includes(ext)) {
        callback(new Error(`Unsupported file type "${ext || file.originalname}". Upload PDF, DOCX, TXT or MD.`));
        return;
      }
      callback(null, true);
    },
  });

  router.get("/", requireUser, (req: Request, res: Response) => {
    const rows = deps.db
      .prepare(
        `SELECT d.*, (
            SELECT MAX(version) FROM documents x
             WHERE x.user_id = d.user_id AND x.doc_key = d.doc_key
          ) AS latest_version
           FROM documents d
          WHERE d.user_id = ?
          ORDER BY d.created_at DESC`,
      )
      .all(req.user!.id) as Array<DocumentRow & { latest_version: number }>;
    res.json({ documents: rows.map(toListItem) });
  });

  router.post("/", requireUser, upload.single("file"), async (req: Request, res: Response) => {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: "Choose a file to upload." });
      return;
    }
    try {
      const document = await ingestDocument({
        db: deps.db,
        embedder: deps.embedder,
        userId: req.user!.id,
        filename: file.originalname,
        mime: file.mimetype,
        buffer: file.buffer,
        replacesDocumentId:
          typeof req.body?.replacesDocumentId === "string" && req.body.replacesDocumentId
            ? req.body.replacesDocumentId
            : undefined,
        storageDir: deps.storageDir,
      });
      res.status(201).json({
        document: toListItem({ ...document, latest_version: document.version }),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Upload failed.";
      res.status(400).json({ error: message });
    }
  });

  router.delete("/:id", requireUser, (req: Request, res: Response) => {
    const removed = deleteDocument(deps.db, req.user!.id, req.params.id);
    if (!removed) {
      res.status(404).json({ error: "Document not found." });
      return;
    }
    res.json({ ok: true });
  });

  router.get("/:id/passages", requireUser, (req: Request, res: Response) => {
    const document = deps.db
      .prepare("SELECT id, title, version FROM documents WHERE id = ? AND user_id = ?")
      .get(req.params.id, req.user!.id) as { id: string; title: string; version: number } | undefined;
    if (!document) {
      res.status(404).json({ error: "Document not found." });
      return;
    }
    const passages = deps.db
      .prepare(
        "SELECT id, ordinal, page, page_end, text, flagged FROM chunks WHERE document_id = ? ORDER BY ordinal LIMIT 200",
      )
      .all(document.id) as Array<{
      id: string;
      ordinal: number;
      page: number;
      page_end: number;
      text: string;
      flagged: number;
    }>;
    res.json({
      document,
      passages: passages.map((p) => ({
        id: p.id,
        ordinal: p.ordinal,
        page: p.page,
        pageEnd: p.page_end,
        text: p.text,
        flagged: Boolean(p.flagged),
      })),
    });
  });

  return router;
}
