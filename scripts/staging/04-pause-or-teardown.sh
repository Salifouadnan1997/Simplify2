#!/usr/bin/env bash
# ==============================================================================
# Simplify Live — Step 4: Hardened Cost Stop (Pause), Teardown & Project Deletion
# ==============================================================================
# Security Guarantees:
# 1. Hard-blocks "vendoo-dfbad" and any project ID not matching ^simplify-live-stg-[a-z0-9-]+$
# 2. Verifies active `gcloud config get-value project` equals STAGING_PROJECT_ID
# 3. Displays full Project ID, Project Number, and Project Name before any action
# 4. `--pause` deletes all Cloud Run services/jobs, verifies 0 active compute resources,
#    and prints the exact persistent storage resources still billed at rest.
# 5. `--teardown` and `--delete-project` require an interactive TTY and exact manual
#    confirmation string (rejecting empty, piped, or ambiguous input).
# ==============================================================================
set -euo pipefail

PROD_PROJECT_ID="vendoo-dfbad"
ALLOWED_STAGING_REGEX='^simplify-live-stg-[a-z0-9-]+$'
STAGING_PROJECT_ID="${STAGING_PROJECT_ID:?Définissez STAGING_PROJECT_ID}"
STAGING_REGION="${STAGING_REGION:-europe-west1}"
MODE="${1:---pause}"

LOWER_ID="$(echo "${STAGING_PROJECT_ID}" | tr '[:upper:]' '[:lower:]')"
if [[ "${LOWER_ID}" == "${PROD_PROJECT_ID}" ]] || [[ "${LOWER_ID}" == *"vendoo"* ]] || [[ "${LOWER_ID}" == *"prod"* ]]; then
  echo "[BLOCAGE SÉCURITÉ ABSOLU] Interdiction absolue d'exécuter ce script sur '${STAGING_PROJECT_ID}' (production '${PROD_PROJECT_ID}' protégée) !"
  exit 1
fi

if [[ ! "${STAGING_PROJECT_ID}" =~ ${ALLOWED_STAGING_REGEX} ]]; then
  echo "[BLOCAGE SÉCURITÉ] STAGING_PROJECT_ID ('${STAGING_PROJECT_ID}') ne respecte pas le motif autorisé : ${ALLOWED_STAGING_REGEX}"
  exit 1
fi

CURRENT_GCLOUD_PROJECT="$(gcloud config get-value project 2>/dev/null || true)"
if [[ "${CURRENT_GCLOUD_PROJECT}" == "${PROD_PROJECT_ID}" ]]; then
  echo "[BLOCAGE SÉCURITÉ ABSOLU] Votre configuration gcloud active pointe sur '${PROD_PROJECT_ID}' !"
  exit 1
fi

if [[ "${CURRENT_GCLOUD_PROJECT}" != "${STAGING_PROJECT_ID}" ]]; then
  echo "[BLOCAGE SÉCURITÉ] Le projet gcloud actif ('${CURRENT_GCLOUD_PROJECT}') diffère de STAGING_PROJECT_ID ('${STAGING_PROJECT_ID}')."
  echo "Exécutez d'abord : gcloud config set project \"${STAGING_PROJECT_ID}\""
  exit 1
fi

PROJECT_NUMBER="$(gcloud projects describe "${STAGING_PROJECT_ID}" --format='value(projectNumber)')"
PROJECT_NAME="$(gcloud projects describe "${STAGING_PROJECT_ID}" --format='value(name)')"
PROJECT_STATE="$(gcloud projects describe "${STAGING_PROJECT_ID}" --format='value(lifecycleState)')"

echo "=================================================================="
echo "SIMPLIFY LIVE — GESTION DU CYCLE DE VIE STAGING (${MODE})"
echo "  Project ID     : ${STAGING_PROJECT_ID}"
echo "  Project Number : ${PROJECT_NUMBER}"
echo "  Project Name   : ${PROJECT_NAME}"
echo "  Lifecycle State: ${PROJECT_STATE}"
echo "  Région         : ${STAGING_REGION}"
echo "=================================================================="

delete_and_verify_compute() {
  echo "-> Suppression des services Cloud Run de staging..."
  for SVC in simplify-live-core-staging simplify-live-tts-isolated-staging simplify-app-staging; do
    gcloud run services delete "${SVC}" \
      --region="${STAGING_REGION}" \
      --project="${STAGING_PROJECT_ID}" \
      --quiet 2>/dev/null || true
  done

  echo "-> Suppression du Cloud Run Job de provisioning..."
  gcloud run jobs delete simplify-live-provisioner-staging \
    --region="${STAGING_REGION}" \
    --project="${STAGING_PROJECT_ID}" \
    --quiet 2>/dev/null || true

  REMAINING_SERVICES="$(gcloud run services list --region="${STAGING_REGION}" --project="${STAGING_PROJECT_ID}" --format='value(metadata.name)' 2>/dev/null || true)"
  REMAINING_JOBS="$(gcloud run jobs list --region="${STAGING_REGION}" --project="${STAGING_PROJECT_ID}" --format='value(metadata.name)' 2>/dev/null || true)"

  if [[ -n "${REMAINING_SERVICES}" ]] || [[ -n "${REMAINING_JOBS}" ]]; then
    echo "[ERREUR] Des ressources de calcul Cloud Run sont encore présentes :"
    echo "  Services : ${REMAINING_SERVICES:-aucun}"
    echo "  Jobs     : ${REMAINING_JOBS:-aucun}"
    exit 1
  fi
  echo "-> Vérification confirmée : 0 service Cloud Run actif, 0 job Cloud Run actif."
}

if [[ "${MODE}" == "--pause" ]]; then
  delete_and_verify_compute
  echo ""
  echo "[OK] Mode PAUSE activé : facturation CPU/RAM Cloud Run ramenée à 0,00 $."
  echo "ATTENTION — Ressources persistantes conservées au repos (facturées tant que non supprimées) :"
  echo "  1. Cloud Storage (2 buckets modèles ~0,85 Go en ${STAGING_REGION}) : ~0,02 $ / mois"
  echo "  2. Artifact Registry (images Docker ~2,2 Go après franchise 0,5 Go): ~0,17 $ à 0,30 $ / mois"
  echo "  3. Secret Manager (1 version de secret active)                     : ~0,06 $ / mois"
  echo "  -> Coût résiduel total en mode --pause : ~0,25 $ à 0,38 $ / mois."
  echo "  -> Pour supprimer aussi ce stockage résiduel, utilisez : --teardown ou --delete-project."
  exit 0
fi

if [[ "${MODE}" == "--teardown" ]]; then
  if [[ ! -t 0 ]]; then
    echo "[BLOCAGE SÉCURITÉ] Le mode --teardown exige un terminal interactif (TTY)."
    exit 1
  fi
  read -r -p "Pour supprimer toutes les ressources du projet '${STAGING_PROJECT_ID}', tapez exactement 'TEARDOWN-${STAGING_PROJECT_ID}' : " CONFIRM_TEARDOWN
  if [[ -z "${CONFIRM_TEARDOWN}" ]] || [[ "${CONFIRM_TEARDOWN}" != "TEARDOWN-${STAGING_PROJECT_ID}" ]]; then
    echo "[ANNULÉ] Saisie différente de 'TEARDOWN-${STAGING_PROJECT_ID}'. Aucune suppression effectuée."
    exit 1
  fi

  delete_and_verify_compute

  echo "-> Suppression du secret Secret Manager..."
  gcloud secrets delete simplify-live-internal-secret-staging \
    --project="${STAGING_PROJECT_ID}" \
    --quiet 2>/dev/null || true

  echo "-> Suppression du dépôt Artifact Registry..."
  gcloud artifacts repositories delete simplify-live-staging \
    --location="${STAGING_REGION}" \
    --project="${STAGING_PROJECT_ID}" \
    --quiet 2>/dev/null || true

  echo "-> Suppression des buckets GCS de staging et de leurs objets..."
  gcloud storage rm -r "gs://${STAGING_PROJECT_ID}-simplify-live-models-staging" 2>/dev/null || true
  gcloud storage rm -r "gs://${STAGING_PROJECT_ID}-simplify-live-tts-staging" 2>/dev/null || true

  echo "-> Suppression de la zone Cloud DNS privée et des règles de pare-feu Egress de staging..."
  gcloud dns record-sets delete "*.run.app." --type="CNAME" --zone="simplify-stg-run-app-pga" --project="${STAGING_PROJECT_ID}" --quiet 2>/dev/null || true
  gcloud dns record-sets delete "run.app." --type="A" --zone="simplify-stg-run-app-pga" --project="${STAGING_PROJECT_ID}" --quiet 2>/dev/null || true
  gcloud dns managed-zones delete simplify-stg-run-app-pga --project="${STAGING_PROJECT_ID}" --quiet 2>/dev/null || true

  for FW in simplify-stg-allow-pga-internal-egress simplify-stg-deny-public-internet-egress; do
    gcloud compute firewall-rules delete "${FW}" \
      --project="${STAGING_PROJECT_ID}" \
      --quiet 2>/dev/null || true
  done

  echo "-> Suppression des 4 comptes de service de staging..."
  for SA in simplify-live-provisioner-sa simplify-live-tts-sa simplify-live-core-sa simplify-live-app-sa; do
    gcloud iam service-accounts delete "${SA}@${STAGING_PROJECT_ID}.iam.gserviceaccount.com" \
      --project="${STAGING_PROJECT_ID}" \
      --quiet 2>/dev/null || true
  done

  echo "-> Vérification post-teardown des ressources restantes dans '${STAGING_PROJECT_ID}'..."
  REM_SECRETS="$(gcloud secrets list --project="${STAGING_PROJECT_ID}" --format='value(name)' 2>/dev/null || true)"
  REM_AR="$(gcloud artifacts repositories list --location="${STAGING_REGION}" --project="${STAGING_PROJECT_ID}" --format='value(name)' 2>/dev/null || true)"
  REM_BUCKETS="$(gcloud storage buckets list --project="${STAGING_PROJECT_ID}" --format='value(name)' 2>/dev/null || true)"
  echo "  Secrets restants           : ${REM_SECRETS:-0 (aucun)}"
  echo "  Dépôts Artifact Registry   : ${REM_AR:-0 (aucun)}"
  echo "  Buckets Cloud Storage      : ${REM_BUCKETS:-0 (aucun)}"
  if [[ -n "${REM_SECRETS}" ]] || [[ -n "${REM_AR}" ]] || [[ -n "${REM_BUCKETS}" ]]; then
    echo "[AVERTISSEMENT] Certaines ressources de stockage sont encore listées ci-dessus."
    exit 1
  fi

  echo "[OK] Teardown complet vérifié : 0 ressource active ni stockage persistant restant (0,00 $/mois)."
  exit 0
fi

if [[ "${MODE}" == "--delete-project" ]]; then
  if [[ ! -t 0 ]]; then
    echo "[BLOCAGE SÉCURITÉ] Le mode --delete-project interdit toute exécution non interactive (TTY requis)."
    exit 1
  fi

  EXPECTED_PHRASE="DELETE-PROJECT-${STAGING_PROJECT_ID}"
  echo "ATTENTION : Vous demandez la SUPPRESSION DÉFINITIVE du projet Google Cloud :"
  echo "  - Project ID     : ${STAGING_PROJECT_ID}"
  echo "  - Project Number : ${PROJECT_NUMBER}"
  echo "  - Project Name   : ${PROJECT_NAME}"
  echo "  (Le projet de production '${PROD_PROJECT_ID}' est strictement exclu)"
  echo ""
  read -r -p "Pour confirmer, tapez exactement '${EXPECTED_PHRASE}' : " USER_CONFIRMATION

  if [[ -z "${USER_CONFIRMATION}" ]] || [[ "${USER_CONFIRMATION}" != "${EXPECTED_PHRASE}" ]]; then
    echo "[ANNULÉ] Confirmation refusée (attendu: '${EXPECTED_PHRASE}'). Le projet n'a PAS été supprimé."
    exit 1
  fi

  echo "-> Suppression du projet GCP dédié au staging '${STAGING_PROJECT_ID}' (numéro ${PROJECT_NUMBER})..."
  gcloud projects delete "${STAGING_PROJECT_ID}" --quiet
  echo "[OK] Projet '${STAGING_PROJECT_ID}' supprimé. Facturation arrêtée à 100 %."
  exit 0
fi

echo "Usage : $0 [--pause | --teardown | --delete-project]"
exit 1
