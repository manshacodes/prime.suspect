"""The worker must never lose a wish, whatever goes wrong while saving it."""

import asyncio
import json

import psycopg
import pytest

from detective.fixes import Operator
from show import worker
from show.common import PUBLISH_QUEUE, SET_ASIDE, read_wish

GOOD = json.dumps({"id": "1", "kind": "guest", "name": "A", "message": "Hi", "sent_at": "2026-12-31"})
BROKEN = json.dumps({"id": "0", "kind": "guest", "name": "B", "text": "old page"})


class FakeQueue:
    """Just enough Redis lists. The oldest item is last, as in the real queue."""

    def __init__(self, *items):
        self.lists = {PUBLISH_QUEUE: list(items), SET_ASIDE: []}

    async def lindex(self, name, at):
        return self.lists[name][at] if self.lists[name] else None

    async def lrem(self, name, count, item):
        self.lists[name].reverse()
        self.lists[name].remove(item)
        self.lists[name].reverse()

    async def lmove(self, source, target, *_):
        self.lists[target].insert(0, self.lists[source].pop())


def save_oldest(monkeypatch, queue, error=None):
    async def save(wish):
        if error:
            raise error
    monkeypatch.setattr(worker, "save", save)
    return asyncio.run(worker.save_oldest(queue, PUBLISH_QUEUE))


def test_a_saved_wish_leaves_the_queue(monkeypatch):
    queue = FakeQueue(GOOD)
    assert save_oldest(monkeypatch, queue) == "saved" and queue.lists[PUBLISH_QUEUE] == []


def test_a_wish_stays_when_the_database_refuses(monkeypatch):
    queue = FakeQueue(GOOD)
    result = save_oldest(monkeypatch, queue, psycopg.OperationalError("FATAL: too many connections for role"))
    assert "too many connections for role" in result and queue.lists[PUBLISH_QUEUE] == [GOOD]


def test_a_broken_wish_blocks_until_it_is_set_aside(monkeypatch):
    queue = FakeQueue(GOOD, BROKEN)
    assert "missing message" in save_oldest(monkeypatch, queue)
    asyncio.run(Operator(None, queue).apply("set_broken_wish_aside"))
    assert queue.lists == {PUBLISH_QUEUE: [GOOD], SET_ASIDE: [BROKEN]}
    asyncio.run(Operator(None, queue).apply("set_broken_wish_aside"))  # does nothing to good wishes
    assert queue.lists[PUBLISH_QUEUE] == [GOOD]


@pytest.mark.parametrize("text", ["not json", "[]", "null", "{}"])
def test_unreadable_text_is_always_a_value_error(text):
    with pytest.raises(ValueError):
        read_wish(text)
