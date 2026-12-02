#!/usr/bin/env bash
# ==============================================================================
# Simplify Live — Step 5: Real Audio End-to-End Benchmark (FR <-> EN)
# ==============================================================================
# Executes real audio inference against the live internal staging engines:
# - faster-whisper-small CT2 INT8 (/v1/asr)
# - M2M100-418M CT2 INT8 (/v1/translate)
# - Piper ONNX FR (fr_FR-mls-medium, CC-BY-4.0) & EN (en_US-libritts-high, CC-BY-4.0) (/v1/tts)
#
# Measures and writes to benchmark-report.json & benchmark-report.md:
# - Cold model load & SHA-256 verification latency on GCS FUSE (/v1/models/warmup)
# - Warm model lookup latency
# - Real ASR latency (FR & EN spoken WAV files)
# - Real MT latency (FR->EN & EN->FR)
# - Real TTS synthesis latency (FR & EN WAV generation)
# - End-to-end turn latency (ASR + MT + TTS) with P50, P95, Mean, Min, Max
#
# NEVER produces simulated data: fails with exit code 1 if engines are not ready.
# ==============================================================================
set -euo pipefail

PROD_PROJECT_ID="vendoo-dfbad"
ALLOWED_STAGING_REGEX='^simplify-live-stg-[a-z0-9-]+$'
STAGING_PROJECT_ID="${STAGING_PROJECT_ID:-}"
CORE_INFERENCE_URL="${SIMPLIFY_LIVE_INFERENCE_URL:-http://127.0.0.1:18100}"
ITERATIONS="${BENCHMARK_ITERATIONS:-5}"
REPORT_DIR="${BENCHMARK_REPORT_DIR:-./artifacts/staging-benchmark}"

if [[ -n "${STAGING_PROJECT_ID}" ]]; then
  LOWER_ID="$(echo "${STAGING_PROJECT_ID}" | tr '[:upper:]' '[:lower:]')"
  if [[ "${LOWER_ID}" == "${PROD_PROJECT_ID}" ]] || [[ "${LOWER_ID}" == *"vendoo"* ]] || [[ "${LOWER_ID}" == *"prod"* ]]; then
    echo "[BLOCAGE SÉCURITÉ ABSOLU] Interdit sur '${STAGING_PROJECT_ID}' (projet de production '${PROD_PROJECT_ID}' protégé)."
    exit 1
  fi
  if [[ ! "${STAGING_PROJECT_ID}" =~ ${ALLOWED_STAGING_REGEX} ]]; then
    echo "[BLOCAGE SÉCURITÉ] STAGING_PROJECT_ID ('${STAGING_PROJECT_ID}') ne respecte pas le motif requis : ${ALLOWED_STAGING_REGEX}"
    exit 1
  fi
  CURRENT_GCLOUD_PROJECT="$(gcloud config get-value project 2>/dev/null || true)"
  if [[ "${CURRENT_GCLOUD_PROJECT}" == "${PROD_PROJECT_ID}" ]]; then
    echo "[BLOCAGE SÉCURITÉ] gcloud pointe actuellement sur '${PROD_PROJECT_ID}' !"
    exit 1
  fi
fi

if [[ -z "${SIMPLIFY_LIVE_INTERNAL_SECRET:-}" ]] && [[ -n "${STAGING_PROJECT_ID}" ]]; then
  echo "-> Récupération du secret interne depuis Secret Manager (${STAGING_PROJECT_ID})..."
  export SIMPLIFY_LIVE_INTERNAL_SECRET="$(gcloud secrets versions access latest \
    --secret=simplify-live-internal-secret-staging \
    --project="${STAGING_PROJECT_ID}")"
fi

if [[ -z "${SIMPLIFY_LIVE_INTERNAL_SECRET:-}" ]]; then
  echo "[ERREUR] SIMPLIFY_LIVE_INTERNAL_SECRET doit être défini (ou STAGING_PROJECT_ID fourni pour lecture Secret Manager)."
  exit 1
fi

mkdir -p "${REPORT_DIR}"

echo "=================================================================="
echo "SIMPLIFY LIVE — BENCHMARK AUDIO RÉEL (ASR + MT + TTS)"
echo "  Endpoint Core : ${CORE_INFERENCE_URL}"
echo "  Itérations/dir: ${ITERATIONS} (FR->EN et EN->FR)"
echo "  Dossier sortie: ${REPORT_DIR}"
echo "=================================================================="

npx tsx scripts/staging/real-audio-benchmark-runner.ts \
  --url "${CORE_INFERENCE_URL}" \
  --iterations "${ITERATIONS}" \
  --out-dir "${REPORT_DIR}" "$@"
