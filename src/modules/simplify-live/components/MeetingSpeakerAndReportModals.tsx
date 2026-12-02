import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatTime, getLanguageDisplayName } from '../../../i18n';
import type {
  LiveLanguageCapability,
  LiveSubtitleEntry,
  MeetingParticipant,
  ParticipantMicState,
} from '../types/liveTypes';
import type { MeetingReportSummary } from '../utils/liveTranscriptExport';

interface ActiveSpeakerSideCardProps {
  speaker: MeetingParticipant | null;
  isCurrentUser: boolean;
  micState: ParticipantMicState;
  isTranslatingStream?: boolean;
  micLevel?: number;
  liveDraftText?: string | null;
  spokenLangMeta?: LiveLanguageCapability;
  onOpenMyProfile: () => void;
  canRevokeSpeaker?: boolean;
  onRevokeSpeaker?: (participantId: string) => void;
  nextQueuedSpeaker?: { participantId: string; name: string } | null;
  onPassFloorToNext?: (participantId: string) => void;
}

export const ActiveSpeakerSideCard: React.FC<ActiveSpeakerSideCardProps> = ({
  speaker,
  isCurrentUser,
  micState,
  isTranslatingStream = false,
  micLevel = 0,
  liveDraftText,
  spokenLangMeta,
  onOpenMyProfile,
  canRevokeSpeaker = false,
  onRevokeSpeaker,
  nextQueuedSpeaker = null,
  onPassFloorToNext,
}) => {
  const { t, i18n } = useTranslation();

  const displayName =
    speaker?.firstName || speaker?.lastName
      ? `${speaker.firstName || ''} ${speaker.lastName || ''}`.trim()
      : speaker?.name || t('simplifyLive.speaker.roleLabel');

  const meetingRole =
    speaker?.meetingRole ||
    (speaker?.role === 'moderator' ? 'organizer' : 'participant');

  const roleBadge =
    meetingRole === 'organizer'
      ? {
          emoji: '👑',
          label: 'Organisateur',
          className: 'bg-amber-50 text-amber-900 border-amber-200',
        }
      : meetingRole === 'collaborator'
        ? {
            emoji: '🤝',
            label: 'Collaborateur',
            className: 'bg-sky-50 text-sky-900 border-sky-200',
          }
        : {
            emoji: '👤',
            label: 'Participant',
            className: 'bg-slate-100 text-slate-700 border-slate-200',
          };

  const statusText =
    speaker?.statusTitle?.trim() ||
    (meetingRole === 'organizer'
      ? 'Organisateur de la réunion'
      : meetingRole === 'collaborator'
        ? 'Collaborateur de la réunion'
        : t('simplifyLive.speaker.participant'));

  const bioText =
    speaker?.shortBio?.trim() ||
    (isCurrentUser
      ? t('simplifyLive.ui.defaultSelfBioHint')
      : t('simplifyLive.ui.defaultOtherBioHint'));

  const activeMic =
    speaker?.micState === 'speaking' ||
    speaker?.micState === 'mic_enabled' ||
    speaker?.micState === 'paused_silence' ||
    (isCurrentUser &&
      (micState === 'speaking' ||
        micState === 'mic_enabled' ||
        micState === 'paused_silence'));

  const initials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');

  return (
    <aside className="w-full md:w-64 lg:w-72 shrink-0 bg-white border border-slate-200 rounded-2xl p-3 sm:p-4 flex flex-row md:flex-col items-center md:items-stretch gap-3 shadow-2xs overflow-hidden">
      {/* Photo & Speaking Status Badge (distinct from Organizer/Collaborator role) */}
      <div className="flex flex-col items-center shrink-0">
        <div className="relative">
          {speaker?.photoDataUrl ? (
            <img
              src={speaker.photoDataUrl}
              alt={displayName}
              className={`w-14 h-14 md:w-20 md:h-20 rounded-2xl object-cover border-2 transition-all ${
                activeMic
                  ? 'border-emerald-500 ring-4 ring-emerald-500/20'
                  : 'border-indigo-200'
              }`}
            />
          ) : (
            <div
              className={`w-14 h-14 md:w-20 md:h-20 rounded-2xl flex items-center justify-center text-lg md:text-2xl font-extrabold border-2 transition-all ${
                activeMic
                  ? 'bg-emerald-600 text-white border-emerald-500 ring-4 ring-emerald-500/20'
                  : 'bg-indigo-50 text-indigo-700 border-indigo-200'
              }`}
            >
              {initials || '🎙️'}
            </div>
          )}
          {activeMic && (
            <span className="absolute -bottom-1 -end-1 px-1.5 py-0.5 rounded-full text-[9px] font-extrabold uppercase tracking-wide border bg-emerald-600 text-white border-white">
              🎙️ ORATEUR
            </span>
          )}
        </div>
      </div>

      {/* Identity, Role Badge, Status & Biography */}
      <div className="flex-1 min-w-0 md:text-center flex flex-col justify-between gap-1.5">
        <div>
          <div className="flex items-center md:justify-center gap-1.5 flex-wrap">
            <span
              className={`text-[10px] font-extrabold px-2 py-0.5 rounded-md border ${roleBadge.className}`}
            >
              {roleBadge.emoji} {roleBadge.label}
            </span>
            <span className="text-[10px] font-extrabold tracking-wider px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-100">
              {spokenLangMeta?.flag || '🌐'}{' '}
              {getLanguageDisplayName(speaker?.spokenLang || 'fr', i18n.language)}
            </span>
            {isCurrentUser && (
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600">
                {t('simplifyLive.speaker.youBadge')}
              </span>
            )}
          </div>

          <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 truncate mt-1">
            {displayName}
          </h3>

          <p className="text-[11px] font-bold text-indigo-600 truncate">
            {statusText}
          </p>
        </div>

        {/* Short Biography Box */}
        <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-2 text-start">
          <div className="text-[9px] font-extrabold uppercase tracking-wider text-slate-400 mb-0.5">
            📋 {t('simplifyLive.speaker.biographyTitle')}
          </div>
          <p className="text-[11px] text-slate-700 leading-snug line-clamp-2 md:line-clamp-4">
            {bioText}
          </p>
        </div>

        {/* Live Voice Activity Bar */}
        {(activeMic || isTranslatingStream || liveDraftText) && (
          <div className="bg-indigo-50/80 border border-indigo-200/80 rounded-xl px-2.5 py-1.5 text-start space-y-1">
            <div className="flex items-center justify-between gap-1 text-[10px] font-bold text-indigo-800">
              <span className="truncate">
                {isTranslatingStream
                  ? `⏳ ${t('simplifyLive.ui.simultaneousTranslating')}`
                  : `🗣️ ${t('simplifyLive.ui.speakingInProgress')}`}
              </span>
            </div>
            <div className="w-full h-1.5 bg-indigo-200 rounded-full overflow-hidden">
              <div
                className="h-full bg-indigo-600 transition-all duration-75"
                style={{ width: `${Math.max(14, Math.round(micLevel * 100))}%` }}
              />
            </div>
          </div>
        )}

        {canRevokeSpeaker && speaker && !isCurrentUser && onRevokeSpeaker && (
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            <button
              type="button"
              onClick={() => onRevokeSpeaker(speaker.id)}
              className="flex-1 py-1.5 px-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-extrabold cursor-pointer transition-colors shadow-2xs whitespace-nowrap"
              title={`Retirer la parole à ${displayName}`}
            >
              ✋ Retirer la parole
            </button>
            {nextQueuedSpeaker && onPassFloorToNext && nextQueuedSpeaker.participantId !== speaker.id && (
              <button
                type="button"
                onClick={() => {
                  onRevokeSpeaker(speaker.id);
                  onPassFloorToNext(nextQueuedSpeaker.participantId);
                }}
                className="flex-1 py-1.5 px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold cursor-pointer transition-colors shadow-2xs truncate"
                title={`Passer la parole à ${nextQueuedSpeaker.name}`}
              >
                🎤 Suivant : {nextQueuedSpeaker.name.split(' ')[0]}
              </button>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={onOpenMyProfile}
          className="mt-0.5 w-full py-1.5 px-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-[11px] font-bold cursor-pointer transition-colors"
        >
          👤 {t('simplifyLive.speaker.configureProfileButton')}
        </button>
      </div>
    </aside>
  );
};

interface SpeakerProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  firstName: string;
  lastName: string;
  displayName: string;
  statusTitle: string;
  shortBio: string;
  photoDataUrl: string;
  onSaveProfile: (patch: {
    firstName: string;
    lastName: string;
    name: string;
    statusTitle: string;
    shortBio: string;
    photoDataUrl: string;
  }) => void;
  onUploadPhoto: (file: File) => Promise<string>;
}

export const SpeakerProfileModal: React.FC<SpeakerProfileModalProps> = ({
  isOpen,
  onClose,
  firstName,
  lastName,
  displayName,
  statusTitle,
  shortBio,
  photoDataUrl,
  onSaveProfile,
  onUploadPhoto,
}) => {
  const { t } = useTranslation();
  const [fName, setFName] = useState(firstName);
  const [lName, setLName] = useState(lastName);
  const [status, setStatus] = useState(statusTitle);
  const [bio, setBio] = useState(shortBio);
  const [photo, setPhoto] = useState(photoDataUrl);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    if (isOpen) {
      setFName(firstName);
      setLName(lastName);
      setStatus(statusTitle);
      setBio(shortBio);
      setPhoto(photoDataUrl);
    }
  }, [firstName, isOpen, lastName, photoDataUrl, shortBio, statusTitle]);

  if (!isOpen) return null;

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploading(true);
    try {
      const dataUrl = await onUploadPhoto(file);
      setPhoto(dataUrl);
    } catch {
      // Ignore upload error
    } finally {
      setIsUploading(false);
      e.target.value = '';
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanFirst = fName.trim();
    const cleanLast = lName.trim();
    const full =
      `${cleanFirst} ${cleanLast}`.trim() ||
      displayName ||
      t('simplifyLive.speaker.participant');
    onSaveProfile({
      firstName: cleanFirst,
      lastName: cleanLast,
      name: full,
      statusTitle: status.trim(),
      shortBio: bio.trim(),
      photoDataUrl: photo,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl border border-slate-200 max-w-md w-full p-5 sm:p-6 shadow-xl space-y-4 max-h-[90dvh] overflow-y-auto">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-base font-extrabold text-slate-900">
              👤 {t('simplifyLive.speaker.modalTitle')}
            </h2>
            <p className="text-xs text-slate-500">
              {t('simplifyLive.speaker.modalSubtitle')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('simplifyLive.common.close')}
            className="w-8 h-8 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 font-bold text-xs cursor-pointer"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {/* Photo Picker */}
          <div className="flex items-center gap-3.5 bg-slate-50 p-3 rounded-2xl border border-slate-200/80">
            {photo ? (
              <img
                src={photo}
                alt={t('simplifyLive.speaker.photoPreviewAlt')}
                className="w-16 h-16 rounded-2xl object-cover border border-indigo-200 shrink-0"
              />
            ) : (
              <div className="w-16 h-16 rounded-2xl bg-indigo-100 text-indigo-700 flex items-center justify-center text-2xl font-bold shrink-0">
                📷
              </div>
            )}
            <div className="space-y-1.5 flex-1">
              <div className="text-xs font-bold text-slate-800">
                {t('simplifyLive.ui.photoSectionLabel')}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isUploading}
                  className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
                >
                  {isUploading
                    ? `⏳ ${t('simplifyLive.ui.loadingPhoto')}`
                    : `📷 ${t('simplifyLive.ui.choosePhoto')}`}
                </button>
                {photo && (
                  <button
                    type="button"
                    onClick={() => setPhoto('')}
                    className="px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-semibold cursor-pointer"
                  >
                    {t('simplifyLive.speaker.removePhoto')}
                  </button>
                )}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handlePhotoChange}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {t('simplifyLive.speaker.firstNameLabel')}
              </label>
              <input
                type="text"
                value={fName}
                onChange={(e) => setFName(e.target.value)}
                maxLength={36}
                placeholder={t('simplifyLive.speaker.firstNamePlaceholder')}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-slate-50 text-xs sm:text-sm font-semibold text-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {t('simplifyLive.speaker.lastNameLabel')}
              </label>
              <input
                type="text"
                value={lName}
                onChange={(e) => setLName(e.target.value)}
                maxLength={36}
                placeholder={t('simplifyLive.speaker.lastNamePlaceholder')}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-slate-50 text-xs sm:text-sm font-semibold text-slate-900"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              {t('simplifyLive.speaker.statusTitleLabel')}
            </label>
            <input
              type="text"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              maxLength={80}
              placeholder={t('simplifyLive.speaker.statusTitlePlaceholder')}
              className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-slate-50 text-xs sm:text-sm font-semibold text-slate-900"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              {t('simplifyLive.speaker.bioLabel', { count: bio.length })}
            </label>
            <textarea
              value={bio}
              onChange={(e) => setBio(e.target.value.slice(0, 280))}
              rows={3}
              placeholder={t('simplifyLive.speaker.bioPlaceholder')}
              className="w-full p-3 rounded-xl border border-slate-300 bg-slate-50 text-xs sm:text-sm font-medium text-slate-900 resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-bold cursor-pointer"
            >
              {t('simplifyLive.common.cancel')}
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold cursor-pointer shadow-xs"
            >
              ✅ {t('simplifyLive.speaker.saveProfile')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface MeetingReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  summary: MeetingReportSummary;
  onDownloadPdf: () => Promise<void>;
  onDownloadMarkdown: () => void;
  onDownloadTxt: () => void;
}

export const MeetingReportModal: React.FC<MeetingReportModalProps> = ({
  isOpen,
  onClose,
  summary,
  onDownloadPdf,
  onDownloadMarkdown,
  onDownloadTxt,
}) => {
  const { t, i18n } = useTranslation();
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  if (!isOpen) return null;

  const handlePdfClick = async () => {
    setIsExportingPdf(true);
    try {
      await onDownloadPdf();
    } finally {
      setIsExportingPdf(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white rounded-3xl border border-slate-200 max-w-3xl w-full p-4 sm:p-6 shadow-xl flex flex-col max-h-[90dvh]">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3.5 shrink-0">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 flex items-center gap-2">
              <span>📋</span>
              <span>{t('simplifyLive.report.modalTitle')}</span>
            </h2>
            <p className="text-xs text-slate-500">
              {t('simplifyLive.ui.reportHeaderMeta', {
                date: summary.generatedAt,
                duration: summary.durationLabel,
                count: summary.totalInterventions,
              })}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handlePdfClick()}
              disabled={isExportingPdf}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold cursor-pointer shadow-xs disabled:opacity-50"
            >
              {isExportingPdf
                ? `⏳ ${t('simplifyLive.ui.generatingPdf')}`
                : `📄 ${t('simplifyLive.ui.downloadPdfFull')}`}
            </button>
            <button
              type="button"
              onClick={onDownloadMarkdown}
              title={t('simplifyLive.report.downloadMd')}
              className="px-2.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
            >
              📝 .md
            </button>
            <button
              type="button"
              onClick={onDownloadTxt}
              title={t('simplifyLive.report.downloadTxt')}
              className="px-2.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
            >
              📥 .txt
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('simplifyLive.common.close')}
              className="w-8 h-8 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 font-bold text-xs cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Scrollable Report Body */}
        <div className="flex-1 overflow-y-auto py-4 space-y-4 pe-1">
          {/* Executive Summary */}
          <div className="bg-indigo-50/80 border border-indigo-200 rounded-2xl p-4 space-y-2">
            <div className="text-xs font-extrabold uppercase tracking-wider text-indigo-900">
              📌 {t('simplifyLive.report.executiveSummaryTitle')}
            </div>
            <p className="text-xs sm:text-sm text-slate-800 leading-relaxed font-medium">
              {summary.executiveSummary}
            </p>
            {summary.keyPoints.length > 0 && (
              <div className="pt-2 border-t border-indigo-200/70 space-y-1">
                <div className="text-[11px] font-bold text-indigo-800">
                  {t('simplifyLive.report.keyPointsTitle')} :
                </div>
                <ul className="list-disc list-inside text-xs text-slate-700 space-y-1">
                  {summary.keyPoints.map((pt, i) => (
                    <li key={i}>{pt}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Speakers & Profiles */}
          {summary.speakerStats.length > 0 && (
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2.5">
              <div className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                👥 {t('simplifyLive.ui.speakersWithBioTitle', { count: summary.speakerStats.length })}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {summary.speakerStats.map((sp, idx) => (
                  <div
                    key={idx}
                    className="bg-white border border-slate-200 rounded-xl p-2.5 flex items-start gap-2.5"
                  >
                    {sp.speakerPhoto ? (
                      <img
                        src={sp.speakerPhoto}
                        alt={sp.speakerName}
                        className="w-10 h-10 rounded-xl object-cover border border-slate-200 shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-700 font-bold text-xs flex items-center justify-center shrink-0">
                        🧑
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-extrabold text-slate-900 truncate">
                        {sp.speakerName}
                      </div>
                      <div className="text-[11px] font-semibold text-indigo-600 truncate">
                        {sp.speakerStatus} · {getLanguageDisplayName(sp.spokenLang, i18n.language)} (
                        {t('simplifyLive.report.turnsCountShort', { turns: sp.interventionsCount })})
                      </div>
                      {sp.speakerBio && (
                        <p className="text-[11px] text-slate-600 line-clamp-2 mt-0.5">
                          {sp.speakerBio}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Chronological Interventions */}
          <div className="space-y-2">
            <div className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
              🗣️ {t('simplifyLive.ui.timestampedInterventionsTitle', { count: summary.entries.length })}
            </div>
            {summary.entries.length === 0 ? (
              <div className="p-6 text-center bg-slate-50 rounded-2xl border border-slate-200 text-xs text-slate-500">
                {t('simplifyLive.ui.emptyTranscriptHint')}
              </div>
            ) : (
              <div className="space-y-2">
                {summary.entries.map((entry: LiveSubtitleEntry, i: number) => (
                  <div
                    key={entry.id || i}
                    className="bg-white border border-slate-200 rounded-xl p-3 space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-[11px] font-bold text-indigo-700">
                      <span>
                        {i + 1}. {entry.speakerName || t('simplifyLive.speaker.participant')}
                        {entry.speakerStatus ? ` (${entry.speakerStatus})` : ''} ·{' '}
                        {getLanguageDisplayName(entry.sourceLang, i18n.language)}
                      </span>
                      <span className="text-slate-400 tabular-nums" dir="ltr">
                        {formatTime(entry.createdAt, i18n.language)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700">{entry.sourceText}</p>
                    {entry.translatedText &&
                      entry.translatedText !== entry.sourceText && (
                        <p className="text-xs font-bold text-slate-900 pt-1 border-t border-slate-100">
                          [{getLanguageDisplayName(entry.targetLang, i18n.language)}]{' '}
                          {entry.translatedText}
                        </p>
                      )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
