"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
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
      <Card className="w-full max-w-md p-8">
        <Link href="/" className="inline-flex items-center gap-2.5 text-ink-950">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-ink-950 text-sm font-semibold text-paper shadow-sm">
            V
          </span>
          <span className="font-display text-2xl tracking-tight">ViralLens</span>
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
            <Input
              label="Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Optional"
              autoComplete="name"
            />
          )}
          <Input
            label="Email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
          />
          <Input
            label="Password"
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === "login" ? "current-password" : "new-password"}
          />

          {error && <Alert>{error}</Alert>}

          <Button variant="accent" type="submit" className="w-full" disabled={pending}>
            {pending ? "Please wait…" : mode === "login" ? "Sign in" : "Create account"}
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-ink-600">
          {mode === "login" ? (
            <>
              No account yet?{" "}
              <Link
                href="/register"
                className="font-medium text-accent-deep underline-offset-2 hover:underline"
              >
                Create one
              </Link>
            </>
          ) : (
            <>
              Already registered?{" "}
              <Link
                href="/login"
                className="font-medium text-accent-deep underline-offset-2 hover:underline"
              >
                Sign in
              </Link>
            </>
          )}
        </p>
      </Card>
    </main>
  );
}
