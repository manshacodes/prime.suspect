"""Watch my website: when is a site called down, and does a real broken server get caught?"""

import asyncio
import json
import time

import pytest

from inspector import app as service, watch
from inspector.guard import read_address
from inspector.practice import PracticeSite
from inspector.watch import UP, Desk, Full, Site
from inspector.world import World

T0 = 1_800_000_000.0


def verdict(state="healthy", headline="Fine", guilty=(), warnings=()):
    suspects = [{"id": g, "status": "guilty", "proof": "Proof."} for g in guilty]
    return {"state": state, "headline": headline, "meaning": "Meaning.", "suspects": suspects, "warnings": list(warnings)}


GOOD, BAD, OTHER = verdict(), verdict("problem", "It crashed", ["site"]), verdict("problem", "It is stuck", ["site"])
SLOW, ODD = verdict("problem", "It is up, but slow", ["speed"]), verdict("not_sure")


def feed(*verdicts, site=None):
    """Gives a site these checks, half a minute apart. Returns the site and which checks opened a case."""
    site = site or Site(read_address("shop.example"))
    opened = []
    for n, v in enumerate(verdicts):
        was_down = site.down
        if site.take(v, {}, T0 + n * 30):
            opened.append(n)
            site.attach({"id": f"case{n}", "closed_at": None}, was_down)
    return site, opened


def kinds(site):
    return [e["kind"] for e in site.kept["events"]]


def test_one_bad_check_is_not_an_alarm():
    site, opened = feed(GOOD, BAD, GOOD)
    assert not opened and not site.down and kinds(site) == ["up", "hunch", "blip"]


def test_the_same_trouble_twice_opens_one_case():
    site, opened = feed(GOOD, BAD, BAD, BAD, BAD)
    assert opened == [2] and site.down and site.show()["down_since"] == watch.iso(T0 + 30)


def test_two_different_failures_in_a_row_also_count():
    assert feed(GOOD, BAD, OTHER)[1] == [2]


def test_a_site_that_is_already_down_when_added():
    assert feed(BAD, BAD)[1] == [1]


def test_slow_is_noted_but_never_an_alarm():
    site, opened = feed(GOOD, SLOW, SLOW, SLOW)
    assert not opened and site.show()["state"] == "up" and site.show()["slow"] and kinds(site).count("slow") == 1


def test_a_check_that_settles_nothing_changes_nothing():
    site, opened = feed(GOOD, BAD, ODD, BAD, ODD, ODD)
    assert not opened and site.show()["state"] == "unsure" and kinds(site).count("unsure") == 2
    down, _ = feed(GOOD, BAD, BAD, ODD)
    assert down.show()["state"] == "down"


def test_recovery_needs_two_good_checks_and_real_times():
    site, _ = feed(GOOD, BAD, BAD, GOOD)
    assert site.down and site.show()["hunch"] == UP
    site, opened = feed(GOOD, BAD, BAD, GOOD, GOOD)
    assert not site.down and opened == [2]
    assert site.kept["events"][-1]["text"] == "Back up. It was down for about 1 min 0 s."
    assert site.kept["cases"][-1]["watched"]["recovered_at"] == watch.iso(T0 + 90)


def test_when_the_trouble_changes_a_new_case_opens():
    site, opened = feed(GOOD, BAD, BAD, OTHER, OTHER)
    assert opened == [2, 4] and "changed" in site.kept["events"][-1]["text"]


def test_early_warnings_are_said_once():
    def soon(days):
        return verdict("warning", warnings=[f"The certificate runs out in {days} days."])

    site, opened = feed(soon(6), soon(5), GOOD)
    assert not opened and kinds(site).count("warning") == 1 and site.kept["warnings"] == []


def test_says_when_it_was_switched_off():
    site, _ = feed(GOOD)
    site.take(GOOD, {}, T0 + 7200)
    assert kinds(site)[-1] == "gap" and "2 h 0 min" in site.kept["events"][-1]["text"]


def test_list_is_capped_and_survives_a_restart(tmp_path):
    file = str(tmp_path / "watched.json")
    desk = Desk(None, file=file)
    for n in range(watch.LIMIT):
        desk.add(read_address(f"shop{n}.example"))
    assert desk.add(read_address("shop0.example")) is desk.sites[0]  # the same site is not added twice
    with pytest.raises(Full):
        desk.add(read_address("one-too-many.example"))
    feed(GOOD, BAD, BAD, site=desk.sites[0])
    desk.remove(desk.sites[1].kept["id"])
    again = Desk(None, file=file)
    assert [s.target.host for s in again.sites] == [s.target.host for s in desk.sites]
    assert again.sites[0].down and again.case("case2")["state"] == "failed"  # it was cut off in the middle


def test_a_damaged_list_starts_empty(tmp_path):
    (tmp_path / "watched.json").write_text("{oops")
    assert Desk(None, file=str(tmp_path / "watched.json")).sites == []


# The practice site: a real server, broken for real ---------------------------------------------------


def play(monkeypatch, *faults):
    monkeypatch.setattr(watch, "PRACTICE_EVERY", 0.05)
    monkeypatch.setattr(watch, "PRACTICE_AGAIN", 0.02)

    async def run():
        practice, shown = PracticeSite(), []
        await practice.become(None)
        inspect = lambda s, light: service.Investigation(s.target, practice.world, light, True)
        desk = Desk(inspect, Site(practice.target, practice=True))
        clock = asyncio.create_task(desk.run())
        try:
            for fault, ready in faults:
                await practice.become(fault)
                until = time.monotonic() + 8
                while not ready(desk.practice.show()):
                    assert time.monotonic() < until, (fault, desk.practice.show()["events"])
                    await asyncio.sleep(0.02)
                shown.append(json.loads(json.dumps(desk.practice.show())))
        finally:
            clock.cancel()
            practice.stop()
        return shown

    return asyncio.run(run())


def closed(headline):
    return lambda s: s["state"] == "down" and s["trouble"] == headline and s["case"]["closed_at"] and s["case"]["verdict"]["headline"] == headline


@pytest.mark.parametrize("fault, headline, guilty", [
    ("program", "The website's own program is failing", "site"),
    ("certificate", "The security certificate has expired", "certificate"),
    ("server", "The server is not answering", "server"),
])
def test_practice_site_is_caught_and_recovers(monkeypatch, fault, headline, guilty):
    def up(s):
        return s["state"] == "up" and not s["hunch"]

    monkeypatch.delenv("TAVILY_API_KEY", raising=False)
    _, down, after = play(monkeypatch, (None, up), (fault, closed(headline)), (None, up))
    assert [s["id"] for s in down["case"]["verdict"]["suspects"] if s["status"] == "guilty"] == [guilty]
    assert after["case"]["watched"]["recovered_at"] and "Back up" in after["events"][-1]["text"]


def test_practice_site_gives_an_early_warning(monkeypatch):
    (shown,) = play(monkeypatch, ("soon", lambda s: bool(s["warnings"])))
    assert shown["state"] == "up" and "3 days" in shown["warnings"][0] and shown["case"] is None


def test_routine_checks_never_use_tavily(monkeypatch):
    asked = []

    async def ask(path, **body):
        asked.append(body.get("query"))
        return {"results": []}

    monkeypatch.setenv("TAVILY_API_KEY", "test")
    monkeypatch.setattr(service.web_search, "ask", ask)
    monkeypatch.setattr(service.web_search, "guides", {})
    play(monkeypatch, (None, lambda s: s["total"] > 5))
    assert asked == []
    play(monkeypatch, ("program", closed("The website's own program is failing")))
    assert len(asked) == 1 and "practice.example" not in asked[0]


def test_only_the_practice_world_can_reach_the_practice_site():
    assert not World().allowed("127.0.0.1")
    with pytest.raises(service.HTTPException):
        service.allow("https://127.0.0.1/")
