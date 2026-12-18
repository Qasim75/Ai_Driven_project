import { Link } from "react-router-dom";
import { buttonVariants } from "@/components/ui/button";

export function NotFoundPage() {
  return (
    <main className="bg-grid grid min-h-screen place-items-center px-6 text-center">
      <div>
        <p className="font-mono text-sm text-bad">verdict: 404 NOT_FOUND</p>
        <h1 className="mt-3 text-4xl font-semibold">This route has no test cases.</h1>
        <p className="mt-2 text-text-muted">The page you asked for doesn’t exist.</p>
        <Link to="/" className={buttonVariants({ className: "mt-8" })}>Back to the arena</Link>
      </div>
    </main>
  );
}
