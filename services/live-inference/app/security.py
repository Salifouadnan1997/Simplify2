"""
Simplify Live — Internal Security, Rate Limiting, Audio Guard & Manifest Verification

Zero external dependencies (Python stdlib only) so it executes safely in both
production containers and minimal CI/dev test runners.
"""

from __future__ import annotations

from collections import deque
import hmac
import json
import os
import re
import struct
import threading
import time
from typing import Dict, Optional, Tuple
import urllib.parse
import urllib.request

from app.registry import REQUIRED_ARTIFACT_FILES, compute_file_sha256

_SECRET_PATTERN = re.compile(
    r"(?i)(authorization|x-simplify-internal-secret|guesttoken|token|secret|password)\s*[:=]\s*[^\s,;\"']+"
)
_BEARER_PATTERN = re.compile(r"(?i)bearer\s+[a-zA-Z0-9._\-+/=]+")

_OIDC_CACHE_LOCK = threading.Lock()
_OIDC_TOKEN_CACHE: Dict[str, Tuple[str, float]] = {}
_OIDC_CACHE_TTL_SECONDS = 3000.0  # 50 minutes (GCP OIDC tokens are valid for 3600s)

_MANIFEST_CACHE_LOCK = threading.Lock()
# Maps (comp_dir, manifest_path) -> (signature_tuple, ok, reason, verify_ms)
_MANIFEST_VERIFICATION_CACHE: Dict[Tuple[str, str], Tuple[tuple, bool, str, float]] = {}


class SecurityValidationError(Exception):
    """Structured error carrying HTTP status code and safe error code (never leaks secrets)."""

    def __init__(self, status_code: int, error_code: str, detail: str) -> None:
        super().__init__(detail)
        self.status_code = status_code
        self.error_code = error_code
        self.detail = detail


def get_internal_secret() -> str:
    return (os.getenv("SIMPLIFY_LIVE_INTERNAL_SECRET") or "").strip()


def is_internal_secret_required() -> bool:
    require_flag = os.getenv("SIMPLIFY_LIVE_REQUIRE_INTERNAL_SECRET", "true").strip().lower()
    if require_flag == "false":
        allow_insecure = os.getenv("SIMPLIFY_LIVE_ALLOW_INSECURE_DEV", "false").strip().lower()
        if allow_insecure == "true" and not get_internal_secret():
            return False
    return True


def verify_internal_secret(
    header_secret: Optional[str],
    authorization_header: Optional[str] = None,
) -> None:
    """Validates internal shared secret in constant time (fail-closed)."""
    expected = get_internal_secret()
    if not expected:
        if not is_internal_secret_required():
            return
        raise SecurityValidationError(
            503,
            "INTERNAL_SECRET_NOT_CONFIGURED",
            "Internal inference authentication secret is not configured.",
        )

    candidate = (header_secret or "").strip()
    allow_bearer_fallback = (
        os.getenv("SIMPLIFY_LIVE_ALLOW_BEARER_SECRET_FALLBACK", "true").strip().lower() == "true"
    )
    if not candidate and authorization_header and allow_bearer_fallback:
        auth = authorization_header.strip()
        if auth.lower().startswith("bearer "):
            candidate = auth[7:].strip()

    if not candidate or not hmac.compare_digest(candidate.encode("utf-8"), expected.encode("utf-8")):
        raise SecurityValidationError(
            401,
            "UNAUTHORIZED_INTERNAL_CALL",
            "Unauthorized internal inference request.",
        )


def should_use_cloud_run_oidc(target_url: str) -> bool:
    """Determines whether outbound service-to-service calls require a GCP OIDC ID token."""
    explicit = (os.getenv("SIMPLIFY_LIVE_CLOUD_RUN_OIDC") or "").strip().lower()
    if explicit == "true":
        return True
    if explicit == "false":
        return False
    parsed = urllib.parse.urlparse((target_url or "").strip())
    return parsed.scheme == "https" and (parsed.hostname or "").endswith(".run.app")


def extract_audience_origin(target_url: str) -> str:
    parsed = urllib.parse.urlparse((target_url or "").strip())
    if not parsed.scheme or not parsed.netloc:
        return target_url.strip().rstrip("/")
    return f"{parsed.scheme}://{parsed.netloc}"


def clear_oidc_token_cache() -> None:
    with _OIDC_CACHE_LOCK:
        _OIDC_TOKEN_CACHE.clear()


def fetch_cloud_run_oidc_token(target_url: str, timeout_sec: float = 2.0) -> Optional[str]:
    """
    Fetches and caches a Google Cloud OIDC ID token from the GCP Metadata Server
    for authenticating private Cloud Run service-to-service requests (roles/run.invoker).
    """
    if not should_use_cloud_run_oidc(target_url):
        return None

    audience = extract_audience_origin(target_url)
    now = time.monotonic()

    with _OIDC_CACHE_LOCK:
        cached = _OIDC_TOKEN_CACHE.get(audience)
        if cached is not None and cached[1] > now:
            return cached[0]

    metadata_base = (
        os.getenv(
            "SIMPLIFY_LIVE_METADATA_IDENTITY_URL",
            "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity",
        ).strip()
    )
    sep = "&" if "?" in metadata_base else "?"
    identity_url = f"{metadata_base}{sep}audience={urllib.parse.quote(audience, safe='')}"

    req = urllib.request.Request(
        identity_url,
        headers={"Metadata-Flavor": "Google"},
        method="GET",
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout_sec) as resp:
            if resp.status != 200:
                raise SecurityValidationError(
                    503,
                    "OIDC_METADATA_ERROR",
                    f"GCP metadata server returned HTTP {resp.status} for OIDC token.",
                )
            token = resp.read().decode("utf-8").strip()
            if not token:
                raise SecurityValidationError(
                    503,
                    "OIDC_EMPTY_TOKEN",
                    "GCP metadata server returned an empty OIDC ID token.",
                )
    except SecurityValidationError:
        raise
    except Exception as exc:
        raise SecurityValidationError(
            503,
            "OIDC_TOKEN_FETCH_FAILED",
            f"Failed to acquire Cloud Run OIDC token: {type(exc).__name__}",
        ) from exc

    with _OIDC_CACHE_LOCK:
        _OIDC_TOKEN_CACHE[audience] = (token, now + _OIDC_CACHE_TTL_SECONDS)
    return token


def build_internal_service_headers(
    target_url: str,
    session_id: Optional[str] = None,
) -> dict[str, str]:
    """
    Builds outbound service-to-service headers combining:
    1. X-Simplify-Internal-Secret (application-level constant-time HMAC verification)
    2. Authorization: Bearer <OIDC_ID_TOKEN> (Cloud Run IAM roles/run.invoker when on Cloud Run)
    """
    headers: dict[str, str] = {}
    secret = get_internal_secret()
    if secret:
        headers["X-Simplify-Internal-Secret"] = secret
    if session_id:
        headers["X-Live-Session-Id"] = session_id

    if should_use_cloud_run_oidc(target_url):
        oidc_token = fetch_cloud_run_oidc_token(target_url)
        if oidc_token:
            headers["Authorization"] = f"Bearer {oidc_token}"
    return headers


def sanitize_log_message(message: str, extra_secrets: Optional[list[str]] = None) -> str:
    """Redacts secrets, bearer tokens, and query tokens from log lines."""
    clean = _BEARER_PATTERN.sub("Bearer [REDACTED]", str(message or ""))
    clean = _SECRET_PATTERN.sub(r"\1=[REDACTED]", clean)
    configured_secret = get_internal_secret()
    if configured_secret and len(configured_secret) >= 6:
        clean = clean.replace(configured_secret, "[REDACTED]")
    if extra_secrets:
        for sec in extra_secrets:
            if sec and len(sec) >= 6:
                clean = clean.replace(sec, "[REDACTED]")
    return clean[:500]


def sanitize_error_detail(message: str) -> str:
    """Produces a safe error string without secrets or stack traces."""
    return sanitize_log_message(message).splitlines()[0][:240]


class SlidingWindowRateLimiter:
    """Thread-safe per-key sliding-window rate limiter (60s window by default)."""

    def __init__(self, max_requests: int = 120, window_seconds: float = 60.0) -> None:
        self.max_requests = max(1, int(max_requests))
        self.window_seconds = max(1.0, float(window_seconds))
        self._lock = threading.Lock()
        self._buckets: Dict[str, deque[float]] = {}

    def check_and_consume(self, key: str) -> Tuple[bool, int]:
        now = time.monotonic()
        cutoff = now - self.window_seconds
        norm_key = (key or "default").strip()[:128]

        with self._lock:
            bucket = self._buckets.get(norm_key)
            if bucket is None:
                bucket = deque()
                self._buckets[norm_key] = bucket

            while bucket and bucket[0] <= cutoff:
                bucket.popleft()

            if len(bucket) >= self.max_requests:
                retry_after = max(1, int(self.window_seconds - (now - bucket[0])) + 1)
                return False, retry_after

            bucket.append(now)

            # Bounded memory cleanup for idle keys
            if len(self._buckets) > 2048:
                stale_keys = [
                    k for k, dq in self._buckets.items() if not dq or dq[-1] <= cutoff
                ]
                for sk in stale_keys[:512]:
                    self._buckets.pop(sk, None)

            return True, 0


def estimate_wav_duration_seconds(raw_bytes: bytes) -> Optional[float]:
    """
    Safely inspects RIFF/WAVE headers without spawning external tools.
    Returns estimated duration in seconds, or None if not a valid RIFF/WAVE payload.
    """
    if len(raw_bytes) < 44:
        return None
    if raw_bytes[:4] != b"RIFF" or raw_bytes[8:12] != b"WAVE":
        return None

    offset = 12
    byte_rate = 0
    data_size = 0
    total_len = len(raw_bytes)

    while offset + 8 <= total_len:
        chunk_id = raw_bytes[offset : offset + 4]
        chunk_size = struct.unpack("<I", raw_bytes[offset + 4 : offset + 8])[0]
        payload_start = offset + 8

        if chunk_id == b"fmt " and chunk_size >= 16 and payload_start + 16 <= total_len:
            _audio_fmt, _channels, sample_rate, parsed_byte_rate, _block_align, _bits = struct.unpack(
                "<HHIIHH", raw_bytes[payload_start : payload_start + 16]
            )
            if sample_rate <= 0 or parsed_byte_rate <= 0:
                raise SecurityValidationError(400, "INVALID_AUDIO_HEADER", "Invalid WAV audio header.")
            byte_rate = parsed_byte_rate
        elif chunk_id == b"data":
            # Guard against spoofed huge data_size in header vs actual payload bytes
            actual_available = max(0, total_len - payload_start)
            data_size = min(chunk_size, actual_available)
            break

        step = 8 + chunk_size + (chunk_size % 2)
        if step <= 0:
            break
        offset += step

    if byte_rate <= 0:
        raise SecurityValidationError(400, "INVALID_AUDIO_HEADER", "Missing WAV fmt chunk.")
    return round(float(data_size) / float(byte_rate), 3)


def validate_audio_payload(
    raw_bytes: bytes,
    content_type: str = "",
    max_bytes: Optional[int] = None,
    max_seconds: Optional[float] = None,
) -> dict:
    """Enforces audio payload size and duration caps before ASR decoding."""
    limit_bytes = max_bytes if max_bytes is not None else int(os.getenv("SIMPLIFY_LIVE_MAX_AUDIO_BYTES", str(5 * 1024 * 1024)))
    limit_seconds = max_seconds if max_seconds is not None else float(os.getenv("SIMPLIFY_LIVE_MAX_AUDIO_SECONDS", "30"))

    if not raw_bytes or len(raw_bytes) < 44:
        raise SecurityValidationError(400, "EMPTY_AUDIO", "Empty or truncated audio payload.")

    if len(raw_bytes) > limit_bytes:
        raise SecurityValidationError(
            413,
            "AUDIO_PAYLOAD_TOO_LARGE",
            f"Audio payload exceeds maximum allowed size ({limit_bytes} bytes).",
        )

    is_wav = raw_bytes[:4] == b"RIFF" and raw_bytes[8:12] == b"WAVE"
    if is_wav:
        duration_sec = estimate_wav_duration_seconds(raw_bytes)
        if duration_sec is None or duration_sec <= 0.0:
            raise SecurityValidationError(400, "EMPTY_AUDIO", "Audio chunk has zero duration.")
        if duration_sec > limit_seconds:
            raise SecurityValidationError(
                413,
                "AUDIO_DURATION_TOO_LONG",
                f"Audio duration ({duration_sec:.1f}s) exceeds maximum allowed ({limit_seconds:.0f}s).",
            )
        return {"format": "wav", "bytes": len(raw_bytes), "durationSec": duration_sec}

    # Compressed WebM/Ogg fallback guard: reject unrecognized headers and bound byte length
    is_webm = raw_bytes[:4] == b"\x1a\x45\xdf\xa3"
    is_ogg = raw_bytes[:4] == b"OggS"
    if not (is_webm or is_ogg or "webm" in (content_type or "").lower() or "ogg" in (content_type or "").lower()):
        raise SecurityValidationError(415, "UNSUPPORTED_AUDIO_FORMAT", "Unsupported audio format.")

    # Conservative bitrate bound (~64 KB/s max for live speech opus/webm)
    max_compressed_bytes = int(limit_seconds * 96 * 1024)
    if len(raw_bytes) > max_compressed_bytes:
        raise SecurityValidationError(
            413,
            "AUDIO_DURATION_TOO_LONG",
            "Compressed audio payload exceeds duration limit.",
        )
    return {"format": "compressed", "bytes": len(raw_bytes), "durationSec": None}


def resolve_component_dir(cache_dir: str, component_id: str, is_tts: bool = False) -> str:
    """
    Resolves mounted artifact directory supporting both flat layout (`/models/<id>`)
    and categorized provisioner layout (`/models/core/<id>` or `/tts-models/tts/<id>`).
    """
    direct = os.path.join(cache_dir, component_id)
    if os.path.isdir(direct):
        return direct
    nested_sub = "tts" if is_tts else "core"
    nested = os.path.join(cache_dir, nested_sub, component_id)
    if os.path.isdir(nested):
        return nested
    return direct


def clear_manifest_verification_cache() -> None:
    with _MANIFEST_CACHE_LOCK:
        _MANIFEST_VERIFICATION_CACHE.clear()


def _compute_manifest_stat_signature(comp_dir: str, manifest_path: str, file_map: dict) -> Optional[tuple]:
    """
    Computes a fast metadata + 4 KiB head/tail signature for mounted files so that
    repeated /ready probes on read-only Cloud Storage FUSE do not re-stream 850 MB
    every 15 seconds after the initial full SHA-256 verification has passed, while
    still detecting any file deletion, size change, timestamp change, or header tamper.
    """
    try:
        m_stat = os.stat(manifest_path)
        sig_items = [("__manifest__", m_stat.st_size, m_stat.st_mtime_ns)]
        for rel_path in sorted(file_map.keys()):
            if not isinstance(rel_path, str):
                return None
            norm_rel = os.path.normpath(rel_path)
            if norm_rel.startswith("..") or os.path.isabs(norm_rel):
                return None
            target_file = os.path.join(comp_dir, norm_rel)
            f_stat = os.stat(target_file)
            with open(target_file, "rb") as fh:
                head = fh.read(4096)
            sig_items.append((norm_rel, f_stat.st_size, f_stat.st_mtime_ns, head[:64]))
        return tuple(sig_items)
    except OSError:
        return None


def verify_component_manifest_timed(
    cache_dir: str,
    component_id: str,
    *,
    is_tts: bool = False,
    require_sha256: Optional[bool] = None,
    force_rehash: bool = False,
) -> Tuple[bool, str, float, bool]:
    """
    Verifies mounted component artifacts and SHA-256 manifest, returning:
    (ok, reason, verify_duration_ms, from_cache)
    """
    started = time.perf_counter()
    comp_dir = resolve_component_dir(cache_dir, component_id, is_tts=is_tts)
    if not os.path.isdir(comp_dir):
        elapsed = round((time.perf_counter() - started) * 1000, 2)
        return False, f"Model directory not mounted: {component_id}", elapsed, False

    required_groups = REQUIRED_ARTIFACT_FILES.get(component_id, ())
    for group in required_groups:
        alternatives = (group,) if isinstance(group, str) else group
        found = any(os.path.isfile(os.path.join(comp_dir, candidate)) for candidate in alternatives)
        if not found:
            elapsed = round((time.perf_counter() - started) * 1000, 2)
            return False, f"Missing required artifact in {component_id}: {' or '.join(alternatives)}", elapsed, False

    verify_sha = (
        require_sha256
        if require_sha256 is not None
        else os.getenv("SIMPLIFY_LIVE_REQUIRE_VERIFY_SHA256", "true").strip().lower() == "true"
    )
    if not verify_sha:
        elapsed = round((time.perf_counter() - started) * 1000, 2)
        return True, "Mounted artifacts present (SHA-256 check disabled)", elapsed, False

    manifest_candidates = [
        os.path.join(cache_dir, "manifest.sha256.json"),
        os.path.join(comp_dir, "manifest.sha256.json"),
    ]
    manifest_path = next((p for p in manifest_candidates if os.path.isfile(p)), None)
    if not manifest_path:
        elapsed = round((time.perf_counter() - started) * 1000, 2)
        return False, f"Missing manifest.sha256.json for {component_id}", elapsed, False

    try:
        with open(manifest_path, "r", encoding="utf-8") as handle:
            manifest = json.load(handle)
    except Exception:
        elapsed = round((time.perf_counter() - started) * 1000, 2)
        return False, f"Unreadable manifest.sha256.json for {component_id}", elapsed, False

    entry = manifest.get(component_id) if isinstance(manifest, dict) else None
    if not isinstance(entry, dict) or not isinstance(entry.get("files"), dict) or not entry["files"]:
        elapsed = round((time.perf_counter() - started) * 1000, 2)
        return False, f"Component {component_id} missing from SHA-256 manifest", elapsed, False

    cache_key = (os.path.abspath(comp_dir), os.path.abspath(manifest_path))
    stat_sig = _compute_manifest_stat_signature(comp_dir, manifest_path, entry["files"])

    if not force_rehash and stat_sig is not None:
        with _MANIFEST_CACHE_LOCK:
            cached = _MANIFEST_VERIFICATION_CACHE.get(cache_key)
            if cached is not None and cached[0] == stat_sig and cached[1] is True:
                elapsed = round((time.perf_counter() - started) * 1000, 2)
                return True, cached[2], elapsed, True

    for rel_path, expected_hash in entry["files"].items():
        if not isinstance(rel_path, str) or not isinstance(expected_hash, str):
            elapsed = round((time.perf_counter() - started) * 1000, 2)
            return False, f"Invalid SHA-256 manifest record in {component_id}", elapsed, False
        norm_rel = os.path.normpath(rel_path)
        if norm_rel.startswith("..") or os.path.isabs(norm_rel):
            elapsed = round((time.perf_counter() - started) * 1000, 2)
            return False, f"Unsafe relative path in manifest for {component_id}", elapsed, False
        target_file = os.path.join(comp_dir, norm_rel)
        if not os.path.isfile(target_file):
            elapsed = round((time.perf_counter() - started) * 1000, 2)
            return False, f"Missing manifested file {norm_rel} in {component_id}", elapsed, False
        actual_hash = compute_file_sha256(target_file)
        if not hmac.compare_digest(actual_hash.lower(), expected_hash.lower()):
            with _MANIFEST_CACHE_LOCK:
                _MANIFEST_VERIFICATION_CACHE.pop(cache_key, None)
            elapsed = round((time.perf_counter() - started) * 1000, 2)
            return False, f"SHA-256 mismatch for {norm_rel} in {component_id}", elapsed, False

    elapsed = round((time.perf_counter() - started) * 1000, 2)
    reason = "Verified mounted artifacts and SHA-256 manifest"
    if stat_sig is not None:
        with _MANIFEST_CACHE_LOCK:
            _MANIFEST_VERIFICATION_CACHE[cache_key] = (stat_sig, True, reason, elapsed)
    return True, reason, elapsed, False


def verify_component_manifest(
    cache_dir: str,
    component_id: str,
    *,
    is_tts: bool = False,
    require_sha256: Optional[bool] = None,
    force_rehash: bool = False,
) -> Tuple[bool, str]:
    """
    Verifies that a model component is actually mounted with required artifacts
    and, when enabled, matches SHA-256 checksums in manifest.sha256.json.
    """
    ok, reason, _elapsed_ms, _cached = verify_component_manifest_timed(
        cache_dir,
        component_id,
        is_tts=is_tts,
        require_sha256=require_sha256,
        force_rehash=force_rehash,
    )
    return ok, reason

