import type { Db } from "../db";
import { cosine, fromBuffer, type Embedder } from "../ingest/embed";
import { uniqueTokens } from "../lib/text";

export interface RetrievedChunk {
  chunkId: string;
  documentId: string;
  title: string;
  version: number;
  page: number;
  pageEnd: number;
  text: string;
  flagged: boolean;
  rrf: number;
  lexicalRank: number | null;
  vectorRank: number | null;
  cosine: number;
}

export interface RetrievalMetrics {
  coverage: number;
  topCosine: number;
  lexicalHits: number;
  candidateCount: number;
}

export interface RetrievalResult {
  chunks: RetrievedChunk[];
  metrics: RetrievalMetrics;
}

export interface RetrievalOptions {
  topK?: number;
  poolSize?: number;
  rrfK?: number;
}

interface LexicalRow {
  chunk_id: string;
  document_id: string;
  page: number;
  page_end: number;
  text: string;
  flagged: number;
  title: string;
  version: number;
}

interface VectorRow extends LexicalRow {
  embedding: Buffer | null;
}

function buildFtsQuery(tokens: string[]): string {
  return tokens.map((token) => `"${token}"`).join(" OR ");
}

/**
 * Hybrid retrieval: lexical (SQLite FTS5 + bm25) and vector cosine, fused with
 * reciprocal rank fusion. Neither list alone is good enough here - bm25 nails
 * contract clauses and clause numbers, vectors catch paraphrases.
 */
export async function retrieve(
  db: Db,
  embedder: Embedder,
  userId: string,
  question: string,
  options: RetrievalOptions = {},
): Promise<RetrievalResult> {
  const topK = options.topK ?? 8;
  const poolSize = options.poolSize ?? 40;
  const rrfK = options.rrfK ?? 60;
  const tokens = uniqueTokens(question);

  const merged = new Map<string, RetrievedChunk>();

  if (tokens.length > 0) {
    const rows = db
      .prepare(
        `SELECT c.id AS chunk_id, c.document_id, c.page, c.page_end, c.text, c.flagged,
                d.title, d.version
           FROM chunks_fts f
           JOIN chunks c ON c.rowid = f.rowid
           JOIN documents d ON d.id = c.document_id
          WHERE chunks_fts MATCH ? AND c.user_id = ? AND d.superseded_at IS NULL AND d.status = 'ready'
          ORDER BY bm25(chunks_fts)
          LIMIT ?`,
      )
      .all(buildFtsQuery(tokens), userId, poolSize) as LexicalRow[];

    rows.forEach((row, index) => {
      merged.set(row.chunk_id, {
        chunkId: row.chunk_id,
        documentId: row.document_id,
        title: row.title,
        version: row.version,
        page: row.page,
        pageEnd: row.page_end,
        text: row.text,
        flagged: Boolean(row.flagged),
        rrf: 1 / (rrfK + index + 1),
        lexicalRank: index + 1,
        vectorRank: null,
        cosine: 0,
      });
    });
  }

  const [queryVector] = await embedder.embed([question]);
  const vectorRows = db
    .prepare(
      `SELECT c.id AS chunk_id, c.document_id, c.page, c.page_end, c.text, c.flagged,
              c.embedding, d.title, d.version
         FROM chunks c
         JOIN documents d ON d.id = c.document_id
        WHERE c.user_id = ? AND d.superseded_at IS NULL AND d.status = 'ready'
          AND c.embedding IS NOT NULL`,
    )
    .all(userId) as VectorRow[];

  const scored = vectorRows
    .map((row) => {
      const vector = row.embedding ? fromBuffer(row.embedding) : null;
      const similarity = vector ? cosine(queryVector, vector) : 0;
      return { row, similarity };
    })
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, poolSize);

  scored.forEach(({ row, similarity }, index) => {
    const existing = merged.get(row.chunk_id);
    const contribution = 1 / (rrfK + index + 1);
    if (existing) {
      existing.rrf += contribution;
      existing.vectorRank = index + 1;
      existing.cosine = similarity;
    } else {
      merged.set(row.chunk_id, {
        chunkId: row.chunk_id,
        documentId: row.document_id,
        title: row.title,
        version: row.version,
        page: row.page,
        pageEnd: row.page_end,
        text: row.text,
        flagged: Boolean(row.flagged),
        rrf: contribution,
        lexicalRank: null,
        vectorRank: index + 1,
        cosine: similarity,
      });
    }
  });

  const ranked = Array.from(merged.values()).sort((a, b) => b.rrf - a.rrf);
  const top = ranked.slice(0, topK);

  const questionTokens = tokens;
  const contextTokens = new Set(uniqueTokens(top.slice(0, 3).map((c) => c.text).join(" ")));
  const covered = questionTokens.filter((token) => contextTokens.has(token)).length;
  const coverage = questionTokens.length === 0 ? 0 : covered / questionTokens.length;
  const topCosine = top.reduce((max, chunk) => Math.max(max, chunk.cosine), 0);
  const lexicalHits = ranked.filter((chunk) => chunk.lexicalRank !== null).length;

  return {
    chunks: top,
    metrics: {
      coverage,
      topCosine,
      lexicalHits,
      candidateCount: ranked.length,
    },
  };
}

export interface AbstentionDecision {
  abstain: boolean;
  reason: string;
}

/**
 * "A wrong answer is worse than no answer": if the retrieved passages only
 * weakly overlap the question, say so instead of generating.
 */
export function decideAbstention(
  metrics: RetrievalMetrics,
  chunks: RetrievedChunk[],
): AbstentionDecision {
  if (chunks.length === 0) {
    return { abstain: true, reason: "no-passages" };
  }
  if (metrics.coverage < 0.34 && metrics.topCosine < 0.34) {
    return { abstain: true, reason: "weak-match" };
  }
  if (metrics.lexicalHits === 0 && metrics.topCosine < 0.24) {
    return { abstain: true, reason: "no-lexical-anchor" };
  }
  return { abstain: false, reason: "ok" };
}
