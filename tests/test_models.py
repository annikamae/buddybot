from types import SimpleNamespace

import pytest

import buddy_models
from buddy_models import (
    create_chat_model,
    discover_freellm_models,
)


def test_freellm_key_requires_process_environment_key(monkeypatch):
    monkeypatch.delenv("FREELLM_API_KEY", raising=False)
    with pytest.raises(EnvironmentError):
        create_chat_model("freellmapi", "any-model-name")


def test_freellm_model_is_constructed_with_api_key(monkeypatch):
    monkeypatch.setenv("FREELLM_API_KEY", "test-only-placeholder")
    model = create_chat_model(
        "freellmapi",
        "auto",
    )
    assert model.__class__.__name__ == "ChatOpenAI"


def test_freellm_api_url_is_used(monkeypatch):
    monkeypatch.setenv("FREELLM_API_KEY", "test-only-placeholder")
    model = create_chat_model(
        "freellmapi",
        "auto",
    )
    # Check that openai_api_base is set to the FreeLLMAPI endpoint
    assert model.openai_api_base == "http://localhost:31415/v1"


def test_freellm_url_env_override_is_used(monkeypatch):
    monkeypatch.setenv("FREELLM_API_KEY", "test-only-placeholder")
    monkeypatch.setenv("FREELLM_URL", "http://host.docker.internal:31415/v1")
    model = create_chat_model(
        "freellmapi",
        "auto",
    )
    assert model.openai_api_base == "http://host.docker.internal:31415/v1"


def test_freellm_model_discovery(monkeypatch):
    class FakeHttpxResponse:
        def __init__(self, models_data, status_code=200):
            self.data = models_data
            self.status_code = status_code

        def raise_for_status(self):
            pass

        def json(self):
            return {"data": self.data}

    monkeypatch.setattr("buddy_models.httpx.get", lambda *a, **k: FakeHttpxResponse(
        [{"id": "auto"}, {"id": "claude-sonnet-4-5"}, {"id": "gpt-oss-120b"}]
    ))

    models = discover_freellm_models()
    assert "auto" in models
    assert "claude-sonnet-4-5" in models
    assert len(models) == 3
