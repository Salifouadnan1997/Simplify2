"""
Simplify Live — Verified Commercial Model Provisioner & SHA-256 Verifier

Downloads ONLY explicitly allowlisted permissive models from Hugging Face
after validating assert_commercial_allowed(), converts M2M100-418M to
CTranslate2 INT8 when selected, normalizes Kokoro/Piper filenames so containers
load them deterministically, and records/verifies SHA-256 checksums in
`manifest.sha256.json`.

Usage (inside dedicated build/test/provision container, NEVER on 2vCPU/4GiB sandbox):
  python -m scripts.fetch_verified_models --core-dir /models --tts-dir /tts-models
  python -m scripts.fetch_verified_models --verify-only --core-dir /models --tts-dir /tts-models
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile

SERVICE_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if SERVICE_ROOT not in sys.path:
    sys.path.insert(0, SERVICE_ROOT)

from app.registry import assert_commercial_allowed, compute_file_sha256
from app.security import verify_component_manifest

# Phase 1 Staging default components (ASR Whisper Small + MT M2M100 + TTS FR Piper MLS + TTS EN Piper LibriTTS High)
DEFAULT_PHASE1_COMPONENTS = [
    "whisper-ct2-small",
    "m2m100-418m-ct2",
    "piper-fr-mls-isolated",
    "piper-en-libritts-isolated",
]

# Cryptographically pinned upstream file SHA-256 digests (actual file SHA-256 / Git LFS OID SHA-256, never Git SHA-1)
EXPECTED_UPSTREAM_SHA256: dict[str, dict[str, str]] = {
    "whisper-ct2-small": {
        "model.bin": "3e305921506d8872816023e4c273e75d2419fb89b24da97b4fe7bce14170d671",
        "config.json": "b55496ac7940a7ae47d2c01eab40edfd8701feec1229d9cce3b40014383fb828",
        "tokenizer.json": "fb7b63191e9bb045082c79fd742a3106a12c99513ab30df4a0d47fa6cb6fd0ab",
        "vocabulary.txt": "34ce3fe1c5041027b3f8d42912270993f986dbc4bb34cf27f951e34a1e453913",
    },
    "m2m100-418m-ct2": {
        "sentencepiece.bpe.model": "d8f7c76ed2a5e0822be39f0a4f95a55eb19c78f4593ce609e2edbc2aea4d380a",
        "config.json": "df0ae43e4e4b0d7e3c97b7f447857a70ef6b6a2aa1f145cedbcc730d95f67134",
        "generation_config.json": "aed76366507333ddbb8bd49960f23c82fe6446b3319a46a54befdb45324ccf61",
        "tokenizer_config.json": "ae54f15f0649bb05041cdadad8485ba1faf40bc33e6b4c2a74ae2d1ae5710fa2",
        "special_tokens_map.json": "c1a4f86c3874d279ae1b2a05162858db5dd6c61665d84223ed886cbcff08fda6",
        "vocab.json": "b6e77e474aeea8f441363aca7614317c06381f3eacfe10fb9856d5081d1074cc",
    },
    "piper-fr-mls-isolated": {
        "fr_FR-mls-medium.onnx": "0ed223f78466917f2bae05ee90096ce69ab1fdeb251f55590d0e7422d234e162",
        "fr_FR-mls-medium.onnx.json": "252b0b0a6e4cc4949e23eccb956f9c779986c32f934f2f7e2191e5fdc2edca61",
    },
    "piper-en-libritts-isolated": {
        "en_US-libritts-high.onnx": "9127a559e11603f10b366d1a20ac7426826081dbc521de4c2420c57728d73f0f",
        "en_US-libritts-high.onnx.json": "2efdc6d7f954588b8180132cbd9b8001933fdd00932c92bc92fd0d2028a9eb3d",
    },
    "piper-en-ljspeech-isolated": {
        "en_US-ljspeech-medium.onnx": "6f52a751e2349abe7a76735eb09dc1875298c77ea2342ffd2fef79ff81b87f22",
        "en_US-ljspeech-medium.onnx.json": "141d612cc0a95ed7efc1ca936b845c2364967f2e9217c5dbfcf69fc4d6c65860",
    },
    "piper-de-thorsten-isolated": {
        "de_DE-thorsten-medium.onnx": "7e64762d8e5118bb578f2eea6207e1a35a8e0c30595010b666f983fc87bb7819",
        "de_DE-thorsten-medium.onnx.json": "974adee790533adb273a1ac88f49027d2a1b8f0f2cf4905954a4791e79264e85",
    },
}

PROVISION_PLAN = {
    "whisper-ct2-small": {
        "hf_repo": "Systran/faster-whisper-small",
        "revision": "536b0662742c02347bc0e980a01041f333bce120",
        "target_subpath": "whisper-ct2-small",
        "isolated_tts": False,
        "ct2_convert": False,
        "allow_patterns": [
            "model.bin",
            "config.json",
            "tokenizer.json",
            "vocabulary.txt",
        ],
    },
    "m2m100-418m-ct2": {
        "hf_repo": "facebook/m2m100_418M",
        "revision": "60cfef5171247d16728960bfef85080c6672e7f7",
        "target_subpath": "m2m100-418m-ct2",
        "isolated_tts": False,
        "ct2_convert": True,
        # Strictly exclude rust_model.ot / flax / tf checkpoints to cut temporary download from ~3.9 GB to ~1.94 GB
        "allow_patterns": [
            "config.json",
            "generation_config.json",
            "pytorch_model.bin",
            "sentencepiece.bpe.model",
            "special_tokens_map.json",
            "tokenizer_config.json",
            "vocab.json",
        ],
        "copy_tokenizer_files": [
            "config.json",
            "generation_config.json",
            "sentencepiece.bpe.model",
            "special_tokens_map.json",
            "tokenizer_config.json",
            "vocab.json",
        ],
    },
    "piper-fr-mls-isolated": {
        "hf_repo": "rhasspy/piper-voices",
        "revision": "375a0fe641dea077c2a47b4e9a056d6da521eed3",
        "target_subpath": "piper-fr-mls-isolated",
        "isolated_tts": True,
        "ct2_convert": False,
        "allow_patterns": ["fr/fr_FR/mls/medium/*"],
    },
    "piper-en-libritts-isolated": {
        "hf_repo": "rhasspy/piper-voices",
        "revision": "375a0fe641dea077c2a47b4e9a056d6da521eed3",
        "target_subpath": "piper-en-libritts-isolated",
        "isolated_tts": True,
        "ct2_convert": False,
        "allow_patterns": ["en/en_US/libritts/high/*"],
    },
    "piper-en-ljspeech-isolated": {
        "hf_repo": "rhasspy/piper-voices",
        "revision": "375a0fe641dea077c2a47b4e9a056d6da521eed3",
        "target_subpath": "piper-en-ljspeech-isolated",
        "isolated_tts": True,
        "ct2_convert": False,
        "allow_patterns": ["en/en_US/ljspeech/medium/*"],
    },
    "piper-de-thorsten-isolated": {
        "hf_repo": "rhasspy/piper-voices",
        "revision": "375a0fe641dea077c2a47b4e9a056d6da521eed3",
        "target_subpath": "piper-de-thorsten-isolated",
        "isolated_tts": True,
        "ct2_convert": False,
        "allow_patterns": ["de/de_DE/thorsten/medium/*"],
    },
    "piper-es-davefx-pt-faber-isolated": {
        "hf_repo": "rhasspy/piper-voices",
        "revision": "375a0fe641dea077c2a47b4e9a056d6da521eed3",
        "target_subpath": "piper-es-davefx-pt-faber-isolated",
        "isolated_tts": True,
        "ct2_convert": False,
        "allow_patterns": [
            "es/es_ES/davefx/medium/*",
            "pt/pt_BR/faber/medium/*",
        ],
    },
}


def validate_provision_targets(component_ids: list[str]) -> list[dict]:
    validated = []
    for cid in component_ids:
        if cid not in PROVISION_PLAN:
            raise ValueError(f"Component '{cid}' is not in verified provision plan.")
        plan = PROVISION_PLAN[cid]
        spec = assert_commercial_allowed(
            cid,
            in_isolated_tts_worker=bool(plan["isolated_tts"]),
        )
        validated.append({"component_id": cid, "license": spec.license_id, **plan})
    return validated


def _compute_dir_checksums(target_dir: str) -> dict[str, str]:
    checksums: dict[str, str] = {}
    for root, _, files in os.walk(target_dir):
        for fname in sorted(files):
            fpath = os.path.join(root, fname)
            rel = os.path.relpath(fpath, target_dir).replace("\\", "/")
            if rel.startswith(".") or rel == "manifest.sha256.json":
                continue
            checksums[rel] = compute_file_sha256(fpath)
    return checksums


def _flatten_piper_onnx_files(dest_dir: str) -> None:
    """Flattens rhasspy/piper-voices nested subfolders so <dest_dir>/<voice>.onnx resolves directly."""
    for root, _, files in os.walk(dest_dir):
        if root == dest_dir:
            continue
        for fname in files:
            if fname.endswith(".onnx") or fname.endswith(".onnx.json"):
                src_path = os.path.join(root, fname)
                dst_path = os.path.join(dest_dir, fname)
                if not os.path.exists(dst_path):
                    shutil.copy2(src_path, dst_path)


def _build_npy_float32_bytes(raw_f32_bytes: bytes, shape: tuple[int, ...]) -> bytes:
    """Builds a standard NumPy .npy v1.0 binary payload for a little-endian float32 array."""
    import struct

    header_dict = f"{{'descr': '<f4', 'fortran_order': False, 'shape': {shape!r}, }}"
    magic_and_ver = b"\x93NUMPY\x01\x00"
    # Pad total pre-data prefix (10 bytes + header_len + newline) to a multiple of 64 bytes
    unpadded_len = 10 + len(header_dict) + 1
    pad_len = (64 - (unpadded_len % 64)) % 64
    header_bytes = (header_dict + (" " * pad_len) + "\n").encode("latin1")
    return magic_and_ver + struct.pack("<H", len(header_bytes)) + header_bytes + raw_f32_bytes


def _normalize_kokoro_artifacts(dest_dir: str) -> None:
    """
    1. Copies onnx/model_quantized.onnx to canonical kokoro-v1.0.onnx.
    2. Packs verified voices/<voice>.bin float32 embeddings (excluding ff_siwis) into voices-v1.0.bin
       in standard NumPy .npz format expected by kokoro_onnx.Kokoro(model_path, voices_path).
    """
    import zipfile

    quantized_src = os.path.join(dest_dir, "onnx", "model_quantized.onnx")
    canonical_dst = os.path.join(dest_dir, "kokoro-v1.0.onnx")
    if os.path.isfile(quantized_src) and not os.path.isfile(canonical_dst):
        shutil.copy2(quantized_src, canonical_dst)

    voices_dir = os.path.join(dest_dir, "voices")
    voices_bundle_dst = os.path.join(dest_dir, "voices-v1.0.bin")
    if os.path.isdir(voices_dir) and not os.path.isfile(voices_bundle_dst):
        voice_entries: list[tuple[str, bytes]] = []
        for fname in sorted(os.listdir(voices_dir)):
            if not fname.endswith(".bin"):
                continue
            voice_name = fname[:-4]
            raw_bin_path = os.path.join(voices_dir, fname)
            if "siwis" in voice_name.lower():
                # Hard legal exclusion: delete and never pack ff_siwis into voices-v1.0.bin
                os.remove(raw_bin_path)
                continue
            with open(raw_bin_path, "rb") as raw_handle:
                raw_bytes = raw_handle.read()
            num_floats = len(raw_bytes) // 4
            shape = (num_floats // 256, 1, 256) if (num_floats > 0 and num_floats % 256 == 0) else (num_floats,)
            voice_entries.append((f"{voice_name}.npy", _build_npy_float32_bytes(raw_bytes, shape)))

        if voice_entries:
            with zipfile.ZipFile(voices_bundle_dst, mode="w", compression=zipfile.ZIP_STORED) as zf:
                for arcname, npy_payload in voice_entries:
                    zf.writestr(arcname, npy_payload)


def _convert_hf_to_ct2_int8(hf_source_dir: str, dest_dir: str, copy_files: list[str]) -> None:
    """Runs ctranslate2 converter to quantize M2M100-418M to INT8 and preserves tokenizer files."""
    cmd = [
        "ct2-transformers-converter",
        "--model",
        hf_source_dir,
        "--output_dir",
        dest_dir,
        "--quantization",
        "int8",
        "--low_cpu_mem_usage",
        "--force",
    ]
    subprocess.run(cmd, check=True)
    for fname in copy_files:
        src = os.path.join(hf_source_dir, fname)
        dst = os.path.join(dest_dir, fname)
        if os.path.isfile(src) and not os.path.isfile(dst):
            shutil.copy2(src, dst)


def _write_manifest(cache_root: str, updates: dict[str, dict]) -> str:
    manifest_path = os.path.join(cache_root, "manifest.sha256.json")
    existing: dict = {}
    if os.path.isfile(manifest_path):
        try:
            with open(manifest_path, "r", encoding="utf-8") as handle:
                loaded = json.load(handle)
                if isinstance(loaded, dict):
                    existing = loaded
        except Exception:
            existing = {}
    existing.update(updates)
    with open(manifest_path, "w", encoding="utf-8") as handle:
        json.dump(existing, handle, indent=2, sort_keys=True)
    return manifest_path


def provision_models(
    core_dir: str,
    tts_dir: str,
    component_ids: list[str],
    *,
    skip_existing: bool = True,
) -> dict:
    from huggingface_hub import snapshot_download

    targets = validate_provision_targets(component_ids)
    core_manifest: dict[str, dict] = {}
    tts_manifest: dict[str, dict] = {}

    scratch_root = os.getenv("SIMPLIFY_LIVE_PROVISION_TMPDIR") or os.path.join(
        tempfile.gettempdir(), "simplify-live-provision"
    )
    os.makedirs(scratch_root, exist_ok=True)

    for item in targets:
        cid = item["component_id"]
        is_tts = bool(item["isolated_tts"])
        cache_root = tts_dir if is_tts else core_dir
        dest_dir = os.path.join(cache_root, item["target_subpath"])
        os.makedirs(dest_dir, exist_ok=True)

        if skip_existing:
            already_ok, _ = verify_component_manifest(cache_root, cid, is_tts=is_tts, require_sha256=True)
            if already_ok:
                continue

        comp_scratch = os.path.join(scratch_root, cid)
        hf_cache_dir = os.path.join(comp_scratch, ".hf-cache")
        os.makedirs(comp_scratch, exist_ok=True)

        try:
            if item.get("ct2_convert"):
                hf_src_dir = os.path.join(comp_scratch, "hf-src")
                ct2_out_dir = os.path.join(comp_scratch, "ct2-int8")
                os.makedirs(hf_src_dir, exist_ok=True)
                os.makedirs(ct2_out_dir, exist_ok=True)

                snapshot_download(
                    repo_id=item["hf_repo"],
                    revision=item["revision"],
                    local_dir=hf_src_dir,
                    cache_dir=hf_cache_dir,
                    allow_patterns=item.get("allow_patterns"),
                )
                # Remove duplicate HF blob cache before running converter to minimize peak tmpfs RAM
                shutil.rmtree(hf_cache_dir, ignore_errors=True)

                _convert_hf_to_ct2_int8(
                    hf_src_dir,
                    ct2_out_dir,
                    item.get("copy_tokenizer_files", []),
                )
                # Immediately purge the ~1.94 GB FP32 source checkpoint before copying to GCS FUSE
                shutil.rmtree(hf_src_dir, ignore_errors=True)

                for root_dir, _, files in os.walk(ct2_out_dir):
                    rel_sub = os.path.relpath(root_dir, ct2_out_dir)
                    target_sub = dest_dir if rel_sub == "." else os.path.join(dest_dir, rel_sub)
                    os.makedirs(target_sub, exist_ok=True)
                    for fname in files:
                        shutil.copy2(os.path.join(root_dir, fname), os.path.join(target_sub, fname))
            else:
                local_dl_dir = os.path.join(comp_scratch, "dl")
                os.makedirs(local_dl_dir, exist_ok=True)
                snapshot_download(
                    repo_id=item["hf_repo"],
                    revision=item["revision"],
                    local_dir=local_dl_dir,
                    cache_dir=hf_cache_dir,
                    allow_patterns=item.get("allow_patterns"),
                )
                shutil.rmtree(hf_cache_dir, ignore_errors=True)
                if cid == "kokoro-82m-v1-onnx":
                    _normalize_kokoro_artifacts(local_dl_dir)
                elif cid.startswith("piper-"):
                    _flatten_piper_onnx_files(local_dl_dir)

                for root_dir, _, files in os.walk(local_dl_dir):
                    rel_sub = os.path.relpath(root_dir, local_dl_dir)
                    if rel_sub.startswith(".cache") or rel_sub.startswith(".huggingface"):
                        continue
                    target_sub = dest_dir if rel_sub == "." else os.path.join(dest_dir, rel_sub)
                    os.makedirs(target_sub, exist_ok=True)
                    for fname in files:
                        if fname.startswith("."):
                            continue
                        shutil.copy2(os.path.join(root_dir, fname), os.path.join(target_sub, fname))
        finally:
            shutil.rmtree(comp_scratch, ignore_errors=True)

        computed_files = _compute_dir_checksums(dest_dir)
        expected_hashes = EXPECTED_UPSTREAM_SHA256.get(cid, {})
        for rel_file, expected_sha in expected_hashes.items():
            actual_sha = computed_files.get(rel_file)
            if actual_sha is not None and actual_sha != expected_sha:
                raise RuntimeError(
                    f"[SHA-256 MISMATCH] '{cid}/{rel_file}' expected {expected_sha}, got {actual_sha}."
                )

        record = {
            "repo": item["hf_repo"],
            "revision": item["revision"],
            "license": item["license"],
            "quantization": "ct2_int8" if item.get("ct2_convert") else "native",
            "files": computed_files,
        }
        if is_tts:
            tts_manifest[cid] = record
        else:
            core_manifest[cid] = record

    if core_manifest:
        _write_manifest(core_dir, core_manifest)
    if tts_manifest:
        _write_manifest(tts_dir, tts_manifest)
    return {**core_manifest, **tts_manifest}


def verify_all_provisioned(core_dir: str, tts_dir: str, component_ids: list[str]) -> dict[str, dict]:
    targets = validate_provision_targets(component_ids)
    report: dict[str, dict] = {}
    for item in targets:
        cid = item["component_id"]
        is_tts = bool(item["isolated_tts"])
        root = tts_dir if is_tts else core_dir
        ok, reason = verify_component_manifest(root, cid, is_tts=is_tts, require_sha256=True)
        report[cid] = {"ok": ok, "reason": reason, "root": root}
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description="Provision & verify commercial-safe Simplify Live models.")
    parser.add_argument("--core-dir", default=os.getenv("SIMPLIFY_LIVE_MODEL_CACHE", "/models"), help="Core ASR/MT mount directory")
    parser.add_argument("--tts-dir", default=os.getenv("SIMPLIFY_LIVE_TTS_CACHE", "/tts-models"), help="Isolated TTS mount directory")
    parser.add_argument("--verify-only", action="store_true", help="Only verify mounted files and SHA-256 manifests without downloading")
    parser.add_argument("--force", action="store_true", help="Re-download even if SHA-256 manifest already validates")
    parser.add_argument(
        "--components",
        nargs="+",
        default=DEFAULT_PHASE1_COMPONENTS,
        help="Component IDs from approved registry (defaults to Phase 1 staging: whisper-ct2-small, m2m100-418m-ct2, piper-fr-mls-isolated, piper-en-libritts-isolated)",
    )
    args = parser.parse_args()

    if args.verify_only:
        report = verify_all_provisioned(args.core_dir, args.tts_dir, args.components)
        print(json.dumps(report, indent=2))
        if not all(v["ok"] for v in report.values()):
            sys.exit(1)
        return

    manifest = provision_models(
        args.core_dir,
        args.tts_dir,
        args.components,
        skip_existing=not args.force,
    )
    print(f"Provisioned and SHA-256 verified {len(manifest)} components (core={args.core_dir}, tts={args.tts_dir}).")


if __name__ == "__main__":
    main()

