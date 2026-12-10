"use client";

import type { Citation } from "@/lib/api";

export function CitationPanel({ citation, onClose }: { citation: Citation | null; onClose: () => void }) {
  if (!citation) return null;
  return (
    <div className="fixed inset-0 z-30 flex justify-end">
      <button type="button" aria-label="Close" onClick={onClose} className="flex-1 bg-black/60 backdrop-blur-sm" />
      <aside className="h-full w-full max-w-[440px] animate-rise overflow-y-auto border-l border-line bg-[#0a0a0c] p-7">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="eyebrow">Source {citation.index}</p>
            <h2 className="display mt-2 text-[20px] font-semibold uppercase leading-tight">{citation.title}</h2>
          </div>
          <button type="button" onClick={onClose} className="pill-ghost px-3 py-2 text-[10px]">
            Close
          </button>
        </div>

        <dl className="mt-6 grid grid-cols-2 gap-4 border-y border-line py-4">
          <div>
            <dt className="eyebrow">Version</dt>
            <dd className="mt-1 text-[13px] text-[#e4e2dd]">v{citation.version}</dd>
          </div>
          <div>
            <dt className="eyebrow">Page</dt>
            <dd className="mt-1 text-[13px] text-[#e4e2dd]">{citation.page}</dd>
          </div>
        </dl>

        <p className="eyebrow mt-6">Passage</p>
        <blockquote className="mt-3 border-l border-white/25 pl-4 text-[13px] leading-relaxed text-[#d6d4cf]">
          {citation.snippet}
        </blockquote>
      </aside>
    </div>
  );
}
