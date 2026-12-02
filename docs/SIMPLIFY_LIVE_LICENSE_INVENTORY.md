# Simplify Live — Inventaire et Audit Formel des Licences (Staging Phase 1)

Ce document récapitule l'audit juridique et technique complet des **3 modèles retenus pour le Staging Phase 1** (`faster-whisper-small`, `M2M100-418M CT2 INT8`, `Kokoro-82M v1.0 ONNX`), de leurs conversions, de leurs dépendances directes et transitives, ainsi que des voix Kokoro utilisées.

Politique appliquée : **Exploitation commerciale autorisée (Option A)** — aucun modèle `CC-BY-NC`, `Research-Only`, ni composant à licence incertaine n'est autorisé.

---

## 1. Modèles, Poids et Conversions (Phase 1 Staging)

| ID Composant | Modèle / Dépôt Source | Format d'Exécution | Licence Originale (Poids) | Licence de la Conversion | Usage Commercial | Obligations |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `whisper-ct2-small` | `openai/whisper-small` → `Systran/faster-whisper-small` | CTranslate2 INT8 (`model.bin`, ~245 Mo) | **MIT** (OpenAI) | **MIT** (SYSTRAN) | **OUI** | Conserver les notices copyright MIT d'OpenAI et SYSTRAN. |
| `m2m100-418m-ct2` | `facebook/m2m100_418M` | Converti en CTranslate2 INT8 via `ct2-transformers-converter` (~480 Mo) | **MIT** (Meta Platforms, Inc.) | **MIT** (format dérivé généré par CTranslate2 MIT) | **OUI** | Conserver la notice copyright MIT de Meta Platforms, Inc. *(Note : contrairement à NLLB-200 qui est CC-BY-NC-4.0, M2M100 est publié sous licence MIT).* |
| `kokoro-82m-v1-onnx` | `hexgrad/Kokoro-82M` v1.0 → `onnx-community/Kokoro-82M-v1.0-ONNX` | ONNX quantifié `q8` (`kokoro-v1.0.onnx` + `voices-v1.0.bin`, ~120 Mo) | **Apache-2.0** (hexgrad) | **Apache-2.0** (onnx-community) | **OUI** | Conserver la licence Apache-2.0 et l'attribution SIWIS (`CC-BY-4.0`) pour la voix française `ff_siwis`. |

> **Note sur Piper TTS** : l'intégration de Piper (`piper-de-thorsten-isolated`, `piper-es-davefx-pt-faber-isolated`) est **reportée à une phase ultérieure** (`SIMPLIFY_LIVE_ENABLE_PIPER=false`). Aucun paquet ni modèle Piper n'est téléchargé ou installé en Phase 1.

---

## 2. Audit Individuel des Voix `Kokoro-82M v1.0` (`voices-v1.0.bin`)

Seules les voix listées dans `VERIFIED_KOKORO_VOICES` (`services/live-inference/app/registry.py`) sont autorisées au runtime :

| Code Langue | Identifiant Voix | Origine du Corpus / Embedding | Licence Exacte | Usage Commercial | Attribution Requise |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `fr` (Français) | `ff_siwis` | **SIWIS French Speech Synthesis Database** (University of Edinburgh / Idiap Research Institute) | **CC-BY-4.0** | **OUI** | Oui : *"French voice ff_siwis derived from the SIWIS French Speech Synthesis Database, University of Edinburgh / Idiap (CC-BY-4.0)"*. |
| `en` (Anglais) | `af_heart` | Embedding vocal officiel `hexgrad/Kokoro-82M` v1.0 | **Apache-2.0** | **OUI** | Notice Apache-2.0 Kokoro-82M. |
| `es` (Espagnol) | `ef_dora` | Embedding vocal officiel `hexgrad/Kokoro-82M` v1.0 | **Apache-2.0** | **OUI** | Notice Apache-2.0 Kokoro-82M. |
| `pt` (Portugais) | `pf_dora` | Embedding vocal officiel `hexgrad/Kokoro-82M` v1.0 | **Apache-2.0** | **OUI** | Notice Apache-2.0 Kokoro-82M. |
| `it` (Italien) | `if_sara` | Embedding vocal officiel `hexgrad/Kokoro-82M` v1.0 | **Apache-2.0** | **OUI** | Notice Apache-2.0 Kokoro-82M. |
| `hi` (Hindi) | `hf_alpha` | Embedding vocal officiel `hexgrad/Kokoro-82M` v1.0 | **Apache-2.0** | **OUI** | Notice Apache-2.0 Kokoro-82M. |
| `ja` (Japonais) | `jf_alpha` | Embedding vocal officiel `hexgrad/Kokoro-82M` v1.0 | **Apache-2.0** | **OUI** | Notice Apache-2.0 Kokoro-82M. |
| `zh` (Mandarin) | `zf_xiaobei` | Embedding vocal officiel `hexgrad/Kokoro-82M` v1.0 | **Apache-2.0** | **OUI** | Notice Apache-2.0 Kokoro-82M. |

---

## 3. Dépendances Python, Runtimes C++ et Bibliothèques Système

### 3.1 Conteneur `simplify-live-core` (`Dockerfile.cpu` — ASR + MT)
Aucune dépendance GPL n'est présente dans ce conteneur :

| Paquet / Bibliothèque | Version | Licence | Rôle | Compatibilité Commerciale |
| :--- | :--- | :--- | :--- | :--- |
| `python:3.11-slim` | `3.11` | **PSF-2.0** | Image de base Python | **OUI** |
| `fastapi` | `0.115.8` | **MIT** | Serveur API HTTP interne | **OUI** |
| `uvicorn[standard]` | `0.34.0` | **BSD-3-Clause** | Serveur ASGI | **OUI** |
| `pydantic` | `2.10.6` | **MIT** | Validation des schémas JSON | **OUI** |
| `python-multipart` | `0.0.20` | **Apache-2.0** | Parsing multipart audio (`/v1/asr`) | **OUI** |
| `httpx` | `0.28.1` | **BSD-3-Clause** | Client HTTP interne vers TTS isolé | **OUI** |
| `numpy` | `>=1.26.4,<2.0.0` | **BSD-3-Clause** | Manipulation des tenseurs audio PCM | **OUI** |
| `soundfile` | `0.13.1` | **BSD-3-Clause** | Lecture/écriture audio WAV | **OUI** |
| `libsndfile1` *(apt)* | Debian Bookworm | **LGPL-2.1 / LGPL-3.0** | Bibliothèque partagée dynamique (`.so`) appelée par `soundfile` | **OUI** (liaison dynamique standard non modifiée autorisée en usage commercial par LGPL). |
| `onnxruntime` | `1.20.1` | **MIT** | Exécution Silero VAD v5 | **OUI** |
| `faster-whisper` | `1.1.1` | **MIT** | Pipeline ASR Whisper CTranslate2 | **OUI** |
| `ctranslate2` | `4.5.0` | **MIT** | Moteur d'inférence C++ INT8 (ASR + MT) | **OUI** |
| `transformers` | `4.49.0` | **Apache-2.0** | Chargement de `M2M100Tokenizer` | **OUI** |
| `sentencepiece` | `0.2.0` | **Apache-2.0** | Tokenisation sous-mots M2M100 | **OUI** |
| `huggingface-hub` | `0.29.1` | **Apache-2.0** | Téléchargement vérifié lors du provisioning | **OUI** |

### 3.2 Conteneur `simplify-live-provisioner` (`Dockerfile.provisioner` — Job ponctuel)
Exécuté une seule fois lors du provisioning pour convertir `facebook/m2m100_418M` en CTranslate2 INT8 :

| Paquet | Version | Licence | Rôle | Compatibilité Commerciale |
| :--- | :--- | :--- | :--- | :--- |
| `torch` (CPU wheel) | `2.5.1+cpu` | **BSD-3-Clause** | Chargement du checkpoint PyTorch `m2m100_418M` par `ct2-transformers-converter` | **OUI** |
| `accelerate` | `1.3.0` | **Apache-2.0** | Chargement `--low_cpu_mem_usage` lors de la conversion | **OUI** |

### 3.3 Conteneur isolé `simplify-live-tts-isolated` (`Dockerfile.tts-isolated` — TTS)
Ce conteneur s'exécute dans un **processus et service Cloud Run distinct** (`port 8101`), accessible uniquement via requêtes HTTP JSON/WAV sur réseau privé :

| Paquet / Bibliothèque | Version | Licence | Rôle | Analyse d'Isolation & Compatibilité Commerciale |
| :--- | :--- | :--- | :--- | :--- |
| `kokoro-onnx` | `0.4.7` | **MIT** | Wrapper ONNX Runtime pour Kokoro-82M | **OUI** |
| `onnxruntime` | `1.20.1` | **MIT** | Inférence ONNX CPU | **OUI** |
| `espeak-ng` *(apt)* + `phonemizer-fork` / `espeakng-loader` | Transitive via `kokoro-onnx` | **GPL-3.0** | Conversion graphème-phonème (G2P) | **OUI en microservice SaaS isolé** : `espeak-ng` n'est ni distribué aux clients, ni lié au serveur Node.js ou à `simplify-live-core`. La communication s'effectue exclusivement par requêtes HTTP stateless (`POST /v1/tts` : texte JSON → octets WAV). |

---

## 4. Composants Explicitement Interdits et Bloqués au Runtime

Toute tentative d'appel ou de téléchargement des identifiants suivants déclenche une erreur `403 LICENSE_COMPLIANCE_BLOCKED` :
- `facebook/nllb-200-distilled-600M` (`CC-BY-NC-4.0`)
- `facebook/mms-1b-all` et `facebook/mms-tts` (`CC-BY-NC-4.0`)
- `MBZUAI/speecht5_tts_clartts_ar` (`CC-BY-NC-4.0`)
- Voix Piper non vérifiées ou non-commerciales (`en_US-lessac`, `hi_IN-pratham`, `ar_JO-kareem`, `it_IT-paola`, `zh_CN-huayan`, `sw_CD-lanfrica`)
