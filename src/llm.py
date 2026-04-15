import os

from langchain_core.messages import BaseMessage
from langchain_huggingface import HuggingFaceEndpoint, ChatHuggingFace
from langchain_openai import ChatOpenAI

from config import (
    GENERATOR_MODEL_ID,
    LLM_PROVIDER,
    OPENROUTER_MODEL_ID,
    OPENROUTER_BASE_URL,
    OPENAI_MODEL_ID,
    langfuse_handler,
)


def _build_huggingface_model(
    model_id: str = GENERATOR_MODEL_ID,
    max_new_tokens: int = 1024,
    top_k: int = 5,
    top_p: float = 0.2,
    temperature: float = 0.01,
    repetition_penalty: float = 1.1,
) -> ChatHuggingFace:
    """Build a ChatHuggingFace instance for the given model."""
    llm = HuggingFaceEndpoint(
        repo_id=model_id,
        huggingfacehub_api_token=os.getenv("HUGGINGFACEHUB_API_TOKEN"),
        max_new_tokens=max_new_tokens,
        top_k=top_k,
        top_p=top_p,
        temperature=temperature,
        repetition_penalty=repetition_penalty,
    )
    return ChatHuggingFace(llm=llm)


def _build_openrouter_model(
    model_id: str = OPENROUTER_MODEL_ID,
    max_new_tokens: int = 1024,
    temperature: float = 0.01,
) -> ChatOpenAI:
    """Build a ChatOpenAI instance pointed at OpenRouter."""
    return ChatOpenAI(
        model=model_id,
        openai_api_key=os.getenv("OPENROUTER_API_KEY"),
        openai_api_base=OPENROUTER_BASE_URL,
        max_tokens=max_new_tokens,
        temperature=temperature,
    )


def _build_openai_model(
    model_id: str = OPENAI_MODEL_ID,
    max_new_tokens: int = 1024,
    temperature: float = 0.01,
) -> ChatOpenAI:
    """Build a ChatOpenAI instance pointed at the OpenAI API."""
    return ChatOpenAI(
        model=model_id,
        openai_api_key=os.getenv("OPENAI_API_KEY"),
        max_tokens=max_new_tokens,
        temperature=temperature,
    )


def generate(
    messages: list[BaseMessage],
    model_id: str | None = None,
    max_new_tokens: int = 1024,
    use_langfuse: bool = True,
) -> str:
    """Invoke the LLM and return the response content as a string."""
    if LLM_PROVIDER == "openrouter":
        chat = _build_openrouter_model(
            model_id=model_id or OPENROUTER_MODEL_ID,
            max_new_tokens=max_new_tokens,
        )
    elif LLM_PROVIDER == "openai":
        chat = _build_openai_model(
            model_id=model_id or OPENAI_MODEL_ID,
            max_new_tokens=max_new_tokens,
        )
    else:
        chat = _build_huggingface_model(
            model_id=model_id or GENERATOR_MODEL_ID,
            max_new_tokens=max_new_tokens,
        )

    config = {}
    if use_langfuse:
        config["callbacks"] = [langfuse_handler]
    response = chat.invoke(messages, config=config)
    return response.content
