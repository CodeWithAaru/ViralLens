# Project status

Snapshot after the production-readiness pass.

## Completed features

- Auth (register/login/logout, JWT + tokenVersion)
- Document upload, list, detail, file download, delete
- Async processing pipeline with status polling UX (silent background poll)
- Versioning: promote current only when READY; activate READY versions
- Hybrid retrieval + evidence-gated Q&A + chat UI with citation deep-links
- PDF viewer two-phase mount/paint; text viewer for TXT/MD
- Ownership hardening tests; production env guards; S3/OCR honesty
- Local single-command setup (`npm run setup` / `npm run dev`)
- Optional `backend/Dockerfile` + `frontend/Dockerfile`; [DEPLOY.md](DEPLOY.md)
- API + test coverage docs

## Known limitations

- OCR not implemented (`OCR_PROVIDER=none`); scanned PDFs fail with `OCR_REQUIRED`
- S3 not implemented; `STORAGE_DRIVER=s3` exits at startup
- Chat is request/response only (no SSE streaming)
- Default local mode uses mock LLM/embeddings (heuristic answers)
- Frontend has no RTL/unit suite
- Compose is DB-only unless you wire the Dockerfiles yourself

## Remaining / accepted gaps

- No turnkey cloud deploy (images + docs only)
- No live e2e suite against real OpenAI/Anthropic
- No content-hash dedupe of identical uploads
- Scanned-PDF / SigV4 / streaming deliberately out of scope for this pass

## Deployment status

- **Local-ready:** Postgres via Compose + `npm run setup` + `npm run dev`
- **Production packaging:** Dockerfiles and env checklist exist; not a fully turnkey hosted product
- Production boot refuses mock LLM/embeddings and placeholder JWT secrets

## Exact local commands

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local
npm install --prefix backend && npm install --prefix frontend && npm install
npm run setup
npm run dev
```

Gates:

```bash
npm run db:up
npm run db:migrate
cd backend && npm run typecheck && npm run lint && npm test
cd frontend && npm run typecheck && npm run lint
```
