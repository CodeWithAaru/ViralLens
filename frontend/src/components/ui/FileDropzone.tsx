"use client";

import { useCallback, useState, type DragEvent } from "react";

type Props = {
  onFile: (file: File) => void;
  accept?: string;
  disabled?: boolean;
  busy?: boolean;
};

export function FileDropzone({
  onFile,
  accept = ".pdf,.txt,.md,.docx,application/pdf,text/plain,text/markdown,application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  disabled,
  busy,
}: Props) {
  const [dragging, setDragging] = useState(false);

  const handleFiles = useCallback(
    (files: FileList | null) => {
      const file = files?.[0];
      if (file) onFile(file);
    },
    [onFile],
  );

  function onDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    if (disabled || busy) return;
    handleFiles(event.dataTransfer.files);
  }

  return (
    <label
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled && !busy) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed px-6 py-16 text-center transition ${
        dragging
          ? "border-accent bg-accent/5"
          : "border-ink-900/20 bg-white/70 hover:border-ink-900/35"
      } ${disabled || busy ? "pointer-events-none opacity-60" : ""}`}
    >
      <input
        type="file"
        className="hidden"
        accept={accept}
        disabled={disabled || busy}
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = "";
        }}
      />
      <p className="font-display text-xl text-ink-950">
        {busy ? "Uploading…" : "Drop a document here"}
      </p>
      <p className="mt-2 text-sm text-ink-600">
        or click to browse · PDF, DOCX, TXT, or Markdown
      </p>
    </label>
  );
}
