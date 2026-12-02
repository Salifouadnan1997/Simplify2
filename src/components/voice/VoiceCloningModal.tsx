import React, { useState, useRef, useEffect } from 'react';
import {
  type ProfessionalReadingStyleId,
  type VoiceCatalogEntry,
  type VoiceGender,
  FALLBACK_READING_STYLES,
  base64ToBlobUrl,
  createClonedVoiceProfile,
  deleteClonedVoiceProfile,
  fetchVoiceLibraryCatalog,
  synthesizeWithVoice,
} from '../../services/voiceLibraryClient';

interface VoiceCloningModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultLangCode?: string;
  walletBalance?: number;
  cloneCreationCost?: number;
  isAuthenticated?: boolean;
  existingClonedVoices?: VoiceCatalogEntry[];
  onVoiceCreated?: (newVoice: VoiceCatalogEntry, remainingCredits?: number) => void;
  onVoiceCloned?: (newVoice: VoiceCatalogEntry, remainingCredits?: number) => void;
  onVoiceDeleted?: (deletedVoiceId: string) => void;
}

const CONSENT_STATEMENT =
  "Je certifie sur l'honneur être le titulaire légitime de la voix enregistrée ou disposer d'une autorisation écrite explicite de la personne concernée. Je m'engage à ne pas usurper l'identité d'un tiers.";

export const VoiceCloningModal: React.FC<VoiceCloningModalProps> = ({
  isOpen,
  onClose,
  defaultLangCode,
  walletBalance: propWalletBalance,
  cloneCreationCost: propCloneCreationCost,
  isAuthenticated: propIsAuthenticated,
  existingClonedVoices: propExistingClonedVoices,
  onVoiceCreated,
  onVoiceCloned,
  onVoiceDeleted,
}) => {
  const [voiceName, setVoiceName] = useState('');
  const [langCode, setLangCode] = useState(defaultLangCode || 'fr');
  const [accent, setAccent] = useState('Empreinte vocale naturelle');
  const [gender, setGender] = useState<VoiceGender>('male');
  const [readingStyle, setReadingStyle] = useState<ProfessionalReadingStyleId>('narration');
  const [consentChecked, setConsentChecked] = useState(false);

  const [fetchedBalance, setFetchedBalance] = useState<number>(0);
  const [fetchedCost, setFetchedCost] = useState<number>(15);
  const [fetchedAdmin, setFetchedAdmin] = useState<boolean>(false);
  const [fetchedAuth, setFetchedAuth] = useState<boolean>(false);
  const [fetchedClones, setFetchedClones] = useState<VoiceCatalogEntry[]>([]);

  const walletBalance = fetchedAdmin ? 999999 : (propWalletBalance !== undefined ? propWalletBalance : fetchedBalance);
  const cloneCreationCost = fetchedAdmin ? 0 : (propCloneCreationCost !== undefined ? propCloneCreationCost : fetchedCost);
  const isAuthenticated = propIsAuthenticated !== undefined ? propIsAuthenticated : fetchedAuth;
  const existingClonedVoices = propExistingClonedVoices !== undefined ? propExistingClonedVoices : fetchedClones;

  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [sampleBase64, setSampleBase64] = useState<string>('');
  const [sampleMimeType, setSampleMimeType] = useState<string>('audio/webm');
  const [sampleDurationSec, setSampleDurationSec] = useState<number>(0);
  const [samplePreviewUrl, setSamplePreviewUrl] = useState<string | null>(null);

  const [showConfirmStep, setShowConfirmStep] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [previewingVoiceId, setPreviewingVoiceId] = useState<string | null>(null);
  const [deletingVoiceId, setDeletingVoiceId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const recordStartMsRef = useRef<number>(0);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (defaultLangCode) {
      setLangCode(defaultLangCode.toLowerCase().trim().split(/[-_]/)[0] || 'fr');
    }
  }, [defaultLangCode]);

  useEffect(() => {
    if (!isOpen) return;
    fetchVoiceLibraryCatalog()
      .then((cat) => {
        setFetchedBalance(cat.walletBalance || 0);
        setFetchedCost(typeof cat.cloneCreationCreditCost === 'number' ? cat.cloneCreationCreditCost : 15);
        setFetchedAdmin(Boolean(cat.isAdmin || cat.walletBalance >= 999000));
        setFetchedAuth(Boolean(cat.isAuthenticated));
        setFetchedClones(cat.clonedVoices || []);
      })
      .catch(() => {});
  }, [isOpen]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (samplePreviewUrl) URL.revokeObjectURL(samplePreviewUrl);
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
      }
    };
  }, [samplePreviewUrl]);

  if (!isOpen) return null;

  const missingCredits = Math.max(0, cloneCreationCost - walletBalance);
  const hasEnoughCredits = walletBalance >= cloneCreationCost;

  const startRecording = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      recordedChunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          recordedChunksRef.current.push(e.data);
        }
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const duration = Math.max(1, (Date.now() - recordStartMsRef.current) / 1000);
        const blob = new Blob(recordedChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });

        if (duration < 4.5) {
          setErrorMsg(
            'Échantillon trop court : veuillez enregistrer au moins 5 secondes de parole claire.'
          );
          return;
        }

        const reader = new FileReader();
        reader.onloadend = () => {
          const dataUrl = String(reader.result || '');
          const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
          setSampleBase64(base64);
          setSampleMimeType(blob.type || 'audio/webm');
          setSampleDurationSec(Number(duration.toFixed(1)));
          if (samplePreviewUrl) URL.revokeObjectURL(samplePreviewUrl);
          setSamplePreviewUrl(URL.createObjectURL(blob));
        };
        reader.readAsDataURL(blob);
      };

      recordStartMsRef.current = Date.now();
      setRecordingSeconds(0);
      setIsRecording(true);
      recorder.start();

      timerRef.current = window.setInterval(() => {
        setRecordingSeconds(Math.floor((Date.now() - recordStartMsRef.current) / 1000));
      }, 400);
    } catch {
      setErrorMsg(
        "Impossible d'accéder au microphone. Vérifiez l'autorisation du navigateur ou importez un fichier audio."
      );
    }
  };

  const stopRecording = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setIsRecording(false);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 15 * 1024 * 1024) {
      setErrorMsg('Le fichier audio ne doit pas dépasser 15 Mo.');
      return;
    }

    const tempUrl = URL.createObjectURL(file);
    const audioEl = new Audio(tempUrl);
    audioEl.onloadedmetadata = () => {
      const dur = Number.isFinite(audioEl.duration) && audioEl.duration > 0 ? audioEl.duration : 6.5;
      if (dur < 4.0) {
        URL.revokeObjectURL(tempUrl);
        setErrorMsg("L'échantillon importé doit durer au moins 5 secondes.");
        return;
      }
      const reader = new FileReader();
      reader.onloadend = () => {
        const dataUrl = String(reader.result || '');
        const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
        setSampleBase64(base64);
        setSampleMimeType(file.type || 'audio/wav');
        setSampleDurationSec(Number(dur.toFixed(1)));
        if (samplePreviewUrl) URL.revokeObjectURL(samplePreviewUrl);
        setSamplePreviewUrl(tempUrl);
      };
      reader.readAsDataURL(file);
    };
    audioEl.onerror = () => {
      URL.revokeObjectURL(tempUrl);
      setErrorMsg('Format audio non reconnu. Utilisez un fichier WAV, MP3, M4A ou WebM.');
    };
  };

  const handlePrepareConfirm = () => {
    setErrorMsg(null);
    if (!isAuthenticated) {
      setErrorMsg('Veuillez vous connecter à votre compte Simplify pour cloner votre voix.');
      return;
    }
    if (!voiceName.trim() || voiceName.trim().length < 2) {
      setErrorMsg('Veuillez indiquer un nom pour votre voix clonée (ex: Ma voix narrative).');
      return;
    }
    if (!consentChecked) {
      setErrorMsg('Vous devez cocher la case de consentement légal avant de continuer.');
      return;
    }
    if (!sampleBase64 || sampleDurationSec < 4) {
      setErrorMsg('Veuillez enregistrer ou importer un échantillon vocal d’au moins 5 secondes.');
      return;
    }
    if (!hasEnoughCredits) {
      setErrorMsg(
        `Crédits insuffisants : ${cloneCreationCost} crédits requis, ${walletBalance} disponible(s). Il vous manque ${missingCredits} crédit(s).`
      );
      return;
    }
    setShowConfirmStep(true);
  };

  const handleConfirmCreateClone = async () => {
    setErrorMsg(null);
    setIsSubmitting(true);
    try {
      const res = await createClonedVoiceProfile({
        name: voiceName.trim(),
        langCode,
        accent,
        gender,
        readingStyle,
        consentConfirmed: consentChecked,
        consentText: CONSENT_STATEMENT,
        sampleDurationSec,
        sampleMimeType,
        sampleAudioBase64: sampleBase64,
        userConfirmedPaid: true,
      });

      if (!res.success || !res.clonedVoice) {
        setErrorMsg(res.error || 'Échec de la création du profil de voix clonée.');
        setShowConfirmStep(false);
        return;
      }

      setSuccessMsg(
        `Votre voix clonée « ${res.clonedVoice.name} » a été créée avec succès et associée uniquement à votre compte.`
      );
      setVoiceName('');
      setSampleBase64('');
      setSampleDurationSec(0);
      setShowConfirmStep(false);
      if (res.remainingCredits !== undefined) {
        setFetchedBalance(res.remainingCredits);
      }
      setFetchedClones((prev) => [res.clonedVoice!, ...prev]);
      onVoiceCreated?.(res.clonedVoice, res.remainingCredits);
      onVoiceCloned?.(res.clonedVoice, res.remainingCredits);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Erreur réseau lors du clonage vocal.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePreviewExistingClone = async (voice: VoiceCatalogEntry) => {
    setErrorMsg(null);
    setPreviewingVoiceId(voice.id);
    try {
      const res = await synthesizeWithVoice({
        voiceId: voice.id,
        text: voice.previewText,
        langCode: voice.langCode || 'fr',
        readingStyle: voice.readingStyle,
        isPreview: true,
      });
      if (!res.success || !res.audioBase64) {
        setErrorMsg(res.error || 'Impossible de lire l’aperçu de cette voix clonée.');
        return;
      }
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
      }
      const url = base64ToBlobUrl(res.audioBase64, res.mimeType);
      const audio = new Audio(url);
      previewAudioRef.current = audio;
      audio.onended = () => {
        setPreviewingVoiceId(null);
        URL.revokeObjectURL(url);
      };
      await audio.play();
    } catch {
      setPreviewingVoiceId(null);
    }
  };

  const handleDeleteClone = async (voiceId: string) => {
    setErrorMsg(null);
    setDeletingVoiceId(voiceId);
    try {
      const res = await deleteClonedVoiceProfile(voiceId);
      if (res.success) {
        setSuccessMsg(
          res.message || 'Profil de voix clonée et échantillon supprimés définitivement.'
        );
        setFetchedClones((prev) => prev.filter((v) => v.id !== voiceId));
        onVoiceDeleted?.(voiceId);
      } else {
        setErrorMsg(res.error || 'Impossible de supprimer cette voix clonée.');
      }
    } finally {
      setDeletingVoiceId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[120] bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-2xl w-full shadow-2xl border border-slate-200 overflow-hidden my-auto">
        {/* Header */}
        <div className="bg-slate-900 text-white px-5 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="text-2xl">🎙️</span>
            <div>
              <h3 className="text-base sm:text-lg font-bold">Cloner ma voix — Studio Personnel</h3>
              <p className="text-xs text-slate-300">
                Créez votre profil vocal personnel isolé pour Simplify Translate & Simplify Flybook
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center font-bold cursor-pointer"
          >
            ✕
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
          {/* Explanation & Isolation Guarantee */}
          <div className="bg-indigo-50/80 border border-indigo-200 rounded-2xl p-3.5 text-xs text-slate-700 space-y-1.5">
            <div className="font-bold text-indigo-950 flex items-center gap-1.5">
              <span>🔒</span>
              <span>Fonctionnement & Isolation stricte par compte</span>
            </div>
            <p>
              Enregistrez ou importez un échantillon clair de votre voix (minimum 5 secondes).
              Simplify analyse votre timbre pour créer un profil vocal personnel utilisable dans{' '}
              <strong>Simplify Translate</strong> et <strong>Simplify Flybook</strong>.
            </p>
            <p className="text-indigo-900 font-semibold">
              • Votre voix clonée est strictement privée : aucun autre utilisateur ne peut la voir
              ni l’utiliser. Vous pouvez la supprimer définitivement à tout moment.
            </p>
          </div>

          {/* Credit Cost & Balance Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 text-xs">
            <div>
              <span className="text-slate-500 font-medium">Coût de création du profil :</span>{' '}
              <span className="font-extrabold text-slate-900">{cloneCreationCost} crédits</span>
              <span className="text-slate-400 mx-1.5">•</span>
              <span className="text-slate-500">Synthèse : 3 crédits / 1k car.</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-bold text-slate-800">
                💳 Solde : {walletBalance} crédit{walletBalance > 1 ? 's' : ''}
              </span>
              {!hasEnoughCredits && (
                <span className="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-900 font-bold">
                  ⚠️ Manque {missingCredits} crédit{missingCredits > 1 ? 's' : ''}
                </span>
              )}
            </div>
          </div>

          {errorMsg && (
            <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl px-4 py-3 text-xs font-semibold flex items-start gap-2">
              <span>⚠️</span>
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-2xl px-4 py-3 text-xs font-semibold flex items-start gap-2">
              <span>✅</span>
              <span>{successMsg}</span>
            </div>
          )}

          {/* Form Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Nom de votre voix clonée *
              </label>
              <input
                type="text"
                value={voiceName}
                onChange={(e) => setVoiceName(e.target.value)}
                placeholder="Ex: Ma voix narrative pro"
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Langue principale de référence
              </label>
              <select
                value={langCode}
                onChange={(e) => setLangCode(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm text-slate-900 bg-white focus:ring-2 focus:ring-indigo-500 outline-none"
              >
                <option value="fr">🇫🇷 Français</option>
                <option value="en">🇬🇧 Anglais (English)</option>
                <option value="es">🇪🇸 Espagnol (Español)</option>
                <option value="pt">🇵🇹 Portugais (Português)</option>
                <option value="ar">🇸🇦 Arabe (العربية)</option>
                <option value="ha">🇳🇬 Haoussa (Hausa)</option>
                <option value="yo">🇳🇬 Yoruba (Yorùbá)</option>
                <option value="ak">🇬🇭 Twi / Akan (Ghana)</option>
                <option value="wo">🇸🇳 Wolof (Sénégal)</option>
                <option value="ee">🇹🇬 Éwé (Eʋegbe)</option>
                <option value="fon">🇧🇯 Fon (Fɔngbe)</option>
                <option value="am">🇪🇹 Amharique (አማርኛ)</option>
                <option value="rw">🇷🇼 Kinyarwanda</option>
                <option value="rn">🇧🇮 Kirundi</option>
                <option value="om">🇪🇹 Oromo (Afaan Oromoo)</option>
                <option value="ti">🇪🇷 Tigrigna (ትግርኛ)</option>
                <option value="mg">🇲🇬 Malgache (Malagasy)</option>
                <option value="af">🇿🇦 Afrikaans</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Registre / Genre vocal
              </label>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value as VoiceGender)}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm text-slate-900 bg-white focus:ring-2 focus:ring-indigo-500 outline-none"
              >
                <option value="male">👨 Timbre masculin</option>
                <option value="female">👩 Timbre féminin</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Style de lecture par défaut
              </label>
              <select
                value={readingStyle}
                onChange={(e) => setReadingStyle(e.target.value as ProfessionalReadingStyleId)}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm text-slate-900 bg-white focus:ring-2 focus:ring-indigo-500 outline-none"
              >
                {FALLBACK_READING_STYLES.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.icon} {st.nameFr}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Audio Sample Recording or Upload */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800">
                🎤 Échantillon vocal (minimum 5 secondes)
              </span>
              {sampleDurationSec > 0 && (
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold">
                  ✓ Échantillon validé ({sampleDurationSec}s)
                </span>
              )}
            </div>

            <p className="text-xs text-slate-600 italic">
              Texte suggéré à lire : « Bonjour, je crée mon profil vocal personnel sur Simplify
              afin d’écouter mes documents traduits et mes livres numériques avec ma propre voix. »
            </p>

            <div className="flex flex-wrap items-center gap-2.5">
              {!isRecording ? (
                <button
                  type="button"
                  onClick={startRecording}
                  className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors"
                >
                  <span>🎙️</span>
                  <span>Enregistrer au micro</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopRecording}
                  className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-2 animate-pulse cursor-pointer"
                >
                  <span>⏹️</span>
                  <span>Arrêter ({recordingSeconds}s)</span>
                </button>
              )}

              <label className="px-4 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors">
                <span>📁</span>
                <span>Importer un fichier audio</span>
                <input
                  type="file"
                  accept="audio/*"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>

              {samplePreviewUrl && (
                <audio controls src={samplePreviewUrl} className="h-9 max-w-[220px]" />
              )}
            </div>
          </div>

          {/* Mandatory Consent Checkbox */}
          <label className="flex items-start gap-3 p-3.5 rounded-2xl bg-amber-50/70 border border-amber-200 cursor-pointer">
            <input
              type="checkbox"
              checked={consentChecked}
              onChange={(e) => setConsentChecked(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-indigo-600 rounded"
            />
            <span className="text-xs text-slate-800 leading-relaxed">
              <strong>Consentement obligatoire :</strong> {CONSENT_STATEMENT}
            </span>
          </label>

          {/* Confirmation Dialog before spending credits */}
          {!showConfirmStep ? (
            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-xs font-bold hover:bg-slate-100 cursor-pointer"
              >
                Fermer
              </button>
              <button
                type="button"
                onClick={handlePrepareConfirm}
                className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
              >
                Vérifier et créer ma voix clonée ({cloneCreationCost} crédits)
              </button>
            </div>
          ) : (
            <div className="bg-indigo-950 text-white rounded-2xl p-4 space-y-3">
              <div className="text-xs font-bold flex items-center gap-2">
                <span>💳</span>
                <span>Confirmation de débit en crédits Simplify</span>
              </div>
              <p className="text-xs text-indigo-100">
                La création du profil vocal cloné <strong>« {voiceName} »</strong> va débiter{' '}
                <strong>{cloneCreationCost} crédits</strong> de votre solde actuel (
                {walletBalance} crédits disponibles). En cas d’échec technique, vos crédits sont
                automatiquement recrédités.
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setShowConfirmStep(false)}
                  className="px-3.5 py-2 rounded-xl bg-indigo-900 hover:bg-indigo-800 text-indigo-100 text-xs font-bold cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleConfirmCreateClone}
                  className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-slate-950 text-xs font-extrabold cursor-pointer"
                >
                  {isSubmitting
                    ? '⏳ Création du profil vocal...'
                    : `✅ Confirmer (${cloneCreationCost} crédits)`}
                </button>
              </div>
            </div>
          )}

          {/* Existing Cloned Voices List for this User */}
          {existingClonedVoices.length > 0 && (
            <div className="pt-3 border-t border-slate-200 space-y-2.5">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                Mes profils de voix clonées ({existingClonedVoices.length})
              </h4>
              <div className="space-y-2">
                {existingClonedVoices.map((cv) => (
                  <div
                    key={cv.id}
                    className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-2xl bg-slate-50 border border-slate-200"
                  >
                    <div>
                      <div className="text-xs font-bold text-slate-900">{cv.name}</div>
                      <div className="text-[11px] text-slate-500">
                        {cv.badgeLabelFr} • {cv.descriptionFr}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handlePreviewExistingClone(cv)}
                        disabled={previewingVoiceId === cv.id}
                        className="px-3 py-1.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 text-xs font-bold cursor-pointer"
                      >
                        {previewingVoiceId === cv.id ? '🔊 Lecture...' : '🔊 Préécouter'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteClone(cv.id)}
                        disabled={deletingVoiceId === cv.id}
                        className="px-3 py-1.5 rounded-xl bg-rose-50 border border-rose-200 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer"
                      >
                        {deletingVoiceId === cv.id ? '⏳...' : '🗑️ Supprimer'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
