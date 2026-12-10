"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { DocumentStatusBadge } from "@/components/documents/DocumentStatusBadge";
import { DocumentViewer } from "@/components/documents/DocumentViewer";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { Spinner } from "@/components/ui/Spinner";
import {
  ApiError,
  documentsApi,
  type DocumentItem,
  type DocumentVersion,
} from "@/lib/api";
import { formatBytes, formatDate } from "@/lib/format";
import { clearSourcesForDocument } from "@/lib/sourceStorage";

export default function DocumentDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const pageParam = searchParams.get("page");
  const chunkId = searchParams.get("chunkId");
  const page = pageParam ? Number.parseInt(pageParam, 10) : null;
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [document, setDocument] = useState<DocumentItem | null>(null);
  const [versions, setVersions] = useState<DocumentVersion[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [docData, versionData] = await Promise.all([
        documentsApi.get(params.id),
        documentsApi.listVersions(params.id),
      ]);
      setDocument(docData.document);
      setVersions(versionData.versions);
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
    if (!document && versions.length === 0) return;
    const pending = versions.some(
      (v) => v.status === "PENDING" || v.status === "PROCESSING",
    );
    if (!pending && document?.status !== "PENDING" && document?.status !== "PROCESSING") {
      return;
    }
    const timer = setInterval(() => void load(), 2500);
    return () => clearInterval(timer);
  }, [document, versions, load]);

  async function handleUploadVersion(file: File) {
    setBusy(true);
    setError(null);
    try {
      await documentsApi.uploadVersion(params.id, file);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Version upload failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleActivate(versionId: string) {
    setBusy(true);
    setError(null);
    try {
      await documentsApi.activateVersion(params.id, versionId);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Activate failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleRetry(versionId: string) {
    setBusy(true);
    setError(null);
    try {
      await documentsApi.reprocess(params.id, versionId);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Retry failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (!window.confirm("Delete this document, all versions, chunks, and scoped chats permanently?")) {
      return;
    }
    setBusy(true);
    try {
      await documentsApi.remove(params.id);
      clearSourcesForDocument(params.id);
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
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
            >
              Upload new version
            </Button>
            <Button variant="danger" disabled={busy} onClick={() => void handleDelete()}>
              Delete
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void handleUploadVersion(file);
              }}
            />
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
          <h3 className="font-display text-base text-ink-950">Version history</h3>
          <p className="text-xs text-ink-500">
            Retrieval uses the active READY version only. Failed uploads never replace a valid active version.
          </p>
        </div>
        <ul className="divide-y divide-ink-900/10">
          {versions.map((version) => (
            <li key={version.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
              <div>
                <p className="font-medium text-ink-950">
                  v{version.versionNumber} · {version.filename}
                  {version.isCurrent ? " · active" : ""}
                </p>
                <p className="text-xs text-ink-500">
                  {formatBytes(version.sizeBytes)} · {formatDate(version.createdAt)}
                  {version.errorMessage ? ` · ${version.errorMessage}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <DocumentStatusBadge status={version.status} />
                {version.status === "READY" && !version.isCurrent && (
                  <Button
                    variant="secondary"
                    disabled={busy}
                    onClick={() => void handleActivate(version.id)}
                  >
                    Activate
                  </Button>
                )}
                {!version.isCurrent &&
                  (version.status === "FAILED" ||
                    version.status === "PARTIAL" ||
                    version.status === "PENDING") && (
                    <Button
                      variant="ghost"
                      disabled={busy}
                      onClick={() => void handleRetry(version.id)}
                    >
                      Retry
                    </Button>
                  )}
                {version.isCurrent && version.status !== "READY" && (
                  <Button
                    variant="ghost"
                    disabled={busy}
                    onClick={() => void handleRetry(version.id)}
                  >
                    Retry
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </Card>

      <Card className="space-y-4 p-6">
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm text-ink-600">Active status</span>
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
          <span className="text-ink-600">Active version</span>
          <span className="font-medium text-ink-950">{document.versionNumber ?? 1}</span>
        </div>
        <div className="flex items-center justify-between gap-3 text-sm">
          <span className="text-ink-600">Uploaded</span>
          <span className="font-medium text-ink-950">{formatDate(document.createdAt)}</span>
        </div>
        {document.errorMessage && (
          <Alert>Processing error: {document.errorMessage}</Alert>
        )}
      </Card>
    </div>
  );
}
