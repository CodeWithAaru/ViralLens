import type { TextareaHTMLAttributes } from "react";

type Props = TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label?: string;
};

export function Textarea({ label, className = "", id, ...props }: Props) {
  const inputId = id || props.name;
  return (
    <label className="block space-y-1.5 text-sm">
      {label && <span className="font-medium text-ink-700">{label}</span>}
      <textarea
        id={inputId}
        className={`vl-input min-h-[100px] resize-y ${className}`}
        {...props}
      />
    </label>
  );
}
