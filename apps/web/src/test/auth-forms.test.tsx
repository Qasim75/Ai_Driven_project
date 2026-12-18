import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LoginPage } from "@/pages/auth/LoginPage";
import { RegisterPage } from "@/pages/auth/RegisterPage";
import { renderWithAuth } from "./utils";

describe("LoginPage", () => {
  it("shows validation errors and does not call login with empty input", async () => {
    const { auth } = renderWithAuth(<LoginPage />);
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(screen.getByText("Enter a valid email address")).toBeInTheDocument();
    expect(screen.getByText("Password is required")).toBeInTheDocument();
    expect(auth.login).not.toHaveBeenCalled();
  });
  it("shows the server error message on failed login", async () => {
    const { auth } = renderWithAuth(<LoginPage />);
    auth.login.mockRejectedValueOnce(new Error("Invalid email or password"));
    await userEvent.type(screen.getByLabelText("Email"), "a@b.dev");
    await userEvent.type(screen.getByLabelText("Password"), "whatever1");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Invalid email or password")).toBeInTheDocument();
  });
});

describe("RegisterPage", () => {
  it("lets the user pick a teacher role and submits it", async () => {
    const { auth } = renderWithAuth(<RegisterPage />);
    auth.register.mockResolvedValueOnce({ role: "TEACHER" });
    await userEvent.click(screen.getByRole("radio", { name: /Teacher/ }));
    await userEvent.type(screen.getByLabelText("Full name"), "Grace Hopper");
    await userEvent.type(screen.getByLabelText("Email"), "grace@test.dev");
    await userEvent.type(screen.getByLabelText("Password"), "Cobol1959");
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(auth.register).toHaveBeenCalledWith({ name: "Grace Hopper", email: "grace@test.dev", password: "Cobol1959", role: "TEACHER" });
  });
  it("rejects a password without a number", async () => {
    renderWithAuth(<RegisterPage />);
    await userEvent.type(screen.getByLabelText("Full name"), "Grace Hopper");
    await userEvent.type(screen.getByLabelText("Email"), "grace@test.dev");
    await userEvent.type(screen.getByLabelText("Password"), "onlyletters");
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(screen.getByText("Password must contain a number")).toBeInTheDocument();
  });
});
