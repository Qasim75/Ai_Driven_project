import { describe, expect, it } from "vitest";
import { canonicalTrailing, outputsMatch } from "../src/compare";

describe("output comparison", () => {
  it("TRAILING_WHITESPACE (default): line endings, trailing spaces and final newlines don't matter", () => {
    expect(outputsMatch("3\r\n", "3")).toBe(true);
    expect(outputsMatch("1 2  \n3\t\n\n\n", "1 2\n3")).toBe(true);
    expect(outputsMatch("a\rb", "a\nb")).toBe(true);
    expect(outputsMatch("", "\n")).toBe(true);
    expect(outputsMatch("", "")).toBe(true);
  });
  it("TRAILING_WHITESPACE keeps meaning: leading/inner whitespace, case and blank lines in the middle count", () => {
    expect(outputsMatch("1  2", "1 2")).toBe(false);
    expect(outputsMatch(" 3", "3")).toBe(false);
    expect(outputsMatch("Yes", "yes")).toBe(false);
    expect(outputsMatch("1\n\n2", "1\n2")).toBe(false);
    expect(outputsMatch("12", "1 2")).toBe(false);
    expect(outputsMatch("0", "")).toBe(false);
  });
  it("EXACT: only line endings are normalised", () => {
    expect(outputsMatch("3\r\n", "3\n", "EXACT")).toBe(true);
    expect(outputsMatch("3", "3\n", "EXACT")).toBe(false);
    expect(outputsMatch("3 ", "3", "EXACT")).toBe(false);
  });
  it("TOKENS: layout-insensitive", () => {
    expect(outputsMatch("1\n2   3\n", "1 2 3", "TOKENS")).toBe(true);
    expect(outputsMatch("1 2", "1 2 3", "TOKENS")).toBe(false);
    expect(outputsMatch("12", "1 2", "TOKENS")).toBe(false);
  });
  it("handles large outputs", () => {
    const big = Array.from({ length: 200_000 }, (_, i) => String(i)).join("\n");
    expect(outputsMatch(`${big}\n`, big)).toBe(true);
    expect(outputsMatch(`${big}x`, big)).toBe(false);
    expect(canonicalTrailing("a \nb\t\n").length).toBe(3);
  });
});
