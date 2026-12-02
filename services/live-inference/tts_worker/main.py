"""
Simplify Live — Isolated TTS HTTP Worker

Contains all TTS packages that rely on GPL-3.0 G2P dependencies (espeak-ng, phonemizer, pykakasi)
behind a strict authenticated stateless HTTP boundary so core Simplify remains 100% permissive.
Zero fallback to external paid APIs or unverified/NC voices.
"""

from __future__ import annotations

import asyncio
import gc
import io
import os
import threading
import time
import wave
from typing import Optional

from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel, Field

from app.registry import (
    LRURuntimeManager,
    LicenseComplianceError,
    assert_commercial_allowed,
    get_verified_tts_voice_config,
    is_piper_tts_enabled,
    resolve_hardware_profile,
    select_verified_tts_component,
)
from app.security import (
    SecurityValidationError,
    SlidingWindowRateLimiter,
    resolve_component_dir,
    sanitize_error_detail,
    verify_component_manifest,
    verify_component_manifest_timed,
    verify_internal_secret,
)

TTS_CACHE_DIR = os.getenv("SIMPLIFY_LIVE_TTS_CACHE", "/tts-models")
MAX_TTS_MODELS = int(os.getenv("SIMPLIFY_LIVE_MAX_TTS_MODELS", "2"))
TTS_TIMEOUT_SECONDS = float(os.getenv("SIMPLIFY_LIVE_TTS_TIMEOUT_S", "20"))
RATE_LIMIT_PER_MIN = int(os.getenv("SIMPLIFY_LIVE_RATE_LIMIT_PER_MIN", "180"))

app = FastAPI(
    title="Simplify Live Isolated TTS Worker",
    version="0.5.0",
    description="Authenticated stateless HTTP TTS worker isolating GPL-3.0 phonemizer/espeak-ng/pykakasi.",
)

tts_runtime_cache = LRURuntimeManager(max_loaded=MAX_TTS_MODELS)
_tts_load_lock = threading.Lock()
_rate_limiter = SlidingWindowRateLimiter(max_requests=RATE_LIMIT_PER_MIN, window_seconds=60.0)
_tts_load_metrics: dict[str, dict] = {}


def _require_internal_auth(
    request: Request,
    x_simplify_internal_secret: Optional[str] = Header(default=None, alias="X-Simplify-Internal-Secret"),
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
) -> str:
    try:
        verify_internal_secret(x_simplify_internal_secret, authorization)
    except SecurityValidationError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc

    rate_key = request.client.host if request.client else "internal"
    allowed, retry_after = _rate_limiter.check_and_consume(f"tts:{rate_key}")
    if not allowed:
        raise HTTPException(
            status_code=429,
            detail="Rate limit exceeded on isolated TTS worker.",
            headers={"Retry-After": str(retry_after)},
        )
    return rate_key


class IsolatedTtsRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=2000)
    lang: str = Field(..., min_length=2, max_length=10)
    voice_component_id: Optional[str] = None


class TtsWarmupRequest(BaseModel):
    force_cold: bool = False
    verify_sha256_rehash: bool = True


def _unload_tts_instance(instance: object) -> None:
    del instance
    gc.collect()


def _float32_audio_to_wav_bytes(samples, sample_rate: int) -> bytes:
    import numpy as np

    pcm_float = np.asarray(samples, dtype=np.float32)
    pcm_clipped = np.clip(pcm_float, -1.0, 1.0)
    pcm_int16 = (pcm_clipped * 32767.0).astype(np.int16)

    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as wav_file:
        wav_file.setnchannels(1)
        wav_file.setsampwidth(2)
        wav_file.setframerate(int(sample_rate))
        wav_file.writeframes(pcm_int16.tobytes())
    return buffer.getvalue()


def _get_or_load_kokoro(component_id: str, voice_dir: str):
    with _tts_load_lock:
        cached = tts_runtime_cache.get(component_id)
        if cached is not None:
            metric = _tts_load_metrics.setdefault(component_id, {})
            metric["warmHits"] = int(metric.get("warmHits", 0)) + 1
            return cached

        try:
            from kokoro_onnx import Kokoro
        except ImportError as exc:
            raise HTTPException(status_code=503, detail=f"kokoro-onnx unavailable: {sanitize_error_detail(str(exc))}") from exc

        model_path = os.path.join(voice_dir, "kokoro-v1.0.onnx")
        if not os.path.isfile(model_path):
            model_path = os.path.join(voice_dir, "model_quantized.onnx")
        if not os.path.isfile(model_path):
            model_path = os.path.join(voice_dir, "onnx", "model_quantized.onnx")
        voices_path = os.path.join(voice_dir, "voices-v1.0.bin")
        if not os.path.isfile(model_path) or not os.path.isfile(voices_path):
            raise HTTPException(
                status_code=503,
                detail="Kokoro artifacts missing (expected kokoro-v1.0.onnx & voices-v1.0.bin).",
            )
        load_started = time.perf_counter()
        cached = Kokoro(model_path, voices_path)
        cold_load_ms = round((time.perf_counter() - load_started) * 1000, 1)
        tts_runtime_cache.put(component_id, cached, unloader=_unload_tts_instance)
        _tts_load_metrics[component_id] = {
            "coldLoadMs": cold_load_ms,
            "warmHits": 0,
        }
        return cached


def _synthesize_kokoro(component_id: str, voice_dir: str, text: str, voice_cfg: dict) -> bytes:
    cached = _get_or_load_kokoro(component_id, voice_dir)
    samples, sample_rate = cached.create(
        text,
        voice=voice_cfg["voice"],
        speed=1.0,
        lang=voice_cfg["lang_code"],
    )
    return _float32_audio_to_wav_bytes(samples, sample_rate)


def _get_or_load_piper(component_id: str, voice_dir: str, voice_cfg: dict):
    cache_key = f"{component_id}:{voice_cfg['model_file']}"
    with _tts_load_lock:
        cached = tts_runtime_cache.get(cache_key)
        if cached is not None:
            metric = _tts_load_metrics.setdefault(cache_key, {})
            metric["warmHits"] = int(metric.get("warmHits", 0)) + 1
            return cached

        try:
            from piper.voice import PiperVoice
        except ImportError as exc:
            raise HTTPException(status_code=503, detail=f"piper-tts unavailable: {sanitize_error_detail(str(exc))}") from exc

        onnx_path = os.path.join(voice_dir, voice_cfg["model_file"])
        if not os.path.isfile(onnx_path):
            raise HTTPException(
                status_code=503,
                detail=f"Verified Piper voice artifact missing ({voice_cfg['model_file']}).",
            )
        load_started = time.perf_counter()
        cached = PiperVoice.load(onnx_path)
        cold_load_ms = round((time.perf_counter() - load_started) * 1000, 1)
        tts_runtime_cache.put(cache_key, cached, unloader=_unload_tts_instance)
        _tts_load_metrics[cache_key] = {
            "coldLoadMs": cold_load_ms,
            "warmHits": 0,
            "speakerId": voice_cfg.get("speaker_id"),
            "license": voice_cfg.get("license"),
        }
        return cached


def _synthesize_piper(component_id: str, voice_dir: str, text: str, voice_cfg: dict) -> bytes:
    cached = _get_or_load_piper(component_id, voice_dir, voice_cfg)
    speaker_id = voice_cfg.get("speaker_id")
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as wav_file:
        if speaker_id is not None:
            cached.synthesize(text, wav_file, speaker_id=int(speaker_id))
        else:
            cached.synthesize(text, wav_file)
    return buffer.getvalue()


def _synthesize_chatterbox(component_id: str, text: str, voice_cfg: dict) -> bytes:
    with _tts_load_lock:
        cached = tts_runtime_cache.get(component_id)
        if cached is None:
            try:
                from chatterbox.mtl_tts import ChatterboxMultilingualTTS
            except ImportError as exc:
                raise HTTPException(status_code=503, detail=f"chatterbox-tts unavailable: {sanitize_error_detail(str(exc))}") from exc

            cached = ChatterboxMultilingualTTS.from_pretrained(device="cuda")
            tts_runtime_cache.put(component_id, cached, unloader=_unload_tts_instance)

    wav_tensor = cached.generate(text, language_id=voice_cfg["language_id"])
    samples = wav_tensor.squeeze().detach().cpu().numpy()
    return _float32_audio_to_wav_bytes(samples, int(cached.sr))


@app.get("/health")
async def health() -> dict:
    return {
        "status": "ok",
        "service": "simplify-live-tts-isolated",
        "loadedVoices": tts_runtime_cache.keys(),
        "loadMetrics": _tts_load_metrics,
        "hardware": resolve_hardware_profile(),
        "cacheDirExists": os.path.isdir(TTS_CACHE_DIR),
    }


@app.get("/ready")
async def readiness() -> JSONResponse:
    piper_enabled = is_piper_tts_enabled()
    piper_fr_ok, piper_fr_reason, fr_sha_ms, fr_cached = verify_component_manifest_timed(
        TTS_CACHE_DIR, "piper-fr-mls-isolated", is_tts=True
    )
    piper_en_ok, piper_en_reason, en_sha_ms, en_cached = verify_component_manifest_timed(
        TTS_CACHE_DIR, "piper-en-libritts-isolated", is_tts=True
    )
    piper_de_ok, _ = verify_component_manifest(TTS_CACHE_DIR, "piper-de-thorsten-isolated", is_tts=True)
    ready = bool(piper_enabled and piper_fr_ok and piper_en_ok)
    reason = (
        "Verified Piper FR (MLS CC-BY-4.0) & EN (LibriTTS CC-BY-4.0) ready"
        if ready
        else f"FR={piper_fr_reason}; EN={piper_en_reason}"
    )
    payload = {
        "ready": ready,
        "service": "simplify-live-tts-isolated",
        "defaultComponentId": "piper-fr-mls-isolated,piper-en-libritts-isolated",
        "reason": reason,
        "sha256VerifyMs": round(float(fr_sha_ms or 0) + float(en_sha_ms or 0), 2),
        "sha256FromCache": bool(fr_cached and en_cached),
        "piperDeferred": not piper_enabled,
        "kokoroExcludedPhase1": True,
        "ffSiwisExcluded": True,
        "librittsRExcluded": True,
        "voices": {
            "piper-fr-mls-isolated": piper_fr_ok,
            "piper-en-libritts-isolated": piper_en_ok,
            "piper-de-thorsten-isolated": piper_de_ok,
        },
        "loadedVoices": tts_runtime_cache.keys(),
        "loadMetrics": _tts_load_metrics,
    }
    return JSONResponse(status_code=200 if ready else 503, content=payload)


@app.get("/v1/auth-check")
async def auth_check(_auth_key: str = Depends(_require_internal_auth)) -> dict:
    return {
        "authenticated": True,
        "service": "simplify-live-tts-isolated",
        "piperDeferred": not is_piper_tts_enabled(),
        "kokoroExcludedPhase1": True,
        "ffSiwisExcluded": True,
        "librittsRExcluded": True,
    }


@app.post("/v1/models/unload")
async def unload_voices(_auth_key: str = Depends(_require_internal_auth)) -> dict:
    with _tts_load_lock:
        previously_loaded = tts_runtime_cache.keys()
        tts_runtime_cache.clear()
        return {"unloaded": previously_loaded, "loadedVoices": tts_runtime_cache.keys()}


@app.post("/v1/models/warmup")
async def warmup_tts(
    payload: TtsWarmupRequest,
    _auth_key: str = Depends(_require_internal_auth),
) -> dict:
    if not is_piper_tts_enabled():
        raise HTTPException(
            status_code=503,
            detail="Piper TTS is disabled (SIMPLIFY_LIVE_ENABLE_PIPER=false) and Kokoro-82M is excluded from Phase 1.",
        )

    if payload.force_cold:
        with _tts_load_lock:
            tts_runtime_cache.clear()

    fr_ok, fr_reason, fr_sha_ms, _ = verify_component_manifest_timed(
        TTS_CACHE_DIR,
        "piper-fr-mls-isolated",
        is_tts=True,
        force_rehash=payload.verify_sha256_rehash,
    )
    if not fr_ok:
        raise HTTPException(status_code=503, detail=f"Piper FR manifest check failed: {sanitize_error_detail(fr_reason)}")

    en_ok, en_reason, en_sha_ms, _ = verify_component_manifest_timed(
        TTS_CACHE_DIR,
        "piper-en-libritts-isolated",
        is_tts=True,
        force_rehash=payload.verify_sha256_rehash,
    )
    if not en_ok:
        raise HTTPException(status_code=503, detail=f"Piper EN manifest check failed: {sanitize_error_detail(en_reason)}")

    fr_dir = resolve_component_dir(TTS_CACHE_DIR, "piper-fr-mls-isolated", is_tts=True)
    en_dir = resolve_component_dir(TTS_CACHE_DIR, "piper-en-libritts-isolated", is_tts=True)
    fr_cfg = get_verified_tts_voice_config("piper-fr-mls-isolated", "fr")
    en_cfg = get_verified_tts_voice_config("piper-en-libritts-isolated", "en")

    def _load_piper_pair_blocking() -> dict:
        t0 = time.perf_counter()
        _get_or_load_piper("piper-fr-mls-isolated", fr_dir, fr_cfg)
        fr_cold_ms = round((time.perf_counter() - t0) * 1000, 2)

        t1 = time.perf_counter()
        _get_or_load_piper("piper-fr-mls-isolated", fr_dir, fr_cfg)
        fr_warm_ms = round((time.perf_counter() - t1) * 1000, 3)

        t2 = time.perf_counter()
        _get_or_load_piper("piper-en-libritts-isolated", en_dir, en_cfg)
        en_cold_ms = round((time.perf_counter() - t2) * 1000, 2)

        t3 = time.perf_counter()
        _get_or_load_piper("piper-en-libritts-isolated", en_dir, en_cfg)
        en_warm_ms = round((time.perf_counter() - t3) * 1000, 3)

        return {
            "fr": {
                "modelId": "piper-fr-mls-isolated",
                "sha256VerifyMs": fr_sha_ms,
                "loadMs": fr_cold_ms,
                "warmCacheLookupMs": fr_warm_ms,
            },
            "en": {
                "modelId": "piper-en-libritts-isolated",
                "sha256VerifyMs": en_sha_ms,
                "loadMs": en_cold_ms,
                "warmCacheLookupMs": en_warm_ms,
            },
        }

    timings = await asyncio.to_thread(_load_piper_pair_blocking)
    return {
        "status": "warmed",
        "loadedVoices": tts_runtime_cache.keys(),
        "piper": timings,
    }


@app.post("/v1/tts")
async def synthesize(
    payload: IsolatedTtsRequest,
    _auth_key: str = Depends(_require_internal_auth),
) -> Response:
    hw = resolve_hardware_profile()
    gpu_enabled = bool(hw["gpuTtsEnabled"])

    try:
        component_id = select_verified_tts_component(
            payload.lang,
            payload.voice_component_id,
            gpu_enabled,
        )
        spec = assert_commercial_allowed(
            component_id,
            in_isolated_tts_worker=True,
            gpu_enabled=gpu_enabled,
        )
        voice_cfg = get_verified_tts_voice_config(component_id, payload.lang)
    except LicenseComplianceError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc

    if component_id != "chatterbox-multilingual-mit":
        ok, reason = verify_component_manifest(TTS_CACHE_DIR, component_id, is_tts=True)
        if not ok:
            raise HTTPException(
                status_code=503,
                detail=f"TTS voice '{component_id}' unavailable: {sanitize_error_detail(reason)}",
            )

    voice_dir = resolve_component_dir(TTS_CACHE_DIR, component_id, is_tts=True)

    def _run_tts_blocking() -> bytes:
        if component_id in (
            "piper-fr-mls-isolated",
            "piper-en-libritts-isolated",
            "piper-en-ljspeech-isolated",
            "piper-de-thorsten-isolated",
            "piper-es-davefx-pt-faber-isolated",
        ):
            return _synthesize_piper(component_id, voice_dir, payload.text, voice_cfg)
        if component_id == "chatterbox-multilingual-mit":
            return _synthesize_chatterbox(component_id, payload.text, voice_cfg)
        raise HTTPException(status_code=422, detail=f"Unsupported TTS component '{component_id}'.")

    try:
        wav_bytes = await asyncio.wait_for(
            asyncio.to_thread(_run_tts_blocking),
            timeout=TTS_TIMEOUT_SECONDS,
        )
    except asyncio.TimeoutError as exc:
        raise HTTPException(status_code=504, detail="TTS synthesis timed out.") from exc

    return Response(
        content=wav_bytes,
        media_type="audio/wav",
        headers={
            "X-Simplify-TTS-Component": component_id,
            "X-Simplify-License": spec.license_id,
        },
    )
