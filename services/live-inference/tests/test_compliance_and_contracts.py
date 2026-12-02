"""Unit tests for Simplify Live Python compliance registry and LRU cache manager."""

import hashlib
import os
import sys
import tempfile
import unittest

SERVICE_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if SERVICE_ROOT not in sys.path:
    sys.path.insert(0, SERVICE_ROOT)

from app.registry import (
    COMMERCIAL_REGISTRY,
    LRURuntimeManager,
    LicenseComplianceError,
    M2M100_SUPPORTED_LANGS,
    assert_commercial_allowed,
    compute_file_sha256,
    get_verified_tts_voice_config,
    resolve_hardware_profile,
    select_verified_tts_component,
)


from scripts.fetch_verified_models import validate_provision_targets


class TestComplianceRegistry(unittest.TestCase):
    def test_provision_script_blocks_nc_and_excluded_models(self) -> None:
        valid = validate_provision_targets(
            ["whisper-ct2-small", "m2m100-418m-ct2", "piper-fr-mls-isolated", "piper-en-libritts-isolated"]
        )
        self.assertEqual(len(valid), 4)
        with self.assertRaises(ValueError):
            validate_provision_targets(["kokoro-82m-v1-onnx"])
        with self.assertRaises(ValueError):
            validate_provision_targets(["facebook/nllb-200-distilled-600M"])
        with self.assertRaises(ValueError):
            validate_provision_targets(["speecht5-clartts-ar-EXCLUDED"])
    def test_approved_core_models_pass(self) -> None:
        whisper = assert_commercial_allowed("whisper-ct2-small")
        self.assertEqual(whisper.license_id, "MIT")
        m2m = assert_commercial_allowed("m2m100-418m-ct2")
        self.assertEqual(m2m.license_id, "MIT")

    def test_excluded_nc_models_raise_compliance_error(self) -> None:
        for excluded_id in (
            "meta-mms-1b-all-EXCLUDED",
            "nllb-200-600m-EXCLUDED",
            "speecht5-clartts-ar-EXCLUDED",
            "meta-mms-tts-EXCLUDED",
            "kokoro-82m-v1-onnx",
            "kokoro-ff-siwis-EXCLUDED",
            "piper-en-libritts_r-EXCLUDED",
            "piper-unverified-voices-EXCLUDED",
            "facebook/nllb-200-distilled-600M",
            "en_US-libritts_r-medium",
            "en_US-lessac-medium",
            "ar_JO-kareem",
            "ff_siwis",
            "fr_FR-siwis",
            "fr_FR-tom",
            "fr_FR-upmc",
        ):
            with self.assertRaises(LicenseComplianceError):
                assert_commercial_allowed(excluded_id, in_isolated_tts_worker=True, gpu_enabled=True)

    def test_gpl_isolated_models_blocked_in_core_worker(self) -> None:
        with self.assertRaises(LicenseComplianceError):
            assert_commercial_allowed("piper-de-thorsten-isolated", in_isolated_tts_worker=False)
        with self.assertRaises(LicenseComplianceError):
            assert_commercial_allowed("piper-fr-mls-isolated", in_isolated_tts_worker=False)
        spec_de = assert_commercial_allowed("piper-de-thorsten-isolated", in_isolated_tts_worker=True)
        self.assertEqual(spec_de.license_id, "CC0")
        spec_fr = assert_commercial_allowed("piper-fr-mls-isolated", in_isolated_tts_worker=True)
        self.assertEqual(spec_fr.license_id, "CC-BY-4.0")

    def test_chatterbox_arabic_blocked_without_gpu(self) -> None:
        with self.assertRaises(LicenseComplianceError):
            select_verified_tts_component("ar", None, gpu_enabled=False)
        selected = select_verified_tts_component("ar", None, gpu_enabled=True)
        self.assertEqual(selected, "chatterbox-multilingual-mit")

    def test_verified_tts_voice_allowlist_and_exclusions(self) -> None:
        # Kokoro-82M (all voices including ff_siwis) and libritts_r (Lessac fine-tune) are blocked
        with self.assertRaises(LicenseComplianceError):
            get_verified_tts_voice_config("kokoro-82m-v1-onnx", "fr")
        with self.assertRaises(LicenseComplianceError):
            get_verified_tts_voice_config("kokoro-82m-v1-onnx", "en")
        with self.assertRaises(LicenseComplianceError):
            select_verified_tts_component("en", "en_US-libritts_r-medium", gpu_enabled=False, piper_enabled=True)
        with self.assertRaises(LicenseComplianceError):
            select_verified_tts_component("fr", None, gpu_enabled=False, piper_enabled=False)
        with self.assertRaises(LicenseComplianceError):
            select_verified_tts_component("en", None, gpu_enabled=False, piper_enabled=False)

        # Verified Phase 1 FR voice: piper-fr-mls-isolated (Multilingual LibriSpeech French, CC-BY-4.0)
        selected_fr = select_verified_tts_component("fr", None, gpu_enabled=False, piper_enabled=True)
        self.assertEqual(selected_fr, "piper-fr-mls-isolated")
        fr_voice = get_verified_tts_voice_config("piper-fr-mls-isolated", "fr")
        self.assertEqual(fr_voice["model_file"], "fr_FR-mls-medium.onnx")
        self.assertIn("CC-BY-4.0", fr_voice["license"])
        self.assertEqual(fr_voice["corpus_legal_status"], "VERIFIED_COMMERCIAL_CC_BY_4_0")

        # Verified Phase 1 EN voice: piper-en-libritts-isolated (LibriTTS High OpenSLR 60, CC-BY-4.0, speaker_id=0)
        selected_en = select_verified_tts_component("en", None, gpu_enabled=False, piper_enabled=True)
        self.assertEqual(selected_en, "piper-en-libritts-isolated")
        en_voice = get_verified_tts_voice_config("piper-en-libritts-isolated", "en")
        self.assertEqual(en_voice["model_file"], "en_US-libritts-high.onnx")
        self.assertEqual(en_voice["speaker_id"], 0)
        self.assertIn("CC-BY-4.0", en_voice["license"])
        self.assertEqual(en_voice["corpus_legal_status"], "VERIFIED_COMMERCIAL_CC_BY_4_0")

        # Verified optional Public Domain EN fallback: piper-en-ljspeech-isolated
        lj_voice = get_verified_tts_voice_config("piper-en-ljspeech-isolated", "en")
        self.assertEqual(lj_voice["model_file"], "en_US-ljspeech-medium.onnx")
        self.assertEqual(lj_voice["corpus_legal_status"], "VERIFIED_COMMERCIAL_PUBLIC_DOMAIN")

        de_voice = get_verified_tts_voice_config("piper-de-thorsten-isolated", "de")
        self.assertEqual(de_voice["model_file"], "de_DE-thorsten-medium.onnx")
        self.assertEqual(de_voice["corpus_legal_status"], "VERIFIED_COMMERCIAL_CC0")
        with self.assertRaises(LicenseComplianceError):
            get_verified_tts_voice_config("kokoro-82m-v1-onnx", "de")
        with self.assertRaises(LicenseComplianceError):
            get_verified_tts_voice_config("piper-de-thorsten-isolated", "ar")
        self.assertIn("fr", M2M100_SUPPORTED_LANGS)
        self.assertIn("ar", M2M100_SUPPORTED_LANGS)

    def test_kokoro_voices_npz_builder_excludes_ff_siwis(self) -> None:
        import zipfile
        from scripts.fetch_verified_models import _normalize_kokoro_artifacts

        with tempfile.TemporaryDirectory() as tmpdir:
            voices_dir = os.path.join(tmpdir, "voices")
            os.makedirs(voices_dir, exist_ok=True)
            dummy_bytes = b"\x00\x00\x80\x3f" * (510 * 256)  # 522,240 bytes (float32 1.0)
            with open(os.path.join(voices_dir, "af_heart.bin"), "wb") as f1:
                f1.write(dummy_bytes)
            with open(os.path.join(voices_dir, "ff_siwis.bin"), "wb") as f2:
                f2.write(dummy_bytes)

            _normalize_kokoro_artifacts(tmpdir)
            bundle_path = os.path.join(tmpdir, "voices-v1.0.bin")
            self.assertTrue(os.path.isfile(bundle_path))
            self.assertFalse(os.path.exists(os.path.join(voices_dir, "ff_siwis.bin")))
            with zipfile.ZipFile(bundle_path, "r") as zf:
                names = zf.namelist()
                self.assertIn("af_heart.npy", names)
                self.assertNotIn("ff_siwis.npy", names)
                npy_data = zf.read("af_heart.npy")
                self.assertTrue(npy_data.startswith(b"\x93NUMPY\x01\x00"))
                self.assertIn(b"(510, 1, 256)", npy_data[:128])

    def test_lru_cache_eviction_and_unloader(self) -> None:
        unloaded: list[str] = []
        cache = LRURuntimeManager(max_loaded=2)
        cache.put("m1", {"id": 1}, unloader=lambda _: unloaded.append("m1"))
        cache.put("m2", {"id": 2}, unloader=lambda _: unloaded.append("m2"))
        self.assertEqual(cache.get("m1"), {"id": 1})
        cache.put("m3", {"id": 3}, unloader=lambda _: unloaded.append("m3"))
        self.assertEqual(cache.eviction_count, 1)
        self.assertEqual(unloaded, ["m2"])
        self.assertEqual(cache.keys(), ["m1", "m3"])

    def test_sha256_checksum_verification(self) -> None:
        payload = b"simplify-live-onnx-weights-check"
        expected = hashlib.sha256(payload).hexdigest()
        with tempfile.NamedTemporaryFile(delete=True) as tmp:
            tmp.write(payload)
            tmp.flush()
            self.assertEqual(compute_file_sha256(tmp.name), expected)

    def test_hardware_profile_honesty_cpu_vs_gpu(self) -> None:
        old_val = os.environ.get("ENABLE_CHATTERBOX_GPU")
        try:
            os.environ["ENABLE_CHATTERBOX_GPU"] = "false"
            cpu = resolve_hardware_profile()
            self.assertNotIn("ar", cpu["readyVoiceLanguages"])
            self.assertIn("ar", cpu["subtitlesOnlyLanguages"])

            os.environ["ENABLE_CHATTERBOX_GPU"] = "true"
            gpu = resolve_hardware_profile()
            self.assertIn("ar", gpu["readyVoiceLanguages"])
        finally:
            if old_val is None:
                os.environ.pop("ENABLE_CHATTERBOX_GPU", None)
            else:
                os.environ["ENABLE_CHATTERBOX_GPU"] = old_val


if __name__ == "__main__":
    unittest.main()
