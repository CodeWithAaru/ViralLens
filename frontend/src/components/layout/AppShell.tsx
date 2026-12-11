"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/lib/auth";
import { SidebarNav } from "./SidebarNav";

export function AppShell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="min-h-screen bg-grain text-ink-950">
      <div className="mx-auto flex min-h-screen max-w-[1440px]">
        <aside className="hidden w-64 shrink-0 border-r border-ink-900/10 bg-paper-card/80 md:flex md:flex-col">
          <div className="border-b border-ink-900/10 px-5 py-5">
            <Link href="/dashboard" className="flex items-center gap-2.5">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-ink-950 text-xs font-semibold text-paper shadow-sm">
                V
              </span>
              <span className="font-display text-2xl tracking-tight">ViralLens</span>
            </Link>
            <p className="mt-1.5 truncate text-xs text-ink-500">{user?.email}</p>
          </div>
          <div className="flex-1">
            <SidebarNav />
          </div>
          <div className="border-t border-ink-900/10 p-3">
            <Button
              variant="ghost"
              className="w-full justify-start"
              onClick={() => {
                void logout().then(() => router.replace("/"));
              }}
            >
              Sign out
            </Button>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex items-center justify-between border-b border-ink-900/10 bg-paper-card/70 px-4 py-3 md:px-6">
            <div className="flex items-center gap-3">
              <button
                type="button"
                className="vl-button-secondary md:hidden"
                onClick={() => setMobileOpen((v) => !v)}
                aria-label="Toggle navigation"
              >
                Menu
              </button>
              <Link href="/dashboard" className="font-display text-xl md:hidden">
                ViralLens
              </Link>
            </div>
            <p className="hidden text-sm text-ink-600 sm:block">
              {user?.name || user?.email}
            </p>
          </header>

          {mobileOpen && (
            <div className="border-b border-ink-900/10 bg-paper-card md:hidden">
              <SidebarNav onNavigate={() => setMobileOpen(false)} />
            </div>
          )}

          <main className="flex-1 px-4 py-6 md:px-8 md:py-8">{children}</main>
        </div>
      </div>
    </div>
  );
}
