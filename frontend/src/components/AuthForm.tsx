"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { ApiError } from "@/lib/api";

type Mode = "login" | "register";

type Props = {
  mode: Mode;
  onSubmit: (values: { email: string; password: string; name?: string }) => Promise<void>;
};

export function AuthForm({ mode, onSubmit }: Props) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      await onSubmit({
        email,
        password,
        name: mode === "register" ? name || undefined : undefined,
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="vl-shell flex min-h-screen items-center justify-center px-4 py-10">
      <div className="vl-panel w-full max-w-md p-8">
        <Link href="/" className="font-display text-2xl text-ink-950">
          ViralLens
        </Link>
        <h1 className="mt-6 font-display text-3xl text-ink-950">
          {mode === "login" ? "Welcome back" : "Create your workspace"}
        </h1>
        <p className="mt-2 text-sm text-ink-600">
          {mode === "login"
            ? "Sign in to access your private documents."
            : "Start indexing documents and asking grounded questions."}
        </p>

        <form className="mt-8 space-y-4" onSubmit={handleSubmit}>
          {mode === "register" && (
            <label className="block space-y-1.5 text-sm">
              <span className="text-ink-700">Name</span>
              <input
                className="vl-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Optional"
                autoComplete="name"
              />
            </label>
          )}
          <label className="block space-y-1.5 text-sm">
            <span className="text-ink-700">Email</span>
            <input
              className="vl-input"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
            />
          </label>
          <label className="block space-y-1.5 text-sm">
            <span className="text-ink-700">Password</span>
            <input
              className="vl-input"
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
            />
          </label>

          {error && (
            <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          )}

          <button className="vl-button-accent w-full" type="submit" disabled={pending}>
            {pending ? "Please wait…" : mode === "login" ? "Sign in" : "Create account"}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-ink-600">
          {mode === "login" ? (
            <>
              No account yet?{" "}
              <Link href="/register" className="font-medium text-accent-deep underline-offset-2 hover:underline">
                Create one
              </Link>
            </>
          ) : (
            <>
              Already registered?{" "}
              <Link href="/login" className="font-medium text-accent-deep underline-offset-2 hover:underline">
                Sign in
              </Link>
            </>
          )}
        </p>
      </div>
    </main>
  );
}
