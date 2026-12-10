export interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  created_at: string;
}

export interface DocumentRow {
  id: string;
  user_id: string;
  doc_key: string;
  title: string;
  filename: string;
  mime: string;
  version: number;
  superseded_at: string | null;
  byte_size: number;
  page_count: number;
  chunk_count: number;
  flagged_chunks: number;
  status: "processing" | "ready" | "failed";
  error: string | null;
  embed_model: string;
  storage_path: string | null;
  created_at: string;
}

export interface ChunkRow {
  id: string;
  document_id: string;
  user_id: string;
  ordinal: number;
  page: number;
  page_end: number;
  text: string;
  flagged: number;
  embedding: Buffer | null;
  embed_dim: number | null;
}

export interface Citation {
  index: number;
  chunkId: string;
  documentId: string;
  title: string;
  version: number;
  page: number;
  snippet: string;
}

export interface MessageRow {
  id: string;
  conversation_id: string;
  user_id: string;
  role: "user" | "assistant" | "system";
  content: string;
  citations: string | null;
  mode: string | null;
  abstained: number;
  created_at: string;
}
