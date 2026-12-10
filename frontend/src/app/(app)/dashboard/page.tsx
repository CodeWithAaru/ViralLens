"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { DocumentStatusBadge } from "@/components/documents/DocumentStatusBadge";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { Spinner } from "@/components/ui/Spinner";
import { StatCard } from "@/components/ui/StatCard";
import { ApiError, documentsApi, type DocumentItem } from "@/lib/api";
import { formatDate } from "@/lib/format";

export default function DashboardPage() {
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setLoading(true);
    try {
      const data = await documentsApi.list();
      setDocuments(data.documents);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load dashboard");
      setDocuments([]);
    } finally {
      if (!opts?.silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const hasPending = documents.some(
      (d) => d.status === "PENDING" || d.status === "PROCESSING",
    );
    if (!hasPending) return;
    const timer = setInterval(() => {
      void load({ silent: true });
    }, 3000);
    return () => clearInterval(timer);
  }, [documents, load]);

  const stats = useMemo(() => {
    const total = documents.length;
    const ready = documents.filter((d) => d.status === "READY").length;
    const processing = documents.filter(
      (d) => d.status === "PENDING" || d.status === "PROCESSING",
    ).length;
    const failed = documents.filter((d) => d.status === "FAILED").length;
    return { total, ready, processing, failed };
  }, [documents]);

  const recent = documents.slice(0, 5);

  if (loading) {
    return (
      <div className="flex items-center gap-3 text-ink-600">
        <Spinner />
        Loading dashboard…
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Dashboard"
        description="Overview of your private document workspace."
        actions={
          <Link href="/documents/upload">
            <Button variant="accent">Upload document</Button>
          </Link>
        }
      />

      {error && (
        <Alert className="mb-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>{error}</span>
            <Button variant="secondary" onClick={() => void load()}>
              Retry
            </Button>
          </div>
        </Alert>
      )}

      {error && documents.length === 0 ? (
        <EmptyState
          title="Could not load dashboard"
          description="Check your connection and try again."
          action={
            <Button variant="accent" onClick={() => void load()}>
              Retry
            </Button>
          }
        />
      ) : documents.length === 0 ? (
        <EmptyState
          title="No documents yet"
          description="Upload your first PDF or text file to start asking grounded questions."
          action={
            <Link href="/documents/upload">
              <Button variant="accent">Upload document</Button>
            </Link>
          }
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Total documents" value={stats.total} />
            <StatCard label="Ready" value={stats.ready} hint="Indexed and searchable" />
            <StatCard label="Processing" value={stats.processing} hint="Pending or in progress" />
            <StatCard label="Failed" value={stats.failed} hint="Needs attention" />
          </div>

          <Card className="mt-6 overflow-hidden">
            <div className="flex items-center justify-between border-b border-ink-900/10 px-5 py-4">
              <h2 className="font-display text-xl text-ink-950">Recently uploaded</h2>
              <Link href="/documents" className="text-sm font-medium text-accent-deep hover:underline">
                View all
              </Link>
            </div>
            <ul className="divide-y divide-ink-900/10">
              {recent.map((doc) => (
                <li key={doc.id} className="flex items-center justify-between gap-3 px-5 py-4">
                  <div className="min-w-0">
                    <Link
                      href={`/documents/${doc.id}`}
                      className="block truncate font-medium text-ink-950 hover:text-accent-deep"
                    >
                      {doc.title}
                    </Link>
                    <p className="text-xs text-ink-500">{formatDate(doc.createdAt)}</p>
                  </div>
                  <DocumentStatusBadge status={doc.status} />
                </li>
              ))}
            </ul>
          </Card>
        </>
      )}
    </div>
  );
}
