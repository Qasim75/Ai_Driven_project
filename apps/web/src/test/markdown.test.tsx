import { render } from "@testing-library/react";
import { Markdown } from "@/components/markdown/Markdown";

describe("Markdown (XSS safety)", () => {
  it("does not render raw HTML, scripts, event handlers or javascript: links", () => {
    const evil = [
      "<script>window.__pwned = true</script>",
      '<img src="x" onerror="window.__pwned = true">',
      "[click me](javascript:window.__pwned=true)",
      '<a href="javascript:alert(1)">raw link</a>',
      "![img](javascript:alert(1))",
    ].join("\n\n");
    const { container } = render(<Markdown source={evil} />);
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("img[onerror]")).toBeNull();
    for (const a of container.querySelectorAll("a")) expect(a.getAttribute("href") ?? "").not.toMatch(/^javascript:/i);
    for (const img of container.querySelectorAll("img")) expect(img.getAttribute("src") ?? "").not.toMatch(/^javascript:/i);
    expect(container.textContent).toContain("<script>"); // shown as text, not executed
    expect((window as unknown as { __pwned?: boolean }).__pwned).toBeUndefined();
  });

  it("renders GFM tables, code blocks and math", () => {
    const { container } = render(<Markdown source={"| a | b |\n|---|---|\n| 1 | 2 |\n\n```py\nprint(1)\n```\n\nInline $x^2$ and\n\n$$\\sum_{i=1}^n i$$"} />);
    expect(container.querySelector("table td")?.textContent).toBe("1");
    expect(container.querySelector("pre code")?.textContent).toContain("print(1)");
    expect(container.querySelectorAll(".katex").length).toBeGreaterThanOrEqual(2);
  });

  it("opens links in a new tab without opener access", () => {
    const { container } = render(<Markdown source="[docs](https://example.edu)" />);
    const a = container.querySelector("a")!;
    expect(a.getAttribute("rel")).toContain("noopener");
    expect(a.getAttribute("target")).toBe("_blank");
  });
});
