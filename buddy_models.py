"""Model discovery and provider construction for Buddy."""

import os

import streamlit as st
from groq import Groq
from langchain_core.language_models.chat_models import BaseChatModel
from langchain_groq import ChatGroq


def discover_groq_models(api_key: str | None = None) -> list[str]:
    """Return available models from the Groq API."""
    key = (
        api_key
        or os.environ.get("GROQ_API_KEY")
        or (st.secrets.get("GROQ_API_KEY") if hasattr(st, "secrets") else None)
    )
    if not key:
        return []

    client = Groq(api_key=key)
    models = client.models.list()
    return sorted([m.id for m in models.data if "llama" in m.id], key=str.casefold)


def create_chat_model(provider: str, model_name: str) -> BaseChatModel:
    if provider == "groq":
        api_key = os.environ.get("GROQ_API_KEY") or (
            st.secrets.get("GROQ_API_KEY") if hasattr(st, "secrets") else None
        )
        if not api_key:
            raise OSError(
                "Groq use requires GROQ_API_KEY in process environment or st.secrets."
            )

        return ChatGroq(
            model=model_name,
            api_key=api_key,
            temperature=0.2,
        )

    raise ValueError("Unsupported model provider.")
