import { useMemo } from "react";

const SNIPPETS = [
  "def solve(n):", "for i in range(n):", "return dp[n]", "int main() {", "cin >> t;", "while (lo < hi)",
  "const ans = []", "Map<K,V> seen", "assert out == exp", "O(n log n)", "if (memo[i])", "heapq.heappush",
  "std::sort(a, a+n)", "fn main() {", "PASSED 12/12", "verdict: AC", "hidden case #7", "time: 31ms",
];

/** Slow-drifting columns of code fragments behind the hero. Decorative only. */
export function CodeRain({ columns = 7 }: { columns?: number }) {
  const cols = useMemo(
    () => Array.from({ length: columns }, (_, c) => Array.from({ length: 28 }, (_, r) => SNIPPETS[(c * 7 + r * 3) % SNIPPETS.length])),
    [columns],
  );
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden [mask-image:radial-gradient(ellipse_at_center,black_20%,transparent_75%)]">
      <div className="flex h-full justify-between px-4 opacity-[.22]">
        {cols.map((lines, i) => (
          <div key={i} className="animate-drift font-mono text-[11px] leading-7 text-violet-lav" style={{ animationDuration: `${36 + i * 6}s`, animationDelay: `-${i * 4}s` }}>
            {[...lines, ...lines].map((l, j) => <div key={j} className={j % 9 === 0 ? "text-ok" : undefined}>{l}</div>)}
          </div>
        ))}
      </div>
    </div>
  );
}
