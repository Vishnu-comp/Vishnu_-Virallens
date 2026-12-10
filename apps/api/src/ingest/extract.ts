import mammoth from "mammoth";
import pdfParse from "pdf-parse/lib/pdf-parse.js";
import { normalizeWhitespace } from "../lib/text";

export interface PageText {
  page: number;
  text: string;
}

export interface ExtractedDocument {
  pages: PageText[];
  pageCount: number;
  kind: "pdf" | "docx" | "text";
}

export const SUPPORTED_EXTENSIONS = [".pdf", ".docx", ".txt", ".md", ".markdown"];

export function extensionOf(filename: string): string {
  const idx = filename.lastIndexOf(".");
  return idx === -1 ? "" : filename.slice(idx).toLowerCase();
}

/**
 * PDF text extraction keeps the layout signal we need for tables: text runs on
 * the same baseline become one line, and wide horizontal gaps become runs of
 * spaces so the chunker can tell a table row from a sentence.
 */
async function extractPdf(buffer: Buffer): Promise<ExtractedDocument> {
  const pages: PageText[] = [];
  const options = {
    // pdf.js is asked page by page so every chunk can carry a real page number.
    pagerender: async (pageData: any): Promise<string> => {
      const content = await pageData.getTextContent({
        normalizeWhitespace: false,
        disableCombineTextItems: false,
      });
      const items = (content.items || []) as Array<any>;
      let out = "";
      let lastY: number | null = null;
      let prevRight: number | null = null;
      for (const item of items) {
        const str = typeof item.str === "string" ? item.str : "";
        if (!str) continue;
        const x = Number(item.transform?.[4] ?? 0);
        const y = Number(item.transform?.[5] ?? 0);
        const width = Number(item.width ?? 0);
        if (lastY === null || Math.abs(y - lastY) > 2) {
          out += `${out ? "\n" : ""}${str}`;
          prevRight = x + width;
        } else {
          const gap = x - (prevRight ?? x);
          if (gap > 18) out += `   ${str}`;
          else if (gap > 1.5) out += ` ${str}`;
          else out += str;
          prevRight = Math.max(prevRight ?? 0, x + width);
        }
        lastY = y;
      }
      pages.push({ page: pages.length + 1, text: normalizeWhitespace(out) });
      return out;
    },
  };

  const result = await pdfParse(buffer, options as any);
  const pageCount = pages.length || result.numpages || 1;
  if (pages.length === 0) {
    pages.push({ page: 1, text: normalizeWhitespace(result.text || "") });
  }
  return { pages, pageCount, kind: "pdf" };
}

export async function extractDocument(buffer: Buffer, filename: string): Promise<ExtractedDocument> {
  const ext = extensionOf(filename);
  if (ext === ".pdf") {
    return extractPdf(buffer);
  }
  if (ext === ".docx") {
    const { value } = await mammoth.extractRawText({ buffer });
    return { pages: [{ page: 1, text: normalizeWhitespace(value) }], pageCount: 1, kind: "docx" };
  }
  if (ext === ".txt" || ext === ".md" || ext === ".markdown") {
    const text = normalizeWhitespace(buffer.toString("utf8"));
    return { pages: [{ page: 1, text }], pageCount: 1, kind: "text" };
  }
  throw new Error(`Unsupported file type: ${ext || filename}`);
}
