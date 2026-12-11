"""Structured logging and strict credential redaction for Selenium E2E runs."""

from __future__ import annotations

import json
import logging
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterable, Optional

REDACTED = "[REDACTED]"

# Patterns for tokens, keys, and credential key-value pairs
_SECRET_PATTERNS: tuple[tuple[re.Pattern[str], str], ...] = (
    # Bearer tokens
    (re.compile(r"(Bearer\s+)[A-Za-z0-9\-._~+/]+=*", re.IGNORECASE), rf"\1{REDACTED}"),
    # JWTs (three base64url segments starting with eyJ)
    (re.compile(r"eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}"), REDACTED),
    # Supabase / Groq / Google API key prefixes
    (re.compile(r"\b(?:sb_secret_|sb_publishable_|gsk_|AIza)[A-Za-z0-9_\-]{8,}\b"), REDACTED),
    # Key=value or JSON-style password/token/secret fields
    (
        re.compile(
            r'(["\']?(?:password|passwd|pwd|token|secret|api[_-]?key|service[_-]?role)["\']?\s*[:=]\s*["\']?)([^"\'\s,;}\]]+)',
            re.IGNORECASE,
        ),
        rf"\1{REDACTED}",
    ),
)


def redact_secrets(text: str, secrets: Iterable[str] = ()) -> str:
    """Redact explicit secret strings and common token/key patterns from text."""
    if not text:
        return text
    sanitized = str(text)
    for secret in secrets:
        if secret and len(secret) >= 3:
            sanitized = sanitized.replace(secret, REDACTED)
    for pattern, replacement in _SECRET_PATTERNS:
        sanitized = pattern.sub(replacement, sanitized)
    return sanitized


class SecretRedactingFilter(logging.Filter):
    """Logging filter that guarantees secrets never reach stdout or log files."""

    def __init__(self, secrets: Iterable[str] = ()) -> None:
        super().__init__()
        self._secrets: list[str] = [s for s in secrets if s]

    def add_secret(self, secret: str) -> None:
        if secret and secret not in self._secrets:
            self._secrets.append(secret)

    def filter(self, record: logging.LogRecord) -> bool:
        try:
            rendered = record.getMessage()
        except Exception:
            rendered = str(record.msg)
        record.msg = redact_secrets(rendered, self._secrets)
        record.args = ()
        if record.exc_text:
            record.exc_text = redact_secrets(record.exc_text, self._secrets)
        return True


class StructuredJsonFormatter(logging.Formatter):
    """Single-line JSON log formatter for CI artifact parsing and debugging."""

    def format(self, record: logging.LogRecord) -> str:
        payload = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }
        if record.exc_info:
            payload["exception"] = self.formatException(record.exc_info)
        return json.dumps(payload, ensure_ascii=False)


def configure_test_logger(
    name: str = "bioanalyzer.e2e",
    log_file: Optional[Path] = None,
    secrets: Iterable[str] = (),
    level: int = logging.INFO,
) -> logging.Logger:
    """Create or reconfigure a structured logger with secret redaction."""
    logger = logging.getLogger(name)
    logger.setLevel(level)
    logger.propagate = False

    # Clear existing handlers to avoid duplicate lines across pytest sessions
    for handler in list(logger.handlers):
        logger.removeHandler(handler)
        try:
            handler.close()
        except Exception:
            pass

    redactor = SecretRedactingFilter(secrets=secrets)
    formatter = StructuredJsonFormatter()

    stream_handler = logging.StreamHandler()
    stream_handler.setLevel(level)
    stream_handler.setFormatter(formatter)
    stream_handler.addFilter(redactor)
    logger.addHandler(stream_handler)

    if log_file is not None:
        log_file.parent.mkdir(parents=True, exist_ok=True)
        file_handler = logging.FileHandler(log_file, encoding="utf-8")
        file_handler.setLevel(level)
        file_handler.setFormatter(formatter)
        file_handler.addFilter(redactor)
        logger.addHandler(file_handler)

    return logger
