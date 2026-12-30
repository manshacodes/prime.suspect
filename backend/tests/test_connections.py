"""Checks the requests we send to Nebius and Tavily, against a local stand-in server."""

import asyncio
import json

import httpx
import pytest

from detective import ai, search


def reply(content, status=200):
    seen = []

    def handler(request):
        seen.append(request)
        if request.url.path.endswith("/models"):
            return httpx.Response(200, json={"data": [{"id": "openai/gpt-oss-120b"}]})
        return httpx.Response(status, json={
            "model": "openai/gpt-oss-120b", "usage": {"total_tokens": 9},
            "choices": [{"message": {"content": content}}],
        })
    return seen, httpx.MockTransport(handler)


def ask(monkeypatch, content, status=200):
    monkeypatch.setenv("NEBIUS_API_KEY", "test-key")
    seen, transport = reply(content, status)

    async def go():
        brain = ai.Nebius()
        brain.http = httpx.AsyncClient(base_url=ai.BASE, transport=transport)
        return await brain.ask("sceptic", {"alert": "test"})
    return seen, go


GOOD = {"holds": True, "strongest_objection": "", "other_explanation": "", "check_to_settle_it": "none"}


def test_nebius_request_and_receipt(monkeypatch):
    seen, go = ask(monkeypatch, json.dumps(GOOD))
    answer, receipt = asyncio.run(go())
    assert answer == GOOD and receipt["model"] == "openai/gpt-oss-120b" and receipt["tokens"] == 9
    assert str(seen[-1].url) == "https://api.tokenfactory.nebius.com/v1/chat/completions"
    assert seen[-1].headers["authorization"] == "Bearer test-key"
    assert json.loads(seen[-1].content)["response_format"]["type"] == "json_schema"


@pytest.mark.parametrize("content,status", [("not json", 200), ("{}", 200), ("", 429)])
def test_bad_nebius_answers_become_a_clear_problem(monkeypatch, content, status):
    _, go = ask(monkeypatch, content, status)
    with pytest.raises(ai.AIUnavailable):
        asyncio.run(go())


def test_tavily_puts_good_official_pages_first(monkeypatch):
    monkeypatch.setenv("TAVILY_API_KEY", "test-key")
    seen = []

    def page(title, url, score=0.9):
        return {"title": title, "url": url, "score": score, "content": "x" * 900}

    def handler(request):
        seen.append(request)
        if "include_domains" in json.loads(request.content):
            return httpx.Response(200, json={"results": [
                page("Docs", "https://redis.io/docs/oom"),
                page("Same page", "https://redis.io/docs/oom#fix"),
                page("Raw file", "https://redis.io/docs/oom.json"),
                page("Off topic", "https://redis.io/docs/other", score=0.4),
            ]})
        return httpx.Response(200, json={"results": [
            page("Blog", "https://blog.example/oom"), page("Odd", "javascript:alert(1)"),
        ]})

    real = httpx.AsyncClient
    monkeypatch.setattr(search.httpx, "AsyncClient", lambda **k: real(transport=httpx.MockTransport(handler)))
    found = asyncio.run(search.search("Redis OOM"))
    assert len(seen) == 2 and {str(r.url) for r in seen} == {"https://api.tavily.com/search"}
    assert all(r.headers["authorization"] == "Bearer test-key" for r in seen)
    assert [(r["title"], r["official"]) for r in found["results"]] == [("Docs", True), ("Blog", False)]
    assert len(found["results"][0]["content"]) == 700


def test_every_public_error_has_official_docs():
    assert all(q.split()[0] in search.OFFICIAL_DOCS for q in search.PUBLIC_ERRORS.values())
