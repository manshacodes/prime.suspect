"""Turns readings into a verdict with fixed rules. No AI is used here.

Each suspect ends as "guilty", "cleared" or "unknown", always with the reading that settled it.
"proved" means the readings show the cause directly. "likely" means they fit, but we only saw it from one place.
"""

from datetime import datetime

from inspector.checks import NO_ERROR, NO_SUCH_NAME, SERVER_FAILED

SUSPECTS = {
    "domain": "The domain name",
    "dns": "The address book (DNS)",
    "server": "The server",
    "certificate": "The security certificate",
    "site": "The website's own program",
    "speed": "The speed",
}
LETS_ENCRYPT = ["letsencrypt.org/docs", "eff-certbot.readthedocs.io", "certbot.eff.org"]
SLOW_SECONDS = 1.8  # web.dev calls a first byte slower than this "poor"
OWNER, DNS_KEEPER, HOST = "The website's owner", "Whoever manages the domain's DNS", "The hosting company or server team"
# Cloudflare stands in front of many sites and has its own numbers for "the real server failed".
CLOUDFLARE = {
    520: "the real server behind it gave a broken answer", 521: "the real server behind it refused the connection",
    522: "the real server behind it did not reply in time", 523: "it cannot find the real server behind it",
    524: "the real server behind it took too long to finish",
    525: "it could not make a secure connection to the real server",
    526: "the real server behind it has a bad certificate", 530: "it cannot reach the real server behind it",
}


def day(iso: str) -> str:
    d = datetime.fromisoformat(iso)
    return f"{d.day} {d:%B %Y}"


def count(n: float, word: str) -> str:
    n = int(n)
    return f"{n} {word}" if n == 1 else f"{n} {word}s"


class Case:
    def __init__(self) -> None:
        self.suspects = {k: {"id": k, "name": v, "status": "unknown", "proof": "Not reached."} for k, v in SUSPECTS.items()}

    def set(self, suspect: str, status: str, proof: str) -> None:
        self.suspects[suspect].update(status=status, proof=proof)

    def end(self, state: str, headline: str, meaning: str, **more) -> dict:
        empty = {"certainty": None, "who": None, "steps": [], "docs": None, "missing": [], "warnings": []}
        return empty | {
            "state": state, "headline": headline, "meaning": meaning, "suspects": list(self.suspects.values()),
        } | more

    def guilty(self, suspect: str, proof: str, headline: str, meaning: str, **more) -> dict:
        self.set(suspect, "guilty", proof)
        return self.end("problem", headline, meaning, **({"certainty": "proved"} | more))


def judge(host: str, r: dict) -> dict:
    """r holds the readings by check name. A check that could not run is missing from it."""
    case, dns = Case(), r["names"]
    codes, asked = set(dns["codes"]), " and ".join(dns["answers"])
    twin, domain = r.get("twin") or {}, r.get("registration") or {}
    try_twin = [f"{twin['host']} works, so point {host} to the same place."] if twin.get("works") else []

    # 1. The name ---------------------------------------------------------------------------------
    if domain.get("known"):
        until = f"{domain['domain']} is registered" + (f" until {day(domain['until'])}." if domain["until"] else ".")
        case.set("domain", "cleared", until)
        expired = domain["days_left"] is not None and domain["days_left"] < 0
        if (domain["held"] or expired) and not dns["ips"]:
            why = f"The registry marks it \"{domain['held'][0]}\"." if domain["held"] else f"It ran out on {day(domain['until'])}."
            return case.guilty(
                "domain", why, "The domain name has been switched off",
                f"{domain['domain']} is registered, but the registry is not letting it work. The usual reason is a missed payment.",
                who=OWNER, steps=[f"Sign in where {domain['domain']} was bought and renew it.", "Check for unread emails from that company.", "Turn on automatic renewal."],
                docs=("domain clientHold serverHold redemption period how to restore", ["icann.org"]),
            )
    else:
        case.set("domain", "unknown", "This practice name is made up, so nobody can register it." if domain.get("made_up")
                 else "The public registration record could not be read.")

    if not codes:
        return case.end(
            "not_sure", "Not sure yet", "We could not reach the public DNS services, so the trouble may be on our side, not the website's.",
            missing=["An answer from any public DNS service"],
        )
    if len(codes) > 1:
        case.set("dns", "unknown", "The public DNS services disagree about this name.")
        if not dns["ips"]:
            return case.end(
                "not_sure", "Not sure yet", "Public DNS services give different answers. The settings may have just changed, which can take hours to spread.",
                missing=["DNS services that agree with each other"],
            )
    if codes == {NO_SUCH_NAME}:
        if domain.get("not_registered"):
            return case.guilty(
                "domain", f"The registry has no record of {domain['domain']}, and {asked} cannot find it either.",
                "Nobody has registered this name", "Check the spelling first. If it is right, the name is free or was given up.",
                who=OWNER, steps=["Check the spelling.", f"If it is right, register {domain['domain']}."],
            )
        return case.guilty(
            "dns", f"{asked} both say that {host} does not exist." if len(dns["answers"]) > 1 else f"{asked} says that {host} does not exist.",
            "The internet has no address for this name", "Browsers ask DNS where a website lives. For this name, DNS says there is no such place.",
            who=DNS_KEEPER, steps=["Check the spelling.", *try_twin, f"Otherwise, add an A or CNAME record for {host}."],
            docs=("DNS_PROBE_FINISHED_NXDOMAIN add missing A record CNAME", ["developers.cloudflare.com"]),
        )
    if codes == {SERVER_FAILED}:
        return case.guilty(
            "dns", f"{asked} could not get a valid answer from the servers in charge of {host}.",
            "The domain's DNS is broken", "The name exists, but the DNS servers responsible for it are failing or their security signatures do not match.",
            who=DNS_KEEPER, steps=["Check that the domain's name servers are online.", "If DNSSEC is on, check that its DS record matches the current key."],
            docs=("SERVFAIL DNSSEC DS record mismatch fix", ["developers.cloudflare.com"]),
        )
    if dns["private"]:
        return case.guilty(
            "dns", "DNS gives a private address for this name. We did not visit it.",
            "The name leads to a private network", "This address only works inside one network, such as an office or a campus. The public cannot reach it.",
            who=DNS_KEEPER, steps=[f"If the public should reach it, point {host} to a public address.", "If it is internal on purpose, nothing is wrong. Use that network or its VPN."],
        )
    if not dns["ips"]:
        if codes != {NO_ERROR}:
            return case.end("not_sure", "Not sure yet", "DNS gave an unusual answer that does not settle anything.", missing=["A clear DNS answer"])
        return case.guilty(
            "dns", f"{asked}: the name exists, but no server address is set for it.",
            "The name exists, but leads nowhere", "The domain is set up, but nobody has said which server holds the website.",
            who=DNS_KEEPER, steps=[*try_twin, f"Add an A or CNAME record for {host}."],
            docs=("add A record for root domain DNS", ["developers.cloudflare.com"]),
        )
    if len(codes) == 1:
        case.set("dns", "cleared", f"{asked} both give a server address." if len(dns["answers"]) > 1 else f"{asked} gives a server address.")

    # 2. The server -------------------------------------------------------------------------------
    doors, second = r.get("servers") or {"tried": 0}, r.get("second_look")
    if not doors["tried"]:
        case.set("server", "unknown", "It only has IPv6 addresses, which we cannot reach from here.")
        return case.end("not_sure", "Not sure yet", "This website only uses IPv6, and our network does not have it.", missing=["A connection over IPv6"])
    if not doors["secure_open"] and not doors["plain_open"]:
        why = doors["each"][0]["secure"]["why"]
        case.set("server", "unknown", f"{count(doors['tried'], 'server')} tried: {why}.")
        if second and second["readable"]:
            return case.end(
                "not_sure", "Not sure yet", "We cannot connect, but Tavily has a readable copy of the page. The website may be blocking visitors from our location.",
                missing=["A second live check from another country or network"],
            )
        return case.guilty(
            "server", f"{count(doors['tried'], 'server')} tried, on both website ports: {why}.",
            "The server is not answering", "The name leads to a server, but nothing there accepts a connection from us.", certainty="likely",
            who=HOST, steps=["Check that the server is switched on.", "Check that the web server program is running.", "Check that the firewall allows ports 80 and 443.", *try_twin],
            missing=["A check from another country. Some websites block foreign visitors."],
            docs=("website server connection refused timed out ports 80 443 firewall check", None),
        )
    open_now = max(doors["secure_open"], doors["plain_open"])
    case.set("server", "cleared", "It accepted our connection." if doors["tried"] == 1 else f"{open_now} of {doors['tried']} servers accepted our connection.")

    # 3. The certificate --------------------------------------------------------------------------
    cert, page = r.get("certificate"), r.get("page") or {}
    works_inside = "The website behind it still answers." if page.get("status") and page["status"] < 400 else ""
    if works_inside and cert and not cert["trusted"]:
        case.set("site", "cleared", f"Behind the bad certificate, the page still opens (code {page['status']}).")
    if not doors["secure_open"]:
        case.set("certificate", "guilty", f"Port 443 {doors['each'][0]['secure']['why']}. Port 80 is open.")
        return case.end(
            "problem", "This website has no secure connection", "It answers on plain http, but not on https. Browsers warn visitors or refuse to open it.",
            certainty="likely", who=HOST, steps=["Turn on https on the web server.", "Get a free certificate, for example from Let's Encrypt.", "Check that the firewall allows port 443."],
            docs=("getting started enable https certificate", LETS_ENCRYPT),
        )
    if cert and not cert["handshake"]:
        return case.guilty(
            "certificate", f"The secure connection failed: {cert['reason']}.", "The secure connection breaks before it starts",
            "The server is there, but it could not agree with us on how to talk securely.", who=HOST, certainty="likely",
            steps=["Check that a certificate is installed for this name.", "Check that the server supports TLS 1.2 or 1.3."],
            docs=("ERR_SSL_PROTOCOL_ERROR handshake failure TLS 1.2 server configuration", None),
        )
    if cert and not cert["trusted"]:
        code = cert["code"]
        # OpenSSL's numbers: 9 not valid yet, 10 expired, 18 and 19 self-signed, 62 wrong name.
        if code == 10:
            ago = max(1, int(-cert["days_left"]))
            return case.guilty(
                "certificate", f"It ran out on {day(cert['until'])}, {count(ago, 'day')} ago." if cert["days_left"] < 0 else "Part of its chain has run out.",
                "The security certificate has expired", f"Browsers now show a warning instead of the website. {works_inside}".strip(),
                who=OWNER, steps=["Renew the certificate.", "Restart or reload the web server, so that it uses the new one.", "Find out why automatic renewal did not run."],
                docs=("renew expired certificate certbot renew automatic renewal", LETS_ENCRYPT),
            )
        if code == 9:
            return case.guilty("certificate", f"It only becomes valid on {day(cert['from'])}.", "The security certificate is not valid yet",
                               "It was installed too early, so browsers refuse it.", who=OWNER, steps=["Put the previous certificate back until that date, or get a new one."])
        if code == 62:
            shown = ", ".join(cert["names"][:3]) or "no name at all"
            return case.guilty(
                "certificate", f"It is made for {shown}, not for {host}.", "The certificate belongs to a different name",
                f"Browsers show a warning, because this could be an impostor. {works_inside}".strip(), who=OWNER,
                steps=[f"Get a certificate that includes {host}.", *try_twin, "If the site just moved, check that the new host knows this name."],
                docs=("certificate for multiple domain names www and non-www certbot -d", LETS_ENCRYPT),
            )
        if code in (18, 19):
            return case.guilty("certificate", "It is signed by itself, not by a trusted authority.", "The certificate vouches for itself",
                               f"Anyone can make a certificate like this, so browsers do not trust it. {works_inside}".strip(), who=OWNER,
                               steps=["Replace it with one from a trusted authority. Let's Encrypt is free."], docs=("getting started free certificate", LETS_ENCRYPT))
        return case.guilty(
            "certificate", f"It cannot be traced to a trusted authority ({cert['reason']}).", "The certificate's chain of trust is broken",
            f"The usual cause is a missing middle certificate. Some browsers repair this on their own, but apps and other programs fail. {works_inside}".strip(),
            who=HOST, steps=["Install the full chain, not only the website's own certificate. With Let's Encrypt, that file is fullchain.pem."],
            docs=("unable to get local issuer certificate missing intermediate fullchain.pem", None),
        )
    if cert:
        case.set("certificate", "cleared", f"Valid for this name until {day(cert['until'])}, from {cert['issuer']}.")

    # 4. The website itself -----------------------------------------------------------------------
    if not page:
        return case.end("not_sure", "Not sure yet", "The page could not be opened, and we do not know why.", missing=["One finished visit to the page"])
    opens, status = page["opens"], page["status"]
    failed = [o for o in opens if o["problem"] or (o["status"] or 0) >= 500]
    end = page["hops"][-1]["url"] if page["hops"] else host
    if page["problem"] == "loop":
        return case.guilty(
            "site", f"It sent us in a circle: {' → '.join(h['url'] for h in page['hops'][-3:])}", "The website sends visitors in a circle",
            "Each page points to another one and no page ever opens.", who=HOST,
            steps=["Look for two redirect rules that undo each other, such as http to https and back.", "If Cloudflare is in front, set its SSL mode to Full (strict)."],
            docs=("ERR_TOO_MANY_REDIRECTS redirect loop SSL mode", ["developers.cloudflare.com"]),
        )
    if page["problem"] in ("refused", "no_name", "certificate", "unreachable") and len(page["hops"]) > 1:
        return case.guilty(
            "site", f"It forwards visitors to {end}, and that address failed.", "The website forwards visitors to a broken address",
            page["detail"] if page["problem"] == "refused" else "The first address is fine. The place it points to is not.",
            who=OWNER, steps=[f"Check {end}, or change the redirect."],
        )
    if page["robot_wall"] or status in (403, 406, 429):
        case.set("site", "unknown", f"It answered with code {status}, which here means automatic visitors are not welcome.")
        return case.end(
            "not_sure", "Not sure yet", "The website is up, but it is blocking automatic checks like ours. People may see it normally.",
            missing=["What a person sees in a normal browser"], steps=["Open the website yourself in a private window.", "If you also see an error, send its exact words to the owner."],
        )
    if failed and len(failed) < len(opens):
        return case.guilty(
            "site", f"{len(failed)} of {len(opens)} visits failed.", "The website works only some of the time",
            "This often means that one of several servers is unwell, or that the site is overloaded.", certainty="likely", who=HOST,
            steps=["Check the health of each server on its own.", "Look at the error log at the time below."],
        )
    if failed:
        if page["problem"] == "timeout":
            return case.guilty("site", f"The server took the connection, then sent nothing. We tried {count(len(opens), 'time')}.", "The website is stuck", "The server is there, but its program never finishes an answer.",
                               certainty="likely", who=HOST, steps=["Restart the web program.", "Check whether it is waiting for a database or another service."], docs=("web server 504 request timeout application hangs", None))
        if page["problem"]:
            case.set("site", "unknown", "The connection broke while the page was loading.")
            return case.end("not_sure", "Not sure yet", "The connection broke each time, and that has several possible causes.", missing=["The server's own error log"])
        says = f" Its own page says that {page['site_says']}." if page["site_says"] else ""
        if status in CLOUDFLARE and "cloudflare" in page["server"].lower():
            return case.guilty(
                "server", f"Cloudflare answers with code {status}: {CLOUDFLARE[status]}.", "The real server behind Cloudflare is failing",
                "Cloudflare, the service in front of this website, is working. The website's own server is not.", who=HOST,
                steps=["Check that the website's own server is running.", "Check that its firewall lets Cloudflare in."], docs=(f"Error {status} Cloudflare 5xx troubleshooting", ["developers.cloudflare.com"]),
            )
        return case.guilty(
            "site", f"All {len(opens)} visits got error code {status}.{says}", "The website's own program is failing",
            "The name, the server and the certificate are fine. The program that makes the pages is not.", who="The website's developers",
            steps=["Look at the application's error log at the time below.", "Check what changed in the last release, and undo it if it fits.", "Check the services it needs, such as its database."],
            missing=["The reason inside the program. Only its own logs show that."], docs=(f"HTTP {status} error server-side troubleshooting", ["developer.mozilla.org/en-US"]),
        )
    if page["site_says"]:
        return case.guilty("site", f"The page opens, but {page['site_says']}.", "The server is up, but the website is not there", "Visitors reach a server, but not the website they expected.",
                           certainty="likely", who=OWNER, steps=["Check that the website was published to this server.", "Sign in to the hosting account and look for a message."])
    if status in (404, 410):
        return case.guilty("site", f"The server answers, but says this page does not exist (code {status}).", "This page does not exist", "The website is up. Only this page is missing.",
                           who=OWNER, steps=["Check the address after the first /.", "If the page moved, add a redirect from the old address."])
    if status == 401:
        case.set("site", "cleared", "It asks for a login, so it is running.")
    elif status and status >= 400:
        case.set("site", "unknown", f"It answered with code {status}.")
        return case.end("not_sure", "Not sure yet", f"The website is up, but it did not accept our visit (code {status}).", missing=["What a person sees in a normal browser"])
    else:
        case.set("site", "cleared", f"{count(len(opens), 'visit')}, and each one opened the page (code {status}).")

    # 5. Speed, then early warnings ---------------------------------------------------------------
    seconds = page["seconds"]
    if seconds > SLOW_SECONDS:
        return case.guilty(
            "speed", f"The first answer took {seconds} seconds{f", the middle one of {len(opens)} visits" if len(opens) > 1 else ""}. Over {SLOW_SECONDS} counts as poor.",
            "It is up, but slow", "Everything works, but visitors wait a long time for the first answer.", certainty="likely", who="The website's developers",
            steps=["Check how long the server takes to make the page.", "Save finished pages in a cache or a CDN.", "Check that the server is not overloaded."],
            missing=["Speed from other places. Distance from our server also adds time."], docs=("optimize time to first byte TTFB", ["web.dev"]),
        )
    case.set("speed", "cleared", f"The first answer took {seconds} seconds.")

    warnings = []
    if cert and cert["days_left"] < min(14, cert["days_total"] / 5):
        warnings.append(f"The certificate runs out in {count(cert['days_left'], 'day')}, on {day(cert['until'])}. Renew it before then.")
    if domain.get("days_left") is not None and domain["days_left"] < 30:
        warnings.append(f"The domain name {domain['domain']} runs out on {day(domain['until'])}. Check that automatic renewal is on.")
    if doors["secure_open"] and doors["secure_open"] < doors["tried"]:
        dead = doors["tried"] - doors["secure_open"]
        warnings.append(f"{dead} of {doors['tried']} servers did not answer. Some visitors may be sent there.")
    door = r.get("plain_door")
    if door and door["works"] and not door["ends_secure"]:
        warnings.append("Typing the address without https leaves visitors on an insecure page. Redirect them to https.")
    if warnings:
        return case.end("warning", "It works, but look at this soon", "Nothing is broken for visitors now. These could become a problem.",
                        certainty="proved", who=OWNER, steps=warnings, warnings=warnings)
    return case.end(
        "healthy", "Nothing is wrong from outside", "Every check passed. If it fails for you, the trouble may be your own network, your device, or something only signed-in people see.",
        steps=["Try another network, such as your phone's.", "Try a private window, which ignores saved data.", "If it still fails, note the exact error and the time."],
    )
