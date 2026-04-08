import json
import os
from collections import Counter
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from langchain_core.messages import HumanMessage, SystemMessage

from config import PROMPT_VERSION, WEB_URLS, WEB_MAX_DEPTH, SOURCES_PATH, chroma_vector_store
from models import (
    QueryRequest,
    QueryResponse,
    Citation,
    IngestRequest,
    IngestResponse,
    HealthResponse,
    SourcesResponse,
    SourcesUpdateRequest,
)
from categories import classify_query
from chunker import (
    split_parent_child,
    swap_children_to_parents,
    save_parent_store,
    load_parent_store,
)
from retriever import store_chunks, retrieve
from llm import generate
from prompts import get_system_message, get_decline_message, format_context, format_query
from app import enforce_citations
from judge import judge_faithfulness
from utils import load_web_docs


_parent_store: dict = {}


def _load_sources() -> dict:
    """Load sources config from JSON. Seeds from WEB_URLS if file doesn't exist."""
    if os.path.exists(SOURCES_PATH):
        with open(SOURCES_PATH, "r") as f:
            return json.load(f)
    data = {"urls": list(WEB_URLS), "dirty": False}
    _save_sources(data)
    return data


def _save_sources(data: dict) -> None:
    with open(SOURCES_PATH, "w") as f:
        json.dump(data, f, indent=2)


@asynccontextmanager
async def lifespan(app: FastAPI):
    global _parent_store
    _parent_store = load_parent_store()
    _load_sources()
    yield


app = FastAPI(
    title="Uplynk RAG API",
    description="RAG pipeline for OTT documentation with page-level categorization",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health", response_model=HealthResponse)
async def health():
    collection_size = len(chroma_vector_store.get()["ids"])
    return HealthResponse(
        status="ok",
        parent_store_size=len(_parent_store),
        chroma_collection_size=collection_size,
    )


@app.get("/sources", response_model=SourcesResponse)
async def get_sources():
    data = _load_sources()
    return SourcesResponse(urls=data["urls"], dirty=data.get("dirty", False))


@app.put("/sources", response_model=SourcesResponse)
async def update_sources(req: SourcesUpdateRequest):
    if not req.urls:
        raise HTTPException(status_code=400, detail="At least one URL is required")
    data = {"urls": req.urls, "dirty": True}
    _save_sources(data)
    return SourcesResponse(urls=data["urls"], dirty=True)


@app.post("/ingest", response_model=IngestResponse)
async def ingest(req: IngestRequest):
    """
    Crawl documents, split into parent/child chunks with category metadata,
    and store in Chroma. Replaces all existing data.
    """
    global _parent_store

    sources = _load_sources()
    urls = sources["urls"]
    if not urls:
        raise HTTPException(status_code=400, detail="No source URLs configured")

    docs = await load_web_docs(urls=urls, max_depth=req.max_depth)
    if not docs:
        raise HTTPException(status_code=400, detail="No documents loaded from URLs")

    children, parent_store = split_parent_child(
        docs,
        parent_chunk_size=req.parent_chunk_size,
        parent_chunk_overlap=req.parent_chunk_overlap,
        child_chunk_size=req.child_chunk_size,
        child_chunk_overlap=req.child_chunk_overlap,
    )

    save_parent_store(parent_store)
    store_chunks(children)
    _parent_store = parent_store

    sources["dirty"] = False
    _save_sources(sources)

    category_counts = Counter(
        doc.metadata.get("category", "general") for doc in children
    )

    return IngestResponse(
        total_docs=len(docs),
        total_parents=len(parent_store),
        total_children=len(children),
        categories=dict(category_counts),
    )


@app.post("/query", response_model=QueryResponse)
async def query(req: QueryRequest):
    """
    Classify the query, retrieve relevant chunks with category filtering,
    generate an LLM response, and validate with citation enforcement + faithfulness judging.
    """
    if not _parent_store:
        raise HTTPException(
            status_code=400,
            detail="Parent store is empty. Run /ingest first.",
        )

    if req.categories:
        categories = req.categories
    else:
        categories = classify_query(req.question, lambda msgs: generate(msgs, max_new_tokens=50))
    categories = list(dict.fromkeys(categories))
    print(f"[query] categories={categories}")

    retrieved_children = retrieve(query=req.question, k=req.k, categories=categories)
    print(f"[query] retrieved {len(retrieved_children)} children")
    for i, c in enumerate(retrieved_children, 1):
        print(f"  [{i}] source={c.metadata.get('source','?')} cat={c.metadata.get('category','?')}")

    if not retrieved_children:
        return QueryResponse(
            answer=get_decline_message(PROMPT_VERSION),
            declined=True,
            categories_used=categories,
            reason="No chunks retrieved for the given query and categories.",
        )

    parent_chunks = swap_children_to_parents(retrieved_children, _parent_store)
    print(f"[query] swapped to {len(parent_chunks)} parent chunks")

    if not parent_chunks:
        return QueryResponse(
            answer=get_decline_message(PROMPT_VERSION),
            declined=True,
            categories_used=categories,
            reason="No parent chunks found for retrieved children.",
        )

    context = format_context(parent_chunks, version=PROMPT_VERSION)
    query_text = format_query(context, req.question, version=PROMPT_VERSION)
    print(f"[query] context length={len(context)} chars, {len(parent_chunks)} chunks")

    messages = [
        SystemMessage(content=get_system_message(PROMPT_VERSION)),
        HumanMessage(content=query_text),
    ]
    llm_response = generate(messages, max_new_tokens=2048)
    print(f"[query] LLM response (first 300 chars): {llm_response[:300]}")

    result = enforce_citations(llm_response, parent_chunks, version=PROMPT_VERSION)

    decline_msg = get_decline_message(PROMPT_VERSION)
    is_declined = not result["valid"] or decline_msg.lower() in result["answer"].lower()

    response = QueryResponse(
        answer=result["answer"],
        citations=[Citation(index=c["index"], source=c["source"]) for c in result["citations"]],
        categories_used=categories,
        declined=is_declined,
        reason=result["reason"],
    )

    if result["valid"] and result["citations"]:
        judge_result = judge_faithfulness(
            user_query=req.question,
            retrieved_chunks=parent_chunks,
            llm_response=result["answer"],
            version=PROMPT_VERSION,
        )
        response.faithful = judge_result["faithful"]
        response.faithfulness_score = judge_result["score"]

        if not judge_result["faithful"]:
            response.answer = get_decline_message(PROMPT_VERSION)
            response.citations = []
            response.declined = True
            response.reason = judge_result["reason"]

    return response
