"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { DocumentStatusBadge } from "@/components/documents/DocumentStatusBadge";
import { DocumentViewer } from "@/components/documents/DocumentViewer";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { Spinner } from "@/components/ui/Spinner";
import { ApiError, documentsApi, type DocumentItem } from "@/lib/api";
import { formatBytes, formatDate } from "@/lib/format";

export default function DocumentDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const pageParam = searchParams.get("page");
  const chunkId = searchParams.get("chunkId");
  const page = pageParam ? Number.parseInt(pageParam, 10) : null;

  const [document, setDocument] = useState<DocumentItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await documentsApi.get(params.id);
      setDocument(data.document);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to load document");
      setDocument(null);
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!document) return;
    if (document.status !== "PENDING" && document.status !== "PROCESSING") return;
    const timer = setInterval(() => void load(), 2500);
    return () => clearInterval(timer);
  }, [document, load]);

  async function handleReprocess() {
    setBusy(true);
    setError(null);
    try {
      await documentsApi.reprocess(params.id);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Reprocess failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (!window.confirm("Delete this document permanently?")) return;
    setBusy(true);
    try {
      await documentsApi.remove(params.id);
      router.push("/documents");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Delete failed");
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center gap-3 text-ink-600">
        <Spinner />
        Loading document…
      </div>
    );
  }

  if (!document) {
    return (
      <div>
        <PageHeader title="Document not found" />
        {error && <Alert className="mb-4">{error}</Alert>}
        <Link href="/documents">
          <Button variant="secondary">Back to library</Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title={document.title}
        description={document.filename}
        actions={
          <>
            <Link href={`/chat?documentId=${document.id}`}>
              <Button variant="accent" disabled={document.status !== "READY"}>
                Ask about this
              </Button>
            </Link>
            <Button variant="secondary" disabled={busy} onClick={() => void handleReprocess()}>
              Reprocess
            </Button>
            <Button variant="danger" disabled={busy} onClick={() => void handleDelete()}>
              Delete
            </Button>
          </>
        }
      />

      {error && <Alert className="mb-4">{error}</Alert>}

      <DocumentViewer
        document={document}
        page={Number.isFinite(page) ? page : null}
        chunkId={chunkId}
      />

      <Card className="space-y-4 p-6">
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm text-ink-600">Status</span>
          <DocumentStatusBadge status={document.status} />
        </div>
        <div className="flex items-center justify-between gap-3 text-sm">
          <span className="text-ink-600">Size</span>
          <span className="font-medium text-ink-950">{formatBytes(document.sizeBytes)}</span>
        </div>
        <div className="flex items-center justify-between gap-3 text-sm">
          <span className="text-ink-600">Pages</span>
          <span className="font-medium text-ink-950">{document.pageCount ?? "—"}</span>
        </div>
        <div className="flex items-center justify-between gap-3 text-sm">
          <span className="text-ink-600">Chunks</span>
          <span className="font-medium text-ink-950">{document._count?.chunks ?? 0}</span>
        </div>
        <div className="flex items-center justify-between gap-3 text-sm">
          <span className="text-ink-600">Version</span>
          <span className="font-medium text-ink-950">{document.versionNumber ?? 1}</span>
        </div>
        <div className="flex items-center justify-between gap-3 text-sm">
          <span className="text-ink-600">Uploaded</span>
          <span className="font-medium text-ink-950">{formatDate(document.createdAt)}</span>
        </div>
        <div className="flex items-center justify-between gap-3 text-sm">
          <span className="text-ink-600">Updated</span>
          <span className="font-medium text-ink-950">{formatDate(document.updatedAt)}</span>
        </div>
        {document.errorMessage && (
          <Alert>Processing error: {document.errorMessage}</Alert>
        )}
      </Card>
    </div>
  );
}
