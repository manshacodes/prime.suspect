"""The alarm must stop ringing once a new test call has been saved."""

import asyncio
import time

from detective.probe import Probe, Sent


def test_alarm_stops_when_recovery_is_confirmed():
    probe = Probe(http=None, db=None)
    probe.broken_since = time.monotonic() - 30
    assert probe.alarm

    async def fix_lands():
        waiting = asyncio.create_task(probe.confirm_recovery(timeout=3))
        await asyncio.sleep(0.1)
        probe.sent.append(Sent(time.monotonic(), 202, "new", saved=True))
        return await waiting

    assert asyncio.run(fix_lands())
    assert not probe.alarm  # otherwise a second case opens for an outage that is over


def test_alarm_keeps_ringing_when_nothing_is_saved():
    probe = Probe(http=None, db=None)
    probe.broken_since = time.monotonic() - 30
    assert not asyncio.run(probe.confirm_recovery(timeout=0.5))
    assert probe.alarm
