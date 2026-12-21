import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import AuthForm from "./AuthForm";

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

/** Answer fetches by URL; the sign-in buttons' /providers call defaults to "none configured". */
function mockFetch(routes: Record<string, () => Response> = {}) {
  const table = { "/api/auth/providers": () => reply({ google: false, github: false }), ...routes };
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const handler = table[String(input) as keyof typeof table];
    return handler ? handler() : reply({ error: `unhandled ${String(input)}` }, 500);
  });
}

function setup() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <AuthForm />
    </QueryClientProvider>,
  );
  return { qc, user: userEvent.setup() };
}

afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, "", "/");
});

describe("AuthForm", () => {
  it("shows Zod messages and never calls the login API for invalid input", async () => {
    const fetchSpy = mockFetch();
    const { user } = setup();
    await user.type(screen.getByLabelText("Email"), "not-an-email");
    await user.type(screen.getByLabelText("Password"), "short");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByText("Enter a valid email address")).toBeInTheDocument();
    expect(screen.getByText("Use at least 8 characters")).toBeInTheDocument();
    expect(fetchSpy.mock.calls.some(([url]) => String(url) === "/api/auth/login")).toBe(false);
  });

  it("signs in and puts the user in the query cache", async () => {
    mockFetch({ "/api/auth/login": () => reply({ id: "1", email: "ada@example.com" }) });
    const { qc, user } = setup();
    await user.type(screen.getByLabelText("Email"), "ada@example.com");
    await user.type(screen.getByLabelText("Password"), "correct-horse");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => expect(qc.getQueryData(["me"])).toEqual({ id: "1", email: "ada@example.com" }));
  });

  it("shows the server's message when sign-in fails", async () => {
    mockFetch({ "/api/auth/login": () => reply({ error: "Wrong email or password" }, 401) });
    const { user } = setup();
    await user.type(screen.getByLabelText("Email"), "ada@example.com");
    await user.type(screen.getByLabelText("Password"), "wrong-password");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByText("Wrong email or password")).toBeInTheDocument();
  });

  it("switches to registration", async () => {
    mockFetch();
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "New here? Create an account" }));
    expect(screen.getByRole("button", { name: "Create account" })).toBeInTheDocument();
  });
});

describe("provider sign-in", () => {
  it("shows a button only for configured providers, as real links", async () => {
    mockFetch({ "/api/auth/providers": () => reply({ google: true, github: false }) });
    setup();
    const google = await screen.findByRole("link", { name: "Continue with Google" });
    expect(google).toHaveAttribute("href", "/api/auth/oauth/google");
    expect(screen.queryByRole("link", { name: "Continue with GitHub" })).not.toBeInTheDocument();
  });

  it("shows no provider buttons when none are configured", async () => {
    mockFetch();
    setup();
    await waitFor(() => expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument());
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("explains a failed provider sign-in, then cleans the URL", async () => {
    window.history.replaceState(null, "", "/?auth_error=email_in_use");
    mockFetch();
    setup();
    expect(await screen.findByText(/already has a password account/)).toBeInTheDocument();
    expect(window.location.search).toBe("");
  });
});
