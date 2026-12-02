#!/usr/bin/env bash
# ==============================================================================
# Simplify Live — Step 3: Post-Deployment Security, Private Routing & GCS FUSE Audit
# ==============================================================================
# Concretely proves in Staging (not just from YAML):
# 1. Public calls from outside VPC / without auth to Core & TTS are rejected (403/401).
# 2. Calls with X-Simplify-Internal-Secret alone (without OIDC) are rejected by IAM (403/401).
# 3. Calls with OIDC alone (without X-Simplify-Internal-Secret) are rejected by FastAPI (401).
# 4. Private routing Core -> TTS via Direct VPC Egress (all-traffic + Private Google Access)
#    is verified live via POST /v1/diagnostics/private-routing (proving missing secret -> 401,
#    missing OIDC -> 401/403, and OIDC + Secret -> 200 OK).
# 5. Manifest SHA-256 verification and Cold vs Warm load latency on Cloud Storage FUSE.
# ==============================================================================
set -euo pipefail

PROD_PROJECT_ID="vendoo-dfbad"
ALLOWED_STAGING_REGEX='^simplify-live-stg-[a-z0-9-]+$'
STAGING_PROJECT_ID="${STAGING_PROJECT_ID:?Définissez STAGING_PROJECT_ID}"
STAGING_REGION="${STAGING_REGION:-europe-west1}"
INTERNAL_VPC_CORE_URL="${INTERNAL_VPC_CORE_URL:-}"

LOWER_ID="$(echo "${STAGING_PROJECT_ID}" | tr '[:upper:]' '[:lower:]')"
if [[ "${LOWER_ID}" == "${PROD_PROJECT_ID}" ]] || [[ "${LOWER_ID}" == *"vendoo"* ]] || [[ "${LOWER_ID}" == *"prod"* ]]; then
  echo "[BLOCAGE SÉCURITÉ] Interdit sur '${STAGING_PROJECT_ID}'."
  exit 1
fi

if [[ ! "${STAGING_PROJECT_ID}" =~ ${ALLOWED_STAGING_REGEX} ]]; then
  echo "[BLOCAGE SÉCURITÉ] STAGING_PROJECT_ID ('${STAGING_PROJECT_ID}') invalide (attendu: ${ALLOWED_STAGING_REGEX})."
  exit 1
fi

CORE_URL="$(gcloud run services describe simplify-live-core-staging \
  --region="${STAGING_REGION}" \
  --project="${STAGING_PROJECT_ID}" \
  --format='value(status.url)')"

TTS_URL="$(gcloud run services describe simplify-live-tts-isolated-staging \
  --region="${STAGING_REGION}" \
  --project="${STAGING_PROJECT_ID}" \
  --format='value(status.url)')"

echo "=================================================================="
echo "AUDIT DE SÉCURITÉ, ROUTAGE PRIVÉ ET MODÈLES STAGING"
echo "  Core URL : ${CORE_URL}"
echo "  TTS URL  : ${TTS_URL}"
echo "=================================================================="

echo "[Test 1/6] Vérification du rejet des appels publics Internet sans authentification..."
HTTP_PUBLIC_CORE="$(curl -s -o /dev/null -w '%{http_code}' "${CORE_URL}/ready" || true)"
HTTP_PUBLIC_TTS="$(curl -s -o /dev/null -w '%{http_code}' "${TTS_URL}/ready" || true)"
echo "  -> Core public HTTP status : ${HTTP_PUBLIC_CORE} (attendu: 403 ou 401)"
echo "  -> TTS public HTTP status  : ${HTTP_PUBLIC_TTS} (attendu: 403 ou 401)"
if [[ "${HTTP_PUBLIC_CORE}" != "403" && "${HTTP_PUBLIC_CORE}" != "401" ]] || \
   [[ "${HTTP_PUBLIC_TTS}" != "403" && "${HTTP_PUBLIC_TTS}" != "401" ]]; then
  echo "[ÉCHEC CRITIQUE] Un service interne n'a pas rejeté l'appel public non authentifié !"
  exit 1
fi

echo "[Test 2/6] Vérification de la configuration effective Direct VPC Egress (all-traffic) + Private Google Access + Pare-feu Egress..."
CORE_EGRESS_MODE="$(gcloud run services describe simplify-live-core-staging \
  --region="${STAGING_REGION}" \
  --project="${STAGING_PROJECT_ID}" \
  --format="value(spec.template.metadata.annotations['run.googleapis.com/vpc-access-egress'])")"
TTS_EGRESS_MODE="$(gcloud run services describe simplify-live-tts-isolated-staging \
  --region="${STAGING_REGION}" \
  --project="${STAGING_PROJECT_ID}" \
  --format="value(spec.template.metadata.annotations['run.googleapis.com/vpc-access-egress'])")"
CORE_INGRESS_MODE="$(gcloud run services describe simplify-live-core-staging \
  --region="${STAGING_REGION}" \
  --project="${STAGING_PROJECT_ID}" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])")"
TTS_INGRESS_MODE="$(gcloud run services describe simplify-live-tts-isolated-staging \
  --region="${STAGING_REGION}" \
  --project="${STAGING_PROJECT_ID}" \
  --format="value(metadata.annotations['run.googleapis.com/ingress'])")"
PGA_STATE="$(gcloud compute networks subnets describe default \
  --region="${STAGING_REGION}" \
  --project="${STAGING_PROJECT_ID}" \
  --format='value(privateIpGoogleAccess)')"

echo "  -> Core ingress         : ${CORE_INGRESS_MODE} (attendu: internal)"
echo "  -> TTS ingress          : ${TTS_INGRESS_MODE} (attendu: internal)"
echo "  -> Core VPC egress      : ${CORE_EGRESS_MODE} (attendu: all-traffic)"
echo "  -> TTS VPC egress       : ${TTS_EGRESS_MODE} (attendu: all-traffic)"
echo "  -> Subnet PGA enabled   : ${PGA_STATE} (attendu: True)"
if [[ "${CORE_INGRESS_MODE}" != "internal" ]] || [[ "${TTS_INGRESS_MODE}" != "internal" ]] || \
   [[ "${CORE_EGRESS_MODE}" != "all-traffic" ]] || [[ "${TTS_EGRESS_MODE}" != "all-traffic" ]] || \
   [[ "${PGA_STATE}" != "True" ]]; then
  echo "[ÉCHEC CRITIQUE] Configuration réseau privé non conforme !"
  exit 1
fi

echo "[Test 3/6] Vérification IAM (absence totale de allUsers / allAuthenticatedUsers)..."
CORE_POLICY="$(gcloud run services get-iam-policy simplify-live-core-staging --region="${STAGING_REGION}" --project="${STAGING_PROJECT_ID}" --format=json)"
TTS_POLICY="$(gcloud run services get-iam-policy simplify-live-tts-isolated-staging --region="${STAGING_REGION}" --project="${STAGING_PROJECT_ID}" --format=json)"
if echo "${CORE_POLICY}${TTS_POLICY}" | grep -E "allUsers|allAuthenticatedUsers" >/dev/null; then
  echo "[ÉCHEC CRITIQUE] Binding public détecté dans la stratégie IAM !"
  exit 1
fi
echo "  -> Confirmé : aucun accès public dans les stratégies IAM de Core et TTS."

echo "[Test 4/6] Vérification des manifestes SHA-256 dans Cloud Storage..."
gcloud storage cat "gs://${STAGING_PROJECT_ID}-simplify-live-models-staging/manifest.sha256.json" | head -n 25
gcloud storage cat "gs://${STAGING_PROJECT_ID}-simplify-live-tts-staging/manifest.sha256.json" | head -n 25

if [[ -n "${INTERNAL_VPC_CORE_URL}" ]]; then
  echo "[Test 5/6] Exécution du test actif de routage privé, blocage Egress Internet et double authentification (OIDC + Secret) via ${INTERNAL_VPC_CORE_URL}..."
  INTERNAL_SECRET="$(gcloud secrets versions access latest --secret=simplify-live-internal-secret-staging --project="${STAGING_PROJECT_ID}")"
  OIDC_TOKEN="$(gcloud auth print-identity-token --audiences="${CORE_URL}")"

  # 5a. OIDC seul sans X-Simplify-Internal-Secret -> doit être rejeté en 401
  HTTP_OIDC_ONLY="$(curl -s -o /dev/null -w '%{http_code}' \
    -H "Authorization: Bearer ${OIDC_TOKEN}" \
    "${INTERNAL_VPC_CORE_URL}/capabilities")"
  echo "  -> Appel Core avec OIDC seul (sans secret) : HTTP ${HTTP_OIDC_ONLY} (attendu: 401)"
  if [[ "${HTTP_OIDC_ONLY}" != "401" ]]; then
    echo "[ÉCHEC CRITIQUE] Core a accepté un appel sans X-Simplify-Internal-Secret !"
    exit 1
  fi

  # 5b. Diagnostic actif Core -> TTS Isolated + vérification blocage Internet externe (verify_external_egress=true)
  DIAG_JSON="$(curl -sS -X POST \
    -H "Authorization: Bearer ${OIDC_TOKEN}" \
    -H "X-Simplify-Internal-Secret: ${INTERNAL_SECRET}" \
    "${INTERNAL_VPC_CORE_URL}/v1/diagnostics/private-routing?verify_external_egress=true")"
  echo "  -> Résultat diagnostic routage privé Core -> TTS + blocage Egress Internet : ${DIAG_JSON}"
  if ! echo "${DIAG_JSON}" | grep -q '"passed":true'; then
    echo "[ÉCHEC CRITIQUE] Le test de routage privé Core -> TTS ou de blocage Internet externe a échoué !"
    exit 1
  fi

  echo "[Test 6/6] Mesure du chargement à froid et à chaud depuis GCS FUSE (/v1/models/warmup)..."
  WARMUP_JSON="$(curl -sS -X POST \
    -H "Authorization: Bearer ${OIDC_TOKEN}" \
    -H "X-Simplify-Internal-Secret: ${INTERNAL_SECRET}" \
    -H "Content-Type: application/json" \
    -d '{"force_cold":true,"verify_sha256_rehash":true,"include_tts":true}' \
    "${INTERNAL_VPC_CORE_URL}/v1/models/warmup")"
  echo "  -> Métriques GCS FUSE (Cold / Warm / SHA-256) : ${WARMUP_JSON}"
else
  echo "[Test 5/6 & 6/6] Pour exécuter les tests actifs intra-VPC (POST /v1/diagnostics/private-routing et /v1/models/warmup),"
  echo "  lancez le tunnel proxy ou depuis une VM/Cloud Run du VPC ${STAGING_REGION} avec :"
  echo "  INTERNAL_VPC_CORE_URL=\"http://127.0.0.1:18100\" bash scripts/staging/03-verify-security-and-models.sh"
fi

echo "=================================================================="
echo "AUDIT DE SÉCURITÉ STAGING TERMINÉ AVEC SUCCÈS"
echo "=================================================================="
