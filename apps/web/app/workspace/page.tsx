"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Backdrop } from "@/components/Backdrop";
import { ChatPanel } from "@/components/ChatPanel";
import { CitationPanel } from "@/components/CitationPanel";
import { DocumentsPanel } from "@/components/DocumentsPanel";
import { Wordmark } from "@/components/Wordmark";
import { api, type ApiDocument, type ChatMessage, type Citation, type Health } from "@/lib/api";

export default function WorkspacePage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [email, setEmail] = useState("");
  const [documents, setDocuments] = useState<ApiDocument[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [conversationId, setConversationId] = useState<string | undefined>();
  const [health, setHealth] = useState<Health | null>(null);
  const [busyUpload, setBusyUpload] = useState(false);
  const [busyAsk, setBusyAsk] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [openCitation, setOpenCitation] = useState<Citation | null>(null);

  const refreshDocuments = useCallback(async () => {
    const { documents: list } = await api.documents();
    setDocuments(list);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { user } = await api.me();
        if (!user) {
          router.replace("/login");
          return;
        }
        if (cancelled) return;
        setEmail(user.email);
        const [list, healthPayload] = await Promise.all([api.documents(), api.health()]);
        if (cancelled) return;
        setDocuments(list.documents);
        setHealth(healthPayload);
        setReady(true);
      } catch {
        router.replace("/login");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  const upload = async (file: File, replacesDocumentId?: string) => {
    setBusyUpload(true);
    setError(null);
    try {
      await api.upload(file, replacesDocumentId);
      await refreshDocuments();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Upload failed.");
    } finally {
      setBusyUpload(false);
    }
  };

  const remove = async (id: string) => {
    setError(null);
    try {
      await api.remove(id);
      await refreshDocuments();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Delete failed.");
    }
  };

  const ask = async (question: string) => {
    setBusyAsk(true);
    setError(null);
    setWarnings([]);
    const optimistic: ChatMessage = {
      id: `local-${Date.now()}`,
      role: "user",
      content: question,
      citations: [],
      mode: null,
      abstained: false,
      createdAt: new Date().toISOString(),
    };
    setMessages((current) => [...current, optimistic]);
    try {
      const result = await api.ask(question, conversationId);
      setConversationId(result.conversationId);
      setMessages((current) => [...current, result.message]);
      setWarnings(result.warnings ?? []);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not answer that.");
    } finally {
      setBusyAsk(false);
    }
  };

  const signOut = async () => {
    await api.logout();
    router.replace("/login");
  };

  if (!ready) {
    return (
      <main className="relative flex min-h-screen items-center justify-center">
        <Backdrop dim />
        <p className="relative z-10 eyebrow">Opening your workspace</p>
      </main>
    );
  }

  const hasDocuments = documents.some((document) => document.isLatest && document.status === "ready");

  return (
    <main className="relative flex h-screen flex-col overflow-hidden">
      <Backdrop dim />

      <header className="relative z-10 flex items-center justify-between border-b border-line px-6 py-4">
        <div className="flex items-baseline gap-4">
          <Wordmark href="/workspace" />
          <span className="hidden text-[10px] uppercase tracking-[0.2em] text-muted sm:inline">
            Chat with your documents
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden text-[11px] text-muted sm:inline">{email}</span>
          <button type="button" onClick={signOut} className="pill-ghost">
            Sign out
          </button>
        </div>
      </header>

      {error ? (
        <p className="relative z-10 border-b border-[#fb6443]/40 bg-[#fb6443]/10 px-6 py-2 text-[12px] text-[#ffd9cf]">
          {error}
        </p>
      ) : null}

      <div className="relative z-10 flex min-h-0 flex-1">
        <div className="hidden lg:flex lg:min-h-0">
          <DocumentsPanel documents={documents} busy={busyUpload} onUpload={upload} onDelete={remove} />
        </div>
        <div className="flex min-h-0 flex-1 flex-col lg:hidden">
          <p className="border-b border-line px-6 py-3 text-[11px] uppercase tracking-[0.18em] text-muted">
            {documents.filter((d) => d.isLatest).length} documents · upload from a wider window
          </p>
        </div>
        <ChatPanel
          messages={messages}
          warnings={warnings}
          busy={busyAsk}
          health={health}
          hasDocuments={hasDocuments}
          onAsk={ask}
          onOpenCitation={setOpenCitation}
        />
      </div>

      <CitationPanel citation={openCitation} onClose={() => setOpenCitation(null)} />
    </main>
  );
}
