"""Centralized E2E configuration and strict live-environment URL guard."""

from __future__ import annotations

import ipaddress
import os
from dataclasses import dataclass, field
from pathlib import Path
from typing import Iterable, Mapping, Optional
from urllib.parse import urlparse

DEFAULT_ALLOWED_HOSTS: frozenset[str] = frozenset({"harshav-info.github.io"})

FORBIDDEN_LOCAL_HOSTS: frozenset[str] = frozenset(
    {
        "localhost",
        "127.0.0.1",
        "0.0.0.0",
        "::1",
        "[::1]",
        "localhost.localdomain",
        "host.docker.internal",
    }
)

FORBIDDEN_LOCAL_SUFFIXES: tuple[str, ...] = (
    ".localhost",
    ".local",
    ".localdomain",
    ".internal",
    ".lan",
    ".home",
)

FORBIDDEN_LOCAL_DEV_PORTS: frozenset[int] = frozenset(
    {3000, 5173, 8000, 8080, 8081, 19000, 19006}
)

FORBIDDEN_SECRET_ENV_VARS: tuple[str, ...] = (
    "SUPABASE_SERVICE_ROLE_KEY",
    "EXPO_PUBLIC_SUPABASE_SERVICE_ROLE_KEY",
    "SERVICE_ROLE_KEY",
)

EXCLUDED_STAGING_WRITE_TEST_IDS: frozenset[str] = frozenset(
    {"BA-MV-015", "BA-DK-020", "BA-AUTH-003"}
)


class UrlGuardError(ValueError):
    """Raised when BASE_URL fails live HTTPS or allowlist validation."""


class ProductionSafetyError(RuntimeError):
    """Raised when configuration violates live_prod_readonly safety rules."""


def _is_forbidden_host(hostname: str) -> bool:
    host = hostname.strip().lower().rstrip(".")
    if not host:
        return True
    if host in FORBIDDEN_LOCAL_HOSTS:
        return True
    if any(host.endswith(suffix) for suffix in FORBIDDEN_LOCAL_SUFFIXES):
        return True
    try:
        ip = ipaddress.ip_address(host.strip("[]"))
    except ValueError:
        return False
    return (
        ip.is_loopback
        or ip.is_private
        or ip.is_link_local
        or ip.is_unspecified
        or ip.is_reserved
        or ip.is_multicast
    )


def parse_allowed_hosts(raw: Optional[str]) -> frozenset[str]:
    """Parse and sanitize BIOANALYZER_ALLOWED_HOSTS; never permits local/private hosts."""
    if not raw or not raw.strip():
        return DEFAULT_ALLOWED_HOSTS
    hosts: set[str] = set()
    for part in raw.split(","):
        host = part.strip().lower().rstrip(".")
        if not host:
            continue
        if _is_forbidden_host(host):
            raise UrlGuardError(
                f"Forbidden local/private host cannot be allowlisted: '{host}'."
            )
        hosts.add(host)
    if not hosts:
        raise UrlGuardError("BIOANALYZER_ALLOWED_HOSTS produced an empty allowlist.")
    return frozenset(hosts)


def validate_live_base_url(
    raw_url: Optional[str],
    allowed_hosts: Optional[Iterable[str]] = None,
) -> str:
    """Validate BASE_URL strictly for deployed HTTPS live_prod_readonly execution.

    Fail-closed rules:
    - Missing or blank BASE_URL is rejected (never falls back to localhost).
    - Non-HTTPS schemes (http, file, data, javascript, etc.) are rejected.
    - Embedded URL credentials (user:pass@host) are rejected.
    - Localhost, loopback, private IPs, .local hosts, and local dev ports are rejected.
    - Hostname must appear in the explicit approved allowlist.
    """
    if raw_url is None or not str(raw_url).strip():
        raise UrlGuardError(
            "BASE_URL is required and cannot be empty. "
            "Refusing to fall back to localhost or a local development server."
        )

    candidate = str(raw_url).strip()
    parsed = urlparse(candidate)

    if parsed.scheme.lower() != "https":
        raise UrlGuardError(
            f"BASE_URL must use HTTPS (got scheme '{parsed.scheme or 'missing'}')."
        )

    if parsed.username or parsed.password:
        raise UrlGuardError("BASE_URL must not embed username or password credentials.")

    hostname = (parsed.hostname or "").strip().lower().rstrip(".")
    if not hostname:
        raise UrlGuardError("BASE_URL must contain a valid hostname.")

    if _is_forbidden_host(hostname):
        raise UrlGuardError(
            f"BASE_URL host '{hostname}' is a forbidden local/loopback/private target."
        )

    try:
        port = parsed.port
    except ValueError as exc:
        raise UrlGuardError(f"BASE_URL contains an invalid port: {exc}") from exc

    if port is not None and port in FORBIDDEN_LOCAL_DEV_PORTS:
        raise UrlGuardError(
            f"BASE_URL port {port} is a forbidden local development server port."
        )

    effective_allowed = (
        frozenset(h.strip().lower().rstrip(".") for h in allowed_hosts if h.strip())
        if allowed_hosts is not None
        else DEFAULT_ALLOWED_HOSTS
    )
    if not effective_allowed:
        raise UrlGuardError("Approved host allowlist cannot be empty.")

    for ah in effective_allowed:
        if _is_forbidden_host(ah):
            raise UrlGuardError(
                f"Approved host allowlist contains forbidden local host '{ah}'."
            )

    if hostname not in effective_allowed:
        raise UrlGuardError(
            f"BASE_URL host '{hostname}' is not in the approved allowlist: "
            f"{sorted(effective_allowed)}."
        )

    # Normalize trailing slash consistently while preserving subpath (e.g. /Bio-analyzer-app/)
    normalized = candidate.rstrip("/") + "/"
    return normalized


def _parse_bool(raw: Optional[str], default: bool) -> bool:
    if raw is None or not raw.strip():
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def _parse_positive_float(raw: Optional[str], default: float, name: str) -> float:
    if raw is None or not raw.strip():
        return default
    try:
        val = float(raw.strip())
    except ValueError as exc:
        raise ValueError(f"{name} must be a positive number, got '{raw}'.") from exc
    if val <= 0:
        raise ValueError(f"{name} must be > 0, got {val}.")
    return val


@dataclass(frozen=True)
class TestConfig:
    """Immutable, validated configuration for BioAnalyzer Selenium tests."""

    __test__ = False

    base_url: str
    allowed_hosts: frozenset[str] = DEFAULT_ALLOWED_HOSTS
    execution_mode: str = "live_prod_readonly"
    qa_email: Optional[str] = None
    qa_password: Optional[str] = field(default=None, repr=False)
    headless: bool = True
    explicit_wait_seconds: float = 15.0
    page_load_timeout_seconds: float = 30.0
    window_width: int = 1440
    window_height: int = 900
    reports_dir: Path = field(
        default_factory=lambda: Path(__file__).resolve().parents[1] / "reports"
    )

    def __post_init__(self) -> None:
        if self.execution_mode != "live_prod_readonly":
            raise ProductionSafetyError(
                f"Unsupported execution_mode '{self.execution_mode}'. "
                "Phase 7B.3 framework enforces 'live_prod_readonly' only; "
                "staging_qa_write tests are excluded from production execution."
            )
        # Re-validate base_url even if constructed directly
        validate_live_base_url(self.base_url, allowed_hosts=self.allowed_hosts)

    @property
    def screenshots_dir(self) -> Path:
        return self.reports_dir / "screenshots"

    @property
    def logs_dir(self) -> Path:
        return self.reports_dir / "logs"

    @property
    def has_qa_credentials(self) -> bool:
        return bool(self.qa_email and self.qa_password)

    def secret_values(self) -> tuple[str, ...]:
        """Return sensitive values that must be redacted from logs and traces."""
        secrets: list[str] = []
        if self.qa_password:
            secrets.append(self.qa_password)
        return tuple(secrets)

    def ensure_artifact_dirs(self) -> None:
        self.screenshots_dir.mkdir(parents=True, exist_ok=True)
        self.logs_dir.mkdir(parents=True, exist_ok=True)

    @classmethod
    def from_env(cls, env: Optional[Mapping[str, str]] = None) -> "TestConfig":
        """Build a validated TestConfig from environment variables."""
        source = os.environ if env is None else env

        for forbidden_var in FORBIDDEN_SECRET_ENV_VARS:
            if source.get(forbidden_var, "").strip():
                raise ProductionSafetyError(
                    f"Forbidden service-role credential env var '{forbidden_var}' "
                    "must never be supplied to Selenium browser tests."
                )

        mode = (source.get("E2E_EXECUTION_MODE") or "live_prod_readonly").strip()
        if mode != "live_prod_readonly":
            raise ProductionSafetyError(
                f"E2E_EXECUTION_MODE='{mode}' is blocked. "
                "Only 'live_prod_readonly' is permitted in this framework."
            )

        allowed_hosts = parse_allowed_hosts(source.get("BIOANALYZER_ALLOWED_HOSTS"))
        validated_url = validate_live_base_url(
            source.get("BASE_URL"), allowed_hosts=allowed_hosts
        )

        qa_email = (
            source.get("QA_EMAIL") or source.get("E2E_TEST_EMAIL") or ""
        ).strip() or None
        qa_password = (
            source.get("QA_PASSWORD") or source.get("E2E_TEST_PASSWORD") or ""
        ) or None
        headless = _parse_bool(source.get("E2E_HEADLESS"), default=True)
        explicit_wait = _parse_positive_float(
            source.get("E2E_EXPLICIT_WAIT"), 15.0, "E2E_EXPLICIT_WAIT"
        )
        page_load_timeout = _parse_positive_float(
            source.get("E2E_PAGE_LOAD_TIMEOUT"), 30.0, "E2E_PAGE_LOAD_TIMEOUT"
        )

        reports_override = (source.get("E2E_REPORTS_DIR") or "").strip()
        reports_dir = (
            Path(reports_override)
            if reports_override
            else Path(__file__).resolve().parents[1] / "reports"
        )

        return cls(
            base_url=validated_url,
            allowed_hosts=allowed_hosts,
            execution_mode=mode,
            qa_email=qa_email,
            qa_password=qa_password,
            headless=headless,
            explicit_wait_seconds=explicit_wait,
            page_load_timeout_seconds=page_load_timeout,
            reports_dir=reports_dir,
        )
