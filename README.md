# Prime Suspect

An outage detective that solves a fault once with AI, then never pays AI for it again.

Built solo by Mansha Goel for Hack The New Year 2027, Challenge 1: Midnight Deploy.
All code was written during the event, with Claude Code as the coding assistant.

## The problem

It is 11:50 PM on New Year's Eve. An engineer is on call, tired and alone, and something
just shipped. A confident wrong answer makes the outage longer, and asking an AI to
start from nothing every time is slow and costs money.

## What it does

1. A New Year site connects demo calls between cities at midnight. No phone really rings: a call
   is connected once it has gone through the queue and the worker into the database. A judge
   secretly breaks it, for real.
2. Test calls stop connecting, so a case opens by itself.
3. Saved checks are tried first. If one fits on every fact, its fix is offered with **0 AI calls**.
4. If the symptom is the same but the facts differ, it is a **copycat**. The old fix is
   refused and the AI is called, for at most 5 calls.
5. If the proof is too thin, it says **"not sure yet"** and names what is missing.
6. A judge can also plant a **fake log line** to frame an innocent part. A log alone cannot convict:
   every claim is compared with a real check, and a false one is stamped "Doesn't match the facts".
7. Nothing changes until a person approves. The case is solved only when a new test call
   really reaches the database.

### Any website

The connected website above is one door. The other is **Any website**: paste a public address, and
Prime Suspect checks it from outside. It looks at the domain record, DNS, the server, the certificate,
the page and the speed, one at a time on screen, then says who is guilty, who can fix it and what to do. It says "proved",
"likely" or "not sure yet". Fixed rules decide this, not AI. Tavily adds pages about a known outage
and the official way to fix the fault, and takes a second look when we cannot connect.

Every finished case, from either door, becomes a one-page report to copy or print.

People type these addresses, so the `inspector` service refuses private ones, also after a redirect,
and shares no network with the show's data. It cannot see inside a website or fix it.

## Run it

**In the browser, with nothing to install.** On GitHub choose Code, Codespaces, and create one on `main`.
It starts by itself. Add `NEBIUS_API_KEY` and `TAVILY_API_KEY` as Codespaces secrets first. When the
terminal says READY, open the Ports tab and click the globe next to port 8080.

**On a computer with Docker.**

```
cp .env.example .env      # then paste your keys into .env
./start.sh
```

Open http://localhost:8080 and press "Start the story". It guides you through one whole case.
To skip it, open `/judge` to break the site and `/case` for the case file.
Before a demo, run `./start.sh fresh`. It resets the show, forgets every saved check, and says READY
only when a test call has really reached the database.

**On a public link.** The `Dockerfile` in the main folder packs every part into one container, for a host
that runs a single one, such as Railway. It listens on `PORT`, or 8080. Add `TAVILY_API_KEY` (and `NEBIUS_API_KEY`) as
variables on the host. Because anybody can open the link, `backend/turn` lets one visitor press buttons
at a time, gives each new one a clean start, and repairs the site if somebody leaves it broken. Tavily searches
from Any website stop at 60 a day. Everything is kept in memory or on the container's own disk, so a new deploy
starts from nothing. In this one container the parts are separate users, not separate networks.

**No Nebius key yet?** The app then uses mock answers. They are written by hand, are not AI,
and are labelled "mock" on screen. A real key switches them off. Set `NEBIUS_MOCK=off` to
hand the case to a person instead.

## How Nebius is used

`backend/detective/ai.py` calls Nebius Token Factory in two roles.

- **Detective:** reads logs, releases and check results, names up to four suspects, and picks the
  next checks. It answers in a fixed JSON shape.
- **Sceptic:** a second call, with a different model when one is available, tries to break the
  detective's theory. If it succeeds, the verdict is held back.

The AI only suggests. Plain code in `investigator.py` holds back any verdict that has no proof,
uses a fact nobody checked, or is missing a clue the AI asked for.

## How Tavily is used

`backend/detective/search.py` searches for the public error behind an outage, such as Redis
running out of memory. It searches the official
Redis or PostgreSQL docs and the open web at the same time, and lists good official matches first.
The results go to the detective as evidence and appear in the case with links.

A log line is never sent. It can only select one of a few fixed searches, so private text
cannot leak. The wrong-queue and stuck-call faults have no public error, so no search runs there.

## How it is built

```
browser -> web (nginx) -> show -> Redis queue -> worker -> Postgres
                       -> detective   looks with a read-only login, fixes with another
                       -> judge       breaks things, on its own network
```

| Folder | What is in it |
|---|---|
| `backend/show` | the web server and the worker |
| `backend/judge` | the four real faults and the sealed envelope |
| `web/src/story` | the guided story, the first thing people see |
| `backend/inspector` | checks any public website from outside: `guard.py` says where it may go, `verdict.py` holds the rules |
| `backend/turn`, `hosting` | the public link: whose turn it is, and one container for everything |
| `backend/detective` | alarm, checks, AI, search, saved checks, fixes |
| `web/src` | the three screens, in React and TypeScript. Colours are at the top of `style.css`, headlines and pictures in `looks.ts` |

**The four faults** look the same to callers: nothing connects.

| Fault | What really happens | The fix, after a person approves |
|---|---|---|
| Redis is full | firework frames with no expiry fill its memory, so it refuses new calls | clear the frames and undo the setting |
| Wrong queue | a release points the worker at a queue nobody writes to | point it back |
| No database connections | a release opens a connection for 60 big screens and hits the limit of 20 | undo the number of screens |
| Stuck call | one call in an old format sits at the front, and the worker retries it forever | move it to a separate list, deleting nothing |

The worker removes a call from the queue only after saving it, so an outage does not lose waiting calls.

**The sealed envelope** shows a SHA-256 code of the judge's choice before the investigation
starts, so anyone can check afterwards that the answer was not changed.

## Tests

```
cd backend && pip install -r requirements-dev.txt && python -m pytest
```

These test our own rules with a scripted stand-in for the AI. Two scripts use the running app:

- `NEBIUS_MOCK=off docker compose up -d`, then `python scripts/rehearse.py`, breaks and fixes the show
  for real, with no AI and no keys. With the mock on, `rehearse.py frame` tests planted log lines
  and `rehearse.py every` solves and repeats all four faults.
- `python scripts/trials.py --runs 9` scores the real AI on hidden faults. **It has not been run yet**,
  because Nebius access is still pending. There is no accuracy score to report until then.

## Known limits

- One solved case is little evidence for a permanent check. We reduce the risk by saving only facts
  that changed after the fix, and by retiring a check if its fix ever fails.
- There are four faults and ten checks. It would need checks written for any other system.
- **Any website** was tested against small practice servers with real faults, in
  `tests/test_website.py`. It looks from one place, so a site that blocks our location can look down.
- There is only one New Year site to break, so the public link takes one visitor at a time.
- The passwords in the config files are for this demo only.

## Earlier work

Datadog, Grafana and others sell AI incident helpers. Solving once and then running without AI was
explored by [Microsoft's Azure Networking team](https://arxiv.org/abs/2607.07052). That planted
logs can fool AI tools is also [known research](https://arxiv.org/abs/2508.06394). Our own additions
are the live judge challenge and showing exactly which fact exposes a copycat or a fake clue.

## Credits

Typewriter font: [Gabriele Black Ribbon FG](http://fontgrube.de) by Andreas Höfeld and Dave Rakowski, Fontgrube
(licence in `web/src/fonts/gabriele-licence.txt`). The other fonts come from Fontsource. Pictures are our own; to swap one
for a photo, see the top of `scripts/art.py`.

The globe is drawn from [GeoNames](https://www.geonames.org) city data (CC BY 4.0) and
[Natural Earth](https://www.naturalearthdata.com) coastlines (public domain); see `scripts/night.py`.
