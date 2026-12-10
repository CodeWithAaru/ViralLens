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

export type DocumentVersion = {
  id: string;
  versionNumber: number;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  status: DocumentStatus;
  pageCount: number | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
  isCurrent: boolean;
};

export type EvidenceQuality = "STRONG" | "MODERATE" | "WEAK" | "INSUFFICIENT";

export type AnswerSource = {
  documentId: string;
  documentTitle: string;
  pageNumber: number | null;
  supportingText: string;
  sectionTitle?: string | null;
  chunkId: string;
  evidenceQuality: EvidenceQuality;
  evidenceQualityLabel: string;
};

/** Alias for message citation lists — always server-provided, never fabricated */
export type Citation = AnswerSource;

export type StructuredAnswer = {
  text: string;
  evidenceQuality: EvidenceQuality;
  evidenceQualityLabel: string;
  interpretationNote?: string;
};

export type Message = {
  id: string;
  role: "USER" | "ASSISTANT" | "SYSTEM";
  content: string;
  citations?: Citation[] | null;
  sources?: AnswerSource[] | null;
  evidenceQuality?: EvidenceQuality;
  evidenceQualityLabel?: string;
  interpretationNote?: string;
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

export type AskResponse = {
  sessionId: string;
  answer: StructuredAnswer;
  sources: AnswerSource[];
  message: Message;
};

export type AuthResponse = {
  user: User;
  token: string;
};

export type AskStage = "idle" | "retrieving" | "generating";
