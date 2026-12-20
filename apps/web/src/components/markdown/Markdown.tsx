import ReactMarkdown, { defaultUrlTransform } from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import { cn } from "@/lib/cn";

/**
 * Safe Markdown: raw HTML in the source is NOT rendered (no rehype-raw), so <script>, <img onerror> etc.
 * appear as text. Link/image URLs pass through react-markdown's sanitizer, which drops javascript:/data: URLs.
 * Supports GFM tables, task lists, fenced code and $math$ / $$math$$ via KaTeX (KaTeX output is trusted markup, not user HTML).
 */
export function Markdown({ source, className }: { source: string; className?: string }) {
  return (
    <div className={cn("vn-markdown", className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[[rehypeKatex, { throwOnError: false, strict: "ignore", trust: false }]]}
        urlTransform={(url) => defaultUrlTransform(url)}
        components={{ a: ({ node: _n, ...p }) => <a {...p} target="_blank" rel="noopener noreferrer nofollow" /> }}
      >
        {source}
      </ReactMarkdown>
    </div>
  );
}
