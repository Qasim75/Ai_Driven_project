import { Link } from "react-router-dom";
import { AuthShell } from "@/components/layout/AuthShell";
import { LoginForm } from "@/components/auth/LoginForm";

export function LoginPage() {
  return (
    <AuthShell title="Welcome back" subtitle="Sign in to continue to your workspace."
      footer={<div className="space-y-2">
        <p>New student? <Link to="/register" className="text-violet-lav hover:underline">Create an account</Link></p>
        <p>Teacher? <Link to="/teacher/login" className="text-violet-lav hover:underline">Use the teacher studio sign-in</Link></p>
      </div>}>
      <LoginForm portal="user" />
    </AuthShell>
  );
}
