from types import SimpleNamespace

import pytest

import buddy_models
from buddy_models import (
    create_chat_model,
    discover_groq_models,
)


def test_groq_key_requires_process_environment_key(monkeypatch):
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    with pytest.raises(OSError):
        create_chat_model("groq", "any-model-name")


def test_groq_model_is_constructed_with_api_key(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "test-only-placeholder")
    model = create_chat_model(
        "groq",
        "llama-3.3-70b-versatile",
    )
    assert model.__class__.__name__ == "ChatGroq"


def test_groq_model_discovery(monkeypatch):
    class FakeGroqModel:
        def __init__(self, model_id):
            self.id = model_id

    class FakeModelsList:
        def __init__(self, models):
            self.data = models

    class FakeModelsResource:
        def __init__(self, models):
            self._models = models
        def list(self):
            return FakeModelsList(self._models)

    class FakeGroqClient:
        def __init__(self):
            self.models = FakeModelsResource([
                FakeGroqModel("llama-3.3-70b-versatile"),
                FakeGroqModel("llama-3.1-8b-instant"),
                FakeGroqModel("llama-guard-3-8b"),
            ])

    monkeypatch.setattr("buddy_models.Groq", lambda api_key: FakeGroqClient())

    models = discover_groq_models(api_key="test-key")
    assert "llama-3.3-70b-versatile" in models
    assert "llama-3.1-8b-instant" in models
    assert len(models) == 3