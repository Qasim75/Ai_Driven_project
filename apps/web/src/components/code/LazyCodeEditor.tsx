import { lazy, Suspense, type ComponentProps } from "react";
import { LoadingState } from "@/components/ui/states";

const CodeEditor = lazy(() => import("./CodeEditor"));

export function LazyCodeEditor(props: ComponentProps<typeof CodeEditor>) {
  return (
    <div className="overflow-hidden rounded-xl border border-ink-line">
      <Suspense fallback={<LoadingState label="Loading editor…" />}><CodeEditor {...props} /></Suspense>
    </div>
  );
}
