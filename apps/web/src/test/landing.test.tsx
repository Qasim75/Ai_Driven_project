import { screen } from "@testing-library/react";
import { LandingPage } from "@/pages/LandingPage";
import { renderWithAuth } from "./utils";

beforeAll(() => {
  // framer-motion whileInView needs IntersectionObserver
  globalThis.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } } as unknown as typeof IntersectionObserver;
});

describe("LandingPage", () => {
  it("renders the hero CTAs and marks statistics as demo values", () => {
    renderWithAuth(<LandingPage />);
    expect(screen.getByRole("link", { name: /Get Started/ })).toHaveAttribute("href", "/register");
    expect(screen.getByRole("link", { name: "Explore Platform" })).toHaveAttribute("href", "#features");
    expect(screen.getByText("Demo values")).toBeInTheDocument();
  });
});
