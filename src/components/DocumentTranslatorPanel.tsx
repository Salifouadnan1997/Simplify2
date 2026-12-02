/**
 * Autonomous Document Translator Panel — 100% On-Device Neural Translation
 * Tool Name: Traducteur de documents Simplify
 *
 * Nouvelle Interface Bipartite Simplifiée :
 * 1. TEXTE ORIGINAL : Contenu extrait dans son ordre d'origine avec repères de page discrets.
 * 2. TEXTE TRADUIT : Traduction intégrale fluide dans la langue choisie, avec support RTL.
 * 3. Affichage : Côte-à-côte sur grand écran / 2 onglets épurés sur mobile.
 * 4. Indicateurs discrets d'état réel sans fausse barre de pourcentage :
 *    - « Analyse du document en cours... »
 *    - « Téléchargement du modèle de traduction en cours... » (si premier téléchargement)
 *    - « Traduction du document en cours... »
 *    - « Traduction terminée. »
 * 5. Conservation intégrale : Lecture vocale fluide, Exports PDF / Word / TXT / Copier,
 *    Ouverture dans l'éditeur et sauvegarde dans « Mes documents ».
 */

import React, { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { getLanguageDisplayName } from '../i18n';
import {
  extractContentFromFile,
  type ExtractionResult,
} from '../utils/contentExtractor';
import {
  detectDocumentLanguageLocally,
  SUPPORTED_LANGUAGES_CATALOG,
  isRtlLanguageCode,
  hasDominantRtlScript,
  type DetectedLanguageResult,
} from '../utils/languageDetector';
import { TranslationPacksModal } from './TranslationPacksModal';
import { UserEngineModeSelector } from './UserEngineModeSelector';
import {
  getInstalledTranslationPacks,
  syncInstalledPacksWithCache,
  markPairPackInstalled,
  type TranslationPackMeta,
} from '../utils/translationPackManager';
import {
  type DocumentTranslationSession,
  createDocumentTranslationSession,
  rebuildFullTranslatedText,
  translateSingleSegmentLocallyAsync,
  saveTranslationSessionLocally,
  loadTranslationSessionLocally,
  exportTranslatedSessionToPdf,
  exportTranslatedSessionToDocx,
  exportTranslatedSessionToTxt,
  buildTranslatedSessionTxtBlob,
  exportBilingualSessionToPdf,
  estimateTranslatedExportLayout,
} from '../utils/localTranslationEngine';
import { createShareableDownloadLink } from '../utils/shareDownloadLink';
import { backgroundDownloadManager } from '../utils/backgroundDownloadManager';
import { ShareDownloadLinkModal } from './ShareDownloadLinkModal';
import {
  hasNeuralModelForPair,
  verifyNeuralModelCachedOffline,
  loadNeuralTranslationPipeline,
  recycleTranslatedDocumentSegments,
  translateSegmentsBatchWithNeuralModel,
} from '../utils/neuralTranslationService';
import {
  speakTextSegment,
  stopSpeechSynthesis,
  pauseSpeechSynthesis,
  resumeSpeechSynthesis,
  cleanTextForSpeech,
  isSpeakableText,
  generateTranslatedAudioWav,
  getLanguageBcp47,
} from '../utils/translationSpeechService';
import {
  saveDocument,
  hydrateFullDocument,
} from '../lib/syncService';
import { extractReadableTextFromSmartDocument } from '../utils/learningEngine';
import { createNewBlankDocument, paginateHtml } from '../utils';
import { SmartDocument } from '../types';
import { preprocessDocumentInBackground, compressAnyImportedAssetInBackground, compressBlobSilently } from '../utils/documentCompressionEngine';
import {
  buildHistoryDocumentId,
  saveImportedSourceToHistory,
  saveTranslationResultToHistory,
  loadTranslationHistoryDetail,
} from '../utils/translationHistoryService';
import { TranslationHistoryPanel } from './TranslationHistoryPanel';
import { performLocalOcr, mapLangCodeToTesseract } from '../utils/localOcr';
import { MultiPageScannerModal } from './MultiPageScannerModal';
import { VoiceSelectorModal } from './voice/VoiceSelectorModal';
import { VoiceCloningModal } from './voice/VoiceCloningModal';
import {
  fetchVoiceCatalog,
  synthesizeWithVoice,
  base64ToBlobUrl,
  createUnlockedAudioElement,
  getSavedVoicePreference,
  saveVoicePreference,
  type VoiceDefinition,
  type ReadingStyleId,
  type VoiceCategory,
  type VoiceSynthesisResult,
} from '../services/voiceLibraryClient';

interface DocumentTranslatorPanelProps {
  currentUser?: any;
  onRequireAuth?: () => void;
  onClose?: () => void;
  onOpenDocumentInEditor?: (docId: string, createdDoc?: SmartDocument, updatedDocs?: SmartDocument[]) => void;
  onRequestOpenMyDocumentsPage?: () => void;
  selectedDocumentFromLibrary?: SmartDocument | null;
  onConsumeSelectedDocument?: () => void;
  initialHistorySelection?: { id: string; targetLang?: string } | null;
  onConsumeHistorySelection?: () => void;
}

function extractStructuredTextFromSmartDocument(doc: SmartDocument): {
  rawText: string;
  pageCount: number;
} {
  const res = extractReadableTextFromSmartDocument(doc);
  return {
    rawText: res.extractedText || '',
    pageCount: Math.max(1, res.pageCount || 1),
  };
}

function normalizeSpeechToken(word: string): string {
  return String(word || '')
    .toLowerCase()
    .replace(/['’`]/g, "'")
    .replace(/[.,;!?:"«»()[\]{}]/g, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function collapseAdjacentWordRepeats(text: string): string {
  const cleanedInput = String(text || '').replace(/\s+/g, ' ').trim();
  if (!cleanedInput) return '';
  const words = cleanedInput.split(' ');
  if (words.length < 2) return cleanedInput;

  let current = [...words];
  const maxSpan = Math.min(12, Math.floor(current.length / 2));
  for (let ngramLen = maxSpan; ngramLen >= 1; ngramLen--) {
    let i = 0;
    const nextPass: string[] = [];
    while (i < current.length) {
      if (i + 2 * ngramLen <= current.length) {
        let identical = true;
        for (let k = 0; k < ngramLen; k++) {
          const a = normalizeSpeechToken(current[i + k]);
          const b = normalizeSpeechToken(current[i + ngramLen + k]);
          if (!a || a !== b) {
            identical = false;
            break;
          }
        }
        if (identical) {
          i += ngramLen;
          continue;
        }
      }
      nextPass.push(current[i]);
      i++;
    }
    current = nextPass;
  }
  return current.join(' ');
}

function mergeSpeechSegmentsWithoutOverlap(existingText: string, incomingText: string): string {
  const base = String(existingText || '').replace(/\s+/g, ' ').trim();
  const incoming = collapseAdjacentWordRepeats(incomingText);
  if (!base) return incoming;
  if (!incoming) return base;

  const baseRawWords = base.split(' ');
  const incRawWords = incoming.split(' ');
  const baseNormWords = baseRawWords.map(normalizeSpeechToken).filter(Boolean);
  const incNormWords = incRawWords.map(normalizeSpeechToken).filter(Boolean);

  if (baseNormWords.length === 0) return incoming;
  if (incNormWords.length === 0) return base;

  const baseNormStr = baseNormWords.join(' ');
  const incNormStr = incNormWords.join(' ');

  // 1. Incoming extends base from start (Android cumulative utterance replacement)
  if (incNormStr === baseNormStr) return base;
  if (incNormStr.startsWith(baseNormStr + ' ')) {
    return incoming;
  }

  // 2. Incoming is already fully present inside the tail of base
  const recentTailWords = baseNormWords.slice(-Math.max(incNormWords.length * 2, 24)).join(' ');
  if (recentTailWords === incNormStr || recentTailWords.endsWith(' ' + incNormStr)) {
    return base;
  }

  // 3. Find longest suffix-of-base === prefix-of-incoming word overlap
  let maxOverlap = 0;
  const maxCheck = Math.min(baseNormWords.length, incNormWords.length);
  for (let len = 1; len <= maxCheck; len++) {
    let matches = true;
    for (let i = 0; i < len; i++) {
      if (baseNormWords[baseNormWords.length - len + i] !== incNormWords[i]) {
        matches = false;
        break;
      }
    }
    if (matches) {
      maxOverlap = len;
    }
  }

  if (maxOverlap > 0) {
    const remainingWords = incRawWords.slice(maxOverlap);
    if (remainingWords.length === 0) return base;
    return `${base} ${remainingWords.join(' ')}`.trim();
  }

  return `${base} ${incoming}`.trim();
}

export const DocumentTranslatorPanel: React.FC<DocumentTranslatorPanelProps> = ({
  currentUser,
  onClose,
  onOpenDocumentInEditor,
  onRequestOpenMyDocumentsPage,
  selectedDocumentFromLibrary,
  onConsumeSelectedDocument,
  initialHistorySelection,
  onConsumeHistorySelection,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const multiPhotoInputRef = useRef<HTMLInputElement>(null);
  const sourceScrollRef = useRef<HTMLDivElement>(null);
  const translatedScrollRef = useRef<HTMLDivElement>(null);
  const isSyncingScrollRef = useRef<boolean>(false);
  const exportMenuWrapperRef = useRef<HTMLDivElement>(null);

  // Document & Audio State
  const [activeDocumentId, setActiveDocumentId] = useState<string>('doc-local');
  const [documentTitle, setDocumentTitle] = useState<string>('');
  const [extractedRawText, setExtractedRawText] = useState<string>('');
  const [liveMicInterimText, setLiveMicInterimText] = useState<string>('');
  const [importedAudioUrl, setImportedAudioUrl] = useState<string | null>(null);
  const [audioTranscriptionError, setAudioTranscriptionError] = useState<string | null>(null);
  const importedAudioFileRef = useRef<File | null>(null);
  const activeSourceTypeRef = useRef<'document' | 'audio' | 'voice'>('document');
  const [isVoiceSource, setIsVoiceSource] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [detectedSourcePages, setDetectedSourcePages] = useState<number>(1);
  const [isExtracting, setIsExtracting] = useState<boolean>(false);
  const [extractionStatus, setExtractionStatus] = useState<string>('');
  const [fileDetails, setFileDetails] = useState<{
    name: string;
    size: string;
    format: string;
    pageCount: number;
  } | null>(null);

  // Translation State
  const [session, setSession] = useState<DocumentTranslationSession | null>(null);
  const [fullTranslatedText, setFullTranslatedText] = useState<string>('');
  const [isTranslating, setIsTranslating] = useState<boolean>(false);
  const [isManualRecycling, setIsManualRecycling] = useState<boolean>(false);
  const [translationStatus, setTranslationStatus] = useState<string>('');
  const [downloadConfigModal, setDownloadConfigModal] = useState<{
    format: 'pdf' | 'bilingual-pdf' | 'docx';
    targetPages: number;
    fontSizePt: number;
    defaultFontSizePt: number;
    textAlign: 'left' | 'center' | 'right' | 'justify' | 'original';
    headingColor: string;
    fontFamily: 'helvetica' | 'times' | 'courier';
    scope: 'source' | 'translated';
  } | null>(null);
  const [exportDeliveryMode, setExportDeliveryMode] = useState<'download' | 'link'>('download');
  const [shareDownloadModal, setShareDownloadModal] = useState<{
    downloadUrl: string;
    filename: string;
    sizeBytes: number;
  } | null>(null);
  const [isCreatingDownloadLink, setIsCreatingDownloadLink] = useState<boolean>(false);
  const [downloadLinkProgress, setDownloadLinkProgress] = useState<number>(0);
  const [downloadLinkStageLabel, setDownloadLinkStageLabel] = useState<string>('');
  const downloadLinkAbortRef = useRef<AbortController | null>(null);
  const pauseRef = useRef<boolean>(false);

  const { t, i18n } = useTranslation();

  // Languages & Packs (with automatic persistence of user's last language preference; independent from UI language)
  const [detectedLang, setDetectedLang] = useState<DetectedLanguageResult | null>(null);
  const [detectedSuggestion, setDetectedSuggestion] = useState<{
    code: string;
    confidence: number;
  } | null>(null);
  const lastImportedFileRef = useRef<File | null>(null);
  const [canRetryWithOcr, setCanRetryWithOcr] = useState<boolean>(false);

  const [sourceLangCode, setSourceLangCode] = useState<string>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('simplify_preferred_translation_langs') || '{}');
      return saved.sourceLang || 'auto';
    } catch {
      return 'auto';
    }
  });
  const [targetLangCode, setTargetLangCode] = useState<string>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('simplify_preferred_translation_langs') || '{}');
      const savedSrc = saved.sourceLang || 'auto';
      const savedTgt = saved.targetLang || 'en';
      if (savedSrc !== 'auto' && savedTgt === savedSrc) {
        return savedSrc === 'fr' ? 'en' : 'fr';
      }
      return savedTgt;
    } catch {
      return 'en';
    }
  });
  const [showPacksModal, setShowPacksModal] = useState<boolean>(false);
  const [installedPacks, setInstalledPacks] = useState<TranslationPackMeta[]>(() =>
    getInstalledTranslationPacks()
  );

  // Resolved concrete source language: manual selection ALWAYS has priority; 'auto' uses detected language
  const effectiveSourceLang =
    sourceLangCode === 'auto'
      ? detectedLang && detectedLang.confidence > 0 && detectedLang.detectedScript !== 'Unknown'
        ? detectedLang.code
        : ''
      : sourceLangCode;
  const resolvedSourceForEngine =
    effectiveSourceLang || (targetLangCode === 'fr' ? 'en' : 'fr');

  const pickAlternativeTargetLang = (srcCode: string): string => {
    if (srcCode === 'fr') return 'en';
    const uiBase = (i18n.language || 'fr').toLowerCase().slice(0, 2);
    const uiSupported = SUPPORTED_LANGUAGES_CATALOG.some((l) => l.code === uiBase);
    if (uiSupported && uiBase !== srcCode) return uiBase;
    return 'fr';
  };

  const resolveLanguagesAfterImport = (
    text: string
  ): {
    effectiveSrc: string;
    nextTarget: string;
    langResult: DetectedLanguageResult;
  } => {
    const langResult = detectDocumentLanguageLocally(text);
    setDetectedLang(langResult);

    const hasReliableDetection =
      text.trim().length > 0 &&
      langResult.detectedScript !== 'Unknown' &&
      langResult.confidence >= 50;

    if (sourceLangCode === 'auto') {
      const resolvedSrc = hasReliableDetection
        ? langResult.code
        : targetLangCode === 'fr'
          ? 'en'
          : 'fr';
      const nextTarget =
        targetLangCode !== resolvedSrc
          ? targetLangCode
          : pickAlternativeTargetLang(resolvedSrc);
      setDetectedSuggestion(null);
      if (nextTarget !== targetLangCode) {
        setTargetLangCode(nextTarget);
      }
      return { effectiveSrc: resolvedSrc, nextTarget, langResult };
    }

    // Manual source language choice is strictly preserved — NEVER silently overwritten
    const effectiveSrc = sourceLangCode;
    const nextTarget =
      targetLangCode !== effectiveSrc
        ? targetLangCode
        : pickAlternativeTargetLang(effectiveSrc);
    if (nextTarget !== targetLangCode) {
      setTargetLangCode(nextTarget);
    }

    if (
      hasReliableDetection &&
      langResult.confidence >= 55 &&
      langResult.code !== effectiveSrc
    ) {
      setDetectedSuggestion({
        code: langResult.code,
        confidence: langResult.confidence,
      });
    } else {
      setDetectedSuggestion(null);
    }

    return { effectiveSrc, nextTarget, langResult };
  };

  const handleSourceLangChange = (nextSource: string) => {
    setSourceLangCode(nextSource);
    setDetectedSuggestion(null);
    if (nextSource !== 'auto' && nextSource === targetLangCode) {
      const altTarget = pickAlternativeTargetLang(nextSource);
      setTargetLangCode(altTarget);
      showToast(
        'success',
        t('translatorFix.targetAutoSwitchedNotice', {
          lang: getLanguageDisplayName(altTarget, i18n.language),
        })
      );
    } else if (
      nextSource === 'auto' &&
      detectedLang &&
      detectedLang.confidence >= 50 &&
      detectedLang.detectedScript !== 'Unknown' &&
      detectedLang.code === targetLangCode
    ) {
      const altTarget = pickAlternativeTargetLang(detectedLang.code);
      setTargetLangCode(altTarget);
    }
  };

  const handleTargetLangChange = (nextTarget: string) => {
    setTargetLangCode(nextTarget);
  };

  const handleApplyDetectedSuggestion = () => {
    if (!detectedSuggestion) return;
    handleSourceLangChange(detectedSuggestion.code);
  };

  // Persist language pair preference whenever modified (never tied to UI language changes)
  useEffect(() => {
    try {
      localStorage.setItem(
        'simplify_preferred_translation_langs',
        JSON.stringify({ sourceLang: sourceLangCode, targetLang: targetLangCode })
      );
    } catch {
      // Ignore
    }
  }, [sourceLangCode, targetLangCode]);

  // Mobile View Switcher: 'source' (Texte Original) | 'translated' (Texte Traduit)
  const [mobileActiveTab, setMobileActiveTab] = useState<'source' | 'translated'>('translated');

  // Feedback Notifications
  const [feedbackNotice, setFeedbackNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [isExportingAudio, setIsExportingAudio] = useState<boolean>(false);
  const [exportAudioPercent, setExportAudioPercent] = useState<number>(0);
  const [exportAudioEtaLabel, setExportAudioEtaLabel] = useState<string>('');
  const [isDownloadingSourceAudio, setIsDownloadingSourceAudio] = useState<boolean>(false);
  const [sourceAudioPercent, setSourceAudioPercent] = useState<number>(0);
  const [sourceAudioEtaLabel, setSourceAudioEtaLabel] = useState<string>('');
  const exportAudioAbortRef = useRef<AbortController | null>(null);
  const sourceAudioAbortRef = useRef<AbortController | null>(null);
  const exportAudioStartRef = useRef<number>(0);
  const sourceAudioStartRef = useRef<number>(0);

  const computeAudioEtaLabel = (startMs: number, percent: number): string => {
    if (!startMs || percent < 3 || percent >= 99) return '';
    const elapsedSec = (Date.now() - startMs) / 1000;
    if (elapsedSec < 1.5) return '';
    const remainingSec = Math.max(1, Math.round((elapsedSec * (100 - percent)) / percent));
    if (remainingSec >= 60) {
      const mins = Math.floor(remainingSec / 60);
      const secs = remainingSec % 60;
      return secs > 0 ? `~${mins} min ${secs} s` : `~${mins} min`;
    }
    return `~${remainingSec} s`;
  };
  const [isSavingToMyDocs, setIsSavingToMyDocs] = useState<boolean>(false);
  const [showExportMenu, setShowExportMenu] = useState<boolean>(false);
  const [exportScope, setExportScope] = useState<'source' | 'translated'>('translated');
  const [exportMenuPos, setExportMenuPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const [showHistoryModal, setShowHistoryModal] = useState<boolean>(false);
  const [showImportMenu, setShowImportMenu] = useState<boolean>(false);
  const [showScannerModal, setShowScannerModal] = useState<boolean>(false);
  const [scannerMode, setScannerMode] = useState<'camera' | 'photos'>('camera');
  const [scannerInitialFiles, setScannerInitialFiles] = useState<File[]>([]);

  // Direct Microphone Voice Recording State
  const [isRecordingMic, setIsRecordingMic] = useState<boolean>(false);
  const [recordingSeconds, setRecordingSeconds] = useState<number>(0);
  const isRecordingMicRef = useRef<boolean>(false);
  const isStartingMicRef = useRef<boolean>(false);
  const micPermissionGrantedRef = useRef<boolean>(false);
  const micSessionTokenRef = useRef<number>(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const speechRecognitionRef = useRef<any>(null);
  const micFinalTranscriptRef = useRef<string>('');
  const micSessionFinalRef = useRef<string>('');
  const micInterimTranscriptRef = useRef<string>('');
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<number | null>(null);
  const speechRestartTimerRef = useRef<number | null>(null);
  const speechSilenceTimerRef = useRef<number | null>(null);
  const isAutoTranslatingAudioRef = useRef<boolean>(false);

  // Synchronized Audio Playback State
  const [isPlayingAudio, setIsPlayingAudio] = useState<boolean>(false);
  const [isAudioPaused, setIsAudioPaused] = useState<boolean>(false);
  const [playingMode, setPlayingMode] = useState<'target' | 'source' | null>(null);
  const [activeSpeechParagraphIndex, setActiveSpeechParagraphIndex] = useState<number | null>(null);
  const [speechRate, setSpeechRate] = useState<number>(1.0);
  const isContinuousPlayingRef = useRef<boolean>(false);
  const activeHtmlAudioRef = useRef<HTMLAudioElement | null>(null);
  const activeHtmlAudioUrlRef = useRef<string | null>(null);
  const audioSessionIdRef = useRef<number>(0);
  const paragraphPauseTimerRef = useRef<number | null>(null);
  const isAudioPausedRef = useRef<boolean>(false);
  const pendingResumeResolverRef = useRef<(() => void) | null>(null);
  const paragraphPrefetchMapRef = useRef<Map<string, Promise<VoiceSynthesisResult>>>(new Map());
  const predecodedAudioMapRef = useRef<Map<string, { url: string; audio: HTMLAudioElement }>>(new Map());

  // Direct Text Input / Paste Mode State
  const [isDirectTextMode, setIsDirectTextMode] = useState<boolean>(false);
  const [directTextDraft, setDirectTextDraft] = useState<string>('');
  const [directTextTitleDraft, setDirectTextTitleDraft] = useState<string>('');

  // Common Multilingual Voice Library & Cloning State
  const initialVoicePref = getSavedVoicePreference();
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>(initialVoicePref.voiceId);
  const [selectedReadingStyle, setSelectedReadingStyle] = useState<ReadingStyleId>(
    initialVoicePref.readingStyle
  );
  const [selectedVoiceMeta, setSelectedVoiceMeta] = useState<VoiceDefinition | null>(null);
  const [showVoiceSelectorModal, setShowVoiceSelectorModal] = useState<boolean>(false);
  const [voiceModalInitialTab, setVoiceModalInitialTab] = useState<VoiceCategory>('basic');
  const [voiceModalInitialLang, setVoiceModalInitialLang] = useState<string>('all');
  const [showVoiceCloningModal, setShowVoiceCloningModal] = useState<boolean>(false);
  const [voiceAudioTargetScope, setVoiceAudioTargetScope] = useState<'source' | 'target'>('target');
  const [audioVoiceWarning, setAudioVoiceWarning] = useState<{
    message: string;
    targetLang?: string;
    needsProVoice?: boolean;
    needsConfirmPaid?: boolean;
    pendingMode?: 'target' | 'source';
  } | null>(null);
  const unlockedAudioRef = useRef<HTMLAudioElement | null>(null);
  const userConfirmedPaidVoiceRef = useRef<boolean>(false);

  const openVoiceDestination = (
    tab: VoiceCategory,
    scope: 'source' | 'target',
    langFilter = 'all'
  ) => {
    setVoiceAudioTargetScope(scope);
    setVoiceModalInitialTab(tab);
    setVoiceModalInitialLang(langFilter);
    setShowVoiceSelectorModal(true);
  };

  const stopMicResources = (forceAbort = false) => {
    if (recordingTimerRef.current !== null) {
      window.clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    if (speechRestartTimerRef.current !== null) {
      window.clearTimeout(speechRestartTimerRef.current);
      speechRestartTimerRef.current = null;
    }
    if (speechSilenceTimerRef.current !== null) {
      window.clearTimeout(speechSilenceTimerRef.current);
      speechSilenceTimerRef.current = null;
    }
    if (speechRecognitionRef.current) {
      const rec = speechRecognitionRef.current;
      speechRecognitionRef.current = null;
      try {
        rec.onstart = null;
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        if (forceAbort && typeof rec.abort === 'function') {
          rec.abort();
        } else {
          rec.stop();
        }
      } catch {
        try {
          rec.abort?.();
        } catch {}
      }
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
  };

  // Sync cache & voice catalog on mount & stop audio/mic on unmount
  useEffect(() => {
    syncInstalledPacksWithCache()
      .then((synced) => setInstalledPacks(synced))
      .catch(() => {});
    fetchVoiceCatalog()
      .then((cat) => {
        const all = [...cat.basicVoices, ...cat.proVoices, ...cat.clonedVoices];
        const found = all.find((v) => v.id === selectedVoiceId) || cat.basicVoices[0] || null;
        if (found) setSelectedVoiceMeta(found);
      })
      .catch(() => {});
    return () => {
      stopSpeechSynthesis();
      if (activeHtmlAudioRef.current) {
        try {
          activeHtmlAudioRef.current.pause();
        } catch {}
        activeHtmlAudioRef.current = null;
      }
      if (activeHtmlAudioUrlRef.current) {
        URL.revokeObjectURL(activeHtmlAudioUrlRef.current);
        activeHtmlAudioUrlRef.current = null;
      }
      try {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.onstop = null;
          mediaRecorderRef.current.stop();
        }
      } catch {}
      stopMicResources();
    };
  }, []);

  const showToast = (type: 'success' | 'error', text: string) => {
    setFeedbackNotice({ type, text });
    setTimeout(() => setFeedbackNotice(null), 5000);
  };

  const loadHistoryItemIntoTranslator = async (
    historyId: string,
    preferredTargetLang?: string
  ) => {
    handleStopAudio();
    setIsExtracting(true);
    setExtractionStatus('Chargement depuis votre historique...');
    try {
      const detail = await loadTranslationHistoryDetail(
        historyId,
        preferredTargetLang,
        currentUser
      );
      if (!detail) {
        showToast('error', "Impossible de retrouver cet élément dans l'historique.");
        return;
      }

      if (importedAudioUrl) {
        URL.revokeObjectURL(importedAudioUrl);
        setImportedAudioUrl(null);
      }
      importedAudioFileRef.current = null;
      setAudioTranscriptionError(null);
      setLiveMicInterimText('');

      const item = detail.item;
      activeSourceTypeRef.current = item.sourceType || 'document';
      setIsVoiceSource(item.sourceType === 'voice');

      if (detail.audioBlob && detail.audioBlob.size > 0) {
        const mime = detail.audioBlob.type || 'audio/webm';
        const restoredFile = new File([detail.audioBlob], item.originalFilename || 'audio.webm', {
          type: mime,
        });
        importedAudioFileRef.current = restoredFile;
        setImportedAudioUrl(URL.createObjectURL(detail.audioBlob));
      }

      const srcLang = item.sourceLang || 'fr';
      const tgtLang =
        detail.targetLang ||
        (targetLangCode !== srcLang ? targetLangCode : srcLang === 'fr' ? 'en' : 'fr');

      if (srcLang !== sourceLangCode || tgtLang !== targetLangCode) {
        isAutoTranslatingAudioRef.current = true;
      }

      setActiveDocumentId(item.id);
      setDocumentTitle(item.title);
      setExtractedRawText(detail.sourceText || '');
      setDetectedSourcePages(item.pageCount || 1);
      setFileDetails({
        name: item.originalFilename || item.title,
        size: `${Math.max(0.1, item.originalSizeBytes / (1024 * 1024)).toFixed(1)} Mo`,
        format: item.fileFormat || 'DOC',
        pageCount: item.pageCount || 1,
      });
      setSourceLangCode(srcLang);
      setTargetLangCode(tgtLang);

      const nextSession = createDocumentTranslationSession(
        detail.sourceText || '',
        item.title,
        srcLang,
        tgtLang,
        item.id,
        item.pageCount || 1
      );

      if (detail.translatedText.trim()) {
        nextSession.fullTranslatedText = detail.translatedText;
        nextSession.status = 'completed';
        nextSession.completedSegments = nextSession.segments.length;
        setSession(nextSession);
        setFullTranslatedText(detail.translatedText);
        setTranslationStatus('Traduction terminée.');
        setMobileActiveTab('translated');
      } else {
        setSession(nextSession);
        setFullTranslatedText('');
        setTranslationStatus('');
        setMobileActiveTab('source');
      }

      showToast('success', `« ${item.title} » restauré depuis votre historique.`);
    } catch {
      showToast('error', "Erreur lors de l'ouverture depuis l'historique.");
    } finally {
      setIsExtracting(false);
      setExtractionStatus('');
    }
  };

  // Load history item requested from User Space (UserProfile)
  useEffect(() => {
    if (!initialHistorySelection?.id) return;
    const sel = initialHistorySelection;
    onConsumeHistorySelection?.();
    loadHistoryItemIntoTranslator(sel.id, sel.targetLang);
  }, [initialHistorySelection]);

  // Load document selected from Simplify's native "Mes documents" page
  useEffect(() => {
    if (!selectedDocumentFromLibrary) return;
    const rawDoc = selectedDocumentFromLibrary;
    onConsumeSelectedDocument?.();

    const loadSelectedDoc = async () => {
      handleStopAudio();
      const doc = await hydrateFullDocument(rawDoc);
      const { rawText, pageCount } = extractStructuredTextFromSmartDocument(doc);
      if (!rawText.trim()) {
        showToast('error', `Le document « ${doc.title} » ne contient aucun texte exploitable.`);
        return;
      }

      if (importedAudioUrl) {
        URL.revokeObjectURL(importedAudioUrl);
        setImportedAudioUrl(null);
      }
      importedAudioFileRef.current = null;
      activeSourceTypeRef.current = 'document';
      setIsVoiceSource(false);
      setLiveMicInterimText('');

      // Background document normalization & compression before processing/history storage
      const { normalizedText, compressed } = await preprocessDocumentInBackground(rawText);
      const docId = buildHistoryDocumentId(doc.title || 'document', normalizedText.length, 'document');
      setActiveDocumentId(docId);
      setDocumentTitle(doc.title || 'Document Simplify');
      setExtractedRawText(normalizedText);
      setDetectedSourcePages(pageCount);
      setFileDetails({
        name: doc.title || 'Document Simplify',
        size: `${(normalizedText.length / 1024).toFixed(1)} Ko`,
        format: ((doc as any).format || 'DOC').toUpperCase(),
        pageCount,
      });

      lastImportedFileRef.current = null;
      setCanRetryWithOcr(false);

      const { effectiveSrc: srcCode, nextTarget: tgtCode } =
        resolveLanguagesAfterImport(normalizedText);

      await saveImportedSourceToHistory({
        id: docId,
        sourceType: 'document',
        title: doc.title || 'Document Simplify',
        originalFilename: doc.title || 'Document Simplify',
        fileFormat: ((doc as any).format || 'DOC').toUpperCase(),
        sourceText: normalizedText,
        sourceLang: srcCode,
        pageCount,
        compressedSourceOverride: compressed,
        user: currentUser,
      });

      await initializeOrRestoreSession(docId, doc.title || 'Document', normalizedText, srcCode, tgtCode, pageCount);
      setMobileActiveTab('source');
      showToast(
        'success',
        `Document « ${doc.title} » chargé (${pageCount} page(s)).`
      );
    };

    loadSelectedDoc();
  }, [selectedDocumentFromLibrary]);

  const initializeOrRestoreSession = async (
    docId: string,
    title: string,
    rawText: string,
    srcLang: string,
    tgtLang: string,
    pageCount: number
  ) => {
    if (!rawText.trim()) {
      setSession(null);
      setFullTranslatedText('');
      setTranslationStatus('');
      return;
    }

    const saved = await loadTranslationSessionLocally(docId, srcLang, tgtLang);
    if (saved && saved.segments.length > 0) {
      setSession(saved);
      const text = saved.fullTranslatedText || rebuildFullTranslatedText(saved.segments);
      setFullTranslatedText(text);
      if (saved.status === 'completed' && text.trim().length > 0) {
        setTranslationStatus('Traduction terminée.');
        setMobileActiveTab('translated');
      }
      return;
    }

    const fresh = createDocumentTranslationSession(rawText, title, srcLang, tgtLang, docId, pageCount);
    setSession(fresh);
    setFullTranslatedText('');
    setTranslationStatus('');
  };

  // Switch session if language pair changes manually
  useEffect(() => {
    if (!extractedRawText.trim()) return;
    if (isAutoTranslatingAudioRef.current) {
      isAutoTranslatingAudioRef.current = false;
      return;
    }
    const concreteSource = effectiveSourceLang || resolvedSourceForEngine;
    handleStopAudio();
    initializeOrRestoreSession(
      activeDocumentId,
      documentTitle,
      extractedRawText,
      concreteSource,
      targetLangCode,
      detectedSourcePages
    );
  }, [effectiveSourceLang, targetLangCode]);

  // ============================================================================
  // AUDIO CONTROLS — STRICT SYNCHRONIZATION WITH TARGET VS SOURCE TEXT & VOICE LIBRARY
  // ============================================================================
  const stopHtmlAudioElement = () => {
    if (activeHtmlAudioRef.current) {
      try {
        activeHtmlAudioRef.current.onended = null;
        activeHtmlAudioRef.current.onerror = null;
        activeHtmlAudioRef.current.pause();
      } catch {}
      activeHtmlAudioRef.current = null;
    }
    if (activeHtmlAudioUrlRef.current) {
      URL.revokeObjectURL(activeHtmlAudioUrlRef.current);
      activeHtmlAudioUrlRef.current = null;
    }
  };

  const clearParagraphPauseTimer = () => {
    if (paragraphPauseTimerRef.current !== null) {
      window.clearTimeout(paragraphPauseTimerRef.current);
      paragraphPauseTimerRef.current = null;
    }
  };

  const clearPredecodedAudioMap = () => {
    for (const entry of predecodedAudioMapRef.current.values()) {
      try {
        entry.audio.pause();
        entry.audio.src = '';
        URL.revokeObjectURL(entry.url);
      } catch {}
    }
    predecodedAudioMapRef.current.clear();
  };

  const handleStopAudio = () => {
    audioSessionIdRef.current += 1;
    isContinuousPlayingRef.current = false;
    isAudioPausedRef.current = false;
    clearParagraphPauseTimer();
    if (pendingResumeResolverRef.current) {
      const r = pendingResumeResolverRef.current;
      pendingResumeResolverRef.current = null;
      r();
    }
    paragraphPrefetchMapRef.current.clear();
    clearPredecodedAudioMap();
    stopHtmlAudioElement();
    stopSpeechSynthesis();
    setIsPlayingAudio(false);
    setIsAudioPaused(false);
    setPlayingMode(null);
    setActiveSpeechParagraphIndex(null);
  };

  const handlePauseAudio = () => {
    isAudioPausedRef.current = true;
    if (activeHtmlAudioRef.current) {
      try {
        activeHtmlAudioRef.current.pause();
      } catch {}
    } else {
      pauseSpeechSynthesis();
    }
    setIsAudioPaused(true);
  };

  const handleResumeAudio = () => {
    isAudioPausedRef.current = false;
    if (pendingResumeResolverRef.current) {
      const r = pendingResumeResolverRef.current;
      pendingResumeResolverRef.current = null;
      r();
    }
    if (activeHtmlAudioRef.current) {
      try {
        void activeHtmlAudioRef.current.play();
      } catch {}
    } else {
      resumeSpeechSynthesis();
    }
    setIsAudioPaused(false);
  };

  const isChapterOrSectionHeading = (text: string): boolean => {
    const trimmed = text.trim();
    if (!trimmed) return false;
    if (
      /^(chapitre|chapter|babi|orí|ori|partie|part|section|livre|book|titre|introduction|conclusion|préface|epilogue|épilogue)\b/i.test(
        trimmed
      )
    ) {
      return true;
    }
    if (trimmed.length <= 68 && !/[.!?؟]$/.test(trimmed)) {
      return true;
    }
    return false;
  };

  const findNextSpeakableParagraphIndex = (paragraphs: string[], startIndex: number): number => {
    for (let i = startIndex; i < paragraphs.length; i++) {
      const cleaned = cleanTextForSpeech(paragraphs[i]);
      if (cleaned && isSpeakableText(cleaned)) {
        return i;
      }
    }
    return -1;
  };

  const buildParagraphAudioCacheKey = (
    idx: number,
    clean: string,
    langCode: string,
    activeVId: string,
    activeStyle: ReadingStyleId
  ) => `${idx}:${activeVId}:${activeStyle}:${langCode}:${speechRate.toFixed(2)}:${clean.length}`;

  const getOrPrefetchParagraphAudio = (
    paragraphs: string[],
    idx: number,
    langCode: string,
    activeVId: string,
    activeStyle: ReadingStyleId,
    predecodeBlob = false
  ): Promise<VoiceSynthesisResult> => {
    const clean = cleanTextForSpeech(paragraphs[idx] || '');
    const cacheKey = buildParagraphAudioCacheKey(idx, clean, langCode, activeVId, activeStyle);
    const existing = paragraphPrefetchMapRef.current.get(cacheKey);
    if (existing) {
      return existing;
    }

    const req = synthesizeWithVoice({
      voiceId: activeVId,
      text: clean,
      langCode,
      readingStyle: activeStyle,
      speed: speechRate,
      userConfirmedPaid: !activeVId.startsWith('basic-') && userConfirmedPaidVoiceRef.current,
      documentId: activeDocumentId,
      segmentIndex: idx,
    }).then((result) => {
      if (!result.success || !result.audioBase64) {
        paragraphPrefetchMapRef.current.delete(cacheKey);
      } else if (predecodeBlob && !predecodedAudioMapRef.current.has(cacheKey)) {
        try {
          const url = base64ToBlobUrl(result.audioBase64, result.mimeType || 'audio/mpeg');
          const preAudio = new Audio();
          preAudio.preload = 'auto';
          preAudio.src = url;
          preAudio.load();
          predecodedAudioMapRef.current.set(cacheKey, { url, audio: preAudio });
          if (predecodedAudioMapRef.current.size > 5) {
            const oldestKey = predecodedAudioMapRef.current.keys().next().value;
            if (oldestKey) {
              const old = predecodedAudioMapRef.current.get(oldestKey);
              predecodedAudioMapRef.current.delete(oldestKey);
              if (old) {
                try { URL.revokeObjectURL(old.url); } catch {}
              }
            }
          }
        } catch {}
      }
      return result;
    }).catch((err) => {
      paragraphPrefetchMapRef.current.delete(cacheKey);
      throw err;
    });

    paragraphPrefetchMapRef.current.set(cacheKey, req);
    // Keep in-memory promise cache bounded
    if (paragraphPrefetchMapRef.current.size > 8) {
      const oldestKey = paragraphPrefetchMapRef.current.keys().next().value;
      if (oldestKey) {
        paragraphPrefetchMapRef.current.delete(oldestKey);
      }
    }
    return req;
  };

  const AFRICAN_NATIVE_TTS_LANGS = new Set([
    'ha', 'yo', 'ak', 'wo', 'ee', 'fon', 'am', 'rw', 'rn', 'om', 'ti', 'mg', 'af',
  ]);
  const AFRICAN_ONNX_TTS_LANGS = new Set([
    'yo', 'ak', 'wo', 'ee', 'fon', 'rw', 'rn', 'om', 'ti', 'mg',
  ]);

  const schedulePrefetchAhead = (
    paragraphs: string[],
    currentIndex: number,
    langCode: string,
    activeVId: string,
    activeStyle: ReadingStyleId
  ) => {
    const isFreeVoice = activeVId.startsWith('basic-');
    const baseLang = (langCode || 'fr').toLowerCase().trim().split(/[-_]/)[0];
    // Prefetch 3 paragraphs ahead for fast stream voices and 2 paragraphs ahead for ONNX African / confirmed Pro voices
    // so the next paragraph is ALREADY cached in memory before the current paragraph finishes!
    const lookaheadCount = isFreeVoice
      ? AFRICAN_ONNX_TTS_LANGS.has(baseLang)
        ? 2
        : 3
      : userConfirmedPaidVoiceRef.current
        ? 2
        : 0;
    if (lookaheadCount <= 0) return;

    let cursor = currentIndex + 1;
    const isOnnx = AFRICAN_ONNX_TTS_LANGS.has(baseLang);
    // For serial ONNX African TTS, chain lookahead sequentially so N+1 finishes decoding BEFORE N+2 starts!
    if (isOnnx) {
      const nextIndices: number[] = [];
      for (let step = 0; step < lookaheadCount; step++) {
        const nextIdx = findNextSpeakableParagraphIndex(paragraphs, cursor);
        if (nextIdx === -1) break;
        nextIndices.push(nextIdx);
        cursor = nextIdx + 1;
      }
      void (async () => {
        for (const nIdx of nextIndices) {
          if (!isContinuousPlayingRef.current) break;
          try {
            await getOrPrefetchParagraphAudio(paragraphs, nIdx, langCode, activeVId, activeStyle, true);
          } catch {}
        }
      })();
      return;
    }

    for (let step = 0; step < lookaheadCount; step++) {
      const nextIdx = findNextSpeakableParagraphIndex(paragraphs, cursor);
      if (nextIdx === -1) break;
      void getOrPrefetchParagraphAudio(paragraphs, nextIdx, langCode, activeVId, activeStyle, true).catch(
        () => {}
      );
      cursor = nextIdx + 1;
    }
  };

  const playNextParagraphInQueue = (
    paragraphs: string[],
    index: number,
    langCode: string,
    mode: 'target' | 'source',
    overrideVoiceId?: string,
    overrideStyle?: ReadingStyleId,
    previousEndedAtMs?: number,
    previousWasChapterHeading?: boolean
  ) => {
    const sessionId = audioSessionIdRef.current;
    if (!isContinuousPlayingRef.current) return;

    const nextPlayableIndex = findNextSpeakableParagraphIndex(paragraphs, index);
    if (nextPlayableIndex === -1) {
      handleStopAudio();
      showToast(
        'success',
        mode === 'target'
          ? 'Lecture vocale de la traduction terminée.'
          : 'Lecture vocale du texte original terminée.'
      );
      return;
    }

    const raw = paragraphs[nextPlayableIndex];
    const clean = cleanTextForSpeech(raw);
    const currentIsChapter = isChapterOrSectionHeading(clean);

    setActiveSpeechParagraphIndex(nextPlayableIndex);

    const activeVId = overrideVoiceId || selectedVoiceId || 'basic-female-1';
    const activeStyle = overrideStyle || selectedReadingStyle || 'narration';

    void (async () => {
      try {
        const currentPromise = getOrPrefetchParagraphAudio(
          paragraphs,
          nextPlayableIndex,
          langCode,
          activeVId,
          activeStyle,
          false
        );
        // Only start parallel lookahead before current resolves if this isn't the very first paragraph
        // (avoids congesting the serial ONNX queue on initial play click)
        if (typeof previousEndedAtMs === 'number') {
          schedulePrefetchAhead(paragraphs, nextPlayableIndex, langCode, activeVId, activeStyle);
        }

        let res = await currentPromise;

        if (!isContinuousPlayingRef.current || sessionId !== audioSessionIdRef.current) return;

        const basePlayLang = (langCode || 'fr').toLowerCase().trim().split(/[-_]/)[0];
        const isNativeAfricanLang = AFRICAN_NATIVE_TTS_LANGS.has(basePlayLang);

        // Retry once cleanly for native African neural TTS on transient network/model warm-up error
        if (
          (!res.success || !res.audioBase64) &&
          isNativeAfricanLang &&
          !res.honestNoFreeTts &&
          res.code !== 'VOICE_BASIC_LANG_UNSUPPORTED' &&
          res.code !== 'INSUFFICIENT_CREDITS' &&
          res.code !== 'CONFIRMATION_REQUIRED' &&
          res.code !== 'AUTH_REQUIRED_FOR_PRO_VOICE'
        ) {
          await new Promise((r) => setTimeout(r, 350));
          if (!isContinuousPlayingRef.current || sessionId !== audioSessionIdRef.current) return;
          try {
            res = await synthesizeWithVoice({
              voiceId: activeVId,
              text: clean,
              langCode,
              readingStyle: activeStyle,
              speed: speechRate,
              useSegmentCache: false,
              userConfirmedPaid: !activeVId.startsWith('basic-') && userConfirmedPaidVoiceRef.current,
              documentId: activeDocumentId,
              segmentIndex: nextPlayableIndex,
            });
          } catch {
            // Keep original error
          }
          if (!isContinuousPlayingRef.current || sessionId !== audioSessionIdRef.current) return;
        }

        if (!res.success || !res.audioBase64) {
          // Honest message for unsupported free basic TTS or insufficient/unconfirmed credits
          if (
            res.honestNoFreeTts ||
            res.code === 'VOICE_BASIC_LANG_UNSUPPORTED' ||
            res.code === 'INSUFFICIENT_CREDITS' ||
            res.code === 'CONFIRMATION_REQUIRED' ||
            res.code === 'AUTH_REQUIRED_FOR_PRO_VOICE'
          ) {
            handleStopAudio();
            const isConfirmNeeded = res.code === 'CONFIRMATION_REQUIRED';
            const msg =
              res.error ||
              `La voix basique gratuite ne lit pas encore cette langue (${langCode.toUpperCase()}). Sélectionnez une voix professionnelle dédiée.`;
            setAudioVoiceWarning({
              message: msg,
              targetLang: langCode,
              needsProVoice:
                !isConfirmNeeded &&
                res.code !== 'INSUFFICIENT_CREDITS' &&
                res.code !== 'AUTH_REQUIRED_FOR_PRO_VOICE',
              needsConfirmPaid: isConfirmNeeded,
              pendingMode: mode,
            });
            showToast('error', msg);
            return;
          }

          // NEVER fall back to robotic browser SpeechSynthesis for African languages (Twi, Wolof, Fon, Yoruba, etc.)!
          if (activeVId.startsWith('basic-') && !isNativeAfricanLang) {
            const started = speakTextSegment({
              text: clean,
              langCode,
              rate: speechRate,
              onStart: () => {
                setIsPlayingAudio(true);
                setIsAudioPaused(false);
              },
              onEnd: () => {
                if (isContinuousPlayingRef.current && sessionId === audioSessionIdRef.current) {
                  playNextParagraphInQueue(
                    paragraphs,
                    nextPlayableIndex + 1,
                    langCode,
                    mode,
                    activeVId,
                    activeStyle,
                    performance.now(),
                    currentIsChapter
                  );
                }
              },
              onError: () => {
                handleStopAudio();
                const msg = res.error || 'Impossible de démarrer la lecture audio sur cet appareil.';
                setAudioVoiceWarning({ message: msg, targetLang: langCode });
                showToast('error', msg);
              },
            });
            if (started) return;
          }

          handleStopAudio();
          const errMsg =
            res.error ||
            (isNativeAfricanLang
              ? `La lecture vocale neuronale (${basePlayLang.toUpperCase()}) est momentanément occupée. Veuillez relancer la lecture.`
              : 'Impossible de générer l’audio avec cette voix.');
          setAudioVoiceWarning({ message: errMsg, targetLang: langCode });
          showToast('error', errMsg);
          return;
        }

        // Seamless zero-gap paragraph handoff: consecutive body paragraphs flow immediately (0ms delay),
        // with only a crisp 85ms breath after major chapter titles!
        if (typeof previousEndedAtMs === 'number' && (previousWasChapterHeading || currentIsChapter)) {
          const speedDivisor = Math.max(0.8, Math.min(1.5, speechRate));
          const targetPauseMs = Math.round(85 / speedDivisor);
          const elapsedSincePrevEnd = performance.now() - previousEndedAtMs;
          const remainingPauseMs = Math.max(0, targetPauseMs - elapsedSincePrevEnd);
          if (remainingPauseMs > 18) {
            await new Promise<void>((resolve) => {
              clearParagraphPauseTimer();
              paragraphPauseTimerRef.current = window.setTimeout(() => {
                paragraphPauseTimerRef.current = null;
                resolve();
              }, remainingPauseMs);
            });
          }
        }

        if (isAudioPausedRef.current && isContinuousPlayingRef.current && sessionId === audioSessionIdRef.current) {
          await new Promise<void>((resolve) => {
            pendingResumeResolverRef.current = resolve;
          });
        }

        if (!isContinuousPlayingRef.current || sessionId !== audioSessionIdRef.current) return;

        const preUnlocked = unlockedAudioRef.current;
        unlockedAudioRef.current = null;
        stopHtmlAudioElement();

        const currentCacheKey = buildParagraphAudioCacheKey(
          nextPlayableIndex,
          clean,
          langCode,
          activeVId,
          activeStyle
        );
        const predecoded = predecodedAudioMapRef.current.get(currentCacheKey);
        if (predecoded) {
          predecodedAudioMapRef.current.delete(currentCacheKey);
        }

        const url = predecoded ? predecoded.url : base64ToBlobUrl(res.audioBase64, res.mimeType || 'audio/mpeg');
        activeHtmlAudioUrlRef.current = url;
        const audio = preUnlocked || (predecoded ? predecoded.audio : new Audio());
        if (audio !== predecoded?.audio) {
          audio.preload = 'auto';
          audio.src = url;
        }
        activeHtmlAudioRef.current = audio;
        setAudioVoiceWarning(null);
        setIsPlayingAudio(true);
        setIsAudioPaused(false);

        audio.onended = () => {
          const endedAt = performance.now();
          stopHtmlAudioElement();
          if (isContinuousPlayingRef.current && sessionId === audioSessionIdRef.current) {
            playNextParagraphInQueue(
              paragraphs,
              nextPlayableIndex + 1,
              langCode,
              mode,
              activeVId,
              activeStyle,
              endedAt,
              currentIsChapter
            );
          }
        };
        audio.onerror = () => {
          stopHtmlAudioElement();
          handleStopAudio();
          showToast('error', 'Erreur de lecture du flux audio.');
        };

        // Prefetch upcoming paragraphs/chapters immediately while current paragraph plays!
        schedulePrefetchAhead(paragraphs, nextPlayableIndex, langCode, activeVId, activeStyle);

        try {
          await audio.play();
        } catch (playErr: any) {
          if (playErr?.name === 'NotAllowedError') {
            setIsAudioPaused(true);
            setAudioVoiceWarning({
              message: 'Lecture prête : appuyez sur ▶️ Reprendre pour lancer le son sur votre navigateur.',
            });
          } else {
            throw playErr;
          }
        }
      } catch (err: any) {
        if (!isContinuousPlayingRef.current || sessionId !== audioSessionIdRef.current) return;
        handleStopAudio();
        const msg = err?.message || 'Erreur lors du chargement de la lecture audio.';
        setAudioVoiceWarning({ message: msg, targetLang: langCode });
        showToast('error', msg);
      }
    })();
  };

  const handleStartAudio = (
    mode: 'target' | 'source',
    overrideVoiceId?: string,
    overrideStyle?: ReadingStyleId,
    startIndex = 0
  ) => {
    const textToSpeak = mode === 'target' ? fullTranslatedText : extractedRawText;
    const langCode =
      mode === 'target'
        ? targetLangCode
        : effectiveSourceLang || detectDocumentLanguageLocally(extractedRawText).code || 'fr';

    if (!textToSpeak.trim()) {
      showToast(
        'error',
        mode === 'target'
          ? 'Aucun texte traduit disponible. Cliquez d’abord sur « Traduire ».'
          : 'Aucun texte original disponible.'
      );
      return;
    }

    if (isPlayingAudio && playingMode === mode && !overrideVoiceId) {
      handleStopAudio();
      return;
    }

    handleStopAudio();
    setAudioVoiceWarning(null);

    // Synchronously unlock an HTMLAudioElement during this click gesture
    unlockedAudioRef.current = createUnlockedAudioElement();

    isContinuousPlayingRef.current = true;
    setPlayingMode(mode);
    setVoiceAudioTargetScope(mode);
    setIsPlayingAudio(true);
    setIsAudioPaused(false);

    const paragraphs = textToSpeak
      .split(/\r?\n\r?\n/)
      .map((p) => p.trim())
      .filter((p) => p.length > 0);

    const safeStartIdx =
      Number.isFinite(startIndex) && startIndex >= 0 && startIndex < paragraphs.length
        ? startIndex
        : 0;

    playNextParagraphInQueue(paragraphs, safeStartIdx, langCode, mode, overrideVoiceId, overrideStyle);
  };

  // ============================================================================
  // DIRECT TEXT INPUT / PASTE HANDLER
  // ============================================================================
  const handleApplyDirectTextAndTranslate = async (autoTranslateNow = true) => {
    const trimmed = directTextDraft.trim();
    if (!trimmed) {
      showToast('error', 'Veuillez saisir ou coller un texte à traduire.');
      return;
    }

    handleStopAudio();
    if (importedAudioUrl) {
      URL.revokeObjectURL(importedAudioUrl);
      setImportedAudioUrl(null);
    }
    importedAudioFileRef.current = null;
    setAudioTranscriptionError(null);
    setLiveMicInterimText('');

    const { normalizedText: cleanText, compressed } = await preprocessDocumentInBackground(trimmed);
    const cleanTitle =
      directTextTitleDraft.trim() ||
      cleanText.split(/\r?\n/)[0]?.slice(0, 48).trim() ||
      'Texte saisi';
    const docId = buildHistoryDocumentId(cleanTitle, cleanText.length, 'document');

    activeSourceTypeRef.current = 'document';
    setIsVoiceSource(false);
    setActiveDocumentId(docId);
    setDocumentTitle(cleanTitle);
    setExtractedRawText(cleanText);
    setDetectedSourcePages(1);
    setFileDetails({
      name: cleanTitle,
      size: `${Math.max(1, Math.round(cleanText.length / 1024))} Ko`,
      format: 'TEXTE',
      pageCount: 1,
    });
    setIsDirectTextMode(false);

    const { effectiveSrc: srcCode, nextTarget: tgtCode } = resolveLanguagesAfterImport(cleanText);

    await saveImportedSourceToHistory({
      id: docId,
      sourceType: 'document',
      title: cleanTitle,
      originalFilename: `${cleanTitle}.txt`,
      fileFormat: 'TXT',
      sourceText: cleanText,
      sourceLang: srcCode,
      pageCount: 1,
      compressedSourceOverride: compressed,
      user: currentUser,
    });

    const freshSession = createDocumentTranslationSession(
      cleanText,
      cleanTitle,
      srcCode,
      tgtCode,
      docId,
      1
    );
    setSession(freshSession);
    setFullTranslatedText('');

    if (autoTranslateNow) {
      await executeTranslationWithParams(
        cleanText,
        cleanTitle,
        docId,
        srcCode,
        tgtCode,
        1,
        freshSession
      );
    } else {
      showToast('success', 'Texte enregistré. Cliquez sur « Traduire » pour lancer la traduction.');
    }
  };

  // ============================================================================
  // SYNCHRONIZED SCROLL & SEARCH HIGHLIGHTING
  // ============================================================================
  const handleSynchronizedScroll = (origin: 'source' | 'translated') => {
    if (isSyncingScrollRef.current) return;
    const fromEl = origin === 'source' ? sourceScrollRef.current : translatedScrollRef.current;
    const toEl = origin === 'source' ? translatedScrollRef.current : sourceScrollRef.current;
    if (!fromEl || !toEl) return;

    const maxFrom = fromEl.scrollHeight - fromEl.clientHeight;
    const maxTo = toEl.scrollHeight - toEl.clientHeight;
    if (maxFrom <= 0 || maxTo <= 0) return;

    isSyncingScrollRef.current = true;
    const ratio = fromEl.scrollTop / maxFrom;
    toEl.scrollTop = ratio * maxTo;
    requestAnimationFrame(() => {
      isSyncingScrollRef.current = false;
    });
  };

  const renderHighlightedText = (text: string) => {
    const query = searchQuery.trim();
    if (!query || !text) return text;
    try {
      const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const parts = text.split(new RegExp(`(${escaped})`, 'gi'));
      return parts.map((part, idx) =>
        part.toLowerCase() === query.toLowerCase() ? (
          <mark key={idx} className="bg-amber-200 text-slate-900 px-0.5 rounded">
            {part}
          </mark>
        ) : (
          part
        )
      );
    } catch {
      return text;
    }
  };

  // ============================================================================
  // CORE TRANSLATION RUNNER (Used for documents and direct audio translation)
  // ============================================================================
  const executeTranslationWithParams = async (
    rawTextToTranslate: string,
    titleToTranslate: string,
    docIdToTranslate: string,
    srcLang: string,
    tgtLang: string,
    pagesCount: number,
    existingSession?: DocumentTranslationSession | null
  ) => {
    if (!rawTextToTranslate.trim()) {
      showToast('error', 'Veuillez d’abord importer un document ou un fichier audio.');
      return;
    }

    if (srcLang === tgtLang) {
      showToast('error', 'Veuillez choisir une langue cible différente de la langue source.');
      return;
    }

    if (!hasNeuralModelForPair(srcLang, tgtLang)) {
      showToast(
        'error',
        `Aucun modèle de traduction n'est disponible pour la paire ${srcLang.toUpperCase()} → ${tgtLang.toUpperCase()}.`
      );
      return;
    }

    handleStopAudio();
    setIsTranslating(true);
    pauseRef.current = false;

    const isModelCached = await verifyNeuralModelCachedOffline(srcLang, tgtLang);
    if (!isModelCached) {
      setTranslationStatus('Téléchargement du modèle de traduction en cours...');
    } else {
      setTranslationStatus('Traduction du document en cours...');
    }

    try {
      await loadNeuralTranslationPipeline(srcLang, tgtLang);
      const updatedPacksNow = markPairPackInstalled(srcLang, tgtLang);
      setInstalledPacks(updatedPacksNow);
    } catch (err: any) {
      setIsTranslating(false);
      setTranslationStatus('');
      showToast('error', err?.message || 'Erreur lors du chargement de la langue.');
      return;
    }

    setTranslationStatus('Traduction du document en cours...');
    setMobileActiveTab('translated');

    let workingSession: DocumentTranslationSession =
      existingSession &&
      existingSession.sourceLang === srcLang &&
      existingSession.targetLang === tgtLang &&
      existingSession.segments.length > 0
        ? {
            ...existingSession,
            segments: existingSession.segments.map((s) => ({ ...s })),
          }
        : createDocumentTranslationSession(
            rawTextToTranslate,
            titleToTranslate || 'Document',
            srcLang,
            tgtLang,
            docIdToTranslate,
            pagesCount
          );

    workingSession.status = 'translating';
    setSession({ ...workingSession });

    const total = workingSession.segments.length;
    const BATCH_SIZE = 6;

    for (let i = 0; i < total; i += BATCH_SIZE) {
      if (pauseRef.current) {
        workingSession.status = 'paused';
        workingSession.updatedAt = new Date().toISOString();
        await saveTranslationSessionLocally(workingSession);
        if (workingSession.fullTranslatedText?.trim()) {
          saveTranslationResultToHistory({
            id: docIdToTranslate,
            sourceType: activeSourceTypeRef.current,
            title: titleToTranslate || 'Document',
            originalFilename: fileDetails?.name || titleToTranslate || 'document',
            fileFormat: fileDetails?.format || 'DOC',
            sourceText: rawTextToTranslate,
            sourceLang: srcLang,
            targetLang: tgtLang,
            translatedText: workingSession.fullTranslatedText,
            status: 'paused',
            pageCount: pagesCount,
            user: currentUser,
          }).catch(() => {});
        }
        setSession({ ...workingSession });
        setIsTranslating(false);
        setTranslationStatus('Traduction mise en pause.');
        showToast('success', 'Traduction mise en pause.');
        return;
      }

      const batch = workingSession.segments.slice(i, i + BATCH_SIZE);
      const pendingBatch = batch.filter(
        (seg) => !(seg.status === 'completed' && seg.translatedText.trim().length > 0)
      );

      if (pendingBatch.length > 0) {
        pendingBatch.forEach((seg) => {
          seg.status = 'in_progress';
          seg.errorMessage = undefined;
        });

        try {
          const batchTranslated = await translateSegmentsBatchWithNeuralModel(
            pendingBatch.map((seg) => seg.sourceText),
            srcLang,
            tgtLang
          );
          pendingBatch.forEach((seg, idx) => {
            seg.translatedText = batchTranslated[idx] || seg.sourceText;
            seg.status = 'completed';
          });
        } catch {
          // Per-segment safe fallback if the batched call threw unexpectedly
          for (const seg of pendingBatch) {
            try {
              const translated = await translateSingleSegmentLocallyAsync(
                seg.sourceText,
                srcLang,
                tgtLang
              );
              seg.translatedText = translated;
              seg.status = 'completed';
            } catch (err: any) {
              seg.status = 'error';
              seg.errorMessage = err?.message || 'Erreur lors de la traduction.';
            }
          }
        }
      }

      const currentRebuilt = rebuildFullTranslatedText(workingSession.segments);
      workingSession.fullTranslatedText = currentRebuilt;
      workingSession.completedSegments = workingSession.segments.filter(
        (s) => s.status === 'completed' && s.translatedText.trim()
      ).length;
      workingSession.updatedAt = new Date().toISOString();

      setFullTranslatedText(currentRebuilt);
      setSession({ ...workingSession });
      await saveTranslationSessionLocally(workingSession);
    }

    // Fast 2nd-pass "Traduction de Recyclage": automatically audits the entire completed document
    // for any remaining untranslated source text, English pivot leaks, French leaks, or Franglais,
    // and cleanly re-translates only defective segments before finalizing.
    if (!pauseRef.current && workingSession.segments.length > 0 && srcLang !== tgtLang) {
      try {
        setTranslationStatus('Recyclage qualité : vérification intégrale de la traduction...');
        const recyclePairs = workingSession.segments.map((seg) => ({
          sourceText: seg.sourceText,
          translatedText: seg.translatedText,
        }));
        const recycled = await recycleTranslatedDocumentSegments(
          recyclePairs,
          srcLang,
          tgtLang,
          (scanned, total, repairedSoFar) => {
            setTranslationStatus(
              repairedSoFar > 0
                ? `Traduction de recyclage (${scanned}/${total}) — ${repairedSoFar} passage(s) corrigé(s)...`
                : `Traduction de recyclage : vérification (${scanned}/${total})...`
            );
          }
        );

        if (recycled.repairedCount > 0) {
          recycled.translations.forEach((cleanText, idx) => {
            if (cleanText && workingSession.segments[idx]) {
              workingSession.segments[idx].translatedText = cleanText;
              workingSession.segments[idx].status = 'completed';
            }
          });
        }
      } catch {
        // Non-blocking: proceed to strict zero-untranslated verification below
      }

      // Final strict zero-untranslated sweep: catch any remaining segment identical to source
      const stillUntranslated = workingSession.segments.filter((seg) => {
        const srcTrim = (seg.sourceText || '').trim();
        const tgtTrim = (seg.translatedText || '').trim();
        return (
          /[\p{L}]{3,}/u.test(srcTrim) &&
          (!tgtTrim || tgtTrim.toLowerCase() === srcTrim.toLowerCase())
        );
      });
      if (stillUntranslated.length > 0 && !pauseRef.current) {
        setTranslationStatus(
          `Correction finale de ${stillUntranslated.length} passage(s) restant(s)...`
        );
        for (let k = 0; k < stillUntranslated.length; k += 4) {
          if (pauseRef.current) break;
          const chunk = stillUntranslated.slice(k, k + 4);
          try {
            const fixed = await translateSegmentsBatchWithNeuralModel(
              chunk.map((s) => s.sourceText),
              srcLang,
              tgtLang
            );
            chunk.forEach((seg, idx) => {
              if (fixed[idx] && fixed[idx].trim()) {
                seg.translatedText = fixed[idx].trim();
                seg.status = 'completed';
              }
            });
          } catch {
            // Keep best available
          }
        }
        // Targeted post-sweep recycle check on the newly re-translated segments
        try {
          const postRecycled = await recycleTranslatedDocumentSegments(
            stillUntranslated.map((seg) => ({
              sourceText: seg.sourceText,
              translatedText: seg.translatedText,
            })),
            srcLang,
            tgtLang
          );
          if (postRecycled.repairedCount > 0) {
            postRecycled.translations.forEach((cleanText, idx) => {
              if (cleanText && stillUntranslated[idx]) {
                stillUntranslated[idx].translatedText = cleanText;
              }
            });
          }
        } catch {
          // Non-blocking
        }
      }
    }

    const finalRebuilt = rebuildFullTranslatedText(workingSession.segments);
    const completedCount = workingSession.segments.filter(
      (s) => s.status === 'completed' && s.translatedText.trim()
    ).length;

    workingSession.fullTranslatedText = finalRebuilt;
    workingSession.completedSegments = completedCount;
    workingSession.status = 'completed';

    const updatedPacks = markPairPackInstalled(srcLang, tgtLang);
    setInstalledPacks(updatedPacks);

    await saveTranslationSessionLocally(workingSession);
    // Compress & store translation permanently in User History in the background
    if (finalRebuilt.trim()) {
      saveTranslationResultToHistory({
        id: docIdToTranslate,
        sourceType: activeSourceTypeRef.current,
        title: titleToTranslate || 'Document',
        originalFilename: fileDetails?.name || titleToTranslate || 'document',
        fileFormat: fileDetails?.format || 'DOC',
        sourceText: rawTextToTranslate,
        sourceLang: srcLang,
        targetLang: tgtLang,
        translatedText: finalRebuilt,
        status: 'completed',
        pageCount: pagesCount,
        user: currentUser,
      }).catch(() => {});
    }

    setSession({ ...workingSession });
    setFullTranslatedText(finalRebuilt);
    setIsTranslating(false);
    setTranslationStatus('Traduction terminée et vérifiée.');
    showToast('success', 'Traduction terminée et vérifiée avec succès.');
  };

  // Manual 1-click "♻️ Recycler la traduction" to repair already-saved documents from history
  const handleManualRecycleTranslation = async () => {
    if (isTranslating || isManualRecycling) return;
    const srcLang = effectiveSourceLang || resolvedSourceForEngine;
    const tgtLang = targetLangCode;
    if (!fullTranslatedText.trim() || srcLang === tgtLang) return;

    setIsManualRecycling(true);
    setTranslationStatus('Recyclage qualité en cours : analyse du document traduit...');
    try {
      let workingSession: DocumentTranslationSession | null = session
        ? {
            ...session,
            segments: session.segments.map((s) => ({ ...s })),
          }
        : null;

      if (!workingSession || workingSession.segments.length === 0) {
        const srcParas = extractedRawText
          .split(/\n{2,}/)
          .map((p) => p.trim())
          .filter(Boolean);
        const tgtParas = fullTranslatedText
          .split(/\n{2,}/)
          .map((p) => p.trim())
          .filter(Boolean);
        const aligned = srcParas.length === tgtParas.length && srcParas.length > 0;
        const maxLen = Math.max(aligned ? srcParas.length : 0, tgtParas.length);
        const pairs = Array.from({ length: maxLen }, (_, idx) => ({
          sourceText: aligned ? srcParas[idx] || '' : srcParas[idx] && idx < tgtParas.length && Math.abs(srcParas.length - tgtParas.length) <= 2 ? srcParas[idx] : '',
          translatedText: tgtParas[idx] || '',
        })).filter((p) => p.sourceText || p.translatedText);

        const recycled = await recycleTranslatedDocumentSegments(
          pairs,
          srcLang,
          tgtLang,
          (scanned, total, repairedSoFar) => {
            setTranslationStatus(
              repairedSoFar > 0
                ? `Recyclage (${scanned}/${total}) — ${repairedSoFar} passage(s) corrigé(s)...`
                : `Recyclage : vérification (${scanned}/${total})...`
            );
          }
        );

        let totalRepaired = recycled.repairedCount;
        let finalTranslations = [...recycled.translations];

        // Targeted Pass 2 verification to ensure zero remaining untranslated fragments
        if (totalRepaired > 0) {
          setTranslationStatus('Recyclage : vérification finale de conformité...');
          const verifyPairs = pairs.map((p, idx) => ({
            sourceText: p.sourceText,
            translatedText: finalTranslations[idx] || p.translatedText,
          }));
          const verified = await recycleTranslatedDocumentSegments(verifyPairs, srcLang, tgtLang);
          if (verified.repairedCount > 0) {
            finalTranslations = verified.translations;
            totalRepaired += verified.repairedCount;
          }
        }

        const rebuilt = finalTranslations.filter(Boolean).join('\n\n');
        if (rebuilt.trim()) {
          setFullTranslatedText(rebuilt);
          saveTranslationResultToHistory({
            id: activeDocumentId,
            sourceType: activeSourceTypeRef.current,
            title: documentTitle || 'Document',
            originalFilename: fileDetails?.name || documentTitle || 'document',
            fileFormat: fileDetails?.format || 'DOC',
            sourceText: extractedRawText,
            sourceLang: srcLang,
            targetLang: tgtLang,
            translatedText: rebuilt,
            status: 'completed',
            pageCount: detectedSourcePages,
            user: currentUser,
          }).catch(() => {});
        }
        setTranslationStatus(
          totalRepaired > 0
            ? `Recyclage terminé : ${totalRepaired} passage(s) corrigé(s).`
            : 'Vérification terminée : aucun passage défectueux détecté.'
        );
        showToast(
          'success',
          totalRepaired > 0
            ? `♻️ ${totalRepaired} passage(s) corrigé(s) et enregistrés.`
            : '✅ Traduction déjà 100 % propre.'
        );
        return;
      }

      const pairs = workingSession.segments.map((seg) => ({
        sourceText: seg.sourceText,
        translatedText: seg.translatedText,
      }));
      const recycled = await recycleTranslatedDocumentSegments(
        pairs,
        srcLang,
        tgtLang,
        (scanned, total, repairedSoFar) => {
          setTranslationStatus(
            repairedSoFar > 0
              ? `Recyclage (${scanned}/${total}) — ${repairedSoFar} passage(s) corrigé(s)...`
              : `Recyclage : vérification (${scanned}/${total})...`
          );
        }
      );

      let totalFixed = recycled.repairedCount;
      recycled.translations.forEach((cleanText, idx) => {
        if (cleanText && workingSession!.segments[idx]) {
          workingSession!.segments[idx].translatedText = cleanText;
          workingSession!.segments[idx].status = 'completed';
        }
      });

      const stillUntranslated = workingSession.segments.filter((seg) => {
        const s = (seg.sourceText || '').trim();
        const t = (seg.translatedText || '').trim();
        return /[\p{L}]{3,}/u.test(s) && (!t || t.toLowerCase() === s.toLowerCase());
      });
      if (stillUntranslated.length > 0) {
        for (let k = 0; k < stillUntranslated.length; k += 4) {
          const chunk = stillUntranslated.slice(k, k + 4);
          const fixed = await translateSegmentsBatchWithNeuralModel(
            chunk.map((s) => s.sourceText),
            srcLang,
            tgtLang
          );
          chunk.forEach((seg, idx) => {
            if (fixed[idx] && fixed[idx].trim()) {
              seg.translatedText = fixed[idx].trim();
              seg.status = 'completed';
              totalFixed += 1;
            }
          });
        }
      }

      // Targeted Pass 2 verification when Pass 1 or fallback modified any segment
      if (totalFixed > 0) {
        setTranslationStatus('Recyclage : vérification finale de conformité...');
        const verifyPairs = workingSession.segments.map((seg) => ({
          sourceText: seg.sourceText,
          translatedText: seg.translatedText,
        }));
        const verified = await recycleTranslatedDocumentSegments(verifyPairs, srcLang, tgtLang);
        if (verified.repairedCount > 0) {
          totalFixed += verified.repairedCount;
          verified.translations.forEach((cleanText, idx) => {
            if (cleanText && workingSession!.segments[idx]) {
              workingSession!.segments[idx].translatedText = cleanText;
              workingSession!.segments[idx].status = 'completed';
            }
          });
        }
      }

      const finalRebuilt = rebuildFullTranslatedText(workingSession.segments);
      workingSession.fullTranslatedText = finalRebuilt;
      workingSession.updatedAt = new Date().toISOString();
      await saveTranslationSessionLocally(workingSession);
      setSession({ ...workingSession });
      setFullTranslatedText(finalRebuilt);

      if (finalRebuilt.trim()) {
        saveTranslationResultToHistory({
          id: activeDocumentId,
          sourceType: activeSourceTypeRef.current,
          title: documentTitle || 'Document',
          originalFilename: fileDetails?.name || documentTitle || 'document',
          fileFormat: fileDetails?.format || 'DOC',
          sourceText: extractedRawText,
          sourceLang: srcLang,
          targetLang: tgtLang,
          translatedText: finalRebuilt,
          status: 'completed',
          pageCount: detectedSourcePages,
          user: currentUser,
        }).catch(() => {});
      }

      setTranslationStatus(
        totalFixed > 0
          ? `Recyclage terminé : ${totalFixed} passage(s) corrigé(s).`
          : 'Vérification terminée : aucun passage défectueux détecté.'
      );
      showToast(
        'success',
        totalFixed > 0
          ? `♻️ ${totalFixed} passage(s) corrigé(s) et enregistrés.`
          : '✅ Traduction déjà 100 % propre.'
      );
    } catch {
      showToast('error', 'Erreur lors du recyclage de la traduction.');
    } finally {
      setIsManualRecycling(false);
    }
  };

  const runTranslation = async () => {
    const concreteSource = effectiveSourceLang || resolvedSourceForEngine;
    await executeTranslationWithParams(
      extractedRawText,
      documentTitle || 'Document',
      activeDocumentId,
      concreteSource,
      targetLangCode,
      detectedSourcePages,
      session
    );
  };

  // ============================================================================
  // FILE & AUDIO IMPORT + EXTRACTION / TRANSCRIPTION
  // ============================================================================
  const resolveAudioMimeType = (file: File): string => {
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    const raw = (file.type || '').split(';')[0].trim().toLowerCase();
    if (ext === 'm4a' || raw === 'audio/x-m4a' || raw === 'audio/m4a' || raw === 'video/mp4') {
      return 'audio/mp4';
    }
    if (ext === 'mp3' || raw === 'audio/mpeg') return 'audio/mp3';
    if (ext === 'wav' || raw === 'audio/x-wav' || raw === 'audio/wave') return 'audio/wav';
    if (ext === 'ogg' || ext === 'oga' || ext === 'opus' || raw === 'application/ogg') return 'audio/ogg';
    if (ext === 'aac' || raw === 'audio/x-aac') return 'audio/aac';
    if (ext === 'flac' || raw === 'audio/x-flac') return 'audio/flac';
    if (ext === 'webm' || raw === 'video/webm') return 'audio/webm';
    if (ext === '3gp' || raw === 'audio/3gpp') return 'audio/3gpp';
    return raw && raw.startsWith('audio/') ? raw : 'audio/mp3';
  };

  const handleDownloadSourceAudio = async () => {
    if (isDownloadingSourceAudio) return;
    setIsDownloadingSourceAudio(true);
    try {
      const safeName = (documentTitle || 'audio-source').replace(/[^a-zA-Z0-9_-]/g, '_');
      if (importedAudioFileRef.current) {
        const f = importedAudioFileRef.current;
        const ext = f.name.split('.').pop()?.toLowerCase() || 'webm';
        const url = URL.createObjectURL(f);
        const link = document.createElement('a');
        link.href = url;
        link.download = `${safeName}.${ext}`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 4000);
        showToast('success', 'Audio source téléchargé.');
        return;
      }

      if (importedAudioUrl) {
        const link = document.createElement('a');
        link.href = importedAudioUrl;
        link.download = `${safeName}.webm`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        showToast('success', 'Audio source téléchargé.');
        return;
      }

      if (extractedRawText.trim()) {
        const concreteSource =
          effectiveSourceLang ||
          detectDocumentLanguageLocally(extractedRawText).code ||
          resolvedSourceForEngine;
        const textSnapshot = extractedRawText;
        const filenameBase = `${safeName}-original-${concreteSource}`;
        const { id: taskId, controller } = backgroundDownloadManager.startTask({
          kind: 'download',
          format: 'audio',
          title: `${documentTitle || 'Document'} (Audio original)`,
          stageLabel: 'Synthèse audio en arrière-plan...',
          initialPercent: 2,
        });
        const startedAt = Date.now();
        sourceAudioAbortRef.current = controller;
        sourceAudioStartRef.current = startedAt;
        setSourceAudioPercent(1);
        setSourceAudioEtaLabel('');
        showToast('success', 'Téléchargement audio lancé en arrière-plan. Vous pouvez continuer à naviguer.');

        void (async () => {
          try {
            const { blob, extension } = await generateTranslatedAudioWav(
              textSnapshot,
              concreteSource,
              {
                signal: controller.signal,
                onProgress: ({ completedBatches, totalBatches, percent }) => {
                  const eta = computeAudioEtaLabel(startedAt, percent);
                  setSourceAudioPercent(percent);
                  setSourceAudioEtaLabel(eta);
                  backgroundDownloadManager.updateTask(taskId, {
                    percent,
                    etaLabel: eta,
                    stageLabel:
                      totalBatches > 0
                        ? `Synthèse audio : segment ${completedBatches}/${totalBatches}`
                        : 'Synthèse audio en cours...',
                  });
                },
              }
            );
            if (controller.signal.aborted) {
              throw new DOMException('Aborted', 'AbortError');
            }
            const finalName = `${filenameBase}.${extension}`;
            backgroundDownloadManager.completeDownloadTask(taskId, blob, finalName, `Audio prêt (.${extension})`);
            showToast('success', `Audio original complet (.${extension}) téléchargé.`);
          } catch (err: any) {
            if (err?.name === 'AbortError') {
              backgroundDownloadManager.cancelTask(taskId);
              showToast('success', 'Génération audio annulée.');
            } else {
              const msg = err?.message || "Erreur lors du téléchargement de l'audio.";
              backgroundDownloadManager.failTask(taskId, msg);
              showToast('error', msg);
            }
          } finally {
            sourceAudioAbortRef.current = null;
            sourceAudioStartRef.current = 0;
            setIsDownloadingSourceAudio(false);
            setSourceAudioPercent(0);
            setSourceAudioEtaLabel('');
          }
        })();
        return;
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        showToast('success', 'Génération audio annulée.');
      } else {
        showToast('error', err?.message || "Erreur lors du téléchargement de l'audio.");
      }
      sourceAudioAbortRef.current = null;
      sourceAudioStartRef.current = 0;
      setIsDownloadingSourceAudio(false);
      setSourceAudioPercent(0);
      setSourceAudioEtaLabel('');
    }
    if (!extractedRawText.trim() || importedAudioFileRef.current || importedAudioUrl) {
      setIsDownloadingSourceAudio(false);
    }
  };

  const handleCancelSourceAudio = () => {
    if (sourceAudioAbortRef.current) {
      sourceAudioAbortRef.current.abort();
      sourceAudioAbortRef.current = null;
    }
  };

  const handleCancelExportAudio = () => {
    if (exportAudioAbortRef.current) {
      exportAudioAbortRef.current.abort();
      exportAudioAbortRef.current = null;
    }
  };

  const handleRemoveImportedAudio = () => {
    handleStopAudio();
    if (importedAudioUrl) {
      URL.revokeObjectURL(importedAudioUrl);
    }
    setImportedAudioUrl(null);
    setAudioTranscriptionError(null);
    importedAudioFileRef.current = null;
    setLiveMicInterimText('');

    if (fileDetails?.format === 'AUDIO' || fileDetails?.format === 'VOIX' || isVoiceSource || !extractedRawText.trim()) {
      activeSourceTypeRef.current = 'document';
      setIsVoiceSource(false);
      setExtractedRawText('');
      setFullTranslatedText('');
      setSession(null);
      setFileDetails(null);
      setDocumentTitle('');
      setTranslationStatus('');
      setDetectedSourcePages(1);
    }
    showToast('success', 'Audio supprimé.');
  };

  const handleFileChange = async (file: File, speechFallbackText = '') => {
    if (!file) return;

    const ext = '.' + (file.name.split('.').pop()?.toLowerCase() || '');
    const allowedDocs = ['.pdf', '.docx', '.pptx', '.txt', '.xlsx', '.xls', '.csv'];
    const allowedAudio = ['.mp3', '.wav', '.m4a', '.ogg', '.opus', '.webm', '.aac', '.flac', '.3gp'];
    const isAudioFile = file.type.startsWith('audio/') || allowedAudio.includes(ext);

    if (!allowedDocs.includes(ext) && !file.type.startsWith('image/') && !isAudioFile) {
      showToast(
        'error',
        'Format non supporté. Veuillez importer un fichier PDF, Word, PowerPoint, Excel, Texte ou Audio (MP3, WAV, M4A).'
      );
      return;
    }

    handleStopAudio();
    if (importedAudioUrl) {
      URL.revokeObjectURL(importedAudioUrl);
      setImportedAudioUrl(null);
    }
    setAudioTranscriptionError(null);
    importedAudioFileRef.current = null;
    setLiveMicInterimText('');

    const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
    const cleanTitle = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
    const sourceType: 'document' | 'audio' | 'voice' = isAudioFile
      ? file.name.startsWith('dictee-vocale-')
        ? 'voice'
        : 'audio'
      : 'document';
    activeSourceTypeRef.current = sourceType;
    setIsVoiceSource(sourceType === 'voice');
    const docId = buildHistoryDocumentId(file.name, file.size, sourceType);

    setActiveDocumentId(docId);
    setDocumentTitle(cleanTitle);
    setExtractedRawText('');
    setFileDetails(null);
    setSession(null);
    setFullTranslatedText('');
    setTranslationStatus('');

    if (isAudioFile) {
      compressAnyImportedAssetInBackground(file, 'translator_audio').catch(() => {});
      const normalizedMime = resolveAudioMimeType(file);
      const audioObjectUrl = URL.createObjectURL(file);
      importedAudioFileRef.current = file;
      setImportedAudioUrl(audioObjectUrl);
      setFileDetails({
        name: file.name,
        size: `${sizeMb} Mo`,
        format: 'AUDIO',
        pageCount: 1,
      });
      setMobileActiveTab('source');
      setIsExtracting(true);
      setExtractionStatus('Transcription de l’audio en cours...');

      try {
        let cleanText = '';
        let serverErrorMsg = '';

        try {
          const formData = new FormData();
          formData.append('audioFile', file, file.name);
          formData.append('mimeType', normalizedMime);

          const resp = await fetch('/api/translation/transcribe-audio', {
            method: 'POST',
            body: formData,
          });

          const isJson = (resp.headers.get('content-type') || '').includes('application/json');
          const data = isJson ? await resp.json() : null;

          if (resp.ok && data?.success && data?.transcribedText) {
            cleanText = String(data.transcribedText).trim();
          } else {
            serverErrorMsg =
              data?.error ||
              (resp.status === 413
                ? 'Le fichier audio est trop volumineux (max 25 Mo).'
                : "Impossible de transcrire ce fichier audio.");
          }
        } catch (_netErr) {
          serverErrorMsg = "Erreur de connexion pendant la transcription de l'audio.";
        }

        // Local SpeechRecognition fallback when live mic recording was used without server key
        if (!cleanText && speechFallbackText.trim()) {
          cleanText = speechFallbackText.trim();
        }

        if (!cleanText) {
          throw new Error(serverErrorMsg || "Impossible de transcrire ce fichier audio.");
        }

        // Compress audio transcription & binary in background before processing & history save
        const { normalizedText, compressed } = await preprocessDocumentInBackground(cleanText);

        setAudioTranscriptionError(null);
        setExtractedRawText(normalizedText);
        setDetectedSourcePages(1);

        const { effectiveSrc: srcCode, nextTarget: tgtCode } =
          resolveLanguagesAfterImport(normalizedText);
        if (tgtCode !== targetLangCode) {
          isAutoTranslatingAudioRef.current = true;
        }

        await saveImportedSourceToHistory({
          id: docId,
          sourceType,
          title: cleanTitle,
          originalFilename: file.name,
          fileFormat: 'AUDIO',
          sourceText: normalizedText,
          sourceLang: srcCode,
          pageCount: 1,
          rawFile: file,
          compressedSourceOverride: compressed,
          user: currentUser,
        });

        const freshSession = createDocumentTranslationSession(
          normalizedText,
          cleanTitle,
          srcCode,
          tgtCode,
          docId,
          1
        );
        setSession(freshSession);
        setIsExtracting(false);
        setExtractionStatus('');

        // Automatically translate the transcribed audio into the user's chosen target language
        await executeTranslationWithParams(
          normalizedText,
          cleanTitle,
          docId,
          srcCode,
          tgtCode,
          1,
          freshSession
        );
      } catch (err: any) {
        const msg = err?.message || "Erreur lors de la transcription de l'audio.";
        setIsExtracting(false);
        setExtractionStatus('');
        setAudioTranscriptionError(msg);
        showToast('error', msg);
      }
      return;
    }

    const isOcrEligible =
      ext === '.pdf' || file.type === 'application/pdf' || file.type.startsWith('image/');
    lastImportedFileRef.current = file;
    setCanRetryWithOcr(isOcrEligible);
    setDetectedSuggestion(null);
    setIsExtracting(true);
    setExtractionStatus(t('translatorFix.disabledReasons.extracting'));

    try {
      const ocrLanguage = mapLangCodeToTesseract(sourceLangCode);
      const res: ExtractionResult = await extractContentFromFile(
        file,
        (_pct, status) => {
          setExtractionStatus(status || t('translatorFix.disabledReasons.extracting'));
        },
        {
          ocrLanguage,
          enablePdfOcrFallback: true,
          allowOnlineAiOcrFallback: true,
          emptyRawTextOnImageFailure: true,
        }
      );

      const rawExtracted = (res.rawText || '').trim();
      const pageCount = res.summary?.pageCount || 1;
      const docFormat = ext.toUpperCase().replace('.', '') || 'DOC';

      // Compress document text in background before processing and before saving to history
      const { normalizedText: cleanText, compressed } =
        await preprocessDocumentInBackground(rawExtracted);

      setExtractedRawText(cleanText);
      setDetectedSourcePages(pageCount);
      setFileDetails({
        name: file.name,
        size: `${sizeMb} Mo`,
        format: docFormat,
        pageCount,
      });

      const { effectiveSrc: srcCode, nextTarget: tgtCode } =
        resolveLanguagesAfterImport(cleanText);

      if (cleanText.trim()) {
        await saveImportedSourceToHistory({
          id: docId,
          sourceType: 'document',
          title: cleanTitle,
          originalFilename: file.name,
          fileFormat: docFormat,
          sourceText: cleanText,
          sourceLang: srcCode,
          pageCount,
          rawFile: file,
          compressedSourceOverride: compressed,
          user: currentUser,
        });

        await initializeOrRestoreSession(docId, cleanTitle, cleanText, srcCode, tgtCode, pageCount);
        setMobileActiveTab('source');
        showToast(
          'success',
          res.usedOcr
            ? t('translatorFix.ocrSuccessToast', { pages: pageCount })
            : `Document « ${file.name} » analysé avec succès (${pageCount} page(s)).`
        );
      } else {
        setSession(null);
        setFullTranslatedText('');
        setTranslationStatus('');
        setMobileActiveTab('source');
        showToast('error', t('translatorFix.noTextExtractedToast', { name: file.name }));
      }
    } catch (_err) {
      showToast('error', 'Erreur lors de l’analyse du document.');
    } finally {
      setIsExtracting(false);
      setExtractionStatus('');
    }
  };

  const handleRetryWithOcr = async () => {
    const file = lastImportedFileRef.current;
    if (!file || isExtracting) return;

    const ocrLanguage = mapLangCodeToTesseract(sourceLangCode);
    const displayLang =
      sourceLangCode === 'auto'
        ? t('translatorFix.autoDetect')
        : getLanguageDisplayName(sourceLangCode, i18n.language);

    setIsExtracting(true);
    setExtractionStatus(t('translatorFix.runningOcrStatus', { lang: displayLang }));

    try {
      const res: ExtractionResult = await extractContentFromFile(
        file,
        (_pct, status) => {
          setExtractionStatus(status || t('translatorFix.runningOcrStatus', { lang: displayLang }));
        },
        {
          ocrLanguage,
          enablePdfOcrFallback: true,
          forceOcr: true,
          allowOnlineAiOcrFallback: true,
          emptyRawTextOnImageFailure: true,
        }
      );

      const rawExtracted = (res.rawText || '').trim();
      const pageCount = res.summary?.pageCount || detectedSourcePages || 1;
      const { normalizedText: cleanText, compressed } =
        await preprocessDocumentInBackground(rawExtracted);

      if (!cleanText.trim()) {
        showToast('error', t('translatorFix.ocrEmptyToast'));
        return;
      }

      setExtractedRawText(cleanText);
      setDetectedSourcePages(pageCount);

      const { effectiveSrc: srcCode, nextTarget: tgtCode } =
        resolveLanguagesAfterImport(cleanText);

      await saveImportedSourceToHistory({
        id: activeDocumentId,
        sourceType: 'document',
        title: documentTitle || file.name,
        originalFilename: file.name,
        fileFormat: fileDetails?.format || 'PDF',
        sourceText: cleanText,
        sourceLang: srcCode,
        pageCount,
        rawFile: file,
        compressedSourceOverride: compressed,
        user: currentUser,
      });

      await initializeOrRestoreSession(
        activeDocumentId,
        documentTitle || file.name,
        cleanText,
        srcCode,
        tgtCode,
        pageCount
      );
      setMobileActiveTab('source');
      showToast('success', t('translatorFix.ocrSuccessToast', { pages: pageCount }));
    } catch (_err) {
      showToast('error', t('translatorFix.ocrEmptyToast'));
    } finally {
      setIsExtracting(false);
      setExtractionStatus('');
    }
  };

  const handleConfirmScannedPages = async (pageFiles: File[], customTitle: string) => {
    if (!pageFiles.length) return;

    setShowScannerModal(false);
    setScannerInitialFiles([]);
    handleStopAudio();
    if (importedAudioUrl) {
      URL.revokeObjectURL(importedAudioUrl);
      setImportedAudioUrl(null);
    }
    setAudioTranscriptionError(null);
    importedAudioFileRef.current = null;
    setLiveMicInterimText('');

    const totalPages = pageFiles.length;
    const totalBytes = pageFiles.reduce((acc, f) => acc + f.size, 0);
    const sizeMb = Math.max(0.1, totalBytes / (1024 * 1024)).toFixed(1);
    const cleanTitle = customTitle.trim() || `Document scanné (${totalPages} pages)`;
    const docId = buildHistoryDocumentId(cleanTitle, totalBytes || Date.now(), 'document');

    activeSourceTypeRef.current = 'document';
    setIsVoiceSource(false);
    setActiveDocumentId(docId);
    setDocumentTitle(cleanTitle);
    setExtractedRawText('');
    setFileDetails(null);
    setSession(null);
    setFullTranslatedText('');
    setTranslationStatus('');
    setMobileActiveTab('source');
    setIsExtracting(true);
    setExtractionStatus(`Extraction du texte des pages (1/${totalPages})...`);

    try {
      const tessLang = mapLangCodeToTesseract(sourceLangCode);
      const extractedPagesText: string[] = [];

      for (let i = 0; i < totalPages; i++) {
        const pageFile = pageFiles[i];
        setExtractionStatus(`Extraction OCR de la page ${i + 1}/${totalPages}...`);

        let pageText = '';
        try {
          const ocrRes = await performLocalOcr(pageFile, {
            language: tessLang,
            onProgress: (_pct, status) => {
              setExtractionStatus(`Page ${i + 1}/${totalPages} : ${status}`);
            },
          });
          pageText = (ocrRes.text || '').trim();
        } catch {}

        // Optional online AI fallback if local OCR could not read dense/blurry page
        if (pageText.length < 8 && typeof navigator !== 'undefined' && navigator.onLine) {
          try {
            const base64Data = await new Promise<string>((resolve, reject) => {
              const r = new FileReader();
              r.onload = () => resolve(String(r.result || ''));
              r.onerror = reject;
              r.readAsDataURL(pageFile);
            });
            const aiResp = await fetch('/api/gemini/analyze-document', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                fileData: base64Data,
                mimeType: pageFile.type || 'image/jpeg',
                domain: 'Général',
                customInstruction: 'Extraire exactement tout le texte visible de cette page sans résumer.',
              }),
            });
            if (aiResp.ok) {
              const aiJson = await aiResp.json();
              if (aiJson?.text) {
                pageText = String(aiJson.text).trim();
              }
            }
          } catch {}
        }

        if (totalPages > 1) {
          extractedPagesText.push(
            `— Page ${i + 1} —\n${pageText || '[Aucun texte détecté sur cette page]'}`
          );
        } else if (pageText) {
          extractedPagesText.push(pageText);
        }
      }

      const assembledRaw = extractedPagesText.join('\n\n').trim();
      if (!assembledRaw) {
        showToast('error', "Aucun texte lisible n'a été détecté sur ces pages.");
        return;
      }

      const { normalizedText: cleanText, compressed } =
        await preprocessDocumentInBackground(assembledRaw);

      setExtractedRawText(cleanText);
      setDetectedSourcePages(totalPages);
      setFileDetails({
        name: `${cleanTitle} (${totalPages} p.)`,
        size: `${sizeMb} Mo`,
        format: 'SCAN',
        pageCount: totalPages,
      });

      const { effectiveSrc: srcCode, nextTarget: tgtCode } =
        resolveLanguagesAfterImport(cleanText);

      await saveImportedSourceToHistory({
        id: docId,
        sourceType: 'document',
        title: cleanTitle,
        originalFilename: `${cleanTitle}.txt`,
        fileFormat: 'SCAN',
        sourceText: cleanText,
        sourceLang: srcCode,
        pageCount: totalPages,
        compressedSourceOverride: compressed,
        user: currentUser,
      });

      await initializeOrRestoreSession(docId, cleanTitle, cleanText, srcCode, tgtCode, totalPages);
      setMobileActiveTab('source');
      showToast(
        'success',
        `Document constitué à partir de ${totalPages} page(s). Prêt pour la traduction !`
      );
    } catch (_err) {
      showToast('error', 'Erreur lors de la constitution du document scanné.');
    } finally {
      setIsExtracting(false);
      setExtractionStatus('');
    }
  };

  const handleSwapLanguages = () => {
    handleStopAudio();
    const prevSource = effectiveSourceLang || resolvedSourceForEngine;
    const prevTarget = targetLangCode;
    setDetectedSuggestion(null);
    setSourceLangCode(prevTarget);
    setTargetLangCode(prevSource);
  };

  // ============================================================================
  // EXPORTS & SAVE (Supports both Original and Translated documents)
  // ============================================================================
  const hasSourceText = Boolean(extractedRawText.trim());
  const isTranslatedReady = Boolean(fullTranslatedText.trim());
  const canExportAny = isTranslatedReady || hasSourceText;
  const activeExportScope: 'source' | 'translated' =
    exportScope === 'translated' && isTranslatedReady
      ? 'translated'
      : hasSourceText
        ? 'source'
        : 'translated';

  const buildExportSessionForScope = (
    scope: 'source' | 'translated'
  ): DocumentTranslationSession | null => {
    if (scope === 'translated') {
      return isTranslatedReady && session ? session : null;
    }
    if (!hasSourceText) return null;
    const concreteSource =
      effectiveSourceLang ||
      detectDocumentLanguageLocally(extractedRawText).code ||
      resolvedSourceForEngine ||
      'fr';
    const baseSession =
      session ||
      createDocumentTranslationSession(
        `source_${Date.now()}`,
        documentTitle || 'Document original',
        extractedRawText,
        concreteSource,
        concreteSource,
        detectedSourcePages || 1
      );
    return {
      ...baseSession,
      documentTitle: documentTitle || baseSession.documentTitle || 'Document original',
      sourceLang: concreteSource,
      targetLang: concreteSource,
      fullTranslatedText: extractedRawText,
      segments: baseSession.segments.map((seg) => ({
        ...seg,
        translatedText: seg.sourceText,
        status: 'completed' as const,
      })),
    };
  };

  const openDownloadPageConfig = (
    format: 'pdf' | 'bilingual-pdf' | 'docx',
    scope: 'source' | 'translated' = activeExportScope
  ) => {
    const targetSession =
      format === 'bilingual-pdf'
        ? buildExportSessionForScope('translated')
        : buildExportSessionForScope(scope);
    if (!targetSession) return;
    const exactPages = Math.max(
      1,
      detectedSourcePages || targetSession?.completeness?.detectedSourcePages || 1
    );
    const activeSampleText =
      scope === 'source' ? extractedRawText : fullTranslatedText || extractedRawText;
    const initialEst = estimateTranslatedExportLayout(
      Math.max(activeSampleText.trim().length, extractedRawText.trim().length),
      exactPages,
      format,
      activeSampleText
    );
    const detectedPt = Math.max(
      format === 'bilingual-pdf' ? 11 : 14,
      Math.min(26, initialEst.defaultFontSizePt)
    );
    setDownloadConfigModal({
      format,
      targetPages: exactPages,
      fontSizePt: detectedPt,
      defaultFontSizePt: detectedPt,
      textAlign: 'original',
      headingColor: '#1e3a8a',
      fontFamily: 'helvetica',
      scope: format === 'bilingual-pdf' ? 'translated' : scope,
    });
  };

  const handleCancelDownloadLink = () => {
    if (exportAudioAbortRef.current) {
      exportAudioAbortRef.current.abort();
      exportAudioAbortRef.current = null;
    }
    if (downloadLinkAbortRef.current) {
      downloadLinkAbortRef.current.abort();
      downloadLinkAbortRef.current = null;
    }
    setIsCreatingDownloadLink(false);
    setDownloadLinkProgress(0);
    setDownloadLinkStageLabel('');
    showToast('success', 'Création du lien annulée.');
  };

  const publishBlobAsDownloadLink = async (
    blob: Blob,
    filename: string,
    opts?: {
      skipCompression?: boolean;
      stageLabel?: string;
      progressFloor?: number;
      format?: 'pdf' | 'bilingual-pdf' | 'docx' | 'txt' | 'audio';
      title?: string;
      existingTask?: { id: string; controller: AbortController };
    }
  ) => {
    const floor = opts?.progressFloor ?? 5;
    const taskHandle =
      opts?.existingTask ||
      backgroundDownloadManager.startTask({
        kind: 'link',
        format: opts?.format || 'pdf',
        title: opts?.title || filename,
        stageLabel: opts?.stageLabel || 'Envoi et création du lien...',
        initialPercent: floor,
      });

    const { id: taskId, controller } = taskHandle;
    downloadLinkAbortRef.current = controller;
    setDownloadLinkStageLabel(opts?.stageLabel || 'Création du lien de téléchargement...');
    setDownloadLinkProgress(floor);
    setIsCreatingDownloadLink(true);

    backgroundDownloadManager.updateTask(taskId, {
      stageLabel: opts?.stageLabel || 'Envoi du fichier en cours...',
      percent: floor,
    });

    try {
      const res = await createShareableDownloadLink(blob, filename, {
        signal: controller.signal,
        skipCompression: opts?.skipCompression !== false,
        onProgress: (pct) => {
          const mapped = floor > 5 ? Math.round(floor + ((100 - floor) * pct) / 100) : pct;
          setDownloadLinkProgress(mapped);
          backgroundDownloadManager.updateTask(taskId, {
            percent: mapped,
            stageLabel:
              pct >= 94
                ? 'Finalisation du lien de partage...'
                : opts?.stageLabel || 'Envoi du fichier en cours...',
          });
        },
      });
      if (res.aborted) {
        backgroundDownloadManager.cancelTask(taskId);
        return;
      }
      if (res.success && res.downloadUrl) {
        const ready = {
          downloadUrl: res.downloadUrl,
          filename: res.filename || filename,
          sizeBytes: res.sizeBytes || blob.size || 0,
        };
        backgroundDownloadManager.completeLinkTask(taskId, ready, false);
        showToast('success', 'Lien de téléchargement prêt à partager !');
      } else {
        const errMsg = res.error || 'Impossible de créer le lien de téléchargement.';
        backgroundDownloadManager.failTask(taskId, errMsg);
        showToast('error', errMsg);
      }
    } catch (err: any) {
      if (err?.name === 'AbortError' || controller.signal.aborted) {
        backgroundDownloadManager.cancelTask(taskId);
      } else {
        const errMsg = err?.message || 'Erreur lors de la création du lien.';
        backgroundDownloadManager.failTask(taskId, errMsg);
        showToast('error', errMsg);
      }
    } finally {
      downloadLinkAbortRef.current = null;
      setIsCreatingDownloadLink(false);
      setDownloadLinkProgress(0);
      setDownloadLinkStageLabel('');
    }
  };

  const handleExportFullPdf = async (
    targetPageCount?: number,
    scope: 'source' | 'translated' = activeExportScope,
    asShareLink = false,
    customFontSizePt?: number,
    styleOpts?: {
      textAlign?: 'left' | 'center' | 'right' | 'justify' | 'original';
      headingColor?: string;
      fontFamily?: 'helvetica' | 'times' | 'courier';
    }
  ) => {
    const targetSession = buildExportSessionForScope(scope);
    if (!targetSession) return;
    setIsExporting(true);
    const taskHandle = asShareLink
      ? backgroundDownloadManager.startTask({
          kind: 'link',
          format: 'pdf',
          title: `${documentTitle || 'Document'} (Lien PDF)`,
          stageLabel: 'Préparation du fichier PDF...',
          initialPercent: 8,
        })
      : backgroundDownloadManager.startTask({
          kind: 'download',
          format: 'pdf',
          title: `${documentTitle || 'Document'} (PDF)`,
          stageLabel: 'Génération du PDF...',
          initialPercent: 20,
        });
    if (asShareLink) {
      showToast('success', 'Génération du lien PDF lancée en arrière-plan. Vous pouvez continuer à naviguer.');
    }
    await new Promise((r) => window.setTimeout(r, 0));
    try {
      let generatedBlob: Blob | null = null;
      let generatedName = `${documentTitle || 'document'}-traduit.pdf`;
      exportTranslatedSessionToPdf(targetSession, {
        targetPageCount,
        customFontSizePt,
        textAlign: styleOpts?.textAlign,
        headingColor: styleOpts?.headingColor,
        fontFamily: styleOpts?.fontFamily,
        compactForShare: asShareLink,
        originalCharCount: extractedRawText.trim().length,
        skipSave: true,
        onPdfReady: (blob, filename) => {
          generatedBlob = blob;
          generatedName = filename;
        },
      });
      if (!generatedBlob) {
        backgroundDownloadManager.failTask(taskHandle.id, 'Impossible de préparer le fichier PDF.');
        showToast('error', 'Impossible de préparer le fichier PDF.');
        return;
      }
      if (asShareLink) {
        void publishBlobAsDownloadLink(generatedBlob, generatedName, {
          skipCompression: true,
          stageLabel: 'Envoi du fichier PDF...',
          progressFloor: 15,
          format: 'pdf',
          title: `${documentTitle || 'Document'} (Lien PDF)`,
          existingTask: taskHandle,
        });
        return;
      }
      backgroundDownloadManager.completeDownloadTask(
        taskHandle.id,
        generatedBlob,
        generatedName,
        targetPageCount ? `PDF prêt (${targetPageCount} p.)` : 'PDF prêt'
      );
      const label = scope === 'source' ? 'PDF original' : 'PDF traduit';
      showToast(
        'success',
        targetPageCount
          ? `${label} téléchargé sur ${targetPageCount} page(s) avec succès.`
          : `${label} téléchargé avec succès.`
      );
    } catch (_e) {
      backgroundDownloadManager.failTask(taskHandle.id, 'Erreur lors de l’export PDF.');
      showToast('error', 'Erreur lors de l’export PDF.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportBilingualPdf = async (
    targetPageCount?: number,
    asShareLink = false,
    customFontSizePt?: number,
    styleOpts?: {
      textAlign?: 'left' | 'center' | 'right' | 'justify' | 'original';
      headingColor?: string;
      fontFamily?: 'helvetica' | 'times' | 'courier';
    }
  ) => {
    if (!session || !isTranslatedReady) return;
    setIsExporting(true);
    const taskHandle = asShareLink
      ? backgroundDownloadManager.startTask({
          kind: 'link',
          format: 'bilingual-pdf',
          title: `${documentTitle || 'Document'} (Lien PDF bilingue)`,
          stageLabel: 'Préparation du PDF bilingue...',
          initialPercent: 8,
        })
      : backgroundDownloadManager.startTask({
          kind: 'download',
          format: 'bilingual-pdf',
          title: `${documentTitle || 'Document'} (PDF bilingue)`,
          stageLabel: 'Génération du PDF bilingue...',
          initialPercent: 20,
        });
    if (asShareLink) {
      showToast('success', 'Création du lien PDF bilingue en arrière-plan. Vous pouvez continuer à naviguer.');
    }
    await new Promise((r) => window.setTimeout(r, 0));
    try {
      let generatedBlob: Blob | null = null;
      let generatedName = `${documentTitle || 'document'}-bilingue.pdf`;
      exportBilingualSessionToPdf(session, {
        targetPageCount,
        customFontSizePt,
        textAlign: styleOpts?.textAlign,
        headingColor: styleOpts?.headingColor,
        fontFamily: styleOpts?.fontFamily,
        compactForShare: asShareLink,
        originalCharCount: extractedRawText.trim().length,
        skipSave: true,
        onPdfReady: (blob, filename) => {
          generatedBlob = blob;
          generatedName = filename;
        },
      });
      if (!generatedBlob) {
        backgroundDownloadManager.failTask(taskHandle.id, 'Impossible de préparer le PDF bilingue.');
        showToast('error', 'Impossible de préparer le PDF bilingue.');
        return;
      }
      if (asShareLink) {
        void publishBlobAsDownloadLink(generatedBlob, generatedName, {
          skipCompression: true,
          stageLabel: 'Envoi du PDF bilingue...',
          progressFloor: 15,
          format: 'bilingual-pdf',
          title: `${documentTitle || 'Document'} (Lien PDF bilingue)`,
          existingTask: taskHandle,
        });
        return;
      }
      backgroundDownloadManager.completeDownloadTask(
        taskHandle.id,
        generatedBlob,
        generatedName,
        targetPageCount ? `PDF bilingue prêt (${targetPageCount} p.)` : 'PDF bilingue prêt'
      );
      showToast(
        'success',
        targetPageCount
          ? `PDF bilingue téléchargé sur ${targetPageCount} page(s) avec succès.`
          : 'PDF bilingue (Original + Traduction) téléchargé avec succès.'
      );
    } catch (_e) {
      backgroundDownloadManager.failTask(taskHandle.id, 'Erreur lors de l’export PDF bilingue.');
      showToast('error', 'Erreur lors de l’export PDF bilingue.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportFullDocx = async (
    targetPageCount?: number,
    scope: 'source' | 'translated' = activeExportScope,
    asShareLink = false,
    customFontSizePt?: number,
    styleOpts?: {
      textAlign?: 'left' | 'center' | 'right' | 'justify' | 'original';
      headingColor?: string;
      fontFamily?: 'helvetica' | 'times' | 'courier';
    }
  ) => {
    const targetSession = buildExportSessionForScope(scope);
    if (!targetSession) return;
    setIsExporting(true);
    const taskHandle = backgroundDownloadManager.startTask({
      kind: asShareLink ? 'link' : 'download',
      format: 'docx',
      title: `${documentTitle || 'Document'} (${asShareLink ? 'Lien Word' : 'Word .docx'})`,
      stageLabel: 'Préparation du document Word...',
      initialPercent: 12,
    });
    if (asShareLink) {
      showToast('success', 'Création du lien Word en arrière-plan. Vous pouvez continuer à naviguer.');
    }
    try {
      const bytes = await exportTranslatedSessionToDocx(targetSession, {
        targetPageCount,
        customFontSizePt,
        textAlign: styleOpts?.textAlign,
        headingColor: styleOpts?.headingColor,
        fontFamily: styleOpts?.fontFamily,
        originalCharCount: extractedRawText.trim().length,
      });
      const blob = new Blob([bytes], {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      });
      const suffix =
        scope === 'source'
          ? `original-${targetSession.sourceLang}`
          : `traduit-${targetLangCode}`;
      const filename = `${documentTitle || 'document'}-${suffix}.docx`;
      if (asShareLink) {
        void publishBlobAsDownloadLink(blob, filename, {
          skipCompression: true,
          stageLabel: 'Envoi du document Word...',
          progressFloor: 18,
          format: 'docx',
          title: `${documentTitle || 'Document'} (Lien Word)`,
          existingTask: taskHandle,
        });
        return;
      }
      backgroundDownloadManager.completeDownloadTask(taskHandle.id, blob, filename, 'Document Word prêt');
      const label = scope === 'source' ? 'Document Word original (.docx)' : 'Document Word (.docx)';
      showToast(
        'success',
        targetPageCount
          ? `${label} téléchargé sur ${targetPageCount} page(s) avec succès.`
          : `${label} téléchargé avec succès.`
      );
    } catch (_e) {
      backgroundDownloadManager.failTask(taskHandle.id, 'Erreur lors de l’export Word.');
      showToast('error', 'Erreur lors de l’export Word.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleConfirmConfiguredDownload = async (mode: 'download' | 'link' = exportDeliveryMode) => {
    if (!downloadConfigModal) return;
    const { format, targetPages, fontSizePt, textAlign, headingColor, fontFamily, scope } =
      downloadConfigModal;
    const clampedPages = Math.max(1, Math.min(500, Math.round(targetPages || 1)));
    const clampedFontPt = Math.max(8, Math.min(32, Math.round(fontSizePt || 14)));
    const styleOpts = { textAlign, headingColor, fontFamily };
    const asLink = mode === 'link';
    setDownloadConfigModal(null);
    if (format === 'pdf') {
      await handleExportFullPdf(clampedPages, scope, asLink, clampedFontPt, styleOpts);
    } else if (format === 'bilingual-pdf') {
      await handleExportBilingualPdf(clampedPages, asLink, clampedFontPt, styleOpts);
    } else if (format === 'docx') {
      await handleExportFullDocx(clampedPages, scope, asLink, clampedFontPt, styleOpts);
    }
  };

  const handleExportFullTxt = async (
    scope: 'source' | 'translated' = activeExportScope,
    asShareLink = false
  ) => {
    const targetSession = buildExportSessionForScope(scope);
    if (!targetSession) return;
    if (asShareLink) {
      const { blob, filename } = buildTranslatedSessionTxtBlob(targetSession);
      showToast('success', 'Création du lien texte en arrière-plan.');
      void publishBlobAsDownloadLink(blob, filename, {
        skipCompression: true,
        stageLabel: 'Envoi du fichier texte (.txt)...',
        format: 'txt',
        title: `${documentTitle || 'Document'} (Lien TXT)`,
      });
      return;
    }
    exportTranslatedSessionToTxt(targetSession);
    showToast(
      'success',
      scope === 'source'
        ? 'Document original téléchargé en texte brut (.txt).'
        : 'Document traduit téléchargé en texte brut (.txt).'
    );
  };

  const handleExportAudioWav = async (
    scope: 'source' | 'translated' = activeExportScope,
    asShareLink = false,
    overrideVoiceId?: string,
    overrideReadingStyle?: ReadingStyleId
  ) => {
    const textToSynthesize = scope === 'source' ? extractedRawText : fullTranslatedText;
    if (!textToSynthesize.trim() || isExportingAudio) return;
    const langForAudio =
      scope === 'source'
        ? effectiveSourceLang ||
          detectDocumentLanguageLocally(extractedRawText).code ||
          resolvedSourceForEngine ||
          'fr'
        : targetLangCode;

    const chosenVoiceId = overrideVoiceId || selectedVoiceId || 'basic-female-1';
    const chosenReadingStyle = overrideReadingStyle || selectedReadingStyle || 'narration';

    const startedAtMs = Date.now();
    const safeName = (documentTitle || 'document').replace(/[^a-zA-Z0-9_-]/g, '_');
    const scopeTag = scope === 'source' ? 'original' : 'audio';
    const taskTitle = `${documentTitle || 'Document'} (${asShareLink ? 'Lien audio' : 'Audio'})`;

    const taskHandle = backgroundDownloadManager.startTask({
      kind: asShareLink ? 'link' : 'download',
      format: 'audio',
      title: taskTitle,
      stageLabel: 'Synthèse audio multilingue en cours...',
      initialPercent: 2,
    });
    const { id: taskId, controller } = taskHandle;

    exportAudioAbortRef.current = controller;
    exportAudioStartRef.current = startedAtMs;
    setIsExportingAudio(true);
    setExportAudioPercent(1);
    setExportAudioEtaLabel('');
    showToast(
      'success',
      asShareLink
        ? 'Création du lien audio lancée en arrière-plan. Vous pouvez continuer à naviguer.'
        : 'Téléchargement audio lancé en arrière-plan. Vous pouvez continuer à naviguer.'
    );

    // Run detached in background so leaving Simplify Translate never interrupts the download or link creation
    void (async () => {
      try {
        let blob: Blob | null = null;
        let extension = 'mp3';

        // Try synthesizing via the centralized Voice Library Service (5 Free Basic Voices, Pro Voices & Cloned Voices)
        const segments = textToSynthesize
          .split(/(?<=[.!?؟\n])\s+/)
          .map((s) => s.trim())
          .filter(Boolean);
        const batches: string[] = [];
        let currentBatch = '';
        for (const seg of segments) {
          if ((currentBatch + ' ' + seg).trim().length > 1600 && currentBatch) {
            batches.push(currentBatch.trim());
            currentBatch = seg;
          } else {
            currentBatch = currentBatch ? `${currentBatch} ${seg}` : seg;
          }
        }
        if (currentBatch.trim()) {
          batches.push(currentBatch.trim());
        }
        if (batches.length === 0) {
          batches.push(textToSynthesize.trim().slice(0, 1800));
        }

        const mp3Buffers: Uint8Array[] = [];
        let voiceSynthFailedReason = '';

        for (let bIdx = 0; bIdx < batches.length; bIdx++) {
          if (controller.signal.aborted) {
            throw new DOMException('Aborted', 'AbortError');
          }
          const synthRes = await synthesizeWithVoice({
            voiceId: chosenVoiceId,
            text: batches[bIdx],
            langCode: langForAudio,
            readingStyle: chosenReadingStyle,
            speed: speechRate,
            userConfirmedPaid: !chosenVoiceId.startsWith('basic-') && userConfirmedPaidVoiceRef.current,
            documentId: activeDocumentId,
            segmentIndex: bIdx,
          });
          if (!synthRes.success || !synthRes.audioBase64) {
            voiceSynthFailedReason = synthRes.error || '';
            if (synthRes.honestNoFreeTts || synthRes.code === 'INSUFFICIENT_CREDITS') {
              throw new Error(
                synthRes.error ||
                  'Voix non disponible pour cette langue ou solde de crédits insuffisant.'
              );
            }
            break;
          }
          const bin = atob(synthRes.audioBase64);
          const arr = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) {
            arr[i] = bin.charCodeAt(i);
          }
          mp3Buffers.push(arr);

          const percent = Math.max(5, Math.min(96, Math.round(((bIdx + 1) / batches.length) * 95)));
          const eta = computeAudioEtaLabel(startedAtMs, percent);
          setExportAudioPercent(percent);
          setExportAudioEtaLabel(eta);
          backgroundDownloadManager.updateTask(taskId, {
            percent: asShareLink ? Math.round(2 + percent * 0.7) : percent,
            etaLabel: eta,
            stageLabel: `Synthèse vocale : segment ${bIdx + 1}/${batches.length} (${percent}%)`,
          });
        }

        if (mp3Buffers.length === batches.length && mp3Buffers.length > 0) {
          const totalLen = mp3Buffers.reduce((acc, b) => acc + b.byteLength, 0);
          const merged = new Uint8Array(totalLen);
          let offset = 0;
          for (const part of mp3Buffers) {
            merged.set(part, offset);
            offset += part.byteLength;
          }
          blob = new Blob([merged], { type: 'audio/mpeg' });
          extension = 'mp3';
        } else if (!voiceSynthFailedReason) {
          const fallbackWav = await generateTranslatedAudioWav(
            textToSynthesize,
            langForAudio,
            {
              signal: controller.signal,
              onProgress: ({ completedBatches, totalBatches, percent }) => {
                const eta = computeAudioEtaLabel(startedAtMs, percent);
                setExportAudioPercent(percent);
                setExportAudioEtaLabel(eta);
                const mappedPct = asShareLink
                  ? Math.max(2, Math.min(72, Math.round(2 + percent * 0.7)))
                  : Math.max(2, Math.min(98, percent));
                backgroundDownloadManager.updateTask(taskId, {
                  percent: mappedPct,
                  etaLabel: eta,
                  stageLabel:
                    totalBatches > 0
                      ? `Synthèse audio : segment ${completedBatches}/${totalBatches} (${percent}%)`
                      : 'Synthèse audio en cours...',
                });
              },
            }
          );
          blob = fallbackWav.blob;
          extension = fallbackWav.extension;
        } else {
          throw new Error(voiceSynthFailedReason);
        }

        if (!blob) {
          throw new Error('Impossible de générer le fichier audio.');
        }

        if (controller.signal.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }

        const rawFilename = `${safeName}-${scopeTag}-${langForAudio}.${extension}`;

        if (asShareLink) {
          await publishBlobAsDownloadLink(blob, rawFilename, {
            skipCompression: true,
            stageLabel: 'Envoi du fichier audio...',
            progressFloor: 74,
            format: 'audio',
            title: taskTitle,
            existingTask: taskHandle,
          });
          return;
        }

        // Skip redundant server recompression when output is already compact MP3
        const alreadyCompactMp3 = extension.toLowerCase() === 'mp3' || blob.type.includes('mpeg');
        const optimizedAudio = alreadyCompactMp3
          ? { blob, filename: rawFilename }
          : await compressBlobSilently(blob, rawFilename, {
              signal: controller.signal,
            }).catch(() => ({ blob, filename: rawFilename }));

        if (controller.signal.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }

        const finalBlob = optimizedAudio.blob;
        const finalFilename = optimizedAudio.filename;
        const finalExt = finalFilename.split('.').pop()?.toLowerCase() || extension;

        backgroundDownloadManager.completeDownloadTask(
          taskId,
          finalBlob,
          finalFilename,
          `Audio complet prêt (.${finalExt})`
        );
        showToast('success', `Audio complet (.${finalExt}) téléchargé avec succès.`);
      } catch (err: any) {
        if (err?.name === 'AbortError' || controller.signal.aborted) {
          backgroundDownloadManager.cancelTask(taskId);
          showToast('success', asShareLink ? 'Création du lien audio annulée.' : 'Génération audio annulée.');
        } else {
          const msg = err?.message || 'Erreur lors de la génération audio.';
          backgroundDownloadManager.failTask(taskId, msg);
          showToast('error', msg);
        }
      } finally {
        exportAudioAbortRef.current = null;
        exportAudioStartRef.current = 0;
        setIsExportingAudio(false);
        setExportAudioPercent(0);
        setExportAudioEtaLabel('');
      }
    })();
  };

  const formatRecordingDuration = (secs: number) => {
    const mins = Math.floor(secs / 60).toString().padStart(2, '0');
    const rem = (secs % 60).toString().padStart(2, '0');
    return `${mins}:${rem}`;
  };

  const ensureDeviceMicrophonePermission = async (): Promise<boolean> => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      return true;
    }

    if (micPermissionGrantedRef.current) {
      return true;
    }

    try {
      if (navigator.permissions?.query) {
        const perm = await navigator.permissions
          .query({ name: 'microphone' as PermissionName })
          .catch(() => null);
        if (perm?.state === 'granted') {
          micPermissionGrantedRef.current = true;
          return true;
        }
        if (perm?.state === 'denied') {
          showToast(
            'error',
            'Accès au microphone refusé. Veuillez autoriser le micro dans les paramètres du navigateur.'
          );
          return false;
        }
      }
    } catch {}

    // Explicitly request device microphone permission first time, then release stream cleanly
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      stream.getTracks().forEach((track) => track.stop());
      micPermissionGrantedRef.current = true;
      await new Promise((resolve) => window.setTimeout(resolve, 180));
      return true;
    } catch (err: any) {
      const isDenied =
        err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError';
      showToast(
        'error',
        isDenied
          ? 'Accès au microphone refusé. Veuillez autoriser le micro sur votre appareil.'
          : "Impossible d'accéder au microphone de l'appareil."
      );
      return false;
    }
  };

  const finalizeLiveSpeechDictation = async () => {
    const mergedCommitted = mergeSpeechSegmentsWithoutOverlap(
      micFinalTranscriptRef.current,
      micSessionFinalRef.current
    );
    const finalSpokenText = mergeSpeechSegmentsWithoutOverlap(
      mergedCommitted,
      micInterimTranscriptRef.current
    );

    micFinalTranscriptRef.current = '';
    micSessionFinalRef.current = '';
    micInterimTranscriptRef.current = '';
    setLiveMicInterimText('');
    setIsRecordingMic(false);
    stopMicResources(true);

    if (!finalSpokenText) {
      showToast('error', 'Aucune parole détectée. Parlez plus près du micro et réessayez.');
      return;
    }

    // Preserve exact spoken words without inserting extra punctuation; compress in background for storage
    const { normalizedText, compressed } = await preprocessDocumentInBackground(finalSpokenText);
    const voiceId = buildHistoryDocumentId('dictee-vocale', Date.now(), 'voice');
    const title = `Dictée vocale (${new Date().toLocaleTimeString('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
    })})`;

    activeSourceTypeRef.current = 'voice';
    setIsVoiceSource(true);
    setActiveDocumentId(voiceId);
    setDocumentTitle(title);
    setExtractedRawText(normalizedText);
    setDetectedSourcePages(1);
    setFileDetails({
      name: title,
      size: `${Math.max(1, Math.round(normalizedText.length / 1024))} Ko`,
      format: 'VOIX',
      pageCount: 1,
    });

    const { effectiveSrc: srcCode, nextTarget: tgtCode } =
      resolveLanguagesAfterImport(normalizedText);
    if (tgtCode !== targetLangCode) {
      isAutoTranslatingAudioRef.current = true;
    }

    await saveImportedSourceToHistory({
      id: voiceId,
      sourceType: 'voice',
      title,
      originalFilename: `${title}.txt`,
      fileFormat: 'VOIX',
      sourceText: normalizedText,
      sourceLang: srcCode,
      pageCount: 1,
      compressedSourceOverride: compressed,
      user: currentUser,
    });

    const freshSession = createDocumentTranslationSession(
      normalizedText,
      title,
      srcCode,
      tgtCode,
      voiceId,
      1
    );
    setSession(freshSession);

    await executeTranslationWithParams(
      normalizedText,
      title,
      voiceId,
      srcCode,
      tgtCode,
      1,
      freshSession
    );
  };

  const handleToggleMicRecording = async () => {
    if (isStartingMicRef.current) return;

    if (isRecordingMic || isRecordingMicRef.current) {
      isRecordingMicRef.current = false;
      micSessionTokenRef.current += 1;

      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          setIsRecordingMic(false);
          stopMicResources(true);
        }
        return;
      }

      stopMicResources(true);
      await finalizeLiveSpeechDictation();
      return;
    }

    isStartingMicRef.current = true;
    try {
      handleStopAudio();
      if (importedAudioUrl) {
        URL.revokeObjectURL(importedAudioUrl);
        setImportedAudioUrl(null);
      }
      importedAudioFileRef.current = null;
      setAudioTranscriptionError(null);

      // Clean up any leftover resources from a previous dictation session before opening a new one
      micSessionTokenRef.current += 1;
      stopMicResources(true);
      if (mediaRecorderRef.current) {
        try {
          if (mediaRecorderRef.current.state !== 'inactive') {
            mediaRecorderRef.current.onstop = null;
            mediaRecorderRef.current.stop();
          }
        } catch {}
        mediaRecorderRef.current = null;
      }

      const SpeechRecognitionAPI =
        typeof window !== 'undefined'
          ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
          : null;

      // Explicitly prompt/verify device microphone permission first
      const hasMicAccess = await ensureDeviceMicrophonePermission();
      if (!hasMicAccess) {
        return;
      }

      // Primary Path: Live SpeechRecognition with strict deduplication & mobile session token lock
      if (SpeechRecognitionAPI) {
        const activeToken = ++micSessionTokenRef.current;
        micFinalTranscriptRef.current = '';
        micSessionFinalRef.current = '';
        micInterimTranscriptRef.current = '';
        mediaRecorderRef.current = null;
        activeSourceTypeRef.current = 'voice';
        setIsVoiceSource(true);
        setDocumentTitle('Dictée vocale en cours');
        setExtractedRawText('');
        setLiveMicInterimText('');
        setFullTranslatedText('');
        setSession(null);
        setTranslationStatus('');
        setFileDetails({
          name: 'Dictée vocale',
          size: 'En direct',
          format: 'VOIX',
          pageCount: 1,
        });
        setMobileActiveTab('source');

        isRecordingMicRef.current = true;
        setRecordingSeconds(0);
        setIsRecordingMic(true);

        const spawnSpeechRecognitionSession = (retryCount = 0) => {
          if (micSessionTokenRef.current !== activeToken || !isRecordingMicRef.current) return;

          if (speechRecognitionRef.current) {
            try {
              speechRecognitionRef.current.onstart = null;
              speechRecognitionRef.current.onresult = null;
              speechRecognitionRef.current.onerror = null;
              speechRecognitionRef.current.onend = null;
              speechRecognitionRef.current.abort?.();
            } catch {}
            speechRecognitionRef.current = null;
          }

          const recognition = new SpeechRecognitionAPI();
          recognition.lang = getLanguageBcp47(resolvedSourceForEngine);
          recognition.continuous = true;
          recognition.interimResults = true;
          recognition.maxAlternatives = 1;

          let sessionStartedAt = Date.now();
          let pendingInterim = '';

          const armSilenceWatchdog = () => {
            if (speechSilenceTimerRef.current !== null) {
              window.clearTimeout(speechSilenceTimerRef.current);
            }
            speechSilenceTimerRef.current = window.setTimeout(() => {
              if (
                micSessionTokenRef.current === activeToken &&
                isRecordingMicRef.current &&
                speechRecognitionRef.current === recognition
              ) {
                try {
                  recognition.stop();
                } catch {}
              }
            }, 9000);
          };

          recognition.onstart = () => {
            if (micSessionTokenRef.current !== activeToken || !isRecordingMicRef.current) return;
            sessionStartedAt = Date.now();
            micSessionFinalRef.current = '';
            pendingInterim = '';
            armSilenceWatchdog();
          };

          recognition.onresult = (event: any) => {
            if (micSessionTokenRef.current !== activeToken || !isRecordingMicRef.current) return;
            armSilenceWatchdog();

            // Rebuild this session's finalized text cleanly from event.results to avoid Android Chrome cumulative duplication
            let rebuiltSessionFinal = '';
            let interimChunk = '';

            for (let i = 0; i < event.results.length; i++) {
              const resItem = event.results[i];
              const chunk = String(resItem?.[0]?.transcript || '').replace(/\s+/g, ' ').trim();
              if (!chunk) continue;

              if (resItem.isFinal) {
                rebuiltSessionFinal = mergeSpeechSegmentsWithoutOverlap(
                  rebuiltSessionFinal,
                  chunk
                );
              } else if (i >= event.resultIndex) {
                interimChunk = mergeSpeechSegmentsWithoutOverlap(interimChunk, chunk);
              }
            }

            micSessionFinalRef.current = rebuiltSessionFinal;
            const totalCombinedFinal = mergeSpeechSegmentsWithoutOverlap(
              micFinalTranscriptRef.current,
              rebuiltSessionFinal
            );
            setExtractedRawText(totalCombinedFinal);

            // Only show the non-overlapping live tail as interim preview
            const afterWithInterim = mergeSpeechSegmentsWithoutOverlap(
              totalCombinedFinal,
              interimChunk
            );
            const pureInterimTail =
              afterWithInterim.length > totalCombinedFinal.length
                ? afterWithInterim.slice(totalCombinedFinal.length).trim()
                : '';

            pendingInterim = pureInterimTail;
            micInterimTranscriptRef.current = pureInterimTail;
            setLiveMicInterimText(pureInterimTail);
          };

          recognition.onerror = (ev: any) => {
            if (micSessionTokenRef.current !== activeToken || !isRecordingMicRef.current) return;
            const errType = String(ev?.error || '');

            if (errType === 'not-allowed' || errType === 'service-not-allowed') {
              micPermissionGrantedRef.current = false;
              isRecordingMicRef.current = false;
              micSessionTokenRef.current += 1;
              setIsRecordingMic(false);
              setLiveMicInterimText('');
              stopMicResources(true);
              showToast(
                'error',
                'Accès au microphone refusé. Veuillez autoriser le micro dans votre navigateur.'
              );
            } else if (errType === 'audio-capture') {
              // On Android, hardware mic release can lag slightly on 2nd start: retry twice before failing
              if (retryCount < 2 && Date.now() - sessionStartedAt < 2000) {
                speechRecognitionRef.current = null;
                speechRestartTimerRef.current = window.setTimeout(() => {
                  if (micSessionTokenRef.current === activeToken && isRecordingMicRef.current) {
                    spawnSpeechRecognitionSession(retryCount + 1);
                  }
                }, 400);
                return;
              }
              isRecordingMicRef.current = false;
              micSessionTokenRef.current += 1;
              setIsRecordingMic(false);
              setLiveMicInterimText('');
              stopMicResources(true);
              showToast(
                'error',
                'Microphone temporairement occupé. Fermez les autres applis audio et réessayez.'
              );
            } else if (errType === 'network') {
              isRecordingMicRef.current = false;
              micSessionTokenRef.current += 1;
              setIsRecordingMic(false);
              setLiveMicInterimText('');
              stopMicResources(true);
              showToast(
                'error',
                'Le service de reconnaissance vocale du navigateur nécessite une connexion stable.'
              );
            }
          };

          recognition.onend = () => {
            if (speechSilenceTimerRef.current !== null) {
              window.clearTimeout(speechSilenceTimerRef.current);
              speechSilenceTimerRef.current = null;
            }
            if (micSessionTokenRef.current !== activeToken || !isRecordingMicRef.current) {
              return;
            }

            // Commit this session's text once without overlap before restarting seamlessly
            const mergedSession = mergeSpeechSegmentsWithoutOverlap(
              micFinalTranscriptRef.current,
              micSessionFinalRef.current
            );
            micFinalTranscriptRef.current = pendingInterim
              ? mergeSpeechSegmentsWithoutOverlap(mergedSession, pendingInterim)
              : mergedSession;
            micSessionFinalRef.current = '';
            pendingInterim = '';
            micInterimTranscriptRef.current = '';
            setLiveMicInterimText('');
            setExtractedRawText(micFinalTranscriptRef.current);

            if (speechRecognitionRef.current === recognition) {
              speechRestartTimerRef.current = window.setTimeout(() => {
                if (micSessionTokenRef.current === activeToken && isRecordingMicRef.current) {
                  spawnSpeechRecognitionSession(0);
                }
              }, 260);
            }
          };

          speechRecognitionRef.current = recognition;
          try {
            recognition.start();
          } catch {
            if (
              micSessionTokenRef.current === activeToken &&
              isRecordingMicRef.current &&
              retryCount < 3
            ) {
              speechRestartTimerRef.current = window.setTimeout(() => {
                if (micSessionTokenRef.current === activeToken && isRecordingMicRef.current) {
                  spawnSpeechRecognitionSession(retryCount + 1);
                }
              }, 350);
            } else if (micSessionTokenRef.current === activeToken) {
              isRecordingMicRef.current = false;
              micSessionTokenRef.current += 1;
              setIsRecordingMic(false);
              setLiveMicInterimText('');
              stopMicResources(true);
              showToast('error', 'Impossible de démarrer la reconnaissance vocale.');
            }
          }
        };

        spawnSpeechRecognitionSession(0);

        recordingTimerRef.current = window.setInterval(() => {
          if (micSessionTokenRef.current !== activeToken || !isRecordingMicRef.current) return;
          setRecordingSeconds((prev) => {
            if (prev >= 599) {
              isRecordingMicRef.current = false;
              micSessionTokenRef.current += 1;
              stopMicResources(true);
              finalizeLiveSpeechDictation();
              return prev;
            }
            return prev + 1;
          });
        }, 1000);
        return;
      }

      // Secondary Fallback ONLY for browsers without SpeechRecognition (e.g. Firefox)
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices?.getUserMedia ||
        typeof MediaRecorder === 'undefined'
      ) {
        showToast('error', "La dictée vocale n'est pas prise en charge sur ce navigateur.");
        return;
      }

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const candidateMimes = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/ogg;codecs=opus',
        'audio/ogg',
      ];
      const chosenMime = candidateMimes.find((m) => MediaRecorder.isTypeSupported(m)) || '';

      const recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime })
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      micFinalTranscriptRef.current = '';
      micSessionFinalRef.current = '';
      micInterimTranscriptRef.current = '';
      mediaRecorderRef.current = recorder;
      activeSourceTypeRef.current = 'voice';
      setIsVoiceSource(true);
      setMobileActiveTab('source');
      isRecordingMicRef.current = true;
      setRecordingSeconds(0);
      setIsRecordingMic(true);

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onerror = () => {
        isRecordingMicRef.current = false;
        setIsRecordingMic(false);
        stopMicResources(true);
        showToast('error', 'Erreur lors de la capture audio au microphone.');
      };

      recorder.onstop = async () => {
        isRecordingMicRef.current = false;
        setIsRecordingMic(false);
        stopMicResources(true);

        const rawType = recorder.mimeType || chosenMime || 'audio/webm';
        const cleanMime = rawType.split(';')[0].trim() || 'audio/webm';
        const ext = cleanMime.includes('mp4')
          ? 'm4a'
          : cleanMime.includes('ogg')
          ? 'ogg'
          : 'webm';

        const recordedBlob = new Blob(audioChunksRef.current, { type: cleanMime });
        audioChunksRef.current = [];

        if (recordedBlob.size < 400) {
          showToast('error', 'Enregistrement trop court ou vide. Veuillez réessayer.');
          return;
        }

        const recordedFile = new File(
          [recordedBlob],
          `dictee-vocale-${Date.now()}.${ext}`,
          { type: cleanMime }
        );
        await handleFileChange(recordedFile);
      };

      recorder.start(250);
      recordingTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((prev) => {
          if (prev >= 599) {
            isRecordingMicRef.current = false;
            if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
              mediaRecorderRef.current.stop();
            }
            return prev;
          }
          return prev + 1;
        });
      }, 1000);
    } catch (err: any) {
      isRecordingMicRef.current = false;
      setIsRecordingMic(false);
      stopMicResources(true);
      const isDenied =
        err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError';
      showToast(
        'error',
        isDenied
          ? 'Accès au microphone refusé. Veuillez autoriser le micro dans votre navigateur.'
          : "Impossible d'accéder au microphone sur cet appareil."
      );
    } finally {
      isStartingMicRef.current = false;
    }
  };

  const handleCopyFullText = async (scope: 'source' | 'translated' = activeExportScope) => {
    const textToCopy = scope === 'source' ? extractedRawText : fullTranslatedText;
    if (!textToCopy.trim()) return;
    try {
      await navigator.clipboard.writeText(textToCopy);
      showToast(
        'success',
        scope === 'source'
          ? 'Texte original copié dans le presse-papier !'
          : 'Texte traduit copié dans le presse-papier !'
      );
    } catch (_e) {
      showToast('error', 'Impossible de copier dans le presse-papier.');
    }
  };

  const buildPaginatedDocumentForScope = (scope: 'source' | 'translated' = 'translated'): SmartDocument => {
    const isSource = scope === 'source';
    const title = isSource
      ? documentTitle || 'Document original'
      : `${documentTitle || 'Document'} [Traduit en ${targetLangCode.toUpperCase()}]`;
    const newDoc = createNewBlankDocument(title);
    const langCode = isSource ? effectiveSourceLang || resolvedSourceForEngine : targetLangCode;
    const isTargetRtl = isRtlLanguageCode(langCode);
    const rawBody = (isSource ? extractedRawText : fullTranslatedText || '').trim();

    const stripPageMarkers = (txt: string) =>
      txt
        .replace(
          /(?:^|\n)\s*(?:[-–—=*]{2,}\s*)?Page\s+\d+(?:\s*\/\s*\d+)?\s*(?:[-–—=*]{2,})?\s*(?=\n|$)/gi,
          '\n'
        )
        .replace(/[-–—]{2,}\s*Page\s+\d+(?:\s*\/\s*\d+)?\s*[-–—]{2,}/gi, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim();

    const origPages = Math.max(
      1,
      detectedSourcePages || session?.completeness?.detectedSourcePages || 1
    );
    const origChars = extractedRawText.replace(/\s+/g, ' ').trim().length;
    const bodyChars = rawBody.replace(/\s+/g, ' ').trim().length;
    const origCharsPerPage =
      origChars > 0
        ? Math.max(120, Math.round(origChars / origPages))
        : Math.max(180, Math.round(bodyChars / origPages));
    const expansionRatio =
      !isSource && origChars > 0 ? Math.min(1.35, Math.max(0.85, bodyChars / origChars)) : 1;
    const targetCharsPerPage = Math.max(
      150,
      Math.min(1800, Math.round(origCharsPerPage * expansionRatio))
    );
    const fontSizePx =
      origCharsPerPage <= 350
        ? 22
        : origCharsPerPage <= 650
          ? 20
          : origCharsPerPage <= 1100
            ? 18
            : 16;

    const escapeHtml = (str: string) =>
      str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

    const textToParagraphHtml = (txt: string) => {
      const paras = txt
        .split(/\r?\n\r?\n+/)
        .map((p) => p.trim())
        .filter((p) => p.length > 0);
      return (paras.length > 0 ? paras : [txt])
        .map((p) => {
          const inner = escapeHtml(p).replace(/\r?\n/g, '<br/>');
          return isTargetRtl
            ? `<p dir="rtl" style="text-align:right; margin-bottom: 14px; font-size: ${fontSizePx}px; line-height: 1.6;">${inner}</p>`
            : `<p dir="ltr" style="text-align:left; margin-bottom: 14px; font-size: ${fontSizePx}px; line-height: 1.6;">${inner}</p>`;
        })
        .join('');
    };

    newDoc.styleSettings = {
      ...newDoc.styleSettings,
      fontSize: `${fontSizePx}px`,
      alignment: isTargetRtl ? 'right' : 'left',
      lineSpacing: 'normal',
      charsPerPage: targetCharsPerPage,
      visualWidth: 800,
      visualHeight: 1122,
    };

    // Strict 1-to-1 original page extraction: keep every original page on its own page
    // (even if it only has 2 words) and NEVER include "--- Page N ---" markers!
    const perOriginalPageTexts: string[] = [];
    const segs = session?.segments || [];
    const distinctSegPages = new Set(
      segs.map((s) => s.pageNumber).filter((n) => typeof n === 'number' && n > 0)
    );
    if (segs.length > 0 && distinctSegPages.size > 1) {
      const grouped = new Map<number, string[]>();
      for (const seg of segs) {
        const pNum = seg.pageNumber && seg.pageNumber > 0 ? seg.pageNumber : 1;
        const candidate = isSource
          ? (seg.sourceText || '').trim()
          : (seg.translatedText || '').trim() ||
            (seg.status === 'completed' ? (seg.sourceText || '').trim() : '');
        const clean = stripPageMarkers(candidate);
        if (!clean) continue;
        if (!grouped.has(pNum)) grouped.set(pNum, []);
        grouped.get(pNum)!.push(clean);
      }
      const orderedKeys = Array.from(grouped.keys()).sort((a, b) => a - b);
      for (const k of orderedKeys) {
        const joined = grouped.get(k)!.join('\n\n').trim();
        if (joined) perOriginalPageTexts.push(joined);
      }
    }

    if (perOriginalPageTexts.length === 0) {
      const splitByMarkers = rawBody
        .split(/(?:^|\n)\s*(?:[-–—=*]{2,}\s*)?Page\s+\d+(?:\s*\/\s*\d+)?\s*(?:[-–—=*]{2,})?\s*(?=\n|$)/gi)
        .map((chunk) => stripPageMarkers(chunk))
        .filter((chunk) => chunk.length > 0);
      if (splitByMarkers.length > 1) {
        perOriginalPageTexts.push(...splitByMarkers);
      }
    }

    let validPages: string[] = [];
    if (perOriginalPageTexts.length > 0) {
      for (const pageText of perOriginalPageTexts) {
        const pageHtml = textToParagraphHtml(pageText);
        if (!pageHtml) continue;
        const subPages = paginateHtml(
          pageHtml,
          {
            ...newDoc.styleSettings,
            firstPageHeight: 950,
            otherPageHeight: 950,
          } as any,
          Math.max(targetCharsPerPage, 1200)
        );
        if (Array.isArray(subPages) && subPages.length > 0) {
          validPages.push(...subPages.filter((sp) => sp.trim().length > 0));
        } else {
          validPages.push(pageHtml);
        }
      }
    } else {
      const cleanedBody = stripPageMarkers(rawBody);
      const htmlContent = textToParagraphHtml(cleanedBody);
      const paginatedPages = paginateHtml(
        htmlContent,
        {
          ...newDoc.styleSettings,
          firstPageHeight: 950,
          otherPageHeight: 950,
        } as any,
        targetCharsPerPage
      );
      validPages =
        Array.isArray(paginatedPages) &&
        paginatedPages.length > 0 &&
        paginatedPages.some((pg) => pg.trim().length > 0)
          ? paginatedPages
          : [htmlContent || '<p></p>'];
    }

    if (validPages.length === 0) {
      validPages = ['<p></p>'];
    }

    newDoc.content = JSON.stringify(validPages);
    newDoc.pageDimensions = validPages.map(() => ({ width: 800, height: 1122 }));
    newDoc.pageBackgrounds = validPages.map(() => '#ffffff');
    return newDoc;
  };

  const buildPaginatedTranslatedDocument = (): SmartDocument =>
    buildPaginatedDocumentForScope('translated');

  const handleOpenInEditor = async (scope: 'source' | 'translated' = activeExportScope) => {
    if (scope === 'translated' && !isTranslatedReady) return;
    if (scope === 'source' && !hasSourceText) return;
    try {
      const newDoc = buildPaginatedDocumentForScope(scope);
      const updatedDocs = await saveDocument(newDoc);
      showToast('success', 'Document créé dans l’éditeur Simplify !');
      if (onOpenDocumentInEditor) {
        onOpenDocumentInEditor(newDoc.id, newDoc, updatedDocs);
      }
    } catch (_e) {
      showToast('error', 'Erreur lors de la création du document dans l’éditeur.');
    }
  };

  const handleSaveToMyDocuments = async () => {
    if (!isTranslatedReady) return;
    setIsSavingToMyDocs(true);
    try {
      const newDoc = buildPaginatedTranslatedDocument();
      await saveDocument(newDoc);
      showToast('success', 'Document traduit enregistré dans « Mes Docs Simplify ».');
    } catch (_e) {
      showToast('error', 'Erreur lors de l’enregistrement.');
    } finally {
      setIsSavingToMyDocs(false);
    }
  };

  const sourceMeta = SUPPORTED_LANGUAGES_CATALOG.find((l) => l.code === effectiveSourceLang);
  const targetMeta = SUPPORTED_LANGUAGES_CATALOG.find((l) => l.code === targetLangCode);
  const isSourceRtl =
    isRtlLanguageCode(effectiveSourceLang) || hasDominantRtlScript(extractedRawText);
  const sourceDisplayLabel =
    sourceLangCode === 'auto'
      ? effectiveSourceLang
        ? t('translatorFix.autoDetectWithLang', {
            lang: getLanguageDisplayName(effectiveSourceLang, i18n.language),
          })
        : t('translatorFix.autoDetect')
      : getLanguageDisplayName(sourceLangCode, i18n.language);
  const targetDisplayLabel = getLanguageDisplayName(targetLangCode, i18n.language);

  const translateDisabledReason: string | null = isExtracting
    ? t('translatorFix.disabledReasons.extracting')
    : !extractedRawText.trim()
      ? fileDetails
        ? t('translatorFix.disabledReasons.noTextTryOcr')
        : t('translatorFix.disabledReasons.importDocument')
      : !effectiveSourceLang || effectiveSourceLang === targetLangCode
        ? t('translatorFix.disabledReasons.sameLanguages')
        : null;

  return (
    <div className="max-w-6xl mx-auto space-y-4 pb-12">
      {/* Toast Feedback */}
      {feedbackNotice && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center justify-between shadow-sm animate-in fade-in duration-150 ${
            feedbackNotice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span>
            {feedbackNotice.type === 'success' ? '✅ ' : '⚠️ '}
            {feedbackNotice.text}
          </span>
          <button
            type="button"
            onClick={() => setFeedbackNotice(null)}
            className="text-xs font-bold opacity-70 hover:opacity-100 cursor-pointer"
          >
            ✖
          </button>
        </div>
      )}

      {/* Hidden File & Audio Inputs */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.docx,.pptx,.txt,.xlsx,.xls,.csv,image/*,audio/*,.mp3,.wav,.m4a,.ogg,.opus,.webm,.aac,.flac,.3gp"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFileChange(f);
          e.target.value = '';
        }}
        className="hidden"
      />
      <input
        ref={audioInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.m4a,.ogg,.opus,.webm,.aac,.flac,.3gp"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFileChange(f);
          e.target.value = '';
        }}
        className="hidden"
      />
      <input
        ref={multiPhotoInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          if (files.length > 0) {
            setScannerMode('photos');
            setScannerInitialFiles(files);
            setShowScannerModal(true);
          }
          e.target.value = '';
        }}
        className="hidden"
      />

      {/* Top Banner / Hero */}
      <div className="bg-gradient-to-r from-blue-700 via-indigo-700 to-indigo-900 rounded-3xl p-5 sm:p-6 text-white shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 text-[11px] font-bold uppercase tracking-wide">
            <span>🌐 Traduction Locale</span>
            <span>•</span>
            <span>100% Confidentiel</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black">Simplify Docs Translate</h1>
          <p className="text-xs sm:text-sm text-blue-100">
            Comparez le texte original et le document traduit avec lecture audio et exports sécurisés.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setShowHistoryModal(true)}
            className="px-3.5 py-2 rounded-2xl bg-white/20 hover:bg-white/30 backdrop-blur-xs text-xs font-extrabold flex items-center gap-1.5 cursor-pointer transition-all"
          >
            <span>🕒 Historique</span>
          </button>
          <button
            type="button"
            onClick={() => setShowPacksModal(true)}
            className="px-3.5 py-2 rounded-2xl bg-white/20 hover:bg-white/30 backdrop-blur-xs text-xs font-extrabold flex items-center gap-1.5 cursor-pointer transition-all"
          >
            <span>🌐 Installer une langue</span>
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-2xl bg-black/20 hover:bg-black/30 text-xs font-bold cursor-pointer"
            >
              Fermer
            </button>
          )}
        </div>
      </div>

      {/* Configuration & Document Source Card */}
      <div className="bg-white border border-slate-200 rounded-3xl p-4 sm:p-5 shadow-2xs space-y-4">
        <UserEngineModeSelector
          sourceLang={resolvedSourceForEngine}
          targetLang={targetLangCode}
          includeAsr={false}
          bidirectional={false}
        />
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
          {/* Source Document & Audio Selection (Compact Arrow Menu + Mic) */}
          <div className="md:col-span-5 flex items-center gap-2 flex-wrap">
            <div className="relative">
              <button
                type="button"
                disabled={isRecordingMic || isExtracting}
                onClick={() => setShowImportMenu((prev) => !prev)}
                className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white font-bold text-xs cursor-pointer flex items-center gap-1.5 shadow-2xs transition-all"
              >
                <span>📥 Importer</span>
                <span className="text-[10px]">▾</span>
              </button>

              {showImportMenu && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setShowImportMenu(false)}
                  />
                  <div className="absolute left-0 top-full mt-1.5 z-50 w-64 max-w-[calc(100vw-2rem)] bg-white rounded-2xl border border-slate-200 shadow-xl py-1.5 text-xs text-slate-800 animate-in fade-in zoom-in-95 duration-100">
                    <button
                      type="button"
                      onClick={() => {
                        setShowImportMenu(false);
                        fileInputRef.current?.click();
                      }}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-slate-50 flex items-center gap-2.5 font-bold cursor-pointer"
                    >
                      <span>📄</span>
                      <span>Importer un fichier (PDF, Word...)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowImportMenu(false);
                        multiPhotoInputRef.current?.click();
                      }}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-slate-50 flex items-center gap-2.5 font-bold cursor-pointer"
                    >
                      <span>🖼️</span>
                      <span>Importer plusieurs pages (photos)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowImportMenu(false);
                        setScannerInitialFiles([]);
                        setScannerMode('camera');
                        setShowScannerModal(true);
                      }}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-blue-50 text-blue-900 flex items-center gap-2.5 font-bold cursor-pointer"
                    >
                      <span>📷</span>
                      <span>Scanner un document (caméra)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowImportMenu(false);
                        audioInputRef.current?.click();
                      }}
                      disabled={isTranslating}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-slate-50 disabled:opacity-40 flex items-center gap-2.5 font-bold cursor-pointer"
                    >
                      <span>🎙️</span>
                      <span>Importer un audio</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowImportMenu(false);
                        setDirectTextDraft(extractedRawText || '');
                        setDirectTextTitleDraft(documentTitle || '');
                        setIsDirectTextMode(true);
                        setMobileActiveTab('source');
                      }}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-emerald-50 text-emerald-900 flex items-center gap-2.5 font-bold cursor-pointer"
                    >
                      <span>✍️</span>
                      <span>Saisir ou coller du texte</span>
                    </button>
                    <div className="border-t border-slate-100 my-1" />
                    <button
                      type="button"
                      onClick={() => {
                        setShowImportMenu(false);
                        if (onRequestOpenMyDocumentsPage) {
                          onRequestOpenMyDocumentsPage();
                        }
                      }}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-indigo-50 text-indigo-900 flex items-center gap-2.5 font-bold cursor-pointer"
                    >
                      <span>📁</span>
                      <span>Mes Docs Simplify</span>
                    </button>
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              disabled={isRecordingMic || isExtracting}
              onClick={() => {
                setDirectTextDraft(extractedRawText || '');
                setDirectTextTitleDraft(documentTitle || '');
                setIsDirectTextMode((prev) => !prev);
                setMobileActiveTab('source');
              }}
              className={`px-3.5 py-2 rounded-xl font-bold text-xs cursor-pointer flex items-center gap-1.5 transition-all ${
                isDirectTextMode
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm'
                  : 'bg-emerald-50 hover:bg-emerald-100 disabled:opacity-40 text-emerald-900 border border-emerald-200'
              }`}
              title="Saisir ou coller directement un texte à traduire"
            >
              <span>✍️</span>
              <span>Saisir / Coller</span>
            </button>

            <button
              type="button"
              onClick={handleToggleMicRecording}
              disabled={!isRecordingMic && (isExtracting || isTranslating)}
              className={`px-3.5 py-2 rounded-xl font-bold text-xs cursor-pointer flex items-center gap-1.5 transition-all ${
                isRecordingMic
                  ? 'bg-rose-600 hover:bg-rose-700 text-white animate-pulse shadow-sm'
                  : 'bg-rose-50 hover:bg-rose-100 disabled:opacity-40 text-rose-900 border border-rose-200'
              }`}
              title={
                isRecordingMic
                  ? 'Terminer l’enregistrement et traduire'
                  : 'Dicter directement au microphone'
              }
            >
              <span>{isRecordingMic ? '⏹️' : '🎤'}</span>
              <span>
                {isRecordingMic
                  ? `Terminer (${formatRecordingDuration(recordingSeconds)})`
                  : 'Parler'}
              </span>
            </button>

            {fileDetails && (
              <span className="text-xs font-extrabold text-slate-700 bg-slate-100 px-2.5 py-1.5 rounded-xl truncate max-w-[200px]">
                {fileDetails.format === 'AUDIO'
                  ? '🎙️ '
                  : fileDetails.format === 'SCAN'
                    ? '📷 '
                    : fileDetails.format === 'TEXTE'
                      ? '✍️ '
                      : '📄 '}
                {fileDetails.name}
              </span>
            )}
          </div>

          {/* Languages Selector */}
          <div className="md:col-span-7 flex flex-col items-start md:items-end gap-2">
            <div className="flex items-center gap-2 justify-start md:justify-end flex-wrap">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-slate-500">
                  {t('translatorFix.fromLabel')}
                </span>
                <select
                  aria-label={t('translatorFix.fromLabel')}
                  value={sourceLangCode}
                  onChange={(e) => handleSourceLangChange(e.target.value)}
                  className="px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-extrabold text-slate-900 cursor-pointer"
                >
                  <option value="auto">✨ {t('translatorFix.autoDetect')}</option>
                  {SUPPORTED_LANGUAGES_CATALOG.map((l) => (
                    <option key={`src-${l.code}`} value={l.code}>
                      {l.flag} {getLanguageDisplayName(l.code, i18n.language)}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={handleSwapLanguages}
                className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-black flex items-center justify-center cursor-pointer transition-colors"
                title={t('translatorFix.swapLanguages')}
                aria-label={t('translatorFix.swapLanguages')}
              >
                ⇄
              </button>

              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-slate-500">
                  {t('translatorFix.toLabel')}
                </span>
                <select
                  aria-label={t('translatorFix.toLabel')}
                  value={targetLangCode}
                  onChange={(e) => handleTargetLangChange(e.target.value)}
                  className="px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-extrabold text-slate-900 cursor-pointer"
                >
                  {SUPPORTED_LANGUAGES_CATALOG.map((l) => (
                    <option key={`tgt-${l.code}`} value={l.code}>
                      {l.flag} {getLanguageDisplayName(l.code, i18n.language)}
                    </option>
                  ))}
                </select>
              </div>

              {/* Main Action Button */}
              {isTranslating ? (
                <button
                  type="button"
                  onClick={() => {
                    pauseRef.current = true;
                  }}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-black text-xs cursor-pointer flex items-center gap-1.5"
                >
                  <span>⏸️ {t('translatorFix.pauseButton')}</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={Boolean(translateDisabledReason)}
                  title={translateDisabledReason || undefined}
                  onClick={runTranslation}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed text-white font-black text-xs cursor-pointer flex items-center gap-1.5 shadow-xs transition-all"
                >
                  <span>🚀</span>
                  <span>
                    {fullTranslatedText.trim().length > 0
                      ? t('translatorFix.retranslateButton')
                      : t('translatorFix.translateButton')}
                  </span>
                </button>
              )}
            </div>

            {/* Clear reason whenever Translate button is disabled + optional OCR retry action */}
            {!isTranslating && translateDisabledReason && (
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-slate-600">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200">
                  <span aria-hidden="true">ℹ️</span>
                  <span>{translateDisabledReason}</span>
                </span>
                {fileDetails && !extractedRawText.trim() && canRetryWithOcr && !isExtracting && (
                  <button
                    type="button"
                    onClick={() => void handleRetryWithOcr()}
                    className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer inline-flex items-center gap-1 transition-colors"
                  >
                    <span aria-hidden="true">🔍</span>
                    <span>{t('translatorFix.tryOcrButton')}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Non-intrusive detected language suggestion (NEVER overwrites manual user choice) */}
        {detectedSuggestion && sourceLangCode !== 'auto' && (
          <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-amber-950">
            <span className="flex items-center gap-1.5">
              <span aria-hidden="true">🔍</span>
              <span>
                {t('translatorFix.detectedSuggestion', {
                  lang: getLanguageDisplayName(detectedSuggestion.code, i18n.language),
                })}
              </span>
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleApplyDetectedSuggestion}
                className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-extrabold cursor-pointer transition-colors"
              >
                {t('translatorFix.applySuggestion')}
              </button>
              <button
                type="button"
                onClick={() => setDetectedSuggestion(null)}
                className="px-2 py-1 rounded-lg bg-white hover:bg-amber-100 border border-amber-300 text-amber-900 text-[11px] font-bold cursor-pointer transition-colors"
                aria-label={t('translatorFix.dismissSuggestion')}
              >
                ✖
              </button>
            </div>
          </div>
        )}

        {/* Discreet Real Status Message */}
        {(isExtracting || isTranslating || translationStatus) && (
          <div className="pt-2 border-t border-slate-100 flex items-center gap-2 text-xs font-bold text-slate-700">
            {(isExtracting || isTranslating) && (
              <span className="inline-block animate-spin text-sm">⏳</span>
            )}
            <span>
              {isExtracting
                ? extractionStatus || 'Analyse du document en cours...'
                : translationStatus}
            </span>
          </div>
        )}
      </div>

      {/* UNIFIED COMPACT ACTION BAR (Single elegant bar replacing heavy dual toolbars) */}
      <div className="bg-white border border-slate-200 rounded-2xl p-2.5 sm:p-3 flex flex-wrap items-center justify-between gap-2 shadow-2xs">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
          {isTranslatedReady ? (
            <span className="text-emerald-700 font-extrabold flex items-center gap-1.5">
              <span>✅ Traduction prête</span>
              <span className="text-slate-400 font-normal">({fullTranslatedText.length} car.)</span>
            </span>
          ) : isTranslating ? (
            <span className="text-blue-700 font-extrabold flex items-center gap-1.5 animate-pulse">
              <span>⏳ Traduction en cours...</span>
            </span>
          ) : (
            <span className="text-slate-500 font-medium">
              {extractedRawText.trim()
                ? t('translatorFix.readyToTranslate')
                : fileDetails
                  ? t('translatorFix.noTextDetectedStatus')
                  : t('translatorFix.waitingDocument')}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 relative flex-wrap">
          {/* Discreet Search Input */}
          {extractedRawText.trim() && (
            <div className="relative flex items-center">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="🔍 Rechercher..."
                className="w-32 sm:w-44 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-800 focus:outline-none focus:border-indigo-500 focus:bg-white transition-all"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 text-[10px] text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  ✖
                </button>
              )}
            </div>
          )}

          {/* Dedicated Voice Destinations (Basic 5, Pro Voices, Direct Cloning) */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => openVoiceDestination('basic', isTranslatedReady ? 'target' : 'source')}
              className={`px-2.5 py-1.5 rounded-xl border text-xs font-extrabold cursor-pointer flex items-center gap-1 transition-colors ${
                !selectedVoiceMeta || selectedVoiceMeta.category === 'basic'
                  ? 'bg-emerald-50 hover:bg-emerald-100 border-emerald-300 text-emerald-900'
                  : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-700'
              }`}
              title="Voir et choisir parmi les 5 voix basiques gratuites (0 crédit)"
            >
              <span>🆓</span>
              <span>Voix basiques (5)</span>
            </button>

            <button
              type="button"
              onClick={() => openVoiceDestination('professional', isTranslatedReady ? 'target' : 'source')}
              className={`px-2.5 py-1.5 rounded-xl border text-xs font-extrabold cursor-pointer flex items-center gap-1 transition-colors ${
                selectedVoiceMeta?.category === 'professional'
                  ? 'bg-indigo-600 text-white border-indigo-700'
                  : 'bg-indigo-50 hover:bg-indigo-100 border-indigo-200 text-indigo-900'
              }`}
              title="Voir toutes les voix professionnelles multilingues par catégorie"
            >
              <span>💎</span>
              <span>Voix pro</span>
            </button>

            <button
              type="button"
              onClick={() => setShowVoiceCloningModal(true)}
              className={`px-2.5 py-1.5 rounded-xl border text-xs font-extrabold cursor-pointer flex items-center gap-1 transition-colors ${
                selectedVoiceMeta?.category === 'cloned'
                  ? 'bg-purple-600 text-white border-purple-700'
                  : 'bg-purple-50 hover:bg-purple-100 border-purple-200 text-purple-900'
              }`}
              title="Aller directement au studio de clonage de votre propre voix"
            >
              <span>🎙️</span>
              <span>Cloner ma voix</span>
            </button>

            {selectedVoiceMeta && (
              <span className="hidden xl:inline-flex items-center px-2 py-1 rounded-lg bg-slate-100 text-[11px] font-bold text-slate-700">
                Active : {selectedVoiceMeta.name.split('—')[0].trim()}
              </span>
            )}
          </div>

          {/* Audio Button */}
          {!isPlayingAudio ? (
            <button
              type="button"
              disabled={!extractedRawText.trim()}
              onClick={() => handleStartAudio(isTranslatedReady ? 'target' : 'source')}
              className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-800 text-xs font-bold cursor-pointer flex items-center gap-1.5 transition-colors"
              title={isTranslatedReady ? "Écouter la traduction" : "Écouter l'original"}
            >
              <span>🔊</span>
              <span>Écouter</span>
            </button>
          ) : (
            <div className="flex items-center gap-1 bg-indigo-50 border border-indigo-200 rounded-xl p-1">
              {isAudioPaused ? (
                <button
                  type="button"
                  onClick={handleResumeAudio}
                  className="px-2 py-0.5 rounded-lg bg-emerald-600 text-white text-[11px] font-bold cursor-pointer"
                >
                  ▶️
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handlePauseAudio}
                  className="px-2 py-0.5 rounded-lg bg-amber-500 text-white text-[11px] font-bold cursor-pointer"
                >
                  ⏸️
                </button>
              )}
              <button
                type="button"
                onClick={handleStopAudio}
                className="px-2 py-0.5 rounded-lg bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
              >
                ⏹️
              </button>
            </div>
          )}

          {/* Save to My Documents Button */}
          <button
            type="button"
            disabled={!isTranslatedReady || isSavingToMyDocs}
            onClick={handleSaveToMyDocuments}
            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-extrabold cursor-pointer flex items-center gap-1.5 shadow-2xs transition-all"
            title="Enregistrer dans Mes Docs Simplify"
          >
            <span>💾</span>
            <span>{isSavingToMyDocs ? '...' : 'Enregistrer'}</span>
          </button>

          {/* Dropdown Export Menu (Works for both Original and Translated documents) */}
          <div ref={exportMenuWrapperRef} className="relative flex items-center gap-1.5">
            <button
              type="button"
              disabled={!canExportAny || isExportingAudio}
              onClick={() => {
                if (!showExportMenu) {
                  if (!isTranslatedReady && hasSourceText) {
                    setExportScope('source');
                  } else if (isTranslatedReady) {
                    setExportScope('translated');
                  }
                  if (exportMenuWrapperRef.current) {
                    const rect = exportMenuWrapperRef.current.getBoundingClientRect();
                    const vw = window.innerWidth;
                    const vh = window.innerHeight;
                    const menuW = Math.min(284, Math.max(230, vw - 24));
                    const left = Math.max(12, Math.min(rect.right - menuW, vw - menuW - 12));
                    const estimatedMenuH = 380;
                    const top =
                      rect.bottom + 8 + estimatedMenuH <= vh - 12
                        ? rect.bottom + 8
                        : Math.max(12, Math.min(rect.bottom + 8, vh - estimatedMenuH - 12));
                    setExportMenuPos({ top, left, width: menuW });
                  }
                }
                setShowExportMenu(!showExportMenu);
              }}
              className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-extrabold cursor-pointer flex items-center gap-1.5 shadow-2xs transition-all"
            >
              <span>
                {isExportingAudio
                  ? `⏳ Audio ${exportAudioPercent > 0 ? `${exportAudioPercent}%` : '...'}${exportAudioEtaLabel ? ` (${exportAudioEtaLabel})` : ''}`
                  : '📥 Exporter'}
              </span>
              {!isExportingAudio && <span className="text-[10px]">▾</span>}
            </button>

            {isExportingAudio && (
              <button
                type="button"
                onClick={handleCancelExportAudio}
                className="px-2.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold cursor-pointer flex items-center gap-1 shadow-2xs transition-colors"
                title="Annuler la génération audio en cours"
              >
                <span>✕</span>
                <span>Annuler</span>
              </button>
            )}

            {showExportMenu && canExportAny && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setShowExportMenu(false)}
                />
                <div
                  style={
                    exportMenuPos
                      ? {
                          top: `${exportMenuPos.top}px`,
                          left: `${exportMenuPos.left}px`,
                          width: `${exportMenuPos.width}px`,
                        }
                      : undefined
                  }
                  className="fixed z-50 max-h-[82vh] overflow-y-auto bg-white rounded-2xl border border-slate-200 shadow-2xl py-1.5 text-xs text-slate-800 animate-in fade-in zoom-in-95 duration-100"
                >
                  {hasSourceText && isTranslatedReady ? (
                    <div className="px-2.5 pb-1.5 mb-1 border-b border-slate-100">
                      <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100">
                        <button
                          type="button"
                          onClick={() => setExportScope('source')}
                          className={`py-1.5 px-2 rounded-lg text-[11px] font-extrabold cursor-pointer transition-colors ${
                            activeExportScope === 'source'
                              ? 'bg-white text-slate-900 shadow-2xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          📄 Original
                        </button>
                        <button
                          type="button"
                          onClick={() => setExportScope('translated')}
                          className={`py-1.5 px-2 rounded-lg text-[11px] font-extrabold cursor-pointer transition-colors ${
                            activeExportScope === 'translated'
                              ? 'bg-white text-blue-700 shadow-2xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          🌍 Traduit
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="px-3.5 py-1.5 mb-1 border-b border-slate-100 text-[11px] font-extrabold text-slate-500">
                      {activeExportScope === 'source'
                        ? '📄 Document original'
                        : '🌍 Document traduit'}
                    </div>
                  )}

                  {/* Delivery mode: Direct Download vs Shareable Download Link */}
                  <div className="px-2.5 pb-1.5 mb-1 border-b border-slate-100">
                    <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100">
                      <button
                        type="button"
                        onClick={() => setExportDeliveryMode('download')}
                        className={`py-1.5 px-2 rounded-lg text-[11px] font-extrabold cursor-pointer transition-colors ${
                          exportDeliveryMode === 'download'
                            ? 'bg-white text-slate-900 shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        ⬇️ Télécharger
                      </button>
                      <button
                        type="button"
                        onClick={() => setExportDeliveryMode('link')}
                        className={`py-1.5 px-2 rounded-lg text-[11px] font-extrabold cursor-pointer transition-colors ${
                          exportDeliveryMode === 'link'
                            ? 'bg-blue-600 text-white shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        🔗 Lien direct
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setShowExportMenu(false);
                      openDownloadPageConfig('pdf', activeExportScope);
                    }}
                    className="w-full text-left px-3.5 py-2 hover:bg-slate-50 flex items-center gap-2 font-bold cursor-pointer"
                  >
                    <span>{exportDeliveryMode === 'link' ? '🔗' : '📕'}</span>
                    <span>
                      {exportDeliveryMode === 'link'
                        ? 'Lien PDF (.pdf)'
                        : 'Télécharger PDF (.pdf)'}
                    </span>
                  </button>
                  {isTranslatedReady && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowExportMenu(false);
                        openDownloadPageConfig('bilingual-pdf', 'translated');
                      }}
                      className="w-full text-left px-3.5 py-2 hover:bg-slate-50 flex items-center gap-2 font-bold cursor-pointer"
                    >
                      <span>{exportDeliveryMode === 'link' ? '🔗' : '📑'}</span>
                      <span>
                        {exportDeliveryMode === 'link'
                          ? 'Lien PDF bilingue'
                          : 'Télécharger PDF bilingue'}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setShowExportMenu(false);
                      openDownloadPageConfig('docx', activeExportScope);
                    }}
                    className="w-full text-left px-3.5 py-2 hover:bg-slate-50 flex items-center gap-2 font-bold cursor-pointer"
                  >
                    <span>{exportDeliveryMode === 'link' ? '🔗' : '📘'}</span>
                    <span>
                      {exportDeliveryMode === 'link'
                        ? 'Lien Word (.docx)'
                        : 'Télécharger Word (.docx)'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowExportMenu(false);
                      handleExportFullTxt(activeExportScope, exportDeliveryMode === 'link');
                    }}
                    className="w-full text-left px-3.5 py-2 hover:bg-slate-50 flex items-center gap-2 font-bold cursor-pointer"
                  >
                    <span>{exportDeliveryMode === 'link' ? '🔗' : '📄'}</span>
                    <span>
                      {exportDeliveryMode === 'link'
                        ? 'Lien Texte (.txt)'
                        : 'Télécharger Texte (.txt)'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={isExportingAudio}
                    onClick={() => {
                      setShowExportMenu(false);
                      handleExportAudioWav(activeExportScope, exportDeliveryMode === 'link');
                    }}
                    className="w-full text-left px-3.5 py-2 hover:bg-slate-50 disabled:opacity-50 flex items-center gap-2 font-bold cursor-pointer"
                  >
                    <span>
                      {isExportingAudio ? '⏳' : exportDeliveryMode === 'link' ? '🔗' : '🔊'}
                    </span>
                    <span>
                      {isExportingAudio
                        ? `Génération audio ${exportAudioPercent > 0 ? `${exportAudioPercent}%` : '...'}`
                        : exportDeliveryMode === 'link'
                          ? 'Lien Audio complet (.mp3)'
                          : 'Télécharger Audio complet'}
                    </span>
                  </button>
                  <div className="border-t border-slate-100 my-1" />
                  <button
                    type="button"
                    onClick={() => {
                      setShowExportMenu(false);
                      handleCopyFullText(activeExportScope);
                    }}
                    className="w-full text-left px-3.5 py-2 hover:bg-slate-50 flex items-center gap-2 font-bold cursor-pointer"
                  >
                    <span>📋</span>
                    <span>Copier le texte</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowExportMenu(false);
                      handleOpenInEditor(activeExportScope);
                    }}
                    className="w-full text-left px-3.5 py-2 hover:bg-blue-50 text-blue-700 flex items-center gap-2 font-bold cursor-pointer"
                  >
                    <span>✏️</span>
                    <span>Ouvrir dans l’éditeur</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* MOBILE TABS SWITCHER (Visible ONLY on small screens) */}
      <div className="flex md:hidden items-center p-1 bg-slate-100 rounded-2xl gap-1">
        <button
          type="button"
          onClick={() => setMobileActiveTab('source')}
          className={`flex-1 py-2 text-xs font-bold rounded-xl cursor-pointer transition-colors ${
            mobileActiveTab === 'source'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          📄 Original ({sourceMeta?.flag || '✨'})
        </button>
        <button
          type="button"
          onClick={() => setMobileActiveTab('translated')}
          className={`flex-1 py-2 text-xs font-bold rounded-xl cursor-pointer transition-colors ${
            mobileActiveTab === 'translated'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          🌐 Traduction ({targetMeta?.flag || ''})
        </button>
      </div>

      {/* MAIN BIPARTITE CONTENT: TEXTE ORIGINAL & TEXTE TRADUIT */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* PANEL A: TEXTE ORIGINAL */}
        <div
          className={`bg-white border border-slate-200 rounded-3xl p-5 shadow-2xs flex flex-col h-[650px] ${
            mobileActiveTab === 'translated' ? 'hidden md:flex' : 'flex'
          }`}
        >
          {/* Panel Header */}
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-3">
            <div className="flex items-center gap-2">
              <span className="text-base">📄</span>
              <h2 className="text-xs sm:text-sm font-extrabold text-slate-900 uppercase tracking-wide">
                Texte original
              </h2>
              <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-black">
                {sourceDisplayLabel}
              </span>
              {isSourceRtl && (
                <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[9px] font-bold">
                  RTL
                </span>
              )}
            </div>
            {extractedRawText.trim() && (
              <span className="text-[11px] text-slate-400 font-medium">
                {detectedSourcePages} page(s) • {extractedRawText.length} car.
              </span>
            )}
          </div>

          {/* Optional Audio Player if an audio file was imported */}
          {importedAudioUrl && (
            <div className="mb-3 p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-bold text-slate-700">🎙️ Audio source</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isDownloadingSourceAudio}
                    onClick={handleDownloadSourceAudio}
                    className="px-2.5 py-1 rounded-xl bg-white hover:bg-slate-100 disabled:opacity-40 text-slate-800 border border-slate-200 text-[11px] font-bold cursor-pointer transition-colors flex items-center gap-1"
                    title="Télécharger l'audio source"
                  >
                    <span>{isDownloadingSourceAudio ? '⏳' : '⬇️'}</span>
                    <span>Télécharger</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleRemoveImportedAudio}
                    className="px-2.5 py-1 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold cursor-pointer transition-colors flex items-center gap-1"
                    title="Supprimer cet audio"
                  >
                    <span>🗑️</span>
                    <span>Supprimer</span>
                  </button>
                </div>
              </div>
              <audio controls src={importedAudioUrl} className="h-9 w-full" />
              {audioTranscriptionError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-[11px] font-semibold flex flex-wrap items-center justify-between gap-2">
                  <span>⚠️ {audioTranscriptionError}</span>
                  {importedAudioFileRef.current && (
                    <button
                      type="button"
                      onClick={() => {
                        if (importedAudioFileRef.current) {
                          handleFileChange(importedAudioFileRef.current);
                        }
                      }}
                      className="px-2.5 py-1 rounded-lg bg-white hover:bg-rose-100 border border-rose-300 text-rose-900 font-bold cursor-pointer shrink-0"
                    >
                      🔄 Réessayer
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Live Speech Dictation Action Bar (when spoken directly via Parler) */}
          {!importedAudioUrl && isVoiceSource && (isRecordingMic || extractedRawText.trim()) && (
            <div className="mb-3 p-2.5 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <span>{isRecordingMic ? '🔴' : '🎙️'}</span>
                <span>
                  {isRecordingMic
                    ? `Écoute en direct (${formatRecordingDuration(recordingSeconds)})`
                    : 'Dictée vocale'}
                </span>
              </span>
              {!isRecordingMic && extractedRawText.trim() && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleStartAudio('source')}
                    className="px-2.5 py-1 rounded-xl bg-white hover:bg-slate-100 text-slate-800 border border-slate-200 text-[11px] font-bold cursor-pointer flex items-center gap-1"
                  >
                    <span>🔊</span>
                    <span>Écouter</span>
                  </button>
                  <button
                    type="button"
                    disabled={isDownloadingSourceAudio}
                    onClick={handleDownloadSourceAudio}
                    className="px-2.5 py-1 rounded-xl bg-white hover:bg-slate-100 disabled:opacity-40 text-slate-800 border border-slate-200 text-[11px] font-bold cursor-pointer flex items-center gap-1"
                    title="Télécharger l'audio de votre dictée"
                  >
                    <span>{isDownloadingSourceAudio ? '⏳' : '⬇️'}</span>
                    <span>Télécharger</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleRemoveImportedAudio}
                    className="px-2.5 py-1 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold cursor-pointer flex items-center gap-1"
                  >
                    <span>🗑️</span>
                    <span>Supprimer</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Original Document Audio Bar (for all imported documents: PDF, Word, TXT, Scan, etc.) */}
          {!importedAudioUrl && !isVoiceSource && extractedRawText.trim() && (
            <div className="mb-3 p-2.5 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <span>🎧</span>
                  <span>Audio original</span>
                </span>
                <button
                  type="button"
                  onClick={() => openVoiceDestination('basic', 'source')}
                  className="px-2 py-0.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 text-[10px] font-extrabold cursor-pointer"
                  title="Lister les 5 voix basiques gratuites"
                >
                  🆓 Basiques (5)
                </button>
                <button
                  type="button"
                  onClick={() => openVoiceDestination('professional', 'source')}
                  className="px-2 py-0.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border border-indigo-200 text-[10px] font-extrabold cursor-pointer"
                  title="Lister les voix professionnelles"
                >
                  💎 Pro
                </button>
                <button
                  type="button"
                  onClick={() => setShowVoiceCloningModal(true)}
                  className="px-2 py-0.5 rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-900 border border-purple-200 text-[10px] font-extrabold cursor-pointer"
                  title="Cloner ma voix"
                >
                  🎙️ Cloner
                </button>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {isPlayingAudio && playingMode === 'source' ? (
                  <>
                    <button
                      type="button"
                      onClick={isAudioPaused ? handleResumeAudio : handlePauseAudio}
                      className="px-2.5 py-1 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold cursor-pointer flex items-center gap-1"
                    >
                      <span>{isAudioPaused ? '▶️' : '⏸️'}</span>
                      <span>{isAudioPaused ? 'Reprendre' : 'Pause'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleStopAudio}
                      className="px-2.5 py-1 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold cursor-pointer flex items-center gap-1"
                    >
                      <span>⏹️</span>
                      <span>Stop</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleStartAudio('source')}
                    className="px-2.5 py-1 rounded-xl bg-white hover:bg-slate-100 text-slate-800 border border-slate-200 text-[11px] font-bold cursor-pointer flex items-center gap-1"
                    title="Écouter le document original"
                  >
                    <span>🔊</span>
                    <span>Écouter</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={isDownloadingSourceAudio}
                  onClick={handleDownloadSourceAudio}
                  className="px-2.5 py-1 rounded-xl bg-white hover:bg-slate-100 disabled:opacity-40 text-slate-800 border border-slate-200 text-[11px] font-bold cursor-pointer flex items-center gap-1"
                  title="Télécharger l'audio du document original"
                >
                  <span>{isDownloadingSourceAudio ? '⏳' : '⬇️'}</span>
                  <span>
                    {isDownloadingSourceAudio
                      ? `Audio ${sourceAudioPercent > 0 ? `${sourceAudioPercent}%` : '...'}${sourceAudioEtaLabel ? ` (${sourceAudioEtaLabel})` : ''}`
                      : 'Télécharger audio'}
                  </span>
                </button>
                {isDownloadingSourceAudio && (
                  <button
                    type="button"
                    onClick={handleCancelSourceAudio}
                    className="px-2 py-1 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold cursor-pointer flex items-center gap-1"
                    title="Annuler le téléchargement audio"
                  >
                    <span>✕</span>
                    <span>Annuler</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Panel Body */}
          <div
            ref={sourceScrollRef}
            onScroll={() => handleSynchronizedScroll('source')}
            dir={isSourceRtl ? 'rtl' : 'ltr'}
            className={`flex-1 overflow-y-auto pr-2 text-xs sm:text-sm text-slate-800 leading-relaxed font-sans select-text whitespace-pre-wrap ${
              isSourceRtl ? 'text-right font-arabic' : 'text-left'
            }`}
          >
            {isDirectTextMode ? (
              <div className="h-full flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2 bg-emerald-50/70 border border-emerald-200 rounded-2xl p-2.5">
                  <input
                    type="text"
                    value={directTextTitleDraft}
                    onChange={(e) => setDirectTextTitleDraft(e.target.value)}
                    placeholder="Titre du texte (optionnel)..."
                    className="flex-1 min-w-[160px] px-3 py-1.5 rounded-xl border border-emerald-200 bg-white text-xs font-bold text-slate-800 focus:outline-none focus:border-emerald-500"
                  />
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const clip = await navigator.clipboard.readText();
                          if (clip) {
                            setDirectTextDraft((prev) => (prev ? `${prev}\n${clip}` : clip));
                            showToast('success', 'Texte collé depuis le presse-papiers.');
                          }
                        } catch {
                          showToast('error', 'Utilisez Ctrl+V ou maintenez appuyé dans la zone pour coller.');
                        }
                      }}
                      className="px-2.5 py-1.5 rounded-xl bg-white hover:bg-emerald-100 border border-emerald-200 text-emerald-900 text-[11px] font-bold cursor-pointer"
                    >
                      📋 Coller
                    </button>
                    {directTextDraft && (
                      <button
                        type="button"
                        onClick={() => setDirectTextDraft('')}
                        className="px-2.5 py-1.5 rounded-xl bg-white hover:bg-rose-50 border border-slate-200 text-rose-700 text-[11px] font-bold cursor-pointer"
                      >
                        🗑️ Effacer
                      </button>
                    )}
                    {extractedRawText.trim() && (
                      <button
                        type="button"
                        onClick={() => setIsDirectTextMode(false)}
                        className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
                      >
                        ✖ Annuler
                      </button>
                    )}
                  </div>
                </div>
                <textarea
                  value={directTextDraft}
                  onChange={(e) => setDirectTextDraft(e.target.value)}
                  placeholder="Écrivez ou collez votre texte ici (Français, Anglais, Hausa, Yoruba, Arabe, Espagnol, etc.)..."
                  className="flex-1 w-full p-3.5 rounded-2xl border border-slate-300 bg-slate-50/50 focus:bg-white text-xs sm:text-sm text-slate-900 leading-relaxed resize-none focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] text-slate-500 font-semibold">
                    {directTextDraft.trim().length} caractères
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={!directTextDraft.trim() || isTranslating}
                      onClick={() => void handleApplyDirectTextAndTranslate(false)}
                      className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-800 text-xs font-bold cursor-pointer"
                    >
                      💾 Enregistrer le texte
                    </button>
                    <button
                      type="button"
                      disabled={!directTextDraft.trim() || isTranslating}
                      onClick={() => void handleApplyDirectTextAndTranslate(true)}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-extrabold cursor-pointer flex items-center gap-1.5 shadow-sm"
                    >
                      <span>🚀</span>
                      <span>Traduire ce texte</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : extractedRawText.trim() || liveMicInterimText ? (
              <>
                {renderHighlightedText(extractedRawText)}
                {liveMicInterimText && (
                  <span className="text-blue-600 italic">
                    {extractedRawText.trim() ? ' ' : ''}
                    {liveMicInterimText}
                  </span>
                )}
              </>
            ) : isRecordingMic ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-6 text-rose-700 space-y-2">
                <span className="text-3xl animate-pulse">🎤</span>
                <p className="text-xs font-bold">
                  Parlez maintenant — vos mots s'affichent ici en direct...
                </p>
              </div>
            ) : importedAudioUrl ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-6 text-slate-500 space-y-2">
                <span className="text-2xl">{isExtracting ? '⏳' : '🎙️'}</span>
                <p className="text-xs font-semibold">
                  {isExtracting
                    ? extractionStatus || 'Transcription de l’audio en cours...'
                    : 'Aucune transcription disponible pour cet audio.'}
                </p>
              </div>
            ) : fileDetails && !isExtracting ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-8 text-slate-500 space-y-3">
                <span className="text-3xl">📄</span>
                <p className="text-xs font-bold text-slate-700">
                  {t('translatorFix.disabledReasons.noTextTryOcr')}
                </p>
                {canRetryWithOcr && (
                  <button
                    type="button"
                    onClick={() => void handleRetryWithOcr()}
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold cursor-pointer inline-flex items-center gap-1.5 shadow-xs transition-colors"
                  >
                    <span>🔍</span>
                    <span>{t('translatorFix.tryOcrButton')}</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-center p-8 text-slate-400 space-y-3">
                <span className="text-3xl">📥</span>
                <p className="text-xs font-semibold text-slate-600">
                  Aucun document, texte ou audio importé pour l'instant.
                </p>
                <p className="text-[11px]">
                  Importez un fichier, dictez au micro ou saisissez directement votre texte :
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setDirectTextDraft('');
                    setDirectTextTitleDraft('');
                    setIsDirectTextMode(true);
                  }}
                  className="mt-1 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer inline-flex items-center gap-1.5 shadow-xs transition-all"
                >
                  <span>✍️</span>
                  <span>Saisir ou coller du texte maintenant</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* PANEL B: TEXTE TRADUIT */}
        <div
          className={`bg-white border border-slate-200 rounded-3xl p-5 shadow-2xs flex flex-col h-[650px] ${
            mobileActiveTab === 'source' ? 'hidden md:flex' : 'flex'
          }`}
        >
          {/* Panel Header */}
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-3 flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <span className="text-base">🌐</span>
              <h2 className="text-xs sm:text-sm font-extrabold text-slate-900 uppercase tracking-wide">
                Texte traduit
              </h2>
              <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-900 text-[10px] font-black">
                {targetDisplayLabel}
              </span>
              {isRtlLanguageCode(targetLangCode) && (
                <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[9px] font-bold">
                  RTL
                </span>
              )}
            </div>

            {isTranslating && (
              <span className="text-[11px] text-blue-700 font-extrabold flex items-center gap-1">
                <span className="inline-block animate-spin">⏳</span>
                <span>En cours...</span>
              </span>
            )}
          </div>

          {/* Translated Document Audio Bar (Dedicated Basic, Pro & Clone destinations + Audio Controls) */}
          {fullTranslatedText.trim() && (
            <div className="mb-3 space-y-2">
              <div className="p-2.5 rounded-2xl bg-indigo-50/70 border border-indigo-200/80 flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-xs font-bold text-indigo-950 flex items-center gap-1">
                    <span>🎧</span>
                    <span>Audio traduit</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => openVoiceDestination('basic', 'target')}
                    className="px-2 py-0.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 text-[10px] font-extrabold cursor-pointer"
                    title="Afficher les 5 voix basiques gratuites"
                  >
                    🆓 Basiques (5)
                  </button>
                  <button
                    type="button"
                    onClick={() => openVoiceDestination('professional', 'target', targetLangCode)}
                    className="px-2 py-0.5 rounded-lg bg-white hover:bg-indigo-100 text-indigo-900 border border-indigo-200 text-[10px] font-extrabold cursor-pointer"
                    title="Afficher les voix professionnelles"
                  >
                    💎 Pro
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowVoiceCloningModal(true)}
                    className="px-2 py-0.5 rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-900 border border-purple-200 text-[10px] font-extrabold cursor-pointer"
                    title="Ouvrir directement le clonage vocal"
                  >
                    🎙️ Cloner
                  </button>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {isPlayingAudio && playingMode === 'target' ? (
                    <>
                      <button
                        type="button"
                        onClick={isAudioPaused ? handleResumeAudio : handlePauseAudio}
                        className="px-2.5 py-1 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold cursor-pointer flex items-center gap-1"
                      >
                        <span>{isAudioPaused ? '▶️' : '⏸️'}</span>
                        <span>{isAudioPaused ? 'Reprendre' : 'Pause'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleStopAudio}
                        className="px-2.5 py-1 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold cursor-pointer flex items-center gap-1"
                      >
                        <span>⏹️</span>
                        <span>Stop</span>
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleStartAudio('target')}
                      className="px-2.5 py-1 rounded-xl bg-white hover:bg-indigo-100 text-indigo-950 border border-indigo-200 text-[11px] font-bold cursor-pointer flex items-center gap-1"
                      title="Écouter le document traduit avec la voix sélectionnée"
                    >
                      <span>🔊</span>
                      <span>Écouter</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isExportingAudio}
                    onClick={() => void handleExportAudioWav('translated', false)}
                    className="px-2.5 py-1 rounded-xl bg-white hover:bg-indigo-100 disabled:opacity-40 text-indigo-950 border border-indigo-200 text-[11px] font-bold cursor-pointer flex items-center gap-1"
                    title="Télécharger l'audio du document traduit (.mp3)"
                  >
                    <span>{isExportingAudio ? '⏳' : '⬇️'}</span>
                    <span>
                      {isExportingAudio
                        ? `Audio ${exportAudioPercent > 0 ? `${exportAudioPercent}%` : '...'}`
                        : 'Télécharger audio'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={isTranslating || isManualRecycling}
                    onClick={() => void handleManualRecycleTranslation()}
                    className="px-2.5 py-1 rounded-xl bg-white hover:bg-emerald-50 disabled:opacity-40 text-emerald-800 border border-emerald-200 text-[11px] font-bold cursor-pointer flex items-center gap-1"
                    title="Scanner et corriger automatiquement les passages non traduits ou mal traduits"
                  >
                    <span>{isManualRecycling ? '⏳' : '♻️'}</span>
                    <span>{isManualRecycling ? 'Recyclage...' : 'Recycler la traduction'}</span>
                  </button>
                </div>
              </div>

              {audioVoiceWarning && (
                <div className="p-2.5 rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 text-[11px] font-semibold flex flex-wrap items-center justify-between gap-2">
                  <span className="flex-1 min-w-[200px]">⚠️ {audioVoiceWarning.message}</span>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {audioVoiceWarning.needsConfirmPaid && (
                      <button
                        type="button"
                        onClick={() => {
                          userConfirmedPaidVoiceRef.current = true;
                          const retryMode = audioVoiceWarning.pendingMode || 'target';
                          setAudioVoiceWarning(null);
                          handleStartAudio(retryMode);
                        }}
                        className="px-2.5 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold cursor-pointer"
                      >
                        ✅ Confirmer et écouter
                      </button>
                    )}
                    {audioVoiceWarning.needsProVoice && (
                      <button
                        type="button"
                        onClick={() =>
                          openVoiceDestination(
                            'professional',
                            'target',
                            audioVoiceWarning.targetLang || targetLangCode
                          )
                        }
                        className="px-2.5 py-1 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-extrabold cursor-pointer"
                      >
                        💎 Choisir une voix pro ({(audioVoiceWarning.targetLang || targetLangCode).toUpperCase()})
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Panel Body */}
          <div
            ref={translatedScrollRef}
            onScroll={() => handleSynchronizedScroll('translated')}
            dir={isRtlLanguageCode(targetLangCode) ? 'rtl' : 'ltr'}
            className={`flex-1 overflow-y-auto pr-2 text-xs sm:text-sm text-slate-900 leading-relaxed font-sans select-text whitespace-pre-wrap ${
              isRtlLanguageCode(targetLangCode) ? 'text-right font-arabic' : 'text-left'
            }`}
          >
            {fullTranslatedText.trim() ? (
              renderHighlightedText(fullTranslatedText)
            ) : isTranslating ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-8 text-blue-900 space-y-3">
                <span className="text-3xl animate-spin">⏳</span>
                <p className="text-xs font-bold">
                  {translationStatus || 'Traduction du document en cours...'}
                </p>
                <p className="text-[11px] text-slate-500 max-w-xs">
                  Le texte traduit s'affichera directement ici au fur et à mesure.
                </p>
              </div>
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-center p-8 text-slate-400 space-y-2">
                <span className="text-3xl">🌐</span>
                <p className="text-xs font-semibold">
                  La traduction s'affichera ici.
                </p>
                <p className="text-[11px]">
                  Cliquez sur « 🚀 Traduire le document » ci-dessus pour lancer la traduction.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Language Packs Modal */}
      <TranslationPacksModal
        isOpen={showPacksModal}
        onClose={() => setShowPacksModal(false)}
        onPacksUpdated={(updated) => setInstalledPacks(updated)}
      />

      {/* Translation & Audio History Modal */}
      {showHistoryModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="text-lg">🕒</span>
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                  Historique des documents & audios
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowHistoryModal(false)}
                className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                ✖ Fermer
              </button>
            </div>
            <div className="p-4 sm:p-5 overflow-y-auto">
              <TranslationHistoryPanel
                currentUser={currentUser}
                compact
                onSelectHistoryItem={(historyId, targetLang) => {
                  setShowHistoryModal(false);
                  loadHistoryItemIntoTranslator(historyId, targetLang);
                }}
              />
            </div>
          </div>
        </div>
      )}
      {/* Multi-Page Camera Scanner & Photo Selector Modal */}
      <MultiPageScannerModal
        isOpen={showScannerModal}
        initialMode={scannerMode}
        initialFiles={scannerInitialFiles}
        onClose={() => {
          setShowScannerModal(false);
          setScannerInitialFiles([]);
        }}
        onConfirmPages={handleConfirmScannedPages}
      />

      {/* Download Target Page Count Configuration Modal */}
      {downloadConfigModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          onClick={() => setDownloadConfigModal(null)}
        >
          <div
            className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-md max-h-[86dvh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="shrink-0 px-4 sm:px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="text-lg">
                  {downloadConfigModal.format === 'pdf'
                    ? '📕'
                    : downloadConfigModal.format === 'bilingual-pdf'
                      ? '📑'
                      : '📘'}
                </span>
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                  Nombre de pages à télécharger
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDownloadConfigModal(null)}
                className="px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                aria-label="Fermer"
              >
                ✖
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-3.5">
              {(() => {
                const origPages = Math.max(
                  1,
                  detectedSourcePages || session?.completeness?.detectedSourcePages || 1
                );
                const activeSampleText =
                  downloadConfigModal.scope === 'source'
                    ? extractedRawText
                    : fullTranslatedText || extractedRawText;
                const layoutEst = estimateTranslatedExportLayout(
                  Math.max(activeSampleText.trim().length, extractedRawText.trim().length),
                  downloadConfigModal.targetPages,
                  downloadConfigModal.format,
                  activeSampleText,
                  downloadConfigModal.fontSizePt
                );
                const previewFontPx = Math.max(7, Math.min(18, Math.round(layoutEst.fontSizePt * 0.68)));
                const badgeCls =
                  layoutEst.readabilityTone === 'emerald'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : layoutEst.readabilityTone === 'blue'
                      ? 'bg-blue-50 text-blue-700 border-blue-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200';
                return (
                  <>
                    <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs">
                      <span className="text-slate-600 font-semibold">
                        📄 Document original
                      </span>
                      <span className="font-extrabold text-slate-900">
                        {origPages} page{origPages > 1 ? 's' : ''} • ~{downloadConfigModal.defaultFontSizePt} pt
                      </span>
                    </div>

                    <div className="space-y-2">
                      <label
                        htmlFor="translate-target-pages-input"
                        className="block text-xs font-bold text-slate-800"
                      >
                        Nombre de pages souhaité :
                      </label>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setDownloadConfigModal((prev) =>
                              prev
                                ? { ...prev, targetPages: Math.max(1, prev.targetPages - 1) }
                                : null
                            )
                          }
                          className="w-10 h-10 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 font-black text-base cursor-pointer"
                          aria-label="Diminuer le nombre de pages"
                        >
                          −
                        </button>
                        <input
                          id="translate-target-pages-input"
                          type="number"
                          min={1}
                          max={500}
                          value={downloadConfigModal.targetPages}
                          onChange={(e) => {
                            const val = parseInt(e.target.value, 10);
                            setDownloadConfigModal((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    targetPages: Number.isFinite(val)
                                      ? Math.max(1, Math.min(500, val))
                                      : 1,
                                  }
                                : null
                            );
                          }}
                          className="flex-1 h-10 px-3 rounded-xl border border-slate-300 text-center text-sm font-extrabold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setDownloadConfigModal((prev) =>
                              prev
                                ? { ...prev, targetPages: Math.min(500, prev.targetPages + 1) }
                                : null
                            )
                          }
                          className="w-10 h-10 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 font-black text-base cursor-pointer"
                          aria-label="Augmenter le nombre de pages"
                        >
                          +
                        </button>
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            setDownloadConfigModal((prev) =>
                              prev ? { ...prev, targetPages: origPages } : null
                            )
                          }
                          className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer transition-colors ${
                            downloadConfigModal.targetPages === origPages
                              ? 'bg-blue-50 border-blue-300 text-blue-800'
                              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          📌 Garder l'exact ({origPages} page{origPages > 1 ? 's' : ''})
                        </button>
                        <span className={`px-2.5 py-1 rounded-xl text-[10px] font-extrabold border ${badgeCls}`}>
                          {layoutEst.readabilityLabel}
                        </span>
                      </div>
                    </div>

                    {/* Customizable Font Size Option */}
                    <div className="space-y-2 pt-1 border-t border-slate-100">
                      <label
                        htmlFor="translate-target-fontsize-input"
                        className="block text-xs font-bold text-slate-800"
                      >
                        Taille du texte (pt) :
                      </label>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setDownloadConfigModal((prev) =>
                              prev
                                ? { ...prev, fontSizePt: Math.max(8, prev.fontSizePt - 1) }
                                : null
                            )
                          }
                          className="w-10 h-10 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 font-black text-base cursor-pointer"
                          aria-label="Diminuer la taille du texte"
                        >
                          −
                        </button>
                        <input
                          id="translate-target-fontsize-input"
                          type="number"
                          min={8}
                          max={32}
                          value={downloadConfigModal.fontSizePt}
                          onChange={(e) => {
                            const val = parseInt(e.target.value, 10);
                            setDownloadConfigModal((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    fontSizePt: Number.isFinite(val)
                                      ? Math.max(8, Math.min(32, val))
                                      : prev.defaultFontSizePt,
                                  }
                                : null
                            );
                          }}
                          className="flex-1 h-10 px-3 rounded-xl border border-slate-300 text-center text-sm font-extrabold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setDownloadConfigModal((prev) =>
                              prev
                                ? { ...prev, fontSizePt: Math.min(32, prev.fontSizePt + 1) }
                                : null
                            )
                          }
                          className="w-10 h-10 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 font-black text-base cursor-pointer"
                          aria-label="Augmenter la taille du texte"
                        >
                          +
                        </button>
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={() =>
                            setDownloadConfigModal((prev) =>
                              prev ? { ...prev, fontSizePt: prev.defaultFontSizePt } : null
                            )
                          }
                          className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer transition-colors ${
                            downloadConfigModal.fontSizePt === downloadConfigModal.defaultFontSizePt
                              ? 'bg-blue-50 border-blue-300 text-blue-800'
                              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          📌 Taille d'origine ({downloadConfigModal.defaultFontSizePt} pt)
                        </button>
                        <span className="text-[11px] font-bold text-slate-500">
                          Actuelle : {downloadConfigModal.fontSizePt} pt
                        </span>
                      </div>
                    </div>

                    {/* Text Justification / Alignment Option */}
                    <div className="space-y-2 pt-2 border-t border-slate-100">
                      <label className="block text-xs font-bold text-slate-800">
                        📐 Justification du texte :
                      </label>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                        {[
                          { id: 'original', label: '📌 Garder pour original' },
                          { id: 'left', label: '⬅️ Justifié à gauche' },
                          { id: 'center', label: '↔️ Justifié au centre' },
                          { id: 'right', label: '➡️ Justifié à droite' },
                          { id: 'justify', label: '📰 Plein texte (Justifié)' },
                        ].map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              setDownloadConfigModal((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      textAlign: opt.id as
                                        | 'left'
                                        | 'center'
                                        | 'right'
                                        | 'justify'
                                        | 'original',
                                    }
                                  : null
                              )
                            }
                            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border text-left cursor-pointer transition-colors ${
                              downloadConfigModal.textAlign === opt.id
                                ? 'bg-blue-50 border-blue-400 text-blue-900 shadow-2xs'
                                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Font Family Option */}
                    <div className="space-y-2 pt-2 border-t border-slate-100">
                      <label className="block text-xs font-bold text-slate-800">
                        🔤 Police du texte :
                      </label>
                      <div className="grid grid-cols-3 gap-1.5">
                        {[
                          { id: 'helvetica', label: 'Moderne (Sans)', sampleStyle: 'font-sans' },
                          { id: 'times', label: 'Classique (Serif)', sampleStyle: 'font-serif' },
                          { id: 'courier', label: 'Machine (Mono)', sampleStyle: 'font-mono' },
                        ].map((fontOpt) => (
                          <button
                            key={fontOpt.id}
                            type="button"
                            onClick={() =>
                              setDownloadConfigModal((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      fontFamily: fontOpt.id as 'helvetica' | 'times' | 'courier',
                                    }
                                  : null
                              )
                            }
                            className={`px-2.5 py-2 rounded-xl text-[11px] font-bold border cursor-pointer transition-colors ${fontOpt.sampleStyle} ${
                              downloadConfigModal.fontFamily === fontOpt.id
                                ? 'bg-blue-50 border-blue-400 text-blue-900 shadow-2xs'
                                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            {fontOpt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Subtitle / Heading Color Option */}
                    <div className="space-y-2 pt-2 border-t border-slate-100">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor="translate-heading-color-input"
                          className="text-xs font-bold text-slate-800"
                        >
                          🎨 Couleur des sous-titres :
                        </label>
                        <div className="flex items-center gap-1.5">
                          <input
                            id="translate-heading-color-input"
                            type="color"
                            value={downloadConfigModal.headingColor}
                            onChange={(e) =>
                              setDownloadConfigModal((prev) =>
                                prev ? { ...prev, headingColor: e.target.value } : null
                              )
                            }
                            className="w-7 h-7 rounded-lg border border-slate-300 cursor-pointer bg-white p-0.5"
                            title="Choisir une couleur personnalisée"
                          />
                          <span className="text-[11px] font-mono font-bold text-slate-600 uppercase">
                            {downloadConfigModal.headingColor}
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {[
                          { hex: '#1e3a8a', label: 'Bleu marine' },
                          { hex: '#0f172a', label: 'Noir profond' },
                          { hex: '#047857', label: 'Émeraude' },
                          { hex: '#991b1b', label: 'Bordeaux' },
                          { hex: '#6d28d9', label: 'Violet' },
                          { hex: '#b45309', label: 'Ambre' },
                        ].map((preset) => (
                          <button
                            key={preset.hex}
                            type="button"
                            onClick={() =>
                              setDownloadConfigModal((prev) =>
                                prev ? { ...prev, headingColor: preset.hex } : null
                              )
                            }
                            className={`flex items-center gap-1.5 px-2 py-1 rounded-xl text-[10px] font-bold border cursor-pointer transition-colors ${
                              downloadConfigModal.headingColor.toLowerCase() === preset.hex
                                ? 'bg-slate-100 border-slate-400 text-slate-900'
                                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            <span
                              className="w-3 h-3 rounded-full border border-black/15 shrink-0"
                              style={{ backgroundColor: preset.hex }}
                            />
                            <span>{preset.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Live Layout Preview before Export */}
                    <div className="rounded-2xl border border-slate-200 bg-slate-50/90 p-3 space-y-2.5">
                      <div className="flex items-center justify-between text-[11px] font-bold text-slate-700">
                        <span>👁️ Aperçu de mise en page</span>
                        <span className="font-mono text-blue-800">
                          {layoutEst.fontSizePt} pt • ~{layoutEst.linesPerPage} lignes/page
                        </span>
                      </div>
                      <div
                        className={`bg-white rounded-xl border border-slate-200 shadow-2xs p-3 overflow-hidden ${
                          downloadConfigModal.fontFamily === 'times'
                            ? 'font-serif'
                            : downloadConfigModal.fontFamily === 'courier'
                              ? 'font-mono'
                              : 'font-sans'
                        }`}
                      >
                        <div className="h-2.5 w-2/5 rounded bg-slate-900 mb-2" />
                        {downloadConfigModal.format === 'bilingual-pdf' ? (
                          <div className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-2">
                            <div className="space-y-1 border-r border-slate-100 pr-1.5">
                              {layoutEst.sampleLines.slice(0, 3).map((line, idx) => (
                                <p
                                  key={`src-prev-${idx}`}
                                  className="text-slate-500 leading-snug line-clamp-2"
                                  style={{
                                    fontSize: `${previewFontPx}px`,
                                    color: idx === 0 ? downloadConfigModal.headingColor : undefined,
                                    fontWeight: idx === 0 ? 700 : 400,
                                  }}
                                >
                                  {line}
                                </p>
                              ))}
                            </div>
                            <div className="space-y-1 pl-0.5">
                              {layoutEst.sampleLines.slice(0, 3).map((line, idx) => (
                                <p
                                  key={`tgt-prev-${idx}`}
                                  className="text-slate-900 font-medium leading-snug line-clamp-2"
                                  style={{
                                    fontSize: `${previewFontPx}px`,
                                    color: idx === 0 ? downloadConfigModal.headingColor : undefined,
                                    fontWeight: idx === 0 ? 700 : 500,
                                  }}
                                >
                                  {line}
                                </p>
                              ))}
                            </div>
                          </div>
                        ) : (
                          <div
                            className="space-y-1 border-t border-slate-100 pt-2"
                            style={{
                              textAlign:
                                downloadConfigModal.textAlign === 'original'
                                  ? 'left'
                                  : downloadConfigModal.textAlign,
                            }}
                          >
                            {layoutEst.sampleLines.slice(0, 4).map((line, idx) => (
                              <p
                                key={`prev-line-${idx}`}
                                className={
                                  idx === 0
                                    ? 'font-bold leading-snug truncate'
                                    : 'text-slate-700 leading-snug line-clamp-2'
                                }
                                style={{
                                  fontSize: `${idx === 0 ? previewFontPx + 1 : previewFontPx}px`,
                                  color: idx === 0 ? downloadConfigModal.headingColor : undefined,
                                }}
                              >
                                {line}
                              </p>
                            ))}
                          </div>
                        )}
                        <div className="mt-2 pt-1.5 border-t border-slate-100 flex items-center justify-between text-[9px] text-slate-400 font-mono">
                          <span>Page 1 / {downloadConfigModal.targetPages}</span>
                          <span>~{layoutEst.charsPerPage} car./page</span>
                        </div>
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>

            <div className="shrink-0 px-4 sm:px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDownloadConfigModal(null)}
                className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={isCreatingDownloadLink}
                onClick={() => handleConfirmConfiguredDownload('link')}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-extrabold cursor-pointer flex items-center gap-1.5 shadow-sm"
              >
                <span>🔗</span>
                <span>Lien partageable</span>
              </button>
              <button
                type="button"
                onClick={() => handleConfirmConfiguredDownload('download')}
                className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-extrabold cursor-pointer flex items-center gap-1.5 shadow-sm"
              >
                <span>⬇️</span>
                <span>
                  Télécharger ({downloadConfigModal.targetPages} p.)
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Progress is now displayed non-blockingly in the global GlobalDownloadTray so users can navigate freely */}

      {/* Shareable Direct Download Link Modal */}
      {shareDownloadModal && (
        <ShareDownloadLinkModal
          isOpen={Boolean(shareDownloadModal)}
          onClose={() => setShareDownloadModal(null)}
          downloadUrl={shareDownloadModal.downloadUrl}
          filename={shareDownloadModal.filename}
          sizeBytes={shareDownloadModal.sizeBytes}
        />
      )}

      {/* Common Multilingual Voice Selector Modal */}
      <VoiceSelectorModal
        isOpen={showVoiceSelectorModal}
        onClose={() => setShowVoiceSelectorModal(false)}
        initialTab={voiceModalInitialTab}
        initialLangFilter={voiceModalInitialLang}
        selectedVoiceId={selectedVoiceId}
        selectedReadingStyle={selectedReadingStyle}
        activeLangCode={
          voiceAudioTargetScope === 'target'
            ? targetLangCode
            : effectiveSourceLang || resolvedSourceForEngine || 'fr'
        }
        textLengthToSynthesize={
          (voiceAudioTargetScope === 'target' ? fullTranslatedText : extractedRawText).trim().length
        }
        contextLabel={`Simplify Translate — ${
          voiceAudioTargetScope === 'target' ? 'Document traduit' : 'Document original'
        }`}
        onOpenCloningModal={() => {
          setShowVoiceSelectorModal(false);
          setShowVoiceCloningModal(true);
        }}
        onSelectVoice={(voice, style) => {
          userConfirmedPaidVoiceRef.current = voice.category !== 'basic';
          paragraphPrefetchMapRef.current.clear();
          setSelectedVoiceId(voice.id);
          setSelectedReadingStyle(style);
          setSelectedVoiceMeta(voice);
          setAudioVoiceWarning(null);
          saveVoicePreference(voice.id, style);
          showToast(
            'success',
            `Voix « ${voice.name} » activée (${
              voice.category === 'basic' ? 'Gratuit • 0 crédit' : 'Crédits Simplify'
            }).`
          );
          if (isPlayingAudio || isContinuousPlayingRef.current) {
            const resumeMode = playingMode || voiceAudioTargetScope || 'target';
            const resumeIdx = activeSpeechParagraphIndex ?? 0;
            handleStartAudio(resumeMode, voice.id, style, resumeIdx);
          }
        }}
      />

      {/* Personal Voice Cloning Modal ("Cloner ma voix") */}
      <VoiceCloningModal
        isOpen={showVoiceCloningModal}
        onClose={() => setShowVoiceCloningModal(false)}
        defaultLangCode={targetLangCode || 'fr'}
        onVoiceCloned={(newVoice) => {
          userConfirmedPaidVoiceRef.current = true;
          paragraphPrefetchMapRef.current.clear();
          setSelectedVoiceId(newVoice.id);
          setSelectedVoiceMeta(newVoice);
          setAudioVoiceWarning(null);
          saveVoicePreference(newVoice.id, selectedReadingStyle);
          showToast('success', `Votre voix clonée « ${newVoice.name} » est prête et activée !`);
          if (isPlayingAudio || isContinuousPlayingRef.current) {
            const resumeMode = playingMode || voiceAudioTargetScope || 'target';
            const resumeIdx = activeSpeechParagraphIndex ?? 0;
            handleStartAudio(resumeMode, newVoice.id, selectedReadingStyle, resumeIdx);
          }
        }}
      />
    </div>
  );
};
