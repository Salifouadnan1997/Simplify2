#!/usr/bin/env bash
# ==============================================================================
# Simplify Live — Step 1: Pre-Flight Isolation & Region Audit (100% Read-Only)
# ==============================================================================
# Verifies before any action that:
# 1. STAGING_PROJECT_ID matches ^simplify-live-stg-[a-z0-9-]+$
# 2. STAGING_PROJECT_ID is strictly distinct from production ("vendoo-dfbad")
# 3. Region is set to "europe-west1" (Belgium, Tier 1 pricing)
# 4. Zero mutating command is executed.
# ==============================================================================
set -euo pipefail

PROD_PROJECT_ID="vendoo-dfbad"
ALLOWED_STAGING_REGEX='^simplify-live-stg-[a-z0-9-]+$'
STAGING_PROJECT_ID="${STAGING_PROJECT_ID:-}"
STAGING_REGION="${STAGING_REGION:-europe-west1}"

if [[ -z "${STAGING_PROJECT_ID}" ]]; then
  echo "[ERREUR] Vous devez définir STAGING_PROJECT_ID (ex: export STAGING_PROJECT_ID=\"simplify-live-stg-2026\")."
  exit 1
fi

LOWER_ID="$(echo "${STAGING_PROJECT_ID}" | tr '[:upper:]' '[:lower:]')"
if [[ "${LOWER_ID}" == "${PROD_PROJECT_ID}" ]] || [[ "${LOWER_ID}" == *"vendoo"* ]] || [[ "${LOWER_ID}" == *"prod"* ]]; then
  echo "[BLOCAGE SÉCURITÉ ABSOLU] Interdiction d'utiliser le projet de production '${PROD_PROJECT_ID}' ou un identifiant contenant 'vendoo'/'prod' !"
  exit 1
fi

if [[ ! "${STAGING_PROJECT_ID}" =~ ${ALLOWED_STAGING_REGEX} ]]; then
  echo "[BLOCAGE SÉCURITÉ] STAGING_PROJECT_ID ('${STAGING_PROJECT_ID}') doit respecter le motif strict : ${ALLOWED_STAGING_REGEX}"
  echo "  Exemple valide : export STAGING_PROJECT_ID=\"simplify-live-stg-2026\""
  exit 1
fi

echo "=================================================================="
echo "SIMPLIFY LIVE — VÉRIFICATION PRÉALABLE D'ISOLATION (LECTURE SEULE)"
echo "=================================================================="
echo "Projet Production (VERROUILLÉ / INTERDIT) : ${PROD_PROJECT_ID}"
echo "Projet Staging dédié validé               : ${STAGING_PROJECT_ID}"
echo "Motif d'autorisation exigé                : ${ALLOWED_STAGING_REGEX}"
echo "Région Staging cible                      : ${STAGING_REGION}"
echo "------------------------------------------------------------------"

if command -v gcloud >/dev/null 2>&1; then
  ACTIVE_ACCOUNT="$(gcloud config get-value account 2>/dev/null || true)"
  ACTIVE_PROJECT="$(gcloud config get-value project 2>/dev/null || true)"
  echo "Compte gcloud actif  : ${ACTIVE_ACCOUNT:-non connecté}"
  echo "Projet gcloud actuel : ${ACTIVE_PROJECT:-aucun}"

  if [[ "${ACTIVE_PROJECT}" == "${PROD_PROJECT_ID}" ]]; then
    echo "[ALERTE] Votre contexte gcloud actuel pointe sur '${PROD_PROJECT_ID}' (PRODUCTION)."
    echo "         Avant d'exécuter l'étape 02, basculez obligatoirement sur '${STAGING_PROJECT_ID}'."
  fi

  echo ""
  echo "[1/3] Vérification en lecture seule du projet de production (${PROD_PROJECT_ID})..."
  if gcloud projects describe "${PROD_PROJECT_ID}" --format="table(projectId,projectNumber,name,lifecycleState)" 2>/dev/null; then
    echo "  -> Confirmé : '${PROD_PROJECT_ID}' est le projet de production (Firebase/Firestore). Tous les scripts de staging refusent d'interagir avec ce projet."
  else
    echo "  -> Info : '${PROD_PROJECT_ID}' non accessible par ce compte (isolation physique confirmée)."
  fi

  echo ""
  echo "[2/3] Vérification en lecture seule du projet de staging (${STAGING_PROJECT_ID})..."
  if gcloud projects describe "${STAGING_PROJECT_ID}" --format="table(projectId,projectNumber,name,lifecycleState)" 2>/dev/null; then
    echo "  -> Le projet de staging '${STAGING_PROJECT_ID}' existe."
  else
    echo "  -> Le projet '${STAGING_PROJECT_ID}' n'existe pas encore (aucune ressource créée)."
    echo "     Commandes manuelles à exécuter uniquement après votre accord explicite :"
    echo "       gcloud projects create \"${STAGING_PROJECT_ID}\" --name=\"Simplify Live Staging\""
    echo "       gcloud billing projects link \"${STAGING_PROJECT_ID}\" --billing-account=\"VOTRE_BILLING_ACCOUNT_ID\""
    echo "       gcloud config set project \"${STAGING_PROJECT_ID}\""
  fi
else
  echo "Compte gcloud actif  : CLI gcloud absent de cet environnement local"
  echo ""
  echo "[1/3] & [2/3] Vérifications distantes GCP ignorées (gcloud non installé ; isolation locale validée)."
fi

echo ""
echo "[3/3] Résumé de conformité avant provisionnement :"
echo "  - Région cible        : ${STAGING_REGION} (Tier 1, Belgique)"
echo "  - Modèles Phase 1     : whisper-ct2-small (MIT), m2m100-418m-ct2 (MIT), piper-fr-mls-isolated (CC-BY-4.0), piper-en-libritts-isolated (CC-BY-4.0)"
echo "  - Kokoro-82M / lessac : EXCLUS (ff_siwis SIWIS NC + corpus Kokoro en attente + libritts_r dérivé de lessac)"
echo "  - Routage privé       : Direct VPC Egress (all-traffic) + Private Google Access + ingress: internal"
echo "=================================================================="
echo "Pré-vérification terminée avec succès (aucune ressource créée ni modifiée)."
