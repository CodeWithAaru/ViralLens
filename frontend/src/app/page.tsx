"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { useAuth } from "@/lib/auth";

export default function HomePage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && user) {
      router.replace("/dashboard");
    }
  }, [loading, user, router]);

  return (
    <main className="vl-shell relative overflow-hidden">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -left-24 top-16 h-72 w-72 rounded-full bg-accent/10 blur-3xl" />
        <div className="absolute bottom-0 right-0 h-96 w-96 rounded-full bg-ink-700/10 blur-3xl" />
      </div>

      <div className="relative mx-auto flex min-h-screen max-w-6xl flex-col px-6 py-8">
        <header className="flex items-center justify-between">
          <div className="font-display text-2xl tracking-tight text-ink-950">ViralLens</div>
          <div className="flex items-center gap-3">
            <Link href="/login">
              <Button variant="secondary">Sign in</Button>
            </Link>
            <Link href="/register">
              <Button variant="accent">Create account</Button>
            </Link>
          </div>
        </header>

        <section className="flex flex-1 flex-col justify-center gap-10 py-16 md:flex-row md:items-end md:justify-between">
          <div className="max-w-xl space-y-6">
            <p className="text-sm uppercase tracking-[0.22em] text-ink-500">
              Private document intelligence
            </p>
            <h1 className="font-display text-5xl leading-[1.05] tracking-tight text-ink-950 md:text-6xl">
              Ask your documents.
              <span className="block text-accent">Keep the answers private.</span>
            </h1>
            <p className="max-w-md text-lg leading-relaxed text-ink-600">
              Upload PDFs and text files, then query them in natural language. ViralLens keeps your
              corpus in your own storage and answers only from what you provide.
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <Link href="/register">
                <Button variant="accent">Get started</Button>
              </Link>
              <Link href="/login">
                <Button variant="secondary">I already have an account</Button>
              </Link>
            </div>
          </div>

          <Card className="relative w-full max-w-md overflow-hidden p-6 md:p-8">
            <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-accent via-accent-soft to-ink-600" />
            <p className="font-display text-2xl text-ink-950">How it works</p>
            <ol className="mt-6 space-y-5 text-sm text-ink-700">
              <li className="flex gap-3">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ink-950 text-xs text-paper">
                  1
                </span>
                <span>Upload a private document to your workspace.</span>
              </li>
              <li className="flex gap-3">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ink-950 text-xs text-paper">
                  2
                </span>
                <span>ViralLens indexes the text into searchable passages.</span>
              </li>
              <li className="flex gap-3">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ink-950 text-xs text-paper">
                  3
                </span>
                <span>Ask questions and receive grounded answers with citations.</span>
              </li>
            </ol>
          </Card>
        </section>
      </div>
    </main>
  );
}
