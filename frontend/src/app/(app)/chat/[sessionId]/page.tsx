"use client";

import { Suspense } from "react";
import { useParams } from "next/navigation";
import { ChatWorkspace } from "@/components/chat/ChatWorkspace";
import { PageHeader } from "@/components/ui/PageHeader";
import { Spinner } from "@/components/ui/Spinner";

export default function ChatSessionPage() {
  const params = useParams<{ sessionId: string }>();

  return (
    <div>
      <PageHeader
        title="Chat"
        description="Ask questions about your documents with grounded citations."
      />
      <Suspense
        fallback={
          <div className="flex items-center gap-2 text-ink-600">
            <Spinner />
            Loading chat…
          </div>
        }
      >
        <ChatWorkspace sessionId={params.sessionId} />
      </Suspense>
    </div>
  );
}
