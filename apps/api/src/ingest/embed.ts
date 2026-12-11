import { config } from "../config";
import { tokenize } from "../lib/text";

export interface Embedder {
  /** Stable identifier stored with the vectors so spaces are never mixed. */
  name: string;
  dim: number;
  embed(texts: string[]): Promise<Float32Array[]>;
}

function fnv1a(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function normalize(vec: Float32Array): Float32Array {
  let norm = 0;
  for (let i = 0; i < vec.length; i += 1) norm += vec[i] * vec[i];
  norm = Math.sqrt(norm);
  if (norm === 0) return vec;
  for (let i = 0; i < vec.length; i += 1) vec[i] /= norm;
  return vec;
}

/**
 * Offline embedder: hashed bag of words plus bigrams. It is not a semantic
 * model, but it is deterministic, needs no key, and keeps the whole pipeline
 * runnable on a reviewer's laptop with zero setup.
 */
export class LocalEmbedder implements Embedder {
  name = "local-hash-v1";
  dim: number;

  constructor(dim = 512) {
    this.dim = dim;
  }

  async embed(texts: string[]): Promise<Float32Array[]> {
    return texts.map((text) => {
      const vec = new Float32Array(this.dim);
      const tokens = tokenize(text);
      for (let i = 0; i < tokens.length; i += 1) {
        const token = tokens[i];
        vec[fnv1a(token) % this.dim] += 1;
        if (i > 0) {
          const bigram = `${tokens[i - 1]} ${token}`;
          vec[fnv1a(bigram) % this.dim] += 0.5;
        }
      }
      return normalize(vec);
    });
  }
}

export class OpenAIEmbedder implements Embedder {
  name: string;
  dim = 1536;
  private apiKey: string;
  private model: string;

  constructor(apiKey: string, model: string) {
    this.apiKey = apiKey;
    this.model = model;
    this.name = `openai:${model}`;
  }

  async embed(texts: string[]): Promise<Float32Array[]> {
    const out: Float32Array[] = [];
    for (let i = 0; i < texts.length; i += 64) {
      const batch = texts.slice(i, i + 64);
      const response = await fetch("https://api.openai.com/v1/embeddings", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({ model: this.model, input: batch }),
      });
      if (!response.ok) {
        const detail = await response.text();
        throw new Error(`OpenAI embeddings failed (${response.status}): ${detail.slice(0, 200)}`);
      }
      const payload = (await response.json()) as { data: Array<{ embedding: number[] }> };
      for (const item of payload.data) {
        this.dim = item.embedding.length;
        out.push(normalize(Float32Array.from(item.embedding)));
      }
    }
    return out;
  }
}

export function createEmbedder(): Embedder {
  const provider = config.embeddingsProvider;
  const hasOpenAI = Boolean(config.openai.apiKey);
  if (provider === "openai" || (provider === "auto" && hasOpenAI)) {
    if (!hasOpenAI) {
      throw new Error("EMBEDDINGS_PROVIDER=openai but OPENAI_API_KEY is empty.");
    }
    return new OpenAIEmbedder(config.openai.apiKey, config.openai.embeddingModel);
  }
  return new LocalEmbedder();
}

export function toBuffer(vec: Float32Array): Buffer {
  return Buffer.from(vec.buffer, vec.byteOffset, vec.byteLength);
}

export function fromBuffer(buf: Buffer): Float32Array {
  const copy = Buffer.from(buf);
  return new Float32Array(copy.buffer, copy.byteOffset, copy.byteLength / 4);
}

export function cosine(a: Float32Array, b: Float32Array): number {
  const len = Math.min(a.length, b.length);
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < len; i += 1) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}
