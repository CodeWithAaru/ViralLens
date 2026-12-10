# ViralLens API

Base URL (local): `http://localhost:4000`

All private routes require:

```http
Authorization: Bearer <jwt>
```

Identity is always derived from the verified JWT. Clients must never send a `userId` to select ownership — the API ignores any such field and scopes queries by `req.user.id`.

## Authentication

Rate limit: **20 requests / 15 minutes** per IP on `/api/auth/*`.

### `POST /api/auth/register`

Create an account.

**Body**

```json
{
  "email": "user@example.com",
  "password": "at-least-8-chars",
  "name": "Optional name"
}
```

**Response `201`**

```json
{
  "user": {
    "id": "uuid",
    "email": "user@example.com",
    "name": "Optional name",
    "createdAt": "ISO-8601"
  },
  "token": "jwt"
}
```

Passwords are hashed with bcrypt before storage. Responses never include `passwordHash` or secrets.

### `POST /api/auth/login`

**Body**

```json
{
  "email": "user@example.com",
  "password": "at-least-8-chars"
}
```

**Response `200`**: same shape as register.

### `POST /api/auth/logout`

Requires auth. Increments the user's `tokenVersion`, which immediately invalidates all previously issued JWTs for that user.

**Response `204`**

### `GET /api/auth/me`

Requires auth.

**Response `200`**

```json
{
  "user": {
    "id": "uuid",
    "email": "user@example.com",
    "name": "Optional name",
    "createdAt": "ISO-8601"
  }
}
```

### `PATCH /api/auth/me`

Requires auth. Update the caller's profile. Identity comes from the JWT.

**Body**

```json
{
  "name": "Updated name"
}
```

Pass `name: null` or `""` to clear the display name.

**Response `200`**: `{ "user": { ... } }`

### `POST /api/auth/change-password`

Requires auth. Verifies the current password, sets a new bcrypt hash, increments `tokenVersion`, and returns a fresh JWT.

**Body**

```json
{
  "currentPassword": "old-password",
  "newPassword": "at-least-8-chars"
}
```

**Response `200`**: same shape as login (`user` + `token`). Store the new token; previous tokens are revoked.

## Documents

All document routes require auth. Cross-user access returns `404 NOT_FOUND`.

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/documents` | List the caller's documents |
| `GET` | `/api/documents/:id` | Get one owned document |
| `POST` | `/api/documents` | Upload (`multipart/form-data`, field `file`, optional `title`) — creates Document + v1 |
| `GET` | `/api/documents/:id/file` | Download/preview **current** version file (auth + ownership) |
| `GET` | `/api/documents/:id/versions` | List version history (`isCurrent`, status, filename, …) |
| `POST` | `/api/documents/:id/versions` | Upload a **newer** version (does not switch current until READY) |
| `POST` | `/api/documents/:id/versions/:versionId/activate` | Mark a **READY** version active |
| `POST` | `/api/documents/:id/reprocess` | Retry processing for a **non-current** or non-READY version (`versionId?`). Rejects reprocess of the active READY version |
| `DELETE` | `/api/documents/:id` | Delete document + versions + chunks/embeddings + scoped chats + storage (see retention) |

Upload creates a `Document` plus `DocumentVersion` v1 (set as current pointer; retrieval still requires `READY`). Newer versions process independently; on **READY**, the newest version is promoted to `currentVersionId`. On **FAILED**/**PARTIAL**, the previous current version (and its chunks) remain active so answers never fall back to wiped data. Chunks always store `userId` and are scoped by `document_version_id`. Do not disable `RETRIEVAL_CURRENT_VERSION_ONLY` in multi-version deployments.

### Deletion & retention

**Deleted under application control:** document row; all versions; extracted chunks and pgvector embeddings; original files in configured local/S3 storage (with retries; persistent failures recorded in `orphan_storage_keys` and swept on startup); `DocumentSourceReference` rows; chat sessions whose `documentId` pointed at the document (and their messages).

**Retained by design:** chat sessions **not** scoped to that document — message text may still contain quoted excerpts, though source refs to deleted chunks are removed.

**Outside app control:** database backups/PITR, object-store versioning/soft-delete if enabled by the operator, LLM/embedding provider logs, browser caches, and org SIEM. Configure provider retention separately.

Delete response: `{ "storageCleanup": "complete" | "pending" }`.

### Ingestion pipeline

Processing runs outside controllers:

1. Detect type (PDF / DOCX / text) and reject empty/corrupt files
2. Extract sections with page numbers (PDF), structure (DOCX), and tables where detected
3. Normalize whitespace without collapsing table rows
4. **RAG ingestion** (`services/rag`): structure-aware chunking → version-scoped replace (advisory lock) → batched embeddings with retries → pgvector upsert
5. Persist chunks with `chunkId`, `userId`, `documentId`, `documentVersionId`, `content`, `pageNumber`, `chunkIndex`, `metadata`, and `embedding`
6. Embed all chunks — status becomes **`READY` only if every chunk is embedded**
7. Incomplete extraction or partial embeddings → **`PARTIAL`** (never silently `READY`)
8. Hard failures (empty, corrupt, scanned PDF without OCR) → **`FAILED`**

Vector search uses a **HNSW** cosine index on `document_chunks.embedding`. Tunables: `CHUNK_SIZE`, `CHUNK_OVERLAP`, `EMBEDDING_BATCH_SIZE`, `EMBEDDING_MAX_RETRIES`, `EMBEDDING_RETRY_DELAY_MS`.

### Retrieval (`services/retrieval`)

Chat ask uses a standalone **RetrievalService** that always scopes by authenticated `userId`:

- Cosine similarity against **current document versions** only (by default)
- Configurable top-K, similarity threshold, over-fetch, and max chunks per document
- Optional **hybrid** keyword search (`to_tsvector` + GIN index, with ILIKE fallback) merged via reciprocal rank fusion
- Post-process: threshold, content-hash / near-duplicate dedupe, context-aware selection
- Source metadata on chunks: page, section title/type, extraction method, JSON metadata

Tunables: `RETRIEVAL_TOP_K`, `RETRIEVAL_SIMILARITY_THRESHOLD` (default `0.25` for mock/dev; production providers often use `0.6`–`0.75`), `RETRIEVAL_CURRENT_VERSION_ONLY`, `RETRIEVAL_HYBRID_ENABLED`, `RETRIEVAL_OVERFETCH`, `RETRIEVAL_MAX_PER_DOCUMENT`.

Supported uploads include PDF, TXT, Markdown, and DOCX.

#### OCR limitation

Scanned / image-only PDFs have no digital text layer. By default `OCR_ENABLED=false` and such files fail with an explicit `OCR_REQUIRED` message. Optional OCR is an extension point (`OCR_ENABLED=true`, `OCR_PROVIDER=tesseract|none`); a real provider must be wired before scanned PDFs can succeed.

## Chat

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/chat/sessions` | List owned chat sessions |
| `POST` | `/api/chat/sessions` | Create session (`title?`, `documentId?`) |
| `GET` | `/api/chat/sessions/:id` | Get session + messages + source references |
| `DELETE` | `/api/chat/sessions/:id` | Delete owned session |
| `POST` | `/api/chat/ask` | Ask a question (RAG) |

### `POST /api/chat/ask`

```json
{
  "question": "What does section 2 say?",
  "documentIds": ["optional-uuid", "optional-uuid"],
  "documentId": "optional-uuid",
  "sessionId": "optional-uuid"
}
```

`documentIds` scopes retrieval to selected documents (merged with optional singular `documentId`). Omit both to search all of the user’s ready current-version documents.

Retrieval and writes are scoped by authenticated `userId` (never from the client body). Document excerpt text is treated as untrusted data. If no usable evidence is retrieved, the API returns an **INSUFFICIENT** answer without calling the LLM.

#### Response

```json
{
  "sessionId": "uuid",
  "answer": {
    "text": "…",
    "evidenceQuality": "STRONG|MODERATE|WEAK|INSUFFICIENT",
    "evidenceQualityLabel": "Strong supporting evidence",
    "interpretationNote": "optional distinction of evidence vs interpretation"
  },
  "sources": [
    {
      "documentId": "uuid",
      "documentTitle": "Handbook",
      "pageNumber": 3,
      "supportingText": "…",
      "sectionTitle": "Leave",
      "chunkId": "uuid",
      "evidenceQuality": "STRONG",
      "evidenceQualityLabel": "Strong supporting evidence"
    }
  ],
  "message": { "id": "uuid", "role": "ASSISTANT", "content": "…", "createdAt": "…", "citations": [] }
}
```

Evidence quality is a **descriptive label**, not a calibrated confidence score. Numerical retrieval similarity is not returned as confidence. Assistant messages persist `evidenceQuality` / `interpretationNote` for session history. Citations are server-authored only — clients must not invent references.

The chat UI uses staged loading (retrieve → generate) against this JSON endpoint; token streaming is not supported. Citation clicks open a source panel and can deep-link to `GET /api/documents/:id/file` via `/documents/:id?page=&chunkId=`.

Provider failures: `502 LLM_ERROR` / `LLM_UNAVAILABLE` / `LLM_EMPTY_RESPONSE`, `504 LLM_TIMEOUT` (`LLM_TIMEOUT_MS`).

## Health

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/health` | No | Liveness |
| `GET` | `/ready` | No | Readiness (DB, storage, LLM, embeddings) |

## Error shape

```json
{
  "error": {
    "code": "UNAUTHORIZED | FORBIDDEN | NOT_FOUND | VALIDATION_ERROR | CONFLICT | RATE_LIMITED | INTERNAL_ERROR",
    "message": "Human-readable message",
    "details": {}
  }
}
```

## Security notes

- JWT claims: `sub` (user id), `email`, `tv` (token version).
- Logout increments `tv`; middleware rejects mismatched tokens.
- Ownership checks use `userId` from auth credentials on every user-data query.
- Auth endpoints are rate-limited separately from general API traffic.
