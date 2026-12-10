"use client";

import { useEffect, useRef, useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { ApiError, documentsApi, type AnswerSource, type DocumentItem } from "@/lib/api";
import { loadSourceForViewer } from "@/lib/sourceStorage";

type Props = {
  document: DocumentItem;
  page?: number | null;
  chunkId?: string | null;
};

export function DocumentViewer({ document, page, chunkId }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [loading, setLoading] = useState(true);
  const [rendering, setRendering] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [pdfBytes, setPdfBytes] = useState<ArrayBuffer | null>(null);
  const [pageCount, setPageCount] = useState<number | null>(null);
  const [source, setSource] = useState<AnswerSource | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const targetPage = page && page > 0 ? page : 1;

  const isPdf =
    document.mimeType === "application/pdf" ||
    document.filename.toLowerCase().endsWith(".pdf");
  const isText =
    document.mimeType.startsWith("text/") ||
    Boolean(document.filename.match(/\.(txt|md|markdown)$/i));

  useEffect(() => {
    if (chunkId) {
      setSource(loadSourceForViewer(chunkId));
    } else {
      setSource(null);
    }
  }, [chunkId]);

  // Fetch file bytes first; do not paint PDF until canvas is mounted.
  useEffect(() => {
    let cancelled = false;
    let url: string | null = null;

    async function load() {
      setLoading(true);
      setError(null);
      setTextContent(null);
      setPdfBytes(null);
      setPageCount(null);
      try {
        const blob = await documentsApi.getFile(document.id);
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setObjectUrl(url);

        const mime = document.mimeType || blob.type;
        if (mime === "application/pdf" || document.filename.toLowerCase().endsWith(".pdf")) {
          const data = await blob.arrayBuffer();
          if (!cancelled) setPdfBytes(data);
        } else if (
          mime.startsWith("text/") ||
          document.filename.match(/\.(txt|md|markdown)$/i)
        ) {
          const text = await blob.text();
          if (!cancelled) setTextContent(text);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof ApiError ? err.message : "Failed to load document file");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();

    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [document.id, document.filename, document.mimeType, reloadKey]);

  // Paint PDF after canvas is in the DOM (loading is false).
  useEffect(() => {
    if (!pdfBytes || loading || error) return;

    let cancelled = false;

    async function paint() {
      setRendering(true);
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;

        const pdf = await pdfjs.getDocument({ data: pdfBytes!.slice(0) }).promise;
        if (cancelled) return;
        setPageCount(pdf.numPages);
        const pageNum = Math.min(Math.max(1, targetPage), pdf.numPages);
        const pdfPage = await pdf.getPage(pageNum);
        const viewport = pdfPage.getViewport({ scale: 1.25 });

        // Wait a frame so the canvas ref is attached after mount.
        await new Promise((r) => requestAnimationFrame(() => r(undefined)));
        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;
        const context = canvas.getContext("2d");
        if (!context) return;
        canvas.height = viewport.height;
        canvas.width = viewport.width;
        await pdfPage.render({ canvasContext: context, viewport }).promise;
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to render PDF");
        }
      } finally {
        if (!cancelled) setRendering(false);
      }
    }

    void paint();
    return () => {
      cancelled = true;
    };
  }, [pdfBytes, loading, error, targetPage]);

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
      <div className="relative min-h-[24rem] overflow-hidden rounded-xl border border-ink-900/10 bg-white">
        {(loading || rendering) && (
          <div className="absolute inset-0 z-10 flex items-center justify-center gap-2 bg-white/80 text-ink-600">
            <Spinner />
            {loading ? "Loading preview…" : "Rendering page…"}
          </div>
        )}
        {error && (
          <div className="space-y-3 p-4">
            <Alert>{error}</Alert>
            <Button
              variant="secondary"
              onClick={() => {
                setError(null);
                setReloadKey((k) => k + 1);
              }}
            >
              Retry preview
            </Button>
          </div>
        )}
        {!error && isPdf && (
          <div className={`overflow-auto p-4 ${loading && !pdfBytes ? "invisible" : ""}`}>
            <p className="mb-3 text-xs text-ink-500">
              Showing page {Math.min(targetPage, pageCount ?? targetPage)}
              {pageCount != null ? ` of ${pageCount}` : ""}
            </p>
            <canvas ref={canvasRef} className="mx-auto max-w-full shadow-sm" />
          </div>
        )}
        {!loading && !error && isText && textContent != null && (
          <pre className="max-h-[70vh] overflow-auto whitespace-pre-wrap p-5 text-sm leading-relaxed text-ink-800">
            {textContent}
          </pre>
        )}
        {!loading && !error && !isPdf && !isText && (
          <div className="space-y-3 p-6 text-sm text-ink-700">
            <p>Inline preview is not available for this file type.</p>
            {objectUrl && (
              <a
                href={objectUrl}
                download={document.filename}
                className="font-medium text-ink-950 underline"
              >
                Download {document.filename}
              </a>
            )}
          </div>
        )}
      </div>

      <aside className="rounded-xl border border-ink-900/10 bg-paper-muted/50 p-5">
        <h3 className="font-display text-base text-ink-950">Cited excerpt</h3>
        {source ? (
          <div className="mt-3 space-y-3 text-sm">
            <p className="text-xs text-ink-500">{source.evidenceQualityLabel}</p>
            {source.pageNumber != null && (
              <p className="text-ink-700">
                Page <span className="font-medium text-ink-950">{source.pageNumber}</span>
              </p>
            )}
            {source.sectionTitle && (
              <p className="text-ink-700">
                Section{" "}
                <span className="font-medium text-ink-950">{source.sectionTitle}</span>
              </p>
            )}
            <p className="whitespace-pre-wrap leading-relaxed text-ink-700">
              {source.supportingText}
            </p>
          </div>
        ) : (
          <p className="mt-3 text-sm text-ink-600">
            Open a citation from chat to see the supporting text that grounded the answer.
          </p>
        )}
      </aside>
    </div>
  );
}
