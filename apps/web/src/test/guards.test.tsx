import { Route } from "react-router-dom";
import { screen } from "@testing-library/react";
import { RequireRole } from "@/components/layout/guards";
import { fakeUser, renderWithAuth } from "./utils";

const routes = (
  <>
    <Route element={<RequireRole roles={["ADMIN"]} />}><Route path="/admin" element={<p>admin area</p>} /></Route>
    <Route element={<RequireRole roles={["TEACHER"]} />}><Route path="/teacher" element={<p>teacher area</p>} /></Route>
    <Route path="/login" element={<p>user login</p>} />
    <Route path="/teacher/login" element={<p>teacher login</p>} />
    <Route path="/admin/login" element={<p>admin login</p>} />
    <Route path="/student" element={<p>student home</p>} />
  </>
);

describe("RequireRole", () => {
  it("sends anonymous visitors of admin routes to the admin login", () => {
    renderWithAuth(null, { path: "/admin", routes });
    expect(screen.getByText("admin login")).toBeInTheDocument();
  });
  it("sends anonymous visitors of teacher routes to the teacher login", () => {
    renderWithAuth(null, { path: "/teacher", routes });
    expect(screen.getByText("teacher login")).toBeInTheDocument();
  });
  it("redirects a student away from admin routes to their own home", () => {
    renderWithAuth(null, { path: "/admin", routes, user: fakeUser("STUDENT") });
    expect(screen.getByText("student home")).toBeInTheDocument();
    expect(screen.queryByText("admin area")).not.toBeInTheDocument();
  });
  it("shows a retry screen instead of logging out when the session check fails", () => {
    renderWithAuth(null, { path: "/teacher", routes, status: "error" });
    expect(screen.getByText(/couldn't check your session/)).toBeInTheDocument();
    expect(screen.queryByText("teacher login")).not.toBeInTheDocument();
  });
  it("lets the matching role through", () => {
    renderWithAuth(null, { path: "/teacher", routes, user: fakeUser("TEACHER") });
    expect(screen.getByText("teacher area")).toBeInTheDocument();
  });
});
