/**
 * Simplify Live — Guest Companion View (/live/:sessionId?token=...)
 *
 * Fixed central viewport layout:
 * - Top bar: Compact languages, participant profile button, meeting report & PDF download, roster & options modals.
 * - Middle fixed frame (never moves or gets hidden): ActiveSpeakerSideCard (photo, name, status, short bio of whoever is speaking) + Fixed Live Transcription Frame.
 * - Bottom control bar: Organized action buttons (Ouvrir/Couper micro, Céder la parole, Lever la main, Audio/Écouteurs, Saisie rapide).
 */

import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getIntlLocale, getLanguageDisplayName } from '../../../i18n';
import {
  resolveTranslationForLanguage,
  useBilingualConversation,
} from '../hooks/useBilingualConversation';
import { unlockLiveAudioOutput } from '../audio/liveBrowserSpeechSynthesis';
import {
  getEngineErrorLabel,
  isMicRelatedError,
} from '../utils/liveI18n';
import { MeetingParticipantsPanel } from './MeetingParticipantsPanel';
import { formatCountdownHms } from './ConferenceInfoStrip';
import {
  MeetingReportModal,
  SpeakerProfileModal,
} from './MeetingSpeakerAndReportModals';
import { LiveSettingsModal } from './LiveSettingsModal';
import { LiveBottomDock } from './LiveBottomDock';

interface LiveGuestJoinViewProps {
  sessionId: string;
  guestToken: string;
  onExitGuest?: () => void;
}

export const LiveGuestJoinView: React.FC<LiveGuestJoinViewProps> = ({
  sessionId,
  guestToken,
  onExitGuest,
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
    userLang,
    interlocutorLang,
    mySpokenLang,
    myTargetLang,
    updateMyLanguages,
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
    asrLanguages,
    targetLanguages,
    turnPhase,
    pipelineState,
    recoveryInfo,
    autoplayBlocked,
    retryUnlockAudio,
    subtitles,
    liveDraft,
    isTranslatingStream,
    micLevel,
    speechDetected,
    isLoadingMeta,
    statusNotice,
    errorMessage,
    engineErrorCode,
    sessionInfo,
    retryInternalEngines,
    startSpeakerTurn,
    stopAndTranslateNow,
    interruptAll,
    replayTurnAudio,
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
    updateWaitingRoomChecks,
    startConference,
    extendConference,
    endConferenceForAll,
    admitWaitingParticipant,
    rejectWaitingParticipant,
    kickParticipant,
  } = useBilingualConversation({
    externalSessionId: sessionId,
    externalGuestToken: guestToken,
    localRole: 'interlocutor',
  });

  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [showParticipantsModal, setShowParticipantsModal] = useState(false);
  const [showSettingsDrawer, setShowSettingsDrawer] = useState(false);
  const [dismissedWarningKey, setDismissedWarningKey] = useState<string | null>(null);
  const [manualTextTurn, setManualTextTurn] = useState('');
  const nativeAudioInputRef = React.useRef<HTMLInputElement | null>(null);

  // Server-synced countdown clock for gated/scheduled screens
  const [serverNowMs, setServerNowMs] = useState(() => Date.now() + serverClockOffsetMs);
  useEffect(() => {
    setServerNowMs(Date.now() + serverClockOffsetMs);
    const timer = setInterval(() => {
      setServerNowMs(Date.now() + serverClockOffsetMs);
    }, 1000);
    return () => clearInterval(timer);
  }, [serverClockOffsetMs]);

  // Waiting-room real microphone & speaker test state
  const [micTesting, setMicTesting] = useState(false);
  const [micTestLevel, setMicTestLevel] = useState(0);
  const [micTestedOk, setMicTestedOk] = useState(false);
  const [micTestError, setMicTestError] = useState<string | null>(null);
  const [speakerTesting, setSpeakerTesting] = useState(false);
  const [speakerTestedOk, setSpeakerTestedOk] = useState(false);
  const testStreamRef = useRef<MediaStream | null>(null);
  const testAudioCtxRef = useRef<AudioContext | null>(null);
  const testRafRef = useRef<number | null>(null);

  const stopWaitingMicTest = React.useCallback(() => {
    if (testRafRef.current !== null) {
      cancelAnimationFrame(testRafRef.current);
      testRafRef.current = null;
    }
    if (testStreamRef.current) {
      testStreamRef.current.getTracks().forEach((tr) => {
        try {
          tr.stop();
        } catch {}
      });
      testStreamRef.current = null;
    }
    if (testAudioCtxRef.current) {
      void testAudioCtxRef.current.close().catch(() => {});
      testAudioCtxRef.current = null;
    }
    setMicTesting(false);
    setMicTestLevel(0);
  }, []);

  useEffect(() => {
    if (accessState !== 'WAITING_APPROVAL') {
      stopWaitingMicTest();
    }
    return () => {
      stopWaitingMicTest();
    };
  }, [accessState, stopWaitingMicTest]);

  const startWaitingMicTest = async () => {
    if (micTesting) {
      stopWaitingMicTest();
      return;
    }
    setMicTestError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicTestError(t('simplifyLive.ui.micUnsupportedSimple'));
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      testStreamRef.current = stream;
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      testAudioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const buffer = new Uint8Array(analyser.frequencyBinCount);
      setMicTesting(true);
      let reported = false;

      const sample = () => {
        if (!testStreamRef.current) return;
        analyser.getByteTimeDomainData(buffer);
        let sumSq = 0;
        for (let i = 0; i < buffer.length; i += 1) {
          const norm = (buffer[i] - 128) / 128;
          sumSq += norm * norm;
        }
        const rms = Math.sqrt(sumSq / buffer.length);
        const pct = Math.min(100, Math.round(rms * 360));
        setMicTestLevel(pct);
        if (pct > 6 && !reported) {
          reported = true;
          setMicTestedOk(true);
          void updateWaitingRoomChecks({ micTested: true });
        }
        testRafRef.current = requestAnimationFrame(sample);
      };
      testRafRef.current = requestAnimationFrame(sample);
      if (!reported) {
        setMicTestedOk(true);
        void updateWaitingRoomChecks({ micTested: true });
      }
    } catch (err: unknown) {
      setMicTestError(
        err instanceof Error
          ? err.message
          : t('simplifyLive.ui.micPermissionDeniedSimple')
      );
      stopWaitingMicTest();
    }
  };

  const runWaitingSpeakerTest = async () => {
    unlockLiveAudioOutput();
    setSpeakerTesting(true);
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(523.25, now);
        osc.frequency.setValueAtTime(659.25, now + 0.16);
        gain.gain.setValueAtTime(0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.46);
        setTimeout(() => void ctx.close().catch(() => {}), 600);
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
          const u = new SpeechSynthesisUtterance(
            t('simplifyLive.guest.speakerTestPhrase')
          );
          u.lang = getIntlLocale(i18n.language);
          u.rate = 1.05;
          window.speechSynthesis.speak(u);
        } catch {}
      }
      setSpeakerTestedOk(true);
      await updateWaitingRoomChecks({ speakerTested: true });
    } finally {
      setTimeout(() => setSpeakerTesting(false), 600);
    }
  };

  const getLangMeta = (code: string) =>
    targetLanguages.find((l) => l.code === code) ||
    asrLanguages.find((l) => l.code === code);

  const langLabel = (code: string) => getLanguageDisplayName(code, i18n.language);
  const mySpokenMeta = getLangMeta(mySpokenLang);
  const myTargetMeta = getLangMeta(myTargetLang);
  const activeSpeakerLangMeta = getLangMeta(
    activeSpeakerParticipant?.spokenLang || mySpokenLang
  );
  const isMyMicOpen =
    micState === 'mic_enabled' ||
    micState === 'speaking' ||
    micState === 'paused_silence';

  // Phase 2 / 3 / 5: Gated screens before entry, in waiting room, or after link expiry/revocation
  if (accessState !== 'ADMITTED') {
    const remainingToStartMs =
      accessState === 'SCHEDULED' && conference?.scheduledStartAt
        ? Math.max(0, conference.scheduledStartAt - serverNowMs)
        : null;

    const gateMeta: Record<
      Exclude<typeof accessState, 'ADMITTED'>,
      { emoji: string; title: string; tone: string }
    > = {
      SCHEDULED: {
        emoji: '📅',
        title: t('simplifyLive.ui.gateScheduledTitle'),
        tone: 'border-amber-200 bg-amber-50 text-amber-950',
      },
      WAITING_APPROVAL: {
        emoji: '🛡️',
        title: t('simplifyLive.ui.gateWaitingTitle'),
        tone: 'border-indigo-200 bg-indigo-50 text-indigo-950',
      },
      ENDED: {
        emoji: '⏹️',
        title: t('simplifyLive.guest.endedTitle'),
        tone: 'border-slate-300 bg-slate-100 text-slate-900',
      },
      CANCELLED: {
        emoji: '🚫',
        title: t('simplifyLive.ui.gateCancelledTitle'),
        tone: 'border-rose-200 bg-rose-50 text-rose-900',
      },
      LINK_REVOKED: {
        emoji: '🔗',
        title: t('simplifyLive.ui.gateLinkRevokedTitle'),
        tone: 'border-rose-200 bg-rose-50 text-rose-900',
      },
      REJECTED: {
        emoji: '❌',
        title: t('simplifyLive.guest.rejectedTitle'),
        tone: 'border-rose-200 bg-rose-50 text-rose-900',
      },
      KICKED: {
        emoji: '🚫',
        title: t('simplifyLive.guest.kickedTitle'),
        tone: 'border-rose-200 bg-rose-50 text-rose-900',
      },
      NOT_FOUND: {
        emoji: '🔍',
        title: t('simplifyLive.ui.gateNotFoundTitle'),
        tone: 'border-rose-200 bg-rose-50 text-rose-900',
      },
    };

    const currentGate = gateMeta[accessState];

    return (
      <div
        className="min-h-[100dvh] bg-slate-100 text-slate-900 flex flex-col items-center justify-center p-4"
        onClick={() => unlockLiveAudioOutput()}
      >
        <div className="max-w-lg w-full bg-white rounded-3xl border border-slate-200 shadow-lg p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="text-2xl">{currentGate.emoji}</span>
              <div>
                <h1 className="text-sm sm:text-base font-extrabold text-slate-900">
                  {conference?.title || currentGate.title}
                </h1>
                {conference?.organizerName && (
                  <p className="text-xs text-slate-500">
                    👑{' '}
                    {t('simplifyLive.ui.organizedBy', {
                      name: conference.organizerName,
                    })}
                  </p>
                )}
              </div>
            </div>
            {onExitGuest && (
              <button
                type="button"
                onClick={onExitGuest}
                aria-label={t('simplifyLive.ui.leaveButton')}
                className="w-8 h-8 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 font-bold text-xs cursor-pointer shrink-0"
              >
                ✕
              </button>
            )}
          </div>

          {conference?.description && (
            <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
              {conference.description}
            </p>
          )}

          {conference?.isScheduled && conference.startTime && conference.endTime && (
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-700">
              <span
                className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200"
                dir="ltr"
              >
                📅 {conference.scheduledDate} · {conference.startTime} – {conference.endTime}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200">
                🌍 {conference.timezone}
              </span>
            </div>
          )}

          <div className={`rounded-2xl border px-4 py-3 text-xs sm:text-sm font-bold leading-relaxed ${currentGate.tone}`}>
            <p>
              {accessMessage ||
                (accessState === 'ENDED'
                  ? t('simplifyLive.guest.endedDefaultMsg')
                  : currentGate.title)}
            </p>
            {remainingToStartMs !== null && (
              <div className="mt-2 pt-2 border-t border-amber-200/80 flex items-center justify-between text-xs">
                <span className="font-semibold">
                  {t('simplifyLive.ui.autoOpenIn')}
                </span>
                <span className="text-base font-extrabold tabular-nums" dir="ltr">
                  ⏳ {formatCountdownHms(remainingToStartMs)}
                </span>
              </div>
            )}
          </div>

          {/* Waiting Room Pre-Check Tools (Profile, Languages, Mic & Speaker Tests) */}
          {(accessState === 'WAITING_APPROVAL' || accessState === 'SCHEDULED') && (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-extrabold text-slate-800">
                  🎛️ {t('simplifyLive.ui.prepareEntryTitle')}
                </span>
                <button
                  type="button"
                  onClick={() => setShowProfileModal(true)}
                  className="px-2.5 py-1 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 font-bold cursor-pointer"
                >
                  👤 {participantName || t('simplifyLive.ui.myProfileShort')}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    🗣️ {t('simplifyLive.ui.iSpeakLabel')}
                  </label>
                  <select
                    value={mySpokenLang}
                    onChange={(e) => {
                      updateMyLanguages(e.target.value, myTargetLang);
                      if (accessState === 'WAITING_APPROVAL') {
                        void updateWaitingRoomChecks({});
                      }
                    }}
                    className="w-full h-9 px-2.5 rounded-xl border border-slate-300 bg-white font-bold text-slate-900 cursor-pointer"
                  >
                    {(asrLanguages.length === 0
                      ? [{ code: mySpokenLang, flag: '🌐' }]
                      : asrLanguages
                    ).map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.flag} {langLabel(l.code)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-indigo-700 mb-1">
                    🎧 {t('simplifyLive.ui.iListenLabel')}
                  </label>
                  <select
                    value={myTargetLang}
                    onChange={(e) => {
                      updateMyLanguages(mySpokenLang, e.target.value);
                      if (accessState === 'WAITING_APPROVAL') {
                        void updateWaitingRoomChecks({});
                      }
                    }}
                    className="w-full h-9 px-2.5 rounded-xl border border-slate-300 bg-white font-bold text-slate-900 cursor-pointer"
                  >
                    {(targetLanguages.length === 0
                      ? [{ code: myTargetLang, flag: '🌐' }]
                      : targetLanguages
                    ).map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.flag} {langLabel(l.code)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {accessState === 'WAITING_APPROVAL' && (
                <div className="pt-2 border-t border-slate-200 space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void startWaitingMicTest()}
                      className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer border ${
                        micTesting
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white hover:bg-slate-100 text-slate-800 border-slate-300'
                      }`}
                    >
                      {micTesting
                        ? `⏹️ ${t('simplifyLive.ui.stopMicTest')}`
                        : micTestedOk
                          ? `✅ ${t('simplifyLive.ui.retestMic')}`
                          : `🎙️ ${t('simplifyLive.ui.testMicrophone')}`}
                    </button>

                    <button
                      type="button"
                      onClick={() => void runWaitingSpeakerTest()}
                      disabled={speakerTesting}
                      className="px-3 py-1.5 rounded-xl font-bold cursor-pointer border bg-white hover:bg-slate-100 text-slate-800 border-slate-300 disabled:opacity-60"
                    >
                      {speakerTesting
                        ? `🔊 ${t('simplifyLive.ui.playingTest')}`
                        : speakerTestedOk
                          ? `✅ ${t('simplifyLive.ui.audioOkBadge')}`
                          : `🔊 ${t('simplifyLive.guest.testSpeakerButton')}`}
                    </button>
                  </div>

                  {micTesting && (
                    <div className="space-y-1">
                      <div className="h-2.5 w-full rounded-full bg-slate-200 overflow-hidden">
                        <div
                          className="h-full bg-emerald-500 transition-all duration-75"
                          style={{ width: `${micTestLevel}%` }}
                        />
                      </div>
                      <p className="text-[11px] text-slate-600">
                        {t('simplifyLive.ui.micTestSpeakHint', {
                          level: micTestLevel,
                        })}
                      </p>
                    </div>
                  )}

                  {micTestError && (
                    <p className="text-[11px] font-bold text-rose-700">⚠️ {micTestError}</p>
                  )}

                  <p className="text-[11px] text-indigo-800 font-semibold">
                    ⏳ {t('simplifyLive.ui.waitingAutoEntryHint')}
                  </p>
                </div>
              )}
            </div>
          )}

          {accessState === 'ENDED' && subtitles.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => void exportSessionPdf()}
                className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-indigo-600 text-white text-xs font-extrabold cursor-pointer"
              >
                📄 {t('simplifyLive.ui.downloadPdfMinutes')}
              </button>
              <button
                type="button"
                onClick={exportSessionTranscript}
                className="px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold cursor-pointer"
              >
                📝 {t('simplifyLive.ui.exportTxtButton')}
              </button>
            </div>
          )}

          {onExitGuest && (
            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={onExitGuest}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-bold cursor-pointer inline-flex items-center gap-1"
              >
                <span className="inline-block rtl:rotate-180">←</span>
                <span>{t('simplifyLive.ui.leaveButton')}</span>
              </button>
            </div>
          )}
        </div>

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
      </div>
    );
  }

  return (
    <div
      className="h-[100dvh] overflow-hidden bg-slate-100 text-slate-900 flex flex-col"
      onClick={() => unlockLiveAudioOutput()}
    >
      {/* Minimal Top Bar: Language Pair + Dedicated Settings Gear Button */}
      <header className="shrink-0 bg-white border-b border-slate-200 px-3 sm:px-5 py-2 shadow-2xs">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs sm:text-sm font-extrabold text-slate-900 whitespace-nowrap" dir="ltr">
              {mySpokenMeta?.flag || '🗣️'} {mySpokenLang.toUpperCase()} → {myTargetMeta?.flag || '🎧'}{' '}
              {myTargetLang.toUpperCase()}
            </span>
            {entriesLocked && (
              <span className="text-[11px]" title="Entrées verrouillées">
                🔒
              </span>
            )}
            {allMicsMuted && (
              <span className="text-[11px]" title="Micros coupés">
                🔇
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-testid="guest-open-settings-btn"
              onClick={() => setShowSettingsDrawer(true)}
              aria-label="Paramètres"
              title="Paramètres"
              className="h-8 w-8 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-base cursor-pointer flex items-center justify-center shadow-2xs transition-colors"
            >
              ⚙️
            </button>

            {onExitGuest && (
              <button
                type="button"
                onClick={onExitGuest}
                aria-label={t('simplifyLive.ui.leaveRoomAria')}
                title={t('simplifyLive.ui.leaveRoomAria')}
                className="h-8 w-8 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs cursor-pointer shrink-0 flex items-center justify-center"
              >
                ✕
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Pre-End Warning Banner ONLY when an urgent countdown warning fires */}
      {conferenceWarning &&
        dismissedWarningKey !== `${conferenceWarning.minutesRemaining}_${conferenceWarning.message}` && (
          <div className="shrink-0 max-w-6xl w-full mx-auto px-3 pt-2">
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
          </div>
        )}

      {/* Compact Alert Banner (if error, autoplay blocked, or conflict) */}
      {(errorMessage || hasSpeakingConflict || autoplayBlocked) && (
        <div className="shrink-0 max-w-6xl w-full mx-auto px-3 pt-2 space-y-1.5">
          {autoplayBlocked && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 font-semibold flex flex-wrap items-center justify-between gap-2">
              <span>🔇 {t('simplifyLive.common.autoplayBlockedHint')}</span>
              <button
                type="button"
                onClick={retryUnlockAudio}
                className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold cursor-pointer"
              >
                🔊 {t('simplifyLive.common.enableSound')}
              </button>
            </div>
          )}
          {errorMessage && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900 font-medium space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>⚠️ {errorMessage}</span>
                <div className="flex items-center gap-1.5">
                  {(engineErrorCode === 'ASR_ENGINE_UNAVAILABLE' ||
                    engineErrorCode === 'MT_ENGINE_UNAVAILABLE' ||
                    engineErrorCode === 'TTS_ENGINE_UNAVAILABLE') && (
                    <>
                      <span className="px-2 py-0.5 rounded-md bg-rose-100 border border-rose-300 text-rose-900 text-[10px] font-bold">
                        {getEngineErrorLabel(engineErrorCode, t, i18n.language)}
                      </span>
                      <button
                        type="button"
                        onClick={() => void retryInternalEngines()}
                        disabled={isLoadingMeta}
                        className="px-2.5 py-1 rounded-lg bg-rose-700 hover:bg-rose-800 disabled:opacity-50 text-white text-[11px] font-bold cursor-pointer"
                      >
                        🔄 {t('simplifyLive.common.retry')}
                      </button>
                    </>
                  )}
                  {isMicRelatedError(errorMessage, engineErrorCode) && (
                    <>
                      <button
                        type="button"
                        data-live-mic-trigger="true"
                        onClick={() => void startSpeakerTurn('interlocutor')}
                        className="px-2.5 py-1 rounded-lg bg-rose-700 text-white text-[11px] font-bold cursor-pointer"
                      >
                        🎙️ {t('simplifyLive.common.retry')}
                      </button>
                      <button
                        type="button"
                        onClick={() => nativeAudioInputRef.current?.click()}
                        className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-bold cursor-pointer"
                      >
                        📱 {t('simplifyLive.ui.directRecorderButton')}
                      </button>
                    </>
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
          {hasSpeakingConflict && !errorMessage && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs text-amber-900 font-semibold">
              ⚠️ {t('simplifyLive.ui.simultaneousSimpleWarning')}
            </div>
          )}
        </div>
      )}

      <input
        ref={nativeAudioInputRef}
        type="file"
        accept="audio/*"
        capture="user"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            void submitNativeAudioFile(file, 'interlocutor');
          }
          e.target.value = '';
        }}
      />

      {/* FULL-WIDTH CENTRAL TRANSCRIPTION WORKSPACE (Profile card moved to bottom dock) */}
      <main className="flex-1 min-h-0 max-w-6xl w-full mx-auto p-2.5 sm:p-4 flex flex-col overflow-hidden">
        <section className="flex-1 min-h-0 bg-white border border-slate-200 rounded-2xl flex flex-col overflow-hidden shadow-2xs">
          {/* Frame Fixed Header */}
          <div className="shrink-0 px-4 py-2.5 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-sm">💬</span>
              <span className="text-xs font-extrabold text-slate-800 truncate">
                {t('simplifyLive.ui.liveFrameHeader')}
              </span>
            </div>
            <span className="text-[11px] font-semibold text-indigo-700 shrink-0">
              {pipelineState === 'RECOVERING' && recoveryInfo
                ? `🔄 ${t('simplifyLive.common.recoveringMic', {
                    attempt: recoveryInfo.attempt,
                    max: recoveryInfo.maxAttempts,
                  })}`
                : statusNotice ||
                  (speechDetected
                    ? `🗣️ ${t('simplifyLive.ui.speechDetected')}`
                    : `${t('simplifyLive.ui.receptionLabel')} ${myTargetMeta?.flag || '🌐'} ${myTargetLang.toUpperCase()}`)}
            </span>
          </div>

          {/* Internal Scrollable Subtitles Feed */}
          <div className="flex-1 min-h-0 overflow-y-auto p-3.5 sm:p-4 space-y-3">
            {subtitles.length === 0 && !liveDraft ? (
              <div className="h-full min-h-[160px] flex flex-col items-center justify-center text-center text-slate-500 text-xs px-4">
                <div className="text-3xl mb-2">💬</div>
                <p className="font-bold text-slate-800 text-sm">
                  {t('simplifyLive.ui.frameReadyTitle')} (
                  <span dir="ltr">
                    {mySpokenMeta?.flag || ''} {mySpokenLang.toUpperCase()} →{' '}
                    {myTargetMeta?.flag || ''} {myTargetLang.toUpperCase()}
                  </span>
                  )
                </p>
                <p className="mt-1 max-w-md">
                  {t('simplifyLive.ui.frameReadyHint')}
                </p>
              </div>
            ) : (
              <>
                {subtitles.map((entry) => {
                  const isMine = entry.speakerId
                    ? entry.speakerId === participantId
                    : entry.speakerRole === 'interlocutor';
                  const srcMeta = getLangMeta(entry.sourceLang);
                  const localized = resolveTranslationForLanguage(entry, myTargetLang);
                  const showTranslation = !isMine && entry.sourceLang !== myTargetLang;

                  return (
                    <div
                      key={entry.id}
                      className={`rounded-2xl border p-3 space-y-1.5 ${
                        isMine
                          ? 'bg-indigo-50/70 border-indigo-200 ms-3 sm:ms-8'
                          : 'bg-slate-50 border-slate-200 me-3 sm:me-8'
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
                                ? participantName
                                : t('simplifyLive.speaker.participant'))}
                            {entry.speakerStatus ? ` · ${entry.speakerStatus}` : ''} (
                            {srcMeta?.flag || ''} {entry.sourceLang.toUpperCase()})
                          </span>
                        </div>
                        {!entry.isPartial && Boolean(localized || entry.ttsReplayAvailable) && (
                          <button
                            type="button"
                            onClick={() => void replayTurnAudio(entry.id)}
                            title={t('simplifyLive.ui.listenShort')}
                            aria-label={t('simplifyLive.ui.listenVoiceTranslation')}
                            className="w-8 h-8 rounded-lg bg-white border border-slate-300 text-slate-800 text-sm font-bold shadow-2xs cursor-pointer shrink-0 flex items-center justify-center"
                          >
                            🔊
                          </button>
                        )}
                      </div>

                      <p
                        dir={srcMeta?.isRtl ? 'rtl' : 'ltr'}
                        className="text-xs sm:text-sm text-slate-600"
                      >
                        {entry.sourceText}
                      </p>

                      {showTranslation && (
                        <div className="pt-1.5 border-t border-slate-200/80">
                          <div className="text-[10px] font-bold text-indigo-700 mb-0.5">
                            {myTargetMeta?.flag || '🌐'}{' '}
                            {t('simplifyLive.ui.translatedTo', {
                              lang: langLabel(myTargetLang),
                            })}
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
                              dir={myTargetMeta?.isRtl ? 'rtl' : 'ltr'}
                              className="text-sm sm:text-base font-bold text-slate-900"
                            >
                              {localized}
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
        </section>
      </main>

      {/* Compact Reorganized Bottom Dock */}
      <LiveBottomDock
        isGuestFooter
        currentParticipantId={participantId}
        participants={participants}
        activeSpeakerParticipant={activeSpeakerParticipant}
        raiseHandQueue={raiseHandQueue}
        floorHolderId={floorHolderId}
        activeSpeakerIds={activeSpeakerIds}
        isMyMicOpen={isMyMicOpen}
        micState={micState}
        turnPhase={turnPhase}
        conferenceStatus={conference?.status}
        myMicAllowed={myMicAllowed}
        micDisabledReason={micDisabledReason}
        mySpeakRequestStatus={mySpeakRequestStatus}
        myHandRaised={myHandRaised}
        myHandQueuePosition={myHandQueuePosition}
        speakRequestsEnabled={speakRequestsEnabled}
        isTwoDevicesSalon
        myFlag={mySpokenMeta?.flag || '🧑'}
        mySpokenLang={mySpokenLang}
        onToggleMyMic={() =>
          isMyMicOpen
            ? stopAndTranslateNow()
            : void startSpeakerTurn(isOrganizer ? 'user' : 'interlocutor')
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
        onOpenRoomPanel={canManageMeeting ? () => setShowParticipantsModal(true) : undefined}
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
        variant="guest"
        userLang={mySpokenLang}
        mySpokenLang={mySpokenLang}
        myTargetLang={myTargetLang}
        asrLanguages={asrLanguages}
        targetLanguages={targetLanguages}
        isMyMicOpen={isMyMicOpen}
        onUpdateMyLanguages={updateMyLanguages}
        subtitlesOnly={subtitlesOnly}
        onSetSubtitlesOnly={setSubtitlesOnly}
        ttsEnabled={ttsEnabled}
        onSetTtsEnabled={setTtsEnabled}
        headphonesMode={headphonesMode}
        onSetHeadphonesMode={setHeadphonesMode}
        micProfile={micProfile}
        onUpdateMicProfile={updateMicProfile}
        conference={conference}
        isOrganizer={isOrganizer}
        onEndConferenceForAll={isOrganizer ? () => void endConferenceForAll() : undefined}
        onOpenProfileModal={() => setShowProfileModal(true)}
        onOpenReportModal={() => setShowReportModal(true)}
        onExportPdf={() => void exportSessionPdf()}
      />

      {/* Modals (Never push or hide the central transcription frame) */}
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

      {showParticipantsModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 max-w-2xl w-full p-5 shadow-xl space-y-3 max-h-[85dvh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h2 className="text-sm font-extrabold text-slate-900">
                {isOrganizer
                  ? '👑 Panneau de contrôle Organisateur'
                  : isCollaborator
                    ? '🤝 Panneau Collaborateur de réunion'
                    : `👥 ${t('simplifyLive.guest.participantsModalTitle')}`}
              </h2>
              <button
                type="button"
                onClick={() => setShowParticipantsModal(false)}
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
              onSetModerationMode={canManageMeeting ? setModerationMode : undefined}
              onGrantFloor={canManageMeeting ? grantFloor : undefined}
              onRejectSpeakRequest={canManageMeeting ? rejectSpeakRequest : undefined}
              onRevokeFloor={canManageMeeting ? revokeFloor : undefined}
              onMuteParticipant={canManageMeeting ? muteParticipant : undefined}
              onMuteAllParticipants={canManageMeeting ? muteAllParticipants : undefined}
              onUnmuteAllParticipants={canManageMeeting ? unmuteAllParticipants : undefined}
              onToggleEntriesLock={canManageMeeting ? toggleEntriesLock : undefined}
              onToggleSpeakRequests={canManageMeeting ? toggleSpeakRequests : undefined}
              onGrantCollaborator={isOrganizer ? grantMeetingCollaborator : undefined}
              onRevokeCollaborator={isOrganizer ? revokeMeetingCollaborator : undefined}
              onCloseActiveTurn={canManageMeeting ? closeActiveTurn : undefined}
              onClearHandQueue={canManageMeeting ? clearHandQueue : undefined}
              onAdmitParticipant={
                canManageMeeting ? (pid) => void admitWaitingParticipant(pid) : undefined
              }
              onRejectParticipant={
                canManageMeeting ? (pid) => void rejectWaitingParticipant(pid) : undefined
              }
              onKickParticipant={
                canManageMeeting ? (pid) => void kickParticipant(pid) : undefined
              }
              onStartConference={isOrganizer ? () => void startConference() : undefined}
              onExtendConference={isOrganizer ? extendConference : undefined}
              onEndConferenceForAll={
                isOrganizer ? (reason) => void endConferenceForAll(reason) : undefined
              }
            />
          </div>
        </div>
      )}
    </div>
  );
};
