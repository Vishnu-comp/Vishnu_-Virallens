import cookieParser from "cookie-parser";
import express, { type NextFunction, type Request, type Response } from "express";
import { attachUser, authRouter } from "./auth";
import { config } from "./config";
import { createDb, type Db } from "./db";
import { createEmbedder, type Embedder } from "./ingest/embed";
import { createLlmClient, type LlmClient } from "./rag/answer";
import { chatRouter } from "./routes/chat";
import { documentsRouter } from "./routes/documents";

export interface AppDeps {
  db: Db;
  embedder: Embedder;
  llm: LlmClient | null;
  storageDir?: string;
  maxUploadBytes?: number;
  sessionSecret?: string;
}

export function createApp(deps: AppDeps) {
  const app = express();
  const authOptions = {
    secret: deps.sessionSecret ?? config.jwtSecret,
    cookieName: config.sessionCookie,
    ttlSeconds: config.sessionTtlSeconds,
    secure: config.isProd,
  };

  app.disable("x-powered-by");
  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());
  app.use(attachUser(deps.db, authOptions));

  app.get("/api/health", (_req: Request, res: Response) => {
    res.json({
      ok: true,
      answerModel: deps.llm ? deps.llm.name : "extractive",
      embeddings: deps.embedder.name,
    });
  });

  app.use("/api/auth", authRouter(deps.db, authOptions));
  app.use(
    "/api/documents",
    documentsRouter({
      db: deps.db,
      embedder: deps.embedder,
      storageDir: deps.storageDir ?? config.uploadDir,
      maxUploadBytes: deps.maxUploadBytes ?? config.maxUploadBytes,
    }),
  );
  app.use("/api/chat", chatRouter({ db: deps.db, embedder: deps.embedder, llm: deps.llm }));

  app.use((req: Request, res: Response) => {
    res.status(404).json({ error: `No route for ${req.method} ${req.path}` });
  });

  app.use((error: Error, _req: Request, res: Response, _next: NextFunction) => {
    const message = error.message || "Something went wrong.";
    const status = /File too large/i.test(message) ? 413 : 500;
    res.status(status).json({ error: message });
  });

  return app;
}

if (require.main === module) {
  const db = createDb(config.dbPath);
  const embedder = createEmbedder();
  const llm = createLlmClient();
  const app = createApp({ db, embedder, llm });
  app.listen(config.port, () => {
    console.log(`[api] listening on http://127.0.0.1:${config.port}`);
    console.log(`[api] embeddings: ${embedder.name} · answers: ${llm ? llm.name : "extractive (no key)"}`);
  });
}
