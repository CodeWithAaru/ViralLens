import type { InputHTMLAttributes } from "react";

type Props = InputHTMLAttributes<HTMLInputElement> & {
  label?: string;
  hint?: string;
};

export function Input({ label, hint, className = "", id, ...props }: Props) {
  const inputId = id || props.name;
  return (
    <label className="block space-y-1.5 text-sm">
      {label && <span className="font-medium text-ink-700">{label}</span>}
      <input id={inputId} className={`vl-input ${className}`} {...props} />
      {hint && <span className="text-xs text-ink-500">{hint}</span>}
    </label>
  );
}
