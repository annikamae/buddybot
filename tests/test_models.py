from types import SimpleNamespace

import pytest

import buddy_models
from buddy_models import (
    create_chat_model,
    discover_freellm_models,
    discover_ollama_models,
)


def test_discovery_excludes_cloud_routed_models(monkeypatch):
    class FakeClient:
        def __init__(self, **kwargs):
            del kwargs

        def list(self):
            return SimpleNamespace(
                models=[
                    SimpleNamespace(model="llama3.2:latest"),
                    SimpleNamespace(model="remote-cloud"),
                    SimpleNamespace(model="vision:cloud"),
                    SimpleNamespace(model=None),
                ]
            )

    monkeypatch.setattr(buddy_models, "Client", FakeClient)
    assert discover_ollama_models() == ["llama3.2:latest"]


def test_cloud_model_requires_explicit_consent(monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "test-only-placeholder")
    with pytest.raises(PermissionError):
        create_chat_model("openai", "gpt-4.1-mini")


def test_cloud_model_requires_process_environment_key(monkeypatch):
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    with pytest.raises(EnvironmentError):
        create_chat_model("openai", "gpt-4.1-mini", allow_cloud=True)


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


def test_cloud_model_name_is_allowlisted(monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "test-only-placeholder")
    with pytest.raises(ValueError):
        create_chat_model("openai", "unlisted-model", allow_cloud=True)


def test_cloud_model_is_constructed_after_explicit_consent(monkeypatch):
    from langchain_openai import ChatOpenAI

    monkeypatch.setenv("OPENAI_API_KEY", "test-only-placeholder")
    model = create_chat_model(
        "openai",
        "gpt-4.1-mini",
        allow_cloud=True,
    )
    assert isinstance(model, ChatOpenAI)


def test_local_model_requires_nonempty_name():
    with pytest.raises(ValueError):
        create_chat_model("ollama", "  ")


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
