import { apiRequest, getToken, ApiError } from "./client";
import type { DocumentItem, DocumentVersion } from "./types";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

export const documentsApi = {
  list() {
    return apiRequest<{ documents: DocumentItem[] }>("/api/documents");
  },

  get(id: string) {
    return apiRequest<{ document: DocumentItem }>(`/api/documents/${id}`);
  },

  listVersions(id: string) {
    return apiRequest<{ versions: DocumentVersion[] }>(`/api/documents/${id}/versions`);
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

  uploadVersion(id: string, file: File) {
    const formData = new FormData();
    formData.append("file", file);
    return apiRequest<{ version: DocumentVersion }>(`/api/documents/${id}/versions`, {
      method: "POST",
      formData,
    });
  },

  activateVersion(id: string, versionId: string) {
    return apiRequest<{ id: string; currentVersionId: string; versionNumber: number }>(
      `/api/documents/${id}/versions/${versionId}/activate`,
      { method: "POST" },
    );
  },

  reprocess(id: string, versionId?: string) {
    return apiRequest<{ id: string; versionId: string; status: string }>(
      `/api/documents/${id}/reprocess`,
      {
        method: "POST",
        json: versionId ? { versionId } : {},
      },
    );
  },

  remove(id: string) {
    return apiRequest<{ storageCleanup: "complete" | "pending" }>(`/api/documents/${id}`, {
      method: "DELETE",
    });
  },
};
