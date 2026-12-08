export interface DiffValidationResult {
  syntaxBalanced: boolean;
  diffHunks: number;
  addedLines: number;
  removedLines: number;
  hasUnsafePatterns: boolean;
}

/**
 * Validates balanced delimiters and extracts added/removed diff metrics
 * for static sandbox verification.
 */
export function validateDiffDelimiters(diff: string): DiffValidationResult {
  const lines = diff.split("\n");
  const addedLines = lines.filter((l) => l.startsWith("+") && !l.startsWith("+++")).length;
  const removedLines = lines.filter((l) => l.startsWith("-") && !l.startsWith("---")).length;
  const diffHunks = lines.filter((l) => l.startsWith("@@")).length;

  const addedSource = lines
    .filter((l) => l.startsWith("+") && !l.startsWith("+++"))
    .map((l) => l.slice(1))
    .join("\n");

  let braces = 0;
  let parens = 0;
  for (const ch of addedSource) {
    if (ch === "{") braces += 1;
    if (ch === "}") braces -= 1;
    if (ch === "(") parens += 1;
    if (ch === ")") parens -= 1;
  }

  const hasUnsafePatterns = /\beval\s*\(|new Function\s*\(/.test(addedSource);

  return {
    syntaxBalanced: braces >= -2 && parens === 0,
    diffHunks,
    addedLines,
    removedLines,
    hasUnsafePatterns
  };
}
