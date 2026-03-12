"""
Pre-computation script for RAG 3D visualization.
Exports real data from ChromaDB, embeddings model, and tiktoken
into JSON files consumed by the Three.js frontend.

Usage: cd rag-prod-grade && python scripts/export_viz_data.py
"""

import json
import math
import os
import re
import sys
from pathlib import Path

import numpy as np
import tiktoken
from dotenv import load_dotenv
from langchain_chroma import Chroma
from langchain_huggingface import HuggingFaceEmbeddings
from langchain_text_splitters import RecursiveCharacterTextSplitter
from sklearn.decomposition import PCA
from sklearn.metrics.pairwise import cosine_similarity

load_dotenv()

# --- Config ---
CHROMA_DIR = "../outputs/chroma_db/ott_docs"
COLLECTION_NAME = "ott_docs"
OUTPUT_DIR = Path("frontend/public/data")
SAMPLE_QUERIES = [
    "What is HLS?",
    "How does DASH streaming work?",
    "What is DRM and content protection?",
    "Explain AVOD, SVOD, and TVOD business models",
    "What is CMAF?",
    "How does adaptive bitrate streaming work?",
    "What is WebVTT?",
    "What is server-side ad insertion (SSAI)?",
    "How do CDNs deliver video content?",
    "What are video codecs like AV1 and H.264?",
]

OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

# --- Initialize ---
print("Loading embeddings model...")
embeddings_model = HuggingFaceEmbeddings(model_name="sentence-transformers/all-MiniLM-L6-v2")

print("Connecting to ChromaDB...")
chroma_store = Chroma(
    collection_name=COLLECTION_NAME,
    embedding_function=embeddings_model,
    persist_directory=CHROMA_DIR,
)

enc = tiktoken.get_encoding("cl100k_base")


def count_tokens(text: str) -> int:
    return len(enc.encode(text))


def classify_source(meta):
    source = meta.get("source", "")
    if "pdf" in source.lower() or source.endswith(".pdf"):
        return "pdf"
    elif "github" in source.lower() or "raw.githubusercontent" in source:
        return "github"
    elif source.startswith("http"):
        return "web"
    return "unknown"


# ============================================================
# Stage 1: Document Loading metadata
# ============================================================
def export_stage1_loading():
    print("\n--- Stage 1: Document Loading ---")
    collection = chroma_store._collection
    all_data = collection.get(include=["metadatas"])

    sources = {}
    for meta in all_data["metadatas"]:
        source = meta.get("source", "unknown")
        source_type = classify_source(meta)

        if source not in sources:
            sources[source] = {"source_uri": source, "source_type": source_type, "chunk_count": 0}
        sources[source]["chunk_count"] += 1

    result = {
        "total_chunks": len(all_data["ids"]),
        "total_sources": len(sources),
        "sources": sorted(sources.values(), key=lambda x: x["chunk_count"], reverse=True),
    }

    with open(OUTPUT_DIR / "loading_sources.json", "w") as f:
        json.dump(result, f, indent=2)

    print(f"  Exported {len(sources)} sources, {len(all_data['ids'])} total chunks")


# ============================================================
# Stage 2: Chunking samples at different chunk sizes
# ============================================================
def export_stage2_chunking():
    print("\n--- Stage 2: Chunking ---")
    collection = chroma_store._collection
    all_data = collection.get(include=["documents", "metadatas"], limit=50)

    # Find chunks from the same source and reconstruct a sample
    source_chunks = {}
    for i, meta in enumerate(all_data["metadatas"]):
        source = meta.get("source", "unknown")
        if source not in source_chunks:
            source_chunks[source] = []
        source_chunks[source].append(all_data["documents"][i])

    # Pick a source with multiple chunks
    best_source = max(source_chunks.keys(), key=lambda k: len(source_chunks[k]))
    sample_text = "\n\n".join(source_chunks[best_source][:5])
    sample_text = sample_text[:8000]

    chunk_sizes = [200, 300, 400, 500, 600, 700, 800, 1000]
    overlap = 100
    results = {
        "source": best_source,
        "original_text": sample_text,
        "total_tokens": count_tokens(sample_text),
        "total_characters": len(sample_text),
        "overlap": overlap,
        "variations": [],
    }

    for size in chunk_sizes:
        splitter = RecursiveCharacterTextSplitter.from_tiktoken_encoder(
            chunk_size=size, chunk_overlap=overlap
        )
        chunks = splitter.split_text(sample_text)

        chunk_data = []
        for i, chunk_text in enumerate(chunks):
            overlap_text = ""
            overlap_tokens = 0
            if i < len(chunks) - 1:
                next_chunk = chunks[i + 1]
                min_len = min(len(chunk_text), len(next_chunk))
                for j in range(1, min_len + 1):
                    if chunk_text[-j:] == next_chunk[:j]:
                        overlap_text = chunk_text[-j:]
                        overlap_tokens = count_tokens(overlap_text)

            chunk_data.append({
                "index": i,
                "text": chunk_text,
                "token_count": count_tokens(chunk_text),
                "char_count": len(chunk_text),
                "overlap_with_next": overlap_text,
                "overlap_token_count": overlap_tokens,
            })

        results["variations"].append({
            "chunk_size": size,
            "chunk_overlap": overlap,
            "num_chunks": len(chunks),
            "chunks": chunk_data,
        })

    with open(OUTPUT_DIR / "chunking_samples.json", "w") as f:
        json.dump(results, f, indent=2)

    print(f"  Exported chunking for {len(chunk_sizes)} size variations")


# ============================================================
# Stage 3: Embeddings + 3D positions via PCA
# ============================================================
def export_stage3_embeddings():
    print("\n--- Stage 3: Embeddings ---")
    collection = chroma_store._collection
    all_data = collection.get(include=["documents", "metadatas", "embeddings"])

    documents = all_data["documents"]
    metadatas = all_data["metadatas"]
    vectors = np.array(all_data["embeddings"])
    ids = all_data["ids"]

    print(f"  Got {len(documents)} chunks with {vectors.shape[1]}-dim embeddings")

    # PCA to 3D
    print("  Running PCA...")
    pca = PCA(n_components=3)
    positions_3d = pca.fit_transform(vectors)
    explained_variance = pca.explained_variance_ratio_.tolist()

    # Cosine similarity for a subset
    max_for_sim = min(500, len(vectors))
    print(f"  Computing similarity matrix for top {max_for_sim} chunks...")
    sim_matrix = cosine_similarity(vectors[:max_for_sim])

    embeddings_data = []
    for i in range(len(documents)):
        source_type = classify_source(metadatas[i])

        top_similar = []
        if i < max_for_sim:
            sims = sim_matrix[i]
            sorted_indices = np.argsort(sims)[::-1]
            for j in sorted_indices[1:6]:
                top_similar.append({
                    "chunk_index": int(j),
                    "cosine_sim": round(float(sims[j]), 4),
                })

        embeddings_data.append({
            "chunk_id": ids[i],
            "text": documents[i][:300],
            "full_text_length": len(documents[i]),
            "token_count": count_tokens(documents[i]),
            "source_type": source_type,
            "source_uri": metadatas[i].get("source", "unknown"),
            "position_3d": [round(float(x), 4) for x in positions_3d[i]],
            "top_5_similar": top_similar,
        })

    result = {
        "total_chunks": len(documents),
        "embedding_dim": int(vectors.shape[1]),
        "pca_explained_variance_ratio": [round(v, 4) for v in explained_variance],
        "total_variance_captured": round(sum(explained_variance), 4),
        "embeddings": embeddings_data,
    }

    with open(OUTPUT_DIR / "embeddings_3d.json", "w") as f:
        json.dump(result, f, indent=2)

    sim_data = {
        "matrix_size": max_for_sim,
        "matrix": [[round(float(v), 4) for v in row] for row in sim_matrix],
    }
    with open(OUTPUT_DIR / "similarity_matrix.json", "w") as f:
        json.dump(sim_data, f, indent=2)

    print(f"  Exported {len(embeddings_data)} embeddings with 3D positions")
    print(f"  PCA variance captured: {sum(explained_variance):.2%}")


# ============================================================
# Stage 5: Query & Retrieval for sample queries
# ============================================================
def export_stage5_retrieval():
    print("\n--- Stage 5: Query & Retrieval ---")
    collection = chroma_store._collection
    all_data = collection.get(include=["embeddings", "documents", "metadatas"])
    all_vectors = np.array(all_data["embeddings"])
    all_ids = all_data["ids"]

    pca = PCA(n_components=3)
    pca.fit(all_vectors)

    queries_data = []
    for query in SAMPLE_QUERIES:
        print(f"  Processing query: {query}")

        query_vector = np.array(embeddings_model.embed_query(query)).reshape(1, -1)
        query_3d = pca.transform(query_vector)[0]

        sims = cosine_similarity(query_vector, all_vectors)[0]
        sorted_indices = np.argsort(sims)[::-1]

        k = 10
        results = []
        for rank, idx in enumerate(sorted_indices[:k], 1):
            meta = all_data["metadatas"][idx]
            source = meta.get("source", "unknown")
            source_type = classify_source(meta)

            results.append({
                "rank": rank,
                "chunk_id": all_ids[idx],
                "cosine_similarity": round(float(sims[idx]), 4),
                "text_preview": all_data["documents"][idx][:200],
                "source_uri": source,
                "source_type": source_type,
                "position_3d": [round(float(x), 4) for x in pca.transform(all_vectors[idx].reshape(1, -1))[0]],
            })

        non_results = []
        for idx in sorted_indices[-5:]:
            non_results.append({
                "chunk_id": all_ids[idx],
                "cosine_similarity": round(float(sims[idx]), 4),
                "text_preview": all_data["documents"][idx][:200],
                "position_3d": [round(float(x), 4) for x in pca.transform(all_vectors[idx].reshape(1, -1))[0]],
            })

        queries_data.append({
            "query": query,
            "query_token_count": count_tokens(query),
            "query_position_3d": [round(float(x), 4) for x in query_3d],
            "results": results,
            "non_results_sample": non_results,
        })

    with open(OUTPUT_DIR / "sample_queries.json", "w") as f:
        json.dump(queries_data, f, indent=2)

    print(f"  Exported retrieval data for {len(SAMPLE_QUERIES)} queries")


# ============================================================
# Stage 6: Prompt Assembly for a sample query
# ============================================================
def export_stage6_prompt():
    print("\n--- Stage 6: Prompt Assembly ---")

    system_msg = """You are an OTT expert. This is a RAG system created to understand everything from scratch about OTT. This system is helpful for enterprises to onboard candidates into OTT projects. Answer using ONLY the provided context.
You MUST cite sources using [1], [2], etc. for every claim you make.
If the context doesn't contain enough information, say "I don't have enough information in my sources." """

    query = "What is HLS?"
    retriever = chroma_store.as_retriever(search_kwargs={"k": 5})
    retrieved = retriever.invoke(query)

    chunks_data = []
    context = ""
    for i, chunk in enumerate(retrieved, 1):
        source = chunk.metadata.get("source", "unknown")
        chunk_text = f"[{i}] (Source: {source})\n{chunk.page_content}"
        context += chunk_text + "\n\n"

        chunks_data.append({
            "index": i,
            "text": chunk_text,
            "raw_content": chunk.page_content,
            "token_count": count_tokens(chunk_text),
            "source_uri": source,
            "source_type": classify_source(chunk.metadata),
        })

    human_msg = f"Context:\n{context}\nQuestion: {query}"
    full_prompt = system_msg + "\n" + human_msg

    result = {
        "system_message": {
            "text": system_msg,
            "token_count": count_tokens(system_msg),
        },
        "chunks": chunks_data,
        "question": {
            "text": query,
            "token_count": count_tokens(query),
        },
        "human_message": {
            "text": human_msg,
            "token_count": count_tokens(human_msg),
        },
        "total_prompt_tokens": count_tokens(full_prompt),
        "model_context_window": 32768,
        "usage_percentage": round(count_tokens(full_prompt) / 32768 * 100, 2),
    }

    with open(OUTPUT_DIR / "prompt_assembly.json", "w") as f:
        json.dump(result, f, indent=2)

    print(f"  Exported prompt assembly: {result['total_prompt_tokens']} tokens ({result['usage_percentage']}% of context)")


# ============================================================
# Stage 7: LLM Hyperparameters — logits + precomputed probs
# ============================================================
def export_stage7_hyperparams():
    print("\n--- Stage 7: LLM Hyperparameters ---")

    # Representative logits for instruction-tuned models on OTT content
    steps = [
        {
            "step": 1,
            "preceding_text": "HLS is a",
            "top_tokens": [
                {"token": " streaming", "logit": 8.42},
                {"token": " protocol", "logit": 7.91},
                {"token": " video", "logit": 6.13},
                {"token": " media", "logit": 5.87},
                {"token": " HTTP", "logit": 5.21},
                {"token": " standard", "logit": 4.45},
                {"token": " technology", "logit": 3.98},
                {"token": " format", "logit": 3.72},
                {"token": " live", "logit": 3.51},
                {"token": " popular", "logit": 2.89},
                {"token": " widely", "logit": 2.45},
                {"token": " Apple", "logit": 2.12},
                {"token": " adaptive", "logit": 1.88},
                {"token": " method", "logit": 1.54},
                {"token": " way", "logit": 1.21},
                {"token": " system", "logit": 0.93},
                {"token": " delivery", "logit": 0.67},
                {"token": " robust", "logit": 0.34},
                {"token": " powerful", "logit": 0.11},
                {"token": " common", "logit": -0.23},
            ],
        },
        {
            "step": 2,
            "preceding_text": "HLS is a streaming",
            "top_tokens": [
                {"token": " protocol", "logit": 9.15},
                {"token": " technology", "logit": 6.42},
                {"token": " format", "logit": 5.88},
                {"token": " standard", "logit": 5.31},
                {"token": " solution", "logit": 4.22},
                {"token": " method", "logit": 3.67},
                {"token": " platform", "logit": 3.11},
                {"token": " mechanism", "logit": 2.78},
                {"token": " service", "logit": 2.34},
                {"token": " system", "logit": 1.89},
                {"token": " framework", "logit": 1.45},
                {"token": " approach", "logit": 1.12},
                {"token": " technique", "logit": 0.78},
                {"token": " specification", "logit": 0.45},
                {"token": " scheme", "logit": 0.12},
                {"token": " paradigm", "logit": -0.34},
                {"token": " process", "logit": -0.67},
                {"token": " architecture", "logit": -0.89},
                {"token": " workflow", "logit": -1.12},
                {"token": " model", "logit": -1.45},
            ],
        },
        {
            "step": 3,
            "preceding_text": "HLS is a streaming protocol",
            "top_tokens": [
                {"token": " developed", "logit": 8.77},
                {"token": " created", "logit": 6.89},
                {"token": " designed", "logit": 6.45},
                {"token": " introduced", "logit": 5.92},
                {"token": " by", "logit": 5.34},
                {"token": " that", "logit": 4.88},
                {"token": " used", "logit": 4.12},
                {"token": " which", "logit": 3.67},
                {"token": " for", "logit": 3.23},
                {"token": " enabling", "logit": 2.78},
                {"token": " based", "logit": 2.34},
                {"token": " built", "logit": 1.89},
                {"token": " originally", "logit": 1.56},
                {"token": " widely", "logit": 1.12},
                {"token": " primarily", "logit": 0.78},
                {"token": " commonly", "logit": 0.45},
                {"token": " initially", "logit": 0.12},
                {"token": " pioneered", "logit": -0.23},
                {"token": " invented", "logit": -0.56},
                {"token": " standardized", "logit": -0.89},
            ],
        },
    ]

    def softmax(logits, temperature):
        scaled = [l / temperature for l in logits]
        max_val = max(scaled)
        exps = [math.exp(l - max_val) for l in scaled]
        total = sum(exps)
        return [e / total for e in exps]

    for step in steps:
        logits = [t["logit"] for t in step["top_tokens"]]
        step["precomputed_probabilities"] = {}
        for temp in [0.01, 0.1, 0.3, 0.5, 0.7, 1.0, 1.5, 2.0]:
            probs = softmax(logits, temp)
            step["precomputed_probabilities"][str(temp)] = [
                {"token": step["top_tokens"][i]["token"], "probability": round(p, 6)}
                for i, p in enumerate(probs)
            ]

    result = {
        "model": "Qwen/Qwen2.5-7B-Instruct",
        "note": "Logits are representative values for instruction-tuned models on OTT content. Probabilities are computed using the real softmax formula.",
        "softmax_formula": "P(token_i) = exp(logit_i / T) / sum_j(exp(logit_j / T))",
        "steps": steps,
    }

    with open(OUTPUT_DIR / "logits_sample.json", "w") as f:
        json.dump(result, f, indent=2)

    print(f"  Exported {len(steps)} generation steps with logits")


# ============================================================
# Stage 8: Full pipeline trace for a sample query
# ============================================================
def export_stage8_full_trace():
    print("\n--- Stage 8: Full Pipeline Trace ---")

    query = "What is HLS?"
    retriever = chroma_store.as_retriever(search_kwargs={"k": 5})
    retrieved = retriever.invoke(query)

    context = ""
    chunks = []
    for i, chunk in enumerate(retrieved, 1):
        source = chunk.metadata.get("source", "unknown")
        context += f"[{i}] (Source: {source})\n{chunk.page_content}\n\n"

        chunks.append({
            "index": i,
            "text_preview": chunk.page_content[:200],
            "full_text": chunk.page_content,
            "token_count": count_tokens(chunk.page_content),
            "source_uri": source,
            "source_type": classify_source(chunk.metadata),
        })

    result = {
        "query": query,
        "query_token_count": count_tokens(query),
        "retrieved_chunks": chunks,
        "total_context_tokens": count_tokens(context),
        "answer": None,
        "citations_parsed": None,
        "note": "Run with --live flag to include actual LLM answer",
    }

    # Try to get a live answer if HF token is available
    if os.getenv("HUGGINGFACEHUB_API_TOKEN"):
        try:
            from langchain_core.messages import HumanMessage, SystemMessage
            from langchain_huggingface import ChatHuggingFace, HuggingFaceEndpoint

            print("  Calling LLM for live answer...")
            model = HuggingFaceEndpoint(
                repo_id="Qwen/Qwen2.5-7B-Instruct",
                huggingfacehub_api_token=os.getenv("HUGGINGFACEHUB_API_TOKEN"),
                max_new_tokens=512,
                top_k=5,
                top_p=0.2,
                temperature=0.01,
                repetition_penalty=1.1,
            )
            chat = ChatHuggingFace(llm=model)

            system_msg = """You are an OTT expert. Answer using ONLY the provided context.
You MUST cite sources using [1], [2], etc. for every claim you make.
If the context doesn't contain enough information, say "I don't have enough information in my sources." """

            messages = [
                SystemMessage(content=system_msg),
                HumanMessage(content=f"Context:\n{context}\nQuestion: {query}"),
            ]
            response = chat.invoke(messages)

            cited_indices = [int(m) for m in re.findall(r"\[(\d+)\]", response.content)]
            citations = []
            for idx in sorted(set(cited_indices)):
                if 1 <= idx <= len(chunks):
                    citations.append({
                        "index": idx,
                        "source_uri": chunks[idx - 1]["source_uri"],
                        "source_type": chunks[idx - 1]["source_type"],
                        "excerpt": chunks[idx - 1]["text_preview"],
                    })

            hallucinated = [idx for idx in cited_indices if idx < 1 or idx > len(chunks)]

            result["answer"] = response.content
            result["citations_parsed"] = citations
            result["hallucinated_citations"] = hallucinated
            result["answer_token_count"] = count_tokens(response.content)
            result["total_tokens_used"] = (
                count_tokens(system_msg) + count_tokens(context)
                + count_tokens(query) + count_tokens(response.content)
            )

            print(f"  Got live answer with {len(citations)} citations")
        except Exception as e:
            print(f"  LLM call failed: {e}")
            result["note"] = f"LLM call failed: {str(e)}"
    else:
        print("  No HUGGINGFACEHUB_API_TOKEN — skipping live LLM answer")

    with open(OUTPUT_DIR / "full_pipeline_trace.json", "w") as f:
        json.dump(result, f, indent=2)

    print("  Exported full pipeline trace")


# ============================================================
# Main
# ============================================================
if __name__ == "__main__":
    print("=== RAG Visualization Data Export ===\n")

    export_stage1_loading()
    export_stage2_chunking()
    export_stage3_embeddings()
    export_stage5_retrieval()
    export_stage6_prompt()
    export_stage7_hyperparams()
    export_stage8_full_trace()

    print(f"\n=== Done! Files exported to {OUTPUT_DIR}/ ===")
    for f in sorted(OUTPUT_DIR.glob("*.json")):
        size_kb = f.stat().st_size / 1024
        print(f"  {f.name}: {size_kb:.1f} KB")
