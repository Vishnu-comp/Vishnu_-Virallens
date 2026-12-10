"use client";

import { useRef, useState } from "react";
import type { ApiDocument } from "@/lib/api";

interface Props {
  documents: ApiDocument[];
  busy: boolean;
  onUpload: (file: File, replacesDocumentId?: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

function metaLine(document: ApiDocument): string {
  const parts = [`v${document.version}`];
  if (document.status === "ready") {
    parts.push(`${document.pages} ${document.pages === 1 ? "page" : "pages"}`);
    parts.push(`${document.chunks} ${document.chunks === 1 ? "passage" : "passages"}`);
  }
  if (document.status === "failed") parts.push("failed");
  if (document.status === "processing") parts.push("processing");
  return parts.join(" · ");
}

export function DocumentsPanel({ documents, busy, onUpload, onDelete }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const replaceRef = useRef<HTMLInputElement>(null);
  const [replaceTarget, setReplaceTarget] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const pick = (file: File | undefined, replaceId?: string) => {
    if (!file) return;
    void onUpload(file, replaceId);
  };

  return (
    <aside className="flex h-full w-full flex-col border-r border-line lg:w-[360px]">
      <div className="flex items-baseline justify-between px-6 pb-4 pt-6">
        <p className="eyebrow">Your documents</p>
        <span className="text-[11px] text-muted">{documents.filter((d) => d.isLatest).length} live</span>
      </div>

      <div className="px-6">
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            pick(event.dataTransfer.files[0]);
          }}
          className={`w-full rounded-xl border border-dashed px-4 py-6 text-center transition-colors ${
            dragging ? "border-white/60 bg-white/[0.06]" : "border-line hover:border-white/35"
          }`}
        >
          <span className="block text-[11px] uppercase tracking-[0.18em] text-[#e6e4df]">
            {busy ? "Working" : "Drop a file or click"}
          </span>
          <span className="mt-2 block text-[10px] uppercase tracking-[0.16em] text-muted">
            PDF · DOCX · TXT · MD · 25 MB
          </span>
        </button>
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,.docx,.txt,.md,.markdown"
          className="hidden"
          onChange={(event) => {
            pick(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
        <input
          ref={replaceRef}
          type="file"
          accept=".pdf,.docx,.txt,.md,.markdown"
          className="hidden"
          onChange={(event) => {
            pick(event.target.files?.[0], replaceTarget ?? undefined);
            setReplaceTarget(null);
            event.target.value = "";
          }}
        />
      </div>

      <div className="scroll-thin mt-5 flex-1 overflow-y-auto px-3 pb-6">
        {documents.length === 0 ? (
          <p className="px-3 text-[12px] leading-relaxed text-muted">
            No documents yet. Upload one to start asking questions.
          </p>
        ) : null}

        <ul className="space-y-1">
          {documents.map((document) => (
            <li key={document.id} className="rounded-xl px-3 py-3 hover:bg-white/[0.03]">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-medium text-[#eeece7]">{document.title}</p>
                  <p className="mt-1 text-[11px] text-muted">{metaLine(document)}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    title="Upload a new version of this document"
                    onClick={() => {
                      setReplaceTarget(document.id);
                      replaceRef.current?.click();
                    }}
                    className="rounded-full border border-line px-2 py-1 text-[9px] uppercase tracking-[0.14em] text-muted transition-colors hover:border-white/40 hover:text-white"
                  >
                    New version
                  </button>
                  <button
                    type="button"
                    title="Delete permanently"
                    onClick={() => {
                      if (window.confirm(`Delete "${document.title}" and every passage from it?`)) {
                        void onDelete(document.id);
                      }
                    }}
                    className="rounded-full border border-line px-2 py-1 text-[11px] leading-none text-muted transition-colors hover:border-[#fb6443]/60 hover:text-[#ffb4a3]"
                  >
                    ×
                  </button>
                </div>
              </div>

              <div className="mt-2 flex flex-wrap gap-1.5">
                {document.isLatest ? (
                  <span className="badge border-white/25 text-[#dcdce2]">Live</span>
                ) : (
                  <span className="badge">Superseded</span>
                )}
                {document.flaggedChunks > 0 ? (
                  <span className="badge border-[#fb6443]/50 text-[#ffb4a3]" title="Contains text that reads like instructions; it is treated as data.">
                    Instruction-like text
                  </span>
                ) : null}
                {document.status === "failed" && document.error ? (
                  <span className="badge border-[#fb6443]/50 text-[#ffb4a3]" title={document.error}>
                    Failed
                  </span>
                ) : null}
              </div>
              {document.status === "failed" && document.error ? (
                <p className="mt-2 text-[11px] leading-relaxed text-[#ffb4a3]">{document.error}</p>
              ) : null}
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
}
