# Deployment

## What Docker Compose runs today

[`docker-compose.yml`](../docker-compose.yml) starts **PostgreSQL 16 with pgvector only**. It does not start the API or the Next.js UI. Application images are optional (see Dockerfiles below).

## Local development (recommended)

```bash
# From repo root
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local
# Edit backend/.env — keep JWT_SECRET ≥ 32 chars; mock LLM/embeddings OK for local

npm install --prefix backend
npm install --prefix frontend

npm run setup          # db:up → wait for Postgres → migrate deploy
npm run dev            # API :4000 + UI :3000
```

Health:

- `GET http://localhost:4000/health` — liveness
- `GET http://localhost:4000/ready` — DB / storage / LLM / embeddings (mock providers report ok locally)

## Database migrations

```bash
npm run db:up
npm run db:migrate          # prisma migrate deploy
# Dev iteration:
npm --prefix backend run db:migrate   # prisma migrate dev
```

If you change `EMBEDDING_DIMENSIONS`, recreate the DB or alter the `document_chunks.embedding` column to match.

## Production checklist

1. `NODE_ENV=production`
2. Strong `JWT_SECRET` (not containing `change-me`)
3. Real `LLM_PROVIDER` / `EMBEDDING_PROVIDER` (mock is **refused** in production)
4. `CORS_ORIGIN` set to your frontend origin(s), comma-separated
5. `STORAGE_DRIVER=local` (S3 is not implemented — process exits if `s3` is selected)
6. `OCR_PROVIDER=none` (OCR is not implemented)
7. Run migrations before or at API start: `npx prisma migrate deploy`
8. Persist `STORAGE_LOCAL_PATH` (or volume-mount it) across restarts

## Building application images

```bash
# API
docker build -t virallens-api ./backend

# Web (bake public API URL at build time)
docker build -t virallens-web \
  --build-arg NEXT_PUBLIC_API_URL=https://api.example.com \
  ./frontend
```

Run API with `DATABASE_URL` pointing at a managed Postgres that has the `vector` extension. The backend Dockerfile runs `prisma migrate deploy` then `node dist/index.js`.

Compose remains DB-only unless you add your own service definitions that reference these images.

## Retention reminders

Document deletion removes application-controlled rows and local files (with orphan retry). Database backups, provider logs, and browser caches are outside app control — see `docs/API.md`.
