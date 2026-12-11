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

      <div className="relative mx-auto flex min-h-screen max-w-6xl flex-col px-6 py-6 md:py-8">
        <header className="flex items-center justify-between border-b border-ink-900/10 pb-5">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-ink-950 text-sm font-semibold text-paper shadow-sm">
              V
            </span>
            <span className="font-display text-2xl tracking-tight text-ink-950">ViralLens</span>
          </Link>
          <div className="flex items-center gap-2.5">
            <Link href="/login">
              <Button variant="ghost">Sign in</Button>
            </Link>
            <Link href="/register">
              <Button variant="accent">Create account</Button>
            </Link>
          </div>
        </header>

        <section className="grid items-center gap-10 pt-10 pb-12 md:grid-cols-12 md:gap-12 md:pt-14 md:pb-14">
          <div className="space-y-6 md:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-ink-900/10 bg-paper-card/90 px-3.5 py-1.5 text-xs font-medium uppercase tracking-[0.18em] text-ink-700 shadow-sm">
              <span className="h-1.5 w-1.5 rounded-full bg-accent" />
              Private document intelligence
            </div>
            <h1 className="font-display text-4xl leading-[1.06] tracking-tight text-ink-950 sm:text-5xl md:text-6xl">
              Ask your documents.
              <span className="block text-accent">Keep the answers private.</span>
            </h1>
            <p className="max-w-lg text-base leading-relaxed text-ink-600 md:text-lg">
              Upload PDFs, Word docs, and text files, then query them in natural language.
              ViralLens keeps your corpus in your own storage and answers strictly from what you
              provide.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link href="/register">
                <Button variant="accent" className="px-5 py-3">
                  Get started
                </Button>
              </Link>
              <Link href="/login">
                <Button variant="secondary" className="px-5 py-3">
                  I already have an account
                </Button>
              </Link>
            </div>
          </div>

          <Card className="relative w-full overflow-hidden p-6 md:col-span-5 md:p-7">
            <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-accent via-accent-soft to-ink-600" />
            <div className="flex items-center justify-between">
              <p className="font-display text-2xl text-ink-950">How it works</p>
              <span className="rounded-full bg-ink-950/5 px-2.5 py-1 text-[11px] font-medium uppercase tracking-wider text-ink-600">
                3 steps
              </span>
            </div>
            <ol className="mt-5 space-y-4 text-sm text-ink-700">
              <li className="flex gap-3.5 rounded-xl border border-ink-900/5 bg-white/60 p-3">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ink-950 text-xs font-medium text-paper">
                  1
                </span>
                <div>
                  <p className="font-medium text-ink-950">Upload privately</p>
                  <p className="mt-0.5 text-ink-600">
                    Add PDFs, DOCX, Markdown, or plain text to your workspace.
                  </p>
                </div>
              </li>
              <li className="flex gap-3.5 rounded-xl border border-ink-900/5 bg-white/60 p-3">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ink-950 text-xs font-medium text-paper">
                  2
                </span>
                <div>
                  <p className="font-medium text-ink-950">Structure-aware indexing</p>
                  <p className="mt-0.5 text-ink-600">
                    ViralLens chunks sections and tables into searchable passages.
                  </p>
                </div>
              </li>
              <li className="flex gap-3.5 rounded-xl border border-ink-900/5 bg-white/60 p-3">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-medium text-white">
                  3
                </span>
                <div>
                  <p className="font-medium text-ink-950">Grounded answers</p>
                  <p className="mt-0.5 text-ink-600">
                    Ask questions and inspect exact page and source citations.
                  </p>
                </div>
              </li>
            </ol>
            <div className="mt-5 flex items-center justify-between border-t border-ink-900/10 pt-4 text-xs text-ink-500">
              <span>Supported formats</span>
              <span className="font-medium tracking-wide text-ink-700">PDF · DOCX · TXT · MD</span>
            </div>
          </Card>
        </section>

        <section className="grid gap-4 pb-10 sm:grid-cols-3">
          <Card className="p-5 transition hover:border-ink-900/20">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-accent-deep">
              Grounded Citations
            </p>
            <p className="mt-2 font-display text-lg text-ink-950">Verifiable page &amp; passage links</p>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-600">
              Every response surfaces the exact document chunks and page numbers it drew from.
            </p>
          </Card>
          <Card className="p-5 transition hover:border-ink-900/20">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-accent-deep">
              Hybrid Retrieval
            </p>
            <p className="mt-2 font-display text-lg text-ink-950">Semantic + keyword precision</p>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-600">
              Combines pgvector similarity with full-text ranking so exact terms and concepts both
              hit.
            </p>
          </Card>
          <Card className="p-5 transition hover:border-ink-900/20">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-accent-deep">
              Private by Default
            </p>
            <p className="mt-2 font-display text-lg text-ink-950">Strict workspace isolation</p>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-600">
              Documents, embeddings, and chat history stay scoped to your authenticated account.
            </p>
          </Card>
        </section>

        <footer className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-ink-900/10 pt-5 text-xs text-ink-500">
          <span>ViralLens — Private document intelligence</span>
          <span>Local-first storage &amp; grounded RAG</span>
        </footer>
      </div>
    </main>
  );
}
