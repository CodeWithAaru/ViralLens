"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { FileDropzone } from "@/components/ui/FileDropzone";
import { Input } from "@/components/ui/Input";
import { PageHeader } from "@/components/ui/PageHeader";
import { ApiError, documentsApi } from "@/lib/api";

export default function UploadPage() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleUpload(selected?: File) {
    const next = selected || file;
    if (!next) {
      setError("Choose a file to upload");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await documentsApi.upload(next, title || undefined);
      router.push(`/documents/${result.document.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Upload failed");
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title="Upload document"
        description="Files are stored privately and indexed for question answering."
      />

      <Card className="space-y-5 p-6">
        <Input
          label="Title (optional)"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Defaults to the filename"
        />

        <FileDropzone
          busy={busy}
          onFile={(next) => {
            setFile(next);
            void handleUpload(next);
          }}
        />

        {file && !busy && (
          <p className="text-sm text-ink-600">
            Selected: <span className="font-medium text-ink-900">{file.name}</span>
          </p>
        )}

        {error && <Alert>{error}</Alert>}

        <div className="flex gap-2">
          <Button
            variant="accent"
            disabled={busy || !file}
            onClick={() => void handleUpload()}
          >
            {busy ? "Uploading…" : "Upload"}
          </Button>
          <Button variant="secondary" disabled={busy} onClick={() => router.push("/documents")}>
            Cancel
          </Button>
        </div>
      </Card>
    </div>
  );
}
