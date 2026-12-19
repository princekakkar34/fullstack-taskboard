import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { credentialsSchema, type Credentials } from "../../shared/schemas";
import { api, ApiError } from "./api";
import ThemeToggle from "./ThemeToggle";

// The server redirects back to /?auth_error=<code> when a Google/GitHub sign-in doesn't complete.
const AUTH_ERRORS: Record<string, string> = {
  denied: "Sign-in was cancelled.",
  state: "That sign-in link expired. Please try again.",
  email_in_use: "That email already has a password account. Sign in with your password instead.",
  unverified: "Your provider hasn’t verified an email address for that account.",
  failed: "Couldn’t sign in with that provider. Please try again.",
};

export default function AuthForm() {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [authError] = useState(() => new URLSearchParams(window.location.search).get("auth_error"));
  const qc = useQueryClient();
  const providers = useQuery({ queryKey: ["providers"], queryFn: api.providers, staleTime: Infinity });
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<Credentials>({ resolver: zodResolver(credentialsSchema) });

  useEffect(() => {
    if (!authError) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("auth_error");
    window.history.replaceState(null, "", url); // so a refresh doesn't show the message again
  }, [authError]);

  const submit = useMutation({
    mutationFn: (c: Credentials) => (mode === "login" ? api.login(c) : api.register(c)),
    onSuccess: (user) => qc.setQueryData(["me"], user),
    onError: (e) => setError("root.server", { message: e instanceof ApiError ? e.message : "Something went wrong" }),
  });

  const title = mode === "login" ? "Sign in" : "Create account";
  const hasProviders = providers.data?.google || providers.data?.github;

  return (
    <main className="auth">
      <div className="auth-head">
        <h1>Taskboard</h1>
        <ThemeToggle />
      </div>
      {authError && <p className="error banner" role="alert">{AUTH_ERRORS[authError] ?? AUTH_ERRORS.failed}</p>}

      {hasProviders && (
        <div className="oauth">
          {/* Real links, not fetch(): the browser has to leave for Google/GitHub and come back. */}
          {providers.data?.google && <a className="btn" href="/api/auth/oauth/google">Continue with Google</a>}
          {providers.data?.github && <a className="btn" href="/api/auth/oauth/github">Continue with GitHub</a>}
          <p className="or">or use email</p>
        </div>
      )}

      {/* noValidate: let Zod produce the messages instead of the browser's built-in bubbles */}
      <form noValidate onSubmit={handleSubmit((values) => submit.mutate(values))}>
        <label htmlFor="email">Email</label>
        <input id="email" type="email" autoComplete="email" aria-invalid={!!errors.email} {...register("email")} />
        {errors.email && <p className="error" role="alert">{errors.email.message}</p>}

        <label htmlFor="password">Password</label>
        <input
          id="password"
          type="password"
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          aria-invalid={!!errors.password}
          {...register("password")}
        />
        {errors.password && <p className="error" role="alert">{errors.password.message}</p>}

        {errors.root?.server && <p className="error" role="alert">{errors.root.server.message}</p>}
        <button type="submit" className="primary" disabled={submit.isPending}>{title}</button>
      </form>
      <button className="link" onClick={() => setMode(mode === "login" ? "register" : "login")}>
        {mode === "login" ? "New here? Create an account" : "Have an account? Sign in"}
      </button>
    </main>
  );
}
