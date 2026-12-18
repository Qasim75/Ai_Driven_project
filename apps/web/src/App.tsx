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
import { StudentLayout } from "@/components/layout/StudentLayout";
import { TeacherLayout } from "@/components/layout/TeacherLayout";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { StudentDashboard } from "@/pages/student/StudentDashboard";
import { TeacherDashboard } from "@/pages/teacher/TeacherDashboard";
import { AdminDashboard } from "@/pages/admin/AdminDashboard";
import { AdminUsersPage } from "@/pages/admin/AdminUsersPage";
import { AdminSettingsPage } from "@/pages/admin/AdminSettingsPage";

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
      </Route>

      <Route element={<RequireRole roles={["STUDENT"]} />}>
        <Route element={<StudentLayout />}>
          <Route path="/student" element={<StudentDashboard />} />
          <Route path="/student/workspace" element={<Suspense fallback={<LoadingState label="Loading editor…" />}><WorkspacePage /></Suspense>} />
        </Route>
      </Route>

      <Route element={<RequireRole roles={["TEACHER"]} />}>
        <Route element={<TeacherLayout />}>
          <Route path="/teacher" element={<TeacherDashboard />} />
        </Route>
      </Route>

      <Route element={<RequireRole roles={["ADMIN"]} />}>
        <Route element={<AdminLayout />}>
          <Route path="/admin" element={<AdminDashboard />} />
          <Route path="/admin/users" element={<AdminUsersPage />} />
          <Route path="/admin/settings" element={<AdminSettingsPage />} />
        </Route>
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
