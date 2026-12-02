import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getLanguageDisplayName } from '../../../i18n';
import {
  LIVE_MIC_PROFILES,
  type LiveMicSensitivityProfile,
} from '../audio/liveAudioCapture';
import type {
  ConferenceMetadata,
  LiveLanguageCapability,
} from '../types/liveTypes';
import {
  getConferenceStatusLabel,
  getLiveMicProfileLabel,
} from '../utils/liveI18n';
import { UserEngineModeSelector } from '../../../components/UserEngineModeSelector';

export interface LiveSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  variant: 'host' | 'guest';

  // Languages
  userLang: string;
  interlocutorLang?: string;
  mySpokenLang: string;
  myTargetLang: string;
  asrLanguages: LiveLanguageCapability[];
  targetLanguages: LiveLanguageCapability[];
  installedLangCodes?: Set<string>;
  isMyMicOpen: boolean;
  onUpdateLanguagePair?: (userLang: string, partnerLang: string) => void;
  onUpdateMyLanguages: (spokenLang: string, targetLang: string) => void;
  onSwapLanguages?: () => void;

  // Device & Audio mode
  isTwoDevicesSalon?: boolean;
  participantCount?: number;
  onSetDeviceRoutingMode?: (mode: 'two_devices' | 'single_device') => void;
  subtitlesOnly: boolean;
  onSetSubtitlesOnly: (val: boolean) => void;
  ttsEnabled: boolean;
  onSetTtsEnabled: (val: boolean) => void;
  headphonesMode: boolean;
  onSetHeadphonesMode: (val: boolean) => void;
  autoAlternate?: boolean;
  onSetAutoAlternate?: (val: boolean) => void;
  micProfile: LiveMicSensitivityProfile;
  onUpdateMicProfile: (profile: LiveMicSensitivityProfile) => void;
  faceToFaceFlip?: boolean;
  onToggleFaceToFaceFlip?: () => void;

  // Conference status (moved out of main screen)
  conference?: ConferenceMetadata | null;
  isOrganizer?: boolean;
  onEndConferenceForAll?: () => void;

  // Essential tool shortcuts
  installedPacksCount?: number;
  onOpenPacksModal?: () => void;
  dictionaryCount?: number;
  onOpenDictionaryModal?: () => void;
  onOpenMyMeetings?: () => void;
  onOpenProfileModal: () => void;
  onOpenReportModal: () => void;
  onExportPdf: () => void;
  onOpenScheduleModal?: () => void;
  onOpenInviteDrawer?: () => void;
  onRefreshStatus?: () => void;
  isLoadingMeta?: boolean;
  onClearConversation?: () => void;
  canClearConversation?: boolean;
}

export const LiveSettingsModal: React.FC<LiveSettingsModalProps> = ({
  isOpen,
  onClose,
  variant,
  userLang,
  interlocutorLang = 'en',
  mySpokenLang,
  myTargetLang,
  asrLanguages,
  targetLanguages,
  installedLangCodes,
  isMyMicOpen,
  onUpdateLanguagePair,
  onUpdateMyLanguages,
  onSwapLanguages,
  isTwoDevicesSalon = true,
  participantCount = 1,
  onSetDeviceRoutingMode,
  subtitlesOnly,
  onSetSubtitlesOnly,
  ttsEnabled,
  onSetTtsEnabled,
  headphonesMode,
  onSetHeadphonesMode,
  autoAlternate = false,
  onSetAutoAlternate,
  micProfile,
  onUpdateMicProfile,
  faceToFaceFlip = false,
  onToggleFaceToFaceFlip,
  conference,
  isOrganizer = false,
  onEndConferenceForAll,
  installedPacksCount = 0,
  onOpenPacksModal,
  dictionaryCount = 0,
  onOpenDictionaryModal,
  onOpenMyMeetings,
  onOpenProfileModal,
  onOpenReportModal,
  onExportPdf,
  onOpenScheduleModal,
  onOpenInviteDrawer,
  onRefreshStatus,
  isLoadingMeta = false,
  onClearConversation,
  canClearConversation = false,
}) => {
  const { t, i18n } = useTranslation();
  const [confirmEnd, setConfirmEnd] = useState(false);

  if (!isOpen) return null;

  const langLabel = (code: string) => getLanguageDisplayName(code, i18n.language);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Paramètres"
    >
      <div
        className="bg-white rounded-t-3xl sm:rounded-3xl border border-slate-200 max-w-lg w-full max-h-[88dvh] flex flex-col shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between px-4 py-3 border-b border-slate-100 bg-slate-50/70">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-lg" aria-hidden="true">
              ⚙️
            </span>
            <h2 className="text-sm font-extrabold text-slate-900 truncate">
              Paramètres
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('simplifyLive.common.close')}
            className="w-8 h-8 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs cursor-pointer flex items-center justify-center shrink-0"
          >
            ✕
          </button>
        </div>

        {/* Scrollable Essential Controls */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* 1. Room Status (compact, essential only) */}
          {conference && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-slate-50 border border-slate-200/80 px-3 py-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-extrabold text-slate-900 truncate">
                  {conference.title}
                </span>
                <span className="text-[11px] font-bold text-slate-500 shrink-0">
                  · {getConferenceStatusLabel(conference.status, t, i18n.language)}
                </span>
                <span className="text-[11px] font-semibold text-slate-500 shrink-0">
                  · {conference.accessMode === 'waiting_room' ? '🛡️ Attente' : '🌐 Libre'}
                </span>
              </div>
              {isOrganizer && onEndConferenceForAll && conference.status !== 'ENDED' && conference.status !== 'CANCELLED' && (
                confirmEnd ? (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmEnd(false);
                        onEndConferenceForAll();
                        onClose();
                      }}
                      className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-extrabold cursor-pointer"
                    >
                      ✓ Confirmer
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmEnd(false)}
                      className="px-2 py-1 rounded-lg border border-slate-200 bg-white text-slate-600 text-[11px] font-bold cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmEnd(true)}
                    className="px-2.5 py-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-extrabold cursor-pointer shrink-0"
                  >
                    ⏹️ Terminer
                  </button>
                )
              )}
            </div>
          )}

          {/* 2. Languages */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-extrabold text-slate-700">🌐 Langues</h3>

            {variant === 'host' && onUpdateLanguagePair ? (
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-end gap-2">
                <div>
                  <label
                    htmlFor="sl-modal-user-lang"
                    className="block text-[11px] font-bold text-slate-600 mb-1"
                  >
                    Ma langue
                  </label>
                  <select
                    id="sl-modal-user-lang"
                    value={userLang}
                    onChange={(e) => {
                      onUpdateLanguagePair(e.target.value, interlocutorLang);
                      onUpdateMyLanguages(e.target.value, e.target.value);
                    }}
                    disabled={isMyMicOpen}
                    className="w-full h-9 px-2.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-60 cursor-pointer"
                  >
                    {asrLanguages.length === 0 ? (
                      <option value={userLang}>{langLabel(userLang)}</option>
                    ) : (
                      asrLanguages.map((lang) => (
                        <option key={lang.code} value={lang.code}>
                          {lang.flag} {langLabel(lang.code)}
                          {installedLangCodes?.has(lang.code.toLowerCase()) ? ' ✓' : ''}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                {onSwapLanguages && (
                  <button
                    type="button"
                    onClick={onSwapLanguages}
                    disabled={isMyMicOpen}
                    className="h-9 px-3 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold text-sm cursor-pointer disabled:opacity-50"
                    title={t('simplifyLive.common.swapLanguages')}
                  >
                    ⇄
                  </button>
                )}

                <div>
                  <label
                    htmlFor="sl-modal-partner-lang"
                    className="block text-[11px] font-bold text-slate-600 mb-1"
                  >
                    Interlocuteur
                  </label>
                  <select
                    id="sl-modal-partner-lang"
                    value={interlocutorLang}
                    onChange={(e) => onUpdateLanguagePair(userLang, e.target.value)}
                    disabled={isMyMicOpen}
                    className="w-full h-9 px-2.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-60 cursor-pointer"
                  >
                    {asrLanguages.length === 0 ? (
                      <option value={interlocutorLang}>{langLabel(interlocutorLang)}</option>
                    ) : (
                      asrLanguages.map((lang) => (
                        <option key={lang.code} value={lang.code}>
                          {lang.flag} {langLabel(lang.code)}
                          {installedLangCodes?.has(lang.code.toLowerCase()) ? ' ✓' : ''}
                        </option>
                      ))
                    )}
                  </select>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label
                    htmlFor="sl-modal-guest-spoken"
                    className="block text-[11px] font-bold text-slate-600 mb-1"
                  >
                    🗣️ Je parle
                  </label>
                  <select
                    id="sl-modal-guest-spoken"
                    value={mySpokenLang}
                    onChange={(e) => onUpdateMyLanguages(e.target.value, myTargetLang)}
                    disabled={isMyMicOpen}
                    className="w-full h-9 px-2.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-800 cursor-pointer disabled:opacity-60"
                  >
                    {(asrLanguages.length === 0
                      ? [{ code: mySpokenLang, flag: '🌐' }]
                      : asrLanguages
                    ).map((lang) => (
                      <option key={lang.code} value={lang.code}>
                        {lang.flag} {langLabel(lang.code)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="sl-modal-guest-listen"
                    className="block text-[11px] font-bold text-slate-600 mb-1"
                  >
                    🎧 J’écoute
                  </label>
                  <select
                    id="sl-modal-guest-listen"
                    value={myTargetLang}
                    onChange={(e) => onUpdateMyLanguages(mySpokenLang, e.target.value)}
                    className="w-full h-9 px-2.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-800 cursor-pointer"
                  >
                    {(targetLanguages.length === 0
                      ? [{ code: myTargetLang, flag: '🌐' }]
                      : targetLanguages
                    ).map((lang) => (
                      <option key={lang.code} value={lang.code}>
                        {lang.flag} {langLabel(lang.code)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {variant === 'host' && (
              <div className="flex items-center justify-between gap-2 pt-1">
                <label
                  htmlFor="sl-modal-receive-lang"
                  className="text-xs font-semibold text-slate-700"
                >
                  🎧 Langue d’écoute
                </label>
                <select
                  id="sl-modal-receive-lang"
                  value={myTargetLang}
                  onChange={(e) => onUpdateMyLanguages(mySpokenLang, e.target.value)}
                  className="h-8 px-2.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-800 cursor-pointer"
                >
                  {targetLanguages.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.flag} {langLabel(lang.code)}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* 3. Audio & Mode */}
          <div className="space-y-2.5 pt-3 border-t border-slate-100">
            <h3 className="text-xs font-extrabold text-slate-700">🔊 Audio & Mode</h3>

            <div className="flex flex-wrap items-center gap-2">
              {variant === 'host' && onSetDeviceRoutingMode && (
                <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5">
                  <button
                    type="button"
                    onClick={() => onSetDeviceRoutingMode('two_devices')}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                      isTwoDevicesSalon
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-600 hover:bg-white'
                    }`}
                  >
                    📲 Réunion
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetDeviceRoutingMode('single_device')}
                    disabled={participantCount >= 2}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors disabled:opacity-40 ${
                      !isTwoDevicesSalon
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-600 hover:bg-white'
                    }`}
                  >
                    📱 1 téléphone
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => onSetSubtitlesOnly(!subtitlesOnly)}
                className={`px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                  subtitlesOnly
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {subtitlesOnly ? '💬 Sous-titres' : ttsEnabled ? '🔊 Audio actif' : '🔇 Muet'}
              </button>

              <button
                type="button"
                onClick={() => onSetHeadphonesMode(!headphonesMode)}
                className={`px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                  headphonesMode
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                🎧 {headphonesMode ? 'Écouteurs actifs' : 'Écouteurs'}
              </button>

              {variant === 'host' && onToggleFaceToFaceFlip && (
                <button
                  type="button"
                  onClick={onToggleFaceToFaceFlip}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                    faceToFaceFlip
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  🤝 Vue partenaire
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={ttsEnabled}
                  onChange={(e) => onSetTtsEnabled(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>Lecture vocale auto</span>
              </label>

              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <span>🎚️</span>
                <select
                  aria-label="Sensibilité micro"
                  value={micProfile}
                  onChange={(e) =>
                    onUpdateMicProfile(e.target.value as LiveMicSensitivityProfile)
                  }
                  className="h-8 px-2.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold cursor-pointer"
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

            {variant === 'host' && !isTwoDevicesSalon && onSetAutoAlternate && (
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoAlternate}
                  onChange={(e) => onSetAutoAlternate(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>Alternance automatique</span>
              </label>
            )}
          </div>

          {/* 4. Mode En ligne / Hors ligne (compact, without verbose text) */}
          {variant === 'host' && (
            <div className="space-y-2 pt-3 border-t border-slate-100">
              <h3 className="text-xs font-extrabold text-slate-700">⚡ Connexion</h3>
              <UserEngineModeSelector
                sourceLang={userLang}
                targetLang={interlocutorLang}
                includeAsr
                bidirectional
                compact
              />
            </div>
          )}

          {/* 5. Essential Actions */}
          <div className="space-y-2 pt-3 border-t border-slate-100">
            <h3 className="text-xs font-extrabold text-slate-700">🧰 Outils</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenProfileModal();
                }}
                className="px-3 py-2 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-xs font-bold cursor-pointer text-start truncate"
              >
                👤 Mon profil
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenReportModal();
                }}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold cursor-pointer text-start truncate"
              >
                📋 Rapport
              </button>

              <button
                type="button"
                onClick={() => {
                  onExportPdf();
                  onClose();
                }}
                className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-indigo-600 text-white text-xs font-bold cursor-pointer text-start truncate transition-colors"
              >
                📄 PDF
              </button>

              {onOpenScheduleModal && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenScheduleModal();
                  }}
                  className="px-3 py-2 rounded-xl border border-indigo-200 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer text-start truncate"
                >
                  📅 Programmer
                </button>
              )}

              {onOpenInviteDrawer && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenInviteDrawer();
                  }}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold cursor-pointer text-start truncate"
                >
                  📲 Inviter QR
                </button>
              )}

              {onOpenPacksModal && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenPacksModal();
                  }}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold cursor-pointer text-start truncate"
                >
                  📦 Packs {installedPacksCount > 0 ? `(${installedPacksCount})` : ''}
                </button>
              )}

              {onOpenDictionaryModal && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenDictionaryModal();
                  }}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold cursor-pointer text-start truncate"
                >
                  📖 Dictionnaire {dictionaryCount > 0 ? `(${dictionaryCount})` : ''}
                </button>
              )}

              {onOpenMyMeetings && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenMyMeetings();
                  }}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold cursor-pointer text-start truncate"
                >
                  📋 Mes réunions
                </button>
              )}

              {onRefreshStatus && (
                <button
                  type="button"
                  onClick={() => onRefreshStatus()}
                  disabled={isLoadingMeta}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer text-start truncate disabled:opacity-50"
                >
                  🔄 Actualiser
                </button>
              )}

              {onClearConversation && (
                <button
                  type="button"
                  onClick={() => {
                    onClearConversation();
                    onClose();
                  }}
                  disabled={!canClearConversation}
                  className="px-3 py-2 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 text-xs font-bold cursor-pointer text-start truncate disabled:opacity-40"
                >
                  🗑️ Effacer
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
