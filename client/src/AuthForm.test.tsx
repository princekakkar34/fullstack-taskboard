import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import AuthForm from "./AuthForm";

function setup() {
  const qc = new QueryClient();
  render(
    <QueryClientProvider client={qc}>
      <AuthForm />
    </QueryClientProvider>,
  );
  return { qc, user: userEvent.setup() };
}

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

afterEach(() => vi.restoreAllMocks());

describe("AuthForm", () => {
  it("shows Zod messages and never calls the API for invalid input", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const { user } = setup();
    await user.type(screen.getByLabelText("Email"), "not-an-email");
    await user.type(screen.getByLabelText("Password"), "short");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByText("Enter a valid email address")).toBeInTheDocument();
    expect(screen.getByText("Use at least 8 characters")).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("signs in and puts the user in the query cache", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(reply({ id: "1", email: "ada@example.com" }));
    const { qc, user } = setup();
    await user.type(screen.getByLabelText("Email"), "ada@example.com");
    await user.type(screen.getByLabelText("Password"), "correct-horse");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => expect(qc.getQueryData(["me"])).toEqual({ id: "1", email: "ada@example.com" }));
  });

  it("shows the server's message when sign-in fails", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(reply({ error: "Wrong email or password" }, 401));
    const { user } = setup();
    await user.type(screen.getByLabelText("Email"), "ada@example.com");
    await user.type(screen.getByLabelText("Password"), "wrong-password");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByText("Wrong email or password")).toBeInTheDocument();
  });

  it("switches to registration", async () => {
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "New here? Create an account" }));
    expect(screen.getByRole("button", { name: "Create account" })).toBeInTheDocument();
  });
});
