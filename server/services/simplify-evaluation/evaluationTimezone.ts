/**
 * Simplify Évaluation — Server-Authoritative IANA Timezone & Schedule Utility
 *
 * Uses built-in `Intl.DateTimeFormat` for DST-safe wall-clock <-> UTC epoch conversion,
 * defaulting strictly to "Africa/Porto-Novo" while supporting any valid IANA timezone.
 */

import type { EvaluationStatus, EvaluationTimingMode } from '../../../src/modules/simplify-evaluation/types/evaluationTypes.ts';

export const DEFAULT_EVALUATION_TIMEZONE = 'Africa/Porto-Novo';

export function isValidIanaTimezone(tz: string): boolean {
  if (!tz || typeof tz !== 'string') return false;
  try {
    new Intl.DateTimeFormat('fr-FR', { timeZone: tz.trim() });
    return true;
  } catch {
    return false;
  }
}

export function normalizeEvaluationTimezone(tz?: string | null): string {
  const clean = typeof tz === 'string' ? tz.trim() : '';
  if (clean && isValidIanaTimezone(clean)) return clean;
  return DEFAULT_EVALUATION_TIMEZONE;
}

function getTimezoneOffsetMs(utcMs: number, timeZone: string): number {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const parts = fmt.formatToParts(new Date(utcMs));
  const map: Record<string, number> = {};
  for (const p of parts) {
    if (p.type !== 'literal') {
      map[p.type] = Number(p.value);
    }
  }
  const hour = map.hour === 24 ? 0 : map.hour;
  const localAsUtc = Date.UTC(
    map.year,
    (map.month || 1) - 1,
    map.day || 1,
    hour || 0,
    map.minute || 0,
    map.second || 0,
    0
  );
  return localAsUtc - utcMs;
}

export function zonedDateTimeToUtcMs(
  dateStr: string,
  timeStr: string,
  timeZone: string
): number | null {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateStr || '').trim());
  const timeMatch = /^(\d{1,2}):(\d{2})$/.exec((timeStr || '').trim());
  if (!dateMatch || !timeMatch) return null;

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);

  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    return null;
  }

  const tz = normalizeEvaluationTimezone(timeZone);
  const guessUtc = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  const offset1 = getTimezoneOffsetMs(guessUtc, tz);
  const pass1 = guessUtc - offset1;
  const offset2 = getTimezoneOffsetMs(pass1, tz);
  return guessUtc - offset2;
}

export function formatTimeInTimezone(utcMs: number, timeZone: string): string {
  const tz = normalizeEvaluationTimezone(timeZone);
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    hourCycle: 'h23',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(utcMs));
}

export function formatFrenchEvaluationDateAndHour(utcMs: number, timeZone: string): {
  dateLabel: string;
  hourLabel: string;
  fullLabel: string;
} {
  const tz = normalizeEvaluationTimezone(timeZone);
  const dateLabel = new Intl.DateTimeFormat('fr-FR', {
    timeZone: tz,
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(utcMs));

  const timeParts = new Intl.DateTimeFormat('fr-FR', {
    timeZone: tz,
    hourCycle: 'h23',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(new Date(utcMs));

  let hh = '00';
  let mm = '00';
  for (const p of timeParts) {
    if (p.type === 'hour') hh = p.value;
    if (p.type === 'minute') mm = p.value;
  }
  const hourNum = Number(hh);
  const hourLabel = `${Number.isFinite(hourNum) ? hourNum : hh} h ${mm}`;
  return {
    dateLabel,
    hourLabel,
    fullLabel: `${dateLabel} à ${hourLabel}`,
  };
}

/**
 * Exact wording required by Section 10:
 * « Cette évaluation n'est pas encore ouverte. Elle débutera le [date] à [heure]. »
 */
export function buildEvaluationNotOpenMessage(utcMs: number, timeZone: string): string {
  const { dateLabel, hourLabel } = formatFrenchEvaluationDateAndHour(utcMs, timeZone);
  return `Cette évaluation n'est pas encore ouverte. Elle débutera le ${dateLabel} à ${hourLabel}.`;
}

export const EVALUATION_CLOSED_MESSAGE =
  "Cette évaluation est maintenant terminée et fermée aux nouvelles participations.";

export interface ResolvedEvaluationSchedule {
  ok: boolean;
  error?: string;
  timezone: string;
  timingMode: EvaluationTimingMode;
  scheduledDate: string | null;
  startTime: string | null;
  endTime: string | null;
  durationMinutes: number;
  scheduledStartAt: Date | null;
  scheduledEndAt: Date | null;
}

export function resolveEvaluationSchedule(input: {
  timezone?: string | null;
  timingMode?: EvaluationTimingMode;
  scheduledDate?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  durationMinutes?: number;
}): ResolvedEvaluationSchedule {
  const timezone = normalizeEvaluationTimezone(input.timezone);
  const timingMode: EvaluationTimingMode =
    input.timingMode === 'common_end' ? 'common_end' : 'individual_duration';

  const rawDuration = Number(input.durationMinutes ?? 60);
  const durationMinutes =
    Number.isFinite(rawDuration) && rawDuration >= 1 && rawDuration <= 1440
      ? Math.round(rawDuration)
      : 60;

  const scheduledDate = (input.scheduledDate || '').trim() || null;
  const startTime = (input.startTime || '').trim() || null;
  const endTime = (input.endTime || '').trim() || null;

  if (!scheduledDate && !startTime) {
    return {
      ok: true,
      timezone,
      timingMode,
      scheduledDate: null,
      startTime: null,
      endTime: null,
      durationMinutes,
      scheduledStartAt: null,
      scheduledEndAt: null,
    };
  }

  if (!scheduledDate || !startTime) {
    return {
      ok: false,
      error: "Veuillez renseigner à la fois la date et l'heure de début de l'évaluation.",
      timezone,
      timingMode,
      scheduledDate,
      startTime,
      endTime,
      durationMinutes,
      scheduledStartAt: null,
      scheduledEndAt: null,
    };
  }

  const startMs = zonedDateTimeToUtcMs(scheduledDate, startTime, timezone);
  if (!startMs) {
    return {
      ok: false,
      error: "Date (AAAA-MM-JJ) ou heure de début (HH:MM) invalide.",
      timezone,
      timingMode,
      scheduledDate,
      startTime,
      endTime,
      durationMinutes,
      scheduledStartAt: null,
      scheduledEndAt: null,
    };
  }

  let endMs: number | null = null;
  let resolvedEndTime = endTime;
  let resolvedDuration = durationMinutes;

  if (endTime) {
    endMs = zonedDateTimeToUtcMs(scheduledDate, endTime, timezone);
    if (!endMs) {
      return {
        ok: false,
        error: "Heure de fin invalide (format attendu HH:MM).",
        timezone,
        timingMode,
        scheduledDate,
        startTime,
        endTime,
        durationMinutes,
        scheduledStartAt: new Date(startMs),
        scheduledEndAt: null,
      };
    }
    if (endMs <= startMs) {
      return {
        ok: false,
        error: "L'heure de fin doit être strictement postérieure à l'heure de début.",
        timezone,
        timingMode,
        scheduledDate,
        startTime,
        endTime,
        durationMinutes,
        scheduledStartAt: new Date(startMs),
        scheduledEndAt: null,
      };
    }
    if (timingMode === 'common_end') {
      resolvedDuration = Math.max(1, Math.round((endMs - startMs) / 60_000));
    }
  } else if (timingMode === 'common_end') {
    endMs = startMs + durationMinutes * 60_000;
    resolvedEndTime = formatTimeInTimezone(endMs, timezone);
  } else {
    // individual_duration without explicit access window closing time:
    // default window closes at startMs + max(durationMinutes * 2, durationMinutes + 180 min) or remains explicit if user sets endTime
    endMs = startMs + durationMinutes * 60_000;
    resolvedEndTime = formatTimeInTimezone(endMs, timezone);
  }

  return {
    ok: true,
    timezone,
    timingMode,
    scheduledDate,
    startTime,
    endTime: resolvedEndTime,
    durationMinutes: resolvedDuration,
    scheduledStartAt: new Date(startMs),
    scheduledEndAt: endMs ? new Date(endMs) : null,
  };
}

/**
 * Computes effective runtime status dynamically from DB status + server UTC timestamps.
 */
export function computeEffectiveEvaluationStatus(params: {
  storedStatus: string;
  scheduledStartAt: Date | string | null;
  scheduledEndAt: Date | string | null;
  nowMs?: number;
}): EvaluationStatus {
  const stored = (params.storedStatus || 'draft') as EvaluationStatus;
  if (stored === 'draft' || stored === 'archived') return stored;

  const now = params.nowMs ?? Date.now();
  const startMs = params.scheduledStartAt ? new Date(params.scheduledStartAt).getTime() : null;
  const endMs = params.scheduledEndAt ? new Date(params.scheduledEndAt).getTime() : null;

  if (stored === 'closed') return 'closed';
  if (endMs && now >= endMs) return 'closed';
  if (startMs && now < startMs) return 'scheduled';
  if (stored === 'scheduled' && (!startMs || now >= startMs)) return 'open';
  return stored;
}
