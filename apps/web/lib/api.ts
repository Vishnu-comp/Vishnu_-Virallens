export interface ApiDocument {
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

export interface Citation {
  index: number;
  chunkId: string;
  documentId: string;
  title: string;
  version: number;
  page: number;
  snippet: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  citations: Citation[];
  mode: string | null;
  abstained: boolean;
  createdAt: string;
}

export interface Health {
  ok: boolean;
  answerModel: string;
  embeddings: string;
}

async function parse<T>(response: Response): Promise<T> {
  const text = await response.text();
  let payload: any = {};
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = {};
    }
  }
  if (!response.ok) {
    throw new Error(payload.error || `Request failed (${response.status})`);
  }
  return payload as T;
}

export const api = {
  health: () => fetch("/api/health", { cache: "no-store" }).then(parse<Health>),

  me: () =>
    fetch("/api/auth/me", { cache: "no-store" }).then(parse<{ user: { id: string; email: string } | null }>),

  login: (email: string, password: string) =>
    fetch("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password }),
    }).then(parse<{ user: { id: string; email: string } }>),

  signup: (email: string, password: string) =>
    fetch("/api/auth/signup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password }),
    }).then(parse<{ user: { id: string; email: string } }>),

  logout: () => fetch("/api/auth/logout", { method: "POST" }).then(parse<{ ok: boolean }>),

  documents: () => fetch("/api/documents", { cache: "no-store" }).then(parse<{ documents: ApiDocument[] }>),

  upload: (file: File, replacesDocumentId?: string) => {
    const form = new FormData();
    form.append("file", file);
    if (replacesDocumentId) form.append("replacesDocumentId", replacesDocumentId);
    return fetch("/api/documents", { method: "POST", body: form }).then(parse<{ document: ApiDocument }>);
  },

  remove: (id: string) =>
    fetch(`/api/documents/${id}`, { method: "DELETE" }).then(parse<{ ok: boolean }>),

  ask: (question: string, conversationId?: string) =>
    fetch("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ question, conversationId }),
    }).then(parse<{ conversationId: string; message: ChatMessage; warnings: string[] }>),
};
