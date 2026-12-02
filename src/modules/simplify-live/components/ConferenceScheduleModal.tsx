/**
 * Simplify Live — Conference Scheduling Modal (Phase 1)
 *
 * Allows an organizer to schedule a multilingual conference with:
 * - Title & optional description
 * - Date & Method A (start + end -> computed duration) OR Method B (start + duration -> computed end)
 * - IANA Timezone (default: "Africa/Porto-Novo")
 * - Organizer & participant languages
 * - Access mode ("free" vs "waiting_room") & Moderation mode ("free" vs "moderated")
 */

import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getLanguageDisplayName } from '../../../i18n';
import type {
  ConferenceAccessMode,
  ConferenceSchedulingMethod,
  LiveLanguageCapability,
  MeetingModerationMode,
} from '../types/liveTypes';
import type {
  LiveRoomSessionInfo,
  ScheduledConferenceInput,
} from '../hooks/useBilingualConversation';

interface ConferenceScheduleModalProps {
  isOpen: boolean;
  onClose: () => void;
  asrLanguages: LiveLanguageCapability[];
  defaultUserLang: string;
  defaultInterlocutorLang: string;
  onCreateConference: (
    input: ScheduledConferenceInput
  ) => Promise<{ ok: boolean; error?: string; session?: LiveRoomSessionInfo }>;
  onCreatedSuccess?: () => void;
}

const CONFERENCE_TIMEZONES: Array<{ value: string; flag: string; label?: string; type?: 'default' | 'utc' }> = [
  { value: 'Africa/Porto-Novo', flag: '🇧🇯', type: 'default' },
  { value: 'Africa/Cotonou', flag: '🇧🇯', label: 'Africa/Porto-Novo / Cotonou (UTC+1)' },
  { value: 'Africa/Lagos', flag: '🇳🇬', label: 'Africa/Lagos (WAT, UTC+1)' },
  { value: 'Africa/Abidjan', flag: '🇨🇮', label: 'Africa/Abidjan (GMT, UTC+0)' },
  { value: 'Africa/Dakar', flag: '🇸🇳', label: 'Africa/Dakar (GMT, UTC+0)' },
  { value: 'Africa/Kinshasa', flag: '🇨🇩', label: 'Africa/Kinshasa (WAT, UTC+1)' },
  { value: 'Africa/Casablanca', flag: '🇲🇦', label: 'Africa/Casablanca' },
  { value: 'Africa/Johannesburg', flag: '🇿🇦', label: 'Africa/Johannesburg (SAST, UTC+2)' },
  { value: 'Europe/Paris', flag: '🇫🇷', label: 'Europe/Paris (CET/CEST)' },
  { value: 'Europe/London', flag: '🇬🇧', label: 'Europe/London (GMT/BST)' },
  { value: 'America/New_York', flag: '🇺🇸', label: 'America/New_York (ET)' },
  { value: 'America/Toronto', flag: '🇨🇦', label: 'America/Toronto (ET)' },
  { value: 'Asia/Dubai', flag: '🇦🇪', label: 'Asia/Dubai (GST, UTC+4)' },
  { value: 'Asia/Tokyo', flag: '🇯🇵', label: 'Asia/Tokyo (JST, UTC+9)' },
  { value: 'UTC', flag: '🌐', type: 'utc' },
];

const DURATION_PRESETS = [30, 45, 60, 90, 120, 180];

function getTodayDateInTimezone(timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: timeZone === 'Africa/Cotonou' ? 'Africa/Porto-Novo' : timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function getDefaultStartTimeInTimezone(timeZone: string): string {
  try {
    const nowPlus5 = new Date(Date.now() + 5 * 60_000);
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: timeZone === 'Africa/Cotonou' ? 'Africa/Porto-Novo' : timeZone,
      hourCycle: 'h23',
      hour: '2-digit',
      minute: '2-digit',
    }).format(nowPlus5);
  } catch {
    return '13:30';
  }
}

function addMinutesToHhMm(timeStr: string, minutesToAdd: number): string | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(timeStr.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  const total = (h * 60 + min + minutesToAdd) % (24 * 60);
  const safeTotal = total < 0 ? total + 24 * 60 : total;
  const outH = String(Math.floor(safeTotal / 60)).padStart(2, '0');
  const outM = String(safeTotal % 60).padStart(2, '0');
  return `${outH}:${outM}`;
}

function computeMinutesDiff(startHhMm: string, endHhMm: string): number | null {
  const m1 = /^(\d{1,2}):(\d{2})$/.exec(startHhMm.trim());
  const m2 = /^(\d{1,2}):(\d{2})$/.exec(endHhMm.trim());
  if (!m1 || !m2) return null;
  const startTotal = Number(m1[1]) * 60 + Number(m1[2]);
  const endTotal = Number(m2[1]) * 60 + Number(m2[2]);
  if (endTotal <= startTotal) return null;
  return endTotal - startTotal;
}

export const ConferenceScheduleModal: React.FC<ConferenceScheduleModalProps> = ({
  isOpen,
  onClose,
  asrLanguages,
  defaultUserLang,
  defaultInterlocutorLang,
  onCreateConference,
  onCreatedSuccess,
}) => {
  const { t, i18n } = useTranslation();
  const [title, setTitle] = useState(() => t('simplifyLive.schedule.defaultTitle'));
  const [description, setDescription] = useState('');
  const [timezone, setTimezone] = useState('Africa/Porto-Novo');
  const [scheduledDate, setScheduledDate] = useState(() =>
    getTodayDateInTimezone('Africa/Porto-Novo')
  );
  const [schedulingMethod, setSchedulingMethod] =
    useState<ConferenceSchedulingMethod>('end_time');
  const [startTime, setStartTime] = useState(() =>
    getDefaultStartTimeInTimezone('Africa/Porto-Novo')
  );
  const [endTime, setEndTime] = useState(() => {
    const start = getDefaultStartTimeInTimezone('Africa/Porto-Novo');
    return addMinutesToHhMm(start, 90) || '15:00';
  });
  const [durationMinutes, setDurationMinutes] = useState<number>(90);
  const [userLang, setUserLang] = useState(defaultUserLang);
  const [interlocutorLang, setInterlocutorLang] = useState(defaultInterlocutorLang);
  const [accessMode, setAccessMode] = useState<ConferenceAccessMode>('waiting_room');
  const [moderationMode, setModerationMode] = useState<MeetingModerationMode>('free');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const formatDurationLabel = (minutes: number): string => {
    const hrs = Math.floor(minutes / 60);
    const mins = minutes % 60;
    if (hrs === 0) return t('simplifyLive.schedule.durationMinutes', { minutes: mins });
    if (mins === 0) return t('simplifyLive.schedule.durationHours', { hours: hrs });
    return t('simplifyLive.schedule.durationHoursMinutes', {
      hours: hrs,
      minutes: String(mins).padStart(2, '0'),
    });
  };

  useEffect(() => {
    if (!isOpen) return;
    setTitle((prev) => (prev.trim() ? prev : t('simplifyLive.schedule.defaultTitle')));
    setUserLang(defaultUserLang);
    setInterlocutorLang(defaultInterlocutorLang);
    setFormError(null);
  }, [defaultInterlocutorLang, defaultUserLang, isOpen, t]);

  const computedSummary = useMemo(() => {
    if (schedulingMethod === 'end_time') {
      const diff = computeMinutesDiff(startTime, endTime);
      if (!diff) {
        return {
          valid: false,
          message: t('simplifyLive.ui.errorEndBeforeStart'),
          durationMinutes: 0,
          resolvedEndTime: endTime,
        };
      }
      const hrs = Math.floor(diff / 60);
      const mins = diff % 60;
      const durLabel =
        hrs === 0
          ? t('simplifyLive.schedule.durationMinutes', { minutes: mins })
          : mins === 0
            ? t('simplifyLive.schedule.durationHours', { hours: hrs })
            : t('simplifyLive.schedule.durationHoursMinutes', {
                hours: hrs,
                minutes: String(mins).padStart(2, '0'),
              });
      return {
        valid: diff >= 5 && diff <= 720,
        message:
          diff < 5 || diff > 720
            ? t('simplifyLive.ui.errorDurationRange')
            : t('simplifyLive.ui.computedDuration', { label: durLabel, minutes: diff }),
        durationMinutes: diff,
        resolvedEndTime: endTime,
      };
    }

    const safeDur = Number.isFinite(durationMinutes) ? Math.round(durationMinutes) : 0;
    const calcEnd = addMinutesToHhMm(startTime, safeDur);
    if (!calcEnd || safeDur < 5 || safeDur > 720) {
      return {
        valid: false,
        message: t('simplifyLive.ui.errorDurationRangeInput'),
        durationMinutes: safeDur,
        resolvedEndTime: '',
      };
    }
    return {
      valid: true,
      message: t('simplifyLive.ui.computedEndAuto', { time: calcEnd }),
      durationMinutes: safeDur,
      resolvedEndTime: calcEnd,
    };
  }, [durationMinutes, endTime, schedulingMethod, startTime, t]);

  if (!isOpen) return null;

  const handleMethodSwitch = (nextMethod: ConferenceSchedulingMethod) => {
    if (nextMethod === schedulingMethod) return;
    if (nextMethod === 'duration') {
      const diff = computeMinutesDiff(startTime, endTime);
      if (diff && diff >= 5 && diff <= 720) {
        setDurationMinutes(diff);
      }
    } else {
      const calcEnd = addMinutesToHhMm(startTime, durationMinutes);
      if (calcEnd) {
        setEndTime(calcEnd);
      }
    }
    setSchedulingMethod(nextMethod);
    setFormError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setFormError(t('simplifyLive.schedule.errorTitleRequired'));
      return;
    }
    if (!scheduledDate || !startTime) {
      setFormError(t('simplifyLive.schedule.errorDateRequired'));
      return;
    }
    if (!computedSummary.valid) {
      setFormError(computedSummary.message);
      return;
    }

    const normalizedTz =
      timezone === 'Africa/Cotonou' ? 'Africa/Porto-Novo' : timezone;

    setSubmitting(true);
    setFormError(null);
    const res = await onCreateConference({
      title: cleanTitle,
      description: description.trim(),
      scheduledDate,
      startTime,
      endTime:
        schedulingMethod === 'end_time'
          ? endTime
          : computedSummary.resolvedEndTime,
      durationMinutes: computedSummary.durationMinutes,
      schedulingMethod,
      timezone: normalizedTz,
      userLang,
      interlocutorLang,
      accessMode,
      moderationMode,
    });
    setSubmitting(false);

    if (!res.ok) {
      setFormError(res.error || t('simplifyLive.schedule.errorCreateFailed'));
      return;
    }
    onClose();
    onCreatedSuccess?.();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-3xl border border-slate-200 max-w-xl w-full p-5 shadow-xl max-h-[90dvh] overflow-y-auto space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
              📅 {t('simplifyLive.schedule.modalTitle')}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {t('simplifyLive.ui.scheduleSubtitle')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('simplifyLive.common.close')}
            className="w-8 h-8 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 font-bold text-xs cursor-pointer"
          >
            ✕
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5 text-xs">
          {/* Conference Title & Description */}
          <div>
            <label
              htmlFor="sl-conf-title"
              className="block font-bold text-slate-800 mb-1"
            >
              🏷️ {t('simplifyLive.schedule.titleLabel')}
            </label>
            <input
              id="sl-conf-title"
              type="text"
              required
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t('simplifyLive.schedule.titlePlaceholder')}
              className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white text-sm font-semibold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label
              htmlFor="sl-conf-desc"
              className="block font-bold text-slate-700 mb-1"
            >
              📝 {t('simplifyLive.schedule.descriptionLabel')}
            </label>
            <textarea
              id="sl-conf-desc"
              rows={2}
              maxLength={500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t('simplifyLive.schedule.descriptionPlaceholder')}
              className="w-full p-2.5 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white text-xs text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
            />
          </div>

          {/* Date & Timezone */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="sl-conf-date"
                className="block font-bold text-slate-800 mb-1"
              >
                📆 {t('simplifyLive.schedule.dateLabel')}
              </label>
              <input
                id="sl-conf-date"
                type="date"
                required
                value={scheduledDate}
                onChange={(e) => setScheduledDate(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-slate-50 text-xs font-bold text-slate-900 cursor-pointer"
              />
            </div>

            <div>
              <label
                htmlFor="sl-conf-tz"
                className="block font-bold text-slate-800 mb-1"
              >
                🌍 {t('simplifyLive.schedule.timezoneLabel')}
              </label>
              <select
                id="sl-conf-tz"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full h-10 px-2.5 rounded-xl border border-slate-300 bg-slate-50 text-xs font-bold text-slate-900 cursor-pointer"
              >
                {CONFERENCE_TIMEZONES.map((tz) => (
                  <option key={tz.value} value={tz.value}>
                    {tz.flag}{' '}
                    {tz.type === 'default'
                      ? t('simplifyLive.schedule.defaultTimezone', { tz: 'Africa/Porto-Novo (WAT, UTC+1)' })
                      : tz.type === 'utc'
                        ? t('simplifyLive.schedule.utcTimezone')
                        : tz.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Method A vs Method B Selector */}
          <div className="rounded-2xl border border-indigo-200/80 bg-indigo-50/40 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-extrabold text-indigo-950">
                🕒 {t('simplifyLive.ui.schedulingMethodTitle')}
              </span>
              <div className="inline-flex rounded-xl border border-indigo-200 bg-white p-0.5">
                <button
                  type="button"
                  onClick={() => handleMethodSwitch('end_time')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                    schedulingMethod === 'end_time'
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {t('simplifyLive.ui.methodEndTime')}
                </button>
                <button
                  type="button"
                  onClick={() => handleMethodSwitch('duration')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                    schedulingMethod === 'duration'
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {t('simplifyLive.ui.methodDuration')}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="sl-conf-start"
                  className="block font-bold text-slate-800 mb-1"
                >
                  ⏰ {t('simplifyLive.schedule.startTimeLabel')}
                </label>
                <input
                  id="sl-conf-start"
                  type="time"
                  required
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-sm font-bold text-slate-900"
                />
              </div>

              {schedulingMethod === 'end_time' ? (
                <div>
                  <label
                    htmlFor="sl-conf-end"
                    className="block font-bold text-slate-800 mb-1"
                  >
                    🏁 {t('simplifyLive.ui.endTimeLabel')}
                  </label>
                  <input
                    id="sl-conf-end"
                    type="time"
                    required
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-sm font-bold text-slate-900"
                  />
                </div>
              ) : (
                <div>
                  <label
                    htmlFor="sl-conf-duration"
                    className="block font-bold text-slate-800 mb-1"
                  >
                    ⏱️ {t('simplifyLive.ui.durationMinutesLabel')}
                  </label>
                  <input
                    id="sl-conf-duration"
                    type="number"
                    min={5}
                    max={720}
                    step={5}
                    required
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(Number(e.target.value))}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-sm font-bold text-slate-900"
                  />
                </div>
              )}
            </div>

            {schedulingMethod === 'duration' && (
              <div className="flex flex-wrap items-center gap-1.5">
                {DURATION_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setDurationMinutes(preset)}
                    className={`px-2 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${
                      durationMinutes === preset
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {formatDurationLabel(preset)}
                  </button>
                ))}
              </div>
            )}

            <div
              className={`rounded-xl px-3 py-2 text-xs font-bold border ${
                computedSummary.valid
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              {computedSummary.valid ? '✅ ' : '⚠️ '}
              {computedSummary.message}
            </div>
          </div>

          {/* Languages */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="sl-conf-org-lang"
                className="block font-bold text-slate-800 mb-1"
              >
                👑 {t('simplifyLive.schedule.hostLangLabel')}
              </label>
              <select
                id="sl-conf-org-lang"
                value={userLang}
                onChange={(e) => setUserLang(e.target.value)}
                className="w-full h-10 px-2.5 rounded-xl border border-slate-300 bg-slate-50 text-xs font-bold text-slate-900 cursor-pointer"
              >
                {(asrLanguages.length === 0
                  ? [{ code: userLang, flag: '🌐' }]
                  : asrLanguages
                ).map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.flag} {getLanguageDisplayName(lang.code, i18n.language)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="sl-conf-part-lang"
                className="block font-bold text-slate-800 mb-1"
              >
                🤝 {t('simplifyLive.schedule.targetLangLabel')}
              </label>
              <select
                id="sl-conf-part-lang"
                value={interlocutorLang}
                onChange={(e) => setInterlocutorLang(e.target.value)}
                className="w-full h-10 px-2.5 rounded-xl border border-slate-300 bg-slate-50 text-xs font-bold text-slate-900 cursor-pointer"
              >
                {(asrLanguages.length === 0
                  ? [{ code: interlocutorLang, flag: '🌐' }]
                  : asrLanguages
                ).map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.flag} {getLanguageDisplayName(lang.code, i18n.language)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Access & Moderation Parameters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 space-y-1.5">
              <div className="font-bold text-slate-800">🚪 {t('simplifyLive.schedule.accessSecurityTitle')}</div>
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="sl-conf-access"
                  checked={accessMode === 'waiting_room'}
                  onChange={() => setAccessMode('waiting_room')}
                  className="mt-0.5 text-indigo-600"
                />
                <span>
                  <strong className="block text-slate-900">🛡️ {t('simplifyLive.ui.accessWaitingRoomShort')}</strong>
                  <span className="text-[11px] text-slate-500">
                    {t('simplifyLive.schedule.accessWaitingRoomDesc')}
                  </span>
                </span>
              </label>
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="sl-conf-access"
                  checked={accessMode === 'free'}
                  onChange={() => setAccessMode('free')}
                  className="mt-0.5 text-indigo-600"
                />
                <span>
                  <strong className="block text-slate-900">🌐 {t('simplifyLive.ui.accessFreeLabel')}</strong>
                  <span className="text-[11px] text-slate-500">
                    {t('simplifyLive.schedule.accessOpenDesc')}
                  </span>
                </span>
              </label>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 space-y-1.5">
              <div className="font-bold text-slate-800">🎤 {t('simplifyLive.ui.micControlTitle')}</div>
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="sl-conf-mod"
                  checked={moderationMode === 'free'}
                  onChange={() => setModerationMode('free')}
                  className="mt-0.5 text-indigo-600"
                />
                <span>
                  <strong className="block text-slate-900">💬 {t('simplifyLive.ui.freeSpeechLabel')}</strong>
                  <span className="text-[11px] text-slate-500">
                    {t('simplifyLive.ui.freeSpeechDesc')}
                  </span>
                </span>
              </label>
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="sl-conf-mod"
                  checked={moderationMode === 'moderated'}
                  onChange={() => setModerationMode('moderated')}
                  className="mt-0.5 text-indigo-600"
                />
                <span>
                  <strong className="block text-slate-900">✋ {t('simplifyLive.ui.moderatedSpeechLabel')}</strong>
                  <span className="text-[11px] text-slate-500">
                    {t('simplifyLive.ui.moderatedSpeechDesc')}
                  </span>
                </span>
              </label>
            </div>
          </div>

          {formError && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-800">
              ⚠️ {formError}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold cursor-pointer"
            >
              {t('simplifyLive.schedule.cancel')}
            </button>
            <button
              type="submit"
              disabled={submitting || !computedSummary.valid}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-extrabold cursor-pointer shadow-xs"
            >
              {submitting
                ? `⏳ ${t('simplifyLive.schedule.submitting')}`
                : `📅 ${t('simplifyLive.ui.submitCreateLink')}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
