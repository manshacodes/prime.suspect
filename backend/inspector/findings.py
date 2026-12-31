"""Says what each check saw, in short lines, while the case is still open.

Only readings, no conclusions: the verdict comes later, from verdict.py. The mark is a first
impression of one check: "clear", "bad", or None when it does not settle anything.
"""

from inspector.checks import NO_SUCH_NAME, SERVER_FAILED
from inspector.verdict import SLOW_SECONDS, count, day


def names(r: dict):
    said = {None: "no reply", 0: "knows the name", SERVER_FAILED: "got no valid answer", NO_SUCH_NAME: "says there is no such name"}
    lines = [f"{who} {said.get(code, f'answers with code {code}')}" for who, code in r["answers"].items()]
    if r["private"]:
        return lines + ["It leads to a private address. We stop here."], "bad"
    lines += [f"It leads to {ip}" for ip in r["ips"][:2]]
    if r["addresses"] > 2:
        lines.append(f"and {r['addresses'] - 2} more")
    if not r["codes"]:
        return lines, None
    return (lines, "clear") if r["ips"] else ([*lines, "No server address"], "bad")


def registration(r: dict):
    if not r["known"]:
        return (["The registry has no record of it"], "bad") if r["not_registered"] else (["The public record could not be read"], None)
    lines = [f"{r['domain']} is registered"] + ([f"Until {day(r['until'])}"] if r["until"] else [])
    if r["held"]:
        return [*lines, f"Marked \"{r['held'][0]}\" by the registry"], "bad"
    return lines, "bad" if r["days_left"] is not None and r["days_left"] < 0 else "clear"


def servers(r: dict):
    def door(d: dict) -> str:
        return f"opened in {d['ms']} ms" if d["open"] else d["why"]

    lines = []
    for one in r["each"][:2]:
        lines += [one["ip"], f"Port 443, secure: {door(one['secure'])}", f"Port 80, plain: {door(one['plain'])}"]
    if r["tried"] > 2:
        lines.append(f"{count(r['tried'], 'server')} tried")
    if not r["tried"]:
        return ["It only has IPv6 addresses, which we cannot reach"], None
    return lines, "clear" if r["secure_open"] else "bad"


def certificate(r: dict):
    if not r["handshake"]:
        return [f"The secure connection failed: {r['reason']}"], "bad"
    lines = [f"Made for {', '.join(r['names'][:2]) or 'no name'}", f"Signed by {r['issuer']}", f"Valid until {day(r['until'])}"]
    return (lines, "clear") if r["trusted"] else ([*lines, f"A browser would say: {r['reason']}"], "bad")


def one_visit(number: int, visit) -> str:
    went = {"loop": "sent in a circle", "timeout": "no answer", "refused": "sent to a private place", "no_name": "sent to a name that does not exist"}
    result = went.get(visit.problem, "the connection failed") if visit.problem else f"code {visit.status}, {visit.seconds} s"
    return f"Visit {number}: {result}"


def page(r: dict):
    lines = [f"Its title: {r['title'][:60]}"] if r["title"] else []
    if r["certificate_ignored"]:
        lines.append("Opened anyway, in spite of the certificate")
    if r["site_says"]:
        lines.append(f"The page shows that {r['site_says']}")
    if r["robot_wall"] or r["status"] in (401, 403, 406, 429):
        return lines, None
    bad = r["site_says"] or any(o["problem"] or (o["status"] or 0) >= 400 for o in r["opens"])
    return lines, "bad" if bad else "clear"


def plain_door(r: dict):
    if not r["works"]:
        return ["Without https: no page"], None
    return (["Without https: moved to the secure page"], "clear") if r["ends_secure"] else (["Without https: stays on an insecure page"], None)


def twin(r: dict):
    return [f"{r['host']} {'works' if r['works'] else 'does not work either'}"], None


def second_look(r: dict):
    return ["Tavily can read the page, or has a saved copy" if r["readable"] else "Tavily cannot read it either"], None


def known_trouble(r: dict):
    n = len(r["results"])
    return [f"{count(n, 'live report page')} found" if n else "No page about an outage this week"], None


def docs(r: dict):
    return [f"{count(len(r['results']), 'guide')} on how to fix it"], None


def speed(seconds: float | None):
    return "clear" if seconds is not None and seconds <= SLOW_SECONDS else None if seconds is None else "bad"


SAY = {f.__name__: f for f in (names, registration, servers, certificate, page, plain_door, twin, second_look, known_trouble, docs)}
