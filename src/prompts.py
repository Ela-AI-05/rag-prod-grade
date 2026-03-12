"""
Prompt loader — fetches prompts directly from Langfuse.

Langfuse is the single source of truth for all prompts:
- Create and edit prompts in the Langfuse UI (https://cloud.langfuse.com → Prompts)
- Version history, diffs, and rollback built-in
- A/B test via labels (production, staging, etc.)
- Prompt performance linked to traces
- Team collaboration — non-engineers can edit prompts without code deploys
- Client-side caching — no added latency after the first fetch
"""

import os
from langfuse import get_client

# ── Langfuse client (initialized once, cached) ──
_langfuse = None


def _get_langfuse():
    """Lazy-init Langfuse client."""
    global _langfuse
    if _langfuse is not None:
        return _langfuse
    _langfuse = get_client()
    return _langfuse


def _get_prompt(name: str, label: str = "production"):
    """
    Fetch a prompt from Langfuse by name and label.
    Langfuse caches prompts client-side, so this adds no latency after the first call.
    """
    client = _get_langfuse()
    return client.get_prompt(name, label=label)


def _langfuse_to_python_template(raw: str, variables: list[str]) -> str:
    """Convert Langfuse {{var}} syntax to Python {var} for .format() compatibility."""
    result = raw
    for var in variables:
        result = result.replace("{{" + var + "}}", "{" + var + "}")
    return result


# ── Public API ──

def get_system_message(version: str = "v1") -> str:
    """Get the system prompt text."""
    prompt = _get_prompt(f"system-{version}")
    return prompt.compile()


def get_decline_message(version: str = "v1") -> str:
    """Get the decline message (used when citations can't be verified)."""
    prompt = _get_prompt(f"decline-{version}")
    return prompt.compile()


def get_query_template(version: str = "v1") -> str:
    """Get the query template with {context} and {question} placeholders."""
    prompt = _get_prompt(f"query-{version}")
    return _langfuse_to_python_template(prompt.prompt, ["context", "question"])


def get_chunk_template(version: str = "v1") -> str:
    """Get the chunk template with {index}, {source}, {content} placeholders."""
    prompt = _get_prompt(f"chunk-{version}")
    return _langfuse_to_python_template(prompt.prompt, ["index", "source", "content"])


def get_judge_system_message(version: str = "v1") -> str:
    """Get the judge system prompt."""
    prompt = _get_prompt(f"judge-system-{version}")
    return prompt.compile()


def get_judge_user_template(version: str = "v1") -> str:
    """Get the judge user template with {chunks_text}, {llm_response}, {user_query} placeholders."""
    prompt = _get_prompt(f"judge-user-{version}")
    return _langfuse_to_python_template(prompt.prompt, ["chunks_text", "llm_response", "user_query"])


def format_context(chunks, version: str = "v1") -> str:
    """Format retrieved chunks into a context string using the versioned template."""
    chunk_tpl = get_chunk_template(version)
    context = ""
    for i, chunk in enumerate(chunks, 1):
        source = chunk.metadata.get("source", "unknown")
        content = chunk.page_content
        context += chunk_tpl.format(index=i, source=source, content=content)
    return context


def format_query(context: str, question: str, version: str = "v1") -> str:
    """Format the full query message using the versioned template."""
    query_tpl = get_query_template(version)
    return query_tpl.format(context=context, question=question)
