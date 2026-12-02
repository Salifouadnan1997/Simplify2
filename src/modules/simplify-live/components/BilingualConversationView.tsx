/**
 * Simplify Live — Mode B View (Continuous Multilingual Meeting & Bilingual Salon)
 *
 * Fixed central meeting layout for Host / Moderator:
 * - Compact top bar with language selectors, Profile button, Meeting Report & PDF export button, QR invite, and room roster.
 * - Fixed central workspace: ActiveSpeakerSideCard (photo, name, status, short bio of whoever takes the floor) + Locked Live Transcription Frame in the center (scrolls internally, never shifts).
 * - Organized bottom control bar: Open/Mute Mic, Yield Floor, Raise Hand, Partner Mic (1-phone mode), and quick text intervention.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { formatTime, getLanguageDisplayName } from '../../../i18n';
import { unlockLiveAudioOutput } from '../audio/liveBrowserSpeechSynthesis';
import {
  resolveTranslationForLanguage,
  useBilingualConversation,
} from '../hooks/useBilingualConversation';
import { LocalQrCodeCanvas } from './LocalQrCodeCanvas';
import { MeetingParticipantsPanel } from './MeetingParticipantsPanel';
import { ConferenceScheduleModal } from './ConferenceScheduleModal';
import {
  MeetingReportModal,
  SpeakerProfileModal,
} from './MeetingSpeakerAndReportModals';
import { LiveSettingsModal } from './LiveSettingsModal';
import { LiveBottomDock } from './LiveBottomDock';
import {
  getInstalledPacksOnly,
  getInstalledTranslationPacks,
  getLanguageCodesWithInstalledPacks,
  sortLanguagesWithInstalledPacksFirst,
  type TranslationPackMeta,
} from '../services/liveLanguagePacksHelper';
import {
  getEngineErrorLabel,
  isMicRelatedError,
  isOfflineOnnxRelatedError,
} from '../utils/liveI18n';

interface BilingualConversationViewProps {
  installedPacks?: TranslationPackMeta[];
  onOpenPacksModal?: () => void;
  onOpenDictionaryModal?: () => void;
  dictionaryCount?: number;
  initialMeeting?: {
    sessionId: string;
    guestToken: string;
    hostKey?: string;
  } | null;
  onRequestLogin?: () => void;
  onOpenMyMeetings?: () => void;
}

export const BilingualConversationView: React.FC<BilingualConversationViewProps> = ({
  installedPacks,
  onOpenPacksModal,
  onOpenDictionaryModal,
  dictionaryCount = 0,
  initialMeeting = null,
  onRequestLogin,
  onOpenMyMeetings,
}) => {
  const { t, i18n } = useTranslation();
  const {
    participantId,
    participantName,
    participantFirstName,
    participantLastName,
    participantStatus,
    participantBio,
    participantPhoto,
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
    closeActiveTurn,
    clearHandQueue,
    ttsEnabled,
    setTtsEnabled,
    subtitlesOnly,
    setSubtitlesOnly,
    headphonesMode,
    setHeadphonesMode,
    preferredTarget,
    asrLanguages,
    targetLanguages,
    backendStatus,
    shouldUseHybridBrowserMode,
    localOnnxStatus,
    isDownloadingOnnx,
    onnxDownloadProgress,
    downloadRequiredOnnxForPair,
    isLoadingMeta,
    activeSpeaker,
    turnPhase,
    pipelineState,
    pipelineStateLabel,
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
    latencySummary,
    sessionInfo,
    refreshServerStatus,
    retryInternalEngines,
    startSpeakerTurn,
    stopAndTranslateNow,
    interruptAll,
    replayTurnAudio,
    clearConversation,
    resetAndNewSession,
    openExistingMeeting,
    exportSessionTranscript,
    exportSessionMarkdown,
    exportSessionPdf,
    pushMeetingSegment,
    conference,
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
  } = useBilingualConversation({
    externalSessionId: initialMeeting?.sessionId,
    externalGuestToken: initialMeeting?.guestToken,
    externalHostKey: initialMeeting?.hostKey,
  });

  const lastOpenedMeetingIdRef = useRef<string | null>(initialMeeting?.sessionId || null);
  useEffect(() => {
    if (
      initialMeeting?.sessionId &&
      initialMeeting.sessionId !== lastOpenedMeetingIdRef.current
    ) {
      lastOpenedMeetingIdRef.current = initialMeeting.sessionId;
      void openExistingMeeting(initialMeeting);
    }
  }, [initialMeeting, openExistingMeeting]);

  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [showSettingsDrawer, setShowSettingsDrawer] = useState(false);
  const [showInviteDrawer, setShowInviteDrawer] = useState(false);
  const [showRoomPanel, setShowRoomPanel] = useState(false);
  const [faceToFaceFlip, setFaceToFaceFlip] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [dismissedWarningKey, setDismissedWarningKey] = useState<string | null>(null);
  const [manualTextTurn, setManualTextTurn] = useState('');
  const [headerSlotEl, setHeaderSlotEl] = useState<HTMLElement | null>(null);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      setHeaderSlotEl(document.getElementById('simplify-tool-header-slot'));
    }
  }, []);

  const activePacks = useMemo(
    () => installedPacks ?? getInstalledTranslationPacks(),
    [installedPacks]
  );
  const installedCount = useMemo(
    () => getInstalledPacksOnly(activePacks).length,
    [activePacks]
  );
  const installedLangCodes = useMemo(
    () => getLanguageCodesWithInstalledPacks(activePacks),
    [activePacks]
  );
  const orderedAsrLanguages = useMemo(
    () => sortLanguagesWithInstalledPacksFirst(asrLanguages, activePacks),
    [activePacks, asrLanguages]
  );

  const guestInviteUrl = useMemo(() => {
    if (!sessionInfo || typeof window === 'undefined') return '';
    return `${window.location.origin}/live/${encodeURIComponent(
      sessionInfo.sessionId
    )}?token=${encodeURIComponent(sessionInfo.guestToken)}`;
  }, [sessionInfo]);

  const completedSubtitlesCount = useMemo(
    () => subtitles.filter((item) => !item.isPartial).length,
    [subtitles]
  );

  const latestCompletedTurn = useMemo(() => {
    for (let i = subtitles.length - 1; i >= 0; i -= 1) {
      if (!subtitles[i].isPartial) return subtitles[i];
    }
    return null;
  }, [subtitles]);

  const handleCopyInviteLink = async () => {
    unlockLiveAudioOutput();
    if (!guestInviteUrl || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(guestInviteUrl);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2200);
    } catch {
      setLinkCopied(false);
    }
  };

  const isMyMicOpen =
    micState === 'mic_enabled' ||
    micState === 'speaking' ||
    micState === 'paused_silence';
  const isBusy = turnPhase !== 'idle' || isMyMicOpen;
  const getLangMeta = (code: string) =>
    targetLanguages.find((l) => l.code === code) ||
    asrLanguages.find((l) => l.code === code);

  const langLabel = (code: string) => getLanguageDisplayName(code, i18n.language);
  const userMeta = getLangMeta(userLang);
  const partnerMeta = getLangMeta(interlocutorLang);
  const activeSpeakerLangMeta = getLangMeta(
    activeSpeakerParticipant?.spokenLang || mySpokenLang
  );
  const isTwoDevicesSalon =
    deviceRoutingMode === 'two_devices' || (sessionInfo?.participantCount || 1) >= 2;

  const pendingControlCount = raiseHandQueue.length + waitingParticipants.length;

  if (authRequiredToOrganize) {
    return (
      <div className="rounded-3xl border border-indigo-200 bg-indigo-50/70 p-6 sm:p-8 text-center space-y-3">
        <div className="text-4xl">🔐</div>
        <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
          Connexion requise pour organiser une réunion
        </h3>
        <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
          Connectez-vous à votre compte Simplify pour créer une réunion persistante, retrouver
          automatiquement vos droits d’organisateur et consulter l’historique de vos réunions. Les
          participants invités via un lien peuvent toujours rejoindre sans compte.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
          {onRequestLogin && (
            <button
              type="button"
              onClick={onRequestLogin}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-extrabold cursor-pointer shadow-xs"
            >
              🔑 Se connecter pour organiser
            </button>
          )}
          <button
            type="button"
            onClick={() => void resetAndNewSession()}
            className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs sm:text-sm font-bold cursor-pointer"
          >
            🔄 Réessayer
          </button>
        </div>
      </div>
    );
  }

  const headerControls = (
    <div className="flex items-center gap-2 min-w-0">
      <button
        type="button"
        onClick={() => setShowSettingsDrawer(true)}
        disabled={isMyMicOpen}
        title="Changer de langue"
        aria-label="Changer de langue"
        className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-extrabold text-slate-900 whitespace-nowrap cursor-pointer disabled:opacity-60 inline-flex items-center gap-1 transition-colors"
        dir="ltr"
      >
        <span>{userMeta?.flag || '🌐'}</span>
        <span>{userLang.toUpperCase()}</span>
        <span className="text-slate-400">⇄</span>
        <span>{partnerMeta?.flag || '🌐'}</span>
        <span>{interlocutorLang.toUpperCase()}</span>
        {entriesLocked && <span className="text-[11px] ms-0.5">🔒</span>}
        {allMicsMuted && <span className="text-[11px] ms-0.5">🔇</span>}
      </button>

      <button
        type="button"
        data-testid="live-open-settings-btn"
        onClick={() => setShowSettingsDrawer(true)}
        aria-label="Paramètres"
        title="Paramètres"
        className="h-8 w-8 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-base cursor-pointer flex items-center justify-center shadow-2xs transition-colors shrink-0"
      >
        ⚙️
      </button>
    </div>
  );

  return (
    <div className="space-y-2.5" onClick={() => unlockLiveAudioOutput()}>
      {/* Portal language pair & settings gear into the slim top tool header bar */}
      {headerSlotEl ? (
        createPortal(headerControls, headerSlotEl)
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white px-3 py-2 shadow-2xs flex items-center justify-end gap-2">
          {headerControls}
        </div>
      )}

      {/* Show pre-end warning banner ONLY when an urgent time warning actually fires */}
      {conferenceWarning &&
        dismissedWarningKey !== `${conferenceWarning.minutesRemaining}_${conferenceWarning.message}` && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950 font-bold flex flex-wrap items-center justify-between gap-2">
            <span>⚠️ {conferenceWarning.message}</span>
            <div className="flex items-center gap-1.5">
              {isOrganizer && (
                <button
                  type="button"
                  onClick={() => void extendConference({ addMinutes: 15 })}
                  className="px-2.5 py-1 rounded-lg bg-amber-900 hover:bg-amber-950 text-white text-[11px] font-extrabold cursor-pointer"
                >
                  ➕ 15 min
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  setDismissedWarningKey(
                    `${conferenceWarning.minutesRemaining}_${conferenceWarning.message}`
                  )
                }
                aria-label={t('simplifyLive.ui.closeAlertAria')}
                className="px-2 py-1 rounded-lg text-amber-800 hover:bg-amber-100 text-[11px] cursor-pointer"
              >
                ✕
              </button>
            </div>
          </div>
        )}

      {(conference?.status === 'ENDED' || conference?.status === 'CANCELLED') && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900 flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-extrabold">
              {conference.status === 'CANCELLED'
                ? `🚫 ${t('simplifyLive.ui.conferenceCancelledBanner')}`
                : `⏹️ ${t('simplifyLive.ui.conferenceEndedBanner')}`}
            </p>
            <p className="text-[11px] text-rose-700 mt-0.5">
              {t('simplifyLive.ui.expiredLinkHint')}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowReportModal(true)}
              className="px-3 py-1.5 rounded-xl bg-white border border-rose-200 text-rose-900 font-bold cursor-pointer"
            >
              📋 {t('simplifyLive.ui.reportShort')}
            </button>
            <button
              type="button"
              onClick={() => setShowScheduleModal(true)}
              className="px-3 py-1.5 rounded-xl bg-indigo-600 text-white font-bold cursor-pointer"
            >
              📅 {t('simplifyLive.ui.rescheduleButton')}
            </button>
            <button
              type="button"
              onClick={() => void resetAndNewSession()}
              className="px-3 py-1.5 rounded-xl bg-slate-900 text-white font-bold cursor-pointer"
            >
              🔄 {t('simplifyLive.bilingual.newRoom')}
            </button>
          </div>
        </div>
      )}

      {/* Upright Partner Display Banner (when enabled) */}
      {faceToFaceFlip && (
        <div className="rounded-2xl border-2 border-slate-800 bg-slate-900 text-white p-3.5 shadow-sm space-y-1">
          <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-slate-300">
            <span>
              🤝{' '}
              {t('simplifyLive.ui.partnerViewHeader', {
                lang: `${partnerMeta?.flag || '🌐'} ${langLabel(interlocutorLang)}`,
              })}
            </span>
            <span>💬 {t('simplifyLive.ui.largeFormatBadge')}</span>
          </div>
          {latestCompletedTurn ? (
            <p
              dir={
                getLangMeta(
                  latestCompletedTurn.speakerRole === 'user'
                    ? latestCompletedTurn.targetLang
                    : latestCompletedTurn.sourceLang
                )?.isRtl
                  ? 'rtl'
                  : 'ltr'
              }
              className="text-base sm:text-lg font-extrabold leading-snug break-words"
            >
              {latestCompletedTurn.speakerRole === 'user'
                ? latestCompletedTurn.translatedText
                : latestCompletedTurn.sourceText}
            </p>
          ) : (
            <p className="text-xs text-slate-300 italic">
              {t('simplifyLive.ui.waitingPartnerPhrase')}
            </p>
          )}
        </div>
      )}

      {/* Compact Error / Conflict Notice */}
      {errorMessage && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 font-medium space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>⚠️ {errorMessage}</span>
            <div className="flex flex-wrap items-center gap-2">
              {(engineErrorCode === 'ASR_ENGINE_UNAVAILABLE' ||
                engineErrorCode === 'MT_ENGINE_UNAVAILABLE' ||
                engineErrorCode === 'TTS_ENGINE_UNAVAILABLE') && (
                <span className="px-2 py-0.5 rounded-md bg-rose-100 border border-rose-300 text-rose-900 text-[10px] font-bold">
                  {getEngineErrorLabel(engineErrorCode, t, i18n.language)}
                </span>
              )}
              {isOfflineOnnxRelatedError(errorMessage, engineErrorCode) && (
                <button
                  type="button"
                  disabled={isDownloadingOnnx}
                  onClick={() => void downloadRequiredOnnxForPair()}
                  className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-xs font-bold cursor-pointer"
                >
                  {isDownloadingOnnx
                    ? `⏳ (${onnxDownloadProgress?.percent ?? 0}%)...`
                    : `📥 ${t('simplifyLive.ui.downloadModelsShort')}`}
                </button>
              )}
              {isMicRelatedError(errorMessage, engineErrorCode) && (
                <button
                  type="button"
                  data-live-mic-trigger="true"
                  onClick={() => void startSpeakerTurn('user')}
                  className="px-2.5 py-1 rounded-lg bg-rose-700 text-white text-xs font-bold cursor-pointer"
                >
                  🎙️ {t('simplifyLive.ui.retryMicButton')}
                </button>
              )}
              {(engineErrorCode === 'ASR_ENGINE_UNAVAILABLE' ||
                engineErrorCode === 'MT_ENGINE_UNAVAILABLE' ||
                engineErrorCode === 'TTS_ENGINE_UNAVAILABLE') && (
                <button
                  type="button"
                  onClick={() => void retryInternalEngines()}
                  disabled={isLoadingMeta}
                  className="px-2.5 py-1 rounded-lg bg-rose-700 hover:bg-rose-800 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                >
                  🔄 {t('simplifyLive.common.retry')}
                </button>
              )}
            </div>
          </div>
          {(engineErrorCode === 'ASR_ENGINE_UNAVAILABLE' ||
            engineErrorCode === 'MT_ENGINE_UNAVAILABLE' ||
            engineErrorCode === 'TTS_ENGINE_UNAVAILABLE') && (
            <div className="text-[11px] text-rose-900 pt-1 border-t border-rose-200/80">
              {t('simplifyLive.ui.strictInternalBanner')}
            </div>
          )}
        </div>
      )}

      {autoplayBlocked && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs text-amber-900 font-semibold flex flex-wrap items-center justify-between gap-2">
          <span>🔇 {t('simplifyLive.common.autoplayBlockedHint')}</span>
          <button
            type="button"
            onClick={retryUnlockAudio}
            className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer"
          >
            🔊 {t('simplifyLive.common.enableSound')}
          </button>
        </div>
      )}

      {hasSpeakingConflict && !errorMessage && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs text-amber-900 font-semibold">
          ⚠️ {t('simplifyLive.ui.simultaneousConflictHint')}
        </div>
      )}

      {/* FULL-WIDTH CENTRAL TRANSCRIPTION FRAME (Participant profile card removed from here and moved into compact bottom dock) */}
      <div className="flex flex-col h-[460px] sm:h-[520px] overflow-hidden">
        <div className="flex-1 min-h-0 bg-white border border-slate-200 rounded-2xl flex flex-col overflow-hidden shadow-2xs">
          <div className="shrink-0 px-4 py-2.5 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-sm">💬</span>
              <span className="text-xs font-extrabold text-slate-800 truncate">
                {t('simplifyLive.ui.fixedFrameHeader')}
              </span>
            </div>
            <span className="text-[11px] font-semibold text-indigo-700 truncate">
              {pipelineState === 'RECOVERING' && recoveryInfo ? (
                `🔄 ${t('simplifyLive.common.recoveringMic', {
                  attempt: recoveryInfo.attempt,
                  max: recoveryInfo.maxAttempts,
                })}`
              ) : statusNotice ? (
                statusNotice
              ) : speechDetected ? (
                `🗣️ ${t('simplifyLive.ui.activeSpeech')}`
              ) : (
                <span dir="ltr">
                  {userMeta?.flag || ''} {userLang.toUpperCase()} ⇄{' '}
                  {partnerMeta?.flag || ''} {interlocutorLang.toUpperCase()}
                </span>
              )}
            </span>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-3.5 sm:p-4 space-y-3">
            {subtitles.length === 0 && !liveDraft ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-4">
                <div className="text-3xl mb-2">👥</div>
                <p className="text-sm font-bold text-slate-800">
                  {t('simplifyLive.bilingual.emptyTitle')} (
                  <span dir="ltr">
                    {userMeta?.flag || ''} {userLang.toUpperCase()} ⇄{' '}
                    {partnerMeta?.flag || ''} {interlocutorLang.toUpperCase()}
                  </span>
                  )
                </p>
                <p className="text-xs text-slate-500 mt-1 max-w-md">
                  {t('simplifyLive.ui.lockedFrameDescription')}
                </p>
              </div>
            ) : (
              <>
                {subtitles.map((entry) => {
                  const isMine = entry.speakerId
                    ? entry.speakerId === participantId
                    : entry.speakerRole === 'user';
                  const srcMeta = getLangMeta(entry.sourceLang);
                  const displayTargetLang = isMine ? entry.targetLang : myTargetLang;
                  const tgtMeta = getLangMeta(displayTargetLang);
                  const localizedTranslation = isMine
                    ? entry.translatedText ||
                      resolveTranslationForLanguage(entry, entry.targetLang)
                    : resolveTranslationForLanguage(entry, myTargetLang);

                  return (
                    <div
                      key={entry.id}
                      className={`rounded-2xl border p-3 space-y-1.5 ${
                        isMine
                          ? 'bg-indigo-50/60 border-indigo-200 ms-0 sm:ms-6'
                          : 'bg-slate-50 border-slate-200 me-0 sm:me-6'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-slate-500">
                        <div className="flex items-center gap-2 min-w-0">
                          {entry.speakerPhoto ? (
                            <img
                              src={entry.speakerPhoto}
                              alt={entry.speakerName || t('simplifyLive.speaker.roleLabel')}
                              className="w-5 h-5 rounded-full object-cover shrink-0"
                            />
                          ) : (
                            <span>{isMine ? '🧑' : '🤝'}</span>
                          )}
                          <span className="truncate text-slate-800">
                            {entry.speakerName ||
                              (isMine
                                ? t('simplifyLive.personal.meTag')
                                : t('simplifyLive.speaker.participant'))}
                            {entry.speakerStatus ? ` · ${entry.speakerStatus}` : ''} (
                            {srcMeta?.flag || ''} {entry.sourceLang.toUpperCase()})
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {!entry.isPartial && Boolean(localizedTranslation || entry.ttsReplayAvailable) && (
                            <button
                              type="button"
                              onClick={() => void replayTurnAudio(entry.id)}
                              className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 text-xs font-bold shadow-2xs cursor-pointer"
                            >
                              🔊 {t('simplifyLive.ui.listenShort')}
                            </button>
                          )}
                          <span className="tabular-nums" dir="ltr">
                            {formatTime(entry.createdAt, i18n.language)}
                          </span>
                        </div>
                      </div>

                      <p
                        dir={srcMeta?.isRtl ? 'rtl' : 'ltr'}
                        className="text-xs sm:text-sm text-slate-600 leading-relaxed"
                      >
                        {entry.sourceText}
                      </p>

                      {displayTargetLang !== entry.sourceLang && (
                        <div className="pt-1.5 border-t border-slate-200/80">
                          <div className="text-[10px] font-bold text-indigo-700 mb-0.5">
                            {tgtMeta?.flag || '🌐'}{' '}
                            {t('simplifyLive.ui.translatedTo', {
                              lang: langLabel(displayTargetLang),
                            })}
                            {isMine && isTwoDevicesSalon
                              ? ` ${t('simplifyLive.ui.broadcastToRoomSuffix')}`
                              : ''}
                          </div>
                          {entry.isPartial ? (
                            <p className="text-xs text-slate-400 italic">
                              ⏳ {t('simplifyLive.ui.progressiveTranslation')}
                            </p>
                          ) : entry.mtError ? (
                            <p className="text-xs font-semibold text-rose-700">
                              ⚠️ {entry.mtError}
                            </p>
                          ) : (
                            <p
                              dir={tgtMeta?.isRtl ? 'rtl' : 'ltr'}
                              className="text-sm sm:text-base font-bold text-slate-900 leading-snug"
                            >
                              {localizedTranslation}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}

                {liveDraft && (
                  <div className="rounded-2xl border border-dashed border-indigo-300 bg-indigo-50/40 p-3 space-y-1">
                    <div className="text-[11px] font-bold text-indigo-700">
                      🎙️{' '}
                      {t('simplifyLive.ui.liveSpeakingDraft', {
                        name: liveDraft.speakerName,
                      })}
                    </div>
                    <p className="text-sm font-medium text-slate-800">{liveDraft.text}</p>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Reorganized Compact Bottom Dock (Left compact controls + Active Speaker Logo with animated mic + 3-heads Scrollable Participants Row + Direct Moderation) */}
      <LiveBottomDock
        currentParticipantId={participantId}
        participants={participants}
        activeSpeakerParticipant={activeSpeakerParticipant}
        raiseHandQueue={raiseHandQueue}
        floorHolderId={floorHolderId}
        activeSpeakerIds={activeSpeakerIds}
        isMyMicOpen={isMyMicOpen}
        micState={micState}
        activeSpeakerRole={activeSpeaker}
        turnPhase={turnPhase}
        conferenceStatus={conference?.status}
        myMicAllowed={myMicAllowed}
        micDisabledReason={micDisabledReason}
        mySpeakRequestStatus={mySpeakRequestStatus}
        myHandRaised={myHandRaised}
        myHandQueuePosition={myHandQueuePosition}
        speakRequestsEnabled={speakRequestsEnabled}
        isTwoDevicesSalon={isTwoDevicesSalon}
        myFlag={userMeta?.flag || '🧑'}
        mySpokenLang={mySpokenLang}
        partnerFlag={partnerMeta?.flag || '🤝'}
        partnerLang={interlocutorLang}
        onToggleMyMic={() =>
          isMyMicOpen && activeSpeaker !== 'interlocutor'
            ? stopAndTranslateNow()
            : void startSpeakerTurn('user')
        }
        onTogglePartnerMic={() =>
          activeSpeaker === 'interlocutor' && turnPhase === 'listening'
            ? stopAndTranslateNow()
            : void startSpeakerTurn('interlocutor')
        }
        onYieldFloor={yieldFloor}
        onToggleRaiseHand={myHandRaised ? cancelHand : raiseHand}
        onInterruptAll={() => interruptAll(true)}
        canManageMeeting={canManageMeeting}
        canGrantFloor={
          isOrganizer ||
          hasMeetingPermission('manage_speak_requests') ||
          hasMeetingPermission('manage_mics')
        }
        canRevokeFloor={
          isOrganizer ||
          hasMeetingPermission('revoke_floor') ||
          hasMeetingPermission('manage_mics')
        }
        canManageMics={isOrganizer || hasMeetingPermission('manage_mics')}
        canLockEntries={isOrganizer || hasMeetingPermission('lock_entries')}
        allMicsMuted={allMicsMuted}
        entriesLocked={entriesLocked}
        waitingCount={waitingParticipants.length}
        onGrantFloor={grantFloor}
        onRevokeFloor={revokeFloor}
        onToggleMuteAll={() =>
          allMicsMuted ? unmuteAllParticipants() : muteAllParticipants()
        }
        onToggleEntriesLock={() => toggleEntriesLock(!entriesLocked)}
        onOpenRoomPanel={() => setShowRoomPanel(true)}
        onOpenMyProfile={() => setShowProfileModal(true)}
        getLangMeta={getLangMeta}
        manualTextTurn={manualTextTurn}
        onChangeManualText={setManualTextTurn}
        onSendManualText={() => {
          const clean = manualTextTurn.trim();
          if (!clean) return;
          unlockLiveAudioOutput();
          pushMeetingSegment(clean, true);
          setManualTextTurn('');
        }}
      />

      {/* Dedicated Essential Settings Modal */}
      <LiveSettingsModal
        isOpen={showSettingsDrawer}
        onClose={() => setShowSettingsDrawer(false)}
        variant="host"
        userLang={userLang}
        interlocutorLang={interlocutorLang}
        mySpokenLang={mySpokenLang}
        myTargetLang={myTargetLang}
        asrLanguages={orderedAsrLanguages}
        targetLanguages={targetLanguages}
        installedLangCodes={installedLangCodes}
        isMyMicOpen={isMyMicOpen}
        onUpdateLanguagePair={updateLanguagePair}
        onUpdateMyLanguages={updateMyLanguages}
        onSwapLanguages={swapLanguages}
        isTwoDevicesSalon={isTwoDevicesSalon}
        participantCount={sessionInfo?.participantCount || 1}
        onSetDeviceRoutingMode={setDeviceRoutingMode}
        subtitlesOnly={subtitlesOnly}
        onSetSubtitlesOnly={setSubtitlesOnly}
        ttsEnabled={ttsEnabled}
        onSetTtsEnabled={setTtsEnabled}
        headphonesMode={headphonesMode}
        onSetHeadphonesMode={setHeadphonesMode}
        autoAlternate={autoAlternate}
        onSetAutoAlternate={setAutoAlternate}
        micProfile={micProfile}
        onUpdateMicProfile={updateMicProfile}
        faceToFaceFlip={faceToFaceFlip}
        onToggleFaceToFaceFlip={() => setFaceToFaceFlip((prev) => !prev)}
        conference={conference}
        isOrganizer={isOrganizer}
        onEndConferenceForAll={() => void endConferenceForAll()}
        installedPacksCount={installedCount}
        onOpenPacksModal={onOpenPacksModal}
        dictionaryCount={dictionaryCount}
        onOpenDictionaryModal={onOpenDictionaryModal}
        onOpenMyMeetings={onOpenMyMeetings}
        onOpenProfileModal={() => setShowProfileModal(true)}
        onOpenReportModal={() => setShowReportModal(true)}
        onExportPdf={() => void exportSessionPdf()}
        onOpenScheduleModal={() => setShowScheduleModal(true)}
        onOpenInviteDrawer={isOrganizer && sessionInfo ? () => setShowInviteDrawer(true) : undefined}
        onRefreshStatus={() => void refreshServerStatus()}
        isLoadingMeta={isLoadingMeta}
        onClearConversation={clearConversation}
        canClearConversation={subtitles.length > 0 || isBusy}
      />

      {/* Modals (Overlay cleanly without shifting the central transcription frame) */}
      <SpeakerProfileModal
        isOpen={showProfileModal}
        onClose={() => setShowProfileModal(false)}
        firstName={participantFirstName}
        lastName={participantLastName}
        displayName={participantName}
        statusTitle={participantStatus}
        shortBio={participantBio}
        photoDataUrl={participantPhoto}
        onSaveProfile={updateParticipantProfile}
        onUploadPhoto={uploadParticipantPhoto}
      />

      <MeetingReportModal
        isOpen={showReportModal}
        onClose={() => setShowReportModal(false)}
        summary={meetingSummary}
        onDownloadPdf={exportSessionPdf}
        onDownloadMarkdown={exportSessionMarkdown}
        onDownloadTxt={exportSessionTranscript}
      />

      {showRoomPanel && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 max-w-2xl w-full p-5 shadow-xl space-y-3 max-h-[85dvh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h2 className="text-sm font-extrabold text-slate-900">
                {isOrganizer
                  ? '👑 Panneau de contrôle Organisateur'
                  : isCollaborator
                    ? '🤝 Panneau Collaborateur de réunion'
                    : `👥 ${t('simplifyLive.bilingual.participantsModalTitle')}`}
              </h2>
              <button
                type="button"
                onClick={() => setShowRoomPanel(false)}
                aria-label={t('simplifyLive.common.close')}
                className="w-8 h-8 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs cursor-pointer"
              >
                ✕
              </button>
            </div>
            <MeetingParticipantsPanel
              currentParticipantId={participantId}
              isModerator={canManageMeeting}
              myMeetingRole={myMeetingRole}
              myCollaboratorPermissions={myCollaboratorPermissions}
              collaborators={collaborators}
              moderationMode={moderationMode}
              entriesLocked={entriesLocked}
              speakRequestsEnabled={speakRequestsEnabled}
              allMicsMuted={allMicsMuted}
              floorHolderId={floorHolderId}
              activeSpeakerIds={activeSpeakerIds}
              participants={participants}
              raiseHandQueue={raiseHandQueue}
              conference={conference}
              waitingParticipants={waitingParticipants}
              onSetModerationMode={setModerationMode}
              onGrantFloor={grantFloor}
              onRejectSpeakRequest={rejectSpeakRequest}
              onRevokeFloor={revokeFloor}
              onMuteParticipant={muteParticipant}
              onMuteAllParticipants={muteAllParticipants}
              onUnmuteAllParticipants={unmuteAllParticipants}
              onToggleEntriesLock={toggleEntriesLock}
              onToggleSpeakRequests={toggleSpeakRequests}
              onGrantCollaborator={grantMeetingCollaborator}
              onRevokeCollaborator={revokeMeetingCollaborator}
              onCloseActiveTurn={closeActiveTurn}
              onClearHandQueue={clearHandQueue}
              onAdmitParticipant={(pid) => void admitWaitingParticipant(pid)}
              onRejectParticipant={(pid) => void rejectWaitingParticipant(pid)}
              onKickParticipant={(pid) => void kickParticipant(pid)}
              onStartConference={() => void startConference()}
              onExtendConference={extendConference}
              onEndConferenceForAll={(reason) => void endConferenceForAll(reason)}
            />
          </div>
        </div>
      )}

      {showInviteDrawer && sessionInfo && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 max-w-lg w-full p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h2 className="text-sm font-extrabold text-slate-900">
                📲 {t('simplifyLive.bilingual.inviteModalTitle')}
              </h2>
              <button
                type="button"
                onClick={() => setShowInviteDrawer(false)}
                aria-label={t('simplifyLive.common.close')}
                className="w-8 h-8 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs cursor-pointer"
              >
                ✕
              </button>
            </div>
            {conference && (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 px-3 py-2 text-xs space-y-0.5">
                <div className="font-extrabold text-slate-900">{conference.title}</div>
                <div className="text-[11px] text-slate-600 flex flex-wrap gap-2">
                  {conference.isScheduled && conference.scheduledDate && (
                    <span dir="ltr">
                      📅 {conference.scheduledDate} · {conference.startTime}–{conference.endTime} ({conference.timezone})
                    </span>
                  )}
                  <span>
                    {conference.accessMode === 'waiting_room'
                      ? `🛡️ ${t('simplifyLive.bilingual.inviteWaitingRoomEnabled')}`
                      : `🌐 ${t('simplifyLive.bilingual.inviteOpenAccess')}`}
                  </span>
                </div>
              </div>
            )}
            <div className="flex flex-col sm:flex-row items-center gap-4">
              <div className="shrink-0">
                <LocalQrCodeCanvas value={guestInviteUrl} size={156} />
              </div>
              <div className="flex-1 space-y-2 text-xs text-slate-700 text-center sm:text-start">
                <p className="text-sm font-extrabold text-slate-900">
                  {t('simplifyLive.bilingual.inviteHeadline')}
                </p>
                <p className="text-slate-600 leading-relaxed">
                  {t('simplifyLive.bilingual.inviteDescription')}
                </p>
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleCopyInviteLink()}
                    className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer"
                  >
                    {linkCopied
                      ? `✅ ${t('simplifyLive.bilingual.linkCopied')}`
                      : `📋 ${t('simplifyLive.bilingual.copyLink')}`}
                  </button>
                  <button
                    type="button"
                    onClick={() => void revokeAndRegenerateLink()}
                    className="px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 font-bold cursor-pointer"
                    title={t('simplifyLive.bilingual.newLinkTooltip')}
                  >
                    🔗 {t('simplifyLive.bilingual.newLink')}
                  </button>
                  <button
                    type="button"
                    onClick={() => void resetAndNewSession()}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800 font-semibold cursor-pointer"
                  >
                    🔄 {t('simplifyLive.bilingual.newRoom')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConferenceScheduleModal
        isOpen={showScheduleModal}
        onClose={() => setShowScheduleModal(false)}
        asrLanguages={orderedAsrLanguages}
        defaultUserLang={userLang}
        defaultInterlocutorLang={interlocutorLang}
        onCreateConference={createScheduledConference}
        onCreatedSuccess={() => setShowInviteDrawer(true)}
      />
    </div>
  );
};
