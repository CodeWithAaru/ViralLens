import type { ReactNode } from "react";

const tones = {
  error: "border-red-200 bg-red-50 text-red-700",
  success: "border-emerald-200 bg-emerald-50 text-emerald-800",
  info: "border-sky-200 bg-sky-50 text-sky-800",
} as const;

type Props = {
  tone?: keyof typeof tones;
  children: ReactNode;
  className?: string;
};

export function Alert({ tone = "error", children, className = "" }: Props) {
  return (
    <div className={`rounded-xl border px-3 py-2 text-sm ${tones[tone]} ${className}`}>{children}</div>
  );
}
