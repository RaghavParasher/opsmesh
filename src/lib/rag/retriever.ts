import type { RagCitation, RunbookDoc } from "@/lib/types";

const STOPWORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "from",
  "that",
  "this",
  "when",
  "into",
  "after",
  "before",
  "error",
  "warn",
  "info",
  "const",
  "await",
  "return",
  "async",
  "function"
]);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, " ")
    .split(/\s+/)
    .filter((token) => token.length >= 2 && !STOPWORDS.has(token));
}

/**
 * Pure-TypeScript BM25 retriever over engineering runbooks & past postmortems.
 */
export function retrieveRunbooks(
  query: string,
  docs: RunbookDoc[],
  topK = 3
): RagCitation[] {
  const queryTerms = Array.from(new Set(tokenize(query)));
  if (queryTerms.length === 0 || docs.length === 0) return [];

  const docTokens = docs.map((doc) => {
    const combined = `${doc.title} ${doc.tags.join(" ")} ${doc.symptoms} ${doc.remediation} ${doc.content}`;
    return tokenize(combined);
  });

  const avgDocLen =
    docTokens.reduce((sum, tokens) => sum + tokens.length, 0) / docTokens.length;

  const k1 = 1.5;
  const b = 0.75;
  const N = docs.length;

  const scores = docs.map((doc, idx) => {
    const tokens = docTokens[idx];
    const docLen = tokens.length || 1;
    const freqMap = new Map<string, number>();
    for (const t of tokens) {
      freqMap.set(t, (freqMap.get(t) ?? 0) + 1);
    }

    let score = 0;
    for (const term of queryTerms) {
      const df = docTokens.filter((dt) => dt.includes(term)).length;
      if (df === 0) continue;
      const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
      const tf = freqMap.get(term) ?? 0;
      if (tf === 0) continue;
      const numerator = tf * (k1 + 1);
      const denominator = tf + k1 * (1 - b + (b * docLen) / avgDocLen);
      score += idf * (numerator / denominator);
    }

    // Small tag-match boost for exact operational identifiers
    const tagSet = new Set(doc.tags.map((t) => t.toLowerCase()));
    for (const term of queryTerms) {
      if (tagSet.has(term)) score += 0.65;
    }

    return {
      doc,
      score: Number(score.toFixed(3))
    };
  });

  return scores
    .filter((entry) => entry.score > 0)
    .sort((a, bScore) => bScore.score - a.score)
    .slice(0, topK)
    .map(({ doc, score }) => ({
      id: doc.id,
      title: doc.title,
      category: doc.category,
      score,
      excerpt: `${doc.symptoms} Remediation: ${doc.remediation}`
    }));
}
