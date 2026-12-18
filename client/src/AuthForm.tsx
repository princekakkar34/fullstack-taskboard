import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { credentialsSchema, type Credentials } from "../../shared/schemas";
import { api, ApiError } from "./api";
import ThemeToggle from "./ThemeToggle";

export default function AuthForm() {
  const [mode, setMode] = useState<"login" | "register">("login");
  const qc = useQueryClient();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<Credentials>({ resolver: zodResolver(credentialsSchema) });

  const submit = useMutation({
    mutationFn: (c: Credentials) => (mode === "login" ? api.login(c) : api.register(c)),
    onSuccess: (user) => qc.setQueryData(["me"], user),
    onError: (e) => setError("root.server", { message: e instanceof ApiError ? e.message : "Something went wrong" }),
  });

  const title = mode === "login" ? "Sign in" : "Create account";

  return (
    <main className="auth">
      <div className="auth-head">
        <h1>Taskboard</h1>
        <ThemeToggle />
      </div>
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
