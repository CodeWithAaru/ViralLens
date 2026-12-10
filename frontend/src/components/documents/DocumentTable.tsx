"use client";

import Link from "next/link";
import type { DocumentItem } from "@/lib/api";
import { formatBytes, formatDate } from "@/lib/format";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { DocumentStatusBadge } from "./DocumentStatusBadge";

type Props = {
  documents: DocumentItem[];
  onDelete?: (id: string) => void;
};

export function DocumentTable({ documents, onDelete }: Props) {
  return (
    <Card className="overflow-hidden">
      <div className="hidden grid-cols-[minmax(0,1.4fr)_120px_100px_140px_auto] gap-3 border-b border-ink-900/10 px-4 py-3 text-xs font-medium uppercase tracking-wide text-ink-500 md:grid">
        <span>Document</span>
        <span>Status</span>
        <span>Size</span>
        <span>Updated</span>
        <span className="text-right">Actions</span>
      </div>
      <ul className="divide-y divide-ink-900/10">
        {documents.map((doc) => (
          <li
            key={doc.id}
            className="grid gap-3 px-4 py-4 md:grid-cols-[minmax(0,1.4fr)_120px_100px_140px_auto] md:items-center"
          >
            <div className="min-w-0">
              <Link
                href={`/documents/${doc.id}`}
                className="block truncate font-medium text-ink-950 hover:text-accent-deep"
              >
                {doc.title}
              </Link>
              <p className="truncate text-xs text-ink-500">
                {doc.filename}
                {doc._count ? ` · ${doc._count.chunks} chunks` : ""}
              </p>
            </div>
            <div>
              <DocumentStatusBadge status={doc.status} />
            </div>
            <p className="text-sm text-ink-600">{formatBytes(doc.sizeBytes)}</p>
            <p className="text-sm text-ink-600">{formatDate(doc.updatedAt)}</p>
            <div className="flex flex-wrap justify-start gap-2 md:justify-end">
              <Link href={`/documents/${doc.id}`}>
                <Button variant="secondary">Open</Button>
              </Link>
              {onDelete && (
                <Button variant="danger" onClick={() => onDelete(doc.id)}>
                  Delete
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
