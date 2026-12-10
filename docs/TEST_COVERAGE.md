# Test coverage map

Automated tests run via `npm --prefix backend test`. Frontend has no unit-test suite; quality is enforced with `typecheck` + `lint` and explicit loading/empty/error UX.

**Do not treat “mocked” checks as live semantic RAG or production PDF rendering proof.**

| Area | Requirement | Status | How tested |
| --- | --- | --- | --- |
| Auth | Signup | Tested | `tests/auth.test.ts` |
| Auth | Login | Tested | `tests/auth.test.ts` |
| Auth | Invalid credentials | Tested | Wrong password + unknown email |
| Auth | Unauthorized | Tested | No token, revoked token, missing claims |
| Auth | Invalid signup payload | Tested | Validation 400 |
| Docs | Valid PDF | Tested (mocked pdfjs) | `tests/documents/processing.test.ts` |
| Docs | Corrupted PDF | Tested | `detectDocumentKind` + corrupt header |
| Docs | Empty PDF | Tested (mocked) | `numPages: 0` → CORRUPT_DOCUMENT |
| Docs | Long documents | Tested | `planChunks` large synthetic section |
| Docs | Tables | Tested | `tests/ingestion.test.ts` |
| Docs | DOCX | Tested (mocked mammoth) | Paragraphs + table; empty HTML |
| Docs | Duplicate uploads | Tested | Same bytes → two create transactions (no content-hash dedupe) |
| RAG | Relevant retrieval | Tested (fake scores) | High similarity retained — **not** live embedding relevance |
| RAG | Irrelevant | Tested (fake scores) | Below-threshold dropped |
| RAG | No-answer | Tested | Empty retrieve → INSUFFICIENT |
| RAG | Citation correctness | Tested | Invalid `sourceExcerptIds` never invent chunkIds |
| RAG | Multi-doc queries | Tested | Two owned docs → sources from both |
| RAG | Version isolation | Tested | SQL `current_version_id`; fake current-only hits |
| Security | Cross-user doc access | Tested | `tests/ownership.test.ts` |
| Security | Cross-user retrieval | Tested | Vector + keyword SQL bind `userId` |
| Security | Unauthorized downloads | Tested | File route 401 / cross-user 404 |
| Security | Malicious doc content | Tested | Injection string only inside excerpt delimiters |
| Security | Deletion verification | Tested | Scoped chats + document delete + storage keys |
| Versioning | Upload newer version | Tested | No current flip until READY |
| Versioning | Active selection | Tested | Activate READY / reject FAILED |
| Versioning | Old chunk exclusion | Tested | Current-version filter path |
| Versioning | Failed re-indexing | Tested | FAILED does not promote; READY current reprocess rejected |

## Intentionally weaker / untested

- Live Postgres + real pgvector similarity ranking
- Real OpenAI/Anthropic provider calls
- Frontend component/RTL tests
- Full binary PDF/DOCX fixtures without mocks
- True semantic “relevance” of embeddings

## Gates

```bash
npm run typecheck
npm run lint
npm test
```
