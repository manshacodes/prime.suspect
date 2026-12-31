"""Investigate any website: tested against a practice network of small real servers on this machine."""

import asyncio
import ssl
from collections import defaultdict
from datetime import datetime, timedelta, timezone

import pytest
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import NameOID

from inspector import app as service
from inspector.guard import Refused, is_public, read_address
from inspector.web_search import about_this_site, official
from inspector.world import Names, World

NOW = datetime.now(timezone.utc)


@pytest.mark.parametrize("typed, url", [
    ("example.com", "https://example.com/"),
    ("  HTTP://Example.com/a?token=secret#x ", "http://example.com/a"),
    ("https://example.com:443/a", "https://example.com/a"),
    ("bücher.example", "https://xn--bcher-kva.example/"),
])
def test_reads_addresses(typed, url):
    assert read_address(typed).url == url


@pytest.mark.parametrize("typed", [
    "", "localhost", "postgres", "http://127.0.0.1/", "http://[::1]/", "2130706433", "http://0x7f.1/", "http://169.254.169.254/latest",
    "ftp://example.com", "file:///etc/passwd", "http://user:pass@example.com", "http://example.com:6379/", "http://example.com\\@evil.com",
    "a b.com", "http://example.com:99999", "http://-bad-.com", "javascript://example.com/%0aalert(1)",
])
def test_refuses_addresses(typed):
    with pytest.raises(Refused):
        read_address(typed)


@pytest.mark.parametrize("ip, public", [
    ("93.184.215.14", True), ("2606:4700::1111", True), ("127.0.0.1", False), ("10.0.0.5", False), ("172.18.0.2", False),
    ("192.168.1.1", False), ("169.254.169.254", False), ("100.64.0.1", False), ("168.63.129.16", False), ("0.0.0.0", False),
    ("::1", False), ("fd00::1", False), ("fe80::1", False), ("::ffff:127.0.0.1", False), ("64:ff9b::7f00:1", False),
    ("2002:7f00:1::", False), ("224.0.0.1", False), ("not an ip", False),
])
def test_only_public_addresses(ip, public):
    assert is_public(ip) is public


def test_search_results_must_be_about_this_site():
    def r(title, url):
        return {"title": title, "url": url}

    assert about_this_site(r("GitHub Status", "https://www.githubstatus.com/"), "github.com")
    assert official(r("GitHub Status", "https://www.githubstatus.com/"), "github.com")
    assert not official(r("Is GitHub down?", "https://isdown.app/status/github"), "github.com")
    assert not about_this_site(r("Top 10 laptops", "https://github.com/x"), "github.com")
    assert not about_this_site(r("Portal is down", "https://other.com/"), "iitd.ac.in")
    assert not about_this_site(r("Outage: 3 builds broken", "https://brokentoday.com/"), "broken.example")


# The practice network -------------------------------------------------------------------------------


def make_cert(names, days=(-1, 60), signer=None, authority=False):
    key = ec.generate_private_key(ec.SECP256R1())
    me = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, names[0])])
    builder = (
        x509.CertificateBuilder().subject_name(me).issuer_name(signer[0].subject if signer else me)
        .public_key(key.public_key()).serial_number(x509.random_serial_number())
        .not_valid_before(NOW + timedelta(days=days[0])).not_valid_after(NOW + timedelta(days=days[1]))
        .add_extension(x509.SubjectAlternativeName([x509.DNSName(n) for n in names]), False)
        .add_extension(x509.BasicConstraints(ca=authority, path_length=None), True)
    )
    return builder.sign(signer[1] if signer else key, hashes.SHA256()), key


class Practice:
    """Small web servers on 127.0.0.1. Names lead there through a made-up DNS."""

    def __init__(self, folder):
        self.folder, self.servers = folder, []
        self.root = make_cert(["Practice Authority"], (-900, 900), authority=True)
        self.ca = folder / "ca.pem"
        self.ca.write_bytes(self.root[0].public_bytes(serialization.Encoding.PEM))
        self.dns, self.pages, self.asked = {}, {}, defaultdict(int)

    async def look_up(self, host):
        code, ips = self.dns.get(host, (3, []))
        return Names({"Cloudflare": code, "Google": code} if not isinstance(code, dict) else code, ips)

    def world(self, **ports):
        # The practice servers are private, so only here is 127.0.0.1 allowed.
        return World(self.look_up, lambda ip: ip == "127.0.0.1", {"https": 1, "http": 1} | ports, str(self.ca))

    async def serve(self, cert=None):
        async def answer(reader, writer):
            try:
                head = (await reader.readuntil(b"\r\n\r\n")).decode()
                path = head.split(" ")[1]
                self.asked[path] += 1
                reply = self.pages.get(path, (404, {}, "none"))
                status, headers, body = reply(self.asked[path], head) if callable(reply) else reply
                if status is None:
                    await asyncio.sleep(body)
                    return
                lines = "".join(f"{k}: {v}\r\n" for k, v in ({"Content-Length": len(body)} | headers).items())
                writer.write(f"HTTP/1.1 {status} X\r\n{lines}\r\n{body}".encode())
                await writer.drain()
            except (asyncio.IncompleteReadError, ConnectionError, ssl.SSLError):
                pass
            finally:
                writer.close()

        context = None
        if cert:
            path = self.folder / f"{len(self.servers)}.pem"
            path.write_bytes(
                cert[0].public_bytes(serialization.Encoding.PEM)
                + cert[1].private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())
            )
            context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
            context.load_cert_chain(path)
        server = await asyncio.start_server(answer, "127.0.0.1", 0, ssl=context)
        self.servers.append(server)
        return server.sockets[0].getsockname()[1]


@pytest.fixture
def net(tmp_path, monkeypatch):
    monkeypatch.delenv("TAVILY_API_KEY", raising=False)
    return Practice(tmp_path)


HERE = (0, ["127.0.0.1"])


def solve(net, host="shop.example", cert="good", plain=True, path="/"):
    async def run():
        good = make_cert([host], signer=net.root)
        ports = {}
        if cert:
            ports["https"] = await net.serve(good if cert == "good" else cert)
        if plain:
            ports["http"] = await net.serve()
        case = service.Investigation(read_address(f"https://{host}{path}"), net.world(**ports))
        await case.run()
        for server in net.servers:
            server.close()
        return case.case

    return asyncio.run(run())


def suspect(case, who):
    return next(s for s in case["verdict"]["suspects"] if s["id"] == who)


def to_https(count, head):
    return 301, {"Location": "https://shop.example/home"}, ""


def test_healthy(net):
    net.dns["shop.example"] = HERE
    net.pages = {"/": (200, {}, "<title>Shop</title>"), "/home": (200, {}, "ok")}
    case = solve(net)
    # The same page answers without https and does not move people on, which is worth a warning.
    assert case["state"] == "warning" and "without https" in case["verdict"]["warnings"][0]
    assert {s["status"] for s in case["verdict"]["suspects"] if s["id"] != "domain"} == {"cleared"}
    assert suspect(case, "domain")["status"] == "unknown"  # no public record in the practice network


def test_says_what_each_check_saw(net):
    net.dns["shop.example"] = HERE
    net.pages = {"/": (200, {}, "<title>Shop</title>")}
    case = solve(net, cert=make_cert(["shop.example"], (-90, -3), net.root))
    seen = {s["id"]: s for s in case["steps"]}
    assert seen["names"]["lines"] == ["Cloudflare knows the name", "Google knows the name", "It leads to 127.0.0.1"]
    assert seen["certificate"]["mark"] == "bad" and seen["certificate"]["lines"][-1] == "A browser would say: certificate has expired"
    assert [line[:7] for line in seen["page"]["lines"]] == ["Visit 1", "Visit 2", "Visit 3", "Its tit", "Opened "]
    assert seen["page"]["speed"]["mark"] == "clear"


def test_healthy_and_redirects_to_https(net):
    net.dns["shop.example"] = HERE
    net.pages = {"/": to_https, "/home": (200, {}, "ok")}
    assert solve(net)["state"] == "healthy"


@pytest.mark.parametrize("days, words", [((-90, -3), "3 days ago"), ((3, 90), "only becomes valid")])
def test_certificate_dates(net, days, words):
    net.dns["shop.example"] = HERE
    net.pages = {"/": (200, {}, "ok")}
    case = solve(net, cert=make_cert(["shop.example"], days, net.root))
    assert case["verdict"]["certainty"] == "proved"
    assert suspect(case, "certificate")["status"] == "guilty" and words in suspect(case, "certificate")["proof"]


def test_certificate_wrong_name_with_working_www(net):
    net.dns["shop.example"] = net.dns["www.shop.example"] = HERE
    net.pages = {"/": (200, {}, "ok")}
    case = solve(net, cert=make_cert(["www.shop.example"], signer=net.root))
    assert case["verdict"]["headline"] == "The certificate belongs to a different name"
    assert any("www.shop.example works" in s for s in case["verdict"]["steps"])


def test_certificate_vouches_for_itself(net):
    net.dns["shop.example"] = HERE
    net.pages = {"/": (200, {}, "ok")}
    assert solve(net, cert=make_cert(["shop.example"]))["verdict"]["headline"] == "The certificate vouches for itself"


def test_certificate_with_missing_middle(net):
    net.dns["shop.example"] = HERE
    middle = make_cert(["Middle"], signer=net.root, authority=True)
    case = solve(net, cert=make_cert(["shop.example"], signer=middle))
    assert case["verdict"]["headline"] == "The certificate's chain of trust is broken"


def test_certificate_runs_out_soon(net):
    net.dns["shop.example"] = HERE
    net.pages = {"/": to_https, "/home": (200, {}, "ok")}
    case = solve(net, cert=make_cert(["shop.example"], (-80, 6.5), net.root))
    assert case["state"] == "warning" and "6 days" in case["verdict"]["warnings"][0]


def test_short_lived_certificate_is_normal(net):
    net.dns["shop.example"] = HERE
    net.pages = {"/": to_https, "/home": (200, {}, "ok")}
    assert solve(net, cert=make_cert(["shop.example"], (-2, 4), net.root))["state"] == "healthy"


def test_name_does_not_exist(net):
    case = solve(net, "nowhere.example")
    assert suspect(case, "dns")["status"] == "guilty" and case["verdict"]["certainty"] == "proved"


def test_name_without_address_but_www_works(net):
    net.dns |= {"shop.example": (0, []), "www.shop.example": HERE}
    net.pages = {"/": (200, {}, "ok")}
    case = solve(net, cert=make_cert(["www.shop.example"], signer=net.root))
    assert case["verdict"]["headline"] == "The name exists, but leads nowhere"
    assert "www.shop.example works" in case["verdict"]["steps"][0]


def test_dns_broken(net):
    net.dns["shop.example"] = (2, [])
    assert solve(net)["verdict"]["headline"] == "The domain's DNS is broken"


def test_our_own_network_is_down(net):
    net.dns["shop.example"] = ({"Cloudflare": None, "Google": None}, [])
    assert solve(net)["state"] == "not_sure"


def test_dns_services_disagree(net):
    net.dns["shop.example"] = ({"Cloudflare": 0, "Google": 3}, [])
    assert solve(net)["state"] == "not_sure"


def test_nobody_answers(net):
    net.dns["shop.example"] = HERE
    case = solve(net, cert=None, plain=False)
    assert suspect(case, "server")["status"] == "guilty" and case["verdict"]["certainty"] == "likely"


def test_nobody_answers_us_but_tavily_can_read_it(net, monkeypatch):
    async def ask(path, **body):
        return {"results": [{"raw_content": "Welcome"}] if path == "extract" else []}

    monkeypatch.setenv("TAVILY_API_KEY", "test")
    monkeypatch.setattr(service.web_search, "ask", ask)
    net.dns["shop.example"] = HERE
    assert solve(net, cert=None, plain=False)["state"] == "not_sure"


def test_no_https(net):
    net.dns["shop.example"] = HERE
    net.pages = {"/": (200, {}, "ok")}
    assert solve(net, cert=None)["verdict"]["headline"] == "This website has no secure connection"


@pytest.mark.parametrize("page, headline", [
    ((500, {}, "<h1>Error establishing a database connection</h1>"), "The website's own program is failing"),
    ((522, {"Server": "cloudflare"}, ""), "The real server behind Cloudflare is failing"),
    ((200, {}, "<h1>Welcome to nginx!</h1>"), "The server is up, but the website is not there"),
    ((404, {}, "no"), "This page does not exist"),
    ((302, {"Location": "/"}, ""), "The website sends visitors in a circle"),
    ((302, {"Location": "https://gone.example/"}, ""), "The website forwards visitors to a broken address"),
    ((403, {}, "Access denied"), "Not sure yet"),
    ((503, {"cf-mitigated": "challenge"}, "Just a moment..."), "Not sure yet"),
])
def test_pages(net, page, headline):
    net.dns["shop.example"] = HERE
    net.pages = {"/": page}
    assert solve(net)["verdict"]["headline"] == headline


def test_works_only_sometimes(net):
    net.dns["shop.example"] = HERE
    net.pages = {"/": lambda n, _: (500 if n == 2 else 200, {}, "x")}
    assert solve(net)["verdict"]["headline"] == "The website works only some of the time"


def test_cookie_wall_is_not_a_loop(net):
    net.dns["shop.example"] = HERE
    net.pages = {"/": lambda _, head: (200, {}, "in") if "seen=1" in head else (302, {"Location": "/", "Set-Cookie": "seen=1; Path=/"}, "")}
    assert suspect(solve(net), "site")["status"] == "cleared"


def test_slow(net, monkeypatch):
    monkeypatch.setattr("inspector.verdict.SLOW_SECONDS", -1)
    net.dns["shop.example"] = HERE
    net.pages = {"/": (200, {}, "ok")}
    assert solve(net)["verdict"]["headline"] == "It is up, but slow"


def test_stuck(net, monkeypatch):
    monkeypatch.setattr("inspector.world.ANSWER_SECONDS", 0.2)
    net.dns["shop.example"] = HERE
    net.pages = {"/": (None, {}, 1)}
    assert solve(net)["verdict"]["headline"] == "The website is stuck"


# Staying out of private places -----------------------------------------------------------------------


def test_private_name_is_never_visited(net):
    net.dns["shop.example"] = (0, ["10.0.0.5"])
    case = solve(net)
    assert case["verdict"]["headline"] == "The name leads to a private network"
    assert not net.asked and "10.0.0.5" not in str(case)


@pytest.mark.parametrize("target", [
    "https://inside.example/", "http://169.254.169.254/latest/meta-data", "http://postgres:5432/", "https://mixed.example/", "file:///etc/passwd",
])
def test_redirect_to_a_private_place_is_refused(net, target):
    net.dns |= {"shop.example": HERE, "inside.example": (0, ["10.0.0.5"]), "mixed.example": (0, ["127.0.0.1", "192.168.0.1"])}
    net.pages = {"/": (302, {"Location": target}, ""), "/latest/meta-data": (200, {}, "secret")}
    case = solve(net)
    assert case["verdict"]["headline"] == "The website forwards visitors to a broken address"
    assert set(net.asked) == {"/"}


def test_name_that_changes_to_a_private_address(net):
    """DNS rebinding: a public answer first, a private one on the next question."""
    answers = iter([HERE])

    async def look_up(host):
        code, ips = next(answers, (0, ["10.0.0.5"])) if host == "shop.example" else (3, [])
        return Names({"Cloudflare": code}, ips)

    net.look_up = look_up
    net.pages = {"/": (200, {}, "secret")}
    solve(net)
    assert not net.asked


def test_a_public_link_stops_searching_at_its_daily_limit(monkeypatch):
    monkeypatch.setattr(service.web_search, "DAILY", 2)
    monkeypatch.setattr(service.web_search, "asked", {"day": 0, "times": 0})
    service.web_search.spend()
    service.web_search.spend()
    with pytest.raises(ValueError):
        service.web_search.spend()
