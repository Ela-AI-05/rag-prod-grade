"""
Citation enforcement — validates LLM responses against retrieved chunks.
"""

import re

from prompts import get_decline_message
from config import PROMPT_VERSION


def enforce_citations(
    response_text: str,
    retrieved_chunks: list,
    version: str = PROMPT_VERSION,
) -> dict:
    """
    Validate that the LLM response is properly grounded in retrieved chunks.

    Checks:
    1. Self-decline detection
    2. Response must contain at least one citation [N]
    3. All cited indices must be within bounds
    4. Cited chunks must have word overlap with the response

    Returns dict with keys: valid, answer, citations, reason
    """
    decline_msg = get_decline_message(version)

    if decline_msg.lower() in response_text.lower():
        return {
            "valid": True,
            "answer": decline_msg,
            "citations": [],
            "reason": None,
        }

    cited_indices = re.findall(r"\[(\d+)\]", response_text)
    if not cited_indices:
        return {
            "valid": False,
            "answer": decline_msg,
            "citations": [],
            "reason": "LLM response contained no citations.",
        }

    valid_citations = []
    invalid_indices = []
    for idx_str in set(cited_indices):
        idx = int(idx_str)
        if 0 < idx <= len(retrieved_chunks):
            chunk = retrieved_chunks[idx - 1]
            source = chunk.metadata.get("source", "unknown")
            valid_citations.append({
                "index": idx,
                "source": source,
                "text_preview": chunk.page_content[:200],
                "full_content": chunk.page_content,
            })
        else:
            invalid_indices.append(idx)

    if not valid_citations:
        return {
            "valid": False,
            "answer": decline_msg,
            "citations": [],
            "reason": f"All cited indices {invalid_indices} are out of bounds ({len(retrieved_chunks)} chunks retrieved).",
        }

    response_words = set(response_text.lower().split())
    verified_citations = []
    for citation in valid_citations:
        chunk_words = set(citation["full_content"].lower().split())
        overlap = response_words & chunk_words
        meaningful_overlap = [w for w in overlap if len(w) > 3]
        if len(meaningful_overlap) >= 3:
            verified_citations.append(citation)

    if not verified_citations:
        return {
            "valid": False,
            "answer": decline_msg,
            "citations": [],
            "reason": "Cited chunks do not support the response content.",
        }

    cleaned = [{k: v for k, v in c.items() if k != "full_content"} for c in verified_citations]
    return {
        "valid": True,
        "answer": response_text,
        "citations": cleaned,
        "reason": None,
    }
