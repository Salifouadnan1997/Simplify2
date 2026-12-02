"""Unit tests for Simplify Live internal security, rate limiting, audio bounds, SHA-256 manifests, and LRU cleanup."""

from __future__ import annotations

import hashlib
import json
import os
import struct
import sys
import tempfile
import unittest

SERVICE_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if SERVICE_ROOT not in sys.path:
    sys.path.insert(0, SERVICE_ROOT)

from app.registry import LRURuntimeManager
from app.security import (
    SecurityValidationError,
    SlidingWindowRateLimiter,
    build_internal_service_headers,
    clear_manifest_verification_cache,
    clear_oidc_token_cache,
    estimate_wav_duration_seconds,
    sanitize_error_detail,
    sanitize_log_message,
    validate_audio_payload,
    verify_component_manifest,
    verify_component_manifest_timed,
    verify_internal_secret,
)
from http.server import BaseHTTPRequestHandler, HTTPServer
import threading


def _make_pcm_wav(duration_sec: float, sample_rate: int = 16000) -> bytes:
    num_samples = max(1, int(duration_sec * sample_rate))
    data_size = num_samples * 2
    byte_rate = sample_rate * 2
    header = struct.pack(
        "<4sI4s4sIHHIIHH4sI",
        b"RIFF",
        36 + data_size,
        b"WAVE",
        b"fmt ",
        16,
        1,
        1,
        sample_rate,
        byte_rate,
        2,
        16,
        b"data",
        data_size,
    )
    return header + (b"\x00\x00" * num_samples)


class TestSecurityAndReadiness(unittest.TestCase):
    def setUp(self) -> None:
        self._old_secret = os.environ.get("SIMPLIFY_LIVE_INTERNAL_SECRET")
        self._old_req = os.environ.get("SIMPLIFY_LIVE_REQUIRE_INTERNAL_SECRET")
        self._old_sha = os.environ.get("SIMPLIFY_LIVE_REQUIRE_VERIFY_SHA256")
        self._old_oidc = os.environ.get("SIMPLIFY_LIVE_CLOUD_RUN_OIDC")
        self._old_meta = os.environ.get("SIMPLIFY_LIVE_METADATA_IDENTITY_URL")
        clear_oidc_token_cache()
        clear_manifest_verification_cache()

    def tearDown(self) -> None:
        if self._old_secret is None:
            os.environ.pop("SIMPLIFY_LIVE_INTERNAL_SECRET", None)
        else:
            os.environ["SIMPLIFY_LIVE_INTERNAL_SECRET"] = self._old_secret
        if self._old_req is None:
            os.environ.pop("SIMPLIFY_LIVE_REQUIRE_INTERNAL_SECRET", None)
        else:
            os.environ["SIMPLIFY_LIVE_REQUIRE_INTERNAL_SECRET"] = self._old_req
        if self._old_sha is None:
            os.environ.pop("SIMPLIFY_LIVE_REQUIRE_VERIFY_SHA256", None)
        else:
            os.environ["SIMPLIFY_LIVE_REQUIRE_VERIFY_SHA256"] = self._old_sha
        if self._old_oidc is None:
            os.environ.pop("SIMPLIFY_LIVE_CLOUD_RUN_OIDC", None)
        else:
            os.environ["SIMPLIFY_LIVE_CLOUD_RUN_OIDC"] = self._old_oidc
        if self._old_meta is None:
            os.environ.pop("SIMPLIFY_LIVE_METADATA_IDENTITY_URL", None)
        else:
            os.environ["SIMPLIFY_LIVE_METADATA_IDENTITY_URL"] = self._old_meta
        clear_oidc_token_cache()
        clear_manifest_verification_cache()

    def test_verify_internal_secret_fail_closed(self) -> None:
        os.environ["SIMPLIFY_LIVE_REQUIRE_INTERNAL_SECRET"] = "true"
        os.environ.pop("SIMPLIFY_LIVE_INTERNAL_SECRET", None)
        with self.assertRaises(SecurityValidationError) as ctx:
            verify_internal_secret("any-secret")
        self.assertEqual(ctx.exception.status_code, 503)
        self.assertEqual(ctx.exception.error_code, "INTERNAL_SECRET_NOT_CONFIGURED")

        os.environ["SIMPLIFY_LIVE_INTERNAL_SECRET"] = "super_strong_internal_test_secret_123456"
        verify_internal_secret("super_strong_internal_test_secret_123456")
        verify_internal_secret(None, "Bearer super_strong_internal_test_secret_123456")

        with self.assertRaises(SecurityValidationError) as wrong_ctx:
            verify_internal_secret("wrong-secret")
        self.assertEqual(wrong_ctx.exception.status_code, 401)
        self.assertEqual(wrong_ctx.exception.error_code, "UNAUTHORIZED_INTERNAL_CALL")

    def test_cloud_run_oidc_service_to_service_headers_and_cache(self) -> None:
        meta_calls = {"count": 0, "last_audience": ""}

        class _MockMetadataHandler(BaseHTTPRequestHandler):
            def do_GET(self) -> None:
                if self.headers.get("Metadata-Flavor") != "Google":
                    self.send_response(403)
                    self.end_headers()
                    return
                meta_calls["count"] += 1
                meta_calls["last_audience"] = self.path
                self.send_response(200)
                self.send_header("Content-Type", "text/plain")
                self.end_headers()
                self.wfile.write(b"eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.mock_oidc_payload.sig")

            def log_message(self, format: str, *args: object) -> None:
                return

        server = HTTPServer(("127.0.0.1", 0), _MockMetadataHandler)
        port = server.server_port
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            os.environ["SIMPLIFY_LIVE_INTERNAL_SECRET"] = "secret_shared_internal_32chars_ok"
            os.environ["SIMPLIFY_LIVE_METADATA_IDENTITY_URL"] = f"http://127.0.0.1:{port}/identity"
            target_run_url = "https://simplify-live-tts-isolated-staging-abc123-ew.a.run.app/v1/tts"

            headers1 = build_internal_service_headers(target_run_url, session_id="sess_99")
            self.assertEqual(headers1.get("X-Simplify-Internal-Secret"), "secret_shared_internal_32chars_ok")
            self.assertEqual(
                headers1.get("Authorization"),
                "Bearer eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.mock_oidc_payload.sig",
            )
            self.assertEqual(meta_calls["count"], 1)
            self.assertIn(
                "audience=https%3A%2F%2Fsimplify-live-tts-isolated-staging-abc123-ew.a.run.app",
                meta_calls["last_audience"],
            )

            # Second call hits TTL cache without querying Metadata Server again
            headers2 = build_internal_service_headers(target_run_url)
            self.assertEqual(headers2.get("Authorization"), headers1.get("Authorization"))
            self.assertEqual(meta_calls["count"], 1)
        finally:
            server.shutdown()
            server.server_close()

    def test_sliding_window_rate_limiter(self) -> None:
        limiter = SlidingWindowRateLimiter(max_requests=3, window_seconds=30.0)
        for _ in range(3):
            allowed, retry = limiter.check_and_consume("sess_1")
            self.assertTrue(allowed)
            self.assertEqual(retry, 0)
        allowed, retry = limiter.check_and_consume("sess_1")
        self.assertFalse(allowed)
        self.assertGreaterEqual(retry, 1)

        other_allowed, _ = limiter.check_and_consume("sess_2")
        self.assertTrue(other_allowed)

    def test_audio_payload_size_and_duration_guards(self) -> None:
        ok_wav = _make_pcm_wav(1.5)
        self.assertAlmostEqual(estimate_wav_duration_seconds(ok_wav) or 0.0, 1.5, places=1)
        meta = validate_audio_payload(ok_wav, "audio/wav", max_bytes=1024 * 1024, max_seconds=5.0)
        self.assertEqual(meta["format"], "wav")

        long_wav = _make_pcm_wav(6.5)
        with self.assertRaises(SecurityValidationError) as dur_ctx:
            validate_audio_payload(long_wav, "audio/wav", max_bytes=5 * 1024 * 1024, max_seconds=5.0)
        self.assertEqual(dur_ctx.exception.error_code, "AUDIO_DURATION_TOO_LONG")

        with self.assertRaises(SecurityValidationError) as size_ctx:
            validate_audio_payload(ok_wav, "audio/wav", max_bytes=200, max_seconds=10.0)
        self.assertEqual(size_ctx.exception.error_code, "AUDIO_PAYLOAD_TOO_LARGE")

        with self.assertRaises(SecurityValidationError) as fmt_ctx:
            validate_audio_payload(b"NOT_AUDIO_FORMAT" * 10, "application/octet-stream")
        self.assertEqual(fmt_ctx.exception.error_code, "UNSUPPORTED_AUDIO_FORMAT")

    def test_sanitize_log_and_error_redaction(self) -> None:
        os.environ["SIMPLIFY_LIVE_INTERNAL_SECRET"] = "my_top_secret_value_999"
        raw = "Failed call with Authorization: Bearer eyJhbGciOi.12345 and x-simplify-internal-secret=my_top_secret_value_999\ntrace line 2"
        clean_log = sanitize_log_message(raw, extra_secrets=["guest_secret_abc123"])
        self.assertNotIn("my_top_secret_value_999", clean_log)
        self.assertNotIn("eyJhbGciOi", clean_log)
        self.assertIn("[REDACTED]", clean_log)

        clean_err = sanitize_error_detail(raw)
        self.assertNotIn("trace line 2", clean_err)
        self.assertNotIn("my_top_secret_value_999", clean_err)

    def test_verify_component_manifest_sha256(self) -> None:
        os.environ["SIMPLIFY_LIVE_REQUIRE_VERIFY_SHA256"] = "true"
        with tempfile.TemporaryDirectory() as tmpdir:
            ok_missing, msg_missing = verify_component_manifest(tmpdir, "whisper-ct2-small")
            self.assertFalse(ok_missing)
            self.assertIn("not mounted", msg_missing)

            comp_dir = os.path.join(tmpdir, "whisper-ct2-small")
            os.makedirs(comp_dir, exist_ok=True)
            files = {
                "model.bin": b"ct2-int8-binary-payload",
                "config.json": b'{"model_type":"whisper"}',
                "tokenizer.json": b'{"version":"1.0"}',
            }
            manifest_files = {}
            for name, content in files.items():
                path = os.path.join(comp_dir, name)
                with open(path, "wb") as handle:
                    handle.write(content)
                manifest_files[name] = hashlib.sha256(content).hexdigest()

            manifest_path = os.path.join(tmpdir, "manifest.sha256.json")
            with open(manifest_path, "w", encoding="utf-8") as handle:
                json.dump({"whisper-ct2-small": {"files": manifest_files}}, handle)

            ok_valid, _, _ms1, from_cache1 = verify_component_manifest_timed(tmpdir, "whisper-ct2-small")
            self.assertTrue(ok_valid)
            self.assertFalse(from_cache1)

            # Second call on unchanged files should return from stat-signature cache
            ok_cached, _, _ms2, from_cache2 = verify_component_manifest_timed(tmpdir, "whisper-ct2-small")
            self.assertTrue(ok_cached)
            self.assertTrue(from_cache2)

            # Tamper with artifact to verify SHA-256 detection invalidates cache and fails closed
            with open(os.path.join(comp_dir, "model.bin"), "wb") as handle:
                handle.write(b"tampered-bytes")
            ok_tampered, msg_tampered = verify_component_manifest(tmpdir, "whisper-ct2-small")
            self.assertFalse(ok_tampered)
            self.assertIn("SHA-256 mismatch", msg_tampered)

    def test_lru_explicit_unload_and_clear(self) -> None:
        events: list[str] = []
        lru = LRURuntimeManager(max_loaded=2)
        lru.put("asr", object(), unloader=lambda _: events.append("unloaded_asr"))
        lru.put("mt", object(), unloader=lambda _: events.append("unloaded_mt"))
        self.assertTrue(lru.unload("asr"))
        self.assertFalse(lru.unload("asr"))
        self.assertEqual(events, ["unloaded_asr"])
        lru.clear()
        self.assertEqual(events, ["unloaded_asr", "unloaded_mt"])
        self.assertEqual(lru.keys(), [])

    def test_core_to_tts_private_routing_dual_auth_enforcement(self) -> None:
        expected_oidc = "eyJhbGciOiJSUzI1NiJ9.tts_internal_oidc.sig"
        expected_secret = "internal_secret_32_bytes_minimum_xyz"

        class _MockMetadataAndTtsHandler(BaseHTTPRequestHandler):
            def do_GET(self) -> None:
                if self.path.startswith("/identity"):
                    if self.headers.get("Metadata-Flavor") != "Google":
                        self.send_response(403)
                        self.end_headers()
                        return
                    self.send_response(200)
                    self.send_header("Content-Type", "text/plain")
                    self.end_headers()
                    self.wfile.write(expected_oidc.encode("utf-8"))
                    return

                if self.path == "/v1/auth-check":
                    # Cloud Run IAM gate: require OIDC Bearer token
                    if self.headers.get("Authorization") != f"Bearer {expected_oidc}":
                        self.send_response(403)
                        self.end_headers()
                        self.wfile.write(b'{"error":"IAM_OIDC_REJECTED"}')
                        return
                    # Application secret gate: require X-Simplify-Internal-Secret
                    if self.headers.get("X-Simplify-Internal-Secret") != expected_secret:
                        self.send_response(401)
                        self.end_headers()
                        self.wfile.write(b'{"error":"SECRET_REJECTED"}')
                        return
                    self.send_response(200)
                    self.send_header("Content-Type", "application/json")
                    self.end_headers()
                    self.wfile.write(b'{"authenticated":true}')
                    return

                self.send_response(404)
                self.end_headers()

            def log_message(self, format: str, *args: object) -> None:
                return

        server = HTTPServer(("127.0.0.1", 0), _MockMetadataAndTtsHandler)
        port = server.server_port
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            os.environ["SIMPLIFY_LIVE_INTERNAL_SECRET"] = expected_secret
            os.environ["SIMPLIFY_LIVE_CLOUD_RUN_OIDC"] = "true"
            os.environ["SIMPLIFY_LIVE_METADATA_IDENTITY_URL"] = f"http://127.0.0.1:{port}/identity"
            tts_base_url = f"http://127.0.0.1:{port}"

            full_headers = build_internal_service_headers(tts_base_url)
            self.assertEqual(full_headers.get("Authorization"), f"Bearer {expected_oidc}")
            self.assertEqual(full_headers.get("X-Simplify-Internal-Secret"), expected_secret)

            import urllib.request
            import urllib.error

            # 1. OIDC only without secret -> 401
            req_no_secret = urllib.request.Request(
                f"{tts_base_url}/v1/auth-check",
                headers={"Authorization": f"Bearer {expected_oidc}"},
            )
            with self.assertRaises(urllib.error.HTTPError) as err1:
                urllib.request.urlopen(req_no_secret, timeout=2.0)
            self.assertEqual(err1.exception.code, 401)

            # 2. Secret only without OIDC -> 403
            req_no_oidc = urllib.request.Request(
                f"{tts_base_url}/v1/auth-check",
                headers={"X-Simplify-Internal-Secret": expected_secret},
            )
            with self.assertRaises(urllib.error.HTTPError) as err2:
                urllib.request.urlopen(req_no_oidc, timeout=2.0)
            self.assertEqual(err2.exception.code, 403)

            # 3. Both OIDC + Secret -> 200 OK
            req_both = urllib.request.Request(
                f"{tts_base_url}/v1/auth-check",
                headers=full_headers,
            )
            with urllib.request.urlopen(req_both, timeout=2.0) as resp:
                self.assertEqual(resp.status, 200)
        finally:
            server.shutdown()
            server.server_close()


if __name__ == "__main__":
    unittest.main()

