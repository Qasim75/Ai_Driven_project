import { useState } from "react";
import Editor from "@monaco-editor/react";
import { Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { LoadingState } from "@/components/ui/states";

const STARTERS: Record<string, string> = {
  python: "def solve():\n    # write your solution here\n    pass\n\nif __name__ == \"__main__\":\n    solve()\n",
  cpp: "#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    // write your solution here\n    return 0;\n}\n",
  java: "public class Main {\n    public static void main(String[] args) {\n        // write your solution here\n    }\n}\n",
  javascript: "function solve(input) {\n  // write your solution here\n}\n",
};

/**
 * Monaco editor integration prepared for the solving module.
 * Run/Submit are intentionally disabled: code execution is not implemented in Module 1.
 */
export default function WorkspacePage() {
  const [lang, setLang] = useState("python");
  const [code, setCode] = useState<Record<string, string>>(STARTERS);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">Workspace</h1>
        <Badge tone="warn">Scratchpad · execution not available yet</Badge>
        <div className="ml-auto flex items-center gap-2">
          <label htmlFor="lang" className="sr-only">Language</label>
          <select id="lang" value={lang} onChange={(e) => setLang(e.target.value)} className="h-9 rounded-lg border border-ink-line bg-ink-surface px-3 font-mono text-sm">
            <option value="python">Python</option><option value="cpp">C++</option><option value="java">Java</option><option value="javascript">JavaScript</option>
          </select>
          <Button size="sm" disabled title="Code execution arrives in Module 4"><Play className="h-4 w-4" />Run</Button>
        </div>
      </div>
      <div className="overflow-hidden rounded-2xl border border-ink-line">
        <Editor height="60vh" theme="vs-dark" language={lang} value={code[lang]} loading={<LoadingState label="Loading editor…" />}
          onChange={(v) => setCode((c) => ({ ...c, [lang]: v ?? "" }))}
          options={{ fontSize: 14, fontFamily: "JetBrains Mono Variable, monospace", minimap: { enabled: false }, scrollBeyondLastLine: false, padding: { top: 16 } }} />
      </div>
      <p className="text-xs text-text-muted">Code here stays in this browser tab and is not saved or run. Problem solving and submission arrive in later modules.</p>
    </div>
  );
}
