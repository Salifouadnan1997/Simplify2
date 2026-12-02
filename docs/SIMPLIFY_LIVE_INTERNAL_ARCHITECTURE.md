# Simplify Live — Architecture d'Inférence Interne (`INTERNAL`)

Ce document formalise l'architecture cible du mode **`internal_server` (`INTERNAL`)** de Simplify Live, préparée selon l'**Option B** (zéro installation de modèles lourds sur la sandbox 2 vCPU / 4 Gio RAM et zéro déploiement production sans validation explicite).

---

## 1. Topologie & Sécurité (Priorité 1)

```
Navigateur (AudioWorklet PCM 16 kHz / Lecture WAV)
   │  X-Live-Session-Id + X-Live-Guest-Token (ou Bearer JWT)
   │  X-Simplify-Strict-Internal: true
   ▼
Serveur Node.js (/api/live-interpreter/* + Socket.IO)
   │  X-Simplify-Internal-Secret (jamais exposé au navigateur / zéro VITE_*)
   │  Rate-limit + bornes taille/durée audio + logs assainis
   ▼
simplify-live-core (127.0.0.1:8100 ou réseau privé Docker/VPC)
   │  Silero VAD v5 + faster-whisper-small CT2 INT8 + M2M100-418M CT2 INT8
   │  X-Simplify-Internal-Secret (réseau bridge interne uniquement)
   ▼
simplify-live-tts-isolated (expose 8101 uniquement — jamais exposé sur l'hôte)
   │  Kokoro-82M v1.0 ONNX (Apache-2.0) + Piper CC0 + isolation GPL-3.0 (espeak-ng)
```

- **Auth inter-services** : comparaison en temps constant (`hmac.compare_digest`) dans `services/live-inference/app/security.py` via `SIMPLIFY_LIVE_INTERNAL_SECRET` (injecté via variables d'environnement / Secret Manager). Mode fail-closed activé par défaut (`SIMPLIFY_LIVE_REQUIRE_INTERNAL_SECRET=true`).
- **Auth côté client vers Node.js** : `liveRouter.ts` vérifie une session Simplify Live active (`X-Live-Session-Id` + `X-Live-Guest-Token`) ou un JWT Bearer valide sur `/asr`, `/translate`, `/tts`, `/tts-stream` (`SIMPLIFY_LIVE_REQUIRE_INFERENCE_AUTH=true`).
- **Protection des données & logs** : `sanitizeInternalDetail` (Node.js) et `sanitize_log_message` / `sanitize_error_detail` (Python) masquent secrets, jetons Bearer et réponses HTML; aucun contenu audio ni transcription confidentielle n'est journalisé dans les erreurs.
- **Port 8101 non public** : `expose: ["8101"]` dans `docker-compose.yml` et `ingress: internal` dans `cloudrun/service-tts-isolated.yaml`.

---

## 2. Comparatif des moteurs & Audits de licences

### 2.1 ASR — `Systran/faster-whisper-small` (`CTranslate2 INT8`)
- **Licence** : `MIT` (poids Whisper + `faster-whisper` + `CTranslate2`).
- **Ressources CPU** : ~500 Mo disque, ~600–850 Mo RAM résidente en INT8.
- **Cycle de vie** : chargement paresseux à la demande via `LRURuntimeManager`, déchargement propre (`unload()`, `gc.collect()`), `/health` et `/ready` vérifiant le manifeste SHA-256.

### 2.2 MT — `M2M100-418M (CTranslate2 INT8)` vs `OPUS-MT`

| Critère | `facebook/m2m100_418M` (CT2 INT8) | `Helsinki-NLP/opus-mt` (ONNX q8 / CT2) |
| :--- | :--- | :--- |
| **Licence** | `MIT` | `CC-BY-4.0 / Apache-2.0` (attribution requise) |
| **Couverture linguistique** | 100 langues directes N↔N (dont FR, EN, AR, ES, DE, PT, IT, HI, ZH, JA, SW, YO, HA, WO) sans pivot anglais | Paires fixes Bilingues uniquement (un modèle séparé par paire & sens) |
| **Stockage disque** | ~480 Mo unique | ~45–75 Mo par sens de paire (~150 Mo/paire bidirectionnelle) |
| **Empreinte RAM** | ~850–950 Mo (1 seul modèle résident) | ~220 Mo par paire active (explosion mémoire dès 3+ langues en réunion) |
| **Latence CPU (phrase 12 mots)** | ~280–450 ms (4 vCPU) | ~120–220 ms (4 vCPU) |
| **Décision retenue** | **Défaut recommandé pour réunions multilingues (`SIMPLIFY_LIVE_MT_ENGINE=m2m100-418m-ct2`)** | Option pour profil minimal strictement bilingue (`SIMPLIFY_LIVE_MT_ENGINE=opus-mt-onnx`) |

> Note : `NLLB-200` et `Meta MMS` restent **strictement bloqués** au runtime (`CC-BY-NC-4.0`) par `modelRegistry.ts` et `app/registry.py`.

### 2.3 TTS — `Kokoro-82M v1.0 ONNX` + `Piper CC0` vs `MeloTTS`

- **`Kokoro-82M v1.0 ONNX`** (`onnx-community/Kokoro-82M-v1.0-ONNX`, `Apache-2.0`, modèle quantifié ~86 Mo) :
  - Voix vérifiées : `ff_siwis` (FR, `SIWIS / University of Edinburgh CC-BY-4.0`), `af_heart` (EN), `ef_dora` (ES), `pf_dora` (PT), `if_sara` (IT), `hf_alpha` (HI), `jf_alpha` (JA), `zf_xiaobei` (ZH).
  - Dépendances G2P (`espeak-ng`, `phonemizer`) maintenues **strictement isolées** dans le conteneur HTTP `simplify-live-tts-isolated`.
- **`Piper CC0`** (`de_DE-thorsten-medium`, `es_ES-davefx-medium`, `pt_BR-faber-medium`) : voix `CC0 1.0` uniquement (voix non vérifiées/NC explicitement exclues).
- **Évaluation `MeloTTS` (`myshell-ai/MeloTTS`, `MIT`)** :
  - Dépendances vérifiées : `torch` (`BSD-3-Clause`, ~1,8 Go), `unidic-lite / mecab-python3` (`MIT / BSD`, ~80 Mo), `g2p_en / nltk` (`Apache-2.0`, ~45 Mo), `pypinyin` (`MIT`, ~15 Mo).
  - Surcoût d'image estimé : **+2,2 Go** et empreinte RAM supérieure. **Décision** : conserver `Kokoro-82M ONNX` + `Piper CC0` comme moteur CPU principal ; `MeloTTS` reste une option pour nœuds haute mémoire uniquement.

---

## 3. Mode `INTERNAL` strict (Aucun Fallback Externe / Navigateur)

Lorsque le mode `internal_server` (`INTERNAL`) est sélectionné :
- **Interdictions appliquées** :
  - Jamais de `SpeechRecognition` / `webkitSpeechRecognition`
  - Jamais de `window.speechSynthesis`
  - Jamais de repli vers Node ONNX dans `/api/live-interpreter/translate`
  - Jamais de repli vers Gemini, Google Translate, Azure, OpenAI ou MyMemory
- **Codes d'erreur explicites** :
  - `ASR_ENGINE_UNAVAILABLE`
  - `MT_ENGINE_UNAVAILABLE`
  - `TTS_ENGINE_UNAVAILABLE`
- **Honnêteté de disponibilité** : `/api/live-interpreter/status` retourne `operational: true` **uniquement** si `/health` est joignable **et** `/ready` confirme simultanément `engines.asr.ready && engines.mt.ready && engines.tts.ready`.
- **UX** : affichage du code d'erreur, explication claire en français et bouton **« 🔄 Réessayer »** dans Mode A, Mode B et Vue Invité (`/live/:sessionId?token=...`).

---

## 4. Profils de ressources & Dimensionnement

| Profil | CPU (`core` / `tts`) | RAM (`core` / `tts`) | Disque persistant | `SIMPLIFY_LIVE_MAX_LOADED_MODELS` | Concurrence estimée |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1. CPU Minimal (Bilingue / Test)** | `2 vCPU` / `1 vCPU` | `4 Gio` / `1,5 Gio` | `8 Go` (SSD) | `2` (Whisper + MT) | 1–3 utilisateurs actifs (latence ~1,2–2,2 s) |
| **2. Recommandé Multi-Participants** | `4 vCPU` / `2 vCPU` | `6–8 Gio` / `2 Gio` | `15 Go` (SSD) | `2` (+ LRU TTS `2`) | 5–12 participants simultanés (latence ~0,6–1,1 s) |
| **3. Haute Charge Renforcé** | `8 vCPU` / `4 vCPU` (+ GPU L4 optionnel TTS AR/SW) | `12–16 Gio` / `4 Gio` | `30 Go` (NVMe) | `3` | 20–40 participants / plusieurs salons simultanés |

---

## 5. Cache persistant & Stratégie anti-retéléchargement

- Volumes Docker nommés (`simplify_live_models:/models`, `simplify_live_tts_models:/tts-models`) ou PVC Cloud Run / GCE PD monté en lecture-écriture lors du job `simplify-live-provisioner`, puis vérifié au démarrage.
- `scripts/fetch_verified_models.py` écrit `manifest.sha256.json` avec les empreintes SHA-256 de chaque fichier téléchargé/converti.
- Au démarrage et sur `/ready`, `verify_component_manifest()` contrôle présence + SHA-256 sans re-télécharger les modèles déjà présents.

---

## 6. Environnement de test & Validation physique

- Modèle d'environnement : `.env.live.test.example` + `services/live-inference/docker-compose.test.yml` (ports loopback `127.0.0.1:18100`, Worker TTS `expose: 8101`).
- Suites automatisées :
  - `python3 -m unittest discover -s services/live-inference/tests -v`
  - `npx tsx scripts/test-live-internal-strict.ts`
- **Validation multi-appareils réelle requise avant mise en production** : un test final avec **2 appareils physiques distincts** (hôte + invité scannant le QR code sur un réseau réel) reste nécessaire en pré-production pour valider capture micro matérielle, haut-parleur/écouteurs et latence bout-en-bout.
