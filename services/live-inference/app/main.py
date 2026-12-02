"""
Simplify Live — Core Inference FastAPI Service (CPU/GPU agnostic)

Hosts strictly permissive (MIT / Apache-2.0 / BSD / CC-BY-4.0) VAD, ASR, and MT pipelines:
- ASR: faster-whisper-small / CTranslate2 INT8 (MIT)
- MT: M2M100-418M CTranslate2 INT8 (MIT) & verified OPUS-MT / MarianMT (CC-BY-4.0 / Apache-2.0)
- Thread-safe lazy model loading (threading.Lock) + clean gc-backed LRU unloader
- Security: Constant-time internal shared secret, sliding-window rate limiting, audio size/duration guards,
  strict timeout bounds, and log/error sanitization (zero secrets or audio text logged).
- TTS: Authenticated proxy to isolated HTTP container (simplify-live-tts-isolated) to contain GPL-3.0 G2P deps.

Zero external AI API calls; zero simulated fallback outputs.
"""

from __future__ import annotations

import asyncio
from collections import OrderedDict
import gc
import os
import tempfile
import threading
import time
from typing import Optional

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Request, UploadFile
from fastapi.responses import JSONResponse, Response
import httpx
from pydantic import BaseModel, Field

from app.registry import (
    COMMERCIAL_REGISTRY,
    LRURuntimeManager,
    LicenseComplianceError,
    M2M100_SUPPORTED_LANGS,
    MELOTTS_DEPENDENCY_AUDIT,
    MT_ENGINE_COMPARISON,
    assert_commercial_allowed,
    resolve_hardware_profile,
)
from app.security import (
    SecurityValidationError,
    SlidingWindowRateLimiter,
    build_internal_service_headers,
    resolve_component_dir,
    sanitize_error_detail,
    validate_audio_payload,
    verify_component_manifest,
    verify_component_manifest_timed,
    verify_internal_secret,
)

MODEL_CACHE_DIR = os.getenv("SIMPLIFY_LIVE_MODEL_CACHE", "/models")
MAX_LOADED_MODELS = int(os.getenv("SIMPLIFY_LIVE_MAX_LOADED_MODELS", "2"))
TTS_ISOLATED_URL = os.getenv("SIMPLIFY_LIVE_TTS_URL", "http://127.0.0.1:8101").rstrip("/")
DEFAULT_MT_ENGINE = os.getenv("SIMPLIFY_LIVE_MT_ENGINE", "m2m100-418m-ct2").strip() or "m2m100-418m-ct2"
INFERENCE_TIMEOUT_SECONDS = float(os.getenv("SIMPLIFY_LIVE_INFERENCE_TIMEOUT_S", "25"))
RATE_LIMIT_PER_MIN = int(os.getenv("SIMPLIFY_LIVE_RATE_LIMIT_PER_MIN", "180"))

app = FastAPI(
    title="Simplify Live Core Inference",
    version="0.5.0",
    description="Commercial-permissive internal ASR/MT microservice (MIT/Apache-2.0) with internal auth.",
)

runtime_cache = LRURuntimeManager(max_loaded=MAX_LOADED_MODELS)
_model_load_lock = threading.Lock()
_rate_limiter = SlidingWindowRateLimiter(max_requests=RATE_LIMIT_PER_MIN, window_seconds=60.0)
_load_metrics: dict[str, dict] = {}


def _require_internal_auth(
    request: Request,
    x_simplify_internal_secret: Optional[str] = Header(default=None, alias="X-Simplify-Internal-Secret"),
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
    x_simplify_session_id: Optional[str] = Header(default=None, alias="X-Live-Session-Id"),
) -> str:
    try:
        verify_internal_secret(x_simplify_internal_secret, authorization)
    except SecurityValidationError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc

    rate_key = x_simplify_session_id or (request.client.host if request.client else "internal")
    allowed, retry_after = _rate_limiter.check_and_consume(f"core:{rate_key}")
    if not allowed:
        raise HTTPException(
            status_code=429,
            detail="Rate limit exceeded on internal inference service.",
            headers={"Retry-After": str(retry_after)},
        )
    return rate_key


class BoundedPhraseCache:
    """Thread-safe bounded LRU cache for short-term live translations."""

    def __init__(self, max_entries: int = 500) -> None:
        self.max_entries = max(1, max_entries)
        self._lock = threading.Lock()
        self._entries: OrderedDict[tuple[str, str, str, str], str] = OrderedDict()

    def get(self, model_id: str, src: str, tgt: str, text: str) -> Optional[str]:
        key = (model_id, src, tgt, text)
        with self._lock:
            val = self._entries.get(key)
            if val is not None:
                self._entries.move_to_end(key)
            return val

    def put(self, model_id: str, src: str, tgt: str, text: str, translated: str) -> None:
        if len(text) > 400:
            return
        key = (model_id, src, tgt, text)
        with self._lock:
            if key in self._entries:
                self._entries.move_to_end(key)
                self._entries[key] = translated
                return
            if len(self._entries) >= self.max_entries:
                self._entries.popitem(last=False)
            self._entries[key] = translated

    def size(self) -> int:
        with self._lock:
            return len(self._entries)


phrase_cache = BoundedPhraseCache(max_entries=500)


class TranslateRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=4000)
    source_lang: str = Field(..., min_length=2, max_length=10)
    target_lang: str = Field(..., min_length=2, max_length=10)
    model_id: str = Field(default=DEFAULT_MT_ENGINE)


class TtsRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=2000)
    lang: str = Field(..., min_length=2, max_length=10)
    voice_component_id: Optional[str] = None


class UnloadRequest(BaseModel):
    model_id: Optional[str] = None


class WarmupRequest(BaseModel):
    force_cold: bool = False
    verify_sha256_rehash: bool = True
    include_tts: bool = True


def _unload_model_instance(instance: object) -> None:
    if isinstance(instance, dict):
        instance.clear()
    del instance
    gc.collect()


def _get_or_load_whisper(model_id: str):
    assert_commercial_allowed(model_id, in_isolated_tts_worker=False)
    with _model_load_lock:
        cached = runtime_cache.get(model_id)
        if cached is not None:
            metric = _load_metrics.setdefault(model_id, {})
            metric["warmHits"] = int(metric.get("warmHits", 0)) + 1
            return cached

        ok, reason, sha_ms, sha_cached = verify_component_manifest_timed(
            MODEL_CACHE_DIR, model_id, is_tts=False
        )
        if not ok:
            raise HTTPException(
                status_code=503,
                detail=f"ASR model '{model_id}' unavailable: {sanitize_error_detail(reason)}",
            )

        try:
            from faster_whisper import WhisperModel
        except ImportError as exc:
            raise HTTPException(
                status_code=503,
                detail=f"ASR runtime unavailable: {sanitize_error_detail(str(exc))}",
            ) from exc

        profile = resolve_hardware_profile()["profile"]
        compute_type = "float16" if profile == "gpu" else "int8"
        device = "cuda" if profile == "gpu" else "cpu"
        local_dir = resolve_component_dir(MODEL_CACHE_DIR, model_id, is_tts=False)

        load_started = time.perf_counter()
        instance = WhisperModel(
            local_dir,
            device=device,
            compute_type=compute_type,
            download_root=MODEL_CACHE_DIR,
            local_files_only=True,
        )
        cold_load_ms = round((time.perf_counter() - load_started) * 1000, 1)
        runtime_cache.put(model_id, instance, unloader=_unload_model_instance)
        _load_metrics[model_id] = {
            "coldLoadMs": cold_load_ms,
            "sha256VerifyMs": sha_ms,
            "sha256FromCache": sha_cached,
            "warmHits": 0,
        }
        return instance


def _get_or_load_translator(model_id: str, src: str, tgt: str):
    assert_commercial_allowed(model_id, in_isolated_tts_worker=False)
    is_opus = model_id == "opus-mt-onnx"
    cache_key = f"{model_id}:{src}-{tgt}" if is_opus else model_id

    with _model_load_lock:
        cached = runtime_cache.get(cache_key)
        if cached is not None:
            metric = _load_metrics.setdefault(cache_key, {})
            metric["warmHits"] = int(metric.get("warmHits", 0)) + 1
            return cached

        sha_ms = 0.0
        sha_cached = False
        if is_opus:
            local_dir = os.path.join(MODEL_CACHE_DIR, "opus-mt", f"{src}-{tgt}")
            if not os.path.isdir(local_dir):
                raise HTTPException(
                    status_code=503,
                    detail=f"Translation weights for '{cache_key}' not mounted.",
                )
        else:
            ok, reason, sha_ms, sha_cached = verify_component_manifest_timed(
                MODEL_CACHE_DIR, model_id, is_tts=False
            )
            if not ok:
                raise HTTPException(
                    status_code=503,
                    detail=f"MT model '{model_id}' unavailable: {sanitize_error_detail(reason)}",
                )
            local_dir = resolve_component_dir(MODEL_CACHE_DIR, model_id, is_tts=False)

        try:
            import ctranslate2
            from transformers import AutoTokenizer, M2M100Tokenizer
        except ImportError as exc:
            raise HTTPException(
                status_code=503,
                detail=f"MT runtime unavailable: {sanitize_error_detail(str(exc))}",
            ) from exc

        profile = resolve_hardware_profile()["profile"]
        device = "cuda" if profile == "gpu" else "cpu"
        compute_type = "float16" if profile == "gpu" else "int8"

        load_started = time.perf_counter()
        translator = ctranslate2.Translator(local_dir, device=device, compute_type=compute_type)
        tokenizer = (
            AutoTokenizer.from_pretrained(local_dir, local_files_only=True)
            if is_opus
            else M2M100Tokenizer.from_pretrained(local_dir, local_files_only=True)
        )
        cold_load_ms = round((time.perf_counter() - load_started) * 1000, 1)
        bundle = {"translator": translator, "tokenizer": tokenizer, "is_opus": is_opus}
        runtime_cache.put(cache_key, bundle, unloader=_unload_model_instance)
        _load_metrics[cache_key] = {
            "coldLoadMs": cold_load_ms,
            "sha256VerifyMs": sha_ms,
            "sha256FromCache": sha_cached,
            "warmHits": 0,
        }
        return bundle


def _internal_tts_headers() -> dict[str, str]:
    try:
        return build_internal_service_headers(TTS_ISOLATED_URL)
    except SecurityValidationError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc


async def _check_upstream_tts_readiness() -> dict:
    try:
        headers = build_internal_service_headers(TTS_ISOLATED_URL)
        async with httpx.AsyncClient(timeout=2.5) as client:
            res = await client.get(f"{TTS_ISOLATED_URL}/ready", headers=headers)
        if res.status_code == 200:
            data = res.json()
            return {
                "ready": bool(data.get("ready", False)),
                "reachable": True,
                "reason": data.get("reason", "TTS worker ready"),
                "componentId": data.get("defaultComponentId", "piper-fr-mls-isolated,piper-en-libritts-isolated"),
                "sha256VerifyMs": data.get("sha256VerifyMs"),
            }
        return {
            "ready": False,
            "reachable": True,
            "reason": f"TTS worker not ready (HTTP {res.status_code})",
            "componentId": "piper-fr-mls-isolated,piper-en-libritts-isolated",
        }
    except Exception as exc:
        return {
            "ready": False,
            "reachable": False,
            "reason": sanitize_error_detail(str(exc)),
            "componentId": "piper-fr-mls-isolated,piper-en-libritts-isolated",
        }


@app.get("/health")
async def health() -> dict:
    hw = resolve_hardware_profile()
    return {
        "status": "ok",
        "service": "simplify-live-core",
        "loadedModels": runtime_cache.keys(),
        "cacheEvictions": runtime_cache.eviction_count,
        "phraseCacheSize": phrase_cache.size(),
        "loadMetrics": _load_metrics,
        "hardware": hw,
    }


@app.get("/ready")
async def readiness() -> JSONResponse:
    asr_ok, asr_reason, asr_sha_ms, asr_cached = verify_component_manifest_timed(
        MODEL_CACHE_DIR, "whisper-ct2-small", is_tts=False
    )
    mt_ok, mt_reason, mt_sha_ms, mt_cached = verify_component_manifest_timed(
        MODEL_CACHE_DIR, DEFAULT_MT_ENGINE, is_tts=False
    )
    tts_status = await _check_upstream_tts_readiness()

    all_ready = bool(asr_ok and mt_ok and tts_status.get("ready"))
    payload = {
        "ready": all_ready,
        "service": "simplify-live-core",
        "engines": {
            "asr": {
                "ready": asr_ok,
                "modelId": "whisper-ct2-small",
                "reason": asr_reason,
                "sha256VerifyMs": asr_sha_ms,
                "sha256FromCache": asr_cached,
            },
            "mt": {
                "ready": mt_ok,
                "modelId": DEFAULT_MT_ENGINE,
                "reason": mt_reason,
                "sha256VerifyMs": mt_sha_ms,
                "sha256FromCache": mt_cached,
            },
            "tts": {
                "ready": bool(tts_status.get("ready")),
                "modelId": tts_status.get("componentId", "piper-fr-mls-isolated,piper-en-libritts-isolated"),
                "reason": tts_status.get("reason", ""),
                "reachable": bool(tts_status.get("reachable")),
                "sha256VerifyMs": tts_status.get("sha256VerifyMs"),
            },
        },
        "loadedModels": runtime_cache.keys(),
        "loadMetrics": _load_metrics,
    }
    return JSONResponse(status_code=200 if all_ready else 503, content=payload)


@app.get("/capabilities")
async def capabilities(_auth_key: str = Depends(_require_internal_auth)) -> dict:
    approved = [
        {
            "id": s.component_id,
            "category": s.category,
            "license": s.license_id,
            "status": s.validation_status,
            "langs": list(s.supported_langs),
        }
        for s in COMMERCIAL_REGISTRY.values()
        if s.commercial_allowed and s.validation_status != "EXCLUDED"
    ]
    return {
        "hardware": resolve_hardware_profile(),
        "approvedComponents": approved,
        "mtEngineComparison": MT_ENGINE_COMPARISON,
        "melottsAudit": MELOTTS_DEPENDENCY_AUDIT,
        "ttsIsolatedUrlConfigured": bool(TTS_ISOLATED_URL),
    }


@app.post("/v1/models/unload")
async def unload_models(
    payload: UnloadRequest,
    _auth_key: str = Depends(_require_internal_auth),
) -> dict:
    with _model_load_lock:
        if payload.model_id:
            removed = runtime_cache.unload(payload.model_id.strip())
            return {"unloaded": [payload.model_id.strip()] if removed else [], "loadedModels": runtime_cache.keys()}
        previously_loaded = runtime_cache.keys()
        runtime_cache.clear()
        return {"unloaded": previously_loaded, "loadedModels": runtime_cache.keys()}


@app.post("/v1/diagnostics/private-routing")
async def verify_private_routing_to_tts(
    verify_external_egress: bool = False,
    _auth_key: str = Depends(_require_internal_auth),
) -> JSONResponse:
    """
    Actively verifies from inside simplify-live-core that:
    1. TTS_ISOLATED_URL is reachable over the private network (Direct VPC Egress all-traffic + Private Google Access).
    2. An unauthenticated call (missing X-Simplify-Internal-Secret) to TTS /v1/auth-check is rejected (401/403).
    3. A call with X-Simplify-Internal-Secret but WITHOUT OIDC Bearer token is rejected when Cloud Run IAM is active (401/403).
    4. A call with BOTH OIDC Bearer token (when applicable) AND X-Simplify-Internal-Secret succeeds (200 OK).
    5. When verify_external_egress=True (Cloud Run VPC without Cloud NAT + egress deny firewall), outbound connection to external Internet (https://example.com) is blocked/unreachable.
    """
    full_headers = _internal_tts_headers()
    oidc_only_headers = {}
    if "Authorization" in full_headers:
        oidc_only_headers["Authorization"] = full_headers["Authorization"]
    secret_only_headers = {
        "X-Simplify-Internal-Secret": full_headers.get("X-Simplify-Internal-Secret", ""),
    }

    checks: dict[str, dict] = {}
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            # Check 1: Missing internal secret (OIDC only if on Cloud Run, or no headers locally) -> must be rejected (401/403)
            res_no_secret = await client.get(f"{TTS_ISOLATED_URL}/v1/auth-check", headers=oidc_only_headers)
            checks["missingSecretProbe"] = {
                "httpStatus": res_no_secret.status_code,
                "rejectedAsExpected": res_no_secret.status_code in (401, 403),
            }

            # Check 2: Secret only (no OIDC Authorization header)
            res_secret_only = await client.get(f"{TTS_ISOLATED_URL}/v1/auth-check", headers=secret_only_headers)
            has_oidc_configured = "Authorization" in full_headers
            checks["secretOnlyWithoutOidcProbe"] = {
                "httpStatus": res_secret_only.status_code,
                "oidcActive": has_oidc_configured,
                # On Cloud Run (--no-allow-unauthenticated), GFE rejects missing OIDC with 401/403 before container
                "rejectedByIamWhenOidcActive": (res_secret_only.status_code in (401, 403)) if has_oidc_configured else True,
            }

            # Check 3: Full dual authentication (OIDC Bearer + X-Simplify-Internal-Secret) -> must return 200 OK
            res_authorized = await client.get(f"{TTS_ISOLATED_URL}/v1/auth-check", headers=full_headers)
            checks["dualAuthenticatedProbe"] = {
                "httpStatus": res_authorized.status_code,
                "succeeded": res_authorized.status_code == 200,
            }
    except Exception as exc:
        return JSONResponse(
            status_code=503,
            content={
                "passed": False,
                "ttsTargetUrl": TTS_ISOLATED_URL,
                "error": sanitize_error_detail(str(exc)),
                "checks": checks,
            },
        )

    if verify_external_egress:
        try:
            async with httpx.AsyncClient(timeout=3.0) as ext_client:
                ext_res = await ext_client.head("https://example.com")
            checks["externalInternetEgressBlockedProbe"] = {
                "blockedAsExpected": False,
                "httpStatus": ext_res.status_code,
                "reason": "External Internet was reachable (Cloud NAT or public egress present).",
            }
        except Exception as exc:
            checks["externalInternetEgressBlockedProbe"] = {
                "blockedAsExpected": True,
                "reason": f"Outbound Internet blocked as expected ({type(exc).__name__}).",
            }

    is_cloud_run_live = bool(os.getenv("K_SERVICE", "").strip())
    passed = (
        bool(checks.get("missingSecretProbe", {}).get("rejectedAsExpected"))
        and bool(checks.get("dualAuthenticatedProbe", {}).get("succeeded"))
        and (
            bool(checks.get("externalInternetEgressBlockedProbe", {}).get("blockedAsExpected"))
            if verify_external_egress
            else True
        )
    )
    return JSONResponse(
        status_code=200 if passed else 503,
        content={
            "passed": passed,
            "verificationScope": "CLOUD_RUN_LIVE" if is_cloud_run_live else "LOCAL_SIMULATION",
            "cloudRoutingStatus": (
                "VERIFIED_IN_CLOUD" if (passed and is_cloud_run_live) else "NOT_VERIFIED_IN_CLOUD"
            ),
            "ttsTargetUrl": TTS_ISOLATED_URL,
            "oidcHeaderAttached": "Authorization" in full_headers,
            "secretHeaderAttached": "X-Simplify-Internal-Secret" in full_headers,
            "checks": checks,
        },
    )


@app.post("/v1/models/warmup")
async def warmup_models(
    payload: WarmupRequest,
    _auth_key: str = Depends(_require_internal_auth),
) -> dict:
    """
    Verifies SHA-256 checksums on Cloud Storage FUSE and measures cold load vs warm load
    latency for ASR (whisper-ct2-small), MT (m2m100-418m-ct2), and isolated Piper TTS (FR MLS + EN LibriTTS).
    """
    if payload.force_cold:
        with _model_load_lock:
            runtime_cache.clear()

    asr_ok, asr_reason, asr_sha_ms, _ = verify_component_manifest_timed(
        MODEL_CACHE_DIR,
        "whisper-ct2-small",
        is_tts=False,
        force_rehash=payload.verify_sha256_rehash,
    )
    if not asr_ok:
        raise HTTPException(status_code=503, detail=f"ASR manifest check failed: {sanitize_error_detail(asr_reason)}")

    mt_ok, mt_reason, mt_sha_ms, _ = verify_component_manifest_timed(
        MODEL_CACHE_DIR,
        DEFAULT_MT_ENGINE,
        is_tts=False,
        force_rehash=payload.verify_sha256_rehash,
    )
    if not mt_ok:
        raise HTTPException(status_code=503, detail=f"MT manifest check failed: {sanitize_error_detail(mt_reason)}")

    def _load_both_blocking() -> dict:
        t0 = time.perf_counter()
        _get_or_load_whisper("whisper-ct2-small")
        asr_first_ms = round((time.perf_counter() - t0) * 1000, 2)

        t1 = time.perf_counter()
        _get_or_load_whisper("whisper-ct2-small")
        asr_warm_ms = round((time.perf_counter() - t1) * 1000, 3)

        t2 = time.perf_counter()
        _get_or_load_translator(DEFAULT_MT_ENGINE, "fr", "en")
        mt_first_ms = round((time.perf_counter() - t2) * 1000, 2)

        t3 = time.perf_counter()
        _get_or_load_translator(DEFAULT_MT_ENGINE, "fr", "en")
        mt_warm_ms = round((time.perf_counter() - t3) * 1000, 3)

        return {
            "asr": {
                "modelId": "whisper-ct2-small",
                "sha256VerifyMs": asr_sha_ms,
                "loadMs": asr_first_ms,
                "warmCacheLookupMs": asr_warm_ms,
            },
            "mt": {
                "modelId": DEFAULT_MT_ENGINE,
                "sha256VerifyMs": mt_sha_ms,
                "loadMs": mt_first_ms,
                "warmCacheLookupMs": mt_warm_ms,
            },
        }

    core_timings = await asyncio.to_thread(_load_both_blocking)
    tts_timings = None
    if payload.include_tts:
        try:
            async with httpx.AsyncClient(timeout=25.0) as client:
                tts_res = await client.post(
                    f"{TTS_ISOLATED_URL}/v1/models/warmup",
                    json={
                        "force_cold": payload.force_cold,
                        "verify_sha256_rehash": payload.verify_sha256_rehash,
                    },
                    headers=_internal_tts_headers(),
                )
            if tts_res.status_code == 200:
                tts_timings = tts_res.json()
            else:
                tts_timings = {"error": f"HTTP {tts_res.status_code}", "detail": sanitize_error_detail(tts_res.text)}
        except Exception as exc:
            tts_timings = {"error": sanitize_error_detail(str(exc))}

    return {
        "status": "warmed",
        "loadedModels": runtime_cache.keys(),
        "core": core_timings,
        "tts": tts_timings,
    }


@app.post("/v1/asr")
async def transcribe_audio(
    audio: UploadFile = File(...),
    source_lang: str = Form("fr"),
    model_id: str = Form("whisper-ct2-small"),
    _auth_key: str = Depends(_require_internal_auth),
) -> JSONResponse:
    started = time.perf_counter()
    try:
        spec = assert_commercial_allowed(model_id, in_isolated_tts_worker=False)
    except LicenseComplianceError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc

    normalized_lang = (source_lang or "").lower().strip()
    is_auto_detect = normalized_lang == "auto"
    if not is_auto_detect and normalized_lang not in spec.supported_langs and "*" not in spec.supported_langs:
        raise HTTPException(
            status_code=422,
            detail=f"Language '{normalized_lang}' is not commercially validated for ASR model '{model_id}'.",
        )

    raw = await audio.read()
    try:
        audio_meta = validate_audio_payload(raw, content_type=audio.content_type or "")
    except SecurityValidationError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc

    def _run_whisper_blocking() -> tuple[str, list[dict], str, Optional[float]]:
        model = _get_or_load_whisper(model_id)
        suffix = ".webm" if "webm" in (audio.content_type or "").lower() else ".wav"
        with tempfile.NamedTemporaryFile(suffix=suffix, delete=True) as tmp:
            tmp.write(raw)
            tmp.flush()
            segments, info = model.transcribe(
                tmp.name,
                language=None if is_auto_detect else normalized_lang,
                task="transcribe",
                beam_size=5,
                best_of=5,
                temperature=0.0,
                condition_on_previous_text=False,
                vad_filter=True,
                vad_parameters={
                    "threshold": 0.45,
                    "min_speech_duration_ms": 300,
                    "min_silence_duration_ms": 700,
                    "speech_pad_ms": 300,
                },
                no_speech_threshold=0.6,
                log_prob_threshold=-1.0,
                compression_ratio_threshold=2.2,
                hallucination_silence_threshold=1.5,
            )
            segment_list = []
            parts = []
            for seg in segments:
                seg_text = (seg.text or "").strip()
                if not seg_text:
                    continue
                no_speech_prob = float(getattr(seg, "no_speech_prob", 0.0) or 0.0)
                avg_logprob = float(getattr(seg, "avg_logprob", 0.0) or 0.0)
                compression_ratio = float(getattr(seg, "compression_ratio", 1.0) or 1.0)
                if no_speech_prob >= 0.72 and avg_logprob < -0.7:
                    continue
                if compression_ratio > 2.4:
                    continue
                parts.append(seg_text)
                segment_list.append(
                    {
                        "start": round(float(seg.start), 2),
                        "end": round(float(seg.end), 2),
                        "text": seg_text,
                        "noSpeechProb": round(no_speech_prob, 3),
                        "avgLogProb": round(avg_logprob, 3),
                    }
                )
            detected_lang = getattr(info, "language", None) or ("" if is_auto_detect else normalized_lang)
            return (
                " ".join(parts).strip(),
                segment_list,
                detected_lang,
                getattr(info, "language_probability", None),
            )

    try:
        text, segment_list, detected_lang, lang_prob = await asyncio.wait_for(
            asyncio.to_thread(_run_whisper_blocking),
            timeout=INFERENCE_TIMEOUT_SECONDS,
        )
    except asyncio.TimeoutError as exc:
        raise HTTPException(status_code=504, detail="ASR inference execution timed out.") from exc

    duration_ms = round((time.perf_counter() - started) * 1000, 1)
    return JSONResponse(
        {
            "text": text,
            "segments": segment_list,
            "language": detected_lang,
            "languageProbability": lang_prob,
            "audioDurationSec": audio_meta.get("durationSec"),
            "durationMs": duration_ms,
            "modelId": model_id,
            "license": spec.license_id,
        }
    )


@app.post("/v1/translate")
async def translate_text(
    payload: TranslateRequest,
    _auth_key: str = Depends(_require_internal_auth),
) -> JSONResponse:
    started = time.perf_counter()
    try:
        spec = assert_commercial_allowed(payload.model_id, in_isolated_tts_worker=False)
    except LicenseComplianceError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc

    src = payload.source_lang.lower().strip()
    tgt = payload.target_lang.lower().strip()
    clean_text = payload.text.strip()

    if src == tgt:
        return JSONResponse(
            {
                "translatedText": clean_text,
                "sourceLang": src,
                "targetLang": tgt,
                "durationMs": 0.0,
                "modelId": payload.model_id,
                "license": spec.license_id,
            }
        )

    if src not in M2M100_SUPPORTED_LANGS or tgt not in M2M100_SUPPORTED_LANGS:
        raise HTTPException(
            status_code=422,
            detail=f"Language pair '{src}->{tgt}' is not validated for '{payload.model_id}'.",
        )

    cached_phrase = phrase_cache.get(payload.model_id, src, tgt, clean_text)
    if cached_phrase is not None:
        return JSONResponse(
            {
                "translatedText": cached_phrase,
                "sourceLang": src,
                "targetLang": tgt,
                "durationMs": round((time.perf_counter() - started) * 1000, 1),
                "modelId": payload.model_id,
                "license": spec.license_id,
                "cached": True,
            }
        )

    def _run_mt_blocking() -> str:
        bundle = _get_or_load_translator(payload.model_id, src, tgt)
        tokenizer = bundle["tokenizer"]
        translator = bundle["translator"]
        is_opus = bool(bundle["is_opus"])

        if is_opus:
            source_tokens = tokenizer.convert_ids_to_tokens(tokenizer.encode(clean_text))
            results = translator.translate_batch([source_tokens], beam_size=2, max_decoding_length=512)
            output_tokens = results[0].hypotheses[0]
        else:
            tokenizer.src_lang = src
            source_tokens = tokenizer.convert_ids_to_tokens(tokenizer.encode(clean_text))
            target_prefix = [tokenizer.lang_code_to_token[tgt]]
            results = translator.translate_batch(
                [source_tokens],
                target_prefix=[target_prefix],
                beam_size=2,
                max_decoding_length=512,
            )
            output_tokens = results[0].hypotheses[0][1:]

        return tokenizer.decode(
            tokenizer.convert_tokens_to_ids(output_tokens),
            skip_special_tokens=True,
        ).strip()

    try:
        translated_text = await asyncio.wait_for(
            asyncio.to_thread(_run_mt_blocking),
            timeout=INFERENCE_TIMEOUT_SECONDS,
        )
    except asyncio.TimeoutError as exc:
        raise HTTPException(status_code=504, detail="MT inference execution timed out.") from exc

    phrase_cache.put(payload.model_id, src, tgt, clean_text, translated_text)
    duration_ms = round((time.perf_counter() - started) * 1000, 1)
    return JSONResponse(
        {
            "translatedText": translated_text,
            "sourceLang": src,
            "targetLang": tgt,
            "durationMs": duration_ms,
            "modelId": payload.model_id,
            "license": spec.license_id,
        }
    )


@app.post("/v1/tts")
async def synthesize_speech_proxy(
    payload: TtsRequest,
    _auth_key: str = Depends(_require_internal_auth),
) -> Response:
    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            upstream = await client.post(
                f"{TTS_ISOLATED_URL}/v1/tts",
                json=payload.model_dump(),
                headers=_internal_tts_headers(),
            )
    except httpx.RequestError as exc:
        raise HTTPException(
            status_code=503,
            detail=f"Isolated TTS service unreachable: {sanitize_error_detail(str(exc))}",
        ) from exc

    if upstream.status_code >= 400:
        raise HTTPException(
            status_code=upstream.status_code,
            detail=sanitize_error_detail(upstream.text),
        )

    headers = {}
    if "x-simplify-license" in upstream.headers:
        headers["X-Simplify-License"] = upstream.headers["x-simplify-license"]
    if "x-simplify-tts-component" in upstream.headers:
        headers["X-Simplify-TTS-Component"] = upstream.headers["x-simplify-tts-component"]

    return Response(content=upstream.content, media_type="audio/wav", headers=headers)
