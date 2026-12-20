import { lazy, Suspense } from "react";
import { Route, Routes } from "react-router-dom";
import { GuestOnly, RequireRole } from "@/components/layout/guards";
import { LoadingState } from "@/components/ui/states";
import { LandingPage } from "@/pages/LandingPage";
import { NotFoundPage } from "@/pages/NotFoundPage";
import { LoginPage } from "@/pages/auth/LoginPage";
import { RegisterPage } from "@/pages/auth/RegisterPage";
import { ForgotPasswordPage } from "@/pages/auth/ForgotPasswordPage";
import { AdminLoginPage } from "@/pages/auth/AdminLoginPage";
import { TeacherLoginPage } from "@/pages/auth/TeacherLoginPage";
import { ResetPasswordPage } from "@/pages/auth/ResetPasswordPage";
import { VerifyEmailPage } from "@/pages/auth/VerifyEmailPage";
import { AcceptInvitePage } from "@/pages/auth/AcceptInvitePage";
import { AccountPage } from "@/pages/account/AccountPage";
import { AdminImportPage } from "@/pages/admin/AdminImportPage";
import { StudentLayout } from "@/components/layout/StudentLayout";
import { TeacherLayout } from "@/components/layout/TeacherLayout";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { StudentDashboard } from "@/pages/student/StudentDashboard";
import { TeacherDashboard } from "@/pages/teacher/TeacherDashboard";
import { AdminDashboard } from "@/pages/admin/AdminDashboard";
import { AdminUsersPage } from "@/pages/admin/AdminUsersPage";
import { AdminSettingsPage } from "@/pages/admin/AdminSettingsPage";
import type { ComponentType, ReactNode } from "react";

/** Route-level code splitting for the Module 3 pages (Markdown/KaTeX and Monaco stay out of the main bundle). */
const lazyNamed = <M extends Record<string, unknown>, K extends keyof M>(load: () => Promise<M>, name: K) =>
  lazy(() => load().then((m) => ({ default: m[name] as ComponentType })));
const ProblemLibraryPage = lazyNamed(() => import("@/pages/teacher/problems/ProblemLibraryPage"), "ProblemLibraryPage");
const QuestionBankPage = lazyNamed(() => import("@/pages/teacher/problems/QuestionBankPage"), "QuestionBankPage");
const ProblemCreatePage = lazyNamed(() => import("@/pages/teacher/problems/ProblemEditorPage"), "ProblemCreatePage");
const ProblemEditorPage = lazyNamed(() => import("@/pages/teacher/problems/ProblemEditorPage"), "ProblemEditorPage");
const TestListPage = lazyNamed(() => import("@/pages/teacher/tests/TestListPage"), "TestListPage");
const TestCreatePage = lazyNamed(() => import("@/pages/teacher/tests/TestBuilderPage"), "TestCreatePage");
const TestBuilderPage = lazyNamed(() => import("@/pages/teacher/tests/TestBuilderPage"), "TestBuilderPage");
const StudentTestPage = lazyNamed(() => import("@/pages/student/StudentTestPage"), "StudentTestPage");
const StudentProblemsPage = lazyNamed(() => import("@/pages/student/StudentProblemsPage"), "StudentProblemsPage");
const StudentProblemPage = lazyNamed(() => import("@/pages/student/StudentProblemPage"), "StudentProblemPage");
const page = (node: ReactNode) => <Suspense fallback={<LoadingState />}>{node}</Suspense>;

// Monaco is heavy: load the workspace only when visited.
const WorkspacePage = lazy(() => import("@/pages/student/WorkspacePage"));

export function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route element={<GuestOnly />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/admin/login" element={<AdminLoginPage />} />
        <Route path="/teacher/login" element={<TeacherLoginPage />} />
      </Route>
      {/* Token pages work whether or not someone is signed in. */}
      <Route path="/verify-email" element={<VerifyEmailPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/invite" element={<AcceptInvitePage />} />

      <Route element={<RequireRole roles={["STUDENT"]} />}>
        <Route element={<StudentLayout />}>
          <Route path="/student" element={<StudentDashboard />} />
          <Route path="/student/account" element={<AccountPage />} />
          <Route path="/student/tests/:id" element={page(<StudentTestPage />)} />
          <Route path="/student/problems" element={page(<StudentProblemsPage />)} />
          <Route path="/student/problems/:id" element={page(<StudentProblemPage />)} />
          <Route path="/student/workspace" element={<Suspense fallback={<LoadingState label="Loading editor…" />}><WorkspacePage /></Suspense>} />
        </Route>
      </Route>

      <Route element={<RequireRole roles={["TEACHER"]} />}>
        <Route element={<TeacherLayout />}>
          <Route path="/teacher" element={<TeacherDashboard />} />
          <Route path="/teacher/account" element={<AccountPage />} />
          <Route path="/teacher/problems" element={page(<ProblemLibraryPage />)} />
          <Route path="/teacher/problems/new" element={page(<ProblemCreatePage />)} />
          <Route path="/teacher/problems/:id" element={page(<ProblemEditorPage />)} />
          <Route path="/teacher/bank" element={page(<QuestionBankPage />)} />
          <Route path="/teacher/tests" element={page(<TestListPage />)} />
          <Route path="/teacher/tests/new" element={page(<TestCreatePage />)} />
          <Route path="/teacher/tests/:id" element={page(<TestBuilderPage />)} />
        </Route>
      </Route>

      <Route element={<RequireRole roles={["ADMIN"]} />}>
        <Route element={<AdminLayout />}>
          <Route path="/admin" element={<AdminDashboard />} />
          <Route path="/admin/users" element={<AdminUsersPage />} />
          <Route path="/admin/users/import" element={<AdminImportPage />} />
          <Route path="/admin/account" element={<AccountPage />} />
          <Route path="/admin/settings" element={<AdminSettingsPage />} />
        </Route>
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
