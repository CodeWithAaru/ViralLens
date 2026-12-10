"use client";

import { FormEvent, useState } from "react";
import { Button } from "@/components/ui/Button";

type Props = {
  busy?: boolean;
  disabled?: boolean;
  placeholder?: string;
  onSend: (question: string) => Promise<void> | void;
};

export function ChatComposer({
  busy,
  disabled,
  placeholder = "Ask a question about your documents…",
  onSend,
}: Props) {
  const [question, setQuestion] = useState("");

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const value = question.trim();
    if (!value || busy || disabled) return;
    setQuestion("");
    await onSend(value);
  }

  return (
    <form className="flex gap-2" onSubmit={(e) => void handleSubmit(e)}>
      <input
        className="vl-input"
        placeholder={placeholder}
        value={question}
        onChange={(e) => setQuestion(e.target.value)}
        disabled={busy || disabled}
      />
      <Button variant="accent" type="submit" disabled={busy || disabled || !question.trim()}>
        Ask
      </Button>
    </form>
  );
}
