"""A small website of our own that anybody may break, to see the watcher at work.

It is a real web server with a real certificate and real faults, but it only exists inside this
service. Its name ends in .example, which nobody can ever register, so it cannot be mistaken for
a real website. Only the practice world below may visit it: typed addresses never can.
"""

import asyncio
import ssl
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import NameOID

from inspector.checks import NO_ERROR, NO_SUCH_NAME
from inspector.guard import Address
from inspector.world import Names, World

HOST, HERE = "practice.example", "127.0.0.1"
FAULTS = {
    "program": "Crash its program",
    "certificate": "Expire its certificate",
    "server": "Switch its server off",
    "soon": "Certificate nearly out",
}
# From how many days ago, until how many days from now.
DATES = {"certificate": (-90, -2), "soon": (-87, 3.5)}
GOOD_DATES = (-10, 80)
PAGE = "<!doctype html><title>Practice site</title><h1>This is the practice site. It works.</h1>"
CRASHED = "<!doctype html><title>Error</title><h1>Error establishing a database connection</h1>"


def make_certificate(name: str, days: tuple, signer=None):
    key = ec.generate_private_key(ec.SECP256R1())
    me = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, name)])
    now = datetime.now(timezone.utc)
    certificate = (
        x509.CertificateBuilder().subject_name(me).issuer_name(signer[0].subject if signer else me)
        .public_key(key.public_key()).serial_number(x509.random_serial_number())
        .not_valid_before(now + timedelta(days=days[0])).not_valid_after(now + timedelta(days=days[1]))
        .add_extension(x509.SubjectAlternativeName([x509.DNSName(name)]), False)
        .add_extension(x509.BasicConstraints(ca=signer is None, path_length=None), True)
        .sign(signer[1] if signer else key, hashes.SHA256())
    )
    return certificate, key


class PracticeSite:
    target = Address("https", HOST, "/")

    def __init__(self) -> None:
        self.fault: str | None = None
        self.servers: list[asyncio.Server] = []
        self.folder = Path(tempfile.mkdtemp(prefix="practice-"))
        self.authority = make_certificate("Practice Authority", (-900, 900))
        trust = self.folder / "authority.pem"
        trust.write_bytes(self.authority[0].public_bytes(serialization.Encoding.PEM))
        self.world = World(self.look_up, lambda ip: ip == HERE, {}, str(trust))

    async def look_up(self, host: str) -> Names:
        return Names({"The practice address book": NO_ERROR if host == HOST else NO_SUCH_NAME}, [HERE] if host == HOST else [])

    def lock(self) -> ssl.SSLContext:
        """The certificate the server shows. It really is out of date when that is the fault."""
        certificate, key = make_certificate(HOST, DATES.get(self.fault, GOOD_DATES), self.authority)
        file = self.folder / "site.pem"
        file.write_bytes(
            certificate.public_bytes(serialization.Encoding.PEM)
            + key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())
        )
        context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        context.load_cert_chain(file)
        return context

    async def become(self, fault: str | None) -> None:
        """Break the site in one way, or repair it with None."""
        self.stop()
        self.fault = fault
        if fault == "server":
            return  # the doors stay shut
        for scheme, lock in (("https", self.lock()), ("http", None)):
            server = await asyncio.start_server(self.answer if lock else self.move_on, HERE, 0, ssl=lock)
            self.servers.append(server)
            self.world.ports[scheme] = server.sockets[0].getsockname()[1]

    def stop(self) -> None:
        for server in self.servers:
            server.close()
        self.servers = []

    async def answer(self, reader, writer) -> None:
        status, body = ("500 Internal Server Error", CRASHED) if self.fault == "program" else ("200 OK", PAGE)
        await self.reply(reader, writer, status, "Content-Type: text/html", body)

    async def move_on(self, reader, writer) -> None:
        await self.reply(reader, writer, "301 Moved Permanently", f"Location: https://{HOST}/", "")

    @staticmethod
    async def reply(reader, writer, status: str, header: str, body: str) -> None:
        try:
            await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), 5)
            writer.write(f"HTTP/1.1 {status}\r\n{header}\r\nContent-Length: {len(body)}\r\nConnection: close\r\n\r\n{body}".encode())
            await writer.drain()
        except (asyncio.IncompleteReadError, asyncio.LimitOverrunError, OSError, TimeoutError):
            pass  # a door that was opened and closed again
        finally:
            writer.close()
