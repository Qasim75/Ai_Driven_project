import type { OutputComparison } from "./types";

/** CRLF and lone CR become LF. Always applied: line-ending style never decides correctness. */
export const normalizeNewlines = (s: string) => s.replace(/\r\n?/g, "\n");

/** Trailing spaces/tabs on each line and trailing blank lines are ignored; leading and inner whitespace still matter. */
export function canonicalTrailing(s: string) {
  const lines = normalizeNewlines(s).split("\n").map((l) => l.replace(/[ \t]+$/, ""));
  while (lines.length && lines[lines.length - 1] === "") lines.pop();
  return lines.join("\n");
}

const tokens = (s: string) => normalizeNewlines(s).split(/\s+/).filter(Boolean);

/**
 * Compares program output with the expected output.
 * - EXACT: identical after newline normalisation (a missing/extra final newline is a difference).
 * - TRAILING_WHITESPACE (default): see canonicalTrailing. "1 2" ≠ "1  2", but "1 2  \n\n" = "1 2".
 * - TOKENS: same whitespace-separated tokens in the same order (layout ignored entirely).
 * Never trims inside lines and never ignores case, so answers can't be changed in meaning.
 */
export function outputsMatch(actual: string, expected: string, mode: OutputComparison = "TRAILING_WHITESPACE"): boolean {
  if (mode === "EXACT") return normalizeNewlines(actual) === normalizeNewlines(expected);
  if (mode === "TOKENS") {
    const a = tokens(actual), e = tokens(expected);
    if (a.length !== e.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== e[i]) return false;
    return true;
  }
  return canonicalTrailing(actual) === canonicalTrailing(expected);
}

/** Output size in bytes (UTF-8). */
export const byteLength = (s: string) => Buffer.byteLength(s, "utf8");
