/**
 * Simplify Live — Shared Conference Info Strip & Live Warning Banner (Phase 4 & 7)
 *
 * Compact status strip visible to Host and Admitted Participants:
 * - Conference title, organizer, schedule + timezone
 * - Server-synchronized countdown (to start when SCHEDULED, remaining when OPEN/LIVE)
 * - Status badge (SCHEDULED | OPEN | LIVE | ENDED | CANCELLED)
 * - Waiting-room indicator & continuous speech memory indicator
 * - Automatic 15m / 5m / 1m pre-end warning banner with quick host extend buttons
 */

import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getConferenceStatusLabel } from '../utils/liveI18n';
import type { ConferenceMetadata, ConferenceStatus } from '../types/liveTypes';

interface ConferenceInfoStripProps {
  conference: ConferenceMetadata | null;
  serverClockOffsetMs: number;
  conferenceWarning?: { minutesRemaining: number; message: string } | null;
  isModerator?: boolean;
  waitingCount?: number;
  pendingMemoryWordCount?: number;
  onDismissWarning?: () => void;
  onQuickExtend?: (addMinutes: number) => void;
  onOpenRoomPanel?: () => void;
}

const STATUS_BADGE: Record<
  ConferenceStatus,
  { emoji: string; styleClass: string }
> = {
  SCHEDULED: {
    emoji: '📅',
    styleClass: 'bg-amber-100 text-amber-900 border-amber-300',
  },
  OPEN: {
    emoji: '🟢',
    styleClass: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  },
  LIVE: {
    emoji: '🔴',
    styleClass: 'bg-rose-100 text-rose-900 border-rose-300',
  },
  ENDED: {
    emoji: '⏹️',
    styleClass: 'bg-slate-200 text-slate-800 border-slate-300',
  },
  CANCELLED: {
    emoji: '🚫',
    styleClass: 'bg-rose-100 text-rose-900 border-rose-300',
  },
};

export function formatCountdownHms(diffMs: number): string {
  const totalSec = Math.max(0, Math.floor(diffMs / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(
      secs
    ).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const ConferenceInfoStrip: React.FC<ConferenceInfoStripProps> = ({
  conference,
  serverClockOffsetMs,
  conferenceWarning,
  isModerator = false,
  waitingCount = 0,
  pendingMemoryWordCount = 0,
  onDismissWarning,
  onQuickExtend,
  onOpenRoomPanel,
}) => {
  const { t, i18n } = useTranslation();
  const [serverNowMs, setServerNowMs] = useState(() => Date.now() + serverClockOffsetMs);

  useEffect(() => {
    setServerNowMs(Date.now() + serverClockOffsetMs);
    const id = setInterval(() => {
      setServerNowMs(Date.now() + serverClockOffsetMs);
    }, 1000);
    return () => clearInterval(id);
  }, [serverClockOffsetMs]);

  if (!conference) return null;

  const badge = STATUS_BADGE[conference.status] || STATUS_BADGE.OPEN;
  const statusLabel = getConferenceStatusLabel(conference.status, t, i18n.language);
  const remainingToStartMs =
    conference.status === 'SCHEDULED' && conference.scheduledStartAt
      ? Math.max(0, conference.scheduledStartAt - serverNowMs)
      : null;
  const remainingToEndMs =
    (conference.status === 'OPEN' || conference.status === 'LIVE') &&
    conference.scheduledEndAt
      ? Math.max(0, conference.scheduledEndAt - serverNowMs)
      : null;

  const effectiveWaiting = Math.max(waitingCount, conference.waitingCount || 0);
  const isLowRemaining =
    remainingToEndMs !== null && remainingToEndMs <= 5 * 60_000;
  const isWarningRemaining =
    remainingToEndMs !== null && remainingToEndMs <= 15 * 60_000;

  return (
    <div className="space-y-1.5">
      <div className="rounded-2xl border border-slate-200 bg-white px-3.5 py-2 shadow-2xs flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span
            className={`px-2 py-0.5 rounded-lg border text-[10px] font-extrabold shrink-0 ${badge.styleClass}`}
          >
            {badge.emoji} {statusLabel}
          </span>

          <span
            className="font-extrabold text-slate-900 truncate max-w-[240px] sm:max-w-[340px]"
            title={conference.description || conference.title}
          >
            {conference.title}
          </span>

          <span className="text-[11px] text-slate-500 hidden sm:inline">
            👑 {conference.organizerName}
          </span>

          {conference.isScheduled && conference.startTime && conference.endTime && (
            <span className="text-[11px] font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md">
              🕒 <span dir="ltr">{conference.startTime}–{conference.endTime}</span> · {conference.timezone}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {remainingToStartMs !== null && (
            <span className="px-2 py-0.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 font-extrabold tabular-nums text-[11px]">
              ⏳ {t('simplifyLive.infoStrip.opensIn')} <span dir="ltr">{formatCountdownHms(remainingToStartMs)}</span>
            </span>
          )}

          {remainingToEndMs !== null && (
            <span
              title={t('simplifyLive.infoStrip.countdownTooltip')}
              className={`px-2 py-0.5 rounded-lg border font-extrabold tabular-nums text-[11px] ${
                isLowRemaining
                  ? 'bg-rose-50 border-rose-300 text-rose-800'
                  : isWarningRemaining
                    ? 'bg-amber-50 border-amber-300 text-amber-900'
                    : 'bg-slate-50 border-slate-200 text-slate-700'
              }`}
            >
              ⏱️ <span dir="ltr">{formatCountdownHms(remainingToEndMs)}</span>
            </span>
          )}

          <span className="px-2 py-0.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-700 font-bold text-[11px]">
            {conference.accessMode === 'waiting_room'
              ? `🛡️ ${t('simplifyLive.infoStrip.waiting')}`
              : `🌐 ${t('simplifyLive.infoStrip.freeMode')}`}
          </span>

          {isModerator && effectiveWaiting > 0 && onOpenRoomPanel && (
            <button
              type="button"
              onClick={onOpenRoomPanel}
              title={t('simplifyLive.infoStrip.waitingRoomTooltip')}
              className="px-2.5 py-0.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-[11px] cursor-pointer animate-pulse"
            >
              🛎️ {t('simplifyLive.infoStrip.waitingCount', { count: effectiveWaiting })}
            </button>
          )}

          {pendingMemoryWordCount > 0 && (
            <span
              className="px-2 py-0.5 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-800 font-bold text-[11px] tabular-nums"
              title={t('simplifyLive.infoStrip.bufferedWordsTooltip')}
            >
              🧠 {t('simplifyLive.infoStrip.bufferedWords', { count: pendingMemoryWordCount })}
            </span>
          )}
        </div>
      </div>

      {/* Automatic 15m / 5m / 1m Pre-End Warning Banner */}
      {conferenceWarning && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs text-amber-950 font-bold flex flex-wrap items-center justify-between gap-2 shadow-2xs">
          <span>⚠️ {conferenceWarning.message}</span>
          <div className="flex flex-wrap items-center gap-1.5">
            {isModerator && onQuickExtend && (
              <>
                <button
                  type="button"
                  onClick={() => onQuickExtend(15)}
                  className="px-2.5 py-1 rounded-lg bg-amber-900 hover:bg-amber-950 text-white text-[11px] font-extrabold cursor-pointer"
                >
                  ➕ {t('simplifyLive.participants.extend15Button')}
                </button>
                <button
                  type="button"
                  onClick={() => onQuickExtend(30)}
                  className="px-2.5 py-1 rounded-lg bg-white border border-amber-400 hover:bg-amber-100 text-amber-950 text-[11px] font-extrabold cursor-pointer"
                >
                  ➕ {t('simplifyLive.participants.extend30Button')}
                </button>
              </>
            )}
            {onDismissWarning && (
              <button
                type="button"
                onClick={onDismissWarning}
                aria-label={t('simplifyLive.ui.closeAlertAria')}
                className="px-2 py-1 rounded-lg text-amber-800 hover:bg-amber-100 text-[11px] cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
