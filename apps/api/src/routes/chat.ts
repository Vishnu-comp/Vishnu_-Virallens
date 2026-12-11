import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { requireUser } from "../auth";
import type { Db } from "../db";
import type { Embedder } from "../ingest/embed";
import { newId, nowIso } from "../lib/ids";
import { answerQuestion, type LlmClient } from "../rag/answer";
import type { Citation, MessageRow } from "../types";

export interface ChatDeps {
  db: Db;
  embedder: Embedder;
  llm: LlmClient | null;
}

const askSchema = z.object({
  question: z.string().min(2).max(2000),
  conversationId: z.string().min(3).max(80).optional(),
});

function serialiseMessage(row: MessageRow) {
  return {
    id: row.id,
    role: row.role,
    content: row.content,
    citations: row.citations ? (JSON.parse(row.citations) as Citation[]) : [],
    mode: row.mode,
    abstained: Boolean(row.abstained),
    createdAt: row.created_at,
  };
}

export function chatRouter(deps: ChatDeps): Router {
  const router = Router();

  router.post("/", requireUser, async (req: Request, res: Response) => {
    const parsed = askSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Ask a question of at least 2 characters." });
      return;
    }
    const userId = req.user!.id;
    const question = parsed.data.question.trim();

    let conversationId = parsed.data.conversationId;
    if (conversationId) {
      const owned = deps.db
        .prepare("SELECT id FROM conversations WHERE id = ? AND user_id = ?")
        .get(conversationId, userId);
      if (!owned) {
        res.status(404).json({ error: "Conversation not found." });
        return;
      }
    } else {
      conversationId = newId("cnv");
      deps.db
        .prepare("INSERT INTO conversations (id, user_id, title, created_at) VALUES (?, ?, ?, ?)")
        .run(conversationId, userId, question.slice(0, 80), nowIso());
    }

    deps.db
      .prepare(
        "INSERT INTO messages (id, conversation_id, user_id, role, content, citations, mode, abstained, created_at) VALUES (?, ?, ?, 'user', ?, NULL, NULL, 0, ?)",
      )
      .run(newId("msg"), conversationId, userId, question, nowIso());

    const result = await answerQuestion({
      db: deps.db,
      embedder: deps.embedder,
      llm: deps.llm,
      userId,
      question,
    });

    const messageId = newId("msg");
    const createdAt = nowIso();
    deps.db
      .prepare(
        "INSERT INTO messages (id, conversation_id, user_id, role, content, citations, mode, abstained, created_at) VALUES (?, ?, ?, 'assistant', ?, ?, ?, ?, ?)",
      )
      .run(
        messageId,
        conversationId,
        userId,
        result.answer,
        JSON.stringify(result.citations),
        result.mode,
        result.abstained ? 1 : 0,
        createdAt,
      );

    res.json({
      conversationId,
      message: {
        id: messageId,
        role: "assistant",
        content: result.answer,
        citations: result.citations,
        mode: result.mode,
        abstained: result.abstained,
        createdAt,
      },
      warnings: result.warnings,
    });
  });

  router.get("/conversations", requireUser, (req: Request, res: Response) => {
    const rows = deps.db
      .prepare(
        `SELECT c.id, c.title, c.created_at, (
            SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id
          ) AS message_count
           FROM conversations c
          WHERE c.user_id = ?
          ORDER BY c.created_at DESC
          LIMIT 50`,
      )
      .all(req.user!.id) as Array<{ id: string; title: string; created_at: string; message_count: number }>;
    res.json({
      conversations: rows.map((row) => ({
        id: row.id,
        title: row.title,
        createdAt: row.created_at,
        messageCount: row.message_count,
      })),
    });
  });

  router.get("/conversations/:id", requireUser, (req: Request, res: Response) => {
    const conversation = deps.db
      .prepare("SELECT id, title, created_at FROM conversations WHERE id = ? AND user_id = ?")
      .get(req.params.id, req.user!.id) as { id: string; title: string; created_at: string } | undefined;
    if (!conversation) {
      res.status(404).json({ error: "Conversation not found." });
      return;
    }
    const messages = deps.db
      .prepare("SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC")
      .all(conversation.id) as MessageRow[];
    res.json({
      conversation: { id: conversation.id, title: conversation.title, createdAt: conversation.created_at },
      messages: messages.map(serialiseMessage),
    });
  });

  return router;
}
