# Simplify Live — Service d'inférence interne indépendant

Ce microservice autonome exécute les moteurs vocaux internes de **Simplify Live** hors du serveur Node.js principal, sans aucun appel externe (Google, Gemini, OpenAI, Azure, MyMemory).

## Topologie & Sécurité

1. **`simplify-live-core` (Port `8100`, loopback / réseau privé uniquement)** :
   - **VAD** : `Silero VAD v5` (`MIT`)
   - **ASR** : `Systran/faster-whisper-small` (`MIT`, CTranslate2 INT8)
   - **MT** : `facebook/m2m100_418M` converti `CTranslate2 INT8` (`MIT`) ou `OPUS-MT` (`CC-BY-4.0 / Apache-2.0`)
2. **`simplify-live-tts-isolated` (Port `8101`, `expose` interne uniquement)** :
   - Isole derrière HTTP les dépendances `GPL-3.0` (`espeak-ng`, `phonemizer`, `pykakasi`).
   - Héberge `Kokoro-82M v1.0 ONNX` (`Apache-2.0` + voix `ff_siwis` `CC-BY-4.0`, `af_heart`, etc.), les voix `Piper` `CC0` (`de_DE-thorsten`, `es_ES-davefx`, `pt_BR-faber`) et en option GPU `Chatterbox Multilingual` (`MIT`).

### Contrôles appliqués

- **Authentification temps constant** : en-tête `X-Simplify-Internal-Secret` requis sur `/v1/*`, `/health`, `/ready` (fail-closed si `SIMPLIFY_LIVE_REQUIRE_INTERNAL_SECRET=true`).
- **Rate limiting & bornes audio** : fenêtre glissante par clé (`SIMPLIFY_LIVE_RATE_LIMIT_PER_MIN`), taille max (`SIMPLIFY_LIVE_MAX_AUDIO_BYTES`), durée WAV max (`SIMPLIFY_LIVE_MAX_AUDIO_SECONDS`).
- **Intégrité SHA-256** : `/ready` vérifie la présence effective des artefacts sur volume persistant et leurs empreintes dans `manifest.sha256.json`.
- **Gestion mémoire LRU** : `LRURuntimeManager` décharge proprement les modèles inactifs (`unload()`, `gc.collect()`).

## Provisionnement persistant des modèles (hors sandbox)

Exécuter une seule fois dans le conteneur dédié (ou sur volume persistant monté `/models` et `/tts-models`) :

```bash
cd services/live-inference
docker compose --profile provision run --rm simplify-live-provisioner
```

Vérification seule de l'intégrité SHA-256 sans téléchargement :

```bash
python -m scripts.fetch_verified_models --verify-only --core-dir /models --tts-dir /tts-models
```

## Démarrage local / staging (CPU)

```bash
cd services/live-inference
export SIMPLIFY_LIVE_INTERNAL_SECRET="$(openssl rand -hex 32)"
docker compose up --build -d
```

Sondes :
- `GET http://127.0.0.1:8100/health` (processus vivant + modèles chargés)
- `GET http://127.0.0.1:8100/ready` (artefacts montés + SHA-256 + disponibilité du worker TTS `8101`)

## Environnement de test isolé

```bash
docker compose -f docker-compose.test.yml up --build -d
```
