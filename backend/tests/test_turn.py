import asyncio

from turn.app import BREAKS_A_DAY, FREE_AFTER, TIDY_AFTER, Turns

BREAK, FIX = "/api/judge/break", "/api/detective/cases/1/approve"


def table():
    clock, cleaned = [1000.0], []

    async def clean():
        cleaned.append(clock[0])

    return Turns(clean, lambda: clock[0]), clock, cleaned


def test_a_second_visitor_waits_and_then_gets_a_clean_start():
    async def story():
        turns, clock, cleaned = table()
        assert await turns.ask("a", BREAK) and len(cleaned) == 1
        clock[0] += 60
        assert not await turns.ask("b", BREAK)
        assert "2 minutes" in turns.reason()
        assert await turns.ask("a", FIX) and len(cleaned) == 1  # their own case is not touched
        clock[0] += FREE_AFTER - 1
        assert not await turns.ask("b", BREAK)
        clock[0] += 1
        assert await turns.ask("b", BREAK) and len(cleaned) == 2
        assert not await turns.ask("a", FIX)
    asyncio.run(story())


def test_a_visitor_who_only_paused_keeps_their_case():
    async def story():
        turns, clock, cleaned = table()
        await turns.ask("a", BREAK)
        clock[0] += FREE_AFTER + 60
        assert await turns.ask("a", FIX) and len(cleaned) == 1
    asyncio.run(story())


def test_an_abandoned_show_is_repaired_once():
    async def story():
        turns, clock, cleaned = table()
        await turns.ask("a", BREAK)
        await turns.tidy()
        assert len(cleaned) == 1
        clock[0] += TIDY_AFTER + 1
        await turns.tidy()
        await turns.tidy()
        assert len(cleaned) == 2 and turns.holder is None
    asyncio.run(story())


def test_breaks_have_a_daily_limit():
    async def story():
        turns, clock, _ = table()
        for _ in range(BREAKS_A_DAY):
            assert await turns.ask("a", BREAK)
        assert not await turns.ask("a", BREAK)
        assert "tomorrow" in turns.reason()
        assert await turns.ask("a", FIX)
        clock[0] += 86400
        assert await turns.ask("a", BREAK)
    asyncio.run(story())
