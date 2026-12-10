import { apiRequest, getToken, ApiError } from "./client";
import type { DocumentItem } from "./types";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

export const documentsApi = {
  list() {
    return apiRequest<{ documents: DocumentItem[] }>("/api/documents");
  },

  get(id: string) {
    return apiRequest<{ document: DocumentItem }>(`/api/documents/${id}`);
  },

  async getFile(id: string): Promise<Blob> {
    const headers = new Headers();
    const token = getToken();
    if (token) headers.set("Authorization", `Bearer ${token}`);

    const response = await fetch(`${API_URL}/api/documents/${id}/file`, {
      headers,
    });

    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      throw new ApiError(
        payload?.error?.message || "Failed to load document file",
        response.status,
        payload?.error?.code || "REQUEST_FAILED",
        payload?.error?.details,
      );
    }

    return response.blob();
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
