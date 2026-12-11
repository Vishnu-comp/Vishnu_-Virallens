import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";

/** Walk up from cwd until we find the workspace root package.json. */
function findRepoRoot(start: string): string {
  let dir = start;
  for (let i = 0; i < 4; i += 1) {
    const pkg = path.join(dir, "package.json");
    if (fs.existsSync(pkg)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(pkg, "utf8"));
        if (parsed.workspaces) return dir;
      } catch {
        /* ignore */
      }
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return start;
}

export const repoRoot = findRepoRoot(process.cwd());
dotenv.config({ path: path.join(repoRoot, ".env") });
dotenv.config({ path: path.join(repoRoot, "apps", "api", ".env") });

function resolveFromRoot(value: string): string {
  return path.isAbsolute(value) ? value : path.join(repoRoot, value);
}

const dataDir = resolveFromRoot(process.env.DATA_DIR || "./data");
fs.mkdirSync(dataDir, { recursive: true });

/**
 * Session secret: taken from env when provided, otherwise generated once and
 * kept in the data dir (git-ignored). Keeps secrets out of the repo without
 * forcing a setup step.
 */
function resolveJwtSecret(): string {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 16) {
    return process.env.JWT_SECRET;
  }
  const secretPath = path.join(dataDir, ".jwt-secret");
  if (fs.existsSync(secretPath)) {
    return fs.readFileSync(secretPath, "utf8").trim();
  }
  const secret = crypto.randomBytes(48).toString("hex");
  fs.writeFileSync(secretPath, secret, { mode: 0o600 });
  return secret;
}

export type EmbeddingsProvider = "auto" | "openai" | "local";

export const config = {
  port: Number(process.env.PORT || 4000),
  dataDir,
  uploadDir: path.join(dataDir, "uploads"),
  dbPath: path.join(dataDir, "doclens.db"),
  jwtSecret: resolveJwtSecret(),
  sessionCookie: "dl_session",
  sessionTtlSeconds: 60 * 60 * 24 * 7,
  maxUploadBytes: 25 * 1024 * 1024,
  anthropic: {
    apiKey: process.env.ANTHROPIC_API_KEY || "",
    model: process.env.ANTHROPIC_MODEL || "claude-sonnet-4-5",
  },
  openai: {
    apiKey: process.env.OPENAI_API_KEY || "",
    model: process.env.OPENAI_MODEL || "gpt-4o-mini",
    embeddingModel: process.env.OPENAI_EMBEDDING_MODEL || "text-embedding-3-small",
  },
  embeddingsProvider: (process.env.EMBEDDINGS_PROVIDER || "auto") as EmbeddingsProvider,
  isProd: process.env.NODE_ENV === "production",
};

fs.mkdirSync(config.uploadDir, { recursive: true });
