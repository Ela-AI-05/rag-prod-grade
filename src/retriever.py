from langchain_core.documents import Document
from langchain_community.retrievers import BM25Retriever
from langchain_classic.retrievers import EnsembleRetriever, ContextualCompressionRetriever
from langchain_classic.retrievers.document_compressors import CrossEncoderReranker

from config import (
    chroma_vector_store,
    cross_encoder,
    DEFAULT_RETRIEVAL_K,
    CANDIDATE_MULTIPLIER,
    BM25_WEIGHT,
    VECTOR_WEIGHT,
)


CHROMA_BATCH_SIZE = 5000


def store_chunks(chunks: list[Document]) -> int:
    """Clear existing documents from Chroma and store new chunks in batches. Returns count stored."""
    existing = chroma_vector_store.get()
    if existing["ids"]:
        for i in range(0, len(existing["ids"]), CHROMA_BATCH_SIZE):
            chroma_vector_store.delete(ids=existing["ids"][i : i + CHROMA_BATCH_SIZE])

    for i in range(0, len(chunks), CHROMA_BATCH_SIZE):
        batch = chunks[i : i + CHROMA_BATCH_SIZE]
        chroma_vector_store.add_documents(batch)
        print(f"[store] added batch {i // CHROMA_BATCH_SIZE + 1}: {len(batch)} chunks")

    return len(chunks)


def get_all_docs_from_store(
    categories: list[str] | None = None,
) -> list[Document]:
    """Fetch documents from Chroma, optionally filtered by category."""
    kwargs: dict = {"include": ["documents", "metadatas"]}
    if categories:
        kwargs["where"] = {"category": {"$in": categories}}
    result = chroma_vector_store.get(**kwargs)
    docs = []
    for i, text in enumerate(result["documents"]):
        metadata = result["metadatas"][i] if result["metadatas"] else {}
        docs.append(Document(page_content=text, metadata=metadata))
    return docs


def retrieve(
    query: str,
    k: int = DEFAULT_RETRIEVAL_K,
    categories: list[str] | None = None,
) -> list[Document]:
    """
    Hybrid retrieval + cross-encoder reranking with optional category filtering.

    1. Vector retriever (cosine similarity) + BM25 retriever (term frequency)
    2. Reciprocal Rank Fusion via EnsembleRetriever
    3. Cross-encoder reranks the merged candidates down to top-k
    """
    candidate_k = k * CANDIDATE_MULTIPLIER

    search_kwargs: dict = {"k": candidate_k}
    if categories:
        search_kwargs["filter"] = {"category": {"$in": categories}}
    vector_retriever = chroma_vector_store.as_retriever(search_kwargs=search_kwargs)

    all_docs = get_all_docs_from_store(categories=categories)
    if not all_docs:
        return vector_retriever.invoke(query)
    bm25_retriever = BM25Retriever.from_documents(all_docs, k=candidate_k)

    hybrid_retriever = EnsembleRetriever(
        retrievers=[bm25_retriever, vector_retriever],
        weights=[BM25_WEIGHT, VECTOR_WEIGHT],
    )

    reranker = CrossEncoderReranker(model=cross_encoder, top_n=k)
    reranking_retriever = ContextualCompressionRetriever(
        base_compressor=reranker,
        base_retriever=hybrid_retriever,
    )

    return reranking_retriever.invoke(query)
