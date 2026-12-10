import { apiRequest } from "./client";
import type { ChatSession, Citation, Message } from "./types";

export const chatApi = {
  listSessions() {
    return apiRequest<{ sessions: ChatSession[] }>("/api/chat/sessions");
  },

  createSession(input?: { title?: string; documentId?: string }) {
    return apiRequest<{ session: ChatSession }>("/api/chat/sessions", {
      method: "POST",
      json: input ?? {},
    });
  },

  getSession(id: string) {
    return apiRequest<{ session: ChatSession }>(`/api/chat/sessions/${id}`);
  },

  deleteSession(id: string) {
    return apiRequest<void>(`/api/chat/sessions/${id}`, { method: "DELETE" });
  },

  ask(input: { question: string; documentId?: string; sessionId?: string }) {
    return apiRequest<{
      sessionId: string;
      message: Message;
      citations: Citation[];
    }>("/api/chat/ask", {
      method: "POST",
      json: input,
    });
  },
};
