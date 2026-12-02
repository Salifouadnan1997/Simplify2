"""
Simplify Live — Python Commercial Compliance & LRU Cache Registry

Mirrors server/services/live-interpreter/modelRegistry.ts strictly.
Every model or voice identifier requested at startup or inference time MUST pass
assert_commercial_allowed(). Any Non-Commercial (CC-BY-NC), Research-Only,
or unverified model/voice raises LicenseComplianceError (HTTP 403).
"""

from __future__ import annotations

from collections import OrderedDict
from dataclasses import dataclass, field
import gc
import hashlib
import os
from typing import Callable, Dict, List, Optional


class LicenseComplianceError(PermissionError):
    """Raised whenever an excluded, NC, or unverified component is requested."""


@dataclass(frozen=True)
class ModelSpec:
    component_id: str
    category: str  # "vad" | "asr" | "mt" | "tts"
    hf_repo_or_path: str
    license_id: str
    commercial_allowed: bool
    validation_status: str  # "APPROVED" | "CONDITIONAL_ISOLATED" | "EXCLUDED"
    requires_isolated_tts_container: bool = False
    requires_gpu_for_realtime: bool = False
    supported_langs: tuple[str, ...] = ()
    rationale: str = ""


COMMERCIAL_REGISTRY: Dict[str, ModelSpec] = {
    "silero-vad-v5": ModelSpec(
        component_id="silero-vad-v5",
        category="vad",
        hf_repo_or_path="snakers4/silero-vad",
        license_id="MIT",
        commercial_allowed=True,
        validation_status="APPROVED",
        supported_langs=("*",),
        rationale="MIT verified end-to-end (~2 MB ONNX).",
    ),
    "whisper-ct2-small": ModelSpec(
        component_id="whisper-ct2-small",
        category="asr",
        hf_repo_or_path="Systran/faster-whisper-small",
        license_id="MIT",
        commercial_allowed=True,
        validation_status="APPROVED",
        supported_langs=("fr", "en", "ar", "es", "de", "pt", "it", "hi", "zh", "ja", "sw"),
        rationale="MIT weights + MIT CTranslate2 INT8.",
    ),
    "whisper-ct2-large-v3-turbo": ModelSpec(
        component_id="whisper-ct2-large-v3-turbo",
        category="asr",
        hf_repo_or_path="openai/whisper-large-v3-turbo",
        license_id="MIT",
        commercial_allowed=True,
        validation_status="APPROVED",
        supported_langs=("fr", "en", "ar", "es", "de", "pt", "it", "hi", "zh", "ja", "sw"),
        rationale="MIT OpenAI checkpoint.",
    ),
    "qwen3-asr-0.6b": ModelSpec(
        component_id="qwen3-asr-0.6b",
        category="asr",
        hf_repo_or_path="Qwen/Qwen3-ASR-0.6B",
        license_id="Apache-2.0",
        commercial_allowed=True,
        validation_status="APPROVED",
        supported_langs=("fr", "en", "ar", "es", "de", "pt", "it", "hi", "zh", "ja"),
        rationale="Apache-2.0 streaming ASR.",
    ),
    "m2m100-418m-ct2": ModelSpec(
        component_id="m2m100-418m-ct2",
        category="mt",
        hf_repo_or_path="facebook/m2m100_418M",
        license_id="MIT",
        commercial_allowed=True,
        validation_status="APPROVED",
        supported_langs=("fr", "en", "ar", "es", "de", "pt", "it", "hi", "zh", "ja", "sw", "yo", "ha", "wo"),
        rationale="MIT 100-language direct translation.",
    ),
    "opus-mt-onnx": ModelSpec(
        component_id="opus-mt-onnx",
        category="mt",
        hf_repo_or_path="Helsinki-NLP/opus-mt",
        license_id="CC-BY-4.0 / Apache-2.0",
        commercial_allowed=True,
        validation_status="APPROVED",
        supported_langs=("fr", "en", "ar", "es", "de", "pt", "it", "hi", "zh", "ja"),
        rationale="Permissive with mandatory University of Helsinki attribution.",
    ),
    "kokoro-82m-v1-onnx": ModelSpec(
        component_id="kokoro-82m-v1-onnx",
        category="tts",
        hf_repo_or_path="onnx-community/Kokoro-82M-v1.0-ONNX",
        license_id="Apache-2.0 (weights) / PENDING_LEGAL_VERIFICATION (voice corpora)",
        commercial_allowed=False,
        validation_status="EXCLUDED",
        requires_isolated_tts_container=True,
        supported_langs=(),
        rationale="EXCLUDED FROM PHASE 1 STAGING & COMMERCIAL PROD: Kokoro-82M model weights are Apache-2.0, but ff_siwis violates University of Geneva SIWIS non-commercial terms and the remaining 7 voice packs lack verified commercial dataset provenance (PENDING_LEGAL_VERIFICATION).",
    ),
    "piper-fr-mls-isolated": ModelSpec(
        component_id="piper-fr-mls-isolated",
        category="tts",
        hf_repo_or_path="rhasspy/piper-voices:fr_FR-mls-medium",
        license_id="CC-BY-4.0",
        commercial_allowed=True,
        validation_status="CONDITIONAL_ISOLATED",
        requires_isolated_tts_container=True,
        supported_langs=("fr",),
        rationale="CC-BY-4.0 Multilingual LibriSpeech (MLS French / LibriVox Public Domain, Pratap et al. 2020) trained from scratch; isolated for espeak-ng GPL-3.0.",
    ),
    "piper-en-libritts-isolated": ModelSpec(
        component_id="piper-en-libritts-isolated",
        category="tts",
        hf_repo_or_path="rhasspy/piper-voices:en_US-libritts-high",
        license_id="CC-BY-4.0",
        commercial_allowed=True,
        validation_status="CONDITIONAL_ISOLATED",
        requires_isolated_tts_container=True,
        supported_langs=("en",),
        rationale="CC-BY-4.0 LibriTTS OpenSLR 60 (Zen et al. 2019 / LibriVox Public Domain), trained from scratch on train-clean-360 with zero Lessac lineage (904 speakers, default speaker_id=0); isolated for espeak-ng GPL-3.0.",
    ),
    "piper-en-ljspeech-isolated": ModelSpec(
        component_id="piper-en-ljspeech-isolated",
        category="tts",
        hf_repo_or_path="rhasspy/piper-voices:en_US-ljspeech-medium",
        license_id="Public Domain",
        commercial_allowed=True,
        validation_status="CONDITIONAL_ISOLATED",
        requires_isolated_tts_container=True,
        supported_langs=("en",),
        rationale="Public Domain LJ Speech v1.1 (Keith Ito / LibriVox Public Domain), trained from scratch (lighter single-speaker fallback); isolated for espeak-ng GPL-3.0.",
    ),
    "piper-en-libritts_r-EXCLUDED": ModelSpec(
        component_id="piper-en-libritts_r-EXCLUDED",
        category="tts",
        hf_repo_or_path="rhasspy/piper-voices:en_US-libritts_r-medium",
        license_id="Blizzard 2013 Lessac Research-Only EULA (Derived Fine-Tune Conflict)",
        commercial_allowed=False,
        validation_status="EXCLUDED",
        rationale="EXCLUDED: en_US-libritts_r-medium MODEL_CARD explicitly states 'Fine-tuned from English lessac medium on train-clean-360'. Because Lessac carries Blizzard 2013 Research-Only terms, commercial use is blocked.",
    ),
    "melotts-mit": ModelSpec(
        component_id="melotts-mit",
        category="tts",
        hf_repo_or_path="myshell-ai/MeloTTS",
        license_id="MIT",
        commercial_allowed=True,
        validation_status="APPROVED",
        requires_isolated_tts_container=False,
        supported_langs=("en", "fr", "es", "zh", "ja"),
        rationale="MIT end-to-end.",
    ),
    "piper-de-thorsten-isolated": ModelSpec(
        component_id="piper-de-thorsten-isolated",
        category="tts",
        hf_repo_or_path="rhasspy/piper-voices:de_DE-thorsten-medium",
        license_id="CC0",
        commercial_allowed=True,
        validation_status="CONDITIONAL_ISOLATED",
        requires_isolated_tts_container=True,
        supported_langs=("de",),
        rationale="CC0 Thorsten voice; isolated for espeak-ng GPL-3.0.",
    ),
    "piper-es-davefx-pt-faber-isolated": ModelSpec(
        component_id="piper-es-davefx-pt-faber-isolated",
        category="tts",
        hf_repo_or_path="rhasspy/piper-voices:es_ES-davefx-medium,pt_BR-faber-medium",
        license_id="CC0",
        commercial_allowed=True,
        validation_status="CONDITIONAL_ISOLATED",
        requires_isolated_tts_container=True,
        supported_langs=("es", "pt"),
        rationale="CC0 NabuCasa datasets; isolated for espeak-ng GPL-3.0.",
    ),
    "chatterbox-multilingual-mit": ModelSpec(
        component_id="chatterbox-multilingual-mit",
        category="tts",
        hf_repo_or_path="ResembleAI/chatterbox",
        license_id="MIT",
        commercial_allowed=True,
        validation_status="CONDITIONAL_ISOLATED",
        requires_isolated_tts_container=True,
        requires_gpu_for_realtime=True,
        supported_langs=("ar", "sw", "fr", "en", "es", "de", "pt", "it", "hi", "zh", "ja"),
        rationale="MIT weights (0.5B); isolated for pykakasi GPL-3.0 and requires GPU for real-time.",
    ),
    # Explicitly excluded entries to guarantee hard runtime rejection
    "kokoro-ff-siwis-EXCLUDED": ModelSpec(
        component_id="kokoro-ff-siwis-EXCLUDED",
        category="tts",
        hf_repo_or_path="hexgrad/Kokoro-82M:ff_siwis",
        license_id="SIWIS EULA (Scientific / Non-Commercial Conflict)",
        commercial_allowed=False,
        validation_status="EXCLUDED",
        rationale="EXCLUDED: University of Geneva SIWIS contract restricts database and derived products to scientific/non-commercial use despite Edinburgh DataShare CC-BY-4.0 metadata.",
    ),
    "meta-mms-1b-all-EXCLUDED": ModelSpec(
        component_id="meta-mms-1b-all-EXCLUDED",
        category="asr",
        hf_repo_or_path="facebook/mms-1b-all",
        license_id="CC-BY-NC 4.0",
        commercial_allowed=False,
        validation_status="EXCLUDED",
        rationale="EXCLUDED: CC-BY-NC 4.0.",
    ),
    "nllb-200-600m-EXCLUDED": ModelSpec(
        component_id="nllb-200-600m-EXCLUDED",
        category="mt",
        hf_repo_or_path="facebook/nllb-200-distilled-600M",
        license_id="CC-BY-NC 4.0",
        commercial_allowed=False,
        validation_status="EXCLUDED",
        rationale="EXCLUDED: CC-BY-NC 4.0.",
    ),
    "speecht5-clartts-ar-EXCLUDED": ModelSpec(
        component_id="speecht5-clartts-ar-EXCLUDED",
        category="tts",
        hf_repo_or_path="MBZUAI/speecht5_tts_clartts_ar",
        license_id="CC-BY-NC-4.0",
        commercial_allowed=False,
        validation_status="EXCLUDED",
        rationale="EXCLUDED: CC-BY-NC-4.0.",
    ),
    "meta-mms-tts-EXCLUDED": ModelSpec(
        component_id="meta-mms-tts-EXCLUDED",
        category="tts",
        hf_repo_or_path="facebook/mms-tts",
        license_id="CC-BY-NC 4.0",
        commercial_allowed=False,
        validation_status="EXCLUDED",
        rationale="EXCLUDED: CC-BY-NC 4.0.",
    ),
    "piper-unverified-voices-EXCLUDED": ModelSpec(
        component_id="piper-unverified-voices-EXCLUDED",
        category="tts",
        hf_repo_or_path="rhasspy/piper-voices:unverified",
        license_id="Research-Only / NC / AGPLv3 / Unclear",
        commercial_allowed=False,
        validation_status="EXCLUDED",
        rationale="EXCLUDED: unverified/NC/AGPL voice datasets (ff_siwis, fr_FR-siwis, fr_FR-tom AGPLv3, fr_FR-upmc, lessac, en_US-libritts_r, pratham, kareem, paola, huayan, lanfrica).",
    ),
}

FORBIDDEN_REPO_TOKENS = (
    "nllb-200",
    "mms-1b",
    "mms-tts",
    "speecht5_tts_clartts",
    "clartts",
    "ff_siwis",
    "fr_fr-siwis",
    "fr_fr-tom",
    "fr_fr-upmc",
    "ar_jo-kareem",
    "hi_in-pratham",
    "en_us-lessac",
    "en_us-libritts_r",
    "libritts_r",
    "it_it-paola",
    "zh_cn-huayan",
    "sw_cd-lanfrica",
)


def assert_commercial_allowed(
    component_id: str,
    *,
    in_isolated_tts_worker: bool = False,
    gpu_enabled: bool = False,
) -> ModelSpec:
    normalized = (component_id or "").strip()
    lowered = normalized.lower()
    for forbidden in FORBIDDEN_REPO_TOKENS:
        if forbidden in lowered:
            raise LicenseComplianceError(
                f"Blocked forbidden/non-commercial identifier '{component_id}' (matched '{forbidden}')."
            )

    spec = COMMERCIAL_REGISTRY.get(normalized)
    if spec is None:
        raise LicenseComplianceError(
            f"Unknown component '{component_id}': not in commercial allowlist."
        )
    if spec.validation_status == "EXCLUDED" or not spec.commercial_allowed:
        raise LicenseComplianceError(
            f"Blocked excluded component '{component_id}' ({spec.license_id}): {spec.rationale}"
        )
    if spec.requires_isolated_tts_container and not in_isolated_tts_worker:
        raise LicenseComplianceError(
            f"Component '{component_id}' must execute only inside simplify-live-tts-isolated container."
        )
    if spec.requires_gpu_for_realtime and not gpu_enabled:
        raise LicenseComplianceError(
            f"Component '{component_id}' requires GPU profile (ENABLE_CHATTERBOX_GPU=true) for real-time TTS."
        )
    return spec


def compute_file_sha256(file_path: str) -> str:
    digest = hashlib.sha256()
    with open(file_path, "rb") as handle:
        while True:
            chunk = handle.read(1024 * 1024)
            if not chunk:
                break
            digest.update(chunk)
    return digest.hexdigest()


@dataclass
class LoadedModelEntry:
    component_id: str
    instance: object
    unloader: Optional[Callable[[object], None]] = None


class LRURuntimeManager:
    """Bounds concurrent loaded models in RAM to avoid OOM on modest hosts."""

    def __init__(self, max_loaded: int = 2) -> None:
        self.max_loaded = max(1, max_loaded)
        self._cache: OrderedDict[str, LoadedModelEntry] = OrderedDict()
        self.eviction_count: int = 0

    def keys(self) -> List[str]:
        return list(self._cache.keys())

    def get(self, key: str) -> Optional[object]:
        entry = self._cache.get(key)
        if entry is None:
            return None
        self._cache.move_to_end(key)
        return entry.instance

    def _run_unloader(self, entry: LoadedModelEntry) -> None:
        if entry.unloader is not None:
            try:
                entry.unloader(entry.instance)
            except Exception:
                pass
        entry.instance = None
        gc.collect()

    def put(
        self,
        key: str,
        instance: object,
        unloader: Optional[Callable[[object], None]] = None,
    ) -> None:
        if key in self._cache:
            self._cache.move_to_end(key)
            self._cache[key] = LoadedModelEntry(key, instance, unloader)
            return

        while len(self._cache) >= self.max_loaded:
            _evicted_key, evicted_entry = self._cache.popitem(last=False)
            self.eviction_count += 1
            self._run_unloader(evicted_entry)

        self._cache[key] = LoadedModelEntry(key, instance, unloader)

    def unload(self, key: str) -> bool:
        entry = self._cache.pop(key, None)
        if entry is None:
            return False
        self._run_unloader(entry)
        return True

    def clear(self) -> None:
        for _, entry in list(self._cache.items()):
            self._run_unloader(entry)
        self._cache.clear()
        gc.collect()


REQUIRED_ARTIFACT_FILES: Dict[str, tuple] = {
    "whisper-ct2-small": ("model.bin", "config.json", ("tokenizer.json", "vocabulary.txt", "vocabulary.json")),
    "m2m100-418m-ct2": ("model.bin", "config.json", ("sentencepiece.bpe.model", "vocab.json", "shared_vocabulary.txt")),
    "piper-fr-mls-isolated": ("fr_FR-mls-medium.onnx", "fr_FR-mls-medium.onnx.json"),
    "piper-en-libritts-isolated": ("en_US-libritts-high.onnx", "en_US-libritts-high.onnx.json"),
    "piper-en-ljspeech-isolated": ("en_US-ljspeech-medium.onnx", "en_US-ljspeech-medium.onnx.json"),
    "piper-de-thorsten-isolated": ("de_DE-thorsten-medium.onnx", "de_DE-thorsten-medium.onnx.json"),
    "piper-es-davefx-pt-faber-isolated": (
        "es_ES-davefx-medium.onnx",
        "es_ES-davefx-medium.onnx.json",
        "pt_BR-faber-medium.onnx",
        "pt_BR-faber-medium.onnx.json",
    ),
}

MT_ENGINE_COMPARISON: Dict[str, dict] = {
    "m2m100-418m-ct2": {
        "license": "MIT",
        "quantization": "CTranslate2 INT8",
        "diskMb": 480,
        "ramMb": 900,
        "directManyToMany": True,
        "languages": ["fr", "en", "ar", "es", "de", "pt", "it", "hi", "zh", "ja", "sw", "yo", "ha", "wo"],
        "recommendation": "Default for multi-participant rooms (>= 3 languages) because 1 resident model covers 100 languages directly without English pivoting.",
    },
    "opus-mt-onnx": {
        "license": "CC-BY-4.0 / Apache-2.0 (Helsinki-NLP attribution)",
        "quantization": "CTranslate2 INT8 / ONNX q8",
        "diskMb": 45,
        "ramMb": 220,
        "directManyToMany": False,
        "languages": ["fr", "en", "ar", "es", "de", "pt", "it", "hi", "zh", "ja"],
        "recommendation": "Optimal for minimal CPU profile on strict bilingual pairs (e.g. FR<->EN) due to ~220 MB RAM and fastest CPU latency, but swaps LRU models in N-language meetings.",
    },
}

MELOTTS_DEPENDENCY_AUDIT: dict = {
    "componentId": "melotts-mit",
    "modelLicense": "MIT",
    "verifiedDependencies": [
        {"package": "torch", "license": "BSD-3-Clause", "sizeEstimateMb": 1800},
        {"package": "unidic-lite / mecab-python3", "license": "MIT / BSD", "sizeEstimateMb": 80},
        {"package": "g2p_en / nltk", "license": "Apache-2.0", "sizeEstimateMb": 45},
        {"package": "pypinyin", "license": "MIT", "sizeEstimateMb": 15},
    ],
    "estimatedImageOverheadMb": 2200,
    "decision": "Keep isolated Piper CC-BY-4.0/CC0 ONNX (no PyTorch overhead) as primary CPU TTS in Phase 1 staging; Kokoro-82M is excluded from Phase 1 (PENDING_LEGAL_VERIFICATION) and MeloTTS remains optional only on high-RAM nodes.",
}


def is_piper_tts_enabled() -> bool:
    return os.getenv("SIMPLIFY_LIVE_ENABLE_PIPER", "true").strip().lower() == "true"


def resolve_hardware_profile() -> dict:
    profile = os.getenv("SIMPLIFY_LIVE_PROFILE", "cpu").lower()
    gpu_tts_enabled = os.getenv("ENABLE_CHATTERBOX_GPU", "false").lower() == "true"
    piper_enabled = is_piper_tts_enabled()
    cpu_tts_languages: list[str] = []
    subtitles_only: list[str] = []
    if piper_enabled:
        cpu_tts_languages.extend(["fr", "en", "de", "es", "pt"])
    else:
        subtitles_only.extend(["fr", "en", "de", "es", "pt"])
    if gpu_tts_enabled:
        cpu_tts_languages.extend(["it", "hi", "zh", "ja", "ar", "sw"])
    else:
        subtitles_only.extend(["it", "hi", "zh", "ja", "ar", "sw"])
    return {
        "profile": profile,
        "gpuTtsEnabled": gpu_tts_enabled,
        "piperTtsEnabled": piper_enabled,
        "kokoroExcludedPhase1": True,
        "readyVoiceLanguages": cpu_tts_languages,
        "subtitlesOnlyLanguages": subtitles_only,
    }


def select_verified_tts_component(
    lang: str,
    explicit_id: Optional[str],
    gpu_enabled: bool,
    piper_enabled: Optional[bool] = None,
) -> str:
    effective_piper = is_piper_tts_enabled() if piper_enabled is None else bool(piper_enabled)
    if explicit_id:
        lowered_explicit = explicit_id.lower().strip()
        if "ff_siwis" in lowered_explicit or "siwis" in lowered_explicit:
            raise LicenseComplianceError(
                "Kokoro voice 'ff_siwis' is excluded from commercial production due to University of Geneva SIWIS non-commercial terms."
            )
        if "libritts_r" in lowered_explicit or "lessac" in lowered_explicit:
            raise LicenseComplianceError(
                "Voice 'en_US-libritts_r-medium' is excluded because it is fine-tuned from 'en_US-lessac' (Blizzard 2013 Research-Only terms)."
            )
        if "kokoro" in lowered_explicit:
            raise LicenseComplianceError(
                "Kokoro-82M is excluded from Phase 1 staging (PENDING_LEGAL_VERIFICATION on voice corpora)."
            )
        if explicit_id.startswith("piper-") and not effective_piper:
            raise LicenseComplianceError(
                f"Piper component '{explicit_id}' is disabled (SIMPLIFY_LIVE_ENABLE_PIPER=false)."
            )
        return explicit_id
    normalized = (lang or "").lower().strip()
    if normalized == "fr":
        if not effective_piper:
            raise LicenseComplianceError(
                "French TTS requires piper-fr-mls-isolated (CC-BY-4.0 MLS French) with SIMPLIFY_LIVE_ENABLE_PIPER=true."
            )
        return "piper-fr-mls-isolated"
    if normalized == "en":
        if not effective_piper:
            raise LicenseComplianceError(
                "English TTS requires piper-en-libritts-isolated (CC-BY-4.0 LibriTTS OpenSLR 60) with SIMPLIFY_LIVE_ENABLE_PIPER=true."
            )
        return "piper-en-libritts-isolated"
    if normalized == "de":
        if not effective_piper:
            raise LicenseComplianceError(
                "German voice synthesis (piper-de-thorsten-isolated) requires SIMPLIFY_LIVE_ENABLE_PIPER=true."
            )
        return "piper-de-thorsten-isolated"
    if normalized in ("es", "pt"):
        if not effective_piper:
            raise LicenseComplianceError(
                f"TTS for '{normalized}' (piper-es-davefx-pt-faber-isolated) requires SIMPLIFY_LIVE_ENABLE_PIPER=true."
            )
        return "piper-es-davefx-pt-faber-isolated"
    if normalized in ("ar", "sw", "it", "hi", "ja", "zh"):
        if not gpu_enabled:
            raise LicenseComplianceError(
                f"Commercial voice synthesis for '{normalized}' requires GPU profile (chatterbox-multilingual-mit); Kokoro-82M is excluded from Phase 1."
            )
        return "chatterbox-multilingual-mit"
    raise LicenseComplianceError(f"No commercially verified TTS voice available for '{normalized}'.")


# Kokoro voices are HELD / EXCLUDED from Phase 1 staging and commercial production.
# "fr" (ff_siwis) is permanently excluded (SIWIS scientific/non-commercial contract),
# and the remaining 7 synthetic/unattributed voice packs are PENDING_LEGAL_VERIFICATION.
VERIFIED_KOKORO_VOICES: Dict[str, dict] = {}

VERIFIED_PIPER_VOICES: Dict[str, dict] = {
    "fr": {
        "model_file": "fr_FR-mls-medium.onnx",
        "config_file": "fr_FR-mls-medium.onnx.json",
        "speaker_id": None,
        "repo_license": "MIT (rhasspy/piper-voices)",
        "license": "CC-BY-4.0 (Multilingual LibriSpeech / LibriVox Public Domain, OpenSLR SLR94, Pratap et al. 2020)",
        "corpus_legal_status": "VERIFIED_COMMERCIAL_CC_BY_4_0",
        "attribution": "Pratap et al. (2020) Multilingual LibriSpeech (CC-BY-4.0, OpenSLR SLR94) / LibriVox Public Domain",
    },
    "en": {
        "model_file": "en_US-libritts-high.onnx",
        "config_file": "en_US-libritts-high.onnx.json",
        "speaker_id": 0,
        "num_speakers": 904,
        "repo_license": "MIT (rhasspy/piper-voices)",
        "license": "CC-BY-4.0 (LibriTTS OpenSLR 60 / Zen et al. 2019 — trained from scratch on train-clean-360, zero Lessac lineage)",
        "corpus_legal_status": "VERIFIED_COMMERCIAL_CC_BY_4_0",
        "attribution": "Zen et al. (2019) LibriTTS Corpus (CC-BY-4.0, OpenSLR 60) / LibriVox Public Domain",
    },
    "en_ljspeech": {
        "model_file": "en_US-ljspeech-medium.onnx",
        "config_file": "en_US-ljspeech-medium.onnx.json",
        "speaker_id": None,
        "repo_license": "MIT (rhasspy/piper-voices)",
        "license": "Public Domain (LJ Speech Dataset v1.1 / Keith Ito / LibriVox Public Domain)",
        "corpus_legal_status": "VERIFIED_COMMERCIAL_PUBLIC_DOMAIN",
        "attribution": "Keith Ito (2017) The LJ Speech Dataset (Public Domain)",
    },
    "de": {
        "model_file": "de_DE-thorsten-medium.onnx",
        "config_file": "de_DE-thorsten-medium.onnx.json",
        "speaker_id": None,
        "repo_license": "MIT (rhasspy/piper-voices)",
        "license": "CC0 1.0 (Thorsten Müller Neutral Dataset)",
        "corpus_legal_status": "VERIFIED_COMMERCIAL_CC0",
    },
    "es": {
        "model_file": "es_ES-davefx-medium.onnx",
        "config_file": "es_ES-davefx-medium.onnx.json",
        "speaker_id": None,
        "repo_license": "MIT (rhasspy/piper-voices)",
        "license": "CC0 1.0",
        "corpus_legal_status": "VERIFIED_COMMERCIAL_CC0",
    },
    "pt": {
        "model_file": "pt_BR-faber-medium.onnx",
        "config_file": "pt_BR-faber-medium.onnx.json",
        "speaker_id": None,
        "repo_license": "MIT (rhasspy/piper-voices)",
        "license": "CC0 1.0",
        "corpus_legal_status": "VERIFIED_COMMERCIAL_CC0",
    },
}

M2M100_SUPPORTED_LANGS = {
    "fr", "en", "ar", "es", "de", "pt", "it", "hi", "zh", "ja", "sw", "yo", "ha", "wo"
}


def get_verified_tts_voice_config(component_id: str, lang: str) -> dict:
    normalized_lang = (lang or "").lower().strip()
    if component_id == "kokoro-82m-v1-onnx":
        if normalized_lang == "fr":
            raise LicenseComplianceError(
                "Kokoro voice 'ff_siwis' (French) is excluded from commercial production due to SIWIS non-commercial license restrictions."
            )
        raise LicenseComplianceError(
            "Kokoro-82M is excluded from Phase 1 staging (PENDING_LEGAL_VERIFICATION on voice corpora). Use verified Piper voices."
        )
    if component_id == "piper-en-ljspeech-isolated":
        if normalized_lang != "en":
            raise LicenseComplianceError(f"piper-en-ljspeech-isolated supports only 'en', got '{normalized_lang}'.")
        return VERIFIED_PIPER_VOICES["en_ljspeech"]
    if component_id in (
        "piper-fr-mls-isolated",
        "piper-en-libritts-isolated",
        "piper-de-thorsten-isolated",
        "piper-es-davefx-pt-faber-isolated",
    ):
        cfg = VERIFIED_PIPER_VOICES.get(normalized_lang)
        if not cfg:
            raise LicenseComplianceError(
                f"No verified Piper commercial voice for language '{normalized_lang}'."
            )
        return cfg
    if component_id == "chatterbox-multilingual-mit":
        spec = COMMERCIAL_REGISTRY[component_id]
        if normalized_lang not in spec.supported_langs:
            raise LicenseComplianceError(
                f"Language '{normalized_lang}' not supported by Chatterbox Multilingual."
            )
        return {"language_id": normalized_lang, "attribution": "ResembleAI Chatterbox (MIT)"}
    raise LicenseComplianceError(f"Unsupported TTS component '{component_id}'.")



