import type { AskStage } from "@/lib/api";
import { Spinner } from "@/components/ui/Spinner";

const LABELS: Record<Exclude<AskStage, "idle">, string> = {
  retrieving: "Retrieving sources…",
  generating: "Generating answer…",
};

export function AskStatus({ stage }: { stage: AskStage }) {
  if (stage === "idle") return null;

  return (
    <div className="flex justify-start">
      <div className="flex items-center gap-2 rounded-2xl border border-ink-900/10 bg-white px-4 py-3 text-sm text-ink-500">
        <Spinner />
        {LABELS[stage]}
      </div>
    </div>
  );
}
