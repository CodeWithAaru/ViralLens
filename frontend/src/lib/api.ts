const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(message: string, status: number, code: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("virallens_token");
}

export function setToken(token: string | null) {
  if (typeof window === "undefined") return;
  if (token) localStorage.setItem("virallens_token", token);
  else localStorage.removeItem("virallens_token");
}

export async function api<T>(
  path: string,
  options: RequestInit & { json?: unknown; formData?: FormData } = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  let body = options.body;
  if (options.json !== undefined) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(options.json);
  }
  if (options.formData) {
    body = options.formData;
  }

  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
    body,
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new ApiError(
      payload?.error?.message || "Request failed",
      response.status,
      payload?.error?.code || "REQUEST_FAILED",
      payload?.error?.details,
    );
  }

  return payload as T;
}

export type User = {
  id: string;
  email: string;
  name: string | null;
  createdAt: string;
};

export type DocumentItem = {
  id: string;
  title: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  status: "PENDING" | "PROCESSING" | "READY" | "FAILED";
  pageCount: number | null;
  errorMessage: string | null;
  currentVersionId?: string | null;
  versionNumber?: number | null;
  createdAt: string;
  updatedAt: string;
  _count?: { chunks: number };
};

export type Citation = {
  chunkId: string;
  documentId: string;
  documentVersionId?: string;
  documentTitle: string;
  chunkIndex: number;
  excerpt: string;
  score: number;
};

export type Message = {
  id: string;
  role: "USER" | "ASSISTANT" | "SYSTEM";
  content: string;
  citations?: Citation[] | null;
  createdAt: string;
};

export type ChatSession = {
  id: string;
  title: string;
  documentId: string | null;
  createdAt: string;
  updatedAt: string;
  document?: { id: string; title: string; status?: string | null } | null;
  messages?: Message[];
};
