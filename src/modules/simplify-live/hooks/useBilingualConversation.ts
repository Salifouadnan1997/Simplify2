/**
 * Simplify Live — Mode B Hook (Continuous Multilingual Meeting Room & Bilingual Salon)
 *
 * Upgraded simultaneous interpretation & floor-control engine:
 * - True continuous microphone capture (speech + silence never close mic prematurely).
 * - Explicit 5-state tracking: mic_enabled | speaking | paused_silence | turn_ended | floor_yielded.
 * - Individualized per-participant spoken + target reception languages (FR/EN/AR/ES/...).
 * - Progressive streaming clause translation + ordered queued TTS playback without overlap.
 * - Floor control: Raise Hand queue, "Céder la parole", Moderator Free/Moderated control.
 * - Resilient Socket.IO + REST + Firestore recovery & anti-echo / anti-loop safeguards.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { io, type Socket } from 'socket.io-client';
import i18n, { formatDateTime, formatTime, getLanguageDisplayName } from '../../../i18n';
import { getLivePipelineStateLabel } from '../utils/liveI18n';
import {
  LIVE_MIC_PROFILES,
  LiveMicrophoneCapture,
  downsampleFloat32,
  encodePcmFloat32ToWavBlob,
  ensureMicrophonePermissionGranted,
  type LiveMicSensitivityProfile,
} from '../audio/liveAudioCapture';
import { LiveAudioPlayer } from '../audio/liveAudioPlayback';
import {
  LiveBrowserSpeechCapture,
  isBrowserSpeechRecognitionSupported,
} from '../audio/liveBrowserSpeechCapture';
import {
  LiveBrowserSpeechSynthesizer,
  isBrowserTtsSupported,
  prewarmOfflineTtsAudioCache,
  subscribeHeadphoneStatus,
  unlockLiveAudioOutput,
  type PlaybackIssueCode,
} from '../audio/liveBrowserSpeechSynthesis';
import {
  parseJsonSafe,
  setLiveInferenceSessionCredentials,
} from '../engines/internalServerEngines';
import { LiveEngineError } from '../engines/engineContracts';
import { createLivePipeline } from '../engines/livePipelineFactory';
import {
  formatLiveNetworkError,
  translateTextFreeHybrid,
} from '../engines/freeHybridEngines';
import {
  LiveLatencyMonitor,
  StreamingTranscriptTracker,
  TtsEchoGuard,
  extractIncrementalDelta,
} from '../engines/liveProgressivePipeline';
import {
  ControlledRecoveryController,
  SegmentLifecycleTracker,
} from '../engines/livePipelineState';
import {
  clearAllCachedModels,
  listCachedModels,
  type CachedModelManifestEntry,
} from '../services/liveModelCacheService';
import { getPersonalDictionaryHintsForServer } from '../services/personalDictionaryService';
import {
  clearLocalOnnxCache,
  downloadLocalOpusMtOnnx,
  downloadLocalWhisperOnnx,
  ensureLocalOnnxReadyForPair,
  isLocalOnnxReadyForPair,
  listDownloadedOnnxIds,
  resolveMtStepsForPair,
  subscribeLocalOnnxRegistry,
  transcribeAudioLocalOnnx,
  translateTextLocalOnnx,
  type OnnxDownloadProgress,
} from '../services/browserOnnxRuntime';
import {
  exportTranscriptMarkdown,
  exportTranscriptPdf,
  generateMeetingSummary,
} from '../utils/liveTranscriptExport';
import {
  fetchSystemEngineMode,
  getCachedSystemEngineConfig,
  getCachedSystemEngineMode,
  setUserPreferredEngineMode,
  subscribeSystemEngineMode,
  type SystemEngineMode,
} from '../../../services/systemEngineModeService';
import { authService } from '../../../lib/authService';
import { useCapabilityProbe } from './useCapabilityProbe';
import type {
  ConferenceAccessMode,
  ConferenceAccessState,
  ConferenceMetadata,
  ConferenceSchedulingMethod,
  EngineProcessingTarget,
  LiveLanguageCapability,
  LivePipelineState,
  LiveSubtitleEntry,
  MeetingCollaboratorPermission,
  MeetingCollaboratorRecord,
  MeetingModerationMode,
  MeetingParticipant,
  MeetingRole,
  ParticipantMicState,
  RaiseHandEntry,
  SpeakRequestStatus,
  StageLatencyMetrics,
  WaitingParticipantEntry,
} from '../types/liveTypes';

export type BilingualSpeakerRole = 'user' | 'interlocutor';
export type BilingualTurnPhase = 'idle' | 'listening' | 'processing' | 'speaking';
export type BilingualDeviceRoutingMode = 'two_devices' | 'single_device';

export interface BilingualBackendHealth {
  reachable: boolean;
  operational?: boolean;
  profile: string;
  gpuTtsEnabled: boolean;
  engines?: {
    asr?: { ready: boolean; modelId?: string; reason?: string };
    mt?: { ready: boolean; modelId?: string; reason?: string };
    tts?: { ready: boolean; modelId?: string; reason?: string; reachable?: boolean };
  };
  detail: string;
}

export interface LiveRoomSessionInfo {
  sessionId: string;
  guestToken: string;
  hostKey?: string;
  participantCount: number;
  socketConnected: boolean;
}

export interface ScheduledConferenceInput {
  title: string;
  description?: string;
  scheduledDate: string;
  startTime: string;
  endTime?: string;
  durationMinutes?: number;
  schedulingMethod: ConferenceSchedulingMethod;
  timezone: string;
  userLang: string;
  interlocutorLang: string;
  accessMode: ConferenceAccessMode;
  moderationMode: MeetingModerationMode;
}

interface QueuedRoomClause {
  speaker: BilingualSpeakerRole;
  clauseText: string;
  sequenceNumber: number;
  sourceLang: string;
  targetLang: string;
  asrMs?: number;
  capturedAt: number;
  controller: AbortController;
}

interface RemoteRoomSnapshotPayload {
  conference?: ConferenceMetadata;
  waitingParticipants?: WaitingParticipantEntry[];
  serverNow?: number;
  userLang?: string;
  interlocutorLang?: string;
  autoAlternate?: boolean;
  moderationMode?: MeetingModerationMode;
  entriesLocked?: boolean;
  speakRequestsEnabled?: boolean;
  allMicsMuted?: boolean;
  hostParticipantId?: string | null;
  floorHolderId?: string | null;
  activeSpeakerIds?: string[];
  participants?: MeetingParticipant[];
  collaborators?: MeetingCollaboratorRecord[];
  raiseHandQueue?: RaiseHandEntry[];
  activeSpeaker?: BilingualSpeakerRole | null;
  turnPhase?: BilingualTurnPhase;
  turns?: LiveSubtitleEntry[];
  participantCount?: number;
  clearedAt?: number;
  myMeetingRole?: MeetingRole;
  myCollaboratorPermissions?: MeetingCollaboratorPermission[];
  hostKey?: string;
}

const ANTI_ECHO_COOLDOWN_MS = 280;
const MAX_CACHED_TURN_AUDIO = 60;
const HOST_SESSION_STORAGE_KEY = 'simplify_live_host_session_v1';
const ROOM_SYNC_CONNECTED_INTERVAL_MS = 2000;
const ROOM_SYNC_DISCONNECTED_INTERVAL_MS = 1200;

function getOrCreateParticipantId(storageSuffix: string): string {
  const key = `simplify_live_pid_${storageSuffix}`;
  if (typeof sessionStorage !== 'undefined') {
    const existing = sessionStorage.getItem(key);
    if (existing) return existing;
    const created = `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    sessionStorage.setItem(key, created);
    return created;
  }
  return `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

interface StoredSpeakerProfile {
  firstName: string;
  lastName: string;
  name: string;
  statusTitle: string;
  shortBio: string;
  photoDataUrl: string;
}

const LEGACY_DEFAULT_NAMES = new Set([
  'Hôte (Modérateur)',
  'Hôte',
  'Participant',
]);

const LEGACY_DEFAULT_STATUSES = new Set([
  'Modérateur / Organisateur',
  'Modérateur',
  'Participant',
]);

function loadStoredSpeakerProfile(roleKey: string, fallbackName: string): StoredSpeakerProfile {
  if (typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(`simplify_live_profile_v1_${roleKey}`);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<StoredSpeakerProfile>;
        const firstName = (parsed.firstName || '').trim();
        const lastName = (parsed.lastName || '').trim();
        const combined = `${firstName} ${lastName}`.trim();
        const rawName = (parsed.name || '').trim();
        const rawStatus = (parsed.statusTitle || '').trim();
        return {
          firstName,
          lastName,
          name: (combined || (LEGACY_DEFAULT_NAMES.has(rawName) ? '' : rawName) || fallbackName).trim(),
          statusTitle: LEGACY_DEFAULT_STATUSES.has(rawStatus) ? '' : rawStatus,
          shortBio: (parsed.shortBio || '').trim(),
          photoDataUrl: (parsed.photoDataUrl || '').trim(),
        };
      }
    } catch {}
  }
  return {
    firstName: '',
    lastName: '',
    name: fallbackName,
    statusTitle: '',
    shortBio: '',
    photoDataUrl: '',
  };
}

async function compressAvatarFileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(i18n.t('simplifyLive.speaker.photoReadError')));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error(i18n.t('simplifyLive.errors.imageFormatError')));
      img.onload = () => {
        const size = 120;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        const minSide = Math.min(img.width, img.height);
        const sx = Math.max(0, (img.width - minSide) / 2);
        const sy = Math.max(0, (img.height - minSide) / 2);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, size, size);
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function resolveTranslationForLanguage(
  entry: LiveSubtitleEntry,
  listenerTargetLang: string
): string {
  const tgt = (listenerTargetLang || 'fr').toLowerCase().trim().split('-')[0];
  const src = (entry.sourceLang || '').toLowerCase().trim().split('-')[0];
  if (src === tgt) {
    return entry.sourceText || entry.translatedText || '';
  }
  if (entry.translationsByLang && entry.translationsByLang[tgt]) {
    return entry.translationsByLang[tgt];
  }
  if ((entry.targetLang || '').toLowerCase().trim().split('-')[0] === tgt) {
    return entry.translatedText || '';
  }
  return entry.translatedText || '';
}

export function upsertSubtitleIdempotent(
  list: LiveSubtitleEntry[],
  incoming: LiveSubtitleEntry
): LiveSubtitleEntry[] {
  if (!incoming?.id) return list;
  const idx = list.findIndex((item) => item.id === incoming.id);
  let next: LiveSubtitleEntry[];
  if (idx === -1) {
    next = [...list, incoming];
  } else {
    const existing = list[idx];
    if (!existing.isPartial && incoming.isPartial) {
      return list;
    }
    next = list.slice();
    next[idx] = {
      ...existing,
      ...incoming,
      translationsByLang: {
        ...(existing.translationsByLang || {}),
        ...(incoming.translationsByLang || {}),
      },
    };
  }
  return next.sort((a, b) => {
    const sa = typeof a.sequenceNumber === 'number' ? a.sequenceNumber : 0;
    const sb = typeof b.sequenceNumber === 'number' ? b.sequenceNumber : 0;
    if (sa > 0 && sb > 0 && sa !== sb) return sa - sb;
    return a.createdAt - b.createdAt;
  });
}

export function formatTranscriptExport(
  subtitles: LiveSubtitleEntry[],
  userLang: string,
  interlocutorLang: string
): string {
  const uiLang = i18n.language || 'en';
  const srcLabel = getLanguageDisplayName(userLang, uiLang);
  const tgtLabel = getLanguageDisplayName(interlocutorLang, uiLang);
  const header = [
    i18n.t('simplifyLive.report.txtHeader'),
    `${i18n.t('simplifyLive.report.txtExportedAt')} ${formatDateTime(new Date(), uiLang)}`,
    i18n.t('simplifyLive.ui.mainLanguagesExport', { src: srcLabel, tgt: tgtLabel }),
    '------------------------------------------------------------',
    '',
  ].join('\n');

  const rows = subtitles
    .filter((entry) => !entry.isPartial)
    .map((entry) => {
      const who =
        entry.speakerName ||
        (entry.speakerRole === 'user'
          ? i18n.t('simplifyLive.speaker.host')
          : i18n.t('simplifyLive.speaker.participant'));
      const time = formatTime(entry.createdAt, uiLang);
      const lines = [`[${time}] ${who} (${entry.sourceLang.toUpperCase()}): ${entry.sourceText}`];
      const byLang = entry.translationsByLang || {};
      const entries = Object.entries(byLang).filter(
        ([lang, txt]) => lang !== entry.sourceLang && Boolean(txt)
      );
      if (entries.length > 0) {
        for (const [lang, txt] of entries) {
          lines.push(`-> (${lang.toUpperCase()}): ${txt}`);
        }
      } else if (entry.translatedText) {
        lines.push(`-> (${entry.targetLang.toUpperCase()}): ${entry.translatedText}`);
      }
      return `${lines.join('\n')}\n`;
    });

  return `${header}${rows.join('\n')}`;
}

export function useBilingualConversation(options?: {
  externalSessionId?: string;
  externalGuestToken?: string;
  externalHostKey?: string;
  localRole?: BilingualSpeakerRole;
  initialName?: string;
  deferAutoCreate?: boolean;
}) {
  const { t, i18n: i18nHook } = useTranslation();
  const localRole: BilingualSpeakerRole = options?.localRole || 'user';
  const isGuestMode = Boolean(options?.externalSessionId && options?.externalGuestToken);
  const { report: deviceReport } = useCapabilityProbe();

  const participantId = useMemo(
    () =>
      getOrCreateParticipantId(
        isGuestMode && options?.externalSessionId ? options.externalSessionId : 'host'
      ),
    [isGuestMode, options?.externalSessionId]
  );

  const profileRoleKey = isGuestMode ? 'guest' : 'host';
  const initialProfile = useMemo(
    () => loadStoredSpeakerProfile(profileRoleKey, options?.initialName || ''),
    [options?.initialName, profileRoleKey]
  );

  const [participantName, setParticipantNameState] = useState<string>(initialProfile.name);
  const [participantFirstName, setParticipantFirstNameState] = useState<string>(
    initialProfile.firstName
  );
  const [participantLastName, setParticipantLastNameState] = useState<string>(
    initialProfile.lastName
  );
  const [participantStatus, setParticipantStatusState] = useState<string>(
    initialProfile.statusTitle
  );
  const [participantBio, setParticipantBioState] = useState<string>(initialProfile.shortBio);
  const [participantPhoto, setParticipantPhotoState] = useState<string>(
    initialProfile.photoDataUrl
  );

  // Pair languages (kept for quick 2-phone & host/partner UX compatibility)
  const [userLang, setUserLang] = useState<string>('fr');
  const [interlocutorLang, setInterlocutorLang] = useState<string>('en');

  // Individual participant spoken & reception language (defaults match role, customizable per user!)
  const [mySpokenLang, setMySpokenLang] = useState<string>(isGuestMode ? 'en' : 'fr');
  const [myTargetLang, setMyTargetLang] = useState<string>(isGuestMode ? 'en' : 'fr');

  const [autoAlternate, setAutoAlternateState] = useState<boolean>(false);
  const [deviceRoutingMode, setDeviceRoutingMode] =
    useState<BilingualDeviceRoutingMode>('two_devices');
  const [micProfile, setMicProfile] = useState<LiveMicSensitivityProfile>('standard');

  // Meeting controls & preferences (headphonesMode defaults to true in 2-device remote salon for full-duplex isolation)
  const [ttsEnabled, setTtsEnabled] = useState<boolean>(true);
  const [subtitlesOnly, setSubtitlesOnly] = useState<boolean>(false);
  const [headphonesMode, setHeadphonesMode] = useState<boolean>(true);

  // 5-state continuous microphone & room floor state
  const [micState, setMicState] = useState<ParticipantMicState>('turn_ended');
  const [moderationMode, setModerationModeState] = useState<MeetingModerationMode>('free');
  const [entriesLocked, setEntriesLocked] = useState<boolean>(false);
  const [speakRequestsEnabled, setSpeakRequestsEnabled] = useState<boolean>(true);
  const [allMicsMuted, setAllMicsMuted] = useState<boolean>(false);
  const [floorHolderId, setFloorHolderId] = useState<string | null>(null);
  const [activeSpeakerIds, setActiveSpeakerIds] = useState<string[]>([]);
  const [participants, setParticipants] = useState<MeetingParticipant[]>([]);
  const [collaborators, setCollaborators] = useState<MeetingCollaboratorRecord[]>([]);
  const [raiseHandQueue, setRaiseHandQueue] = useState<RaiseHandEntry[]>([]);
  const [serverMeetingRole, setServerMeetingRole] = useState<MeetingRole | null>(null);
  const [serverCollaboratorPermissions, setServerCollaboratorPermissions] = useState<
    MeetingCollaboratorPermission[]
  >([]);
  const [authRequiredToOrganize, setAuthRequiredToOrganize] = useState<boolean>(false);

  const [systemEngineMode, setSystemEngineMode] = useState<SystemEngineMode>(() =>
    getCachedSystemEngineMode()
  );
  const [enabledModes, setEnabledModes] = useState<SystemEngineMode[]>(() =>
    getCachedSystemEngineConfig().enabledModes
  );
  const [preferredTarget, setPreferredTarget] = useState<EngineProcessingTarget>(() =>
    getCachedSystemEngineMode() === 'client_local' ? 'client_local' : 'internal_server'
  );

  const [languages, setLanguages] = useState<LiveLanguageCapability[]>([]);
  const [backendStatus, setBackendStatus] = useState<BilingualBackendHealth | null>(null);
  const [cachedModels, setCachedModels] = useState<CachedModelManifestEntry[]>([]);
  const [downloadedOnnxIds, setDownloadedOnnxIds] = useState<string[]>(() =>
    listDownloadedOnnxIds()
  );
  const [isDownloadingOnnx, setIsDownloadingOnnx] = useState<boolean>(false);
  const [onnxDownloadProgress, setOnnxDownloadProgress] =
    useState<OnnxDownloadProgress | null>(null);
  const [isLoadingMeta, setIsLoadingMeta] = useState<boolean>(true);

  const [activeSpeaker, setActiveSpeaker] = useState<BilingualSpeakerRole | null>(null);
  const [turnPhase, setTurnPhase] = useState<BilingualTurnPhase>('idle');
  const [subtitles, setSubtitles] = useState<LiveSubtitleEntry[]>([]);
  const [liveDraft, setLiveDraft] = useState<{
    speakerName: string;
    sourceLang: string;
    text: string;
  } | null>(null);
  const [isTranslatingStream, setIsTranslatingStream] = useState<boolean>(false);

  const [micLevel, setMicLevel] = useState<number>(0);
  const [speechDetected, setSpeechDetected] = useState<boolean>(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [engineErrorCode, setEngineErrorCode] = useState<string | null>(null);
  const [lastLatency, setLastLatency] = useState<StageLatencyMetrics | null>(null);
  const [pipelineState, setPipelineState] = useState<LivePipelineState>('IDLE');
  const [autoplayBlocked, setAutoplayBlocked] = useState<boolean>(false);
  const [recoveryInfo, setRecoveryInfo] = useState<{
    recovering: boolean;
    attempt: number;
    maxAttempts: number;
    reason: string;
  } | null>(null);

  const [sessionInfo, setSessionInfo] = useState<LiveRoomSessionInfo | null>(null);
  const [conference, setConference] = useState<ConferenceMetadata | null>(null);
  const [accessState, setAccessState] = useState<ConferenceAccessState>('ADMITTED');
  const [accessMessage, setAccessMessage] = useState<string | null>(null);
  const [serverClockOffsetMs, setServerClockOffsetMs] = useState<number>(0);
  const [waitingParticipants, setWaitingParticipants] = useState<WaitingParticipantEntry[]>([]);
  const [conferenceWarning, setConferenceWarning] = useState<{
    minutesRemaining: number;
    message: string;
  } | null>(null);
  const [pendingMemoryWordCount, setPendingMemoryWordCount] = useState<number>(0);

  const captureRef = useRef<LiveMicrophoneCapture | null>(null);
  const browserCaptureRef = useRef<LiveBrowserSpeechCapture | null>(null);
  const playerRef = useRef<LiveAudioPlayer | null>(null);
  const browserTtsRef = useRef<LiveBrowserSpeechSynthesizer | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const echoCooldownTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clauseFlushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const trackerRef = useRef<StreamingTranscriptTracker>(new StreamingTranscriptTracker());
  const echoGuardRef = useRef<TtsEchoGuard>(new TtsEchoGuard());
  const latencyMonitorRef = useRef<LiveLatencyMonitor>(new LiveLatencyMonitor());
  const lifecycleTrackerRef = useRef<SegmentLifecycleTracker>(new SegmentLifecycleTracker());
  const pcmRecoveryRef = useRef<ControlledRecoveryController>(
    new ControlledRecoveryController({ backoffMs: [300, 800, 1800], maxAttempts: 3 })
  );
  const mtOrderChainRef = useRef<Promise<void>>(Promise.resolve());
  const pendingRoomClausesMemoryRef = useRef<QueuedRoomClause[]>([]);
  const isDrainingRoomMemoryRef = useRef<boolean>(false);
  const inFlightSegmentsRef = useRef<number>(0);
  const sessionEmittedCountRef = useRef<number>(0);
  const highestSequenceRef = useRef<number>(0);
  const pcmConfirmedTextRef = useRef<string>('');
  const continuousSpeakerRoleRef = useRef<BilingualSpeakerRole | null>(null);
  const pipelineStateRef = useRef<LivePipelineState>('IDLE');
  const accessStateRef = useRef<ConferenceAccessState>('ADMITTED');

  const turnAudioMapRef = useRef<Map<string, Blob>>(new Map());
  const turnTtsTextMapRef = useRef<Map<string, { text: string; lang: string }>>(new Map());
  const spokenTurnIdsRef = useRef<Set<string>>(new Set());
  const initialHistorySeededRef = useRef<boolean>(false);
  const lastClearedAtRef = useRef<number>(0);
  const sessionInfoRef = useRef<LiveRoomSessionInfo | null>(null);
  const phaseRef = useRef<BilingualTurnPhase>('idle');
  const speakerRef = useRef<BilingualSpeakerRole | null>(null);
  const micStateRef = useRef<ParticipantMicState>('turn_ended');
  const userLangRef = useRef<string>(userLang);
  const interlocutorLangRef = useRef<string>(interlocutorLang);
  const mySpokenLangRef = useRef<string>(mySpokenLang);
  const myTargetLangRef = useRef<string>(myTargetLang);
  const participantNameRef = useRef<string>(participantName);
  const participantFirstNameRef = useRef<string>(participantFirstName);
  const participantLastNameRef = useRef<string>(participantLastName);
  const participantStatusRef = useRef<string>(participantStatus);
  const participantBioRef = useRef<string>(participantBio);
  const participantPhotoRef = useRef<string>(participantPhoto);
  const ttsEnabledRef = useRef<boolean>(ttsEnabled);
  const subtitlesOnlyRef = useRef<boolean>(subtitlesOnly);
  const headphonesModeRef = useRef<boolean>(headphonesMode);
  const autoAlternateRef = useRef<boolean>(autoAlternate);
  const deviceRoutingModeRef = useRef<BilingualDeviceRoutingMode>(deviceRoutingMode);
  const micProfileRef = useRef<LiveMicSensitivityProfile>(micProfile);
  const subtitlesRef = useRef<LiveSubtitleEntry[]>(subtitles);
  const hasExplicitLangOverrideRef = useRef<boolean>(false);
  const systemEngineModeRef = useRef<SystemEngineMode>(systemEngineMode);

  const browserSpeechSupported = isBrowserSpeechRecognitionSupported();
  const browserTtsSupported = isBrowserTtsSupported();

  const shouldUseHybridBrowserMode = useMemo(() => {
    if (preferredTarget === 'client_local') return browserSpeechSupported;
    if (systemEngineMode === 'internal_server') return false;
    if (backendStatus?.reachable && systemEngineMode !== 'browser_hybrid') return false;
    return browserSpeechSupported;
  }, [backendStatus?.reachable, browserSpeechSupported, preferredTarget, systemEngineMode]);

  const localOnnxStatus = useMemo(
    () => isLocalOnnxReadyForPair(mySpokenLang, myTargetLang === mySpokenLang ? interlocutorLang : myTargetLang),
    [downloadedOnnxIds, interlocutorLang, mySpokenLang, myTargetLang]
  );

  useEffect(() => {
    userLangRef.current = userLang;
    if (!hasExplicitLangOverrideRef.current && !isGuestMode) {
      mySpokenLangRef.current = userLang;
      myTargetLangRef.current = userLang;
      setMySpokenLang(userLang);
      setMyTargetLang(userLang);
    }
  }, [isGuestMode, userLang]);

  useEffect(() => {
    interlocutorLangRef.current = interlocutorLang;
    if (!hasExplicitLangOverrideRef.current && isGuestMode) {
      mySpokenLangRef.current = interlocutorLang;
      myTargetLangRef.current = interlocutorLang;
      setMySpokenLang(interlocutorLang);
      setMyTargetLang(interlocutorLang);
    }
  }, [interlocutorLang, isGuestMode]);

  useEffect(() => {
    mySpokenLangRef.current = mySpokenLang;
  }, [mySpokenLang]);

  useEffect(() => {
    myTargetLangRef.current = myTargetLang;
  }, [myTargetLang]);

  useEffect(() => {
    participantNameRef.current = participantName;
  }, [participantName]);

  useEffect(() => {
    participantFirstNameRef.current = participantFirstName;
  }, [participantFirstName]);

  useEffect(() => {
    participantLastNameRef.current = participantLastName;
  }, [participantLastName]);

  useEffect(() => {
    participantStatusRef.current = participantStatus;
  }, [participantStatus]);

  useEffect(() => {
    participantBioRef.current = participantBio;
  }, [participantBio]);

  useEffect(() => {
    participantPhotoRef.current = participantPhoto;
  }, [participantPhoto]);

  useEffect(() => {
    ttsEnabledRef.current = ttsEnabled;
  }, [ttsEnabled]);

  useEffect(() => {
    subtitlesOnlyRef.current = subtitlesOnly;
  }, [subtitlesOnly]);

  useEffect(() => {
    headphonesModeRef.current = headphonesMode;
  }, [headphonesMode]);

  useEffect(() => {
    autoAlternateRef.current = autoAlternate;
  }, [autoAlternate]);

  useEffect(() => {
    deviceRoutingModeRef.current = deviceRoutingMode;
  }, [deviceRoutingMode]);

  useEffect(() => {
    micProfileRef.current = micProfile;
  }, [micProfile]);

  useEffect(() => {
    sessionInfoRef.current = sessionInfo;
  }, [sessionInfo]);

  useEffect(() => {
    subtitlesRef.current = subtitles;
  }, [subtitles]);

  useEffect(() => {
    micStateRef.current = micState;
  }, [micState]);

  useEffect(() => {
    systemEngineModeRef.current = systemEngineMode;
  }, [systemEngineMode]);

  const getAuthHeaders = useCallback(async (includeJson = true): Promise<Record<string, string>> => {
    const headers: Record<string, string> = {};
    if (includeJson) headers['Content-Type'] = 'application/json';
    try {
      const token = await authService.getFreshToken();
      if (token) headers.Authorization = `Bearer ${token}`;
    } catch {}
    return headers;
  }, []);

  const myParticipantRecord = useMemo(
    () => participants.find((p) => p.id === participantId) || null,
    [participantId, participants]
  );

  // Authoritative meeting role: server state > roster record > fallback for host session with hostKey
  const myMeetingRole: MeetingRole = useMemo(() => {
    if (serverMeetingRole) return serverMeetingRole;
    if (myParticipantRecord?.meetingRole) return myParticipantRecord.meetingRole;
    if (sessionInfo?.hostKey) return 'organizer';
    if (!isGuestMode && !authRequiredToOrganize && sessionInfo?.sessionId) return 'organizer';
    return 'participant';
  }, [
    authRequiredToOrganize,
    isGuestMode,
    myParticipantRecord?.meetingRole,
    serverMeetingRole,
    sessionInfo?.hostKey,
    sessionInfo?.sessionId,
  ]);

  const myCollaboratorPermissions: MeetingCollaboratorPermission[] = useMemo(() => {
    if (myMeetingRole === 'organizer') {
      return [
        'view_participants',
        'manage_speak_requests',
        'manage_mics',
        'revoke_floor',
        'kick_participant',
        'lock_entries',
        'view_meeting_info',
        'view_stats',
        'view_transcript',
      ];
    }
    if (serverCollaboratorPermissions.length > 0) return serverCollaboratorPermissions;
    return myParticipantRecord?.collaboratorPermissions || [];
  }, [myMeetingRole, myParticipantRecord?.collaboratorPermissions, serverCollaboratorPermissions]);

  const isOrganizer = myMeetingRole === 'organizer';
  const isCollaborator = myMeetingRole === 'collaborator';
  const canManageMeeting = isOrganizer || (isCollaborator && myCollaboratorPermissions.length > 0);
  const hasMeetingPermission = useCallback(
    (perm: MeetingCollaboratorPermission) =>
      isOrganizer || myCollaboratorPermissions.includes(perm),
    [isOrganizer, myCollaboratorPermissions]
  );

  // Backwards-compatible alias for UI components expecting `isModerator`
  const isModerator = canManageMeeting;

  const myHandRaised = useMemo(
    () => raiseHandQueue.some((q) => q.participantId === participantId),
    [participantId, raiseHandQueue]
  );

  const myHandQueuePosition = useMemo(() => {
    const idx = raiseHandQueue.findIndex((q) => q.participantId === participantId);
    return idx >= 0 ? idx + 1 : null;
  }, [participantId, raiseHandQueue]);

  const mySpeakRequestStatus: SpeakRequestStatus = useMemo(() => {
    if (myHandRaised) return 'pending';
    if (myParticipantRecord?.speakRequestStatus) return myParticipantRecord.speakRequestStatus;
    if (floorHolderId === participantId) return 'approved';
    return 'none';
  }, [floorHolderId, myHandRaised, myParticipantRecord?.speakRequestStatus, participantId]);

  const hasSpeakingConflict = activeSpeakerIds.length > 1;

  // Organizer is ALWAYS allowed to use their microphone (never locked out by participant rules)
  const myMicAllowed = useMemo(() => {
    if (conference?.status === 'ENDED' || conference?.status === 'CANCELLED') return false;
    if (accessState !== 'ADMITTED') return false;
    if (isOrganizer) return true;
    if (typeof myParticipantRecord?.micAllowed === 'boolean') {
      return myParticipantRecord.micAllowed;
    }
    if (allMicsMuted) return false;
    if (moderationMode === 'moderated') {
      return floorHolderId === participantId;
    }
    return true;
  }, [
    accessState,
    allMicsMuted,
    conference?.status,
    floorHolderId,
    isOrganizer,
    moderationMode,
    myParticipantRecord?.micAllowed,
    participantId,
  ]);

  const isAllowedFloorLocally = myMicAllowed;

  const micDisabledReason = useMemo((): string | null => {
    if (conference?.status === 'ENDED' || conference?.status === 'CANCELLED') {
      return 'La réunion est terminée : les micros sont définitivement fermés.';
    }
    if (accessState !== 'ADMITTED') {
      return accessMessage || 'En attente d’admission dans la salle.';
    }
    if (isOrganizer) return null;
    if (myMicAllowed) return null;
    if (mySpeakRequestStatus === 'pending') {
      return 'Demande de parole envoyée : en attente de validation par l’organisateur.';
    }
    if (mySpeakRequestStatus === 'rejected') {
      return 'Votre demande de parole a été refusée. Vous pouvez demander à nouveau.';
    }
    if (allMicsMuted) {
      return 'Les micros sont coupés par l’organisateur. Demandez la parole pour parler.';
    }
    if (moderationMode === 'moderated') {
      return 'Mode modéré actif : demandez la parole pour activer votre micro.';
    }
    return 'Micro temporairement verrouillé par l’organisateur.';
  }, [
    accessMessage,
    accessState,
    allMicsMuted,
    conference?.status,
    isOrganizer,
    moderationMode,
    myMicAllowed,
    mySpeakRequestStatus,
  ]);

  const setPipelineStateSynced = useCallback((next: LivePipelineState) => {
    pipelineStateRef.current = next;
    setPipelineState(next);
  }, []);

  const clearEchoCooldown = useCallback(() => {
    if (echoCooldownTimerRef.current) {
      clearTimeout(echoCooldownTimerRef.current);
      echoCooldownTimerRef.current = null;
    }
  }, []);

  const clearClauseFlushTimer = useCallback(() => {
    if (clauseFlushTimerRef.current) {
      clearTimeout(clauseFlushTimerRef.current);
      clauseFlushTimerRef.current = null;
    }
  }, []);

  const syncEchoGateForTtsPlayback = useCallback(
    (isSpeakingTts: boolean) => {
      clearEchoCooldown();
      // In two_devices mode or when headphones are active, speaker & listener are acoustically isolated:
      // keep full-duplex mic capture open!
      if (headphonesModeRef.current || deviceRoutingModeRef.current === 'two_devices') {
        browserCaptureRef.current?.setEchoGated(false);
        captureRef.current?.setEchoGated(false);
        return;
      }
      // Single-device loudspeaker mode: gate mic capture during TTS playback + acoustic tail
      if (isSpeakingTts) {
        browserCaptureRef.current?.setEchoGated(true);
        captureRef.current?.setEchoGated(true);
      } else {
        echoCooldownTimerRef.current = setTimeout(() => {
          echoCooldownTimerRef.current = null;
          browserCaptureRef.current?.setEchoGated(false);
          captureRef.current?.setEchoGated(false);
        }, Math.max(ANTI_ECHO_COOLDOWN_MS, 380));
      }
    },
    [clearEchoCooldown]
  );

  const pushParticipantState = useCallback(
    (patch?: {
      name?: string;
      firstName?: string;
      lastName?: string;
      statusTitle?: string;
      shortBio?: string;
      photoDataUrl?: string;
      spokenLang?: string;
      targetLang?: string;
      micState?: ParticipantMicState;
      ttsEnabled?: boolean;
      subtitlesOnly?: boolean;
    }) => {
      const nextMic = patch?.micState ?? micStateRef.current;
      if (patch?.micState) {
        micStateRef.current = patch.micState;
        setMicState(patch.micState);
      }

      const activeSess = sessionInfoRef.current;
      if (!activeSess) return;

      const payload = {
        sessionId: activeSess.sessionId,
        guestToken: activeSess.guestToken,
        participantId,
        name: patch?.name ?? participantNameRef.current,
        firstName: patch?.firstName ?? participantFirstNameRef.current,
        lastName: patch?.lastName ?? participantLastNameRef.current,
        statusTitle: patch?.statusTitle ?? participantStatusRef.current,
        shortBio: patch?.shortBio ?? participantBioRef.current,
        photoDataUrl: patch?.photoDataUrl ?? participantPhotoRef.current,
        spokenLang: patch?.spokenLang ?? mySpokenLangRef.current,
        targetLang: patch?.targetLang ?? myTargetLangRef.current,
        micState: nextMic,
        ttsEnabled: patch?.ttsEnabled ?? ttsEnabledRef.current,
        subtitlesOnly: patch?.subtitlesOnly ?? subtitlesOnlyRef.current,
      };

      if (socketRef.current?.connected) {
        socketRef.current.emit('live:participant-update', payload);
      } else {
        void getAuthHeaders(true)
          .then((headers) =>
            fetch(
              `/api/live-interpreter/sessions/${encodeURIComponent(activeSess.sessionId)}/sync`,
              {
                method: 'POST',
                headers,
                body: JSON.stringify({
                  guestToken: activeSess.guestToken,
                  hostKey: activeSess.hostKey,
                  role: localRole,
                  participant: {
                    id: participantId,
                    name: payload.name,
                    firstName: payload.firstName,
                    lastName: payload.lastName,
                    statusTitle: payload.statusTitle,
                    shortBio: payload.shortBio,
                    photoDataUrl: payload.photoDataUrl,
                    spokenLang: payload.spokenLang,
                    targetLang: payload.targetLang,
                    micState: nextMic,
                    ttsEnabled: payload.ttsEnabled,
                    subtitlesOnly: payload.subtitlesOnly,
                  },
                }),
              }
            )
          )
          .catch(() => {});
      }
    },
    [getAuthHeaders, localRole, participantId]
  );

  const resolveSpeakerLanguages = useCallback(
    (speaker: BilingualSpeakerRole): { sourceLang: string; targetLang: string } => {
      if (hasExplicitLangOverrideRef.current || speaker === localRole) {
        const src = mySpokenLangRef.current || (speaker === 'user' ? userLangRef.current : interlocutorLangRef.current);
        let tgt =
          speaker === 'user' ? interlocutorLangRef.current : userLangRef.current;
        if (src === tgt) {
          tgt = src === 'fr' ? 'en' : 'fr';
        }
        return { sourceLang: src, targetLang: tgt };
      }
      const uLang = (userLangRef.current || 'fr').toLowerCase().trim();
      let iLang = (interlocutorLangRef.current || 'en').toLowerCase().trim();
      if (uLang === iLang) {
        iLang = uLang === 'fr' ? 'en' : 'fr';
      }
      if (speaker === 'user') {
        return { sourceLang: uLang, targetLang: iLang };
      }
      return { sourceLang: iLang, targetLang: uLang };
    },
    [localRole]
  );

  const shouldPlayLocalSpeakerTurnOnThisDevice = useCallback(
    (speaker: BilingualSpeakerRole): boolean => {
      if (isGuestMode) return false;
      const count = sessionInfoRef.current?.participantCount || 1;
      if (count >= 2) return false;
      if (deviceRoutingModeRef.current === 'two_devices' && speaker === localRole) {
        return false;
      }
      return true;
    },
    [isGuestMode, localRole]
  );

  const setTurnSynced = useCallback(
    (speaker: BilingualSpeakerRole | null, phase: BilingualTurnPhase) => {
      speakerRef.current = speaker;
      phaseRef.current = phase;
      setActiveSpeaker(speaker);
      setTurnPhase(phase);

      const activeSess = sessionInfoRef.current;
      if (activeSess && socketRef.current?.connected) {
        socketRef.current.emit('live:turn-update', {
          sessionId: activeSess.sessionId,
          guestToken: activeSess.guestToken,
          activeSpeaker: speaker,
          turnPhase: phase,
        });
      }
    },
    []
  );

  const syncPayloadToServerSession = useCallback(
    async (payload: Record<string, unknown>) => {
      if (accessStateRef.current !== 'ADMITTED') return;
      const activeSess = sessionInfoRef.current;
      if (!activeSess?.sessionId || !activeSess?.guestToken) return;
      try {
        const headers = await getAuthHeaders(true);
        const res = await fetch(
          `/api/live-interpreter/sessions/${encodeURIComponent(activeSess.sessionId)}/sync`,
          {
            method: 'POST',
            headers,
            body: JSON.stringify({
              guestToken: activeSess.guestToken,
              hostKey: activeSess.hostKey,
              role: localRole,
              participantId,
              ...payload,
            }),
          }
        );
        if (!res.ok) return;
        const data = await res.json();
        if (data?.session?.participantCount) {
          setSessionInfo((prev) =>
            prev
              ? {
                  ...prev,
                  participantCount: Number(data.session.participantCount || 1),
                }
              : prev
          );
        }
      } catch {
        // Ignore transient sync error
      }
    },
    [getAuthHeaders, localRole, participantId]
  );

  /**
   * Handles incoming turns from OTHER speakers in the room.
   * Picks THIS listener's own preferred language (`myTargetLang`) and speaks via FIFO queue!
   */
  const handleIncomingSubtitleEntry = useCallback(
    async (entry: LiveSubtitleEntry, opts?: { isHistoricalSeed?: boolean }) => {
      if (!entry?.id) return;

      const myTarget = (myTargetLangRef.current || (isGuestMode ? interlocutorLangRef.current : userLangRef.current)).toLowerCase();
      let localizedText = resolveTranslationForLanguage(entry, myTarget);
      const srcNorm = (entry.sourceText || '').trim().toLowerCase();
      const locNorm = (localizedText || '').trim().toLowerCase();
      const needsClientTranslation =
        !entry.isPartial &&
        Boolean(entry.sourceText?.trim()) &&
        (entry.sourceLang || '').toLowerCase() !== myTarget &&
        (!locNorm ||
          (locNorm === srcNorm && (!entry.translationsByLang || !entry.translationsByLang[myTarget])));

      // If speaker came from another language not yet translated into this listener's language,
      // translate immediately using the same reliable engine as Personal Interpreter!
      if (needsClientTranslation) {
        try {
          const mt =
            preferredTarget === 'client_local'
              ? await translateTextLocalOnnx({
                  text: entry.sourceText,
                  sourceLang: entry.sourceLang,
                  targetLang: myTarget,
                })
              : await translateTextFreeHybrid({
                  text: entry.sourceText,
                  sourceLang: entry.sourceLang,
                  targetLang: myTarget,
                  glossary: getPersonalDictionaryHintsForServer(entry.sourceLang),
                });
          if (mt.translatedText && mt.translatedText.trim()) {
            localizedText = mt.translatedText.trim();
            entry = {
              ...entry,
              translatedText: entry.targetLang === myTarget ? localizedText : entry.translatedText || localizedText,
              translationsByLang: {
                ...(entry.translationsByLang || {}),
                [myTarget]: localizedText,
              },
            };
          }
        } catch {
          // Keep fallback text
        }
      }

      const cleanText = (localizedText || '').trim();
      const canReplay =
        !entry.isPartial &&
        Boolean(cleanText) &&
        (browserTtsSupported || systemEngineModeRef.current === 'internal_server');
      const enrichedEntry: LiveSubtitleEntry = {
        ...entry,
        ttsReplayAvailable: entry.ttsReplayAvailable || canReplay,
      };

      if (canReplay) {
        const map = turnTtsTextMapRef.current;
        map.set(entry.id, { text: cleanText, lang: myTarget });
        if (map.size > MAX_CACHED_TURN_AUDIO) {
          const oldestKey = map.keys().next().value;
          if (oldestKey) map.delete(oldestKey);
        }
      }

      if (typeof entry.sequenceNumber === 'number' && entry.sequenceNumber > highestSequenceRef.current) {
        highestSequenceRef.current = entry.sequenceNumber;
      }

      const isFromThisParticipant = entry.speakerId
        ? entry.speakerId === participantId
        : entry.speakerRole === localRole;

      if (!isFromThisParticipant && !entry.isPartial) {
        lifecycleTrackerRef.current.mark(entry.id, 'audioReceived');
      }

      setSubtitles((prev) => upsertSubtitleIdempotent(prev, enrichedEntry));

      if (entry.isPartial || !cleanText) {
        return;
      }

      // Infinite loop & self-playback guard:
      if (isFromThisParticipant) {
        spokenTurnIdsRef.current.add(entry.id);
        return;
      }

      // Skip historical turns on initial page load (> 12s old) so reconnect doesn't replay history
      if (
        opts?.isHistoricalSeed &&
        Date.now() - (entry.createdAt || 0) > 12000
      ) {
        spokenTurnIdsRef.current.add(entry.id);
        return;
      }

      if (spokenTurnIdsRef.current.has(entry.id)) {
        return;
      }
      spokenTurnIdsRef.current.add(entry.id);

      // Respect Subtitles-Only & Mute audio settings
      if (!ttsEnabledRef.current || subtitlesOnlyRef.current) {
        return;
      }

      if (browserTtsRef.current && (browserTtsSupported || systemEngineModeRef.current === 'internal_server')) {
        const isOfflineMode = preferredTarget === 'client_local';
        const isStrictInternal = systemEngineModeRef.current === 'internal_server';
        echoGuardRef.current.recordSpokenOutput(cleanText);
        lifecycleTrackerRef.current.mark(entry.id, 'audioGenerated');

        setStatusNotice(
          `🔊 ${entry.speakerName || t('simplifyLive.ui.interlocutorFallback')} (${entry.sourceLang.toUpperCase()} → ${myTarget.toUpperCase()})`
        );

        void browserTtsRef.current
          .enqueueSpeak({
            text: cleanText,
            lang: myTarget,
            dedupeKey: `room_${entry.id}`,
            rememberForReplay: true,
            offlineOnly: isOfflineMode,
            strictInternalOnly: isStrictInternal,
            withChime: false,
            onStrictError: (code, msg) => {
              setEngineErrorCode(code || 'TTS_ENGINE_UNAVAILABLE');
              setErrorMessage(msg);
            },
            onLatencyMeasured: (ttsMs) => {
              const m: StageLatencyMetrics = {
                ...(entry.latencyMetrics || { recordedAt: Date.now() }),
                ttsMs,
                recordedAt: Date.now(),
              };
              latencyMonitorRef.current.record(m);
              setLastLatency(m);
            },
            onComplete: (spoken) => {
              if (spoken) {
                lifecycleTrackerRef.current.mark(entry.id, 'audioPlayed');
              }
            },
          })
          .catch(() => {});
      }
    },
    [browserTtsSupported, isGuestMode, localRole, participantId, preferredTarget]
  );

  const refreshCachedModelsList = useCallback(() => {
    setCachedModels(listCachedModels());
  }, []);

  const refreshServerStatus = useCallback(async (): Promise<BilingualBackendHealth | null> => {
    setIsLoadingMeta(true);
    refreshCachedModelsList();
    try {
      const [statusRes, langsRes] = await Promise.all([
        fetch('/api/live-interpreter/status'),
        fetch('/api/live-interpreter/languages'),
      ]);
      let latestHealth: BilingualBackendHealth | null = null;
      if (statusRes.ok) {
        const s = await parseJsonSafe<{ health?: BilingualBackendHealth }>(
          statusRes,
          t('simplifyLive.errors.statusReadFailed')
        );
        if (s.health) {
          latestHealth = s.health;
          setBackendStatus(s.health);
        }
      }
      if (langsRes.ok) {
        const l = await parseJsonSafe<{ languages?: LiveLanguageCapability[] }>(
          langsRes,
          t('simplifyLive.errors.languagesLoadFailed')
        );
        if (Array.isArray(l.languages)) setLanguages(l.languages);
      }
      return latestHealth;
    } catch {
      const fallback: BilingualBackendHealth = {
        reachable: false,
        operational: false,
        profile: 'cpu',
        gpuTtsEnabled: false,
        detail: t('simplifyLive.errors.serverUnreachable'),
      };
      setBackendStatus(fallback);
      return fallback;
    } finally {
      setIsLoadingMeta(false);
    }
  }, [refreshCachedModelsList, t]);

  const retryInternalEngines = useCallback(async (): Promise<boolean> => {
    setEngineErrorCode(null);
    setErrorMessage(null);
    setStatusNotice(`🔄 ${t('simplifyLive.common.checkingInternalEngines')}`);
    const health = await refreshServerStatus();
    if (health?.operational) {
      setPipelineStateSynced('IDLE');
      setStatusNotice(`✅ ${t('simplifyLive.common.internalEnginesOperational')}`);
      return true;
    }
    const nextCode = !health?.reachable
      ? 'ASR_ENGINE_UNAVAILABLE'
      : !health.engines?.asr?.ready
        ? 'ASR_ENGINE_UNAVAILABLE'
        : !health.engines?.mt?.ready
          ? 'MT_ENGINE_UNAVAILABLE'
          : 'TTS_ENGINE_UNAVAILABLE';
    setEngineErrorCode(nextCode);
    setErrorMessage(
      health?.detail || t('simplifyLive.common.internalEnginesNotReady')
    );
    setStatusNotice(null);
    return false;
  }, [refreshServerStatus, setPipelineStateSynced, t]);

  const stopMicManually = useCallback(() => {
    clearClauseFlushTimer();
    continuousSpeakerRoleRef.current = null;
    setRecoveryInfo(null);
    if (browserCaptureRef.current?.isActive()) {
      setMicLevel(0);
      setSpeechDetected(false);
      browserCaptureRef.current.stopAndFlush();
      pushParticipantState({ micState: 'turn_ended' });
      return;
    }
    if (captureRef.current?.isActive()) {
      captureRef.current.stop(true);
      setMicLevel(0);
      setSpeechDetected(false);
      setLiveDraft(null);
      pushParticipantState({ micState: 'turn_ended' });
      setTurnSynced(null, 'idle');
      setPipelineStateSynced('STOPPED');
      setStatusNotice(t('simplifyLive.bilingual.micMuted'));
      return;
    }
    pushParticipantState({ micState: 'turn_ended' });
    setTurnSynced(null, 'idle');
    setPipelineStateSynced('STOPPED');
  }, [clearClauseFlushTimer, pushParticipantState, setPipelineStateSynced, setTurnSynced, t]);

  const interruptAll = useCallback(
    (broadcastToRoom = true) => {
      clearEchoCooldown();
      clearClauseFlushTimer();
      continuousSpeakerRoleRef.current = null;
      setRecoveryInfo(null);
      abortRef.current?.abort();
      abortRef.current = null;
      captureRef.current?.stop(false);
      browserCaptureRef.current?.abort();
      playerRef.current?.stop();
      browserTtsRef.current?.stop();
      setMicLevel(0);
      setSpeechDetected(false);
      setLiveDraft(null);
      setIsTranslatingStream(false);
      pushParticipantState({ micState: 'turn_ended' });

      const activeSess = sessionInfoRef.current;
      if (broadcastToRoom && activeSess && socketRef.current?.connected) {
        socketRef.current.emit('live:barge-in', {
          sessionId: activeSess.sessionId,
          guestToken: activeSess.guestToken,
          byRole: localRole,
        });
      }
      setTurnSynced(null, 'idle');
      setPipelineStateSynced('STOPPED');
    },
    [
      clearClauseFlushTimer,
      clearEchoCooldown,
      localRole,
      pushParticipantState,
      setPipelineStateSynced,
      setTurnSynced,
    ]
  );

  const updateAccessStateSynced = useCallback(
    (next: ConferenceAccessState, message?: string | null) => {
      accessStateRef.current = next;
      setAccessState(next);
      if (message !== undefined) {
        setAccessMessage(message);
      }
    },
    []
  );

  const syncServerClock = useCallback((serverNow?: number) => {
    if (typeof serverNow === 'number' && Number.isFinite(serverNow) && serverNow > 0) {
      setServerClockOffsetMs(serverNow - Date.now());
    }
  }, []);

  const syncRoomMemoryWordCount = useCallback(() => {
    const words = pendingRoomClausesMemoryRef.current.reduce(
      (sum, item) => sum + item.clauseText.split(/\s+/).filter(Boolean).length,
      0
    );
    setPendingMemoryWordCount(words);
  }, []);

  const applyRemoteSessionSnapshot = useCallback(
    (state: RemoteRoomSnapshotPayload, isInitialSeed = false) => {
      if (typeof state.serverNow === 'number') {
        syncServerClock(state.serverNow);
      }
      if (state.conference) {
        setConference(state.conference);
        if (typeof state.conference.serverNow === 'number') {
          syncServerClock(state.conference.serverNow);
        }
      }
      if (Array.isArray(state.waitingParticipants)) {
        setWaitingParticipants(state.waitingParticipants);
      }
      if (state.clearedAt && state.clearedAt > lastClearedAtRef.current) {
        lastClearedAtRef.current = state.clearedAt;
        highestSequenceRef.current = 0;
        setSubtitles([]);
        turnAudioMapRef.current.clear();
        turnTtsTextMapRef.current.clear();
        spokenTurnIdsRef.current.clear();
      }

      if (state.userLang && state.userLang !== userLangRef.current) {
        userLangRef.current = state.userLang;
        setUserLang(state.userLang);
      }
      if (state.interlocutorLang && state.interlocutorLang !== interlocutorLangRef.current) {
        interlocutorLangRef.current = state.interlocutorLang;
        setInterlocutorLang(state.interlocutorLang);
      }

      if (state.moderationMode) {
        setModerationModeState(state.moderationMode);
      }
      if (typeof state.entriesLocked === 'boolean') {
        setEntriesLocked(state.entriesLocked);
      }
      if (typeof state.speakRequestsEnabled === 'boolean') {
        setSpeakRequestsEnabled(state.speakRequestsEnabled);
      }
      if (typeof state.allMicsMuted === 'boolean') {
        setAllMicsMuted(state.allMicsMuted);
      }
      if (state.floorHolderId !== undefined) {
        setFloorHolderId(state.floorHolderId ?? null);
      }
      if (Array.isArray(state.activeSpeakerIds)) {
        setActiveSpeakerIds(state.activeSpeakerIds);
      }
      if (Array.isArray(state.participants)) {
        setParticipants(state.participants);
        const meInList = state.participants.find((p) => p.id === participantId);
        if (meInList?.meetingRole) {
          setServerMeetingRole(meInList.meetingRole);
          setServerCollaboratorPermissions(meInList.collaboratorPermissions || []);
        }
      }
      if (Array.isArray(state.collaborators)) {
        setCollaborators(state.collaborators);
      }
      if (state.myMeetingRole) {
        setServerMeetingRole(state.myMeetingRole);
      }
      if (Array.isArray(state.myCollaboratorPermissions)) {
        setServerCollaboratorPermissions(state.myCollaboratorPermissions);
      }
      if (state.hostKey && !sessionInfoRef.current?.hostKey) {
        setSessionInfo((prev) => {
          if (!prev) return prev;
          const next = { ...prev, hostKey: state.hostKey };
          sessionInfoRef.current = next;
          return next;
        });
      }
      if (Array.isArray(state.raiseHandQueue)) {
        setRaiseHandQueue(state.raiseHandQueue);
      }

      if (Array.isArray(state.turns)) {
        for (const turn of state.turns) {
          void handleIncomingSubtitleEntry(turn, { isHistoricalSeed: isInitialSeed });
        }
      }

      if (typeof state.participantCount === 'number') {
        setSessionInfo((prev) =>
          prev
            ? {
                ...prev,
                participantCount: Math.max(1, state.participantCount || 1),
              }
            : prev
        );
      }
    },
    [handleIncomingSubtitleEntry, participantId, syncServerClock]
  );

  const attachSocketToSession = useCallback(
    (sid: string, tok: string, hKey?: string) => {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }

      initialHistorySeededRef.current = false;
      const nextSessionInfo: LiveRoomSessionInfo = {
        sessionId: sid,
        guestToken: tok,
        hostKey: hKey,
        participantCount: 1,
        socketConnected: false,
      };
      sessionInfoRef.current = nextSessionInfo;
      setLiveInferenceSessionCredentials(sid, tok);
      setSessionInfo(nextSessionInfo);
      setConferenceWarning(null);
      setAuthRequiredToOrganize(false);

      const socket = io('/live-interpreter', {
        path: '/socket.io',
        transports: ['websocket', 'polling'],
        reconnection: true,
        reconnectionAttempts: Infinity,
        reconnectionDelay: 600,
      });
      socketRef.current = socket;

      const emitJoin = async () => {
        let idToken: string | undefined;
        try {
          const fresh = await authService.getFreshToken();
          if (fresh) idToken = fresh;
        } catch {}
        socket.emit('live:join', {
          sessionId: sid,
          guestToken: tok,
          hostKey: sessionInfoRef.current?.hostKey || hKey,
          idToken,
          role: localRole,
          participantId,
          participantName: participantNameRef.current,
          firstName: participantFirstNameRef.current,
          lastName: participantLastNameRef.current,
          statusTitle: participantStatusRef.current,
          shortBio: participantBioRef.current,
          photoDataUrl: participantPhotoRef.current,
          spokenLang: mySpokenLangRef.current,
          targetLang: myTargetLangRef.current,
          ttsEnabled: ttsEnabledRef.current,
          subtitlesOnly: subtitlesOnlyRef.current,
        });
      };

      socket.on('connect', () => {
        setSessionInfo((prev) => (prev ? { ...prev, socketConnected: true } : prev));
        void emitJoin();
      });

      socket.on('disconnect', () => {
        setSessionInfo((prev) => (prev ? { ...prev, socketConnected: false } : prev));
      });

      socket.on('live:state', (state: RemoteRoomSnapshotPayload) => {
        const isFirstSeed = !initialHistorySeededRef.current;
        initialHistorySeededRef.current = true;
        const isOwnerResolved =
          state.myMeetingRole === 'organizer' || Boolean(state.hostKey) || Boolean(hKey);
        if (state.conference?.status === 'ENDED' && !isOwnerResolved) {
          updateAccessStateSynced('ENDED');
        } else if (state.conference?.status === 'CANCELLED') {
          updateAccessStateSynced('CANCELLED');
        } else {
          updateAccessStateSynced('ADMITTED', null);
        }
        applyRemoteSessionSnapshot(state, isFirstSeed);
      });

      socket.on(
        'live:access-denied',
        (payload: {
          accessState?: ConferenceAccessState;
          error?: string;
          conference?: ConferenceMetadata;
          serverNow?: number;
        }) => {
          syncServerClock(payload?.serverNow ?? payload?.conference?.serverNow);
          if (payload?.conference) {
            setConference(payload.conference);
          }
          const nextState = payload?.accessState || 'LINK_REVOKED';
          updateAccessStateSynced(nextState, payload?.error || null);
          if (nextState !== 'ADMITTED') {
            continuousSpeakerRoleRef.current = null;
            captureRef.current?.stop(false);
            browserCaptureRef.current?.abort();
            playerRef.current?.stop();
            browserTtsRef.current?.stop();
            setMicLevel(0);
            setSpeechDetected(false);
            setLiveDraft(null);
            micStateRef.current = 'turn_ended';
            setMicState('turn_ended');
          }
        }
      );

      socket.on(
        'live:waiting-room-updated',
        (payload: {
          waitingParticipants?: WaitingParticipantEntry[];
          conference?: ConferenceMetadata;
        }) => {
          if (Array.isArray(payload?.waitingParticipants)) {
            setWaitingParticipants(payload.waitingParticipants);
          }
          if (payload?.conference) {
            setConference(payload.conference);
            syncServerClock(payload.conference.serverNow);
          }
        }
      );

      socket.on(
        'live:admission-granted',
        (payload: { conference?: ConferenceMetadata }) => {
          if (payload?.conference) {
            setConference(payload.conference);
            syncServerClock(payload.conference.serverNow);
          }
          updateAccessStateSynced('ADMITTED', null);
          setStatusNotice(`✅ ${t('simplifyLive.bilingual.entryApproved')}`);
          emitJoin();
        }
      );

      socket.on(
        'live:admission-rejected',
        (payload: { message?: string }) => {
          updateAccessStateSynced(
            'REJECTED',
            payload?.message || t('simplifyLive.guest.rejectedDefaultMsg')
          );
        }
      );

      socket.on('live:kicked', (payload: { message?: string }) => {
        continuousSpeakerRoleRef.current = null;
        captureRef.current?.stop(false);
        browserCaptureRef.current?.abort();
        playerRef.current?.stop();
        browserTtsRef.current?.stop();
        setMicLevel(0);
        setSpeechDetected(false);
        setLiveDraft(null);
        micStateRef.current = 'turn_ended';
        setMicState('turn_ended');
        updateAccessStateSynced(
          'KICKED',
          payload?.message || t('simplifyLive.guest.kickedDefaultMsg')
        );
      });

      socket.on(
        'live:conference-opened',
        (payload: { conference?: ConferenceMetadata; message?: string }) => {
          if (payload?.conference) {
            setConference(payload.conference);
            syncServerClock(payload.conference.serverNow);
          }
          if (payload?.message) {
            setStatusNotice(`🟢 ${payload.message}`);
          }
          if (isGuestMode && accessStateRef.current === 'SCHEDULED') {
            emitJoin();
          }
        }
      );

      socket.on(
        'live:conference-updated',
        (payload: { conference?: ConferenceMetadata }) => {
          if (payload?.conference) {
            setConference(payload.conference);
            syncServerClock(payload.conference.serverNow);
          }
        }
      );

      socket.on(
        'live:conference-warning',
        (payload: {
          minutesRemaining?: number;
          message?: string;
          conference?: ConferenceMetadata;
        }) => {
          if (payload?.conference) {
            setConference(payload.conference);
            syncServerClock(payload.conference.serverNow);
          }
          if (payload?.message && typeof payload.minutesRemaining === 'number') {
            setConferenceWarning({
              minutesRemaining: payload.minutesRemaining,
              message: payload.message,
            });
            setStatusNotice(`⏱️ ${payload.message}`);
          }
        }
      );

      socket.on(
        'live:conference-extended',
        (payload: { conference?: ConferenceMetadata; message?: string }) => {
          if (payload?.conference) {
            setConference(payload.conference);
            syncServerClock(payload.conference.serverNow);
          }
          setConferenceWarning(null);
          if (payload?.message) {
            setStatusNotice(`⏱️ ${payload.message}`);
          }
        }
      );

      socket.on(
        'live:conference-ended',
        (payload: {
          reason?: string;
          message?: string;
          conference?: ConferenceMetadata;
        }) => {
          if (payload?.conference) {
            setConference(payload.conference);
            syncServerClock(payload.conference.serverNow);
          }
          continuousSpeakerRoleRef.current = null;
          abortRef.current?.abort();
          captureRef.current?.stop(false);
          browserCaptureRef.current?.abort();
          playerRef.current?.stop();
          browserTtsRef.current?.stop();
          setMicLevel(0);
          setSpeechDetected(false);
          setLiveDraft(null);
          setIsTranslatingStream(false);
          micStateRef.current = 'turn_ended';
          setMicState('turn_ended');
          speakerRef.current = null;
          phaseRef.current = 'idle';
          setActiveSpeaker(null);
          setTurnPhase('idle');
          setPipelineStateSynced('STOPPED');
          const endedState: ConferenceAccessState =
            payload?.reason === 'cancelled' ? 'CANCELLED' : 'ENDED';
          updateAccessStateSynced(
            endedState,
            payload?.message || t('simplifyLive.guest.endedDefaultMsg')
          );
        }
      );

      socket.on('live:error', (payload: { errorCode?: string; error?: string }) => {
        if (payload?.error) setErrorMessage(payload.error);
      });

      socket.on(
        'live:presence',
        (payload: {
          conference?: ConferenceMetadata;
          participantCount?: number;
          participants?: MeetingParticipant[];
          collaborators?: MeetingCollaboratorRecord[];
          raiseHandQueue?: RaiseHandEntry[];
          moderationMode?: MeetingModerationMode;
          entriesLocked?: boolean;
          speakRequestsEnabled?: boolean;
          allMicsMuted?: boolean;
          floorHolderId?: string | null;
          activeSpeakerIds?: string[];
        }) => {
          if (payload?.conference) {
            setConference(payload.conference);
            syncServerClock(payload.conference.serverNow);
          }
          setSessionInfo((prev) =>
            prev
              ? {
                  ...prev,
                  participantCount: Number(payload.participantCount || prev.participantCount || 1),
                }
              : prev
          );
          if (Array.isArray(payload.participants)) {
            setParticipants(payload.participants);
            const meInList = payload.participants.find((p) => p.id === participantId);
            if (meInList?.meetingRole) {
              setServerMeetingRole(meInList.meetingRole);
              setServerCollaboratorPermissions(meInList.collaboratorPermissions || []);
            }
          }
          if (Array.isArray(payload.collaborators)) {
            setCollaborators(payload.collaborators);
          }
          if (Array.isArray(payload.raiseHandQueue)) setRaiseHandQueue(payload.raiseHandQueue);
          if (payload.moderationMode) setModerationModeState(payload.moderationMode);
          if (typeof payload.entriesLocked === 'boolean') setEntriesLocked(payload.entriesLocked);
          if (typeof payload.speakRequestsEnabled === 'boolean') {
            setSpeakRequestsEnabled(payload.speakRequestsEnabled);
          }
          if (typeof payload.allMicsMuted === 'boolean') setAllMicsMuted(payload.allMicsMuted);
          if (payload.floorHolderId !== undefined) setFloorHolderId(payload.floorHolderId ?? null);
          if (Array.isArray(payload.activeSpeakerIds)) {
            setActiveSpeakerIds(payload.activeSpeakerIds);
          }
        }
      );

      socket.on(
        'live:subtitle-upserted',
        (payload: { entry?: LiveSubtitleEntry; senderSocketId?: string }) => {
          if (!payload?.entry) return;
          void handleIncomingSubtitleEntry(payload.entry, { isHistoricalSeed: false });
        }
      );

      socket.on(
        'live:force-mute',
        (payload: { targetParticipantIds?: string[]; reason?: string }) => {
          const targets = payload?.targetParticipantIds || [];
          if (targets.includes(participantId)) {
            continuousSpeakerRoleRef.current = null;
            captureRef.current?.stop(false);
            browserCaptureRef.current?.abort();
            setMicLevel(0);
            setSpeechDetected(false);
            setLiveDraft(null);
            micStateRef.current = 'turn_ended';
            setMicState('turn_ended');
            setTurnSynced(null, 'idle');
            if (payload?.reason !== 'conference_ended') {
              setStatusNotice(`🔇 ${t('simplifyLive.bilingual.mutedByModerator')}`);
            }
          }
        }
      );

      socket.on('live:floor-granted', (payload: { participantId?: string }) => {
        if (payload?.participantId === participantId) {
          setErrorMessage(null);
          setStatusNotice(`🎤 ${t('simplifyLive.bilingual.floorGrantedByModerator')}`);
        }
      });

      socket.on(
        'live:speak-request-rejected',
        (payload: { participantId?: string; message?: string }) => {
          if (payload?.participantId === participantId) {
            setStatusNotice(
              `✋ ${payload.message || 'Votre demande de parole a été refusée par l’organisateur.'}`
            );
          }
        }
      );

      socket.on(
        'live:collaborator-updated',
        (payload: {
          participantId?: string;
          meetingRole?: MeetingRole;
          permissions?: MeetingCollaboratorPermission[];
          revoked?: boolean;
        }) => {
          if (payload?.participantId === participantId) {
            if (payload.revoked || payload.meetingRole === 'participant') {
              setServerMeetingRole('participant');
              setServerCollaboratorPermissions([]);
              setStatusNotice('ℹ️ Vos droits de collaborateur pour cette réunion ont été révoqués.');
            } else if (payload.meetingRole === 'collaborator') {
              setServerMeetingRole('collaborator');
              setServerCollaboratorPermissions(payload.permissions || []);
              setStatusNotice(
                '🤝 Vous avez été nommé collaborateur de cette réunion avec des permissions déléguées.'
              );
            }
          }
        }
      );

      socket.on(
        'live:floor-yielded',
        (payload: { participantId?: string; senderSocketId?: string }) => {
          if (payload?.participantId && payload.participantId !== participantId) {
            setStatusNotice(`🤝 ${t('simplifyLive.bilingual.participantYieldedFloor')}`);
          }
        }
      );

      socket.on(
        'live:turn-updated',
        (payload: {
          activeSpeaker?: BilingualSpeakerRole | null;
          turnPhase?: BilingualTurnPhase;
          senderSocketId?: string;
        }) => {
          if (payload.senderSocketId && payload.senderSocketId === socket.id) return;
          if (
            continuousSpeakerRoleRef.current ||
            phaseRef.current === 'speaking' ||
            phaseRef.current === 'listening'
          ) {
            return;
          }
          speakerRef.current = payload.activeSpeaker ?? null;
          phaseRef.current = payload.turnPhase ?? 'idle';
          setActiveSpeaker(payload.activeSpeaker ?? null);
          setTurnPhase(payload.turnPhase ?? 'idle');
        }
      );

      socket.on('live:barge-in', (payload: { senderSocketId?: string }) => {
        if (payload.senderSocketId && payload.senderSocketId === socket.id) return;
        clearEchoCooldown();
        continuousSpeakerRoleRef.current = null;
        abortRef.current?.abort();
        captureRef.current?.stop(false);
        browserCaptureRef.current?.abort();
        playerRef.current?.stop();
        browserTtsRef.current?.stop();
        setMicLevel(0);
        setSpeechDetected(false);
        setLiveDraft(null);
        micStateRef.current = 'turn_ended';
        setMicState('turn_ended');
        speakerRef.current = null;
        phaseRef.current = 'idle';
        setActiveSpeaker(null);
        setTurnPhase('idle');
        setStatusNotice(t('simplifyLive.bilingual.turnInterrupted'));
      });

      socket.on(
        'live:languages-updated',
        (payload: { userLang?: string; interlocutorLang?: string; senderSocketId?: string }) => {
          if (payload.senderSocketId && payload.senderSocketId === socket.id) return;
          if (payload.userLang) {
            userLangRef.current = payload.userLang;
            setUserLang(payload.userLang);
          }
          if (payload.interlocutorLang) {
            interlocutorLangRef.current = payload.interlocutorLang;
            setInterlocutorLang(payload.interlocutorLang);
          }
        }
      );

      socket.on(
        'live:auto-alternate-updated',
        (payload: { autoAlternate?: boolean; senderSocketId?: string }) => {
          if (payload.senderSocketId && payload.senderSocketId === socket.id) return;
          setAutoAlternateState(Boolean(payload.autoAlternate));
        }
      );

      socket.on('live:cleared', () => {
        lastClearedAtRef.current = Date.now();
        highestSequenceRef.current = 0;
        setSubtitles([]);
        setLiveDraft(null);
        turnAudioMapRef.current.clear();
        turnTtsTextMapRef.current.clear();
        spokenTurnIdsRef.current.clear();
        playerRef.current?.clearHistory();
        browserTtsRef.current?.clearHistory();
      });
    },
    [
      applyRemoteSessionSnapshot,
      clearEchoCooldown,
      handleIncomingSubtitleEntry,
      isGuestMode,
      localRole,
      participantId,
      setPipelineStateSynced,
      setTurnSynced,
      syncServerClock,
      updateAccessStateSynced,
    ]
  );

  // Continuous HTTP + Firestore room sync loop (delta polling: 10s when WS active, 2.5s when disconnected or gated)
  useEffect(() => {
    if (!sessionInfo?.sessionId || !sessionInfo?.guestToken) return;
    let active = true;

    const pollRoom = async () => {
      if (!active) return;
      try {
        const hostKeyParam = sessionInfo.hostKey
          ? `&hostKey=${encodeURIComponent(sessionInfo.hostKey)}`
          : '';
        const headers = await getAuthHeaders(false);
        const res = await fetch(
          `/api/live-interpreter/sessions/${encodeURIComponent(
            sessionInfo.sessionId
          )}?token=${encodeURIComponent(sessionInfo.guestToken)}&role=${encodeURIComponent(
            localRole
          )}&participantId=${encodeURIComponent(participantId)}${hostKeyParam}&sinceSeq=${
            highestSequenceRef.current
          }&knownClearedAt=${lastClearedAtRef.current}&_t=${Date.now()}`,
          { cache: 'no-store', headers }
        );
        if (!active) return;
        const data = await res.json().catch(() => null);
        if (!data || !active) return;

        syncServerClock(data.serverNow ?? data.conference?.serverNow);
        if (data.conference) {
          setConference(data.conference);
        }

        if (!res.ok || data.allowed === false) {
          const nextAccess: ConferenceAccessState =
            data.accessState ||
            (res.status === 404
              ? 'NOT_FOUND'
              : res.status === 403
                ? 'LINK_REVOKED'
                : 'ENDED');
          updateAccessStateSynced(nextAccess, data.error || null);
          return;
        }

        const wasGated = accessStateRef.current !== 'ADMITTED';
        if (data.session && active) {
          const isOwnerResolved =
            data.session.myMeetingRole === 'organizer' ||
            Boolean(data.session.hostKey) ||
            Boolean(sessionInfo.hostKey);
          if (data.session.conference?.status === 'ENDED' && !isOwnerResolved) {
            updateAccessStateSynced('ENDED');
          } else {
            updateAccessStateSynced('ADMITTED', null);
          }
          const isFirstSeed = !initialHistorySeededRef.current;
          initialHistorySeededRef.current = true;
          applyRemoteSessionSnapshot(data.session, isFirstSeed);
          if (wasGated && socketRef.current?.connected) {
            let idToken: string | undefined;
            try {
              const fresh = await authService.getFreshToken();
              if (fresh) idToken = fresh;
            } catch {}
            socketRef.current.emit('live:join', {
              sessionId: sessionInfo.sessionId,
              guestToken: sessionInfo.guestToken,
              hostKey: data.session.hostKey || sessionInfo.hostKey,
              idToken,
              role: localRole,
              participantId,
              participantName: participantNameRef.current,
              firstName: participantFirstNameRef.current,
              lastName: participantLastNameRef.current,
              statusTitle: participantStatusRef.current,
              shortBio: participantBioRef.current,
              photoDataUrl: participantPhotoRef.current,
              spokenLang: mySpokenLangRef.current,
              targetLang: myTargetLangRef.current,
              ttsEnabled: ttsEnabledRef.current,
              subtitlesOnly: subtitlesOnlyRef.current,
            });
          }
        }
      } catch {
        // Ignore transient errors during poll
      }
    };

    const isTerminalState =
      accessState === 'NOT_FOUND' ||
      accessState === 'ENDED' ||
      accessState === 'CANCELLED' ||
      accessState === 'LINK_REVOKED' ||
      accessState === 'REJECTED' ||
      accessState === 'KICKED';

    if (isTerminalState) {
      return;
    }

    void pollRoom();
    const isGated = accessState !== 'ADMITTED';
    const intervalMs =
      sessionInfo.socketConnected && !isGated
        ? ROOM_SYNC_CONNECTED_INTERVAL_MS
        : ROOM_SYNC_DISCONNECTED_INTERVAL_MS;
    const interval = setInterval(() => {
      void pollRoom();
    }, intervalMs);

    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [
    accessState,
    applyRemoteSessionSnapshot,
    getAuthHeaders,
    localRole,
    participantId,
    sessionInfo?.guestToken,
    sessionInfo?.hostKey,
    sessionInfo?.sessionId,
    sessionInfo?.socketConnected,
    syncServerClock,
    updateAccessStateSynced,
  ]);

  const createFreshSession = useCallback(async () => {
    try {
      const headers = await getAuthHeaders(true);
      const res = await fetch('/api/live-interpreter/sessions', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          userLang: userLangRef.current,
          interlocutorLang: interlocutorLangRef.current,
          autoAlternate: false,
          moderationMode: 'free',
          hostParticipantId: participantId,
          hostName: participantNameRef.current,
        }),
      });
      if (res.status === 401) {
        setAuthRequiredToOrganize(true);
        setErrorMessage(
          'Connectez-vous à votre compte Simplify pour créer et organiser une réunion.'
        );
        return null;
      }
      if (!res.ok) return null;
      const json = await parseJsonSafe<{
        session?: {
          sessionId: string;
          guestToken: string;
          hostKey?: string;
          conference?: ConferenceMetadata;
        };
      }>(res, t('simplifyLive.errors.sessionCreateFailed'));
      if (json.session?.sessionId && json.session?.guestToken) {
        setAuthRequiredToOrganize(false);
        setServerMeetingRole('organizer');
        if (json.session.conference) {
          setConference(json.session.conference);
          syncServerClock(json.session.conference.serverNow);
        }
        if (!isGuestMode && typeof sessionStorage !== 'undefined') {
          sessionStorage.setItem(
            HOST_SESSION_STORAGE_KEY,
            JSON.stringify({
              sessionId: json.session.sessionId,
              guestToken: json.session.guestToken,
              hostKey: json.session.hostKey,
            })
          );
        }
        return json.session;
      }
      return null;
    } catch {
      return null;
    }
  }, [getAuthHeaders, isGuestMode, participantId, syncServerClock, t]);

  useEffect(() => {
    void refreshServerStatus();
    void fetchSystemEngineMode().then(({ mode, enabledModes: allowed }) => {
      setEnabledModes(allowed);
      setSystemEngineMode(mode);
      setPreferredTarget(mode === 'client_local' ? 'client_local' : 'internal_server');
    });
    const unsubscribeMode = subscribeSystemEngineMode((nextMode, config) => {
      setEnabledModes(config.enabledModes);
      setSystemEngineMode(nextMode);
      setPreferredTarget(nextMode === 'client_local' ? 'client_local' : 'internal_server');
    });

    const unsubscribeRegistry = subscribeLocalOnnxRegistry(() => {
      setDownloadedOnnxIds(listDownloadedOnnxIds());
    });

    const unsubscribeHeadphones = subscribeHeadphoneStatus((connected) => {
      if (connected) {
        headphonesModeRef.current = true;
        setHeadphonesMode(true);
      }
    });

    void prewarmOfflineTtsAudioCache([userLang, interlocutorLang]);

    const capture = new LiveMicrophoneCapture();
    const browserCapture = new LiveBrowserSpeechCapture();
    const player = new LiveAudioPlayer();
    const browserTts = new LiveBrowserSpeechSynthesizer();
    captureRef.current = capture;
    browserCaptureRef.current = browserCapture;
    playerRef.current = player;
    browserTtsRef.current = browserTts;

    const unsubTts = browserTts.onSpeakingStateChange((speaking) => {
      syncEchoGateForTtsPlayback(speaking);
      if (speaking) {
        setPipelineStateSynced('PLAYING');
      } else if (continuousSpeakerRoleRef.current) {
        setPipelineStateSynced('LISTENING');
      } else if (pipelineStateRef.current === 'PLAYING') {
        setPipelineStateSynced('IDLE');
      }
    });
    const unsubPlayer = player.onPlaybackStateChange((playing) => {
      syncEchoGateForTtsPlayback(playing);
      if (playing) {
        setPipelineStateSynced('PLAYING');
      } else if (continuousSpeakerRoleRef.current) {
        setPipelineStateSynced('LISTENING');
      } else if (pipelineStateRef.current === 'PLAYING') {
        setPipelineStateSynced('IDLE');
      }
    });

    const handlePlaybackIssue = (issue: PlaybackIssueCode, message: string) => {
      if (issue === 'AUTOPLAY_BLOCKED') {
        setAutoplayBlocked(true);
        setStatusNotice(message);
      } else if (issue === 'TTS_STALL' || issue === 'PLAYBACK_ERROR') {
        setStatusNotice(message);
      }
    };
    const unsubTtsIssue = browserTts.onPlaybackIssue(handlePlaybackIssue);
    const unsubPlayerIssue = player.onPlaybackIssue(handlePlaybackIssue);

    let cancelled = false;

    const bootstrap = async () => {
      let sid = options?.externalSessionId;
      let tok = options?.externalGuestToken;
      let hKey: string | undefined = options?.externalHostKey;

      if (!sid || !tok) {
        if (options?.deferAutoCreate) {
          return;
        }
        if (typeof sessionStorage !== 'undefined') {
          try {
            const savedRaw = sessionStorage.getItem(HOST_SESSION_STORAGE_KEY);
            if (savedRaw) {
              const saved = JSON.parse(savedRaw) as {
                sessionId?: string;
                guestToken?: string;
                hostKey?: string;
              };
              if (saved.sessionId && saved.guestToken) {
                const hk = saved.hostKey ? `&hostKey=${encodeURIComponent(saved.hostKey)}` : '';
                const headers = await getAuthHeaders(false);
                const probe = await fetch(
                  `/api/live-interpreter/sessions/${encodeURIComponent(
                    saved.sessionId
                  )}?token=${encodeURIComponent(saved.guestToken)}&role=${encodeURIComponent(
                    localRole
                  )}&participantId=${encodeURIComponent(participantId)}${hk}`,
                  { headers }
                );
                if (probe.ok) {
                  const probeJson = await probe.json().catch(() => null);
                  if (probeJson?.conference?.status !== 'ENDED' && probeJson?.conference?.status !== 'CANCELLED') {
                    sid = saved.sessionId;
                    tok = saved.guestToken;
                    hKey = probeJson?.session?.hostKey || saved.hostKey;
                  }
                }
              }
            }
          } catch {}
        }

        if (!sid || !tok) {
          const created = await createFreshSession();
          sid = created?.sessionId;
          tok = created?.guestToken;
          hKey = created?.hostKey;
        }
      }

      if (!cancelled && sid && tok) {
        attachSocketToSession(sid, tok, hKey);
      }
    };

    void bootstrap();

    return () => {
      cancelled = true;
      unsubTts();
      unsubPlayer();
      unsubTtsIssue();
      unsubPlayerIssue();
      unsubscribeMode();
      unsubscribeRegistry();
      unsubscribeHeadphones();
      clearEchoCooldown();
      clearClauseFlushTimer();
      abortRef.current?.abort();
      capture.stop(false);
      browserCapture.abort();
      player.clearHistory();
      browserTts.clearHistory();
      socketRef.current?.disconnect();
      socketRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const asrLanguages = useMemo(
    () => languages.filter((l) => l.asr.supported && l.mt.supported),
    [languages]
  );

  const targetLanguages = useMemo(
    () => languages.filter((l) => l.mt.supported),
    [languages]
  );

  const emitSubtitleToRoom = useCallback(
    (entry: LiveSubtitleEntry) => {
      const activeSess = sessionInfoRef.current;
      // Never send client-local sequenceNumber to server so the server issues a strictly monotonic room sequenceNumber
      const wireEntry: LiveSubtitleEntry = { ...entry };
      delete (wireEntry as Partial<LiveSubtitleEntry>).sequenceNumber;

      if (activeSess && socketRef.current?.connected) {
        const emitStartedAt = performance.now();
        let acked = false;
        // Watchdog: if WebSocket ack does not arrive within 1200ms for a finalized turn, persist via HTTP sync too
        const fallbackTimer = !entry.isPartial
          ? setTimeout(() => {
              if (!acked) {
                void syncPayloadToServerSession({ entry: wireEntry });
              }
            }, 1200)
          : null;

        socketRef.current.emit(
          'live:subtitle-upsert',
          {
            sessionId: activeSess.sessionId,
            guestToken: activeSess.guestToken,
            entry: wireEntry,
          },
          (ack?: {
            ok?: boolean;
            entry?: LiveSubtitleEntry;
            broadcastMs?: number;
            error?: string;
          }) => {
            if (fallbackTimer) clearTimeout(fallbackTimer);
            if (ack?.ok) {
              acked = true;
              const broadcastMs = Math.max(1, Math.round(performance.now() - emitStartedAt));
              if (!entry.isPartial) {
                lifecycleTrackerRef.current.mark(entry.id, 'audioTransmitted');
                const updatedMetrics: StageLatencyMetrics = {
                  ...(entry.latencyMetrics || { recordedAt: Date.now() }),
                  broadcastMs,
                  recordedAt: Date.now(),
                };
                latencyMonitorRef.current.record(updatedMetrics);
                setLastLatency(updatedMetrics);
              }
              if (ack.entry) {
                if (
                  typeof ack.entry.sequenceNumber === 'number' &&
                  ack.entry.sequenceNumber > highestSequenceRef.current
                ) {
                  highestSequenceRef.current = ack.entry.sequenceNumber;
                }
                setSubtitles((prev) => upsertSubtitleIdempotent(prev, ack.entry!));
              }
            } else if (!entry.isPartial) {
              // If WebSocket ack failed, persist via HTTP fallback so other participants still receive it
              void syncPayloadToServerSession({ entry: wireEntry });
            }
          }
        );
      } else {
        void syncPayloadToServerSession({ entry: wireEntry });
      }
    },
    [syncPayloadToServerSession]
  );

  /**
   * Emits a continuous speech clause into the room via the Continuous Speech Memory Queue:
   * - Never drops words when the speaker stays ahead of the translator during long rapid speeches.
   * - Coalesces buffered back-to-back clauses (up to ~38 words) while previous MT is in flight,
   *   then broadcasts individualized translations to the room in strict chronological order.
   */
  const enqueueRoomClause = useCallback(
    (params: QueuedRoomClause) => {
      const clean = (params.clauseText || '').trim();
      if (!clean || params.controller.signal.aborted) return;

      // Echo guard: avoid feeding room TTS back into own mic
      if (echoGuardRef.current.isLikelyEcho(clean)) {
        return;
      }

      pendingRoomClausesMemoryRef.current.push({
        ...params,
        clauseText: clean,
      });
      syncRoomMemoryWordCount();

      if (isDrainingRoomMemoryRef.current) {
        return;
      }

      isDrainingRoomMemoryRef.current = true;
      mtOrderChainRef.current = mtOrderChainRef.current
        .then(async () => {
          while (pendingRoomClausesMemoryRef.current.length > 0) {
            const firstItem = pendingRoomClausesMemoryRef.current.shift();
            if (!firstItem) break;
            if (firstItem.controller.signal.aborted) continue;

            // Coalesce additional clauses buffered in memory while previous turn translated
            let mergedText = firstItem.clauseText;
            let mergedWordsCount = mergedText.split(/\s+/).filter(Boolean).length;

            while (pendingRoomClausesMemoryRef.current.length > 0) {
              const nextCandidate = pendingRoomClausesMemoryRef.current[0];
              if (
                nextCandidate.controller.signal.aborted ||
                nextCandidate.speaker !== firstItem.speaker ||
                nextCandidate.sourceLang !== firstItem.sourceLang ||
                nextCandidate.targetLang !== firstItem.targetLang
              ) {
                break;
              }
              const nextWords = nextCandidate.clauseText.split(/\s+/).filter(Boolean).length;
              if (mergedWordsCount + nextWords > 38) {
                break;
              }
              pendingRoomClausesMemoryRef.current.shift();
              mergedText = `${mergedText} ${nextCandidate.clauseText}`.replace(/\s+/g, ' ').trim();
              mergedWordsCount += nextWords;
            }
            syncRoomMemoryWordCount();

            const {
              speaker,
              sequenceNumber,
              sourceLang,
              targetLang,
              asrMs,
              capturedAt,
              controller,
            } = firstItem;
            const batchClean = mergedText.trim();
            if (!batchClean || controller.signal.aborted) continue;

            const entryId = `turn_${Date.now()}_${sequenceNumber}_${Math.random()
              .toString(36)
              .slice(2, 6)}`;
            spokenTurnIdsRef.current.add(entryId);
            sessionEmittedCountRef.current += 1;
            inFlightSegmentsRef.current += 1;
            setIsTranslatingStream(true);
            lifecycleTrackerRef.current.mark(entryId, 'recognized');
            if (pipelineStateRef.current !== 'PLAYING') {
              setPipelineStateSynced('TRANSLATING');
            }

            const partial: LiveSubtitleEntry = {
              id: entryId,
              speakerRole: speaker,
              speakerId: participantId,
              speakerName: participantNameRef.current,
              speakerFirstName: participantFirstNameRef.current,
              speakerLastName: participantLastNameRef.current,
              speakerStatus: participantStatusRef.current,
              speakerBio: participantBioRef.current,
              speakerPhoto: participantPhotoRef.current,
              sourceLang,
              targetLang,
              sourceText: batchClean,
              translatedText: '',
              sequenceNumber,
              isPartial: true,
              pipelineStage: 'recognized',
              createdAt: Date.now(),
              ttsReplayAvailable: false,
            };
            setSubtitles((prev) => upsertSubtitleIdempotent(prev, partial));
            emitSubtitleToRoom(partial);

            const runSingleMtAttempt = async () => {
              if (preferredTarget === 'client_local') {
                return translateTextLocalOnnx({
                  text: batchClean,
                  sourceLang,
                  targetLang,
                });
              }
              const glossaryHints = getPersonalDictionaryHintsForServer(sourceLang);
              return translateTextFreeHybrid({
                text: batchClean,
                sourceLang,
                targetLang,
                glossary: glossaryHints.length > 0 ? glossaryHints : undefined,
                signal: controller.signal,
              });
            };

            const mtStart = performance.now();
            try {
              let mt;
              try {
                mt = await runSingleMtAttempt();
              } catch (firstErr: unknown) {
                if (
                  controller.signal.aborted ||
                  (firstErr as { name?: string })?.name === 'AbortError'
                ) {
                  throw firstErr;
                }
                mt = await runSingleMtAttempt();
              }
              if (controller.signal.aborted) continue;

              const mtMs = Math.round(performance.now() - mtStart);
              const translated = (mt.translatedText || '').trim();
              lifecycleTrackerRef.current.mark(entryId, 'translated');

              const metrics: StageLatencyMetrics = {
                asrMs: typeof asrMs === 'number' && asrMs > 0 ? asrMs : undefined,
                mtMs,
                totalFirstOutputMs: Math.round(performance.now() - capturedAt),
                engineTarget:
                  preferredTarget === 'client_local'
                    ? 'client_local'
                    : systemEngineMode === 'internal_server'
                      ? 'internal_server'
                      : 'browser_hybrid',
                recordedAt: Date.now(),
              };
              latencyMonitorRef.current.record(metrics);
              setLastLatency(metrics);

              const isStrictInternal = systemEngineMode === 'internal_server';
              const canSpeak = (isStrictInternal || browserTtsSupported) && Boolean(translated);
              if (canSpeak) {
                const map = turnTtsTextMapRef.current;
                map.set(entryId, { text: translated, lang: targetLang });
                if (map.size > MAX_CACHED_TURN_AUDIO) {
                  const oldestKey = map.keys().next().value;
                  if (oldestKey) map.delete(oldestKey);
                }
              }

              // Always preserve faithful ASR transcript (never overwrite spoken words with LLM paraphrase)
              const displaySourceText = batchClean;
              const finalized: LiveSubtitleEntry = {
                id: entryId,
                speakerRole: speaker,
                speakerId: participantId,
                speakerName: participantNameRef.current,
                speakerFirstName: participantFirstNameRef.current,
                speakerLastName: participantLastNameRef.current,
                speakerStatus: participantStatusRef.current,
                speakerBio: participantBioRef.current,
                speakerPhoto: participantPhotoRef.current,
                sourceLang,
                targetLang,
                sourceText: displaySourceText,
                translatedText: translated,
                translationsByLang: {
                  [sourceLang]: displaySourceText,
                  ...(translated ? { [targetLang]: translated } : {}),
                },
                sequenceNumber,
                isPartial: false,
                pipelineStage: 'translated',
                createdAt: Date.now(),
                ttsReplayAvailable: canSpeak,
                latencyMetrics: metrics,
              };

              setSubtitles((prev) => upsertSubtitleIdempotent(prev, finalized));
              emitSubtitleToRoom(finalized);

              const playLocally = shouldPlayLocalSpeakerTurnOnThisDevice(speaker);
              if (
                playLocally &&
                canSpeak &&
                browserTtsRef.current &&
                ttsEnabledRef.current &&
                !subtitlesOnlyRef.current
              ) {
                lifecycleTrackerRef.current.mark(entryId, 'audioGenerated');
                echoGuardRef.current.recordSpokenOutput(translated);
                void browserTtsRef.current.enqueueSpeak({
                  text: translated,
                  lang: targetLang,
                  dedupeKey: `local_${entryId}`,
                  rememberForReplay: true,
                  offlineOnly: preferredTarget === 'client_local',
                  strictInternalOnly: isStrictInternal,
                  onStrictError: (code, msg) => {
                    setEngineErrorCode(code || 'TTS_ENGINE_UNAVAILABLE');
                    setErrorMessage(msg);
                  },
                  onComplete: (spoken) => {
                    if (spoken) {
                      lifecycleTrackerRef.current.mark(entryId, 'audioPlayed');
                    }
                  },
                });
              } else if (continuousSpeakerRoleRef.current) {
                setPipelineStateSynced('LISTENING');
              }
            } catch (err: unknown) {
              if ((err as { name?: string })?.name === 'AbortError') continue;
              if (err instanceof LiveEngineError) {
                setEngineErrorCode(err.code);
              } else if (systemEngineMode === 'internal_server') {
                setEngineErrorCode('MT_ENGINE_UNAVAILABLE');
              }
              const msg = formatLiveNetworkError(
                err,
                t('simplifyLive.errors.segmentTranslationError')
              );
              lifecycleTrackerRef.current.mark(entryId, 'failed', msg);
              setSubtitles((prev) =>
                prev.map((item) =>
                  item.id === entryId
                    ? {
                        ...item,
                        isPartial: false,
                        pipelineStage: 'failed',
                        mtError: msg,
                      }
                    : item
                )
              );
              setErrorMessage(msg);
              if (continuousSpeakerRoleRef.current) {
                setPipelineStateSynced('LISTENING');
              }
            } finally {
              inFlightSegmentsRef.current = Math.max(0, inFlightSegmentsRef.current - 1);
              if (inFlightSegmentsRef.current === 0) {
                setIsTranslatingStream(false);
              }
            }
          }
        })
        .finally(() => {
          isDrainingRoomMemoryRef.current = false;
          syncRoomMemoryWordCount();
        });
    },
    [
      browserTtsSupported,
      emitSubtitleToRoom,
      participantId,
      preferredTarget,
      setPipelineStateSynced,
      shouldPlayLocalSpeakerTurnOnThisDevice,
      syncRoomMemoryWordCount,
      systemEngineMode,
    ]
  );

  const processContinuousPcmChunk = useCallback(
    async (
      speaker: BilingualSpeakerRole,
      wavBlob: Blob,
      sequenceNumber: number,
      controller: AbortController
    ) => {
      if (controller.signal.aborted) return;
      const { sourceLang, targetLang } = resolveSpeakerLanguages(speaker);
      const chunkStart = performance.now();

      try {
        if (preferredTarget === 'client_local') {
          ensureLocalOnnxReadyForPair(sourceLang, targetLang);
          const asrStart = performance.now();
          const localAsr = await transcribeAudioLocalOnnx({ audioBlob: wavBlob, sourceLang });
          if (controller.signal.aborted || !localAsr.text.trim()) return;
          const asrMs = Math.round(performance.now() - asrStart);

          const delta = extractIncrementalDelta(pcmConfirmedTextRef.current, localAsr.text);
          if (!delta || echoGuardRef.current.isLikelyEcho(delta)) return;
          pcmConfirmedTextRef.current = `${pcmConfirmedTextRef.current} ${delta}`.trim();

          setLiveDraft({
            speakerName: participantNameRef.current,
            sourceLang,
            text: pcmConfirmedTextRef.current,
          });

          const ready = trackerRef.current.pushRecognizedDelta(delta, { flushAll: true });
          for (const c of ready) {
            enqueueRoomClause({
              speaker,
              clauseText: c.text,
              sequenceNumber: c.sequenceNumber,
              sourceLang,
              targetLang,
              asrMs,
              capturedAt: chunkStart,
              controller,
            });
          }
          return;
        }

        const isStrictInternal = systemEngineModeRef.current === 'internal_server';
        const shouldSynthesizeVoice =
          isStrictInternal &&
          shouldPlayLocalSpeakerTurnOnThisDevice(speaker) &&
          ttsEnabledRef.current &&
          !subtitlesOnlyRef.current;

        const pipeline = await createLivePipeline({ preferredTarget, deviceReport });
        const result = await pipeline.interpretUtterance({
          audioBlob: wavBlob,
          sourceLang,
          targetLang,
          enableVoiceOutput: shouldSynthesizeVoice,
          signal: controller.signal,
        });
        if (controller.signal.aborted || !result.asr.text.trim()) return;

        const cleanAsr = result.asr.text.trim();
        if (echoGuardRef.current.isLikelyEcho(cleanAsr)) return;

        const entryId = `turn_pcm_${Date.now()}_${sequenceNumber}`;
        spokenTurnIdsRef.current.add(entryId);

        const metrics: StageLatencyMetrics = {
          asrMs: result.asr.durationMs,
          mtMs: result.mt.durationMs,
          totalFirstOutputMs: Math.round(performance.now() - chunkStart),
          engineTarget: 'internal_server',
          recordedAt: Date.now(),
        };
        latencyMonitorRef.current.record(metrics);
        setLastLatency(metrics);

        if (result.tts?.audioBlob && shouldSynthesizeVoice) {
          turnAudioMapRef.current.set(entryId, result.tts.audioBlob);
          echoGuardRef.current.recordSpokenOutput(result.mt.translatedText);
          if (playerRef.current) {
            void playerRef.current.enqueueBlob(result.tts.audioBlob, {
              rememberForReplay: true,
            });
          }
        }

        const finalized: LiveSubtitleEntry = {
          id: entryId,
          speakerRole: speaker,
          speakerId: participantId,
          speakerName: participantNameRef.current,
          sourceLang,
          targetLang,
          sourceText: cleanAsr,
          translatedText: result.mt.translatedText,
          translationsByLang: {
            [sourceLang]: cleanAsr,
            [targetLang]: result.mt.translatedText,
          },
          sequenceNumber,
          isPartial: false,
          createdAt: Date.now(),
          ttsReplayAvailable: Boolean(
            result.tts ||
              ((browserTtsSupported || systemEngineModeRef.current === 'internal_server') &&
                result.mt.translatedText)
          ),
          latencyMetrics: metrics,
        };
        setSubtitles((prev) => upsertSubtitleIdempotent(prev, finalized));
        emitSubtitleToRoom(finalized);
      } catch (err: unknown) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        if (err instanceof LiveEngineError) {
          setEngineErrorCode(err.code);
        } else if (systemEngineModeRef.current === 'internal_server') {
          setEngineErrorCode('ASR_ENGINE_UNAVAILABLE');
        }
        setErrorMessage(
          formatLiveNetworkError(err, t('simplifyLive.errors.translationVoiceError'))
        );
      }
    },
    [
      browserTtsSupported,
      deviceReport,
      emitSubtitleToRoom,
      enqueueRoomClause,
      participantId,
      preferredTarget,
      resolveSpeakerLanguages,
      shouldPlayLocalSpeakerTurnOnThisDevice,
    ]
  );

  /**
   * Helper to start the continuous PCM AudioWorklet fallback stream (`getUserMedia`)
   * using an optional pre-acquired MediaStream.
   */
  const startContinuousPcmFallback = useCallback(
    async (
      speaker: BilingualSpeakerRole,
      speakerLang: string,
      controller: AbortController,
      preAcquiredStream?: MediaStream
    ) => {
      const capture = captureRef.current;
      if (!capture) return;
      const cfg = LIVE_MIC_PROFILES[micProfileRef.current];

      try {
        setPipelineStateSynced('INITIALIZING');
        await capture.start(
          {
            onLevel: (rms, activeSpeech) => {
              setMicLevel(Math.min(1, rms * 10));
              setSpeechDetected(activeSpeech);
            },
            onSpeechStateChange: (act) => {
              if (continuousSpeakerRoleRef.current !== speaker) return;
              setPipelineStateSynced(act === 'speaking' ? 'SPEECH_DETECTED' : 'SILENCE');
              pushParticipantState({
                micState: act === 'speaking' ? 'speaking' : 'paused_silence',
              });
            },
            onUtteranceReady: (wavBlob, _durationMs, meta) => {
              pcmRecoveryRef.current.markHealthy();
              setPipelineStateSynced('TRANSCRIBING');
              void processContinuousPcmChunk(
                speaker,
                wavBlob,
                meta?.sequenceNumber || 1,
                controller
              );
            },
            onStreamInterrupted: (reason) => {
              if (controller.signal.aborted || continuousSpeakerRoleRef.current !== speaker) return;
              const retry = pcmRecoveryRef.current.requestRetry(reason);
              if (retry.allowed) {
                setPipelineStateSynced('RECOVERING');
                setRecoveryInfo({
                  recovering: true,
                  attempt: retry.attempt,
                  maxAttempts: retry.maxAttempts,
                  reason,
                });
                setStatusNotice(
                  `🔄 ${t('simplifyLive.common.recoveringMic', { attempt: retry.attempt, max: retry.maxAttempts })}`
                );
                setTimeout(() => {
                  if (!controller.signal.aborted && continuousSpeakerRoleRef.current === speaker) {
                    void startContinuousPcmFallback(speaker, speakerLang, controller);
                  }
                }, retry.delayMs);
              } else {
                continuousSpeakerRoleRef.current = null;
                setRecoveryInfo(null);
                setErrorMessage(
                  t('simplifyLive.errors.micInterruptedOpenResume', { reason })
                );
                setStatusNotice(null);
                pushParticipantState({ micState: 'turn_ended' });
                setTurnSynced(null, 'idle');
                setPipelineStateSynced('ERROR');
              }
            },
            onError: (msg) => {
              continuousSpeakerRoleRef.current = null;
              setRecoveryInfo(null);
              setErrorMessage(msg);
              setStatusNotice(null);
              pushParticipantState({ micState: 'turn_ended' });
              setTurnSynced(null, 'idle');
              setPipelineStateSynced('ERROR');
            },
          },
          {
            speechRmsThreshold: cfg.speechRmsThreshold,
            silenceHangoverMs: cfg.silenceHangoverMs,
            continuousStreaming: true,
            progressiveChunkMs: 3400,
          },
          preAcquiredStream
        );

        unlockLiveAudioOutput();
        pcmRecoveryRef.current.markHealthy();
        setRecoveryInfo(null);
        setErrorMessage(null);
        pushParticipantState({ micState: 'mic_enabled' });
        setTurnSynced(speaker, 'listening');
        setPipelineStateSynced('LISTENING');
        setStatusNotice(
          `🎙️ ${t('simplifyLive.bilingual.micContinuousOpen', { lang: getLanguageDisplayName(speakerLang, i18nHook.language) })}`
        );
      } catch (err: unknown) {
        continuousSpeakerRoleRef.current = null;
        setRecoveryInfo(null);
        setErrorMessage(
          err instanceof Error ? err.message : t('simplifyLive.errors.micOpenFailed')
        );
        setStatusNotice(null);
        pushParticipantState({ micState: 'turn_ended' });
        setTurnSynced(null, 'idle');
        setPipelineStateSynced('ERROR');
      }
    },
    [i18nHook.language, processContinuousPcmChunk, pushParticipantState, setPipelineStateSynced, setTurnSynced, t]
  );

  /**
   * Opens the CONTINUOUS meeting microphone for `speaker`.
   * Silence pauses (`paused_silence`) NEVER stop the microphone!
   */
  const startSpeakerTurn = useCallback(
    async (speaker: BilingualSpeakerRole = localRole) => {
      if (accessStateRef.current !== 'ADMITTED') {
        setErrorMessage(
          accessMessage || t('simplifyLive.bilingual.conferenceSpeechBlocked')
        );
        return;
      }
      if (conference?.status === 'ENDED' || conference?.status === 'CANCELLED') {
        setErrorMessage(t('simplifyLive.bilingual.conferenceEndedMicsClosed'));
        return;
      }
      if (!myMicAllowed) {
        setErrorMessage(
          micDisabledReason || t('simplifyLive.bilingual.moderatedRaiseHandPrompt')
        );
        return;
      }

      clearEchoCooldown();
      clearClauseFlushTimer();
      abortRef.current?.abort();
      captureRef.current?.stop(false);
      browserCaptureRef.current?.abort();

      trackerRef.current.reset();
      pcmRecoveryRef.current.reset();
      pendingRoomClausesMemoryRef.current = [];
      isDrainingRoomMemoryRef.current = false;
      syncRoomMemoryWordCount();
      sessionEmittedCountRef.current = 0;
      pcmConfirmedTextRef.current = '';
      mtOrderChainRef.current = Promise.resolve();
      inFlightSegmentsRef.current = 0;
      setRecoveryInfo(null);
      setLiveDraft(null);
      setIsTranslatingStream(false);
      setErrorMessage(null);
      setEngineErrorCode(null);
      setPipelineStateSynced('INITIALIZING');
      setStatusNotice(`⏳ ${t('simplifyLive.common.checkingVoiceEngine')}`);

      if (systemEngineMode === 'internal_server') {
        const latestHealth =
          backendStatus?.operational && backendStatus.engines?.asr?.ready
            ? backendStatus
            : await refreshServerStatus();
        if (!latestHealth?.reachable || (!latestHealth.operational && !latestHealth.engines?.asr?.ready)) {
          continuousSpeakerRoleRef.current = null;
          setEngineErrorCode('ASR_ENGINE_UNAVAILABLE');
          setErrorMessage(
            latestHealth?.engines?.asr?.reason ||
              latestHealth?.detail ||
              t('simplifyLive.errors.asrInternalUnavailable')
          );
          setStatusNotice(null);
          pushParticipantState({ micState: 'turn_ended' });
          setTurnSynced(null, 'idle');
          setPipelineStateSynced('ERROR');
          return;
        }
      }

      setStatusNotice(`⏳ ${t('simplifyLive.common.requestingMicPermission')}`);
      const permCheck = await ensureMicrophonePermissionGranted(
        !shouldUseHybridBrowserMode
      );
      if (!permCheck.granted) {
        continuousSpeakerRoleRef.current = null;
        setMicLevel(0);
        setSpeechDetected(false);
        setStatusNotice(null);
        setErrorMessage(
          permCheck.error || t('simplifyLive.errors.micPermissionRefused')
        );
        pushParticipantState({ micState: 'turn_ended' });
        setTurnSynced(null, 'idle');
        setPipelineStateSynced('ERROR');
        return;
      }

      const controller = new AbortController();
      abortRef.current = controller;

      continuousSpeakerRoleRef.current = speaker;
      const { sourceLang: speakerLang, targetLang } = resolveSpeakerLanguages(speaker);

      if (preferredTarget === 'client_local') {
        ensureLocalOnnxReadyForPair(speakerLang, targetLang);
        void prewarmOfflineTtsAudioCache([speakerLang, targetLang]);
      }

      const flushPendingBufferedClause = (discardIfDangling = false) => {
        clearClauseFlushTimer();
        if (controller.signal.aborted) return;
        const flushed = trackerRef.current.flushRemaining({
          sourceLang: speakerLang,
          discardIfDangling,
        });
        const segNow = performance.now();
        for (const clause of flushed) {
          enqueueRoomClause({
            speaker,
            clauseText: clause.text,
            sequenceNumber: clause.sequenceNumber,
            sourceLang: speakerLang,
            targetLang,
            capturedAt: segNow,
            controller,
          });
        }
      };

      if (shouldUseHybridBrowserMode) {
        const browserCapture = browserCaptureRef.current;
        if (!browserCapture) return;

        try {
          browserCapture.start({
            sourceLang: speakerLang,
            micProfile: micProfileRef.current,
            continuousStream: true,
            callbacks: {
              onStart: () => {
                unlockLiveAudioOutput();
                setErrorMessage(null);
                setRecoveryInfo(null);
                pushParticipantState({ micState: 'mic_enabled' });
                setTurnSynced(speaker, 'listening');
                setPipelineStateSynced('LISTENING');
                setStatusNotice(
                  `🎙️ ${t('simplifyLive.bilingual.micContinuousOpenLong', { lang: getLanguageDisplayName(speakerLang, i18nHook.language) })}`
                );
              },
              onPermissionDenied: () => {
                void startContinuousPcmFallback(speaker, speakerLang, controller);
              },
              onSpeechDetected: (detected) => {
                setSpeechDetected(detected);
                setMicLevel(detected ? 0.65 : 0.15);
              },
              onActivityStateChange: (act) => {
                if (continuousSpeakerRoleRef.current !== speaker) return;
                pushParticipantState({
                  micState: act === 'speaking' ? 'speaking' : 'paused_silence',
                });
                if (act === 'paused_silence') {
                  flushPendingBufferedClause();
                }
              },
              onRecoveryStateChange: (recovering, info) => {
                if (recovering && info) {
                  setRecoveryInfo({ recovering: true, ...info });
                  setPipelineStateSynced('RECOVERING');
                  setStatusNotice(
                    `🔄 ${t('simplifyLive.common.recoveringMic', { attempt: info.attempt, max: info.maxAttempts })}`
                  );
                } else {
                  setRecoveryInfo(null);
                }
              },
              onPipelineStateHint: (hint) => {
                if (pipelineStateRef.current !== 'PLAYING') {
                  setPipelineStateSynced(hint);
                }
              },
              onInterimText: (fullDisplayText) => {
                clearClauseFlushTimer();
                setLiveDraft({
                  speakerName: participantNameRef.current,
                  sourceLang: speakerLang,
                  text: fullDisplayText,
                });
              },
              onFinalSegment: (deltaText, _fullConfirmed, meta) => {
                clearClauseFlushTimer();
                const segStart = performance.now();
                const shouldFlush =
                  meta?.source === 'pause' ||
                  meta?.source === 'manual';
                const clauses = trackerRef.current.pushRecognizedDelta(deltaText, {
                  flushAll: shouldFlush,
                  allowSoftConjunctionSplit: true,
                  minWordsToEmit: shouldFlush ? 1 : 5,
                  sourceLang: speakerLang,
                });
                for (const clause of clauses) {
                  enqueueRoomClause({
                    speaker,
                    clauseText: clause.text,
                    sequenceNumber: clause.sequenceNumber,
                    sourceLang: speakerLang,
                    targetLang,
                    asrMs: meta?.asrMs,
                    capturedAt: segStart,
                    controller,
                  });
                }
                if (trackerRef.current.getPendingBuffer()) {
                  clauseFlushTimerRef.current = setTimeout(() => {
                    flushPendingBufferedClause(false);
                  }, 1900);
                }
              },
              onTranscriptReady: (_fullTranscript, meta) => {
                clearClauseFlushTimer();
                setLiveDraft(null);
                setMicLevel(0);
                setSpeechDetected(false);

                const remaining = trackerRef.current.flushRemaining({
                  sourceLang: speakerLang,
                  discardIfDangling: true,
                });
                const segStart = performance.now();
                for (const clause of remaining) {
                  enqueueRoomClause({
                    speaker,
                    clauseText: clause.text,
                    sequenceNumber: clause.sequenceNumber,
                    sourceLang: speakerLang,
                    targetLang,
                    capturedAt: segStart,
                    controller,
                  });
                }

                if (meta?.reason === 'manual' || continuousSpeakerRoleRef.current !== speaker) {
                  continuousSpeakerRoleRef.current = null;
                  setRecoveryInfo(null);
                  if (micStateRef.current !== 'floor_yielded') {
                    pushParticipantState({ micState: 'turn_ended' });
                  }
                  setTurnSynced(null, 'idle');
                  setPipelineStateSynced('STOPPED');
                  if (meta?.reason === 'manual' && sessionEmittedCountRef.current > 0) {
                    setStatusNotice(t('simplifyLive.bilingual.micMutedSent'));
                  } else if (meta?.reason === 'manual') {
                    setStatusNotice(t('simplifyLive.bilingual.micMuted'));
                  } else {
                    setStatusNotice(t('simplifyLive.personal.listeningStopped'));
                  }
                }
              },
              onError: (msg) => {
                clearClauseFlushTimer();
                continuousSpeakerRoleRef.current = null;
                setMicLevel(0);
                setSpeechDetected(false);
                setLiveDraft(null);
                setRecoveryInfo(null);
                setErrorMessage(msg);
                setStatusNotice(null);
                pushParticipantState({ micState: 'turn_ended' });
                setTurnSynced(null, 'idle');
                setPipelineStateSynced('ERROR');
              },
            },
          });
        } catch (err: unknown) {
          void startContinuousPcmFallback(speaker, speakerLang, controller);
          void err;
        }
        return;
      }

      if (
        preferredTarget !== 'client_local' &&
        systemEngineMode !== 'internal_server' &&
        !backendStatus?.reachable &&
        !browserSpeechSupported
      ) {
        if (permCheck.stream) {
          permCheck.stream.getTracks().forEach((tr) => {
            try {
              tr.stop();
            } catch {}
          });
        }
        continuousSpeakerRoleRef.current = null;
        setErrorMessage(t('simplifyLive.errors.browserSpeechUnsupportedWithServer'));
        setStatusNotice(null);
        pushParticipantState({ micState: 'turn_ended' });
        setTurnSynced(null, 'idle');
        setPipelineStateSynced('ERROR');
        return;
      }

      await startContinuousPcmFallback(
        speaker,
        speakerLang,
        controller,
        permCheck.stream
      );
    },
    [
      accessMessage,
      backendStatus,
      browserSpeechSupported,
      clearClauseFlushTimer,
      clearEchoCooldown,
      conference?.status,
      enqueueRoomClause,
      localRole,
      micDisabledReason,
      myMicAllowed,
      preferredTarget,
      pushParticipantState,
      refreshServerStatus,
      resolveSpeakerLanguages,
      setPipelineStateSynced,
      setTurnSynced,
      shouldUseHybridBrowserMode,
      startContinuousPcmFallback,
      syncRoomMemoryWordCount,
      systemEngineMode,
      t,
    ]
  );

  const stopAndTranslateNow = useCallback(() => {
    stopMicManually();
  }, [stopMicManually]);

  const yieldFloor = useCallback(() => {
    continuousSpeakerRoleRef.current = null;
    micStateRef.current = 'floor_yielded';
    setMicState('floor_yielded');
    if (browserCaptureRef.current?.isActive()) {
      setMicLevel(0);
      setSpeechDetected(false);
      browserCaptureRef.current.stopAndFlush();
    } else if (captureRef.current?.isActive()) {
      captureRef.current.stop(true);
      setMicLevel(0);
      setSpeechDetected(false);
      setLiveDraft(null);
      setTurnSynced(null, 'idle');
    }

    const activeSess = sessionInfoRef.current;
    if (activeSess) {
      if (socketRef.current?.connected) {
        socketRef.current.emit('live:yield-floor', {
          sessionId: activeSess.sessionId,
          guestToken: activeSess.guestToken,
          participantId,
        });
      } else {
        void syncPayloadToServerSession({ handAction: 'yield', participantId });
      }
    }
    setStatusNotice(`🤝 ${t('simplifyLive.bilingual.floorYielded')}`);
  }, [participantId, setTurnSynced, syncPayloadToServerSession, t]);

  const raiseHand = useCallback(() => {
    const activeSess = sessionInfoRef.current;
    if (!activeSess) return;
    if (socketRef.current?.connected) {
      socketRef.current.emit('live:hand-raise', {
        sessionId: activeSess.sessionId,
        guestToken: activeSess.guestToken,
        participantId,
        participantName: participantNameRef.current,
        spokenLang: mySpokenLangRef.current,
        photoDataUrl: participantPhotoRef.current,
        raised: true,
      });
    } else {
      void syncPayloadToServerSession({
        handAction: 'raise',
        participantId,
        participantName: participantNameRef.current,
        spokenLang: mySpokenLangRef.current,
        photoDataUrl: participantPhotoRef.current,
      });
    }
    setStatusNotice(`✋ ${t('simplifyLive.bilingual.handRaisedSent')}`);
  }, [participantId, syncPayloadToServerSession, t]);

  const cancelHand = useCallback(() => {
    const activeSess = sessionInfoRef.current;
    if (!activeSess) return;
    if (socketRef.current?.connected) {
      socketRef.current.emit('live:hand-raise', {
        sessionId: activeSess.sessionId,
        guestToken: activeSess.guestToken,
        participantId,
        raised: false,
      });
    } else {
      void syncPayloadToServerSession({ handAction: 'cancel', participantId });
    }
    setStatusNotice(t('simplifyLive.bilingual.handRaisedCancelled'));
  }, [participantId, syncPayloadToServerSession, t]);

  const sendModeratorAction = useCallback(
    (action: {
      action:
        | 'grant_floor'
        | 'reject_speak_request'
        | 'revoke_floor'
        | 'mute_participant'
        | 'mute_all_participants'
        | 'unmute_all_participants'
        | 'toggle_entries_lock'
        | 'toggle_speak_requests'
        | 'close_turn'
        | 'set_moderation_mode'
        | 'clear_hands'
        | 'admit_participant'
        | 'reject_participant'
        | 'kick_participant';
      targetParticipantId?: string;
      moderationMode?: MeetingModerationMode;
      enabled?: boolean;
    }) => {
      const activeSess = sessionInfoRef.current;
      if (!activeSess) return;
      if (socketRef.current?.connected) {
        socketRef.current.emit('live:moderator-action', {
          sessionId: activeSess.sessionId,
          guestToken: activeSess.guestToken,
          hostKey: activeSess.hostKey,
          actorParticipantId: participantId,
          ...action,
        });
      } else {
        void syncPayloadToServerSession({
          moderatorAction: action,
          hostKey: activeSess.hostKey,
        });
      }
    },
    [participantId, syncPayloadToServerSession]
  );

  const grantFloor = useCallback(
    (targetParticipantId: string) =>
      sendModeratorAction({ action: 'grant_floor', targetParticipantId }),
    [sendModeratorAction]
  );

  const rejectSpeakRequest = useCallback(
    (targetParticipantId: string) =>
      sendModeratorAction({ action: 'reject_speak_request', targetParticipantId }),
    [sendModeratorAction]
  );

  const revokeFloor = useCallback(
    (targetParticipantId?: string) =>
      sendModeratorAction({ action: 'revoke_floor', targetParticipantId }),
    [sendModeratorAction]
  );

  const muteParticipant = useCallback(
    (targetParticipantId: string) =>
      sendModeratorAction({ action: 'mute_participant', targetParticipantId }),
    [sendModeratorAction]
  );

  const muteAllParticipants = useCallback(
    () => sendModeratorAction({ action: 'mute_all_participants' }),
    [sendModeratorAction]
  );

  const unmuteAllParticipants = useCallback(
    () => sendModeratorAction({ action: 'unmute_all_participants' }),
    [sendModeratorAction]
  );

  const toggleEntriesLock = useCallback(
    (locked: boolean) => sendModeratorAction({ action: 'toggle_entries_lock', enabled: locked }),
    [sendModeratorAction]
  );

  const toggleSpeakRequests = useCallback(
    (enabled: boolean) =>
      sendModeratorAction({ action: 'toggle_speak_requests', enabled }),
    [sendModeratorAction]
  );

  const closeActiveTurn = useCallback(
    () => sendModeratorAction({ action: 'close_turn' }),
    [sendModeratorAction]
  );

  const setModerationMode = useCallback(
    (mode: MeetingModerationMode) =>
      sendModeratorAction({ action: 'set_moderation_mode', moderationMode: mode }),
    [sendModeratorAction]
  );

  const clearHandQueue = useCallback(
    () => sendModeratorAction({ action: 'clear_hands' }),
    [sendModeratorAction]
  );

  const grantMeetingCollaborator = useCallback(
    async (
      targetParticipantId: string,
      permissions: MeetingCollaboratorPermission[]
    ): Promise<{ ok: boolean; error?: string }> => {
      const activeSess = sessionInfoRef.current;
      if (!activeSess) return { ok: false, error: 'Session introuvable.' };
      try {
        const headers = await getAuthHeaders(true);
        const res = await fetch(
          `/api/live-interpreter/sessions/${encodeURIComponent(
            activeSess.sessionId
          )}/collaborators`,
          {
            method: 'POST',
            headers,
            body: JSON.stringify({
              hostKey: activeSess.hostKey,
              targetParticipantId,
              permissions,
            }),
          }
        );
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          const msg = data?.error || 'Impossible de nommer ce collaborateur.';
          setErrorMessage(msg);
          return { ok: false, error: msg };
        }
        if (Array.isArray(data?.collaborators)) setCollaborators(data.collaborators);
        if (Array.isArray(data?.participants)) setParticipants(data.participants);
        setStatusNotice('🤝 Permissions du collaborateur enregistrées pour cette réunion.');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Erreur réseau lors de la nomination du collaborateur.' };
      }
    },
    [getAuthHeaders]
  );

  const revokeMeetingCollaborator = useCallback(
    async (targetParticipantId: string): Promise<{ ok: boolean; error?: string }> => {
      const activeSess = sessionInfoRef.current;
      if (!activeSess) return { ok: false, error: 'Session introuvable.' };
      try {
        const headers = await getAuthHeaders(true);
        const res = await fetch(
          `/api/live-interpreter/sessions/${encodeURIComponent(
            activeSess.sessionId
          )}/collaborators/${encodeURIComponent(targetParticipantId)}`,
          {
            method: 'DELETE',
            headers,
            body: JSON.stringify({
              hostKey: activeSess.hostKey,
            }),
          }
        );
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          const msg = data?.error || 'Impossible de révoquer ce collaborateur.';
          setErrorMessage(msg);
          return { ok: false, error: msg };
        }
        if (Array.isArray(data?.collaborators)) setCollaborators(data.collaborators);
        if (Array.isArray(data?.participants)) setParticipants(data.participants);
        setStatusNotice('🚫 Collaborateur révoqué immédiatement pour cette réunion.');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Erreur réseau lors de la révocation.' };
      }
    },
    [getAuthHeaders]
  );

  const openExistingMeeting = useCallback(
    (target: { sessionId: string; guestToken: string; hostKey?: string }) => {
      interruptAll(false);
      setSubtitles([]);
      setParticipants([]);
      setCollaborators([]);
      setRaiseHandQueue([]);
      setWaitingParticipants([]);
      setConferenceWarning(null);
      setErrorMessage(null);
      setServerMeetingRole(target.hostKey ? 'organizer' : null);
      updateAccessStateSynced('ADMITTED', null);
      turnAudioMapRef.current.clear();
      turnTtsTextMapRef.current.clear();
      spokenTurnIdsRef.current.clear();
      playerRef.current?.clearHistory();
      browserTtsRef.current?.clearHistory();
      if (!isGuestMode && typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem(
          HOST_SESSION_STORAGE_KEY,
          JSON.stringify({
            sessionId: target.sessionId,
            guestToken: target.guestToken,
            hostKey: target.hostKey,
          })
        );
      }
      attachSocketToSession(target.sessionId, target.guestToken, target.hostKey);
    },
    [attachSocketToSession, interruptAll, isGuestMode, updateAccessStateSynced]
  );

  const admitWaitingParticipant = useCallback(
    async (targetParticipantId: string) => {
      const activeSess = sessionInfoRef.current;
      if (!activeSess) return;
      if (socketRef.current?.connected) {
        sendModeratorAction({ action: 'admit_participant', targetParticipantId });
      }
      try {
        const headers = await getAuthHeaders(true);
        const res = await fetch(
          `/api/live-interpreter/sessions/${encodeURIComponent(
            activeSess.sessionId
          )}/conference/admission`,
          {
            method: 'POST',
            headers,
            body: JSON.stringify({
              hostKey: activeSess.hostKey,
              actorParticipantId: participantId,
              action: 'admit',
              targetParticipantId,
            }),
          }
        );
        const data = await res.json().catch(() => null);
        if (data?.waitingParticipants) setWaitingParticipants(data.waitingParticipants);
        if (data?.participants) setParticipants(data.participants);
        if (data?.conference) setConference(data.conference);
      } catch {}
    },
    [getAuthHeaders, participantId, sendModeratorAction]
  );

  const rejectWaitingParticipant = useCallback(
    async (targetParticipantId: string) => {
      const activeSess = sessionInfoRef.current;
      if (!activeSess) return;
      if (socketRef.current?.connected) {
        sendModeratorAction({ action: 'reject_participant', targetParticipantId });
      }
      try {
        const headers = await getAuthHeaders(true);
        const res = await fetch(
          `/api/live-interpreter/sessions/${encodeURIComponent(
            activeSess.sessionId
          )}/conference/admission`,
          {
            method: 'POST',
            headers,
            body: JSON.stringify({
              hostKey: activeSess.hostKey,
              actorParticipantId: participantId,
              action: 'reject',
              targetParticipantId,
            }),
          }
        );
        const data = await res.json().catch(() => null);
        if (data?.waitingParticipants) setWaitingParticipants(data.waitingParticipants);
        if (data?.conference) setConference(data.conference);
      } catch {}
    },
    [getAuthHeaders, participantId, sendModeratorAction]
  );

  const kickParticipant = useCallback(
    async (targetParticipantId: string) => {
      const activeSess = sessionInfoRef.current;
      if (!activeSess) return;
      if (socketRef.current?.connected) {
        sendModeratorAction({ action: 'kick_participant', targetParticipantId });
      }
      try {
        const headers = await getAuthHeaders(true);
        const res = await fetch(
          `/api/live-interpreter/sessions/${encodeURIComponent(
            activeSess.sessionId
          )}/conference/admission`,
          {
            method: 'POST',
            headers,
            body: JSON.stringify({
              hostKey: activeSess.hostKey,
              actorParticipantId: participantId,
              action: 'kick',
              targetParticipantId,
            }),
          }
        );
        const data = await res.json().catch(() => null);
        if (data?.participants) setParticipants(data.participants);
        if (data?.conference) setConference(data.conference);
      } catch {}
    },
    [getAuthHeaders, participantId, sendModeratorAction]
  );

  const createScheduledConference = useCallback(
    async (
      input: ScheduledConferenceInput
    ): Promise<{ ok: boolean; error?: string; session?: LiveRoomSessionInfo }> => {
      try {
        const headers = await getAuthHeaders(true);
        const res = await fetch('/api/live-interpreter/sessions', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            isScheduled: true,
            title: input.title,
            description: input.description || '',
            scheduledDate: input.scheduledDate,
            startTime: input.startTime,
            endTime: input.endTime,
            durationMinutes: input.durationMinutes,
            schedulingMethod: input.schedulingMethod,
            timezone: input.timezone,
            userLang: input.userLang,
            interlocutorLang: input.interlocutorLang,
            accessMode: input.accessMode,
            moderationMode: input.moderationMode,
            hostParticipantId: participantId,
            hostName: participantNameRef.current,
          }),
        });
        const data = await res.json().catch(() => null);
        if (res.status === 401) {
          setAuthRequiredToOrganize(true);
          return {
            ok: false,
            error:
              data?.error ||
              'Connectez-vous à votre compte Simplify pour programmer une réunion.',
          };
        }
        if (!res.ok || !data?.session) {
          return {
            ok: false,
            error: data?.error || t('simplifyLive.schedule.errorCreateFailed'),
          };
        }
        interruptAll(false);
        setSubtitles([]);
        setParticipants([]);
        setCollaborators([]);
        setRaiseHandQueue([]);
        setWaitingParticipants([]);
        setServerMeetingRole('organizer');
        turnAudioMapRef.current.clear();
        turnTtsTextMapRef.current.clear();
        spokenTurnIdsRef.current.clear();

        const nextUser = data.session.userLang || input.userLang;
        const nextInter = data.session.interlocutorLang || input.interlocutorLang;
        userLangRef.current = nextUser;
        interlocutorLangRef.current = nextInter;
        setUserLang(nextUser);
        setInterlocutorLang(nextInter);
        mySpokenLangRef.current = nextUser;
        myTargetLangRef.current = nextUser;
        setMySpokenLang(nextUser);
        setMyTargetLang(nextUser);

        if (data.session.conference) {
          setConference(data.session.conference);
          syncServerClock(data.session.conference.serverNow);
        }
        if (typeof sessionStorage !== 'undefined') {
          sessionStorage.setItem(
            HOST_SESSION_STORAGE_KEY,
            JSON.stringify({
              sessionId: data.session.sessionId,
              guestToken: data.session.guestToken,
              hostKey: data.session.hostKey,
            })
          );
        }
        attachSocketToSession(
          data.session.sessionId,
          data.session.guestToken,
          data.session.hostKey
        );
        setStatusNotice(
          `📅 ${t('simplifyLive.bilingual.conferenceScheduledNotice', { title: input.title })}`
        );
        return {
          ok: true,
          session: {
            sessionId: data.session.sessionId,
            guestToken: data.session.guestToken,
            hostKey: data.session.hostKey,
            participantCount: 1,
            socketConnected: false,
          },
        };
      } catch {
        return { ok: false, error: t('simplifyLive.errors.createConferenceNetworkError') };
      }
    },
    [attachSocketToSession, getAuthHeaders, interruptAll, participantId, syncServerClock, t]
  );

  const startConference = useCallback(async () => {
    const activeSess = sessionInfoRef.current;
    if (!activeSess) return;
    try {
      const headers = await getAuthHeaders(true);
      const res = await fetch(
        `/api/live-interpreter/sessions/${encodeURIComponent(
          activeSess.sessionId
        )}/conference/start`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            hostKey: activeSess.hostKey,
            actorParticipantId: participantId,
          }),
        }
      );
      const data = await res.json().catch(() => null);
      if (res.ok && data?.conference) {
        setConference(data.conference);
        syncServerClock(data.conference.serverNow);
        setStatusNotice(`🔴 ${t('simplifyLive.bilingual.conferenceStartedNotice')}`);
      } else if (data?.error) {
        setErrorMessage(data.error);
      }
    } catch {}
  }, [getAuthHeaders, participantId, syncServerClock, t]);

  const extendConference = useCallback(
    async (opts: { addMinutes?: number; newEndTime?: string }) => {
      const activeSess = sessionInfoRef.current;
      if (!activeSess) return { ok: false, error: t('simplifyLive.errors.sessionNotFound') };
      try {
        const headers = await getAuthHeaders(true);
        const res = await fetch(
          `/api/live-interpreter/sessions/${encodeURIComponent(
            activeSess.sessionId
          )}/conference/extend`,
          {
            method: 'POST',
            headers,
            body: JSON.stringify({
              hostKey: activeSess.hostKey,
              actorParticipantId: participantId,
              ...opts,
            }),
          }
        );
        const data = await res.json().catch(() => null);
        if (res.ok && data?.conference) {
          setConference(data.conference);
          syncServerClock(data.conference.serverNow);
          setConferenceWarning(null);
          setStatusNotice(
            `⏱️ ${t('simplifyLive.bilingual.conferenceExtendedNotice', { time: data.conference.endTime || '' })}`
          );
          return { ok: true };
        }
        const err = data?.error || t('simplifyLive.errors.extendConferenceFailed');
        setErrorMessage(err);
        return { ok: false, error: err };
      } catch {
        return { ok: false, error: t('simplifyLive.errors.networkError') };
      }
    },
    [getAuthHeaders, participantId, syncServerClock, t]
  );

  const endConferenceForAll = useCallback(
    async (reason: 'organizer_ended' | 'cancelled' = 'organizer_ended') => {
      const activeSess = sessionInfoRef.current;
      if (!activeSess) return;
      interruptAll(false);
      try {
        const headers = await getAuthHeaders(true);
        const res = await fetch(
          `/api/live-interpreter/sessions/${encodeURIComponent(
            activeSess.sessionId
          )}/conference/end`,
          {
            method: 'POST',
            headers,
            body: JSON.stringify({
              hostKey: activeSess.hostKey,
              actorParticipantId: participantId,
              reason,
            }),
          }
        );
        const data = await res.json().catch(() => null);
        if (res.ok && data?.conference) {
          setConference(data.conference);
          syncServerClock(data.conference.serverNow);
          setStatusNotice(
            reason === 'cancelled'
              ? `🚫 ${t('simplifyLive.bilingual.conferenceCancelledNotice')}`
              : `🛑 ${t('simplifyLive.bilingual.conferenceEndedNotice')}`
          );
        } else if (data?.error) {
          setErrorMessage(data.error);
        }
      } catch {}
    },
    [getAuthHeaders, interruptAll, participantId, syncServerClock, t]
  );

  const revokeAndRegenerateLink = useCallback(async () => {
    const activeSess = sessionInfoRef.current;
    if (!activeSess) return null;
    try {
      const headers = await getAuthHeaders(true);
      const res = await fetch(
        `/api/live-interpreter/sessions/${encodeURIComponent(
          activeSess.sessionId
        )}/conference/revoke-link`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            hostKey: activeSess.hostKey,
            actorParticipantId: participantId,
          }),
        }
      );
      const data = await res.json().catch(() => null);
      if (res.ok && data?.guestToken) {
        const nextSess: LiveRoomSessionInfo = {
          ...activeSess,
          guestToken: data.guestToken,
        };
        sessionInfoRef.current = nextSess;
        setSessionInfo(nextSess);
        setLiveInferenceSessionCredentials(nextSess.sessionId, nextSess.guestToken);
        if (data.conference) {
          setConference(data.conference);
        }
        if (typeof sessionStorage !== 'undefined') {
          sessionStorage.setItem(
            HOST_SESSION_STORAGE_KEY,
            JSON.stringify({
              sessionId: nextSess.sessionId,
              guestToken: nextSess.guestToken,
              hostKey: nextSess.hostKey,
            })
          );
        }
        setStatusNotice(`🔗 ${t('simplifyLive.bilingual.linkRevokedNotice')}`);
        return data.guestToken as string;
      }
      return null;
    } catch {
      return null;
    }
  }, [getAuthHeaders, participantId, t]);

  const updateWaitingRoomChecks = useCallback(
    async (checks: { micTested?: boolean; speakerTested?: boolean }) => {
      const activeSess = sessionInfoRef.current;
      if (!activeSess) return;
      try {
        const res = await fetch(
          `/api/live-interpreter/sessions/${encodeURIComponent(
            activeSess.sessionId
          )}/waiting-room`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              guestToken: activeSess.guestToken,
              participantId,
              name: participantNameRef.current,
              firstName: participantFirstNameRef.current,
              lastName: participantLastNameRef.current,
              statusTitle: participantStatusRef.current,
              spokenLang: mySpokenLangRef.current,
              targetLang: myTargetLangRef.current,
              ...checks,
            }),
          }
        );
        const data = await res.json().catch(() => null);
        if (data?.conference) setConference(data.conference);
      } catch {}
    },
    [participantId]
  );

  const replayTurnAudio = useCallback(
    async (turnId: string) => {
      unlockLiveAudioOutput();
      const blob = turnAudioMapRef.current.get(turnId);
      if (blob && playerRef.current) {
        setErrorMessage(null);
        try {
          await playerRef.current.playBlob(blob, { rememberForReplay: false });
        } catch (err: unknown) {
          setErrorMessage(
            err instanceof Error ? err.message : t('simplifyLive.errors.replayTurnError')
          );
        }
        return;
      }

      const isStrictInternal = systemEngineModeRef.current === 'internal_server';
      const ttsEntry = turnTtsTextMapRef.current.get(turnId);
      if (ttsEntry && browserTtsRef.current) {
        setErrorMessage(null);
        setEngineErrorCode(null);
        await browserTtsRef.current.speak(ttsEntry.text, ttsEntry.lang, {
          rememberForReplay: false,
          offlineOnly: preferredTarget === 'client_local',
          strictInternalOnly: isStrictInternal,
          onStrictError: (code, msg) => {
            setEngineErrorCode(code || 'TTS_ENGINE_UNAVAILABLE');
            setErrorMessage(msg);
          },
        });
        return;
      }

      const subtitleMatch = subtitlesRef.current.find((item) => item.id === turnId);
      if (subtitleMatch && browserTtsRef.current && (isStrictInternal || browserTtsSupported)) {
        const localized = resolveTranslationForLanguage(
          subtitleMatch,
          myTargetLangRef.current
        );
        if (localized) {
          setErrorMessage(null);
          setEngineErrorCode(null);
          await browserTtsRef.current.speak(localized, myTargetLangRef.current, {
            rememberForReplay: false,
            offlineOnly: preferredTarget === 'client_local',
            strictInternalOnly: isStrictInternal,
            onStrictError: (code, msg) => {
              setEngineErrorCode(code || 'TTS_ENGINE_UNAVAILABLE');
              setErrorMessage(msg);
            },
          });
          return;
        }
      }

      setErrorMessage(t('simplifyLive.errors.turnAudioNotInMemory'));
    },
    [browserTtsSupported, preferredTarget, t]
  );

  const clearConversation = useCallback(() => {
    interruptAll(false);
    trackerRef.current.reset();
    echoGuardRef.current.clear();
    latencyMonitorRef.current.reset();
    lifecycleTrackerRef.current.reset();
    pcmRecoveryRef.current.reset();
    highestSequenceRef.current = 0;
    sessionEmittedCountRef.current = 0;
    lastClearedAtRef.current = Date.now();
    setLastLatency(null);
    setSubtitles([]);
    turnAudioMapRef.current.clear();
    turnTtsTextMapRef.current.clear();
    spokenTurnIdsRef.current.clear();
    playerRef.current?.clearHistory();
    browserTtsRef.current?.clearHistory();
    setErrorMessage(null);
    setStatusNotice(null);
    setPipelineStateSynced('IDLE');

    const activeSess = sessionInfoRef.current;
    if (activeSess && socketRef.current?.connected) {
      socketRef.current.emit('live:clear', {
        sessionId: activeSess.sessionId,
        guestToken: activeSess.guestToken,
      });
    }
    void syncPayloadToServerSession({ clear: true });
  }, [interruptAll, setPipelineStateSynced, syncPayloadToServerSession]);

  const resetAndNewSession = useCallback(async () => {
    interruptAll(false);
    setSubtitles([]);
    setParticipants([]);
    setRaiseHandQueue([]);
    setWaitingParticipants([]);
    setConferenceWarning(null);
    updateAccessStateSynced('ADMITTED', null);
    turnAudioMapRef.current.clear();
    turnTtsTextMapRef.current.clear();
    spokenTurnIdsRef.current.clear();
    playerRef.current?.clearHistory();
    browserTtsRef.current?.clearHistory();
    const created = await createFreshSession();
    if (created) {
      attachSocketToSession(created.sessionId, created.guestToken, created.hostKey);
      setStatusNotice(t('simplifyLive.bilingual.newRoomCreatedNotice'));
    }
  }, [attachSocketToSession, createFreshSession, interruptAll, t, updateAccessStateSynced]);

  const updateLanguagePair = useCallback(
    (nextUserLang: string, nextInterlocutorLang: string) => {
      let cleanUser = (nextUserLang || 'fr').toLowerCase().trim();
      let cleanInter = (nextInterlocutorLang || 'en').toLowerCase().trim();
      if (cleanUser === cleanInter) {
        if (cleanUser !== userLangRef.current) {
          cleanInter =
            userLangRef.current !== cleanUser
              ? userLangRef.current
              : cleanUser === 'fr'
                ? 'en'
                : 'fr';
        } else {
          cleanUser =
            interlocutorLangRef.current !== cleanInter
              ? interlocutorLangRef.current
              : cleanInter === 'fr'
                ? 'en'
                : 'fr';
        }
      }
      userLangRef.current = cleanUser;
      interlocutorLangRef.current = cleanInter;
      setUserLang(cleanUser);
      setInterlocutorLang(cleanInter);

      if (!hasExplicitLangOverrideRef.current) {
        const own = isGuestMode ? cleanInter : cleanUser;
        mySpokenLangRef.current = own;
        myTargetLangRef.current = own;
        setMySpokenLang(own);
        setMyTargetLang(own);
        pushParticipantState({ spokenLang: own, targetLang: own });
      }

      const activeSess = sessionInfoRef.current;
      if (activeSess && socketRef.current?.connected) {
        socketRef.current.emit('live:languages-update', {
          sessionId: activeSess.sessionId,
          guestToken: activeSess.guestToken,
          userLang: cleanUser,
          interlocutorLang: cleanInter,
        });
      }
      void syncPayloadToServerSession({
        userLang: cleanUser,
        interlocutorLang: cleanInter,
      });
    },
    [isGuestMode, pushParticipantState, syncPayloadToServerSession]
  );

  const updateMyLanguages = useCallback(
    (nextSpoken: string, nextTarget?: string) => {
      hasExplicitLangOverrideRef.current = true;
      const cleanSpoken = (nextSpoken || 'fr').toLowerCase().trim();
      const cleanTarget = (nextTarget || nextSpoken).toLowerCase().trim();
      mySpokenLangRef.current = cleanSpoken;
      myTargetLangRef.current = cleanTarget;
      setMySpokenLang(cleanSpoken);
      setMyTargetLang(cleanTarget);
      pushParticipantState({ spokenLang: cleanSpoken, targetLang: cleanTarget });
    },
    [pushParticipantState]
  );

  const persistProfileLocally = useCallback(
    (next: StoredSpeakerProfile) => {
      if (typeof localStorage !== 'undefined') {
        try {
          localStorage.setItem(`simplify_live_profile_v1_${profileRoleKey}`, JSON.stringify(next));
        } catch {}
      }
    },
    [profileRoleKey]
  );

  const updateParticipantProfile = useCallback(
    (patch: {
      firstName?: string;
      lastName?: string;
      name?: string;
      statusTitle?: string;
      shortBio?: string;
      photoDataUrl?: string;
    }) => {
      const nextFirst =
        patch.firstName !== undefined
          ? patch.firstName.slice(0, 36)
          : participantFirstNameRef.current;
      const nextLast =
        patch.lastName !== undefined
          ? patch.lastName.slice(0, 36)
          : participantLastNameRef.current;
      const combined = `${nextFirst.trim()} ${nextLast.trim()}`.trim();
      const nextName =
        patch.name !== undefined
          ? patch.name.slice(0, 64)
          : combined ||
            participantNameRef.current ||
            (isGuestMode
              ? t('simplifyLive.speaker.participant')
              : t('simplifyLive.speaker.hostModerator'));
      const nextStatus =
        patch.statusTitle !== undefined
          ? patch.statusTitle.slice(0, 80)
          : participantStatusRef.current;
      const nextBio =
        patch.shortBio !== undefined
          ? patch.shortBio.slice(0, 280)
          : participantBioRef.current;
      const nextPhoto =
        patch.photoDataUrl !== undefined
          ? patch.photoDataUrl
          : participantPhotoRef.current;

      participantFirstNameRef.current = nextFirst;
      participantLastNameRef.current = nextLast;
      participantNameRef.current = nextName;
      participantStatusRef.current = nextStatus;
      participantBioRef.current = nextBio;
      participantPhotoRef.current = nextPhoto;

      setParticipantFirstNameState(nextFirst);
      setParticipantLastNameState(nextLast);
      setParticipantNameState(nextName);
      setParticipantStatusState(nextStatus);
      setParticipantBioState(nextBio);
      setParticipantPhotoState(nextPhoto);

      persistProfileLocally({
        firstName: nextFirst,
        lastName: nextLast,
        name: nextName,
        statusTitle: nextStatus,
        shortBio: nextBio,
        photoDataUrl: nextPhoto,
      });

      pushParticipantState({
        name: nextName,
        firstName: nextFirst,
        lastName: nextLast,
        statusTitle: nextStatus,
        shortBio: nextBio,
        photoDataUrl: nextPhoto,
      });
    },
    [isGuestMode, persistProfileLocally, pushParticipantState]
  );

  const uploadParticipantPhoto = useCallback(
    async (file: File) => {
      const compressedDataUrl = await compressAvatarFileToDataUrl(file);
      updateParticipantProfile({ photoDataUrl: compressedDataUrl });
      return compressedDataUrl;
    },
    [updateParticipantProfile]
  );

  const setParticipantName = useCallback(
    (nextName: string) => {
      updateParticipantProfile({ name: nextName });
    },
    [updateParticipantProfile]
  );

  const updateTtsEnabled = useCallback(
    (enabled: boolean) => {
      ttsEnabledRef.current = enabled;
      setTtsEnabled(enabled);
      if (!enabled) {
        browserTtsRef.current?.stop();
        playerRef.current?.stop();
      }
      pushParticipantState({ ttsEnabled: enabled });
    },
    [pushParticipantState]
  );

  const updateSubtitlesOnly = useCallback(
    (onlySubs: boolean) => {
      subtitlesOnlyRef.current = onlySubs;
      setSubtitlesOnly(onlySubs);
      if (onlySubs) {
        browserTtsRef.current?.stop();
        playerRef.current?.stop();
      }
      pushParticipantState({ subtitlesOnly: onlySubs });
    },
    [pushParticipantState]
  );

  const setAutoAlternate = useCallback((nextVal: boolean) => {
    setAutoAlternateState(nextVal);
    const activeSess = sessionInfoRef.current;
    if (activeSess && socketRef.current?.connected) {
      socketRef.current.emit('live:auto-alternate-update', {
        sessionId: activeSess.sessionId,
        guestToken: activeSess.guestToken,
        autoAlternate: nextVal,
      });
    }
  }, []);

  const updateMicProfile = useCallback((nextProfile: LiveMicSensitivityProfile) => {
    setMicProfile(nextProfile);
    captureRef.current?.updateSensitivity(nextProfile);
    browserCaptureRef.current?.updateSensitivity(nextProfile);
  }, []);

  const clearLocalModelCache = useCallback(async () => {
    await Promise.all([clearAllCachedModels(), clearLocalOnnxCache()]);
    setDownloadedOnnxIds([]);
    refreshCachedModelsList();
  }, [refreshCachedModelsList]);

  const downloadRequiredOnnxForPair = useCallback(async () => {
    if (isDownloadingOnnx) return;
    setIsDownloadingOnnx(true);
    setErrorMessage(null);
    try {
      setStatusNotice(t('simplifyLive.common.downloadingWhisper'));
      await downloadLocalWhisperOnnx((p) => setOnnxDownloadProgress(p));
      setDownloadedOnnxIds(listDownloadedOnnxIds());

      const src = mySpokenLangRef.current || userLang;
      const tgt = myTargetLangRef.current === src ? interlocutorLang : myTargetLangRef.current;
      const forwardSteps = resolveMtStepsForPair(src, tgt);
      const reverseSteps = resolveMtStepsForPair(tgt, src);
      const uniqueIds = Array.from(
        new Set([...forwardSteps, ...reverseSteps].map((s) => s.itemId))
      );

      for (const itemId of uniqueIds) {
        setStatusNotice(t('simplifyLive.common.downloadingMt', { model: itemId }));
        await downloadLocalOpusMtOnnx(itemId, (p) => setOnnxDownloadProgress(p));
        setDownloadedOnnxIds(listDownloadedOnnxIds());
      }

      await prewarmOfflineTtsAudioCache([src, tgt]);
      setStatusNotice(t('simplifyLive.common.offlineModelsReady'));
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : t('simplifyLive.common.offlineModelsDownloadError')
      );
      setStatusNotice(null);
    } finally {
      setIsDownloadingOnnx(false);
      setOnnxDownloadProgress(null);
    }
  }, [interlocutorLang, isDownloadingOnnx, t, userLang]);

  const exportSessionTranscript = useCallback(() => {
    const content = formatTranscriptExport(subtitles, userLang, interlocutorLang);
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `simplify-live-reunion-${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, [interlocutorLang, subtitles, userLang]);

  const exportSessionMarkdown = useCallback(() => {
    exportTranscriptMarkdown(subtitles, {
      participants,
      userLang,
      interlocutorLang,
      moderationMode,
      sessionId: sessionInfo?.sessionId,
    });
  }, [interlocutorLang, moderationMode, participants, sessionInfo?.sessionId, subtitles, userLang]);

  const exportSessionPdf = useCallback(async () => {
    await exportTranscriptPdf(subtitles, {
      participants,
      userLang,
      interlocutorLang,
      moderationMode,
      sessionId: sessionInfo?.sessionId,
    });
  }, [interlocutorLang, moderationMode, participants, sessionInfo?.sessionId, subtitles, userLang]);

  const swapLanguages = useCallback(() => {
    updateLanguagePair(interlocutorLang, userLang);
  }, [interlocutorLang, updateLanguagePair, userLang]);

  const selectSystemMode = useCallback((mode: SystemEngineMode) => {
    const applied = setUserPreferredEngineMode(mode);
    setSystemEngineMode(applied);
    setPreferredTarget(applied === 'client_local' ? 'client_local' : 'internal_server');
  }, []);

  const retryUnlockAudio = useCallback(() => {
    unlockLiveAudioOutput();
    browserTtsRef.current?.resumeQueue();
    playerRef.current?.resume();
    setAutoplayBlocked(false);
    setStatusNotice(`🔊 ${t('simplifyLive.common.audioUnlocked')}`);
  }, [t]);

  /**
   * Programmatic helper to simulate/push a continuous segment (e.g. verification tests).
   */
  const pushMeetingSegment = useCallback(
    (text: string, flushAll = true) => {
      if (!abortRef.current) {
        abortRef.current = new AbortController();
      }
      const { sourceLang, targetLang } = resolveSpeakerLanguages(localRole);
      const clauses = trackerRef.current.pushRecognizedDelta(text, { flushAll });
      const nowPerf = performance.now();
      for (const c of clauses) {
        enqueueRoomClause({
          speaker: localRole,
          clauseText: c.text,
          sequenceNumber: c.sequenceNumber,
          sourceLang,
          targetLang,
          capturedAt: nowPerf,
          controller: abortRef.current,
        });
      }
      return clauses.length;
    },
    [enqueueRoomClause, localRole, resolveSpeakerLanguages]
  );

  /**
   * Processes a recorded audio file from native OS recorder (`<input type="file" accept="audio/*" capture />`),
   * bypassing Android Chrome's floating-overlay permission dialog block.
   */
  const submitNativeAudioFile = useCallback(
    async (file: File, speaker: BilingualSpeakerRole = localRole) => {
      if (!file) return;
      unlockLiveAudioOutput();
      setErrorMessage(null);
      setStatusNotice(`⏳ ${t('simplifyLive.bilingual.processingAudioFile')}`);
      try {
        const arrayBuf = await file.arrayBuffer();
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
        const channelData = decoded.getChannelData(0);
        const resampled = downsampleFloat32(channelData, decoded.sampleRate, 16000);
        const wavBlob = encodePcmFloat32ToWavBlob(resampled, 16000);
        await ctx.close().catch(() => {});

        const controller = new AbortController();
        abortRef.current = controller;
        await processContinuousPcmChunk(speaker, wavBlob, Date.now() % 10000, controller);
        setStatusNotice(`✅ ${t('simplifyLive.bilingual.audioFileSent')}`);
      } catch (err: unknown) {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : t('simplifyLive.errors.audioFileProcessFailed')
        );
      }
    },
    [localRole, processContinuousPcmChunk, t]
  );

  // Resolve the active or most recent speaker profile so every participant's screen shows
  // the speaker's photo, name, status, and short biography right next to the live transcription.
  const activeSpeakerParticipant = useMemo((): MeetingParticipant | null => {
    const resolvedSelfName =
      participantName && !LEGACY_DEFAULT_NAMES.has(participantName)
        ? participantName
        : isOrganizer
          ? 'Organisateur'
          : isCollaborator
            ? 'Collaborateur'
            : t('simplifyLive.speaker.participant');
    const resolvedSelfStatus =
      participantStatus && !LEGACY_DEFAULT_STATUSES.has(participantStatus)
        ? participantStatus
        : isOrganizer
          ? 'Organisateur de la réunion'
          : isCollaborator
            ? 'Collaborateur de la réunion'
            : t('simplifyLive.speaker.participant');

    const localSelfProfile: MeetingParticipant = {
      id: participantId,
      name: resolvedSelfName,
      firstName: participantFirstName,
      lastName: participantLastName,
      statusTitle: resolvedSelfStatus,
      shortBio: participantBio,
      photoDataUrl: participantPhoto,
      spokenLang: mySpokenLang,
      targetLang: myTargetLang,
      role: isOrganizer || isCollaborator ? 'moderator' : 'participant',
      meetingRole: myMeetingRole,
      collaboratorPermissions: myCollaboratorPermissions,
      micAllowed: myMicAllowed,
      speakRequestStatus: mySpeakRequestStatus,
      micState,
      handRaised: myHandRaised,
      handRaisedAt: null,
      connected: true,
      ttsEnabled,
      subtitlesOnly,
      joinedAt: 0,
      lastSeenAt: Date.now(),
    };

    // 1. Check activeSpeakerIds from server roster
    if (activeSpeakerIds.length > 0) {
      const activeId = activeSpeakerIds[0];
      if (activeId === participantId) return localSelfProfile;
      const found = participants.find((p) => p.id === activeId);
      if (found) return found;
    }

    // 2. Check if local mic is currently speaking / open
    if (
      micState === 'speaking' ||
      micState === 'mic_enabled' ||
      micState === 'paused_silence'
    ) {
      return localSelfProfile;
    }

    // 3. Check if any participant in roster has mic open/speaking
    const speakingInRoster = participants.find(
      (p) =>
        p.connected &&
        (p.micState === 'speaking' ||
          p.micState === 'mic_enabled' ||
          p.micState === 'paused_silence')
    );
    if (speakingInRoster) {
      return speakingInRoster.id === participantId ? localSelfProfile : speakingInRoster;
    }

    // 4. Check floor holder in moderated mode
    if (floorHolderId) {
      if (floorHolderId === participantId) return localSelfProfile;
      const holder = participants.find((p) => p.id === floorHolderId);
      if (holder) return holder;
    }

    // 5. Fallback to the speaker of the most recent subtitle turn
    if (subtitles.length > 0) {
      const latest = subtitles[subtitles.length - 1];
      if (latest.speakerId === participantId) return localSelfProfile;
      if (latest.speakerId) {
        const fromRoster = participants.find((p) => p.id === latest.speakerId);
        if (fromRoster) return fromRoster;
      }
      return {
        id: latest.speakerId || 'recent_speaker',
        name:
          latest.speakerName ||
          (latest.speakerRole === 'user'
            ? t('simplifyLive.speaker.host')
            : t('simplifyLive.speaker.participant')),
        firstName: latest.speakerFirstName,
        lastName: latest.speakerLastName,
        statusTitle:
          latest.speakerStatus ||
          (latest.speakerRole === 'user'
            ? t('simplifyLive.speaker.moderator')
            : t('simplifyLive.speaker.participant')),
        shortBio: latest.speakerBio || '',
        photoDataUrl: latest.speakerPhoto || '',
        spokenLang: latest.sourceLang || userLang,
        targetLang: latest.targetLang || interlocutorLang,
        role: latest.speakerRole === 'user' ? 'moderator' : 'participant',
        micState: 'turn_ended',
        handRaised: false,
        handRaisedAt: null,
        connected: true,
        ttsEnabled: true,
        subtitlesOnly: false,
        joinedAt: latest.createdAt,
        lastSeenAt: latest.createdAt,
      };
    }

    return localSelfProfile;
  }, [
    activeSpeakerIds,
    floorHolderId,
    i18nHook.language,
    interlocutorLang,
    isGuestMode,
    isModerator,
    micState,
    myHandRaised,
    mySpokenLang,
    myTargetLang,
    participantBio,
    participantFirstName,
    participantId,
    participantLastName,
    participantName,
    participantPhoto,
    participantStatus,
    participants,
    subtitles,
    subtitlesOnly,
    t,
    ttsEnabled,
    userLang,
  ]);

  const meetingSummary = useMemo(
    () =>
      generateMeetingSummary(subtitles, {
        participants,
        userLang,
        interlocutorLang,
        moderationMode,
        sessionId: sessionInfo?.sessionId,
      }),
    [
      i18nHook.language,
      interlocutorLang,
      moderationMode,
      participants,
      sessionInfo?.sessionId,
      subtitles,
      userLang,
    ]
  );

  return {
    participantId,
    participantName,
    participantFirstName,
    participantLastName,
    participantStatus,
    participantBio,
    participantPhoto,
    setParticipantName,
    updateParticipantProfile,
    uploadParticipantPhoto,
    activeSpeakerParticipant,
    meetingSummary,
    isModerator,
    myMeetingRole,
    myCollaboratorPermissions,
    isOrganizer,
    isCollaborator,
    canManageMeeting,
    hasMeetingPermission,
    collaborators,
    entriesLocked,
    speakRequestsEnabled,
    allMicsMuted,
    myMicAllowed,
    micDisabledReason,
    mySpeakRequestStatus,
    authRequiredToOrganize,
    userLang,
    interlocutorLang,
    mySpokenLang,
    myTargetLang,
    updateMyLanguages,
    updateLanguagePair,
    swapLanguages,
    autoAlternate,
    setAutoAlternate,
    deviceRoutingMode,
    setDeviceRoutingMode,
    micProfile,
    updateMicProfile,
    micState,
    moderationMode,
    setModerationMode,
    floorHolderId,
    isAllowedFloorLocally,
    activeSpeakerIds,
    hasSpeakingConflict,
    participants,
    raiseHandQueue,
    myHandRaised,
    myHandQueuePosition,
    raiseHand,
    cancelHand,
    yieldFloor,
    grantFloor,
    rejectSpeakRequest,
    revokeFloor,
    muteParticipant,
    muteAllParticipants,
    unmuteAllParticipants,
    toggleEntriesLock,
    toggleSpeakRequests,
    grantMeetingCollaborator,
    revokeMeetingCollaborator,
    openExistingMeeting,
    closeActiveTurn,
    clearHandQueue,
    ttsEnabled,
    setTtsEnabled: updateTtsEnabled,
    subtitlesOnly,
    setSubtitlesOnly: updateSubtitlesOnly,
    headphonesMode,
    setHeadphonesMode,
    systemEngineMode,
    enabledModes,
    selectSystemMode,
    preferredTarget,
    setPreferredTarget,
    languages,
    asrLanguages,
    targetLanguages,
    backendStatus,
    browserSpeechSupported,
    shouldUseHybridBrowserMode,
    cachedModels,
    downloadedOnnxIds,
    localOnnxStatus,
    isDownloadingOnnx,
    onnxDownloadProgress,
    downloadRequiredOnnxForPair,
    clearLocalModelCache,
    deviceReport,
    isLoadingMeta,
    activeSpeaker,
    turnPhase,
    pipelineState,
    pipelineStateLabel: getLivePipelineStateLabel(pipelineState, t, i18nHook.language),
    lifecycleStats: lifecycleTrackerRef.current.getStats(),
    recoveryInfo,
    autoplayBlocked,
    retryUnlockAudio,
    subtitles,
    liveDraft,
    isTranslatingStream,
    micLevel,
    speechDetected,
    statusNotice,
    errorMessage,
    engineErrorCode,
    lastLatency,
    latencySummary: latencyMonitorRef.current.getAverageSummary(),
    sessionInfo,
    refreshServerStatus,
    retryInternalEngines,
    startSpeakerTurn,
    stopAndTranslateNow,
    stopMicManually,
    interruptAll,
    replayTurnAudio,
    clearConversation,
    resetAndNewSession,
    exportSessionTranscript,
    exportSessionMarkdown,
    exportSessionPdf,
    pushMeetingSegment,
    submitNativeAudioFile,
    conference,
    accessState,
    accessMessage,
    serverClockOffsetMs,
    waitingParticipants,
    conferenceWarning,
    pendingMemoryWordCount,
    createScheduledConference,
    startConference,
    extendConference,
    endConferenceForAll,
    revokeAndRegenerateLink,
    admitWaitingParticipant,
    rejectWaitingParticipant,
    kickParticipant,
    updateWaitingRoomChecks,
  };
}
