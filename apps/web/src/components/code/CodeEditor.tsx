import "./monaco-setup";
import Editor from "@monaco-editor/react";
import { LANGUAGE_INFO, type Language } from "@vn/shared";
import { LoadingState } from "@/components/ui/states";

/** Monaco editor, bundled locally. Import lazily (see LazyCodeEditor) to keep it out of the main bundle. */
export default function CodeEditor({ language, value, onChange, height = "360px", readOnly, ariaLabel }: {
  language: Language; value: string; onChange?: (v: string) => void; height?: string; readOnly?: boolean; ariaLabel?: string;
}) {
  return (
    <Editor height={height} theme="violet-nexus" language={LANGUAGE_INFO[language].monaco} value={value} loading={<LoadingState label="Loading editor…" />}
      onChange={(v) => onChange?.(v ?? "")}
      options={{
        readOnly, fontSize: 13, fontFamily: "JetBrains Mono Variable, monospace", minimap: { enabled: false }, scrollBeyondLastLine: false,
        padding: { top: 12 }, tabSize: 4, ariaLabel: ariaLabel ?? `${LANGUAGE_INFO[language].label} code editor`, automaticLayout: true,
      }} />
  );
}
