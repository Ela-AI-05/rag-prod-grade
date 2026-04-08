from urllib.parse import urlparse

from langchain_core.messages import HumanMessage, SystemMessage

from constants import PAGE_CATEGORIES, CATEGORY_DESCRIPTIONS


def classify_page(url: str) -> str:
    """Classify a document page into a category based on its URL slug."""
    path = urlparse(url).path.rstrip("/")
    slug = path.split("/")[-1] if path else ""

    if "/reference/" in path:
        return "reference"
    if path in ("/changelog", "/changelog/"):
        return "changelog"
    if path in ("/recipes", "/recipes/"):
        return "general"

    for category, slugs in PAGE_CATEGORIES.items():
        if slug in slugs:
            return category

    return "general"


def _build_classification_prompt(question: str) -> list:
    """Build the messages for LLM-based query classification."""
    categories_block = "\n".join(
        f"- {name}: {desc}" for name, desc in CATEGORY_DESCRIPTIONS.items()
    )
    prompt = (
        "You are a query classifier for an OTT streaming documentation system.\n"
        "Classify the user's question into one or two of the categories below.\n"
        "Return ONLY the category name(s), comma-separated. No explanation.\n\n"
        f"Categories:\n{categories_block}\n\n"
        f"Question: {question}\n"
        "Categories:"
    )
    return [
        SystemMessage(content="You are a classifier. Output only category names."),
        HumanMessage(content=prompt),
    ]


def classify_query(question: str, llm_generate_fn) -> list[str]:
    """
    Classify a user query into one or more page categories using an LLM.

    Args:
        question: The user's question.
        llm_generate_fn: A callable(messages) -> str that invokes the LLM.

    Returns:
        List of 1-2 category names (e.g. ["acquire", "manage"]).
    """
    messages = _build_classification_prompt(question)
    raw = llm_generate_fn(messages)
    parsed = [c.strip().lower() for c in raw.split(",") if c.strip()]

    valid_categories = set(CATEGORY_DESCRIPTIONS.keys())
    result = [c for c in parsed if c in valid_categories]

    if not result:
        return ["general"]
    return result[:2]
