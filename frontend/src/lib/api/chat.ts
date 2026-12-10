import { apiRequest } from "./client";
import type { AskResponse, ChatSession } from "./types";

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

  ask(input: {
    question: string;
    documentIds?: string[];
    documentId?: string;
    sessionId?: string;
  }) {
    return apiRequest<AskResponse>("/api/chat/ask", {
      method: "POST",
      json: input,
    });
  },
};
