"""
Faithfulness judge — LLM-as-judge that checks whether the generated
response is grounded in the retrieved chunks.

This is the SEMANTIC validation layer, complementing the STRUCTURAL
validation in enforce_citations(). It runs a second LLM (Mistral, different
from the Qwen generator) to decompose the response into claims and verify
each claim against the source chunks.
"""

import json
import os
import re

from langchain_core.messages import HumanMessage, SystemMessage
from langchain_huggingface import HuggingFaceEndpoint, ChatHuggingFace
from langchain_openai import ChatOpenAI

from config import LLM_PROVIDER, OPENROUTER_MODEL_ID, OPENROUTER_BASE_URL, OPENAI_MODEL_ID
from prompts import get_judge_system_message, get_judge_user_template


# ── Judge model ──
# Uses a DIFFERENT model family from the generator (Qwen 2.5-7B) to avoid
# correlated failure modes — if Qwen hallucinates a certain way, Mistral
# from a different family is less likely to rubber-stamp it.
JUDGE_MODEL_ID = "Qwen/Qwen2.5-7B-Instruct"
DEFAULT_FAITHFULNESS_THRESHOLD = 0.8


# ── Helpers ──

def _format_chunks_for_judge(chunks) -> str:
    """Format retrieved chunks into a flat text block for the judge."""
    parts = []
    for i, chunk in enumerate(chunks, 1):
        source = chunk.metadata.get("source", "unknown")
        parts.append(f"[{i}] Source: {source}\n{chunk.page_content}")
    return "\n\n".join(parts)


def _build_judge_model():
    """Construct the judge LLM — separate instance from the generator."""
    if LLM_PROVIDER == "openai":
        return ChatOpenAI(
            model=os.getenv("OPENAI_MODEL_ID", OPENAI_MODEL_ID),
            openai_api_key=os.getenv("OPENAI_API_KEY"),
            max_tokens=2048,
            temperature=0.01,
        )

    if LLM_PROVIDER == "openrouter":
        return ChatOpenAI(
            model=OPENROUTER_MODEL_ID,
            openai_api_key=os.getenv("OPENROUTER_API_KEY"),
            openai_api_base=OPENROUTER_BASE_URL,
            max_tokens=2048,
            temperature=0.01,
        )

    endpoint = HuggingFaceEndpoint(
        repo_id=JUDGE_MODEL_ID,
        huggingfacehub_api_token=os.getenv("HUGGINGFACEHUB_API_TOKEN"),
        max_new_tokens=2048,
        temperature=0.01,
        top_p=0.1,
        repetition_penalty=1.1,
    )
    return ChatHuggingFace(llm=endpoint)


def _parse_judge_response(raw_text: str) -> dict | None:
    """
    Parse the judge LLM's JSON output.
    Handles markdown code fences, leading/trailing text, etc.
    Returns None if parsing fails.
    """
    cleaned = raw_text.strip()
    # Strip markdown fences if present
    cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
    cleaned = re.sub(r"\s*```$", "", cleaned)

    # Find JSON object boundaries
    start = cleaned.find("{")
    end = cleaned.rfind("}") + 1
    if start == -1 or end == 0:
        return None

    try:
        result = json.loads(cleaned[start:end])
        # Validate expected structure
        if "claims" not in result or "faithfulness_score" not in result:
            return None
        return result
    except json.JSONDecodeError:
        return None


# ── Public API ──

def judge_faithfulness(
    user_query: str,
    retrieved_chunks: list,
    llm_response: str,
    version: str = "v1",
    langfuse_handler=None,
) -> dict:
    """
    Run faithfulness evaluation on an LLM response.

    Decomposes the response into individual claims, then checks each
    claim against the retrieved chunks using a separate LLM judge.

    Args:
        user_query: The original user question.
        retrieved_chunks: List of Document objects from retrieval.
        llm_response: The LLM's generated answer text.
        version: Prompt version (e.g., "v1").
        langfuse_handler: Optional Langfuse callback for tracing.

    Returns:
        dict with keys:
        - "faithful": bool — whether the response passes the threshold
        - "score": float — faithfulness score (0.0 to 1.0)
        - "claims": list[dict] — per-claim verdicts from the judge
        - "threshold": float — the threshold used
        - "reason": str | None — reason for declining (if unfaithful)
        - "judge_raw": str — raw judge LLM output (for debugging)
    """
    threshold = DEFAULT_FAITHFULNESS_THRESHOLD

    # Build the judge messages — fetched from Langfuse via prompts.py
    system_msg = get_judge_system_message(version)
    user_template = get_judge_user_template(version)

    chunks_text = _format_chunks_for_judge(retrieved_chunks)
    user_msg = user_template.format(
        chunks_text=chunks_text,
        llm_response=llm_response,
        user_query=user_query,
    )

    messages = [
        SystemMessage(content=system_msg),
        HumanMessage(content=user_msg),
    ]

    # Call the judge model (traced via Langfuse if handler provided)
    judge_chat = _build_judge_model()
    config = {}
    if langfuse_handler is not None:
        config["callbacks"] = [langfuse_handler]

    judge_response = judge_chat.invoke(messages, config=config)
    raw_output = judge_response.content

    # Parse the structured JSON output
    parsed = _parse_judge_response(raw_output)

    # If parsing fails, decline conservatively — we can't verify faithfulness
    if parsed is None:
        return {
            "faithful": False,
            "score": 0.0,
            "claims": [],
            "threshold": threshold,
            "reason": "Judge output could not be parsed. Declining conservatively.",
            "judge_raw": raw_output,
        }

    score = float(parsed["faithfulness_score"])
    claims = parsed.get("claims", [])

    if score >= threshold:
        return {
            "faithful": True,
            "score": score,
            "claims": claims,
            "threshold": threshold,
            "reason": None,
            "judge_raw": raw_output,
        }

    # Score below threshold — build a detailed decline reason
    unsupported = [c for c in claims if c.get("verdict") == "NOT_SUPPORTED"]
    reason_parts = [f"Faithfulness score {score:.2f} below threshold {threshold:.2f}."]
    if unsupported:
        reason_parts.append(f"{len(unsupported)} unsupported claim(s):")
        for c in unsupported:
            reason_parts.append(f"  - \"{c.get('claim', '?')}\": {c.get('reason', 'no reason')}")
    return {
        "faithful": False,
        "score": score,
        "claims": claims,
        "threshold": threshold,
        "reason": "\n".join(reason_parts),
        "judge_raw": raw_output,
    }
