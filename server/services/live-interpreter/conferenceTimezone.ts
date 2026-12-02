/**
 * Simplify Live — Server-Authoritative IANA Timezone & Schedule Utility
 *
 * Uses built-in `Intl.DateTimeFormat` for accurate wall-clock <-> UTC epoch conversion
 * (defaults to "Africa/Porto-Novo", supporting any valid international IANA timezone).
 */

import type { ConferenceSchedulingMethod } from '../../../src/modules/simplify-live/types/liveTypes.ts';

export const DEFAULT_CONFERENCE_TIMEZONE = 'Africa/Porto-Novo';

export function isValidIanaTimezone(tz: string): boolean {
  if (!tz || typeof tz !== 'string') return false;
  try {
    new Intl.DateTimeFormat('fr-FR', { timeZone: tz.trim() });
    return true;
  } catch {
    return false;
  }
}

export function normalizeTimezone(tz?: string): string {
  const clean = typeof tz === 'string' ? tz.trim() : '';
  if (clean && isValidIanaTimezone(clean)) return clean;
  return DEFAULT_CONFERENCE_TIMEZONE;
}

/**
 * Returns (local wall-clock interpreted as UTC - real UTC) in milliseconds for `utcMs` in `timeZone`.
 */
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

/**
 * Converts a wall-clock date (`YYYY-MM-DD`) and time (`HH:MM`) in `timeZone` to UTC epoch ms.
 */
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

  const tz = normalizeTimezone(timeZone);
  const guessUtc = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  // Two-pass convergence handles DST transitions cleanly
  const offset1 = getTimezoneOffsetMs(guessUtc, tz);
  const pass1 = guessUtc - offset1;
  const offset2 = getTimezoneOffsetMs(pass1, tz);
  return guessUtc - offset2;
}

export function formatTimeInTimezone(utcMs: number, timeZone: string): string {
  const tz = normalizeTimezone(timeZone);
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    hourCycle: 'h23',
    hour: '2-digit',
    minute: '2-digit',
  });
  return fmt.format(new Date(utcMs));
}

export function formatDateYmdInTimezone(utcMs: number, timeZone: string): string {
  const tz = normalizeTimezone(timeZone);
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return fmt.format(new Date(utcMs));
}

/**
 * Formats e.g. "15 novembre à 13 h 30" in French in the conference's configured timezone.
 */
export function formatFrenchDateAndHour(utcMs: number, timeZone: string): {
  dateLabel: string;
  hourLabel: string;
  fullLabel: string;
} {
  const tz = normalizeTimezone(timeZone);
  const dateLabel = new Intl.DateTimeFormat('fr-FR', {
    timeZone: tz,
    day: 'numeric',
    month: 'long',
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

export function buildScheduledNotOpenMessage(utcMs: number, timeZone: string): string {
  const { dateLabel, hourLabel } = formatFrenchDateAndHour(utcMs, timeZone);
  return `Cette conférence n'est pas encore ouverte. Elle débutera le ${dateLabel} à ${hourLabel}. Merci de revenir à l'heure prévue.`;
}

export const CONFERENCE_ENDED_EXPIRED_MESSAGE =
  "Cette conférence est terminée. Le lien d'accès a expiré. Merci de contacter l'organisateur pour obtenir un nouveau lien si nécessaire.";

export interface ResolvedScheduleResult {
  ok: boolean;
  error?: string;
  timezone: string;
  schedulingMethod: ConferenceSchedulingMethod;
  scheduledDate: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  scheduledStartAt: number;
  scheduledEndAt: number;
}

/**
 * Validates and resolves Method A (start + end) or Method B (start + duration) consistently.
 * Rejects contradictory or invalid intervals.
 */
export function resolveConferenceScheduleInput(input: {
  scheduledDate: string;
  startTime: string;
  endTime?: string;
  durationMinutes?: number;
  schedulingMethod?: ConferenceSchedulingMethod;
  timezone?: string;
}): ResolvedScheduleResult {
  const timezone = normalizeTimezone(input.timezone);
  const scheduledDate = (input.scheduledDate || '').trim();
  const startTime = (input.startTime || '').trim();
  const method: ConferenceSchedulingMethod =
    input.schedulingMethod === 'duration' ? 'duration' : 'end_time';

  const startMs = zonedDateTimeToUtcMs(scheduledDate, startTime, timezone);
  if (!startMs) {
    return {
      ok: false,
      error: 'Veuillez saisir une date (AAAA-MM-JJ) et une heure de début valides.',
      timezone,
      schedulingMethod: method,
      scheduledDate,
      startTime,
      endTime: '',
      durationMinutes: 0,
      scheduledStartAt: 0,
      scheduledEndAt: 0,
    };
  }

  if (method === 'duration') {
    const rawDur = Number(input.durationMinutes);
    if (!Number.isFinite(rawDur) || rawDur < 5 || rawDur > 720) {
      return {
        ok: false,
        error: 'La durée de la conférence doit être comprise entre 5 et 720 minutes (12 h).',
        timezone,
        schedulingMethod: method,
        scheduledDate,
        startTime,
        endTime: '',
        durationMinutes: 0,
        scheduledStartAt: startMs,
        scheduledEndAt: 0,
      };
    }
    const durationMinutes = Math.round(rawDur);
    const endMs = startMs + durationMinutes * 60_000;
    const computedEndTime = formatTimeInTimezone(endMs, timezone);
    return {
      ok: true,
      timezone,
      schedulingMethod: 'duration',
      scheduledDate,
      startTime,
      endTime: computedEndTime,
      durationMinutes,
      scheduledStartAt: startMs,
      scheduledEndAt: endMs,
    };
  }

  // Method A: startTime + endTime -> compute durationMinutes cleanly
  const rawEndTime = (input.endTime || '').trim();
  let endMs = zonedDateTimeToUtcMs(scheduledDate, rawEndTime, timezone);
  if (!endMs) {
    return {
      ok: false,
      error: "Veuillez saisir une heure de fin valide (format HH:MM).",
      timezone,
      schedulingMethod: 'end_time',
      scheduledDate,
      startTime,
      endTime: rawEndTime,
      durationMinutes: 0,
      scheduledStartAt: startMs,
      scheduledEndAt: 0,
    };
  }

  if (endMs <= startMs) {
    return {
      ok: false,
      error: "L'heure de fin doit être strictement postérieure à l'heure de début.",
      timezone,
      schedulingMethod: 'end_time',
      scheduledDate,
      startTime,
      endTime: rawEndTime,
      durationMinutes: 0,
      scheduledStartAt: startMs,
      scheduledEndAt: endMs,
    };
  }

  const durationMinutes = Math.round((endMs - startMs) / 60_000);
  if (durationMinutes < 5 || durationMinutes > 720) {
    return {
      ok: false,
      error: 'La durée calculée entre le début et la fin doit être comprise entre 5 min et 12 h.',
      timezone,
      schedulingMethod: 'end_time',
      scheduledDate,
      startTime,
      endTime: rawEndTime,
      durationMinutes,
      scheduledStartAt: startMs,
      scheduledEndAt: endMs,
    };
  }

  return {
    ok: true,
    timezone,
    schedulingMethod: 'end_time',
    scheduledDate,
    startTime,
    endTime: formatTimeInTimezone(endMs, timezone),
    durationMinutes,
    scheduledStartAt: startMs,
    scheduledEndAt: endMs,
  };
}
