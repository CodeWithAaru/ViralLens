# ViralLens

Private document intelligence platform. Upload documents, index their content, and ask grounded questions — with answers backed by retrieved excerpts from your own files.

## Architecture

```
ViralLens-Chat/
├── backend/          Express + TypeScript API (Prisma, pgvector, JWT auth)
├── frontend/         Next.js + TypeScript + Tailwind UI
└── docker-compose.yml  PostgreSQL 16 with pgvector
```

| Layer | Stack |
| --- | --- |
| Frontend | Next.js (App Router), TypeScript, Tailwind CSS |
| Backend | Node.js, Express, TypeScript |
| Database | PostgreSQL + pgvector |
| ORM | Prisma |
| Auth | JWT (Bearer tokens) with logout/token-version invalidation |
| Storage | Local disk (dev) with S3-compatible driver abstraction |
| AI | Configurable LLM + embedding providers; RAG pipeline with batched retries + pgvector HNSW |

## Prerequisites

- Node.js 20+
- Docker / Docker Compose
- npm 10+

## Quick start

### 1. Start PostgreSQL (with pgvector)

```bash
docker compose up -d
```

### 2. Backend

```bash
cd backend
cp .env.example .env   # already usable defaults for local mock mode
npm install
npx prisma migrate deploy
npm run dev
```

API listens on [http://localhost:4000](http://localhost:4000).

Health checks:

- `GET /health` — liveness
- `GET /ready` — database, storage, LLM, embeddings

### 3. Frontend

```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

App listens on [http://localhost:3000](http://localhost:3000).

### 4. Use the product

1. Create an account at `/register`
2. Open the dashboard at `/dashboard`
3. Upload a PDF, DOCX, TXT, or Markdown file from `/documents/upload`
4. Wait until the document status is **ready** (scanned PDFs fail unless OCR is enabled — see docs)
5. Ask questions in `/chat`

Authenticated app routes: `/dashboard`, `/documents`, `/documents/upload`, `/documents/[id]`, `/chat`, `/settings`.

By default the API uses **mock** LLM and embedding providers so you can develop without external API keys. Answers will be heuristic placeholders; retrieval still runs against stored chunk vectors.

## Environment configuration

### Backend (`backend/.env`)

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string |
| `JWT_SECRET` | Signing secret (≥ 32 characters) |
| `STORAGE_DRIVER` | `local` or `s3` |
| `STORAGE_LOCAL_PATH` | Local private storage root |
| `S3_*` | Bucket credentials when `STORAGE_DRIVER=s3` |
| `LLM_PROVIDER` | `mock` \| `openai` \| `anthropic` \| `ollama` |
| `LLM_API_KEY` / `LLM_BASE_URL` / `LLM_MODEL` | LLM settings |
| `LLM_TIMEOUT_MS` | LLM HTTP timeout (default 30000) |
| `EMBEDDING_PROVIDER` | `mock` \| `openai` \| `ollama` |
| `EMBEDDING_*` | Embedding model + dimensions |
| `CHUNK_SIZE` / `CHUNK_OVERLAP` | Text chunking |
| `RETRIEVAL_TOP_K` | Max chunks returned to the LLM (default 6) |
| `RETRIEVAL_SIMILARITY_THRESHOLD` | Min cosine similarity (default 0.25 for mock/dev) |
| `RETRIEVAL_CURRENT_VERSION_ONLY` | Search only current document versions (default true) |
| `RETRIEVAL_HYBRID_ENABLED` | Blend keyword FTS with vectors via RRF (default true) |
| `RETRIEVAL_OVERFETCH` | Over-fetch multiplier before post-process (default 3) |
| `RETRIEVAL_MAX_PER_DOCUMENT` | Cap chunks per document in context (default 3) |
| `MAX_UPLOAD_BYTES` | Upload size limit |
| `ALLOWED_MIME_TYPES` | Comma-separated MIME allow-list |

### Frontend (`frontend/.env.local`)

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_API_URL` | Backend base URL (default `http://localhost:4000`) |

### Example: OpenAI-compatible providers

```env
LLM_PROVIDER=openai
LLM_API_KEY=sk-...
LLM_MODEL=gpt-4o-mini

EMBEDDING_PROVIDER=openai
EMBEDDING_API_KEY=sk-...
EMBEDDING_MODEL=text-embedding-3-small
EMBEDDING_DIMENSIONS=1536
```

### Example: local Ollama

```env
LLM_PROVIDER=ollama
LLM_BASE_URL=http://127.0.0.1:11434/v1
LLM_MODEL=llama3.2

EMBEDDING_PROVIDER=ollama
EMBEDDING_BASE_URL=http://127.0.0.1:11434/v1
EMBEDDING_MODEL=nomic-embed-text
EMBEDDING_DIMENSIONS=768
```

If you change `EMBEDDING_DIMENSIONS`, recreate the database (or alter the `document_chunks.embedding` column) so the vector size matches.

## API overview

Full endpoint documentation: [docs/API.md](docs/API.md)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | No | Create account |
| POST | `/api/auth/login` | No | Obtain JWT |
| POST | `/api/auth/logout` | Yes | Invalidate outstanding JWTs |
| GET | `/api/auth/me` | Yes | Current user |
| GET/POST/DELETE | `/api/documents` | Yes | List / upload / delete |
| POST | `/api/documents/:id/reprocess` | Yes | Re-run parsing + embeddings |
| GET/POST/DELETE | `/api/chat/sessions` | Yes | Chat session CRUD |
| POST | `/api/chat/ask` | Yes | Ask a question (RAG) |

Upload uses `multipart/form-data` with field name `file` (optional `title`).

## Scripts

**Backend**

- `npm run dev` — watch mode
- `npm run build` / `npm start` — production
- `npm run lint` / `npm run format`
- `npm run db:migrate` — Prisma migrate (dev)
- `npm run db:studio` — Prisma Studio
- `npm test` — Auth and ownership test suite

**Frontend**

- `npm run dev` / `npm run build` / `npm start`
- `npm run lint` / `npm run format`

## Security notes

- Documents are stored privately (local filesystem under `backend/storage`, or a private S3 bucket).
- JWT secrets must be long and random in production.
- Set production `CORS_ORIGIN` to your frontend origin(s) only (comma-separated). Helmet security headers are enabled on the API.
- Rate limits: auth (20/15m), uploads (20/min), ask (30/min), file download (60/min), general API (120/min).
- Ownership is enforced on every document/chat ID route; retrieval SQL always binds the authenticated `userId`.
- Provider error bodies are not logged (status only). Authorization headers and secrets are redacted from logs.
- Document contents are treated as untrusted data in prompts (prompt-injection resistant framing).
- Document delete removes app-controlled rows and files; see `docs/API.md` retention policy for chat history and external-provider limitations.
- Never commit real `.env` files or uploaded documents.

## License

Private / proprietary — all rights reserved unless otherwise stated.
