"""The inspector's hands: looks up names, opens connections, reads certificates and pages.

It only looks. It sends plain GET requests, never a form, and never more than a few.
"""

import asyncio
import re
import ssl
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import datetime, timezone
from urllib.parse import urljoin

import httpx
from cryptography import x509
from cryptography.x509.oid import NameOID

from inspector.guard import Address, Refused, is_public, read_address

# Asked by number, so a problem with this computer's own DNS cannot confuse the result.
RESOLVERS = {"Cloudflare": "https://1.1.1.1/dns-query", "Google": "https://8.8.8.8/resolve"}
A, AAAA = 1, 28
BROWSER = {"User-Agent": "PrimeSuspect/1.0 (website check)", "Accept": "text/html,*/*;q=0.8"}
MAX_PAGE = 256 * 1024
MAX_REDIRECTS = 10
CONNECT_SECONDS, ANSWER_SECONDS = 5, 15


@dataclass
class Names:
    """What the public DNS services say about one name."""

    status: dict[str, int | None]  # service -> DNS answer code, None when it did not reply
    ips: list[str] = field(default_factory=list)

    @property
    def codes(self) -> set[int]:
        return {code for code in self.status.values() if code is not None}


async def look_up(host: str) -> Names:
    async with httpx.AsyncClient(timeout=6, trust_env=False) as http:
        async def ask(url: str, kind: int) -> dict | None:
            try:
                answer = await http.get(
                    url, params={"name": host, "type": kind}, headers={"Accept": "application/dns-json"}
                )
                answer.raise_for_status()
                return answer.json()
            except (httpx.HTTPError, ValueError):
                return None

        async def both(url: str) -> tuple[int | None, list[str]]:
            answers = await asyncio.gather(ask(url, A), ask(url, AAAA))
            if answers[0] is None:
                return None, []
            records = [r for a in answers if a for r in a.get("Answer", [])]
            return answers[0].get("Status"), [r["data"] for r in records if r.get("type") in (A, AAAA)]

        found = await asyncio.gather(*(both(url) for url in RESOLVERS.values()))
    ips = next((ips for _, ips in found if ips), [])
    return Names({name: code for name, (code, _) in zip(RESOLVERS, found)}, ips)


@dataclass
class World:
    """Where to look. Tests replace these to use a private practice network."""

    look_up: Callable = look_up
    allowed: Callable[[str], bool] = is_public
    ports: dict[str, int] = field(default_factory=lambda: {"https": 443, "http": 80})
    ca_file: str | None = None


def trusting_context(world: World) -> ssl.SSLContext:
    """Trusts the same authorities as a normal program, and is as strict as a browser."""
    context = ssl.create_default_context(cafile=world.ca_file)
    context.verify_flags &= ~ssl.VERIFY_X509_STRICT
    return context


def curious_context() -> ssl.SSLContext:
    """Accepts any certificate, to be able to read a bad one. We never send anything private."""
    context = ssl.create_default_context()
    context.check_hostname = False
    context.verify_mode = ssl.CERT_NONE
    return context


def in_order(ips: list[str]) -> list[str]:
    """IPv4 first: many networks, ours included, have no IPv6."""
    return sorted(dict.fromkeys(ips), key=lambda ip: ":" in ip)


async def public_ips(world: World, host: str) -> list[str]:
    ips = (await world.look_up(host)).ips
    if any(not world.allowed(ip) for ip in ips):
        raise Refused("This name leads to a private address, so we did not visit it.")
    return in_order(ips)


async def knock(ip: str, port: int) -> dict:
    """Open one connection and close it again."""
    start = time.monotonic()
    try:
        _, writer = await asyncio.wait_for(asyncio.open_connection(ip, port), CONNECT_SECONDS)
    except ConnectionRefusedError:
        return {"open": False, "why": "refused the connection"}
    except TimeoutError:
        return {"open": False, "why": f"no reply in {CONNECT_SECONDS} seconds"}
    except OSError as error:
        return {"open": False, "why": "unreachable from here", "no_route": error.errno in (99, 101)}
    writer.close()
    return {"open": True, "ms": round((time.monotonic() - start) * 1000)}


async def shake_hands(ip: str, port: int, host: str, context: ssl.SSLContext) -> tuple[bytes, str]:
    _, writer = await asyncio.wait_for(
        asyncio.open_connection(ip, port, ssl=context, server_hostname=host), CONNECT_SECONDS * 2
    )
    try:
        secure = writer.get_extra_info("ssl_object")
        return secure.getpeercert(binary_form=True), secure.version()
    finally:
        writer.close()


async def read_certificate(world: World, ip: str, host: str) -> dict:
    """The certificate itself, and what a normal program would say about it."""
    port = world.ports["https"]
    verdict = {"trusted": True, "code": 0, "reason": None}
    try:
        await shake_hands(ip, port, host, trusting_context(world))
    except ssl.SSLCertVerificationError as error:
        verdict = {"trusted": False, "code": error.verify_code, "reason": error.verify_message}
    except (OSError, TimeoutError):  # the second try below says what is wrong
        pass
    try:
        der, version = await shake_hands(ip, port, host, curious_context())
    except TimeoutError:
        return {"handshake": False, "reason": "it did not finish in time"}
    except ssl.SSLError as error:
        return {"handshake": False, "reason": (error.reason or "unknown").replace("_", " ").lower()}
    except OSError:
        return {"handshake": False, "reason": "the server hung up"}
    cert = x509.load_der_x509_certificate(der)
    try:
        names = cert.extensions.get_extension_for_class(x509.SubjectAlternativeName).value
        names = names.get_values_for_type(x509.DNSName)
    except (x509.ExtensionNotFound, ValueError):
        names = []
    maker = [
        a.value for oid in (NameOID.ORGANIZATION_NAME, NameOID.COMMON_NAME)
        for a in cert.issuer.get_attributes_for_oid(oid)
    ]
    return verdict | {
        "handshake": True, "version": version, "names": names, "issuer": maker[0] if maker else "unknown",
        "from": cert.not_valid_before_utc.isoformat(), "until": cert.not_valid_after_utc.isoformat(),
        "days_left": round((cert.not_valid_after_utc - datetime.now(timezone.utc)).total_seconds() / 86400, 1),
        "days_total": round((cert.not_valid_after_utc - cert.not_valid_before_utc).total_seconds() / 86400, 1),
    }


@dataclass
class Visit:
    """One try at opening a page, with every redirect on the way."""

    hops: list[dict] = field(default_factory=list)  # {url, status}
    problem: str | None = None  # loop, timeout, unreachable, certificate, broken, no_name, refused
    detail: str = ""
    seconds: float = 0
    status: int | None = None
    headers: dict = field(default_factory=dict)
    text: str = ""

    @property
    def end(self) -> str:
        return self.hops[-1]["url"] if self.hops else ""


async def visit(world: World, start: Address, check_certificate: bool = True) -> Visit:
    """Open a page like a browser would. Each redirect is guarded like the first address."""
    result, address, cookies, seen = Visit(), start, {}, {}
    began = time.monotonic()
    context = trusting_context(world) if check_certificate else curious_context()
    try:
        async with asyncio.timeout(ANSWER_SECONDS * 2):
            while True:
                result.hops.append({"url": address.url, "status": None})
                ips = await public_ips(world, address.host)
                if not ips:
                    result.problem, result.detail = "no_name", address.host
                    break
                # Asking twice for the same page with the same cookies can only go round again.
                jar = cookies.setdefault(".".join(address.host.split(".")[-2:]), {})
                here = (address.url, tuple(sorted(jar.items())))
                if here in seen or len(result.hops) > MAX_REDIRECTS:
                    result.problem = "loop"
                    break
                seen[here] = True
                literal = f"[{ips[0]}]" if ":" in ips[0] else ips[0]
                async with (
                    httpx.AsyncClient(
                        verify=context, trust_env=False,
                        timeout=httpx.Timeout(ANSWER_SECONDS, connect=CONNECT_SECONDS),
                    ) as http,
                    http.stream(
                        "GET", f"{address.scheme}://{literal}:{world.ports[address.scheme]}{address.path}",
                        headers=BROWSER | {"Host": address.host} | (
                            {"Cookie": "; ".join(f"{k}={v}" for k, v in jar.items())} if jar else {}
                        ),
                        extensions={"sni_hostname": address.host},
                    ) as answer,
                ):
                    result.hops[-1]["status"] = result.status = answer.status_code
                    result.seconds = time.monotonic() - began
                    result.headers = dict(answer.headers)
                    for line in answer.headers.get_list("set-cookie"):
                        name, _, value = line.split(";")[0].partition("=")
                        jar[name.strip()] = value.strip()
                    if answer.is_redirect and answer.headers.get("location"):
                        next_url = urljoin(address.url, answer.headers["location"])
                        try:
                            address = read_address(next_url, keep_query=True)
                        except Refused:
                            result.hops.append({"url": next_url[:200], "status": None})
                            raise
                        continue
                    body = b""
                    async for piece in answer.aiter_bytes():
                        body += piece
                        if len(body) >= MAX_PAGE:
                            break
                    result.text = body[:MAX_PAGE].decode(answer.encoding or "utf-8", "replace")
                break
    except Refused as refusal:
        result.problem, result.detail = "refused", str(refusal)
    except (httpx.ConnectTimeout, httpx.ConnectError) as error:
        cause = error
        while cause and not isinstance(cause, ssl.SSLError):
            cause = cause.__cause__ or cause.__context__
        result.problem = "certificate" if cause else "unreachable"
    except (TimeoutError, httpx.TimeoutException):
        result.problem = "timeout"
    except (httpx.HTTPError, httpx.InvalidURL, LookupError, ValueError):
        result.problem = "broken"
    result.seconds = round(result.seconds or time.monotonic() - began, 2)
    return result


def title_of(text: str) -> str:
    found = re.search(r"<title[^>]*>(.*?)</title>", text, re.I | re.S)
    return re.sub(r"\s+", " ", found.group(1)).strip()[:120] if found else ""
