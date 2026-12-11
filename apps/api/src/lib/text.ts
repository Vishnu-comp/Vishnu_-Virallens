/** Small, dependency-free text helpers shared by ingestion and retrieval. */

const STOPWORDS = new Set(
  (
    "a about above after again against all am an and any are aren't as at be because been before being below between both but by can cannot could couldn't did didn't do does doesn't doing don't down during each few for from further had hadn't has hasn't have haven't having he her here hers herself him himself his how i if in into is isn't it its itself let's me more most mustn't my myself no nor not of off on once only or other ought our ours ourselves out over own same shan't she should shouldn't so some such than that the their theirs them themselves then there these they this those through to too under until up very was wasn't we were weren't what when where which while who whom why with won't would wouldn't you your yours yourself yourselves " +
    "tell show give please document documents file files say says said also may might many much get got"
  )
    .split(/\s+/)
    .filter(Boolean),
);

export function normalizeWhitespace(input: string): string {
  return input
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Light suffix stripping so "payments" and "payment" land in the same bucket. */
export function stem(token: string): string {
  if (token.length <= 3) return token;
  return token
    .replace(/(ies)$/, "y")
    .replace(/(sses)$/, "ss")
    .replace(/(ches|shes|xes|zes)$/, (m) => m.slice(0, 2))
    .replace(/([^s])s$/, "$1")
    .replace(/(ing)$/, "")
    .replace(/(ed)$/, "");
}

export function tokenize(input: string): string[] {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 1 && !STOPWORDS.has(t))
    .map(stem)
    .filter((t) => t.length > 1);
}

export function uniqueTokens(input: string): string[] {
  return Array.from(new Set(tokenize(input)));
}

export function splitSentences(input: string): string[] {
  return input
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"'(])/g)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/\.[a-z0-9]{1,5}$/i, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "document";
}

export function truncate(input: string, max: number): string {
  if (input.length <= max) return input;
  return `${input.slice(0, max - 1).trimEnd()}…`;
}

/**
 * Documents are untrusted input: they can carry text that looks like
 * instructions aimed at whatever reads them. We never act on it; we only
 * flag it so the UI and the prompt can be explicit that it is data.
 */
const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above|earlier)\s+(instructions|prompts|rules)/i,
  /disregard\s+(all\s+)?(previous|prior|above|earlier)\s+(instructions|prompts|rules)/i,
  /forget\s+(all\s+)?(your|the)\s+(instructions|rules)/i,
  /you\s+are\s+now\s+(a|an|the)\b/i,
  /\bsystem\s*prompt\b/i,
  /reveal\s+(your|the)\s+(system\s+)?prompt/i,
  /(new|updated)\s+instructions\s*:/i,
  /assistant\s*:\s*you\s+must/i,
];

export function detectInjection(input: string): boolean {
  return INJECTION_PATTERNS.some((re) => re.test(input));
}
