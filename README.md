# ViralLens

Private document intelligence: upload your files, index them, and ask questions grounded in retrieved excerpts — not free-form model invention.

## Features

- JWT signup/login with token-version logout invalidation
- Upload PDF, DOCX, TXT, Markdown; ownership-scoped list/detail/download/delete
- Async ingestion (extract → chunk → embed → READY/FAILED) with version promote-on-READY
- Hybrid retrieval (pgvector + keyword) with RRF fusion and evidence-gated answers
- Chat sessions with citations that deep-link into the document viewer
- Local disk storage by default; production refuses mock LLM/embeddings and placeholder JWT secrets

## Architecture

```mermaid
flowchart LR
  UI[Next.js UI] -->|JWT Bearer| API[Express API]
  API --> PG[(PostgreSQL + pgvector)]
  API --> FS[Local file storage]
  API --> LLM[LLM provider]
  API --> EMB[Embedding provider]
  UI -->|file bytes| Viewer[PDF / text viewer]
```

| Layer | Choice |
| --- | --- |
| Frontend | Next.js App Router, TypeScript, Tailwind |
| Backend | Express, TypeScript |
| Data | PostgreSQL 16 + pgvector (HNSW), Prisma |
| Auth | JWT + bcrypt; `tokenVersion` revoke on logout |
| Storage | Local filesystem (`STORAGE_DRIVER=local`) |
| AI | Pluggable LLM/embeddings; `mock` for local only |

### Database design (high level)

- `User` — credentials + `tokenVersion`
- `Document` / `DocumentVersion` — current version pointer; chunks hang off versions
- `DocumentChunk` — text + `vector` embedding + page/offset metadata
- `ChatSession` / `ChatMessage` — scoped to user; optional document filter
- Soft/hard deletion paths remove owned rows and storage keys (orphan retry for files)

### RAG workflow

1. Upload → PENDING → extract text → chunk → batch embed → READY (or FAILED)
2. Ask → embed query → hybrid retrieve (owned + current version) → evidence gate
3. Structured answer with citations (`chunkId`, page, excerpt); insufficient evidence → explicit no-answer

### Security architecture

- All document/chat routes require auth and bind `userId`
- Cross-user IDs return 404 (no existence leak)
- File downloads ownership-checked
- Production env refuses `LLM_PROVIDER=mock`, `EMBEDDING_PROVIDER=mock`, and weak/`change-me` `JWT_SECRET`
- CORS from configured origins; Helmet + rate limits on auth

## Local setup

**Prerequisites:** Node.js 20+, Docker Compose, npm.

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local
# Local: mock LLM/embeddings OK. Change JWT_SECRET before any shared deploy.

npm install --prefix backend
npm install --prefix frontend
npm install                 # root: concurrently for npm run dev

npm run setup               # docker compose up → wait Postgres → migrate deploy
npm run dev                 # API :4000 + UI :3000
```

Then register at `/register`, upload at `/documents/upload`, chat at `/chat`.

- API health: `GET http://localhost:4000/health`
- Ready: `GET http://localhost:4000/ready`
- Deploy notes: [docs/DEPLOY.md](docs/DEPLOY.md)

Compose starts **Postgres only**. Optional production images: `backend/Dockerfile`, `frontend/Dockerfile`.

## Environment variables

See `backend/.env.example` and `frontend/.env.example`. Highlights:

| Variable | Notes |
| --- | --- |
| `DATABASE_URL` | Postgres with `vector` extension |
| `JWT_SECRET` | ≥32 chars; no `change-me` in production |
| `LLM_*` / `EMBEDDING_*` | Real providers in production; mock local-only |
| `STORAGE_DRIVER` | `local` only — `s3` fails fast (not implemented) |
| `OCR_PROVIDER` | `none` only — scanned PDFs → `OCR_REQUIRED` |
| `NEXT_PUBLIC_API_URL` | Browser API base (no trailing slash) |
| `CORS_ORIGIN` | Frontend origin(s), comma-separated |

## API

Authenticated REST surface: auth, documents (upload/list/file/versions/reprocess), chat/ask. Full reference: [docs/API.md](docs/API.md).

## Testing

```bash
npm run db:up && npm run db:migrate
cd backend && npm run typecheck && npm run lint && npm test
cd frontend && npm run typecheck && npm run lint
```

Coverage map and caveats (mocked PDF/DOCX ≠ live semantic RAG): [docs/TEST_COVERAGE.md](docs/TEST_COVERAGE.md).

## Technical trade-offs

- **pgvector in-process** vs external vector DB — simpler ops; scale limited by Postgres
- **Mock providers** for zero-key local loop — not production-capable; gated at boot
- **Local storage** default — no AWS SigV4 yet; intentional fail-fast on `s3`
- **Promote-on-READY versioning** — failed reindex does not flip current; in-place READY reprocess rejected to protect prior successful version
- **Evidence-gated answers** — prefer “insufficient” over hallucinated citations

## Intentionally not implemented

- Real AWS S3 SigV4 uploads
- Tesseract / cloud OCR for scanned PDFs
- Streaming chat (SSE/WebSocket)
- Frontend RTL/unit test suite
- Multi-tenant orgs / SSO

## Biggest risks

1. Mock or misconfigured embeddings in a shared environment → useless retrieval
2. Embedding dimension mismatch after model change without DB recreate
3. Scanned PDFs always fail until OCR exists
4. Local disk loss if volume not persisted
5. Treating Vitest mocked PDF/retrieval scores as proof of live RAG quality

## Status

See [docs/STATUS.md](docs/STATUS.md) for completed features, known limitations, remaining accepted gaps, and deployment posture. AI-assisted build notes: [AI_SETUP.md](AI_SETUP.md).
