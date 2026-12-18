import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LoginPage } from "@/pages/auth/LoginPage";
import { TeacherLoginPage } from "@/pages/auth/TeacherLoginPage";
import { RegisterPage } from "@/pages/auth/RegisterPage";
import { ForgotPasswordPage } from "@/pages/auth/ForgotPasswordPage";
import { ApiRequestError } from "@/lib/api";
import { renderWithAuth } from "./utils";

const fetchMock = vi.fn();
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); });
afterEach(() => vi.unstubAllGlobals());
const json = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));

describe("LoginPage", () => {
  it("validates before calling the API", async () => {
    const { auth } = renderWithAuth(<LoginPage />);
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(screen.getByText("Enter a valid email address")).toBeInTheDocument();
    expect(screen.getByText("Password is required")).toBeInTheDocument();
    expect(auth.login).not.toHaveBeenCalled();
  });

  it("toggles password visibility", async () => {
    renderWithAuth(<LoginPage />);
    const field = screen.getByLabelText("Password");
    expect(field).toHaveAttribute("type", "password");
    await userEvent.click(screen.getByRole("button", { name: "Show password" }));
    expect(field).toHaveAttribute("type", "text");
    await userEvent.click(screen.getByRole("button", { name: "Hide password" }));
    expect(field).toHaveAttribute("type", "password");
  });

  it("sends remember + portal, and offers to resend verification for unverified accounts", async () => {
    const { auth } = renderWithAuth(<LoginPage />);
    auth.login.mockRejectedValueOnce(new ApiRequestError(403, "EMAIL_NOT_VERIFIED", "Verify your email address before signing in."));
    fetchMock.mockReturnValueOnce(json(200, { message: "ok" }));
    await userEvent.type(screen.getByLabelText("Email"), "a@b.dev");
    await userEvent.type(screen.getByLabelText("Password"), "whatever1");
    await userEvent.click(screen.getByLabelText("Keep me signed in"));
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(auth.login).toHaveBeenCalledWith({ email: "a@b.dev", password: "whatever1", remember: true, portal: "user" });
    await userEvent.click(await screen.findByRole("button", { name: "Resend verification email" }));
    expect(await screen.findByText(/a new link is on its way/)).toBeInTheDocument();
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/v1/auth/resend-verification");
  });

  it("teacher page logs in through the teacher portal", async () => {
    const { auth } = renderWithAuth(<TeacherLoginPage />);
    auth.login.mockRejectedValueOnce(new Error("Invalid email or password"));
    await userEvent.type(screen.getByLabelText("Email"), "t@uni.edu");
    await userEvent.type(screen.getByLabelText("Password"), "Teach3rPass");
    await userEvent.click(screen.getByRole("button", { name: "Enter studio" }));
    expect(auth.login).toHaveBeenCalledWith(expect.objectContaining({ portal: "teacher" }));
    expect(await screen.findByText("Invalid email or password")).toBeInTheDocument();
  });
});

describe("RegisterPage", () => {
  it("has no role choice, checks confirmation, posts with the CSRF header and shows the check-email screen", async () => {
    renderWithAuth(<RegisterPage />);
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Full name"), "Grace Hopper");
    await userEvent.type(screen.getByLabelText("Email"), "grace@test.dev");
    await userEvent.type(screen.getByLabelText("Password"), "Cobol1959");
    await userEvent.type(screen.getByLabelText("Confirm password"), "Cobol1958");
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(screen.getByText("Passwords do not match")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    fetchMock.mockReturnValueOnce(json(201, { email: "grace@test.dev" }));
    await userEvent.clear(screen.getByLabelText("Confirm password"));
    await userEvent.type(screen.getByLabelText("Confirm password"), "Cobol1959");
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByText("Check your inbox")).toBeInTheDocument();
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/v1/auth/register");
    expect((init as RequestInit).headers).toMatchObject({ "X-VN-CSRF": "1" });
  });

  it("shows server field errors (duplicate email)", async () => {
    renderWithAuth(<RegisterPage />);
    fetchMock.mockReturnValueOnce(json(409, { error: { code: "CONFLICT", message: "An account with this email already exists" } }));
    await userEvent.type(screen.getByLabelText("Full name"), "Grace Hopper");
    await userEvent.type(screen.getByLabelText("Email"), "grace@test.dev");
    await userEvent.type(screen.getByLabelText("Password"), "Cobol1959");
    await userEvent.type(screen.getByLabelText("Confirm password"), "Cobol1959");
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByText("An account with this email already exists")).toBeInTheDocument();
  });
});

describe("ForgotPasswordPage", () => {
  it("shows the server's generic message", async () => {
    renderWithAuth(<ForgotPasswordPage />);
    fetchMock.mockReturnValueOnce(json(200, { message: "If an account matches that email, we've sent a message to it." }));
    await userEvent.type(screen.getByLabelText("Email"), "who@test.dev");
    await userEvent.click(screen.getByRole("button", { name: "Send reset link" }));
    await waitFor(() => expect(screen.getByText(/If an account matches/)).toBeInTheDocument());
  });
});
