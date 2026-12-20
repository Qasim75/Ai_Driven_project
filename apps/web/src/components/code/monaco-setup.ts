/**
 * Bundles Monaco locally instead of loading it from a CDN (fixes the Module 1 issue where
 * /student/workspace failed on networks that block cdn.jsdelivr.net).
 * Only the core editor and the basic syntax highlighters for our five languages are included.
 */
import * as monaco from "monaco-editor/esm/vs/editor/editor.api";
import "monaco-editor/esm/vs/basic-languages/python/python.contribution";
import "monaco-editor/esm/vs/basic-languages/cpp/cpp.contribution";
import "monaco-editor/esm/vs/basic-languages/java/java.contribution";
import "monaco-editor/esm/vs/basic-languages/javascript/javascript.contribution";
import EditorWorker from "monaco-editor/esm/vs/editor/editor.worker?worker";
import { loader } from "@monaco-editor/react";

self.MonacoEnvironment = { getWorker: () => new EditorWorker() };
loader.config({ monaco });

monaco.editor.defineTheme("violet-nexus", {
  base: "vs-dark",
  inherit: true,
  rules: [
    { token: "keyword", foreground: "C4B5FD" },
    { token: "string", foreground: "34D399" },
    { token: "number", foreground: "FBBF24" },
    { token: "comment", foreground: "6B6185", fontStyle: "italic" },
  ],
  colors: {
    "editor.background": "#100B1F",
    "editor.lineHighlightBackground": "#1B1430",
    "editorLineNumber.foreground": "#4A3F66",
    "editorLineNumber.activeForeground": "#C4B5FD",
    "editor.selectionBackground": "#6D28D955",
    "editorCursor.foreground": "#8B5CF6",
  },
});
