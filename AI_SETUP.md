# AI-assisted development notes

Honest record of how ViralLens was built with Cursor Agent + plan-driven workflow. Not a marketing guide.

## How prompts and plans were used

Work proceeded as **plan → implement → verify**, with each major slice approved before coding:

1. Schema / auth
2. SaaS UI shell
3. Ingestion pipeline
4. RAG / embeddings
5. Retrieval engine
6. Q&A / evidence gating
7. Chat frontend + citations
8. Versioning / deletion / ownership
9. Quality review + test gates
10. Production-readiness (this pass): critical UI/ops honesty, Dockerfiles, docs

Plans lived as Cursor plan files; implementation stayed inside Express + Next + Prisma/pgvector without architectural rewrites mid-flight.

## Integration into the workflow

- **Agent mode** for multi-file implementation against an approved plan
- **Plan mode** for scope/constraints before large changes
- **Gates after slices:** `tsc` / ESLint / Vitest on the backend; `tsc` + ESLint on the frontend
- Human review focused on ownership boundaries, storage honesty, and UX bugs that unit tests miss

## Incorrect generated implementation (real example)

**Bug:** PDF viewer painted with pdf.js while the `<canvas>` was still unmounted (render ran during the loading branch), so the detail page showed a blank canvas. Citation deep-links depended on a painted page.

**How found:** Manual smoke of a PDF document detail page after ingestion — automated tests mock pdf-parse/pdfjs and never mount React.

**How corrected:** Two-phase load in `DocumentViewer.tsx` — fetch bytes and exit loading first; a second effect runs `pdfjs` only after `loading` is false and the canvas ref is mounted.

Other class of fixes from the same build: Vitest 5 vs Node 20 engine mismatch (pinned Vitest 2.x); in-place READY reprocess that would wipe a good current version (rejected until a new version path).

## Human verification still required

- Run the gates in [docs/TEST_COVERAGE.md](docs/TEST_COVERAGE.md); do not skip ownership tests
- Mocked PDF/DOCX extraction ≠ live parser behavior on adversarial files
- Fake similarity scores ≠ real embedding relevance against a configured provider
- After PDF canvas fix: open a READY PDF in the UI and confirm a page paints
- Do not claim end-to-end semantic RAG against a real LLM unless that provider is configured and exercised
