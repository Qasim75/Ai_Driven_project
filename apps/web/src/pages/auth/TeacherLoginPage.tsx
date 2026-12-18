import { Link } from "react-router-dom";
import { AuthShell } from "@/components/layout/AuthShell";
import { LoginForm } from "@/components/auth/LoginForm";

export function TeacherLoginPage() {
  return (
    <AuthShell variant="teacher" title="Open your studio" subtitle="Teacher accounts are created by an administrator. Use the invitation email to set your password first."
      footer={<p>Student? <Link to="/login" className="text-violet-lav hover:underline">Sign in here</Link></p>}>
      <LoginForm portal="teacher" submitLabel="Enter studio" />
    </AuthShell>
  );
}
