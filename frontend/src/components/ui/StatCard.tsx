import { Card } from "./Card";

type Props = {
  label: string;
  value: string | number;
  hint?: string;
};

export function StatCard({ label, value, hint }: Props) {
  return (
    <Card className="p-5 transition hover:border-ink-900/20">
      <p className="text-xs font-medium uppercase tracking-[0.16em] text-ink-500">{label}</p>
      <p className="mt-2 font-display text-3xl text-ink-950">{value}</p>
      {hint && <p className="mt-1 text-sm text-ink-600">{hint}</p>}
    </Card>
  );
}
