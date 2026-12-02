#!/usr/bin/env bash
# ==============================================================================
# Simplify Live — Step 2: Staging Provisioning & Deployment (Google Cloud Shell)
# ==============================================================================
# IMPORTANT: Do NOT run until you have reviewed all commands and explicitly
# authorized cloud resource creation.
#
# Enforces:
# - Hard block if STAGING_PROJECT_ID == "vendoo-dfbad" or outside ^simplify-live-stg-[a-z0-9-]+$
# - Verifies active gcloud project matches STAGING_PROJECT_ID
# - Requires interactive TTY confirmation before creating/modifying resources
# - Region: europe-west1 (Belgium, Tier 1)
# - Phase 1 Models ONLY: faster-whisper-small CT2 INT8, M2M100-418M CT2 INT8, Piper FR MLS (CC-BY-4.0), Piper EN LibriTTS High (CC-BY-4.0)
# - Kokoro-82M & en_US-libritts_r-medium permanently excluded from Phase 1
# - Direct VPC Egress (all-traffic) + Private Google Access + ingress: internal + OIDC + Secret
# - Budget alert: $5.00 USD monthly cap notification
# - Optional deployment of isolated simplify-app-staging (--with-app-staging)
# ==============================================================================
set -euo pipefail

PROD_PROJECT_ID="vendoo-dfbad"
ALLOWED_STAGING_REGEX='^simplify-live-stg-[a-z0-9-]+$'
STAGING_PROJECT_ID="${STAGING_PROJECT_ID:?Définissez STAGING_PROJECT_ID avant d'exécuter ce script}"
STAGING_REGION="${STAGING_REGION:-europe-west1}"
DEPLOY_APP_STAGING="${1:-}"

LOWER_ID="$(echo "${STAGING_PROJECT_ID}" | tr '[:upper:]' '[:lower:]')"
if [[ "${LOWER_ID}" == "${PROD_PROJECT_ID}" ]] || [[ "${LOWER_ID}" == *"vendoo"* ]] || [[ "${LOWER_ID}" == *"prod"* ]]; then
  echo "[BLOCAGE SÉCURITÉ ABSOLU] Exécution refusée sur '${STAGING_PROJECT_ID}' (projet de production '${PROD_PROJECT_ID}' interdit)."
  exit 1
fi

if [[ ! "${STAGING_PROJECT_ID}" =~ ${ALLOWED_STAGING_REGEX} ]]; then
  echo "[BLOCAGE SÉCURITÉ] STAGING_PROJECT_ID ('${STAGING_PROJECT_ID}') ne respecte pas le motif requis : ${ALLOWED_STAGING_REGEX}"
  exit 1
fi

CURRENT_GCLOUD_PROJECT="$(gcloud config get-value project 2>/dev/null || true)"
if [[ "${CURRENT_GCLOUD_PROJECT}" == "${PROD_PROJECT_ID}" ]]; then
  echo "[BLOCAGE SÉCURITÉ] gcloud pointe actuellement sur le projet de production '${PROD_PROJECT_ID}' !"
  echo "Exécutez d'abord : gcloud config set project \"${STAGING_PROJECT_ID}\""
  exit 1
fi

if [[ "${CURRENT_GCLOUD_PROJECT}" != "${STAGING_PROJECT_ID}" ]]; then
  echo "[BLOCAGE SÉCURITÉ] Le projet gcloud actif ('${CURRENT_GCLOUD_PROJECT}') ne correspond pas à STAGING_PROJECT_ID ('${STAGING_PROJECT_ID}')."
  echo "Exécutez d'abord : gcloud config set project \"${STAGING_PROJECT_ID}\""
  exit 1
fi

if [[ ! -t 0 ]]; then
  echo "[BLOCAGE SÉCURITÉ] Ce script requiert un terminal interactif (TTY) pour confirmer le provisionnement."
  exit 1
fi

PROJECT_NUMBER="$(gcloud projects describe "${STAGING_PROJECT_ID}" --format='value(projectNumber)')"
PROJECT_NAME="$(gcloud projects describe "${STAGING_PROJECT_ID}" --format='value(name)')"

echo "=================================================================="
echo "CONFIRMATION MANUELLE AVANT PROVISIONNEMENT STAGING"
echo "  Project ID     : ${STAGING_PROJECT_ID}"
echo "  Project Number : ${PROJECT_NUMBER}"
echo "  Project Name   : ${PROJECT_NAME}"
echo "  Région         : ${STAGING_REGION}"
echo "  App 2-appareils: ${DEPLOY_APP_STAGING:-non (moteurs Core + TTS uniquement)}"
echo "=================================================================="
read -r -p "Tapez exactement 'PROVISION-${STAGING_PROJECT_ID}' pour continuer : " CONFIRM_TOKEN
if [[ "${CONFIRM_TOKEN}" != "PROVISION-${STAGING_PROJECT_ID}" ]]; then
  echo "[ANNULÉ] Confirmation non valide. Aucune ressource n'a été créée."
  exit 1
fi

CORE_BUCKET="${STAGING_PROJECT_ID}-simplify-live-models-staging"
TTS_BUCKET="${STAGING_PROJECT_ID}-simplify-live-tts-staging"
AR_REPO="simplify-live-staging"
SECRET_NAME="simplify-live-internal-secret-staging"

PROVISIONER_SA="simplify-live-provisioner-sa"
TTS_SA="simplify-live-tts-sa"
CORE_SA="simplify-live-core-sa"
APP_SA="simplify-live-app-sa"

PROVISIONER_SA_EMAIL="${PROVISIONER_SA}@${STAGING_PROJECT_ID}.iam.gserviceaccount.com"
TTS_SA_EMAIL="${TTS_SA}@${STAGING_PROJECT_ID}.iam.gserviceaccount.com"
CORE_SA_EMAIL="${CORE_SA}@${STAGING_PROJECT_ID}.iam.gserviceaccount.com"
APP_SA_EMAIL="${APP_SA}@${STAGING_PROJECT_ID}.iam.gserviceaccount.com"

echo "[1/10] Activation des APIs Google Cloud strictement nécessaires..."
gcloud services enable \
  run.googleapis.com \
  artifactregistry.googleapis.com \
  cloudbuild.googleapis.com \
  secretmanager.googleapis.com \
  storage.googleapis.com \
  compute.googleapis.com \
  dns.googleapis.com \
  iam.googleapis.com \
  billingbudgets.googleapis.com \
  --project="${STAGING_PROJECT_ID}"

BILLING_ACCOUNT_NAME="$(gcloud billing projects describe "${STAGING_PROJECT_ID}" --format='value(billingAccountName)' 2>/dev/null || true)"
if [[ -n "${BILLING_ACCOUNT_NAME}" ]]; then
  echo "  -> Création de l'alerte budget 5,00 USD sur ${BILLING_ACCOUNT_NAME} pour ${STAGING_PROJECT_ID}..."
  if ! gcloud billing budgets list --billing-account="${BILLING_ACCOUNT_NAME#billingAccounts/}" --filter="displayName=simplify-live-staging-5usd" --format='value(name)' 2>/dev/null | grep -q .; then
    gcloud billing budgets create \
      --billing-account="${BILLING_ACCOUNT_NAME#billingAccounts/}" \
      --display-name="simplify-live-staging-5usd" \
      --budget-amount="5.00USD" \
      --filter-projects="projects/${PROJECT_NUMBER}" \
      --threshold-rule="percent=0.5" \
      --threshold-rule="percent=0.8" \
      --threshold-rule="percent=1.0" >/dev/null 2>&1 || \
      echo "  -> [INFO] Création automatique du budget ignorée (créez manuellement l'alerte 5 USD dans GCP Billing > Budgets)."
  fi
fi

echo "[2/10] Création des 4 comptes de service dédiés à privilèges minimaux..."
for SA in "${PROVISIONER_SA}" "${TTS_SA}" "${CORE_SA}" "${APP_SA}"; do
  gcloud iam service-accounts describe "${SA}@${STAGING_PROJECT_ID}.iam.gserviceaccount.com" --project="${STAGING_PROJECT_ID}" >/dev/null 2>&1 || \
    gcloud iam service-accounts create "${SA}" \
      --display-name="Simplify Live Staging (${SA})" \
      --project="${STAGING_PROJECT_ID}"
done

echo "[3/10] Création du secret interne dans Secret Manager (sans affichage dans les logs)..."
if ! gcloud secrets describe "${SECRET_NAME}" --project="${STAGING_PROJECT_ID}" >/dev/null 2>&1; then
  openssl rand -hex 32 | tr -d '\n' | gcloud secrets create "${SECRET_NAME}" \
    --replication-policy="user-managed" \
    --locations="${STAGING_REGION}" \
    --data-file=- \
    --project="${STAGING_PROJECT_ID}"
fi

for SA_EMAIL in "${TTS_SA_EMAIL}" "${CORE_SA_EMAIL}" "${APP_SA_EMAIL}"; do
  gcloud secrets add-iam-policy-binding "${SECRET_NAME}" \
    --member="serviceAccount:${SA_EMAIL}" \
    --role="roles/secretmanager.secretAccessor" \
    --project="${STAGING_PROJECT_ID}" >/dev/null
done

echo "[4/10] Création des buckets GCS en ${STAGING_REGION} (accès public bloqué + cycle de vie 1j)..."
for BUCKET in "${CORE_BUCKET}" "${TTS_BUCKET}"; do
  if ! gcloud storage buckets describe "gs://${BUCKET}" --project="${STAGING_PROJECT_ID}" >/dev/null 2>&1; then
    gcloud storage buckets create "gs://${BUCKET}" \
      --location="${STAGING_REGION}" \
      --default-storage-class=STANDARD \
      --uniform-bucket-level-access \
      --pap \
      --project="${STAGING_PROJECT_ID}"
  fi
  gcloud storage buckets update "gs://${BUCKET}" \
    --lifecycle-file="services/live-inference/cloudrun/gcs-lifecycle.json" \
    --project="${STAGING_PROJECT_ID}"
done

# Permissions GCS minimales : écriture pour le Job de provisioning uniquement, lecture seule pour Core et TTS
gcloud storage buckets add-iam-policy-binding "gs://${CORE_BUCKET}" \
  --member="serviceAccount:${PROVISIONER_SA_EMAIL}" \
  --role="roles/storage.objectAdmin" >/dev/null
gcloud storage buckets add-iam-policy-binding "gs://${TTS_BUCKET}" \
  --member="serviceAccount:${PROVISIONER_SA_EMAIL}" \
  --role="roles/storage.objectAdmin" >/dev/null

gcloud storage buckets add-iam-policy-binding "gs://${CORE_BUCKET}" \
  --member="serviceAccount:${CORE_SA_EMAIL}" \
  --role="roles/storage.objectViewer" >/dev/null
gcloud storage buckets add-iam-policy-binding "gs://${TTS_BUCKET}" \
  --member="serviceAccount:${TTS_SA_EMAIL}" \
  --role="roles/storage.objectViewer" >/dev/null

echo "[5/10] Configuration réseau VPC : Private Google Access + Zone DNS privée run.app (199.36.153.8/30) + Pare-feu Egress strict..."
gcloud compute networks subnets update default \
  --region="${STAGING_REGION}" \
  --enable-private-ip-google-access \
  --project="${STAGING_PROJECT_ID}"

PGA_ENABLED="$(gcloud compute networks subnets describe default --region="${STAGING_REGION}" --project="${STAGING_PROJECT_ID}" --format='value(privateIpGoogleAccess)')"
if [[ "${PGA_ENABLED}" != "True" ]]; then
  echo "[ERREUR] Private Google Access n'est pas actif sur le sous-réseau default (${STAGING_REGION})."
  exit 1
fi
echo "  -> Private Google Access confirmé : ${PGA_ENABLED}"

# Zone Cloud DNS privée pour résoudre *.run.app vers private.googleapis.com (199.36.153.8/30) dans le VPC default
if ! gcloud dns managed-zones describe simplify-stg-run-app-pga --project="${STAGING_PROJECT_ID}" >/dev/null 2>&1; then
  gcloud dns managed-zones create simplify-stg-run-app-pga \
    --dns-name="run.app." \
    --description="Route *.run.app via Private Google Access (199.36.153.8/30)" \
    --visibility="private" \
    --networks="default" \
    --project="${STAGING_PROJECT_ID}"

  gcloud dns record-sets create "run.app." \
    --zone="simplify-stg-run-app-pga" \
    --type="A" \
    --ttl="300" \
    --rrdatas="199.36.153.8,199.36.153.9,199.36.153.10,199.36.153.11" \
    --project="${STAGING_PROJECT_ID}"

  gcloud dns record-sets create "*.run.app." \
    --zone="simplify-stg-run-app-pga" \
    --type="CNAME" \
    --ttl="300" \
    --rrdatas="run.app." \
    --project="${STAGING_PROJECT_ID}"
fi

# Pare-feu Egress explicite : autoriser uniquement Private Google Access (199.36.153.8/30, 199.36.153.4/30) + RFC1918 + DNS interne, et bloquer 0.0.0.0/0
if ! gcloud compute firewall-rules describe simplify-stg-allow-pga-internal-egress --project="${STAGING_PROJECT_ID}" >/dev/null 2>&1; then
  gcloud compute firewall-rules create simplify-stg-allow-pga-internal-egress \
    --network=default \
    --direction=EGRESS \
    --priority=900 \
    --action=ALLOW \
    --rules=tcp:443,tcp:80,tcp:53,udp:53 \
    --destination-ranges=199.36.153.8/30,199.36.153.4/30,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,169.254.169.254/32 \
    --project="${STAGING_PROJECT_ID}"
fi

if ! gcloud compute firewall-rules describe simplify-stg-deny-public-internet-egress --project="${STAGING_PROJECT_ID}" >/dev/null 2>&1; then
  gcloud compute firewall-rules create simplify-stg-deny-public-internet-egress \
    --network=default \
    --direction=EGRESS \
    --priority=1000 \
    --action=DENY \
    --rules=all \
    --destination-ranges=0.0.0.0/0 \
    --target-service-accounts="${CORE_SA_EMAIL},${TTS_SA_EMAIL},${APP_SA_EMAIL}" \
    --project="${STAGING_PROJECT_ID}"
fi
echo "  -> Zone DNS privée run.app (199.36.153.8/30) + Pare-feu Egress strict confirmés."

echo "[6/10] Création du dépôt Artifact Registry avec politique de nettoyage automatique (max 2 versions)..."
if ! gcloud artifacts repositories describe "${AR_REPO}" --location="${STAGING_REGION}" --project="${STAGING_PROJECT_ID}" >/dev/null 2>&1; then
  gcloud artifacts repositories create "${AR_REPO}" \
    --repository-format=docker \
    --location="${STAGING_REGION}" \
    --description="Simplify Live Staging Images" \
    --project="${STAGING_PROJECT_ID}"
fi
gcloud artifacts repositories set-cleanup-policies "${AR_REPO}" \
  --location="${STAGING_REGION}" \
  --policy="services/live-inference/cloudrun/cleanup-policy.json" \
  --project="${STAGING_PROJECT_ID}"

echo "[7/10] Build des images Docker via Cloud Build (Provisioner, TTS Isolated, Core)..."
IMAGE_PREFIX="${STAGING_REGION}-docker.pkg.dev/${STAGING_PROJECT_ID}/${AR_REPO}"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "${TMP_DIR}"' EXIT

build_with_dockerfile() {
  local context_dir="$1"
  local dockerfile_name="$2"
  local target_tag="$3"
  local cfg_file="${TMP_DIR}/cloudbuild-$(basename "${dockerfile_name}").yaml"
  cat > "${cfg_file}" <<EOF
steps:
  - name: 'gcr.io/cloud-builders/docker'
    args: ['build', '-f', '${dockerfile_name}', '-t', '${target_tag}', '.']
images:
  - '${target_tag}'
EOF
  gcloud builds submit "${context_dir}" \
    --config="${cfg_file}" \
    --project="${STAGING_PROJECT_ID}"
}

build_with_dockerfile "services/live-inference" "Dockerfile.provisioner" "${IMAGE_PREFIX}/simplify-live-provisioner:staging"
build_with_dockerfile "services/live-inference" "Dockerfile.tts-isolated" "${IMAGE_PREFIX}/simplify-live-tts-isolated:staging"
build_with_dockerfile "services/live-inference" "Dockerfile.cpu" "${IMAGE_PREFIX}/simplify-live-core:staging"

echo "[8/10] Création et exécution unique du Job de téléchargement/conversion M2M100 & SHA-256..."

sed "s/STAGING_PROJECT_ID/${STAGING_PROJECT_ID}/g" \
  services/live-inference/cloudrun/job-provision-models.yaml > "${TMP_DIR}/job-provision-models.rendered.yaml"

gcloud run jobs replace "${TMP_DIR}/job-provision-models.rendered.yaml" \
  --region="${STAGING_REGION}" \
  --project="${STAGING_PROJECT_ID}"

gcloud run jobs execute simplify-live-provisioner-staging \
  --region="${STAGING_REGION}" \
  --wait \
  --project="${STAGING_PROJECT_ID}"

echo "[9/10] Déploiement des services privés TTS Isolated et Core (ingress: internal + Direct VPC Egress all-traffic)..."
sed "s/STAGING_PROJECT_ID/${STAGING_PROJECT_ID}/g" \
  services/live-inference/cloudrun/service-tts-isolated.yaml > "${TMP_DIR}/service-tts-isolated.rendered.yaml"

gcloud run services replace "${TMP_DIR}/service-tts-isolated.rendered.yaml" \
  --region="${STAGING_REGION}" \
  --project="${STAGING_PROJECT_ID}"

gcloud run services remove-iam-policy-binding simplify-live-tts-isolated-staging \
  --region="${STAGING_REGION}" \
  --member="allUsers" \
  --role="roles/run.invoker" \
  --project="${STAGING_PROJECT_ID}" 2>/dev/null || true

gcloud run services add-iam-policy-binding simplify-live-tts-isolated-staging \
  --region="${STAGING_REGION}" \
  --member="serviceAccount:${CORE_SA_EMAIL}" \
  --role="roles/run.invoker" \
  --project="${STAGING_PROJECT_ID}"

TTS_STAGING_URL="$(gcloud run services describe simplify-live-tts-isolated-staging \
  --region="${STAGING_REGION}" \
  --project="${STAGING_PROJECT_ID}" \
  --format='value(status.url)')"

sed -e "s/STAGING_PROJECT_ID/${STAGING_PROJECT_ID}/g" \
    -e "s|REPLACE_WITH_TTS_ISOLATED_STAGING_URL|${TTS_STAGING_URL}|g" \
  services/live-inference/cloudrun/service-core.yaml > "${TMP_DIR}/service-core.rendered.yaml"

gcloud run services replace "${TMP_DIR}/service-core.rendered.yaml" \
  --region="${STAGING_REGION}" \
  --project="${STAGING_PROJECT_ID}"

gcloud run services remove-iam-policy-binding simplify-live-core-staging \
  --region="${STAGING_REGION}" \
  --member="allUsers" \
  --role="roles/run.invoker" \
  --project="${STAGING_PROJECT_ID}" 2>/dev/null || true

gcloud run services add-iam-policy-binding simplify-live-core-staging \
  --region="${STAGING_REGION}" \
  --member="serviceAccount:${APP_SA_EMAIL}" \
  --role="roles/run.invoker" \
  --project="${STAGING_PROJECT_ID}"

CORE_STAGING_URL="$(gcloud run services describe simplify-live-core-staging \
  --region="${STAGING_REGION}" \
  --project="${STAGING_PROJECT_ID}" \
  --format='value(status.url)')"

APP_STAGING_URL="non déployé (utilisez --with-app-staging pour le test 2 téléphones)"
if [[ "${DEPLOY_APP_STAGING}" == "--with-app-staging" ]]; then
  echo "[10/10] Build et déploiement de simplify-app-staging (isolé de vendoo-dfbad)..."
  build_with_dockerfile "." "Dockerfile.app-staging" "${IMAGE_PREFIX}/simplify-app-staging:staging"

  sed -e "s/STAGING_PROJECT_ID/${STAGING_PROJECT_ID}/g" \
      -e "s|REPLACE_WITH_CORE_STAGING_URL|${CORE_STAGING_URL}|g" \
    services/live-inference/cloudrun/service-app-staging.yaml > "${TMP_DIR}/service-app-staging.rendered.yaml"

  gcloud run services replace "${TMP_DIR}/service-app-staging.rendered.yaml" \
    --region="${STAGING_REGION}" \
    --project="${STAGING_PROJECT_ID}"

  APP_STAGING_URL="$(gcloud run services describe simplify-app-staging \
    --region="${STAGING_REGION}" \
    --project="${STAGING_PROJECT_ID}" \
    --format='value(status.url)')"
else
  echo "[10/10] Étape simplify-app-staging ignorée (passez --with-app-staging pour déployer la passerelle 2 téléphones)."
fi

echo "=================================================================="
echo "DÉPLOIEMENT STAGING TERMINÉ AVEC SUCCÈS"
echo "  TTS Isolated (interne) : ${TTS_STAGING_URL}"
echo "  Core ASR+MT (interne)  : ${CORE_STAGING_URL}"
echo "  App Staging (2 tél.)   : ${APP_STAGING_URL}"
echo "=================================================================="
