import { detectInjection, splitSentences } from "../lib/text";
import type { PageText } from "./extract";

export interface Chunk {
  ordinal: number;
  page: number;
  pageEnd: number;
  text: string;
  table: boolean;
  flagged: boolean;
}

export interface ChunkOptions {
  maxChars?: number;
  minChars?: number;
  overlapChars?: number;
}

const DEFAULTS = { maxChars: 1100, minChars: 280, overlapChars: 160 };

interface Block {
  text: string;
  table: boolean;
}

/** A line looks tabular when it has two or more wide gaps, or pipes. */
function isTableLine(line: string): boolean {
  const wideGaps = (line.match(/ {3,}/g) || []).length;
  const tabs = (line.match(/\t/g) || []).length;
  const pipes = (line.match(/\|/g) || []).length;
  return wideGaps + tabs >= 2 || pipes >= 2;
}

function looksLikeTable(block: string): boolean {
  const lines = block.split("\n").filter((l) => l.trim().length > 0);
  if (lines.length < 2) return false;
  const tabular = lines.filter(isTableLine).length;
  return tabular / lines.length >= 0.6;
}

function splitBlocks(pageText: string): Block[] {
  return pageText
    .split(/\n\s*\n/)
    .map((b) => b.trim())
    .filter((b) => b.length > 0)
    .map((text) => ({ text, table: looksLikeTable(text) }));
}

/** Split an oversized table into row groups, repeating the header row. */
function splitTable(block: string, maxChars: number): string[] {
  const lines = block.split("\n").filter((l) => l.trim().length > 0);
  const header = lines[0] ?? "";
  const rows = lines.slice(1);
  const parts: string[] = [];
  let current = header;
  for (const row of rows) {
    if (current.length + row.length + 1 > maxChars && current !== header) {
      parts.push(current);
      current = `${header}\n${row}`;
    } else {
      current = `${current}\n${row}`;
    }
  }
  if (current.trim().length > 0) parts.push(current);
  return parts;
}

function splitProse(block: string, maxChars: number): string[] {
  const sentences = splitSentences(block);
  if (sentences.length <= 1) {
    const parts: string[] = [];
    for (let i = 0; i < block.length; i += maxChars) parts.push(block.slice(i, i + maxChars));
    return parts;
  }
  const parts: string[] = [];
  let current = "";
  for (const sentence of sentences) {
    if (current.length + sentence.length + 1 > maxChars && current.length > 0) {
      parts.push(current.trim());
      current = sentence;
    } else {
      current = current ? `${current} ${sentence}` : sentence;
    }
  }
  if (current.trim().length > 0) parts.push(current.trim());
  return parts;
}

/**
 * Page-aware chunking: blocks are packed up to maxChars, tables are never cut
 * mid-row (and never given a text overlap, which would corrupt their columns),
 * and each chunk keeps the page it started on so a citation can say "page 7"
 * instead of "somewhere in the document".
 */
export function chunkDocument(pages: PageText[], options: ChunkOptions = {}): Chunk[] {
  const { maxChars, minChars, overlapChars } = { ...DEFAULTS, ...options };
  const chunks: Chunk[] = [];

  for (const page of pages) {
    const blocks = splitBlocks(page.text);
    let buffer = "";
    let bufferTable = false;
    let overlap = "";

    const flush = () => {
      const text = buffer.trim();
      if (text.length === 0) return;
      chunks.push({
        ordinal: chunks.length,
        page: page.page,
        pageEnd: page.page,
        text,
        table: bufferTable,
        flagged: detectInjection(text),
      });
      if (bufferTable) {
        overlap = "";
      } else {
        const tail = text.slice(-overlapChars);
        const boundary = tail.search(/[.!?\n]/);
        overlap = boundary > -1 ? tail.slice(boundary + 1).trim() : tail.trim();
      }
      buffer = "";
      bufferTable = false;
    };

    for (const block of blocks) {
      const pieces =
        block.text.length > maxChars
          ? block.table
            ? splitTable(block.text, maxChars)
            : splitProse(block.text, maxChars)
          : [block.text];

      for (const piece of pieces) {
        const carry = block.table ? "" : overlap;
        const candidate = buffer ? `${buffer}\n\n${piece}` : carry ? `${carry}\n\n${piece}` : piece;
        if (candidate.length > maxChars && buffer.trim().length >= minChars) {
          flush();
          const nextCarry = block.table ? "" : overlap;
          buffer = nextCarry ? `${nextCarry}\n\n${piece}` : piece;
          bufferTable = block.table;
        } else {
          buffer = candidate;
          bufferTable = bufferTable || block.table;
        }
      }
    }
    flush();
  }

  return chunks.map((chunk, index) => ({ ...chunk, ordinal: index }));
}
