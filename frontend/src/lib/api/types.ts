export type User = {
  id: string;
  email: string;
  name: string | null;
  createdAt: string;
};

export type DocumentStatus = "PENDING" | "PROCESSING" | "READY" | "PARTIAL" | "FAILED";

export type DocumentItem = {
  id: string;
  title: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  status: DocumentStatus;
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
  pageNumber?: number | null;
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

export type AuthResponse = {
  user: User;
  token: string;
};
