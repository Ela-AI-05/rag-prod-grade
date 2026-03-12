# Production-Grade OTT RAG System — Implementation Plan

## Context

Building a domain-specific "Ask My Doc" RAG system for OTT crash course learners. Users can ask questions about OTT platforms and get cited answers from curated web pages, PDFs, and GitHub repos. FastAPI backend + React frontend, built in 3 phases.

---

## Project Structure

```
rag-prod-grade/
├── assets/                          # (existing) Source documents
├── backend/                         # FastAPI application
│   ├── main.py                      # App factory, lifespan, CORS
│   ├── config.py                    # Pydantic Settings (.env based, RAG_ prefix)
│   ├── dependencies.py              # FastAPI DI (get_retriever, get_llm)
│   ├── ingestion/
│   │   ├── loaders.py               # WebLoader, PDFLoader, GitHubLoader
│   │   ├── chunker.py               # Token-based splitter (600 tokens, 100 overlap)
│   │   ├── metadata.py              # Source enrichment (chunk_id, source_type, timestamp)
│   │   └── pipeline.py              # Orchestrates: load → chunk → store
│   ├── retrieval/
│   │   ├── vector_store.py          # ChromaDB wrapper
│   │   ├── embeddings.py            # OpenAI text-embedding-3-small
│   │   ├── bm25.py                  # Phase 2: BM25 sparse retriever
│   │   ├── hybrid.py                # Phase 2: RRF merge vector + BM25
│   │   └── reranker.py              # Phase 2: Cross-encoder re-ranking
│   ├── generation/
│   │   ├── prompts.py               # Loads versioned YAML prompts
│   │   ├── chain.py                 # LCEL chain: retrieve → format → generate → parse
│   │   └── citations.py             # Citation extraction + decline-if-unsupported
│   ├── api/
│   │   ├── routes_query.py          # POST /api/query
│   │   ├── routes_ingest.py         # POST /api/ingest/run, GET /api/ingest/status
│   │   ├── routes_health.py         # GET /api/health
│   │   └── routes_eval.py           # Phase 3
│   ├── models/                      # Pydantic request/response schemas
│   │   ├── query.py                 # QueryRequest, QueryResponse, Citation
│   │   ├── ingest.py                # IngestStatus, IngestResult
│   │   └── eval.py                  # EvalRequest, EvalResult
│   └── utils/
│       ├── logging.py               # structlog setup
│       └── errors.py                # Custom exceptions + handlers
├── frontend/                        # Vite + React + TypeScript + Tailwind
│   └── src/
│       ├── api/client.ts            # Axios wrapper
│       ├── components/
│       │   ├── ChatWindow.tsx       # Main Q&A interface
│       │   ├── MessageBubble.tsx    # Message with inline citations
│       │   ├── CitationCard.tsx     # Expandable source reference
│       │   ├── SourceBadge.tsx      # PDF/Web/GitHub badge
│       │   └── TopicSidebar.tsx     # OTT topic navigation with preset questions
│       ├── pages/
│       │   ├── ChatPage.tsx         # Main page
│       │   ├── IngestPage.tsx       # Admin: trigger ingestion
│       │   └── EvalPage.tsx         # Phase 3: eval results
│       └── types/index.ts
├── prompts/                         # Versioned prompt templates
│   └── v1/
│       ├── system.yaml
│       └── query.yaml
├── evaluation/                      # Phase 3
│   ├── golden_dataset.jsonl         # 50-200 verified QA pairs
│   ├── eval_runner.py               # RAGAS-based scoring
│   └── metrics.py
├── scripts/
│   ├── ingest.py                    # CLI: python scripts/ingest.py --source all
│   └── eval.py                      # CLI: python scripts/eval.py
├── tests/
├── docker/
│   ├── Dockerfile.backend
│   ├── Dockerfile.frontend
│   └── docker-compose.yml
├── .env.example
├── pyproject.toml
├── Makefile
└── .github/workflows/ci.yml        # Phase 3: tests + eval on PR
```

---

## API Endpoints

| Method | Endpoint                    | Phase | Purpose                        |
|--------|-----------------------------|-------|--------------------------------|
| GET    | /api/health                 | 1     | Liveness + readiness           |
| POST   | /api/query                  | 1     | Question → answer + citations  |
| POST   | /api/ingest/run             | 1     | Trigger ingestion (background) |
| GET    | /api/ingest/status/{job_id} | 1     | Poll ingestion progress        |
| POST   | /api/eval/run               | 3     | Trigger RAGAS evaluation       |
| GET    | /api/eval/results/{job_id}  | 3     | Retrieve eval metrics          |

**Query Response shape:**

```json
{
  "answer": "DASH is...",
  "citations": [
    {"index": 1, "source_uri": "https://...", "source_type": "web", "excerpt": "..."}
  ],
  "no_answer": false,
  "model": "gpt-4o-mini",
  "latency_ms": 1230
}
```

---

## Key Architectural Decisions

- **ChromaDB embedded** (not server) — corpus is ~1-3K chunks, no need for separate server
- **LCEL chain** (not LangGraph) — flow is linear retrieve→generate, no branching needed yet
- **Token-based chunking** via `from_tiktoken_encoder` — measures actual tokens, not characters
- **Background ingestion** via FastAPI BackgroundTasks — loading 29 URLs takes minutes
- **Prompt versioning** via YAML files in `prompts/` — simple, diffable, no DB needed
- **RRF for hybrid search** (Phase 2) — robust default, no tuning needed
- **OpenAI GPT-4o-mini** for generation, **text-embedding-3-small** for embeddings

---

## Files to Migrate

- `src/app.py` → `backend/ingestion/loaders.py` (WebLoader + bs4_extractor)
- `src/app.py` can be archived after migration

---

## Implementation Tasks

### Phase 1A: Backend (~4.5 hours)

| #  | Task                        | Time   | Details                                                                          |
|----|-----------------------------|--------|----------------------------------------------------------------------------------|
| 1  | Project scaffolding         | 15 min | `pyproject.toml`, `Makefile`, `.env.example`, `.gitignore`, `__init__.py` files   |
| 2  | Config + logging + errors   | 20 min | `config.py` (Pydantic Settings), `utils/logging.py` (structlog), `utils/errors.py` |
| 3  | FastAPI app + health route  | 15 min | `main.py` (lifespan, CORS), `routes_health.py`, verify server runs               |
| 4  | Ingestion loaders           | 40 min | `loaders.py` — WebLoader (migrate from `src/app.py`), PDFLoader, GitHubLoader    |
| 5  | Chunker + metadata          | 20 min | `chunker.py` (tiktoken 600/100), `metadata.py` (chunk_id, source_type, timestamp)|
| 6  | Vector store + embeddings   | 20 min | `vector_store.py` (ChromaDB wrapper), `embeddings.py` (text-embedding-3-small)   |
| 7  | Ingestion pipeline + routes | 30 min | `pipeline.py` (load→chunk→store), `routes_ingest.py`, `scripts/ingest.py` CLI    |
| 8  | Prompt templates            | 15 min | `prompts/v1/system.yaml`, `query.yaml`, `prompts.py` YAML loader                 |
| 9  | LCEL chain + citations      | 30 min | `chain.py` (retrieve→format→generate→parse), `citations.py` (extraction + no-answer) |
| 10 | Query models + route        | 15 min | `models/query.py`, `models/ingest.py`, `routes_query.py`, `dependencies.py`      |
| 11 | Basic tests                 | 30 min | Unit tests for loaders, chunker, citations, chain                                |

### Phase 1B: Frontend (~3.5 hours)

| #  | Task                                   | Time   | Details                                                        |
|----|----------------------------------------|--------|----------------------------------------------------------------|
| 12 | Scaffold Vite + React + TS + Tailwind  | 20 min | Project init, config, folder structure                         |
| 13 | API client                             | 15 min | `api/client.ts` — Axios wrapper with base URL, error handling  |
| 14 | TypeScript types                       | 10 min | `types/index.ts` — matching backend schemas                    |
| 15 | ChatPage + ChatWindow + InputBar       | 45 min | Main Q&A interface, message list, input with submit            |
| 16 | MessageBubble + CitationCard + SourceBadge | 40 min | Inline citations, expandable source cards, PDF/Web/GitHub badges |
| 17 | TopicSidebar                           | 30 min | OTT topic categories with preset starter questions             |
| 18 | IngestPage                             | 25 min | Admin trigger button + progress polling                        |
| 19 | Loading states + error handling        | 25 min | Skeletons, error toasts, empty states                          |

### Phase 2: Production Quality (~5 hours)

| #  | Task                          | Time   | Details                                                  |
|----|-------------------------------|--------|----------------------------------------------------------|
| 20 | BM25 retriever                | 30 min | `bm25.py` — sparse retrieval from ChromaDB docs          |
| 21 | Hybrid search (RRF)           | 30 min | `hybrid.py` — Reciprocal Rank Fusion merging vector + BM25 |
| 22 | Cross-encoder reranker        | 30 min | `reranker.py` — sentence-transformers or Cohere          |
| 23 | Update chain for hybrid       | 20 min | Swap retriever in chain, test end-to-end                 |
| 24 | Citation enforcement          | 20 min | Decline if chunks don't support answer                   |
| 25 | Prompt v2                     | 15 min | `prompts/v2/` — stricter citation instructions           |
| 26 | Clean dependency injection    | 25 min | Swappable retriever/reranker via FastAPI DI              |
| 27 | Docker setup                  | 40 min | `Dockerfile.backend`, `Dockerfile.frontend`, `docker-compose.yml` |
| 28 | Integration tests             | 30 min | Hybrid retrieval end-to-end tests                        |

### Phase 3: Measurement (~4 hours)

| #  | Task                      | Time   | Details                                                    |
|----|---------------------------|--------|------------------------------------------------------------|
| 29 | Golden dataset seed script| 30 min | `scripts/seed_golden.py` — LLM-assisted QA pair generation |
| 30 | Golden dataset curation   | 45 min | `golden_dataset.jsonl` — 50-200 verified QA pairs          |
| 31 | RAGAS eval runner         | 45 min | `eval_runner.py` + `metrics.py` — faithfulness scoring     |
| 32 | Eval CLI                  | 15 min | `scripts/eval.py` — CLI entrypoint                         |
| 33 | Eval routes + UI page     | 40 min | `routes_eval.py` + `EvalPage.tsx` — view results in browser|
| 34 | CI/CD pipeline            | 25 min | `.github/workflows/ci.yml` — fail PR if faithfulness drops |

---

## Time Summary

| Phase                    | Time     | Cumulative |
|--------------------------|----------|------------|
| **1A — Backend**         | ~4.5 hrs | 4.5 hrs    |
| **1B — Frontend**        | ~3.5 hrs | 8 hrs      |
| **2 — Production Quality** | ~5 hrs | 13 hrs     |
| **3 — Measurement**      | ~4 hrs   | **17 hrs** |

---

## Verification Checklist

1. `make serve` → `curl localhost:8000/api/health` returns ok
2. `make ingest` → chunks appear in ChromaDB
3. `curl -X POST localhost:8000/api/query -d '{"question":"What is HLS?"}'` → answer with citations
4. `cd frontend && npm run dev` → chat UI works at localhost:5173
5. `make test` → all tests pass
6. Phase 3: `make eval` → RAGAS scores printed, CI blocks if below threshold
