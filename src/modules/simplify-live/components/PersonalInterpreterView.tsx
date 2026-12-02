/**
 * Simplify Live — Mode A View (Personal Interpreter)
 *
 * Clean, mobile-first layout with collapsible secondary controls:
 * - Primary buttons: "Écouter l'interlocuteur" & "Je réponds"
 * - Clear microphone lock indicator when user replies directly
 * - Deduplicated bilingual subtitles + instant audio replay
 */

import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { formatTime, getLanguageDisplayName } from '../../../i18n';
import {
  LIVE_MIC_PROFILES,
  type LiveMicSensitivityProfile,
} from '../audio/liveAudioCapture';
import { usePersonalInterpreter } from '../hooks/usePersonalInterpreter';
import {
  getInstalledPacksOnly,
  getInstalledTranslationPacks,
  getLanguageCodesWithInstalledPacks,
  getPairPackCoverage,
  sortLanguagesWithInstalledPacksFirst,
  type TranslationPackMeta,
} from '../services/liveLanguagePacksHelper';
import {
  getEngineErrorLabel,
  getLiveMicProfileLabel,
  isMicRelatedError,
  isOfflineOnnxRelatedError,
} from '../utils/liveI18n';
import { UserEngineModeSelector } from '../../../components/UserEngineModeSelector';

interface PersonalInterpreterViewProps {
  installedPacks?: TranslationPackMeta[];
  onOpenPacksModal?: () => void;
  onOpenDictionaryModal?: () => void;
  dictionaryCount?: number;
  onOpenMyMeetings?: () => void;
}

export const PersonalInterpreterView: React.FC<PersonalInterpreterViewProps> = ({
  installedPacks,
  onOpenPacksModal,
  onOpenDictionaryModal,
  dictionaryCount = 0,
  onOpenMyMeetings,
}) => {
  const { t, i18n } = useTranslation();
  const {
    turnState,
    interlocutorLang,
    setInterlocutorLang,
    userLang,
    setUserLang,
    swapLanguages,
    micProfile,
    updateMicProfile,
    headphonesMode,
    setHeadphonesMode,
    voiceOutputEnabled,
    setVoiceOutputEnabled,
    asrOnlyDiagnosticMode,
    setAsrOnlyDiagnosticMode,
    voiceOutputPaused,
    togglePauseVoicePlayback,
    interruptAudioPlaybackOnly,
    preferredTarget,
    asrLanguages,
    targetLanguages,
    selectedTargetCapability,
    voiceOutputPossible,
    backendStatus,
    shouldUseHybridBrowserMode,
    localOnnxStatus,
    isDownloadingOnnx,
    onnxDownloadProgress,
    downloadRequiredOnnxForPair,
    deviceReport,
    isLoadingMeta,
    subtitles,
    liveDraft,
    micLevel,
    speechDetected,
    isPausedSilence,
    isTranslatingStream,
    memoryBufferedWords,
    lastLatency,
    latencySummary,
    pipelineState,
    pipelineStateLabel,
    recoveryInfo,
    autoplayBlocked,
    retryUnlockAudio,
    statusNotice,
    errorMessage,
    engineErrorCode,
    hasReplayAudio,
    refreshServerStatus,
    retryInternalEngines,
    startListeningInterlocutor,
    stopAndTranslateNow,
    activateUserReplyMode,
    replayLastTranslation,
    speakSubtitleEntry,
    clearSessionSubtitles,
  } = usePersonalInterpreter();

  const [showSettingsDrawer, setShowSettingsDrawer] = useState(false);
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
  const pairCoverage = useMemo(
    () => getPairPackCoverage(interlocutorLang, userLang, activePacks),
    [activePacks, interlocutorLang, userLang]
  );
  const orderedAsrLanguages = useMemo(
    () => sortLanguagesWithInstalledPacksFirst(asrLanguages, activePacks),
    [activePacks, asrLanguages]
  );
  const orderedTargetLanguages = useMemo(
    () => sortLanguagesWithInstalledPacksFirst(targetLanguages, activePacks),
    [activePacks, targetLanguages]
  );

  const isListeningInterlocutor = turnState === 'listening_interlocutor';
  const isListeningUserReply = turnState === 'listening_user_reply';
  const isListening = isListeningInterlocutor || isListeningUserReply;
  const isProcessing = turnState === 'processing';
  const isSpeaking = turnState === 'speaking_translation';
  const hasAnyCompletedTranslation = useMemo(
    () => subtitles.some((s) => !s.isPartial && Boolean(s.translatedText?.trim())),
    [subtitles]
  );

  const getLangMeta = (code: string) =>
    targetLanguages.find((l) => l.code === code) ||
    asrLanguages.find((l) => l.code === code);

  const langLabel = (code: string) => getLanguageDisplayName(code, i18n.language);
  const interlocutorMeta = getLangMeta(interlocutorLang);
  const userMeta = getLangMeta(userLang);

  const headerControls = (
    <div className="flex items-center gap-2 min-w-0">
      <button
        type="button"
        onClick={() => setShowSettingsDrawer(true)}
        disabled={isListening || isProcessing}
        title="Changer de langue"
        aria-label="Changer de langue"
        className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-extrabold text-slate-900 whitespace-nowrap cursor-pointer disabled:opacity-60 inline-flex items-center gap-1 transition-colors"
        dir="ltr"
      >
        <span>{userMeta?.flag || '🌐'}</span>
        <span>{userLang.toUpperCase()}</span>
        <span className="text-slate-400">⇄</span>
        <span>{interlocutorMeta?.flag || '🌐'}</span>
        <span>{interlocutorLang.toUpperCase()}</span>
      </button>

      <button
        type="button"
        data-testid="personal-open-settings-btn"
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
    <div className="space-y-2.5">
      {/* Portal language switcher & settings button into the slim tool header bar */}
      {headerSlotEl ? (
        createPortal(headerControls, headerSlotEl)
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white px-3 py-2 shadow-2xs flex items-center justify-end gap-2">
          {headerControls}
        </div>
      )}

      {/* Dedicated Essential Settings Modal (Zero telemetry / debug clutter) */}
      {showSettingsDrawer && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowSettingsDrawer(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Paramètres"
        >
          <div
            className="bg-white rounded-t-3xl sm:rounded-3xl border border-slate-200 max-w-lg w-full max-h-[85dvh] flex flex-col shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="shrink-0 flex items-center justify-between px-4 py-3 border-b border-slate-100 bg-slate-50/70">
              <div className="flex items-center gap-2">
                <span className="text-lg" aria-hidden="true">
                  ⚙️
                </span>
                <h2 className="text-sm font-extrabold text-slate-900">Paramètres</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowSettingsDrawer(false)}
                aria-label={t('simplifyLive.common.close')}
                className="w-8 h-8 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs cursor-pointer flex items-center justify-center"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {/* Languages */}
              <div className="space-y-2">
                <h3 className="text-xs font-extrabold text-slate-700">🌐 Langues</h3>
                <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-end gap-2">
                  <div>
                    <label
                      htmlFor="sl-user-lang"
                      className="block text-[11px] font-bold text-slate-600 mb-1"
                    >
                      Ma langue
                    </label>
                    <select
                      id="sl-user-lang"
                      value={userLang}
                      onChange={(e) => setUserLang(e.target.value)}
                      disabled={isListening || isProcessing}
                      className="w-full h-9 px-2.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-60 cursor-pointer"
                    >
                      {orderedTargetLanguages.length === 0 ? (
                        <option value={userLang}>{langLabel(userLang)}</option>
                      ) : (
                        orderedTargetLanguages.map((lang) => (
                          <option key={lang.code} value={lang.code}>
                            {lang.flag} {langLabel(lang.code)}
                            {installedLangCodes.has(lang.code.toLowerCase()) ? ' ✓' : ''}
                          </option>
                        ))
                      )}
                    </select>
                  </div>

                  <button
                    type="button"
                    onClick={swapLanguages}
                    disabled={isListening || isProcessing}
                    className="h-9 px-3 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold text-sm cursor-pointer disabled:opacity-50"
                    title={t('simplifyLive.common.swapLanguages')}
                  >
                    ⇄
                  </button>

                  <div>
                    <label
                      htmlFor="sl-interlocutor-lang"
                      className="block text-[11px] font-bold text-slate-600 mb-1"
                    >
                      Interlocuteur
                    </label>
                    <select
                      id="sl-interlocutor-lang"
                      value={interlocutorLang}
                      onChange={(e) => setInterlocutorLang(e.target.value)}
                      disabled={isListening || isProcessing}
                      className="w-full h-9 px-2.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-60 cursor-pointer"
                    >
                      {orderedAsrLanguages.length === 0 ? (
                        <option value={interlocutorLang}>{langLabel(interlocutorLang)}</option>
                      ) : (
                        orderedAsrLanguages.map((lang) => (
                          <option key={lang.code} value={lang.code}>
                            {lang.flag} {langLabel(lang.code)}
                            {installedLangCodes.has(lang.code.toLowerCase()) ? ' ✓' : ''}
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                </div>
              </div>

              {/* Audio & Mic */}
              <div className="space-y-2.5 pt-3 border-t border-slate-100">
                <h3 className="text-xs font-extrabold text-slate-700">🔊 Audio</h3>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setVoiceOutputEnabled(!voiceOutputEnabled)}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                      !voiceOutputEnabled
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {voiceOutputEnabled ? '🔊 Audio actif' : '💬 Sous-titres'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setHeadphonesMode(!headphonesMode)}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                      headphonesMode
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    🎧 {headphonesMode ? 'Écouteurs actifs' : 'Écouteurs'}
                  </button>

                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 ms-auto">
                    <span>🎚️</span>
                    <select
                      id="sl-mode-a-mic-profile"
                      value={micProfile}
                      onChange={(e) =>
                        updateMicProfile(e.target.value as LiveMicSensitivityProfile)
                      }
                      className="h-8 px-2.5 rounded-xl border border-slate-300 bg-white font-semibold text-xs cursor-pointer"
                    >
                      {(Object.keys(LIVE_MIC_PROFILES) as LiveMicSensitivityProfile[]).map(
                        (key) => (
                          <option key={key} value={key}>
                            {getLiveMicProfileLabel(key, t, i18n.language)}
                          </option>
                        )
                      )}
                    </select>
                  </label>
                </div>
              </div>

              {/* Connection Mode (Compact) */}
              <div className="space-y-2 pt-3 border-t border-slate-100">
                <h3 className="text-xs font-extrabold text-slate-700">⚡ Connexion</h3>
                <UserEngineModeSelector
                  sourceLang={interlocutorLang}
                  targetLang={userLang}
                  includeAsr
                  bidirectional
                  compact
                />
              </div>

              {/* Essential Actions */}
              <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100">
                {onOpenPacksModal && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowSettingsDrawer(false);
                      onOpenPacksModal();
                    }}
                    className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold cursor-pointer"
                  >
                    📦 Packs {installedCount > 0 ? `(${installedCount})` : ''}
                  </button>
                )}

                {onOpenDictionaryModal && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowSettingsDrawer(false);
                      onOpenDictionaryModal();
                    }}
                    className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold cursor-pointer"
                  >
                    📖 Dictionnaire {dictionaryCount > 0 ? `(${dictionaryCount})` : ''}
                  </button>
                )}

                {onOpenMyMeetings && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowSettingsDrawer(false);
                      onOpenMyMeetings();
                    }}
                    className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold cursor-pointer"
                  >
                    📋 Mes réunions
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void refreshServerStatus()}
                  disabled={isLoadingMeta}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  🔄 Actualiser
                </button>

                <button
                  type="button"
                  onClick={() => {
                    clearSessionSubtitles();
                    setShowSettingsDrawer(false);
                  }}
                  disabled={subtitles.length === 0 && !hasReplayAudio}
                  className="px-3 py-1.5 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 text-xs font-bold cursor-pointer disabled:opacity-40"
                >
                  🗑️ Effacer
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Status / Error Feedback */}
      {errorMessage && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs sm:text-sm text-rose-800 font-medium space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>⚠️ {errorMessage}</span>
            {(engineErrorCode === 'ASR_ENGINE_UNAVAILABLE' ||
              engineErrorCode === 'MT_ENGINE_UNAVAILABLE' ||
              engineErrorCode === 'TTS_ENGINE_UNAVAILABLE') && (
              <span className="px-2 py-0.5 rounded-md bg-rose-100 border border-rose-300 text-rose-900 text-[11px] font-bold">
                {getEngineErrorLabel(engineErrorCode, t, i18n.language)}
              </span>
            )}
          </div>
          {(engineErrorCode === 'ASR_ENGINE_UNAVAILABLE' ||
            engineErrorCode === 'MT_ENGINE_UNAVAILABLE' ||
            engineErrorCode === 'TTS_ENGINE_UNAVAILABLE') && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-rose-200/80 text-xs text-rose-900">
              <span>{t('simplifyLive.ui.strictInternalBanner')}</span>
              <button
                type="button"
                onClick={() => void retryInternalEngines()}
                disabled={isLoadingMeta}
                className="px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 disabled:opacity-50 text-white text-xs font-bold cursor-pointer transition-colors shrink-0"
              >
                🔄 {t('simplifyLive.common.retry')}
              </button>
            </div>
          )}
          {isOfflineOnnxRelatedError(errorMessage, engineErrorCode) && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isDownloadingOnnx}
                onClick={() => void downloadRequiredOnnxForPair()}
                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer transition-colors"
              >
                {isDownloadingOnnx
                  ? `⏳ ${t('simplifyLive.ui.downloadingProgress', {
                      percent: onnxDownloadProgress?.percent ?? 0,
                    })}`
                  : `📥 ${t('simplifyLive.common.downloadOfflineModels')}`}
              </button>
            </div>
          )}
          {isMicRelatedError(errorMessage, engineErrorCode) && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void startListeningInterlocutor()}
                className="px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold cursor-pointer transition-colors"
              >
                🎙️ {t('simplifyLive.common.requestMicAccess')}
              </button>
              {typeof window !== 'undefined' && window.self !== window.top && (
                <a
                  href={window.location.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded-lg border border-rose-300 bg-white hover:bg-rose-100 text-rose-900 text-xs font-bold transition-colors"
                >
                  ↗️ {t('simplifyLive.ui.openOutsidePreview')}
                </a>
              )}
            </div>
          )}
        </div>
      )}

      {autoplayBlocked && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs sm:text-sm text-amber-900 font-semibold flex flex-wrap items-center justify-between gap-2">
          <span>🔇 {t('simplifyLive.common.autoplayBlockedHint')}</span>
          <button
            type="button"
            onClick={retryUnlockAudio}
            className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer transition-colors"
          >
            🔊 {t('simplifyLive.common.enableSound')}
          </button>
        </div>
      )}

      {statusNotice && !errorMessage && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-2.5 text-xs sm:text-sm text-indigo-900 font-medium flex flex-wrap items-center justify-between gap-3">
          <span>
            {pipelineState === 'RECOVERING' && recoveryInfo
              ? `🔄 ${t('simplifyLive.common.recoveringMic', {
                  attempt: recoveryInfo.attempt,
                  max: recoveryInfo.maxAttempts,
                })}`
              : `ℹ️ ${statusNotice}`}
          </span>
          {(isListening || isTranslatingStream || pipelineState === 'RECOVERING') && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {memoryBufferedWords > 0 && (
                <span className="px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-800 text-[10px] font-bold">
                  🧠{' '}
                  {t('simplifyLive.ui.activeMemoryWords', {
                    count: memoryBufferedWords,
                  })}
                </span>
              )}
              <span className="text-[11px] font-bold text-indigo-700">
                {pipelineState === 'RECOVERING'
                  ? `🔄 ${t('simplifyLive.ui.reconnectingAsr')}`
                  : isTranslatingStream
                    ? `⏳ ${t('simplifyLive.ui.progressiveTranslation')}`
                    : speechDetected
                      ? `🗣️ ${t('simplifyLive.ui.activeSpeech')}`
                      : isPausedSilence
                        ? `🤫 ${t('simplifyLive.ui.silencePauseMicOpen')}`
                        : `🎧 ${t('simplifyLive.ui.continuousListening')}`}
              </span>
              <div className="w-20 h-2 bg-indigo-200 rounded-full overflow-hidden">
                <div
                  className="h-full bg-indigo-600 transition-all duration-75"
                  style={{ width: `${Math.max(8, Math.round(micLevel * 100))}%` }}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Expanded Live Subtitles Stream */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 min-h-[340px] sm:min-h-[400px] max-h-[60dvh] overflow-y-auto space-y-3 shadow-2xs">
        {subtitles.length === 0 && !liveDraft ? (
          <div className="h-64 flex flex-col items-center justify-center text-center px-4">
            <div className="text-3xl mb-2">🎙️</div>
            <p className="text-sm font-bold text-slate-800" dir="ltr">
              {userMeta?.flag || ''} {langLabel(userLang)} ⇄ {interlocutorMeta?.flag || ''}{' '}
              {langLabel(interlocutorLang)}
            </p>
            <p className="text-xs text-slate-500 mt-1 max-w-md">
              {t('simplifyLive.ui.personalEmptyHintShort')}
            </p>
          </div>
        ) : (
          <>
            {subtitles.map((entry) => {
              const isUserEntry = entry.speakerRole === 'user';
              const srcMeta = getLangMeta(entry.sourceLang);
              const tgtMeta = getLangMeta(entry.targetLang);

              return (
                <div
                  key={entry.id}
                  className={`rounded-xl border p-3.5 space-y-2 ${
                    isUserEntry
                      ? 'bg-emerald-50/60 border-emerald-200'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-slate-500">
                    <span>
                      {isUserEntry
                        ? `${srcMeta?.flag || '🧑'} ${t('simplifyLive.personal.meTag')} (${entry.sourceLang.toUpperCase()})`
                        : `${srcMeta?.flag || '🗣️'} ${t('simplifyLive.personal.interlocutorTag')} (${entry.sourceLang.toUpperCase()})`}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      {!entry.isPartial && Boolean(entry.translatedText?.trim()) && (
                        <button
                          type="button"
                          onClick={() => void speakSubtitleEntry(entry)}
                          className="w-8 h-8 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 text-sm font-bold shadow-2xs transition-colors cursor-pointer flex items-center justify-center"
                          title={t('simplifyLive.ui.listenVoiceTranslation')}
                          aria-label={t('simplifyLive.ui.listenVoiceTranslation')}
                        >
                          🔊
                        </button>
                      )}
                      <span className="tabular-nums" dir="ltr">
                        {formatTime(entry.createdAt, i18n.language)}
                      </span>
                    </div>
                  </div>
                  {entry.asrOnlyMode ? (
                    <div className="space-y-1.5">
                      <p
                        dir={srcMeta?.isRtl ? 'rtl' : 'ltr'}
                        className="text-sm sm:text-base font-bold text-slate-900 leading-snug"
                      >
                        {entry.sourceText}
                      </p>
                      {entry.rawSourceText &&
                        entry.rawSourceText.trim() !== entry.sourceText.trim() && (
                          <p className="text-[11px] text-slate-500 bg-white/80 border border-slate-200 rounded-lg px-2.5 py-1.5">
                            <span className="font-bold text-slate-700">Brut ASR :</span>{' '}
                            {entry.rawSourceText}
                          </p>
                        )}
                      <div className="text-[11px] font-semibold text-amber-800 flex flex-wrap items-center gap-2 pt-1">
                        <span>🔬 ASR seul (MT/TTS désactivés)</span>
                        {typeof entry.latencyMetrics?.asrMs === 'number' && (
                          <span className="tabular-nums text-slate-500">
                            · {entry.latencyMetrics.asrMs} ms
                          </span>
                        )}
                      </div>
                    </div>
                  ) : (
                    <>
                      <p
                        dir={srcMeta?.isRtl ? 'rtl' : 'ltr'}
                        className="text-xs sm:text-sm text-slate-600 leading-relaxed"
                      >
                        {entry.sourceText}
                      </p>

                      <div className="pt-2 border-t border-slate-200">
                        <div
                          className={`text-[11px] font-bold mb-1 ${
                            isUserEntry ? 'text-emerald-700' : 'text-indigo-700'
                          }`}
                        >
                          {tgtMeta?.flag || '🎧'}{' '}
                          {t('simplifyLive.ui.translationLabel', {
                            lang: entry.targetLang.toUpperCase(),
                          })}
                        </div>
                        {entry.isPartial ? (
                          <p className="text-sm text-slate-400 italic">
                            ⏳ {t('simplifyLive.common.translatingIndicator')}
                          </p>
                        ) : entry.mtError ? (
                          <p className="text-xs font-semibold text-rose-700">
                            ⚠️ {entry.mtError}
                          </p>
                        ) : (
                          <p
                            dir={tgtMeta?.isRtl ? 'rtl' : 'ltr'}
                            className="text-base sm:text-lg font-bold text-slate-900 leading-snug"
                          >
                            {entry.translatedText}
                          </p>
                        )}
                      </div>
                    </>
                  )}
                </div>
              );
            })}

            {liveDraft && (
              <div
                className={`rounded-xl border border-dashed p-3.5 space-y-1 ${
                  liveDraft.speakerRole === 'user'
                    ? 'bg-emerald-50/40 border-emerald-300'
                    : 'bg-indigo-50/40 border-indigo-300'
                }`}
              >
                <div className="text-[11px] font-bold text-slate-500">
                  {liveDraft.speakerRole === 'user'
                    ? `🧑 ${t('simplifyLive.ui.meLiveListening')}`
                    : `🗣️ ${t('simplifyLive.ui.interlocutorLiveListening')}`}
                </div>
                <p className="text-sm font-medium text-slate-800">{liveDraft.text}</p>
              </div>
            )}
          </>
        )}
      </div>

      {/* Compact Symbol-Only Bidirectional Controls */}
      <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
        {isListeningUserReply ? (
          <button
            type="button"
            onClick={stopAndTranslateNow}
            title={t('simplifyLive.ui.stopAndTranslateTooltip', {
              src: langLabel(userLang),
              tgt: langLabel(interlocutorLang),
            })}
            aria-label={t('simplifyLive.ui.stopAndTranslateAria')}
            className="h-11 min-w-[68px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-lg shadow-sm transition-colors cursor-pointer flex items-center justify-center"
          >
            ⏹️
          </button>
        ) : (
          <button
            type="button"
            data-live-mic-trigger="true"
            onClick={() => void activateUserReplyMode()}
            title={t('simplifyLive.ui.speakInLang', { lang: langLabel(userLang) })}
            aria-label={t('simplifyLive.ui.speakInLang', { lang: langLabel(userLang) })}
            className="h-11 min-w-[68px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-lg shadow-sm transition-colors cursor-pointer flex items-center justify-center gap-1"
          >
            <span>🎙️</span>
            <span className="text-sm">{userMeta?.flag || '🧑'}</span>
          </button>
        )}

        {isListeningInterlocutor ? (
          <button
            type="button"
            onClick={stopAndTranslateNow}
            title={t('simplifyLive.ui.stopListeningDirTooltip', {
              src: langLabel(interlocutorLang),
              tgt: langLabel(userLang),
            })}
            aria-label={t('simplifyLive.ui.stopInterlocutorListeningAria')}
            className="h-11 min-w-[68px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-lg shadow-sm transition-colors cursor-pointer flex items-center justify-center"
          >
            ⏹️
          </button>
        ) : (
          <button
            type="button"
            data-live-mic-trigger="true"
            onClick={() => void startListeningInterlocutor()}
            title={t('simplifyLive.personal.listenInterlocutor', {
              lang: langLabel(interlocutorLang),
            })}
            aria-label={t('simplifyLive.personal.listenInterlocutor', {
              lang: langLabel(interlocutorLang),
            })}
            className="h-11 min-w-[68px] px-4 rounded-xl border bg-white hover:bg-emerald-50 border-emerald-600 text-emerald-800 text-lg transition-colors cursor-pointer flex items-center justify-center gap-1"
          >
            <span>🗣️</span>
            <span className="text-sm">{interlocutorMeta?.flag || '🎧'}</span>
          </button>
        )}

        {(isSpeaking || voiceOutputPaused) && (
          <>
            <button
              type="button"
              onClick={togglePauseVoicePlayback}
              title={
                voiceOutputPaused
                  ? t('simplifyLive.ui.resumeVoice')
                  : t('simplifyLive.ui.pauseVoiceShort')
              }
              aria-label={
                voiceOutputPaused
                  ? t('simplifyLive.ui.resumeVoice')
                  : t('simplifyLive.ui.pauseVoiceShort')
              }
              className="h-11 w-11 rounded-xl border border-indigo-300 bg-indigo-50 hover:bg-indigo-100 text-indigo-900 text-base transition-colors cursor-pointer flex items-center justify-center"
            >
              {voiceOutputPaused ? '▶️' : '⏸️'}
            </button>
            <button
              type="button"
              onClick={interruptAudioPlaybackOnly}
              title={t('simplifyLive.ui.cutVoicePlayback')}
              aria-label={t('simplifyLive.ui.cutVoicePlayback')}
              className="h-11 w-11 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-base transition-colors cursor-pointer flex items-center justify-center"
            >
              🔇
            </button>
          </>
        )}

        {(isProcessing || isSpeaking) && (
          <button
            type="button"
            onClick={stopAndTranslateNow}
            title={t('simplifyLive.ui.interruptAll')}
            aria-label={t('simplifyLive.ui.interruptAll')}
            className="h-11 w-11 rounded-xl border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-800 text-base transition-colors cursor-pointer flex items-center justify-center"
          >
            ✋
          </button>
        )}

        {(hasReplayAudio || hasAnyCompletedTranslation) && (
          <button
            type="button"
            onClick={() => void replayLastTranslation()}
            title={t('simplifyLive.common.replayLast')}
            aria-label={t('simplifyLive.common.replayLast')}
            className="h-11 w-11 rounded-xl border border-indigo-300 bg-indigo-50 hover:bg-indigo-100 text-indigo-900 text-base shadow-2xs transition-colors cursor-pointer flex items-center justify-center"
          >
            🔊
          </button>
        )}
      </div>
    </div>
  );
};
