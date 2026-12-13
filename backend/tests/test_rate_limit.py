"""Unit tests for client-IP extraction used by rate limits and audit logs."""

import pytest
from starlette.requests import Request

from app.core.rate_limit import get_client_ip


def _request(
    *,
    forwarded_for: str | None = None,
    peer: str | None = "10.0.0.5",
) -> Request:
    headers = []
    if forwarded_for is not None:
        headers.append((b"x-forwarded-for", forwarded_for.encode("latin-1")))
    scope = {
        "type": "http",
        "method": "GET",
        "path": "/",
        "headers": headers,
        "client": (peer, 12345) if peer else None,
    }
    return Request(scope)


def test_uses_rightmost_proxy_appended_hop() -> None:
    # The first entry is attacker-controlled; Render appends the real peer.
    request = _request(forwarded_for="203.0.113.7, 198.51.100.9")

    assert get_client_ip(request) == "198.51.100.9"


def test_ignores_spoofed_leftmost_entry_after_whitespace_cleanup() -> None:
    request = _request(forwarded_for="  1.2.3.4 ,  10.20.30.40  ")

    assert get_client_ip(request) == "10.20.30.40"


def test_normalizes_valid_ipv6_values() -> None:
    request = _request(forwarded_for="2001:0db8:0000:0000:0000:0000:0000:0001")

    assert get_client_ip(request) == "2001:db8::1"


@pytest.mark.parametrize("value", ["unknown", "not-an-ip", "", "1.2.3.4:5678"])
def test_falls_back_to_socket_peer_when_forwarded_hop_is_invalid(value: str) -> None:
    request = _request(forwarded_for=value)

    assert get_client_ip(request) == "10.0.0.5"


def test_falls_back_to_socket_peer_without_forwarded_header() -> None:
    request = _request(peer="192.0.2.44")

    assert get_client_ip(request) == "192.0.2.44"


def test_returns_unknown_without_header_or_peer() -> None:
    assert get_client_ip(_request(peer=None)) == "unknown"
