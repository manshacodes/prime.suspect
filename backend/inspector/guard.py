"""Decides what this service may visit. People type the addresses, so nothing here is trusted.

Three rules keep a typed address away from private machines:
1. Names are looked up with public DNS services, so names inside our own network do not exist here.
2. Every address found must be on the public internet. If one is not, we visit none of them.
3. We connect to the exact address we checked, and check again after every redirect.
"""

import ipaddress
import re
from dataclasses import dataclass
from urllib.parse import urlsplit

LABEL = re.compile(r"(?!-)[a-z0-9_-]{1,63}(?<!-)")
# Azure answers its own machines on this address, although it looks public.
CLOUD_INSIDE = {ipaddress.ip_address("168.63.129.16")}
# IPv6 ranges that carry an IPv4 address inside them, which could be a private one.
CARRIERS = [ipaddress.ip_network(n) for n in ("64:ff9b::/96", "64:ff9b:1::/48", "2002::/16", "2001::/32", "::/96")]


class Refused(Exception):
    """An address we will not visit. The message is shown to the person."""


@dataclass(frozen=True)
class Address:
    scheme: str
    host: str
    path: str

    @property
    def url(self) -> str:
        return f"{self.scheme}://{self.host}{self.path}"


def read_address(text: str, keep_query: bool = False) -> Address:
    """Turn what somebody typed into one public web address, or refuse it."""
    text = text.strip()
    if not text or len(text) > 500 or re.search(r"[\s\\\x00-\x1f]", text):
        raise Refused("That does not look like a website address.")
    if "://" not in text:
        text = f"https://{text}"
    try:
        parts = urlsplit(text)
        port = parts.port
        host = (parts.hostname or "").rstrip(".").encode("idna").decode().lower()
    except (ValueError, UnicodeError):
        raise Refused("That does not look like a website address.") from None
    if parts.scheme not in ("http", "https"):
        raise Refused("Only http and https websites can be checked.")
    if parts.username is not None or parts.password is not None:
        raise Refused("Leave out the user name and password.")
    if port not in (None, 443 if parts.scheme == "https" else 80):
        raise Refused("Only the normal website ports can be checked.")
    labels = host.split(".")
    if len(host) > 253 or not all(LABEL.fullmatch(part) for part in labels):
        raise Refused("That does not look like a website address.")
    if len(labels) < 2 or labels[-1].isdigit():
        raise Refused("Type a public website name, such as example.com.")
    query = f"?{parts.query}" if keep_query and parts.query else ""
    return Address(parts.scheme, host, (parts.path or "/") + query)


def is_public(ip: str) -> bool:
    try:
        address = ipaddress.ip_address(ip)
    except ValueError:
        return False
    if address.version == 6:
        if address.ipv4_mapped:
            address = address.ipv4_mapped
        elif any(address in network for network in CARRIERS):
            return False
    return address.is_global and not address.is_multicast and address not in CLOUD_INSIDE
