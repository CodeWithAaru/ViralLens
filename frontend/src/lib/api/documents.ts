import { apiRequest } from "./client";
import type { DocumentItem } from "./types";

export const documentsApi = {
  list() {
    return apiRequest<{ documents: DocumentItem[] }>("/api/documents");
  },

  get(id: string) {
    return apiRequest<{ document: DocumentItem }>(`/api/documents/${id}`);
  },

  upload(file: File, title?: string) {
    const formData = new FormData();
    formData.append("file", file);
    if (title?.trim()) formData.append("title", title.trim());
    return apiRequest<{ document: DocumentItem }>("/api/documents", {
      method: "POST",
      formData,
    });
  },

  reprocess(id: string) {
    return apiRequest<{ id: string; status: string }>(`/api/documents/${id}/reprocess`, {
      method: "POST",
    });
  },

  remove(id: string) {
    return apiRequest<void>(`/api/documents/${id}`, { method: "DELETE" });
  },
};
