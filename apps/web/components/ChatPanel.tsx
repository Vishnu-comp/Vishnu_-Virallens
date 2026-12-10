"use client";

import { useEffect, useRef, useState } from "react";
import type { ChatMessage, Citation, Health } from "@/lib/api";

interface Props {
  messages: ChatMessage[];
  warnings: string[];
  busy: boolean;
  health: Health | null;
  hasDocuments: boolean;
  onAsk: (question: string) => Promise<void>;
  onOpenCitation: (citation: Citation) => void;
}

function AnswerBody({
  message,
  onOpenCitation,
}: {
  message: ChatMessage;
  onOpenCitation: (citation: Citation) => void;
}) {
  const parts = message.content.split(/(\[\d{1,2}\])/g);
  return (
    <p className="whitespace-pre-wrap text-[14px] leading-relaxed text-[#e4e2dd]">
      {parts.map((part, index) => {
        const match = part.match(/^\[(\d{1,2})\]$/);
        if (!match) return <span key={index}>{part}</span>;
        const citationIndex = Number(match[1]);
        const citation = message.citations.find((item) => item.index === citationIndex);
        if (!citation) return <span key={index}>{part}</span>;
        return (
          <button
            key={index}
            type="button"
            onClick={() => onOpenCitation(citation)}
            className="mx-0.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full border border-white/30 px-1 align-middle text-[10px] text-white transition-colors hover:bg-white hover:text-black"
            title={`${citation.title} · page ${citation.page}`}
          >
            {citationIndex}
          </button>
        );
      })}
    </p>
  );
}

function ModeBadge({ mode }: { mode: string | null }) {
  if (!mode) return null;
  const label = mode === "llm" ? "Written" : mode === "extractive" ? "Quoted" : "No answer";
  return <span className="badge">{label}</span>;
}

export function ChatPanel({ messages, warnings, busy, health, hasDocuments, onAsk, onOpenCitation }: Props) {
  const [question, setQuestion] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, busy]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const text = question.trim();
    if (!text || busy) return;
    setQuestion("");
    await onAsk(text);
  };

  return (
    <section className="flex h-full min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between border-b border-line px-6 py-4">
        <p className="eyebrow">Ask your documents</p>
        <div className="flex items-center gap-2">
          {health ? (
            <>
              <span className="badge">{health.answerModel === "extractive" ? "No model key" : health.answerModel}</span>
              <span className="badge">{health.embeddings}</span>
            </>
          ) : null}
        </div>
      </div>

      {health && health.answerModel === "extractive" ? (
        <p className="border-b border-line bg-white/[0.02] px-6 py-2 text-[11px] leading-relaxed text-muted">
          No answer model is configured, so answers are quoted passages from your documents. Add
          ANTHROPIC_API_KEY or OPENAI_API_KEY in .env for written answers with citations.
        </p>
      ) : null}

      <div className="scroll-thin flex-1 overflow-y-auto px-6 py-6">
        {messages.length === 0 ? (
          <div className="mx-auto mt-10 max-w-[520px] text-center">
            <h2 className="display text-[26px] font-semibold uppercase leading-tight">
              {hasDocuments ? "Ask a question" : "Upload a document first"}
            </h2>
            <p className="mt-3 text-[13px] leading-relaxed text-muted">
              {hasDocuments
                ? "Try: what is the termination notice period? Answers cite the page they came from, and say so when the answer is not in your documents."
                : "Contracts, policies, manuals, reports. Once a file is processed you can ask questions about it in plain language."}
            </p>
          </div>
        ) : null}

        <ul className="space-y-6">
          {messages.map((message) =>
            message.role === "user" ? (
              <li key={message.id} className="flex justify-end">
                <div className="max-w-[80%] rounded-2xl rounded-br-sm border border-white/10 bg-white/[0.06] px-4 py-3 text-[14px] leading-relaxed text-white">
                  {message.content}
                </div>
              </li>
            ) : (
              <li key={message.id} className="max-w-[86%]">
                <div className="mb-2 flex items-center gap-2">
                  <ModeBadge mode={message.mode} />
                  {message.abstained ? <span className="badge border-[#fb6443]/50 text-[#ffb4a3]">Abstained</span> : null}
                </div>
                <div className="rounded-2xl rounded-bl-sm border border-line bg-white/[0.03] px-4 py-3">
                  <AnswerBody message={message} onOpenCitation={onOpenCitation} />
                </div>
                {message.citations.length > 0 ? (
                  <ul className="mt-2 space-y-1">
                    {message.citations.map((citation) => (
                      <li key={citation.index}>
                        <button
                          type="button"
                          onClick={() => onOpenCitation(citation)}
                          className="text-left text-[11px] text-muted transition-colors hover:text-white"
                        >
                          [{citation.index}] {citation.title} · v{citation.version} · page {citation.page}
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ),
          )}
        </ul>

        {warnings.length > 0 ? (
          <ul className="mt-6 space-y-2">
            {warnings.map((warning, index) => (
              <li
                key={index}
                className="rounded-lg border border-line bg-white/[0.02] px-3 py-2 text-[11px] leading-relaxed text-muted"
              >
                {warning}
              </li>
            ))}
          </ul>
        ) : null}

        {busy ? (
          <p className="mt-6 text-[11px] uppercase tracking-[0.18em] text-muted">Reading your documents</p>
        ) : null}

        <div ref={bottomRef} />
      </div>

      <form onSubmit={submit} className="border-t border-line px-6 py-4">
        <div className="flex items-end gap-3">
          <textarea
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void submit(event);
              }
            }}
            rows={2}
            placeholder={hasDocuments ? "Ask anything about your documents" : "Upload a document to begin"}
            disabled={!hasDocuments}
            className="field resize-none disabled:opacity-50"
          />
          <button type="submit" disabled={busy || !question.trim() || !hasDocuments} className="pill h-[46px]">
            Ask
          </button>
        </div>
      </form>
    </section>
  );
}
