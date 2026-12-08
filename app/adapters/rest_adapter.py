"""REST API ingestion adapter with SSRF protection and flexible envelope parsing."""

import ipaddress
import json
import socket
import time
import urllib.parse
import uuid
from datetime import UTC, datetime
from typing import Any

import httpx
from fastapi import HTTPException, status

from app.adapters.base import BaseSourceAdapter
from app.core.config import Settings, get_settings
from app.models.data_source import DataSource
from app.schemas.ingestion import IngestionResult, RestApiIngestParams

SENSITIVE_KEYWORDS = frozenset(
    {
        "auth",
        "key",
        "token",
        "secret",
        "cookie",
        "pass",
        "pwd",
        "credential",
        "signature",
        "sig",
    }
)


class RestApiSourceAdapter(BaseSourceAdapter):
    """Adapter for extracting JSON records from external REST API endpoints."""

    def __init__(self, source: DataSource, settings: Settings | None = None) -> None:
        super().__init__(source)
        self.settings = settings or get_settings()

    @staticmethod
    def _validate_ip_address(ip_str: str) -> None:
        """Validate that an IP address is a globally routable unicast public address.

        Uses Python's standard-library ipaddress facilities to reject all non-global,
        multicast, reserved, loopback, private, link-local, and unspecified addresses.
        """
        try:
            ip = ipaddress.ip_address(ip_str)
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid IP address format: '{ip_str}'.",
            ) from exc

        # If IPv4-mapped IPv6 address (e.g. ::ffff:127.0.0.1), unmap to IPv4
        if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped:
            ip = ip.ipv4_mapped

        # Strict global routability and special-purpose rejection using
        # standard library ipaddress properties
        if (
            not ip.is_global
            or ip.is_multicast
            or ip.is_reserved
            or ip.is_loopback
            or ip.is_private
            or ip.is_link_local
            or ip.is_unspecified
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    "Access to non-global, private, loopback, or reserved IP "
                    "addresses is prohibited (SSRF protection)."
                ),
            )

    def validate_target_url(self, url: str) -> None:
        """Validate URL protocol, embedded credentials, allowlist, and resolved IPs."""
        try:
            parsed = urllib.parse.urlsplit(url)
            port = parsed.port
            hostname = parsed.hostname
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Malformed endpoint URL: invalid URL format, hostname, or port.",
            ) from exc

        if not parsed.scheme or not hostname:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid target URL: missing scheme or hostname.",
            )

        if port is not None and not (1 <= port <= 65535):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid target URL: port {port} out of valid range (1-65535).",
            )

        if parsed.username or parsed.password:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="URLs with embedded credentials are not allowed.",
            )

        scheme = parsed.scheme.lower()
        if scheme not in ("http", "https"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Only HTTP and HTTPS protocols are supported.",
            )

        if scheme == "http" and not self.settings.allow_insecure_http:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    "Insecure HTTP is disabled. Only HTTPS endpoints are permitted."
                ),
            )

        # Optional outbound domain allowlist with strict boundary matching
        if self.settings.outbound_domain_allowlist:
            clean_host = hostname.strip().rstrip(".").lower()
            allowed = False
            for allowed_domain in self.settings.outbound_domain_allowlist:
                clean_allowed = allowed_domain.strip().lstrip(".").rstrip(".").lower()
                if not clean_allowed:
                    continue
                if clean_host == clean_allowed or clean_host.endswith(
                    f".{clean_allowed}"
                ):
                    allowed = True
                    break
            if not allowed:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=(
                        f"Target domain '{hostname}' is not in the outbound allowlist."
                    ),
                )

        # DNS resolution and multi-IP validation
        effective_port = port or (443 if scheme == "https" else 80)
        try:
            addr_infos = socket.getaddrinfo(
                hostname, effective_port, proto=socket.IPPROTO_TCP
            )
        except socket.gaierror as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"Failed to resolve hostname '{hostname}'.",
            ) from exc

        if not addr_infos:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"No DNS records found for hostname '{hostname}'.",
            )

        # If even one resolved address is non-global or unsafe, reject immediately
        for addr_info in addr_infos:
            ip_str = addr_info[4][0]
            self._validate_ip_address(ip_str)

    @staticmethod
    def _redact_headers(headers: dict[str, str]) -> dict[str, str]:
        """Redact sensitive header values for metadata output."""
        redacted: dict[str, str] = {}
        for k, v in headers.items():
            if any(keyword in k.lower() for keyword in SENSITIVE_KEYWORDS):
                redacted[k] = "***REDACTED***"
            else:
                redacted[k] = v
        return redacted

    @classmethod
    def _redact_value(cls, val: Any) -> Any:
        """Recursively redact nested structures (dicts, lists) without mutating
        input.
        """
        if isinstance(val, dict):
            return cls._redact_dict(val)
        if isinstance(val, list):
            return [cls._redact_value(item) for item in val]
        return val

    @classmethod
    def _redact_dict(cls, data: dict[str, Any]) -> dict[str, Any]:
        """Recursively redact sensitive parameter values for metadata output."""
        redacted: dict[str, Any] = {}
        for k, v in data.items():
            if any(keyword in str(k).lower() for keyword in SENSITIVE_KEYWORDS):
                redacted[k] = "***REDACTED***"
            else:
                redacted[k] = cls._redact_value(v)
        return redacted

    @staticmethod
    def _redact_url(url: str) -> str:
        """Sanitize URL by masking query parameters and stripping fragments."""
        try:
            parsed = urllib.parse.urlsplit(url)
        except ValueError:
            return "https://redacted-invalid-url"

        netloc = parsed.netloc
        if "@" in netloc:
            netloc = netloc.split("@", 1)[1]

        if not parsed.query:
            return urllib.parse.urlunsplit((parsed.scheme, netloc, parsed.path, "", ""))

        q_pairs = urllib.parse.parse_qsl(parsed.query, keep_blank_values=True)
        redacted_pairs: list[tuple[str, str]] = []
        for k, v in q_pairs:
            if any(keyword in k.lower() for keyword in SENSITIVE_KEYWORDS):
                redacted_pairs.append((k, "***REDACTED***"))
            else:
                redacted_pairs.append((k, v))

        redacted_query = urllib.parse.urlencode(redacted_pairs, safe="*")
        return urllib.parse.urlunsplit(
            (parsed.scheme, netloc, parsed.path, redacted_query, "")
        )

    def extract(  # type: ignore[override]
        self,
        params: RestApiIngestParams,
        batch_id: uuid.UUID | None = None,
    ) -> IngestionResult:
        """Execute upstream HTTP request, enforce limits, and parse records.

        Note: Execution deadlines are enforced cooperatively across DNS,
        chunk-streaming, and parsing checkpoints using a monotonic clock.
        Synchronous DNS resolution and C-level JSON parsing run without
        preemptive interruption in this synchronous architecture.
        """
        start_time = time.monotonic()
        total_deadline = start_time + self.settings.ingest_timeout_seconds

        if params.method not in ("GET", "POST"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"Unsupported HTTP method '{params.method}'. "
                    "Only GET and POST are supported."
                ),
            )

        # Checkpoint 1: Pre-request SSRF & URL validation
        self.validate_target_url(params.endpoint_url)

        # Checkpoint 2: Calculate remaining timeout after DNS validation
        elapsed_after_dns = time.monotonic() - start_time
        remaining_timeout = self.settings.ingest_timeout_seconds - elapsed_after_dns
        if remaining_timeout <= 0:
            raise HTTPException(
                status_code=status.HTTP_504_GATEWAY_TIMEOUT,
                detail="Overall upstream execution deadline exceeded.",
            )

        connect_timeout = min(5.0, remaining_timeout)
        timeout = httpx.Timeout(
            timeout=remaining_timeout,
            connect=connect_timeout,
            read=remaining_timeout,
        )

        try:
            with httpx.Client(follow_redirects=False, timeout=timeout) as client:
                with client.stream(
                    method=params.method,
                    url=params.endpoint_url,
                    headers=params.headers,
                    params=params.params,
                    json=params.body if params.method == "POST" else None,
                ) as response:
                    if response.is_redirect:
                        raise HTTPException(
                            status_code=status.HTTP_502_BAD_GATEWAY,
                            detail="Upstream redirects are disabled for security.",
                        )
                    if response.is_error:
                        raise HTTPException(
                            status_code=status.HTTP_502_BAD_GATEWAY,
                            detail=(
                                f"Upstream REST API returned error status "
                                f"{response.status_code}."
                            ),
                        )

                    chunks: list[bytes] = []
                    total_bytes = 0
                    max_bytes = self.settings.ingest_max_rest_response_bytes
                    chunk_iter = iter(response.iter_bytes(chunk_size=65536))

                    while True:
                        # Checkpoint 3a: Check deadline before requesting next chunk
                        if time.monotonic() > total_deadline:
                            raise HTTPException(
                                status_code=status.HTTP_504_GATEWAY_TIMEOUT,
                                detail="Overall upstream execution deadline exceeded.",
                            )
                        try:
                            chunk = next(chunk_iter)
                        except StopIteration:
                            break

                        # Checkpoint 3b: Check deadline immediately after chunk returned
                        if time.monotonic() > total_deadline:
                            raise HTTPException(
                                status_code=status.HTTP_504_GATEWAY_TIMEOUT,
                                detail="Overall upstream execution deadline exceeded.",
                            )

                        total_bytes += len(chunk)
                        if total_bytes > max_bytes:
                            raise HTTPException(
                                status_code=status.HTTP_502_BAD_GATEWAY,
                                detail=(
                                    f"Upstream REST API response exceeded maximum "
                                    f"size of {max_bytes} bytes."
                                ),
                            )
                        chunks.append(chunk)

                    raw_bytes = b"".join(chunks)
                    response_status = response.status_code

        except httpx.TimeoutException as exc:
            raise HTTPException(
                status_code=status.HTTP_504_GATEWAY_TIMEOUT,
                detail="Upstream REST API request timed out.",
            ) from exc
        except httpx.RequestError as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Failed to connect to upstream REST API.",
            ) from exc

        # Checkpoint 4: Pre-parse monotonic deadline check
        if time.monotonic() > total_deadline:
            raise HTTPException(
                status_code=status.HTTP_504_GATEWAY_TIMEOUT,
                detail="Overall upstream execution deadline exceeded.",
            )

        # Parse JSON
        try:
            payload = json.loads(raw_bytes.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Upstream REST API did not return valid JSON.",
            ) from exc

        if not isinstance(payload, (dict, list)):
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=(
                    "Upstream REST response is a primitive value, "
                    "expected JSON array or object envelope."
                ),
            )

        # Record extraction & envelope precedence
        envelope_used: str | None = None
        records: list[dict[str, Any]]

        if params.data_key is not None:
            # Explicit key: strict, no fallback
            if not isinstance(payload, dict):
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail=(
                        f"Upstream response is not an object containing "
                        f"data_key '{params.data_key}'."
                    ),
                )
            if params.data_key not in payload:
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail=(
                        f"Upstream JSON response does not contain specified "
                        f"data_key '{params.data_key}'."
                    ),
                )
            candidate = payload[params.data_key]
            if not isinstance(candidate, list) or not all(
                isinstance(item, dict) for item in candidate
            ):
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail=(
                        f"Field '{params.data_key}' in upstream response is not "
                        f"a list of objects."
                    ),
                )
            records = candidate
            envelope_used = params.data_key
        else:
            # Omitted key: root list or candidate envelopes
            if isinstance(payload, list):
                if not all(isinstance(item, dict) for item in payload):
                    raise HTTPException(
                        status_code=status.HTTP_502_BAD_GATEWAY,
                        detail="Top-level JSON list contains non-object elements.",
                    )
                records = payload
            elif isinstance(payload, dict):
                candidate_keys = ["data", "items", "records", "results"]
                found_key = None
                for key in candidate_keys:
                    val = payload.get(key)
                    if isinstance(val, list) and all(isinstance(x, dict) for x in val):
                        found_key = key
                        records = val
                        break
                if found_key is None:
                    raise HTTPException(
                        status_code=status.HTTP_502_BAD_GATEWAY,
                        detail=(
                            "Upstream JSON response does not contain a supported "
                            "record array envelope "
                            "('data', 'items', 'records', 'results')."
                        ),
                    )
                envelope_used = found_key

        # Enforce record count limit
        if len(records) > self.settings.ingest_max_records:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=(
                    f"Upstream REST response exceeds maximum record count of "
                    f"{self.settings.ingest_max_records}."
                ),
            )

        duration_ms = round((time.monotonic() - start_time) * 1000, 2)

        # Checkpoint 5: Post-extraction monotonic deadline check
        if time.monotonic() > total_deadline:
            raise HTTPException(
                status_code=status.HTTP_504_GATEWAY_TIMEOUT,
                detail="Overall upstream execution deadline exceeded.",
            )

        effective_batch_id = batch_id or uuid.uuid4()

        return IngestionResult(
            batch_id=effective_batch_id,
            source_id=self.source.id,
            source_name=self.source.name,
            source_type=self.source.source_type,
            status="success",
            records_count=len(records),
            records_stored=0,
            records=records,
            execution_duration_ms=duration_ms,
            bytes_received=total_bytes,
            extracted_at=datetime.now(UTC),
            metadata={
                "endpoint_url": self._redact_url(params.endpoint_url),
                "method": params.method,
                "status_code": response_status,
                "headers": self._redact_headers(params.headers),
                "params": self._redact_dict(params.params),
                "envelope_key": envelope_used,
                "ssrf_mitigation_note": (
                    "Pre-request DNS validation performed. Route through an "
                    "egress proxy for production-grade SSRF defense."
                ),
                "dns_rebinding_limitation": (
                    "Pre-request DNS validation cannot eliminate the TOCTOU "
                    "gap if IP pinning is unsupported by the HTTP client; "
                    "an egress proxy or network firewall is recommended."
                ),
                "execution_deadline_note": (
                    "A 15.0s best-effort deadline is cooperatively enforced "
                    "across DNS, streaming, and parsing checkpoints. Synchronous OS "
                    "DNS resolution and C-level JSON parsing cannot be "
                    "preemptively interrupted."
                ),
            },
        )
