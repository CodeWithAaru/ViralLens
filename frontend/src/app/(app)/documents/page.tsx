"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { DocumentTable } from "@/components/documents/DocumentTable";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { PageHeader } from "@/components/ui/PageHeader";
import { Spinner } from "@/components/ui/Spinner";
import { ApiError, documentsApi, type DocumentItem, type DocumentStatus } from "@/lib/api";

const filters: Array<{ label: string; value: DocumentStatus | "ALL" }> = [
  { label: "All", value: "ALL" },
  { label: "Ready", value: "READY" },
  { label: "Processing", value: "PROCESSING" },
  { label: "Pending", value: "PENDING" },
  { label: "Partial", value: "PARTIAL" },
  { label: "Failed", value: "FAILED" },
];

export default function DocumentsPage() {
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<DocumentStatus | "ALL">("ALL");

  const load = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setLoading(true);
    try {
      const data = await documentsApi.list();
      setDocuments(data.documents);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load documents");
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
    const timer = setInterval(() => void load({ silent: true }), 3000);
    return () => clearInterval(timer);
  }, [documents, load]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return documents.filter((doc) => {
      const statusMatch =
        status === "ALL" ||
        doc.status === status ||
        (status === "PROCESSING" && (doc.status === "PROCESSING" || doc.status === "PENDING"));
      const queryMatch =
        !q ||
        doc.title.toLowerCase().includes(q) ||
        doc.filename.toLowerCase().includes(q);
      return statusMatch && queryMatch;
    });
  }, [documents, query, status]);

  async function handleDelete(id: string) {
    if (!window.confirm("Delete this document and all of its indexed content?")) return;
    try {
      await documentsApi.remove(id);
      const { clearSourcesForDocument } = await import("@/lib/sourceStorage");
      clearSourcesForDocument(id);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Delete failed");
    }
  }

  if (loading) {
    return (
      <div className="flex items-center gap-3 text-ink-600">
        <Spinner />
        Loading documents…
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Documents"
        description="Browse and manage your private document library."
        actions={
          <Link href="/documents/upload">
            <Button variant="accent">Upload</Button>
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

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex-1">
          <Input
            label="Search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by title or filename"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          {filters.map((item) => (
            <Button
              key={item.value}
              variant={status === item.value ? "primary" : "secondary"}
              onClick={() => setStatus(item.value)}
            >
              {item.label}
            </Button>
          ))}
        </div>
      </div>

      {error && documents.length === 0 ? (
        <EmptyState
          title="Could not load documents"
          description="Check your connection and try again."
          action={
            <Button variant="accent" onClick={() => void load()}>
              Retry
            </Button>
          }
        />
      ) : documents.length === 0 ? (
        <EmptyState
          title="Your library is empty"
          description="Upload a PDF, TXT, or Markdown file to get started."
          action={
            <Link href="/documents/upload">
              <Button variant="accent">Upload document</Button>
            </Link>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No matching documents"
          description="Try a different search or status filter."
        />
      ) : (
        <DocumentTable documents={filtered} onDelete={handleDelete} />
      )}
    </div>
  );
}
