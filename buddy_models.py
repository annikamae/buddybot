"""Model discovery and provider construction for Buddy."""

import os

import httpx
import streamlit as st
from langchain_core.language_models.chat_models import BaseChatModel
FREELLM_URL = "http://localhost:31415/v1"


def discover_freellm_models(
    base_url: str | None = None,
    api_key: str | None = None,
    timeout: float = 5,
) -> list[str]:
    """Return available models from the FreeLLMAPI endpoint."""
    base_url = base_url or os.environ.get("FREELLM_URL", FREELLM_URL)
    headers = {}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    response = httpx.get(f"{base_url}/models", headers=headers, timeout=timeout)
    response.raise_for_status()
    data = response.json()
    names = [
        model["id"]
        for model in data.get("data", [])
        if isinstance(model.get("id"), str) and model["id"]
    ]
    return sorted(names, key=str.casefold)


def create_chat_model(provider: str, model_name: str) -> BaseChatModel:
    if provider == "freellmapi":
        api_key = os.environ.get("FREELLM_API_KEY")
        if not api_key:
            raise OSError(
                "FreeLLMAPI use requires FREELLM_API_KEY in the process environment."
            )
        base_url = os.environ.get("FREELLM_URL", FREELLM_URL)
        from langchain_openai import ChatOpenAI

        return ChatOpenAI(
            model=model_name,
            api_key=api_key,
            base_url=base_url,
            temperature=0.2,
        )

    raise ValueError("Unsupported model provider.")
