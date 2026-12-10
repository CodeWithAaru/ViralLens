import type { DocumentStatus } from "@/lib/api";
import { Badge } from "@/components/ui/Badge";

const map: Record<
  DocumentStatus,
  { tone: "warning" | "info" | "success" | "danger" | "neutral"; label: string }
> = {
  PENDING: { tone: "warning", label: "pending" },
  PROCESSING: { tone: "info", label: "processing" },
  READY: { tone: "success", label: "ready" },
  PARTIAL: { tone: "warning", label: "partial" },
  FAILED: { tone: "danger", label: "failed" },
};

export function DocumentStatusBadge({ status }: { status: DocumentStatus }) {
  const item = map[status];
  return <Badge tone={item.tone}>{item.label}</Badge>;
}
