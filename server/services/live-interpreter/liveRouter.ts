/**
 * Simplify Live — Express API Router (/api/live-interpreter)
 *
 * Completely isolated from /api/translation/* so existing Document Translator
 * behavior remains untouched.
 *
 * Security & Strict INTERNAL enforcement:
 * - Verifies active session/guest tokens (X-Live-Session-Id + X-Live-Guest-Token) or Bearer auth
 *   before dispatching /asr, /translate, /tts, /tts-stream.
 * - Enforces sliding-window rate limits, audio size & audio duration bounds.
 * - Sanitizes all HTTP error details so secrets and audio/transcript content never leak.
 * - When strict INTERNAL mode is active (X-Simplify-Strict-Internal: true / strictInternal=true),
 *   forbids fallback to Node ONNX or browser speechSynthesis and returns explicit codes:
 *   ASR_ENGINE_UNAVAILABLE, MT_ENGINE_UNAVAILABLE, TTS_ENGINE_UNAVAILABLE.
 */

import { Router, type Request, type Response } from 'express';
import multer from 'multer';
import {
  getApprovedLiveComponents,
  getExcludedLiveComponents,
  getLanguagePairReadiness,
} from './modelRegistry.ts';
import {
  LiveInferenceError,
  getEffectiveLanguageMatrix,
  getInferenceHealth,
  runInternalAsr,
  runInternalTranslate,
  runInternalTts,
  sanitizeInternalDetail,
} from './internalInferenceClient.ts';
import { translateSingleServerDetailed } from './liveServerMt.ts';
import { synthesizePhoneticLiveSpeechBuffer } from '../voice/voiceLibraryService.ts';
import { isAfricanNativeTtsLang } from '../voice/africanNativeTtsService.ts';
import {
  broadcastToLiveSessionRoom,
  configureLiveSocketTokenVerifier,
  emitToLiveNamespaceRoom,
  enrichEntryWithRoomTranslations,
  getLiveConnectedSocketCount,
  liveSessionStore,
  sanitizeConferenceMetadata,
  sanitizePublicSession,
  type LiveRoomTurnPhase,
  type LiveSpeakerRole,
  type ModeratorActionPayload,
} from './liveSocketGateway.ts';
import {
  MEETING_COLLABORATOR_PERMISSIONS,
  deleteOrganizerMeetingFromDb,
  ensureLiveMeetingsDatabaseInitialized,
  getOrganizerMeetingDetail,
  listOrganizerMeetings,
  sanitizeMeetingPermissions,
} from './meetingPersistenceStore.ts';
import {
  CONFERENCE_ENDED_EXPIRED_MESSAGE,
  buildScheduledNotOpenMessage,
  resolveConferenceScheduleInput,
  zonedDateTimeToUtcMs,
} from './conferenceTimezone.ts';
import type {
  ConferenceAccessMode,
  ConferenceSchedulingMethod,
  LiveSubtitleEntry,
  MeetingCollaboratorPermission,
  MeetingModerationMode,
  ParticipantMicState,
} from '../../../src/modules/simplify-live/types/liveTypes.ts';

const MAX_AUDIO_BYTES = Math.max(
  65536,
  Number(process.env.SIMPLIFY_LIVE_MAX_AUDIO_BYTES || 10 * 1024 * 1024)
);
const MAX_AUDIO_SECONDS = Math.max(
  5,
  Number(process.env.SIMPLIFY_LIVE_MAX_AUDIO_SECONDS || 45)
);
const RATE_LIMIT_PER_MIN = Math.max(
  10,
  Number(process.env.SIMPLIFY_LIVE_RATE_LIMIT_PER_MIN || 180)
);

const liveAudioUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_AUDIO_BYTES,
  },
});

const TTS_AUDIO_CACHE_MAX = 300;
const ttsAudioCache = new Map<string, Buffer>();

export type LiveInferenceTokenVerifier = (
  token: string
) => Promise<{ uid: string; email: string; userId?: number | null } | null>;

let externalTokenVerifier: LiveInferenceTokenVerifier | null = null;

export function configureLiveInferenceAuthVerifier(
  verifier: LiveInferenceTokenVerifier | null
): void {
  externalTokenVerifier = verifier;
  if (verifier) {
    configureLiveSocketTokenVerifier(verifier);
  }
}

async function extractVerifiedLiveUser(
  req: Request
): Promise<{ uid: string; email: string; userId?: number | null } | null> {
  if (!externalTokenVerifier) return null;
  const authHeader =
    typeof req.headers.authorization === 'string' ? req.headers.authorization.trim() : '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token || token === 'null' || token === 'undefined') return null;
  try {
    return await externalTokenVerifier(token);
  } catch {
    return null;
  }
}

function broadcastRoomPresenceUpdate(sessionId: string) {
  const latest = liveSessionStore.getSession(sessionId);
  if (!latest) return;
  liveSessionStore.syncAllParticipantPermissions(latest);
  const waitingList = Object.values(latest.waitingParticipants || {}).sort(
    (a, b) => a.requestedAt - b.requestedAt
  );
  broadcastToLiveSessionRoom(latest.sessionId, 'live:presence', {
    sessionId: latest.sessionId,
    conference: sanitizeConferenceMetadata(latest),
    participantCount: latest.participantCount,
    participants: Object.values(latest.participants),
    collaborators: Object.values(latest.collaborators || {}).filter((c) => c.status === 'active'),
    raiseHandQueue: latest.raiseHandQueue,
    moderationMode: latest.moderationMode,
    entriesLocked: Boolean(latest.entriesLocked),
    speakRequestsEnabled: latest.speakRequestsEnabled !== false,
    allMicsMuted: Boolean(latest.allMicsMuted),
    floorHolderId: latest.floorHolderId,
    activeSpeakerIds: latest.activeSpeakerIds,
  });
  emitToLiveNamespaceRoom(`host:${latest.sessionId}`, 'live:waiting-room-updated', {
    sessionId: latest.sessionId,
    waitingParticipants: waitingList,
    conference: sanitizeConferenceMetadata(latest),
  });
}

const rateBuckets = new Map<string, number[]>();

function checkSlidingWindowRateLimit(
  key: string,
  limit = RATE_LIMIT_PER_MIN,
  windowMs = 60_000
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const cutoff = now - windowMs;
  const existing = (rateBuckets.get(key) || []).filter((ts) => ts > cutoff);
  if (existing.length >= limit) {
    const oldest = existing[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    rateBuckets.set(key, existing);
    return { allowed: false, retryAfterSec };
  }
  existing.push(now);
  rateBuckets.set(key, existing);
  if (rateBuckets.size > 5000) {
    for (const [k, stamps] of rateBuckets.entries()) {
      if (stamps.length === 0 || stamps[stamps.length - 1] <= cutoff) {
        rateBuckets.delete(k);
      }
    }
  }
  return { allowed: true, retryAfterSec: 0 };
}

function isInferenceAuthRequired(): boolean {
  return (process.env.SIMPLIFY_LIVE_REQUIRE_INFERENCE_AUTH || 'true').toLowerCase() !== 'false';
}

function isStrictInternalRequest(req: Request): boolean {
  const headerFlag = String(req.headers['x-simplify-strict-internal'] || '')
    .trim()
    .toLowerCase();
  const queryFlag =
    typeof req.query.strictInternal === 'string'
      ? req.query.strictInternal.trim().toLowerCase()
      : '';
  const bodyFlag = req.body?.strictInternal === true || req.body?.strictInternal === 'true';
  return headerFlag === 'true' || queryFlag === 'true' || bodyFlag;
}

interface VerifiedInferenceIdentity {
  ok: boolean;
  rateKey: string;
  sessionId?: string;
}

async function verifyLiveInferenceAccess(
  req: Request,
  res: Response
): Promise<VerifiedInferenceIdentity | null> {
  const sessionIdHeader =
    typeof req.headers['x-live-session-id'] === 'string'
      ? req.headers['x-live-session-id'].trim()
      : '';
  const guestTokenHeader =
    typeof req.headers['x-live-guest-token'] === 'string'
      ? req.headers['x-live-guest-token'].trim()
      : '';

  const sessionId =
    sessionIdHeader ||
    (typeof req.query.sessionId === 'string' ? req.query.sessionId.trim() : '') ||
    (typeof req.body?.sessionId === 'string' ? req.body.sessionId.trim() : '');

  const guestToken =
    guestTokenHeader ||
    (typeof req.query.guestToken === 'string' ? req.query.guestToken.trim() : '') ||
    (typeof req.query.token === 'string' ? req.query.token.trim() : '') ||
    (typeof req.body?.guestToken === 'string' ? req.body.guestToken.trim() : '');

  const authHeader =
    typeof req.headers.authorization === 'string' ? req.headers.authorization.trim() : '';
  const bearerToken = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : '';

  const clientIp = req.ip || req.socket?.remoteAddress || 'unknown';

  if (sessionId && guestToken) {
    const validSession = await liveSessionStore.verifyAccessAsync(sessionId, guestToken);
    if (validSession) {
      return { ok: true, rateKey: `sess:${sessionId}`, sessionId };
    }
    if (isInferenceAuthRequired()) {
      res.status(403).json({
        success: false,
        errorCode: 'INVALID_LIVE_SESSION_TOKEN',
        error: 'Jeton de session Simplify Interpret invalide ou expiré.',
      });
      return null;
    }
  }

  if (bearerToken && bearerToken !== 'null' && bearerToken !== 'undefined') {
    if (externalTokenVerifier) {
      try {
        const claims = await externalTokenVerifier(bearerToken);
        if (claims && claims.uid && claims.email && claims.email !== 'unknown@example.com') {
          return { ok: true, rateKey: `user:${claims.uid}` };
        }
      } catch {
        // Reject below
      }
    }
    if (isInferenceAuthRequired()) {
      res.status(401).json({
        success: false,
        errorCode: 'INVALID_AUTH_TOKEN',
        error: 'Jeton d’authentification invalide ou expiré.',
      });
      return null;
    }
  }

  if (!isInferenceAuthRequired()) {
    return { ok: true, rateKey: `ip:${clientIp}`, sessionId: sessionId || undefined };
  }

  res.status(401).json({
    success: false,
    errorCode: 'INFERENCE_AUTH_REQUIRED',
    error: 'Session Simplify Interpret active ou authentification requise pour utiliser ce moteur.',
  });
  return null;
}

function inspectAudioPayloadBounds(audioBuf: Buffer): { ok: boolean; errorCode?: string; error?: string } {
  if (audioBuf.byteLength > MAX_AUDIO_BYTES) {
    return {
      ok: false,
      errorCode: 'AUDIO_TOO_LARGE',
      error: `Segment audio trop volumineux (max ${Math.round(MAX_AUDIO_BYTES / (1024 * 1024))} Mo).`,
    };
  }

  // Inspect RIFF/WAVE duration when WAV header is present
  if (
    audioBuf.byteLength >= 44 &&
    audioBuf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    audioBuf.subarray(8, 12).toString('ascii') === 'WAVE'
  ) {
    const byteRate = audioBuf.readUInt32LE(28);
    if (byteRate > 0) {
      const approxSeconds = (audioBuf.byteLength - 44) / byteRate;
      if (approxSeconds > MAX_AUDIO_SECONDS) {
        return {
          ok: false,
          errorCode: 'AUDIO_DURATION_EXCEEDED',
          error: `Durée audio supérieure à la limite autorisée (${MAX_AUDIO_SECONDS}s).`,
        };
      }
    }
  }

  return { ok: true };
}

function getCachedTtsAudio(key: string): Buffer | null {
  const buf = ttsAudioCache.get(key);
  if (!buf) return null;
  ttsAudioCache.delete(key);
  ttsAudioCache.set(key, buf);
  return buf;
}

function setCachedTtsAudio(key: string, buf: Buffer): void {
  if (ttsAudioCache.has(key)) {
    ttsAudioCache.delete(key);
  }
  ttsAudioCache.set(key, buf);
  if (ttsAudioCache.size > TTS_AUDIO_CACHE_MAX) {
    const oldest = ttsAudioCache.keys().next().value;
    if (oldest) ttsAudioCache.delete(oldest);
  }
}

export const liveInterpreterRouter = Router();

function sendLiveError(res: Response, err: unknown): void {
  if (err instanceof LiveInferenceError) {
    res.status(err.statusCode).json({
      success: false,
      errorCode: err.errorCode,
      error: sanitizeInternalDetail(err.message, 'Erreur du service vocal Simplify Interpret.'),
    });
    return;
  }
  const message = sanitizeInternalDetail(
    err instanceof Error ? err.message : '',
    'Erreur interne Simplify Interpret.'
  );
  res.status(500).json({
    success: false,
    errorCode: 'INTERNAL_ERROR',
    error: message,
  });
}

liveInterpreterRouter.get('/status', async (_req: Request, res: Response) => {
  try {
    const health = await getInferenceHealth();
    const languages = getEffectiveLanguageMatrix(health.gpuTtsEnabled);
    res.json({
      success: true,
      stagingIsolated:
        String(process.env.SIMPLIFY_STAGING_ISOLATED || '').trim().toLowerCase() === 'true',
      health,
      readyVoiceCount: languages.filter((l) => l.readiness === 'COMMERCIAL_READY').length,
      subtitlesOnlyCount: languages.filter((l) => l.readiness === 'PARTIAL_TTS_PENDING').length,
    });
  } catch (err) {
    sendLiveError(res, err);
  }
});

liveInterpreterRouter.get('/languages', async (req: Request, res: Response) => {
  try {
    const health = await getInferenceHealth();
    const languages = getEffectiveLanguageMatrix(health.gpuTtsEnabled);
    const sourceLang = typeof req.query.sourceLang === 'string' ? req.query.sourceLang : '';
    const targetLang = typeof req.query.targetLang === 'string' ? req.query.targetLang : '';

    res.json({
      success: true,
      gpuTtsEnabled: health.gpuTtsEnabled,
      languages,
      pairReadiness:
        sourceLang && targetLang ? getLanguagePairReadiness(sourceLang, targetLang) : null,
    });
  } catch (err) {
    sendLiveError(res, err);
  }
});

liveInterpreterRouter.get('/licenses', (_req: Request, res: Response) => {
  res.json({
    success: true,
    approved: getApprovedLiveComponents(),
    excluded: getExcludedLiveComponents(),
  });
});

liveInterpreterRouter.post('/offline-pack', (req: Request, res: Response) => {
  const packId = typeof req.body?.packId === 'string' ? req.body.packId.trim() : 'asr-whisper-base';
  const sourceLang = typeof req.body?.sourceLang === 'string' ? req.body.sourceLang.trim().toLowerCase() : 'fr';
  const targetLang = typeof req.body?.targetLang === 'string' ? req.body.targetLang.trim().toLowerCase() : 'en';

  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.json({
    success: true,
    pack: {
      id: packId,
      sourceLang,
      targetLang,
      version: '2026.11.14.v6',
      engine: 'onnx-quantized-compact-v2',
      installedAt: new Date().toISOString(),
      ready: true,
    },
  });
});

// ──────────────────────────────────────────────────────────────────────────────
// Organizer Meeting History (Authenticated Firebase Owner ONLY)
// ──────────────────────────────────────────────────────────────────────────────

liveInterpreterRouter.get('/my-meetings', async (req: Request, res: Response) => {
  const verifiedUser = await extractVerifiedLiveUser(req);
  if (!verifiedUser?.uid) {
    res.status(401).json({
      success: false,
      errorCode: 'AUTH_REQUIRED',
      error: 'Connectez-vous avec votre compte Simplify pour consulter vos réunions organisées.',
    });
    return;
  }

  try {
    await ensureLiveMeetingsDatabaseInitialized();
    const statusFilter =
      typeof req.query.status === 'string' ? req.query.status.trim() : 'all';
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const data = await listOrganizerMeetings({
      ownerUid: verifiedUser.uid,
      statusFilter,
      search,
      getLiveConnectedCount: (sid) => getLiveConnectedSocketCount(sid),
    });
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.json({
      success: true,
      meetings: data.meetings,
      stats: data.stats,
      availableCollaboratorPermissions: MEETING_COLLABORATOR_PERMISSIONS,
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: err?.message || 'Impossible de charger votre historique de réunions.',
    });
  }
});

liveInterpreterRouter.get('/my-meetings/:sessionId', async (req: Request, res: Response) => {
  const verifiedUser = await extractVerifiedLiveUser(req);
  if (!verifiedUser?.uid) {
    res.status(401).json({
      success: false,
      errorCode: 'AUTH_REQUIRED',
      error: 'Authentification requise.',
    });
    return;
  }

  try {
    const sessionId = String(req.params.sessionId || '').trim();
    const detail = await getOrganizerMeetingDetail(
      sessionId,
      verifiedUser.uid,
      getLiveConnectedSocketCount(sessionId)
    );
    if (!detail) {
      res.status(404).json({
        success: false,
        errorCode: 'MEETING_NOT_FOUND_OR_FORBIDDEN',
        error: "Réunion introuvable ou vous n'êtes pas son organisateur.",
      });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ success: true, ...detail });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: err?.message || 'Impossible de charger les détails de cette réunion.',
    });
  }
});

liveInterpreterRouter.delete('/my-meetings/:sessionId', async (req: Request, res: Response) => {
  const verifiedUser = await extractVerifiedLiveUser(req);
  if (!verifiedUser?.uid) {
    res.status(401).json({
      success: false,
      errorCode: 'AUTH_REQUIRED',
      error: 'Authentification requise.',
    });
    return;
  }

  try {
    const sessionId = String(req.params.sessionId || '').trim();
    if (!sessionId) {
      res.status(400).json({
        success: false,
        errorCode: 'INVALID_SESSION_ID',
        error: 'Identifiant de réunion invalide.',
      });
      return;
    }

    const deleted = await deleteOrganizerMeetingFromDb(sessionId, verifiedUser.uid);
    if (!deleted) {
      res.status(404).json({
        success: false,
        errorCode: 'MEETING_NOT_FOUND_OR_FORBIDDEN',
        error: "Réunion introuvable ou vous n'êtes pas son organisateur.",
      });
      return;
    }

    liveSessionStore.deleteSession(sessionId);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ success: true, deletedSessionId: sessionId });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: err?.message || 'Impossible de supprimer cette réunion.',
    });
  }
});

// Ephemeral session endpoint strictly for Mode A (Personal Interpreter) inference access
liveInterpreterRouter.post('/personal-session', async (req: Request, res: Response) => {
  const clientIp = req.ip || req.socket?.remoteAddress || 'unknown';
  const rl = checkSlidingWindowRateLimit(`create-personal:${clientIp}`, 60, 60_000);
  if (!rl.allowed) {
    res.setHeader('Retry-After', String(rl.retryAfterSec));
    res.status(429).json({
      success: false,
      errorCode: 'RATE_LIMITED',
      error: 'Trop de requêtes. Veuillez patienter un instant.',
    });
    return;
  }

  const userLang = typeof req.body?.userLang === 'string' ? req.body.userLang : 'fr';
  const interlocutorLang =
    typeof req.body?.interlocutorLang === 'string' ? req.body.interlocutorLang : 'en';

  const session = liveSessionStore.createSession({
    userLang,
    interlocutorLang,
    autoAlternate: false,
    moderationMode: 'free',
    accessMode: 'free',
    hostName: 'Mode A',
  });

  res.status(201).json({
    success: true,
    session: {
      sessionId: session.sessionId,
      guestToken: session.guestToken,
    },
  });
});

liveInterpreterRouter.post('/sessions', async (req: Request, res: Response) => {
  const clientIp = req.ip || req.socket?.remoteAddress || 'unknown';
  const rl = checkSlidingWindowRateLimit(`create-sess:${clientIp}`, 60, 60_000);
  if (!rl.allowed) {
    res.setHeader('Retry-After', String(rl.retryAfterSec));
    res.status(429).json({
      success: false,
      errorCode: 'RATE_LIMITED',
      error: 'Trop de créations de sessions. Veuillez patienter un instant.',
    });
    return;
  }

  // Strictly require verified Firebase account to organize/create a meeting
  const verifiedUser = await extractVerifiedLiveUser(req);
  if (!verifiedUser?.uid) {
    res.status(401).json({
      success: false,
      errorCode: 'AUTH_REQUIRED_TO_ORGANIZE',
      error:
        'Connectez-vous ou créez un compte Simplify pour organiser une réunion et conserver vos droits organisateur.',
    });
    return;
  }

  const userLang = typeof req.body?.userLang === 'string' ? req.body.userLang : 'fr';
  const interlocutorLang =
    typeof req.body?.interlocutorLang === 'string' ? req.body.interlocutorLang : 'en';
  const autoAlternate = Boolean(req.body?.autoAlternate);
  const moderationMode: MeetingModerationMode =
    req.body?.moderationMode === 'moderated' ? 'moderated' : 'free';
  const accessMode: ConferenceAccessMode =
    req.body?.accessMode === 'waiting_room' ? 'waiting_room' : 'free';
  const hostParticipantId =
    typeof req.body?.hostParticipantId === 'string' ? req.body.hostParticipantId : undefined;
  const hostName =
    typeof req.body?.hostName === 'string' && req.body.hostName.trim()
      ? req.body.hostName.trim()
      : verifiedUser.email.split('@')[0] || 'Organisateur';
  const title = typeof req.body?.title === 'string' ? req.body.title : undefined;
  const description = typeof req.body?.description === 'string' ? req.body.description : undefined;
  const isScheduled = Boolean(req.body?.isScheduled);
  const timezone = typeof req.body?.timezone === 'string' ? req.body.timezone : undefined;
  const schedulingMethod: ConferenceSchedulingMethod =
    req.body?.schedulingMethod === 'end_time' ? 'end_time' : 'duration';

  let scheduledDate: string | undefined;
  let startTime: string | undefined;
  let endTime: string | undefined;
  let durationMinutes: number | undefined;
  let scheduledStartAt: number | null = null;
  let scheduledEndAt: number | null = null;
  let resolvedTimezone = timezone;

  if (isScheduled) {
    if (
      typeof req.body?.scheduledStartAt === 'number' &&
      typeof req.body?.scheduledEndAt === 'number' &&
      req.body.scheduledEndAt > req.body.scheduledStartAt &&
      !req.body?.scheduledDate
    ) {
      scheduledStartAt = req.body.scheduledStartAt;
      scheduledEndAt = req.body.scheduledEndAt;
      durationMinutes = Math.max(5, Math.round((scheduledEndAt - scheduledStartAt) / 60_000));
    } else {
      const scheduleCheck = resolveConferenceScheduleInput({
        scheduledDate: typeof req.body?.scheduledDate === 'string' ? req.body.scheduledDate : '',
        startTime: typeof req.body?.startTime === 'string' ? req.body.startTime : '',
        endTime: typeof req.body?.endTime === 'string' ? req.body.endTime : undefined,
        durationMinutes:
          req.body?.durationMinutes !== undefined ? Number(req.body.durationMinutes) : undefined,
        schedulingMethod,
        timezone,
      });

      if (!scheduleCheck.ok) {
        res.status(400).json({
          success: false,
          errorCode: 'INVALID_CONFERENCE_SCHEDULE',
          error: scheduleCheck.error || 'Paramètres horaires invalides.',
        });
        return;
      }

      resolvedTimezone = scheduleCheck.timezone;
      scheduledDate = scheduleCheck.scheduledDate;
      startTime = scheduleCheck.startTime;
      endTime = scheduleCheck.endTime;
      durationMinutes = scheduleCheck.durationMinutes;
      scheduledStartAt = scheduleCheck.scheduledStartAt;
      scheduledEndAt = scheduleCheck.scheduledEndAt;
    }
  }

  const session = liveSessionStore.createSession({
    userLang,
    interlocutorLang,
    autoAlternate,
    moderationMode,
    accessMode,
    hostParticipantId,
    hostName,
    ownerUid: verifiedUser.uid,
    ownerUserId: verifiedUser.userId ?? null,
    ownerEmail: verifiedUser.email,
    title,
    description,
    timezone: resolvedTimezone,
    schedulingMethod,
    isScheduled,
    scheduledDate,
    startTime,
    endTime,
    durationMinutes,
    scheduledStartAt,
    scheduledEndAt,
  });

  await liveSessionStore.persistSessionToDbNow(session);

  res.status(201).json({
    success: true,
    session: {
      sessionId: session.sessionId,
      guestToken: session.guestToken,
      hostKey: session.hostKey,
      ownerUid: session.ownerUid,
      myMeetingRole: 'organizer',
      myCollaboratorPermissions: [...MEETING_COLLABORATOR_PERMISSIONS],
      userLang: session.userLang,
      interlocutorLang: session.interlocutorLang,
      autoAlternate: session.autoAlternate,
      moderationMode: session.moderationMode,
      conference: sanitizeConferenceMetadata(session),
      createdAt: session.createdAt,
    },
  });
});

liveInterpreterRouter.get('/sessions/:sessionId', async (req: Request, res: Response) => {
  const sessionId = typeof req.params.sessionId === 'string' ? req.params.sessionId : '';
  const guestToken = typeof req.query.token === 'string' ? req.query.token : '';
  const hostKey =
    typeof req.query.hostKey === 'string'
      ? req.query.hostKey
      : typeof req.headers['x-live-host-key'] === 'string'
        ? req.headers['x-live-host-key']
        : '';
  const role: LiveSpeakerRole =
    req.query.role === 'interlocutor' ? 'interlocutor' : 'user';
  const participantId =
    typeof req.query.participantId === 'string' ? req.query.participantId.trim() : '';

  const verifiedUser = await extractVerifiedLiveUser(req);

  const evalRes = await liveSessionStore.evaluateAccessAsync({
    sessionId,
    guestToken,
    participantId,
    hostKey,
    verifiedUid: verifiedUser?.uid || null,
    role,
  });

  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

  if (!evalRes.session) {
    res.status(404).json({
      success: false,
      accessState: evalRes.accessState,
      errorCode: 'SESSION_NOT_FOUND',
      error: evalRes.message || 'Ce lien de conférence est invalide ou inexistant.',
      serverNow: evalRes.serverNow,
    });
    return;
  }

  const session = evalRes.session;

  if (!evalRes.allowed) {
    if (evalRes.accessState === 'WAITING_APPROVAL' && participantId) {
      liveSessionStore.upsertWaitingParticipant(sessionId, {
        participantId,
      });
      const waitingList = Object.values(session.waitingParticipants || {}).sort(
        (a, b) => a.requestedAt - b.requestedAt
      );
      emitToLiveNamespaceRoom(`host:${sessionId}`, 'live:waiting-room-updated', {
        sessionId,
        waitingParticipants: waitingList,
        conference: sanitizeConferenceMetadata(session),
      });
    }

    const statusHttp =
      evalRes.accessState === 'LINK_REVOKED'
        ? 403
        : evalRes.accessState === 'ENDED' || evalRes.accessState === 'CANCELLED'
          ? 410
          : 200;

    res.status(statusHttp).json({
      success: false,
      allowed: false,
      accessState: evalRes.accessState,
      errorCode: evalRes.accessState,
      error: evalRes.message,
      conference: sanitizeConferenceMetadata(session),
      serverNow: evalRes.serverNow,
      session: null,
    });
    return;
  }

  const sinceSeqRaw = typeof req.query.sinceSeq === 'string' ? Number(req.query.sinceSeq) : NaN;
  const knownClearedAtRaw =
    typeof req.query.knownClearedAt === 'string' ? Number(req.query.knownClearedAt) : NaN;

  liveSessionStore.markPresence(sessionId, evalRes.isHost ? 'user' : role);
  if (participantId) {
    liveSessionStore.upsertParticipant(sessionId, {
      participantId,
      role: evalRes.isHost ? 'moderator' : 'participant',
      meetingRole: evalRes.meetingRole,
      firebaseUid: verifiedUser?.uid || null,
      userId: verifiedUser?.userId ?? null,
      legacyRole: evalRes.isHost ? 'user' : role,
      connected: true,
    });
  } else {
    liveSessionStore.persistSession(session);
  }

  const authority = liveSessionStore.resolveActorAuthority(session, {
    hostKey: evalRes.isHost ? session.hostKey : hostKey,
    actorParticipantId: participantId,
    verifiedUid: verifiedUser?.uid || null,
  });

  const publicSession = sanitizePublicSession(session, authority.isOrganizer, {
    meetingRole: authority.meetingRole,
    permissions: authority.permissions,
    hostKey: authority.isOrganizer ? session.hostKey : undefined,
  });
  const canUseDelta =
    Number.isFinite(sinceSeqRaw) &&
    sinceSeqRaw >= 0 &&
    (!session.clearedAt || knownClearedAtRaw === session.clearedAt);

  if (canUseDelta) {
    publicSession.turns = publicSession.turns.filter(
      (t) => typeof t.sequenceNumber !== 'number' || t.sequenceNumber > sinceSeqRaw
    );
  }

  res.json({
    success: true,
    allowed: true,
    isHost: authority.isOrganizer,
    myMeetingRole: authority.meetingRole,
    myCollaboratorPermissions: authority.permissions,
    accessState: evalRes.accessState,
    serverNow: Date.now(),
    conference: publicSession.conference,
    session: {
      ...publicSession,
      isDelta: canUseDelta,
    },
  });
});

liveInterpreterRouter.post(
  '/sessions/:sessionId/waiting-room',
  async (req: Request, res: Response) => {
    const sessionId = typeof req.params.sessionId === 'string' ? req.params.sessionId : '';
    const guestToken = typeof req.body?.guestToken === 'string' ? req.body.guestToken : '';
    const participantId =
      typeof req.body?.participantId === 'string' ? req.body.participantId.trim() : '';

    const evalRes = await liveSessionStore.evaluateAccessAsync({
      sessionId,
      guestToken,
      participantId,
      role: 'interlocutor',
    });

    if (!evalRes.session) {
      res.status(404).json({
        success: false,
        errorCode: 'SESSION_NOT_FOUND',
        error: evalRes.message,
      });
      return;
    }

    if (evalRes.accessState === 'WAITING_APPROVAL' && participantId) {
      const entry = liveSessionStore.upsertWaitingParticipant(sessionId, {
        participantId,
        name: typeof req.body?.name === 'string' ? req.body.name : undefined,
        firstName: typeof req.body?.firstName === 'string' ? req.body.firstName : undefined,
        lastName: typeof req.body?.lastName === 'string' ? req.body.lastName : undefined,
        statusTitle: typeof req.body?.statusTitle === 'string' ? req.body.statusTitle : undefined,
        spokenLang: typeof req.body?.spokenLang === 'string' ? req.body.spokenLang : undefined,
        targetLang: typeof req.body?.targetLang === 'string' ? req.body.targetLang : undefined,
        micTested: typeof req.body?.micTested === 'boolean' ? req.body.micTested : undefined,
        speakerTested:
          typeof req.body?.speakerTested === 'boolean' ? req.body.speakerTested : undefined,
      });

      const waitingList = Object.values(evalRes.session.waitingParticipants || {}).sort(
        (a, b) => a.requestedAt - b.requestedAt
      );
      emitToLiveNamespaceRoom(`host:${sessionId}`, 'live:waiting-room-updated', {
        sessionId,
        waitingParticipants: waitingList,
        conference: sanitizeConferenceMetadata(evalRes.session),
      });

      res.json({
        success: true,
        accessState: evalRes.accessState,
        waitingEntry: entry,
        conference: sanitizeConferenceMetadata(evalRes.session),
        serverNow: Date.now(),
      });
      return;
    }

    res.json({
      success: evalRes.allowed,
      accessState: evalRes.accessState,
      allowed: evalRes.allowed,
      error: evalRes.message,
      conference: sanitizeConferenceMetadata(evalRes.session),
      serverNow: Date.now(),
    });
  }
);

async function requireAuthorizedConferenceHost(
  req: Request,
  res: Response,
  allowedCollaboratorPermission?: MeetingCollaboratorPermission
) {
  const sessionId = typeof req.params.sessionId === 'string' ? req.params.sessionId : '';
  const hostKey =
    typeof req.body?.hostKey === 'string'
      ? req.body.hostKey.trim()
      : typeof req.headers['x-live-host-key'] === 'string'
        ? req.headers['x-live-host-key'].trim()
        : '';
  const actorParticipantId =
    typeof req.body?.actorParticipantId === 'string'
      ? req.body.actorParticipantId.trim()
      : typeof req.body?.participantId === 'string'
        ? req.body.participantId.trim()
        : '';

  const verifiedUser = await extractVerifiedLiveUser(req);
  const session = await liveSessionStore.loadSessionAsync(sessionId);
  if (!session) {
    res.status(404).json({
      success: false,
      errorCode: 'SESSION_NOT_FOUND',
      error: 'Conférence introuvable.',
    });
    return null;
  }

  const authority = liveSessionStore.resolveActorAuthority(session, {
    hostKey,
    actorParticipantId,
    verifiedUid: verifiedUser?.uid || null,
  });

  const allowed =
    authority.isOrganizer ||
    (Boolean(allowedCollaboratorPermission) &&
      authority.isCollaborator &&
      authority.permissions.includes(allowedCollaboratorPermission!));

  if (!allowed) {
    res.status(403).json({
      success: false,
      errorCode: 'HOST_AUTH_REQUIRED',
      error: allowedCollaboratorPermission
        ? 'Action refusée : droits organisateur ou collaborateur autorisé requis.'
        : "Seul l'organisateur propriétaire de cette réunion peut exécuter cette action.",
    });
    return null;
  }
  return session;
}

// ──────────────────────────────────────────────────────────────────────────────
// Meeting Collaborators Management (Strictly Organizer-Only & Per-Meeting Scoped)
// ──────────────────────────────────────────────────────────────────────────────

liveInterpreterRouter.post(
  '/sessions/:sessionId/collaborators',
  async (req: Request, res: Response) => {
    const verifiedUser = await extractVerifiedLiveUser(req);
    const session = await requireAuthorizedConferenceHost(req, res);
    if (!session) return;

    const ownerUid = session.ownerUid || verifiedUser?.uid;
    if (!ownerUid || (verifiedUser?.uid && session.ownerUid && verifiedUser.uid !== session.ownerUid)) {
      res.status(403).json({
        success: false,
        errorCode: 'ORGANIZER_ONLY',
        error: "Seul l'organisateur propriétaire peut nommer un collaborateur.",
      });
      return;
    }

    const targetParticipantId =
      typeof req.body?.targetParticipantId === 'string'
        ? req.body.targetParticipantId.trim()
        : '';
    const permissions = sanitizeMeetingPermissions(req.body?.permissions);
    const email = typeof req.body?.email === 'string' ? req.body.email.trim() : null;

    if (!targetParticipantId) {
      res.status(400).json({ success: false, error: 'Participant cible requis.' });
      return;
    }

    const result = await liveSessionStore.setMeetingCollaborator({
      sessionId: session.sessionId,
      ownerUid,
      targetParticipantId,
      permissions,
      email,
    });
    if (!result.ok) {
      res.status(400).json({ success: false, error: result.error });
      return;
    }

    emitToLiveNamespaceRoom(
      `part:${session.sessionId}:${targetParticipantId}`,
      'live:collaborator-updated',
      {
        sessionId: session.sessionId,
        participantId: targetParticipantId,
        meetingRole: 'collaborator',
        permissions: result.collaborator?.permissions || [],
      }
    );
    broadcastRoomPresenceUpdate(session.sessionId);

    res.json({
      success: true,
      collaborator: result.collaborator,
      collaborators: Object.values(session.collaborators || {}).filter((c) => c.status === 'active'),
    });
  }
);

liveInterpreterRouter.delete(
  '/sessions/:sessionId/collaborators/:targetParticipantId',
  async (req: Request, res: Response) => {
    const verifiedUser = await extractVerifiedLiveUser(req);
    const session = await requireAuthorizedConferenceHost(req, res);
    if (!session) return;

    const ownerUid = session.ownerUid || verifiedUser?.uid;
    if (!ownerUid || (verifiedUser?.uid && session.ownerUid && verifiedUser.uid !== session.ownerUid)) {
      res.status(403).json({
        success: false,
        errorCode: 'ORGANIZER_ONLY',
        error: "Seul l'organisateur propriétaire peut révoquer un collaborateur.",
      });
      return;
    }

    const targetParticipantId = String(req.params.targetParticipantId || '').trim();
    const result = await liveSessionStore.revokeMeetingCollaborator({
      sessionId: session.sessionId,
      ownerUid,
      targetParticipantId,
    });
    if (!result.ok) {
      res.status(400).json({ success: false, error: result.error });
      return;
    }

    emitToLiveNamespaceRoom(
      `part:${session.sessionId}:${targetParticipantId}`,
      'live:collaborator-updated',
      {
        sessionId: session.sessionId,
        participantId: targetParticipantId,
        meetingRole: 'participant',
        permissions: [],
        revoked: true,
      }
    );
    broadcastRoomPresenceUpdate(session.sessionId);

    res.json({
      success: true,
      revokedParticipantId: targetParticipantId,
      collaborators: Object.values(session.collaborators || {}).filter((c) => c.status === 'active'),
    });
  }
);

liveInterpreterRouter.post(
  '/sessions/:sessionId/room-controls',
  async (req: Request, res: Response) => {
    const sessionId = typeof req.params.sessionId === 'string' ? req.params.sessionId : '';
    const session = await liveSessionStore.loadSessionAsync(sessionId);
    if (!session) {
      res.status(404).json({ success: false, error: 'Réunion introuvable.' });
      return;
    }

    const verifiedUser = await extractVerifiedLiveUser(req);
    const hostKey =
      typeof req.body?.hostKey === 'string'
        ? req.body.hostKey.trim()
        : typeof req.headers['x-live-host-key'] === 'string'
          ? req.headers['x-live-host-key'].trim()
          : '';
    const actorParticipantId =
      typeof req.body?.actorParticipantId === 'string'
        ? req.body.actorParticipantId.trim()
        : typeof req.body?.participantId === 'string'
          ? req.body.participantId.trim()
          : '';

    const actionPayload = req.body as ModeratorActionPayload;
    if (!actionPayload?.action) {
      res.status(400).json({ success: false, error: 'Action manquante.' });
      return;
    }

    const modRes = liveSessionStore.applyModeratorAction(
      sessionId,
      actorParticipantId,
      'user',
      actionPayload,
      hostKey,
      verifiedUser?.uid || null
    );
    if (!modRes.ok) {
      res.status(403).json({
        success: false,
        errorCode: 'ACTION_FORBIDDEN',
        error: modRes.error || 'Action refusée.',
      });
      return;
    }

    if (modRes.forceMuteParticipantIds.length > 0) {
      broadcastToLiveSessionRoom(sessionId, 'live:force-mute', {
        sessionId,
        targetParticipantIds: modRes.forceMuteParticipantIds,
        reason: actionPayload.action,
      });
    }
    if (modRes.grantedParticipantId) {
      broadcastToLiveSessionRoom(sessionId, 'live:floor-granted', {
        sessionId,
        participantId: modRes.grantedParticipantId,
      });
    }
    if (modRes.rejectedSpeakParticipantId) {
      emitToLiveNamespaceRoom(
        `part:${sessionId}:${modRes.rejectedSpeakParticipantId}`,
        'live:speak-request-rejected',
        {
          sessionId,
          participantId: modRes.rejectedSpeakParticipantId,
          message: "Votre demande de parole n'a pas été acceptée pour le moment.",
        }
      );
    }
    if (modRes.kickedParticipantId) {
      emitToLiveNamespaceRoom(
        `part:${sessionId}:${modRes.kickedParticipantId}`,
        'live:kicked',
        {
          sessionId,
          participantId: modRes.kickedParticipantId,
          message: "Vous avez été retiré de cette conférence par l'organisateur.",
        }
      );
    }
    broadcastRoomPresenceUpdate(sessionId);

    const authority = liveSessionStore.resolveActorAuthority(session, {
      hostKey,
      actorParticipantId,
      verifiedUid: verifiedUser?.uid || null,
    });

    res.json({
      success: true,
      session: sanitizePublicSession(session, authority.isOrganizer, {
        meetingRole: authority.meetingRole,
        permissions: authority.permissions,
        hostKey: authority.isOrganizer ? session.hostKey : undefined,
      }),
    });
  }
);

liveInterpreterRouter.post(
  '/sessions/:sessionId/conference/start',
  async (req: Request, res: Response) => {
    const session = await requireAuthorizedConferenceHost(req, res);
    if (!session) return;

    const started = liveSessionStore.startConference(session.sessionId);
    if (!started) {
      res.status(400).json({
        success: false,
        errorCode: 'CANNOT_START',
        error: 'Impossible de démarrer une conférence terminée ou annulée.',
      });
      return;
    }

    const meta = sanitizeConferenceMetadata(started);
    broadcastToLiveSessionRoom(started.sessionId, 'live:conference-updated', {
      sessionId: started.sessionId,
      conference: meta,
    });
    emitToLiveNamespaceRoom(`waitroom:${started.sessionId}`, 'live:conference-opened', {
      sessionId: started.sessionId,
      conference: meta,
    });

    res.json({ success: true, conference: meta });
  }
);

liveInterpreterRouter.post(
  '/sessions/:sessionId/conference/extend',
  async (req: Request, res: Response) => {
    const session = await requireAuthorizedConferenceHost(req, res);
    if (!session) return;

    let newEndAt =
      typeof req.body?.newEndAt === 'number' ? Number(req.body.newEndAt) : undefined;
    if (!newEndAt && typeof req.body?.newEndTime === 'string' && req.body.newEndTime.trim()) {
      const dateStr =
        (typeof req.body?.newEndDate === 'string' && req.body.newEndDate.trim()) ||
        session.scheduledDate ||
        new Intl.DateTimeFormat('en-CA', {
          timeZone: session.timezone,
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(new Date());
      const converted = zonedDateTimeToUtcMs(
        dateStr,
        req.body.newEndTime.trim(),
        session.timezone
      );
      if (converted) newEndAt = converted;
    }

    const ext = liveSessionStore.extendConference(session.sessionId, {
      addMinutes:
        req.body?.addMinutes !== undefined ? Number(req.body.addMinutes) : undefined,
      newEndAt,
    });
    if (!ext.ok || !ext.session) {
      res.status(400).json({
        success: false,
        errorCode: 'EXTEND_FAILED',
        error: ext.error || 'Impossible de prolonger la conférence.',
      });
      return;
    }

    const meta = sanitizeConferenceMetadata(ext.session);
    const extPayload = {
      sessionId: ext.session.sessionId,
      conference: meta,
      message: `L'organisateur a prolongé la conférence jusqu'à ${meta.endTime || 'nouvel ordre'}.`,
    };
    broadcastToLiveSessionRoom(ext.session.sessionId, 'live:conference-extended', extPayload);
    broadcastToLiveSessionRoom(ext.session.sessionId, 'live:conference-updated', {
      sessionId: ext.session.sessionId,
      conference: meta,
    });

    res.json({ success: true, conference: meta });
  }
);

liveInterpreterRouter.post(
  '/sessions/:sessionId/conference/end',
  async (req: Request, res: Response) => {
    const session = await requireAuthorizedConferenceHost(req, res);
    if (!session) return;

    const reason =
      req.body?.reason === 'cancelled' ? 'cancelled' : 'organizer_ended';
    const ended = liveSessionStore.endConferenceForAll(session.sessionId, reason);
    if (!ended.session) {
      res.status(404).json({ success: false, error: 'Conférence introuvable.' });
      return;
    }

    await liveSessionStore.persistSessionToDbNow(ended.session);

    if (ended.mutedIds.length > 0) {
      broadcastToLiveSessionRoom(session.sessionId, 'live:force-mute', {
        sessionId: session.sessionId,
        targetParticipantIds: ended.mutedIds,
        reason: 'conference_ended',
      });
    }

    const meta = sanitizeConferenceMetadata(ended.session);
    const endPayload = {
      sessionId: session.sessionId,
      reason,
      message:
        reason === 'cancelled'
          ? "Cette conférence a été annulée par l'organisateur."
          : CONFERENCE_ENDED_EXPIRED_MESSAGE,
      conference: meta,
    };
    broadcastToLiveSessionRoom(session.sessionId, 'live:conference-ended', endPayload);
    emitToLiveNamespaceRoom(`waitroom:${session.sessionId}`, 'live:conference-ended', endPayload);

    res.json({ success: true, conference: meta });
  }
);

liveInterpreterRouter.post(
  '/sessions/:sessionId/conference/revoke-link',
  async (req: Request, res: Response) => {
    const session = await requireAuthorizedConferenceHost(req, res);
    if (!session) return;

    const updated = liveSessionStore.revokeAndRegenerateLink(session.sessionId);
    if (!updated) {
      res.status(400).json({
        success: false,
        errorCode: 'REVOKE_FAILED',
        error: 'Impossible de renouveler le lien d’une conférence terminée.',
      });
      return;
    }

    res.json({
      success: true,
      guestToken: updated.guestToken,
      conference: sanitizeConferenceMetadata(updated),
    });
  }
);

liveInterpreterRouter.post(
  '/sessions/:sessionId/conference/admission',
  async (req: Request, res: Response) => {
    const action = req.body?.action;
    const requiredPerm: MeetingCollaboratorPermission | undefined =
      action === 'kick'
        ? 'kick_participant'
        : action === 'admit' || action === 'reject'
          ? 'lock_entries'
          : undefined;
    const session = await requireAuthorizedConferenceHost(req, res, requiredPerm);
    if (!session) return;

    const targetParticipantId =
      typeof req.body?.targetParticipantId === 'string'
        ? req.body.targetParticipantId.trim()
        : '';

    if (!targetParticipantId) {
      res.status(400).json({
        success: false,
        errorCode: 'MISSING_PARTICIPANT',
        error: 'Identifiant du participant requis.',
      });
      return;
    }

    const meta = sanitizeConferenceMetadata(session);
    if (action === 'admit') {
      liveSessionStore.admitWaitingParticipant(session.sessionId, targetParticipantId);
      emitToLiveNamespaceRoom(
        `wait:${session.sessionId}:${targetParticipantId}`,
        'live:admission-granted',
        {
          sessionId: session.sessionId,
          participantId: targetParticipantId,
          conference: sanitizeConferenceMetadata(session),
        }
      );
    } else if (action === 'reject') {
      liveSessionStore.rejectWaitingParticipant(session.sessionId, targetParticipantId);
      emitToLiveNamespaceRoom(
        `wait:${session.sessionId}:${targetParticipantId}`,
        'live:admission-rejected',
        {
          sessionId: session.sessionId,
          participantId: targetParticipantId,
          message: "Votre demande d'accès à cette conférence a été refusée par l'organisateur.",
        }
      );
    } else if (action === 'kick') {
      const ok = liveSessionStore.kickParticipant(session.sessionId, targetParticipantId);
      if (!ok) {
        res.status(400).json({
          success: false,
          error: "Impossible de retirer cet utilisateur.",
        });
        return;
      }
      emitToLiveNamespaceRoom(
        `part:${session.sessionId}:${targetParticipantId}`,
        'live:kicked',
        {
          sessionId: session.sessionId,
          participantId: targetParticipantId,
          message: "Vous avez été retiré de cette conférence par l'organisateur.",
        }
      );
    } else {
      res.status(400).json({ success: false, error: 'Action d’admission inconnue.' });
      return;
    }

    broadcastRoomPresenceUpdate(session.sessionId);
    const latest = liveSessionStore.getSession(session.sessionId) || session;
    const waitingList = Object.values(latest.waitingParticipants || {}).sort(
      (a, b) => a.requestedAt - b.requestedAt
    );

    res.json({
      success: true,
      waitingParticipants: waitingList,
      participants: Object.values(latest.participants),
      conference: sanitizeConferenceMetadata(latest),
    });
  }
);

liveInterpreterRouter.post(
  '/sessions/:sessionId/translate-segment',
  async (req: Request, res: Response) => {
    const sessionId = typeof req.params.sessionId === 'string' ? req.params.sessionId : '';
    const guestToken =
      typeof req.body?.guestToken === 'string' ? req.body.guestToken : '';
    const hostKey =
      typeof req.body?.hostKey === 'string' ? req.body.hostKey : '';
    const participantId =
      typeof req.body?.participantId === 'string' ? req.body.participantId : '';
    const verifiedUser = await extractVerifiedLiveUser(req);
    const evalRes = await liveSessionStore.evaluateAccessAsync({
      sessionId,
      guestToken,
      hostKey,
      participantId,
      verifiedUid: verifiedUser?.uid || null,
    });
    if (!evalRes.session || !evalRes.allowed) {
      res.status(evalRes.session ? 403 : 404).json({
        success: false,
        errorCode: evalRes.accessState,
        error: evalRes.message || 'Session introuvable, expirée ou accès non autorisé.',
      });
      return;
    }
    const session = evalRes.session;

    const entry = req.body?.entry as LiveSubtitleEntry | undefined;
    if (!entry || !entry.id) {
      res.status(400).json({
        success: false,
        errorCode: 'INVALID_ENTRY',
        error: 'Segment manquant.',
      });
      return;
    }

    const speakerPid =
      entry.speakerId || (typeof req.body?.participantId === 'string' ? req.body.participantId : '');
    if (
      !entry.isPartial &&
      speakerPid &&
      !liveSessionStore.isAllowedToSpeak(sessionId, speakerPid, verifiedUser?.uid || null)
    ) {
      res.status(403).json({
        success: false,
        errorCode: 'FLOOR_REQUIRED',
        error: 'Mode modéré actif : attendez que le modérateur vous accorde la parole.',
      });
      return;
    }

    const extraTargetLangs = Array.isArray(req.body?.targetLangs)
      ? req.body.targetLangs.filter((l: unknown): l is string => typeof l === 'string' && l.trim().length > 0)
      : [];
    const startedAt = Date.now();
    const enriched = await enrichEntryWithRoomTranslations(sessionId, entry, extraTargetLangs);
    if (!enriched.isPartial && enriched.latencyMetrics) {
      enriched.latencyMetrics = {
        ...enriched.latencyMetrics,
        broadcastMs: Math.max(0, Date.now() - startedAt),
      };
    }

    const upserted = liveSessionStore.upsertTurn(sessionId, enriched);
    const storedEntry = upserted?.storedEntry || enriched;
    broadcastToLiveSessionRoom(sessionId, 'live:subtitle-upserted', {
      sessionId,
      entry: storedEntry,
    });

    res.json({
      success: true,
      entry: storedEntry,
      session: sanitizePublicSession(upserted?.session || session),
    });
  }
);

liveInterpreterRouter.post('/sessions/:sessionId/sync', async (req: Request, res: Response) => {
  const sessionId = typeof req.params.sessionId === 'string' ? req.params.sessionId : '';
  const guestToken =
    typeof req.body?.guestToken === 'string'
      ? req.body.guestToken
      : typeof req.query.token === 'string'
        ? req.query.token
        : '';
  const role: LiveSpeakerRole =
    req.body?.role === 'interlocutor' ? 'interlocutor' : 'user';
  const hostKey =
    typeof req.body?.hostKey === 'string' ? req.body.hostKey : '';
  const participantId =
    typeof req.body?.participantId === 'string' ? req.body.participantId.trim() : '';
  const verifiedUser = await extractVerifiedLiveUser(req);

  const evalRes = await liveSessionStore.evaluateAccessAsync({
    sessionId,
    guestToken,
    hostKey,
    participantId,
    verifiedUid: verifiedUser?.uid || null,
    role,
  });
  if (!evalRes.session || !evalRes.allowed) {
    res.status(evalRes.session ? 403 : 404).json({
      success: false,
      errorCode: evalRes.accessState,
      error: evalRes.message || 'Session introuvable, expirée ou accès refusé.',
    });
    return;
  }
  const session = evalRes.session;

  liveSessionStore.markPresence(sessionId, evalRes.isHost ? 'user' : role);

  if (req.body?.participant && typeof req.body.participant === 'object') {
    const p = req.body.participant as {
      id?: string;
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
    };
    if (p.id) {
      liveSessionStore.upsertParticipant(sessionId, {
        participantId: p.id,
        name: p.name,
        firstName: p.firstName,
        lastName: p.lastName,
        statusTitle: p.statusTitle,
        shortBio: p.shortBio,
        photoDataUrl: p.photoDataUrl,
        spokenLang: p.spokenLang,
        targetLang: p.targetLang,
        role: evalRes.isHost ? 'moderator' : 'participant',
        meetingRole: evalRes.meetingRole,
        firebaseUid: verifiedUser?.uid || null,
        userId: verifiedUser?.userId ?? null,
        legacyRole: evalRes.isHost ? 'user' : role,
        micState: p.micState,
        ttsEnabled: p.ttsEnabled,
        subtitlesOnly: p.subtitlesOnly,
        connected: true,
      });
    }
  }

  if (typeof req.body?.handAction === 'string' && typeof req.body?.participantId === 'string') {
    if (req.body.handAction === 'raise') {
      const handRes = liveSessionStore.raiseHand(
        sessionId,
        req.body.participantId,
        typeof req.body.participantName === 'string' ? req.body.participantName : undefined,
        typeof req.body.spokenLang === 'string' ? req.body.spokenLang : undefined,
        typeof req.body.photoDataUrl === 'string' ? req.body.photoDataUrl : undefined
      );
      if (!handRes.ok) {
        res.status(403).json({
          success: false,
          errorCode: 'SPEAK_REQUEST_DENIED',
          error: handRes.error || 'Demande de parole refusée.',
        });
        return;
      }
      broadcastRoomPresenceUpdate(sessionId);
    } else if (req.body.handAction === 'cancel') {
      liveSessionStore.cancelHand(sessionId, req.body.participantId);
      broadcastRoomPresenceUpdate(sessionId);
    } else if (req.body.handAction === 'yield') {
      liveSessionStore.yieldFloor(sessionId, req.body.participantId);
      broadcastRoomPresenceUpdate(sessionId);
    }
  }

  if (req.body?.moderatorAction && typeof req.body.moderatorAction === 'object') {
    const modPayload = req.body.moderatorAction as ModeratorActionPayload;
    const actorId =
      typeof req.body?.participantId === 'string' ? req.body.participantId : '';
    const modRes = liveSessionStore.applyModeratorAction(
      sessionId,
      actorId,
      role,
      modPayload,
      hostKey,
      verifiedUser?.uid || null
    );
    if (!modRes.ok) {
      res.status(403).json({
        success: false,
        errorCode: 'MODERATOR_ACTION_DENIED',
        error: modRes.error || 'Action refusée.',
      });
      return;
    }
    if (modRes.forceMuteParticipantIds.length > 0) {
      broadcastToLiveSessionRoom(sessionId, 'live:force-mute', {
        sessionId,
        targetParticipantIds: modRes.forceMuteParticipantIds,
        reason: modPayload.action,
      });
    }
    if (modRes.grantedParticipantId) {
      broadcastToLiveSessionRoom(sessionId, 'live:floor-granted', {
        sessionId,
        participantId: modRes.grantedParticipantId,
      });
    }
    if (modRes.rejectedSpeakParticipantId) {
      emitToLiveNamespaceRoom(
        `part:${sessionId}:${modRes.rejectedSpeakParticipantId}`,
        'live:speak-request-rejected',
        {
          sessionId,
          participantId: modRes.rejectedSpeakParticipantId,
          message: "Votre demande de parole n'a pas été acceptée pour le moment.",
        }
      );
    }
    broadcastRoomPresenceUpdate(sessionId);
  }

  if (req.body?.clear === true) {
    liveSessionStore.clearTurns(sessionId);
    broadcastToLiveSessionRoom(sessionId, 'live:cleared', { sessionId });
  }

  if (
    typeof req.body?.userLang === 'string' &&
    typeof req.body?.interlocutorLang === 'string'
  ) {
    const updated = liveSessionStore.updateLanguages(
      sessionId,
      req.body.userLang,
      req.body.interlocutorLang
    );
    if (updated) {
      broadcastToLiveSessionRoom(sessionId, 'live:languages-updated', {
        sessionId,
        userLang: updated.userLang,
        interlocutorLang: updated.interlocutorLang,
      });
    }
  }

  if (req.body?.entry && typeof req.body.entry === 'object') {
    const entry = req.body.entry as LiveSubtitleEntry;
    const enriched = await enrichEntryWithRoomTranslations(sessionId, entry);
    const upserted = liveSessionStore.upsertTurn(sessionId, enriched);
    if (upserted) {
      broadcastToLiveSessionRoom(sessionId, 'live:subtitle-upserted', {
        sessionId,
        entry: upserted.storedEntry,
      });
    }
  }

  if (req.body?.turnPhase !== undefined || req.body?.activeSpeaker !== undefined) {
    const nextPhase: LiveRoomTurnPhase =
      req.body?.turnPhase === 'listening' ||
      req.body?.turnPhase === 'processing' ||
      req.body?.turnPhase === 'speaking'
        ? req.body.turnPhase
        : 'idle';
    const nextSpeaker: LiveSpeakerRole | null =
      req.body?.activeSpeaker === 'user' || req.body?.activeSpeaker === 'interlocutor'
        ? req.body.activeSpeaker
        : null;
    liveSessionStore.updateTurnState(sessionId, nextSpeaker, nextPhase);
    broadcastToLiveSessionRoom(sessionId, 'live:turn-updated', {
      sessionId,
      activeSpeaker: nextSpeaker,
      turnPhase: nextPhase,
    });
  }

  const latest = liveSessionStore.getSession(sessionId) || session;
  liveSessionStore.persistSession(latest);

  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.json({
    success: true,
    session: sanitizePublicSession(latest),
  });
});

liveInterpreterRouter.get('/tts-stream', async (req: Request, res: Response) => {
  try {
    const auth = await verifyLiveInferenceAccess(req, res);
    if (!auth) return;

    const rl = checkSlidingWindowRateLimit(`tts:${auth.rateKey}`);
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSec));
      res.status(429).json({
        success: false,
        errorCode: 'RATE_LIMITED',
        error: 'Trop de requêtes de synthèse vocale. Veuillez patienter.',
      });
      return;
    }

    const strictInternal = isStrictInternalRequest(req);
    const rawText = typeof req.query.text === 'string' ? req.query.text.trim() : '';
    const rawLang = typeof req.query.lang === 'string' ? req.query.lang.trim().toLowerCase() : 'fr';
    if (!rawText) {
      res.status(400).json({ success: false, errorCode: 'EMPTY_TEXT', error: 'Texte vide.' });
      return;
    }

    const shortLang = rawLang.split('-')[0] || 'fr';
    const cleanChunk = rawText.slice(0, 200);
    const cacheKey = `${shortLang}:${cleanChunk}`;

    if (strictInternal) {
      const health = await getInferenceHealth();
      if (!health.reachable || (!health.operational && !health.engines?.tts?.ready)) {
        res.setHeader('Cache-Control', 'no-store');
        res.status(503).json({
          success: false,
          errorCode: 'TTS_ENGINE_UNAVAILABLE',
          useBrowserSpeechSynthesis: false,
          error: 'Le moteur interne de synthèse vocale (TTS) est actuellement indisponible.',
        });
        return;
      }
    }

    const detectAudioContentType = (buf: Buffer): string => {
      if (buf.length >= 4) {
        const sig = buf.subarray(0, 4).toString('ascii');
        if (sig === 'RIFF') return 'audio/wav';
        if (sig === 'OggS') return 'audio/ogg';
      }
      return 'audio/mpeg';
    };

    const cachedBuf = getCachedTtsAudio(cacheKey);
    if (cachedBuf) {
      res.setHeader('Content-Type', detectAudioContentType(cachedBuf));
      res.setHeader('Cache-Control', strictInternal ? 'no-store' : 'public, max-age=3600');
      res.setHeader('X-Simplify-TTS-Cache', 'HIT');
      res.send(cachedBuf);
      return;
    }

    const isAfricanPhoneticLang = isAfricanNativeTtsLang(shortLang);
    const trySendPhoneticFallback = async (): Promise<boolean> => {
      if (strictInternal || !isAfricanPhoneticLang) return false;
      const phoneticAudio = await synthesizePhoneticLiveSpeechBuffer(cleanChunk, shortLang);
      if (!phoneticAudio?.buffer || phoneticAudio.buffer.byteLength === 0) return false;
      setCachedTtsAudio(cacheKey, phoneticAudio.buffer);
      res.setHeader('Content-Type', phoneticAudio.mimeType);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.setHeader('X-Simplify-TTS-Cache', 'MISS');
      res.setHeader('X-Simplify-TTS-Component', 'simplify-phonetic-tts');
      res.send(phoneticAudio.buffer);
      return true;
    };

    if (!strictInternal) {
      const health = await getInferenceHealth();
      if (!health.reachable) {
        if (await trySendPhoneticFallback()) return;
        res.setHeader('Cache-Control', 'no-store');
        res.status(503).json({
          success: false,
          errorCode: 'SERVER_TTS_OFFLINE',
          useBrowserSpeechSynthesis: true,
          error: 'Synthèse vocale serveur hors ligne — utilisez la voix locale de l’appareil.',
        });
        return;
      }
    }

    const internalTts = await runInternalTts({
      text: cleanChunk,
      lang: shortLang,
      sessionId: auth.sessionId,
    });
    if (!internalTts.audioWav || internalTts.audioWav.byteLength === 0) {
      if (await trySendPhoneticFallback()) return;
      res.setHeader('Cache-Control', 'no-store');
      res.status(503).json({
        success: false,
        errorCode: strictInternal ? 'TTS_ENGINE_UNAVAILABLE' : 'SERVER_TTS_OFFLINE',
        useBrowserSpeechSynthesis: !strictInternal,
        error: strictInternal
          ? 'Le moteur interne de synthèse vocale (TTS) a renvoyé un flux vide.'
          : 'Audio synthétisé vide — bascule vers la voix locale.',
      });
      return;
    }

    setCachedTtsAudio(cacheKey, internalTts.audioWav);
    res.setHeader('Content-Type', detectAudioContentType(internalTts.audioWav));
    res.setHeader('Cache-Control', strictInternal ? 'no-store' : 'public, max-age=3600');
    res.setHeader('X-Simplify-TTS-Cache', 'MISS');
    res.setHeader('X-Simplify-TTS-Component', internalTts.componentId);
    res.setHeader('X-Simplify-License', internalTts.license);
    res.send(internalTts.audioWav);
  } catch (err) {
    const strictInternal = isStrictInternalRequest(req);
    const rawTextCatch = typeof req.query.text === 'string' ? req.query.text.trim() : '';
    const rawLangCatch = typeof req.query.lang === 'string' ? req.query.lang.trim().toLowerCase() : 'fr';
    const shortLangCatch = rawLangCatch.split('-')[0] || 'fr';
    if (!strictInternal && rawTextCatch && isAfricanNativeTtsLang(shortLangCatch)) {
      try {
        const cleanCatch = rawTextCatch.slice(0, 200);
        const phoneticAudio = await synthesizePhoneticLiveSpeechBuffer(cleanCatch, shortLangCatch);
        if (phoneticAudio?.buffer && phoneticAudio.buffer.byteLength > 0) {
          setCachedTtsAudio(`${shortLangCatch}:${cleanCatch}`, phoneticAudio.buffer);
          res.setHeader('Content-Type', phoneticAudio.mimeType);
          res.setHeader('Cache-Control', 'public, max-age=3600');
          res.setHeader('X-Simplify-TTS-Cache', 'MISS');
          res.setHeader('X-Simplify-TTS-Component', 'simplify-phonetic-tts');
          res.send(phoneticAudio.buffer);
          return;
        }
      } catch {
        // proceed to standard error response
      }
    }
    if (
      err instanceof LiveInferenceError &&
      (err.errorCode === 'TTS_ENGINE_UNAVAILABLE' ||
        err.errorCode === 'INFERENCE_UNREACHABLE' ||
        err.errorCode === 'INFERENCE_TIMEOUT' ||
        err.errorCode === 'TTS_LANGUAGE_UNAVAILABLE' ||
        err.statusCode === 503 ||
        err.statusCode === 504)
    ) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(503).json({
        success: false,
        errorCode: strictInternal ? 'TTS_ENGINE_UNAVAILABLE' : 'SERVER_TTS_OFFLINE',
        useBrowserSpeechSynthesis: !strictInternal,
        error: sanitizeInternalDetail(
          err.message,
          'Le moteur interne de synthèse vocale (TTS) est actuellement indisponible.'
        ),
      });
      return;
    }
    sendLiveError(res, err);
  }
});

liveInterpreterRouter.post('/asr', liveAudioUpload.single('audio'), async (req: Request, res: Response) => {
  try {
    const auth = await verifyLiveInferenceAccess(req, res);
    if (!auth) return;

    const rl = checkSlidingWindowRateLimit(`asr:${auth.rateKey}`);
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSec));
      res.status(429).json({
        success: false,
        errorCode: 'RATE_LIMITED',
        error: 'Trop de requêtes audio. Veuillez patienter.',
      });
      return;
    }

    const file = req.file;
    if (!file || !file.buffer) {
      res.status(400).json({
        success: false,
        errorCode: 'MISSING_AUDIO_FILE',
        error: 'Fichier audio manquant dans la requête.',
      });
      return;
    }

    const bounds = inspectAudioPayloadBounds(file.buffer);
    if (!bounds.ok) {
      res.status(413).json({
        success: false,
        errorCode: bounds.errorCode || 'AUDIO_TOO_LARGE',
        error: bounds.error || 'Fichier audio hors limites.',
      });
      return;
    }

    const sourceLang = typeof req.body?.sourceLang === 'string' ? req.body.sourceLang : 'fr';
    const modelId = typeof req.body?.modelId === 'string' ? req.body.modelId : undefined;

    const result = await runInternalAsr({
      audioBuffer: file.buffer,
      mimeType: file.mimetype,
      sourceLang,
      modelId,
      sessionId: auth.sessionId,
    });

    res.json({ success: true, ...result });
  } catch (err) {
    if (
      err instanceof LiveInferenceError &&
      (err.errorCode === 'INFERENCE_UNREACHABLE' ||
        err.errorCode === 'INFERENCE_TIMEOUT' ||
        err.errorCode === 'ASR_ENGINE_UNAVAILABLE' ||
        err.statusCode === 503 ||
        err.statusCode === 504)
    ) {
      res.status(503).json({
        success: false,
        errorCode: 'ASR_ENGINE_UNAVAILABLE',
        error: sanitizeInternalDetail(
          err.message,
          'Le moteur interne de reconnaissance vocale (ASR) est actuellement indisponible.'
        ),
      });
      return;
    }
    sendLiveError(res, err);
  }
});

liveInterpreterRouter.post('/translate', async (req: Request, res: Response) => {
  try {
    const auth = await verifyLiveInferenceAccess(req, res);
    if (!auth) return;

    const rl = checkSlidingWindowRateLimit(`mt:${auth.rateKey}`);
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSec));
      res.status(429).json({
        success: false,
        errorCode: 'RATE_LIMITED',
        error: 'Trop de requêtes de traduction. Veuillez patienter.',
      });
      return;
    }

    const text = typeof req.body?.text === 'string' ? req.body.text : '';
    const sourceLang = typeof req.body?.sourceLang === 'string' ? req.body.sourceLang : '';
    const targetLang = typeof req.body?.targetLang === 'string' ? req.body.targetLang : '';
    const modelId = typeof req.body?.modelId === 'string' ? req.body.modelId : undefined;
    const recentContext =
      typeof req.body?.recentContext === 'string'
        ? req.body.recentContext.trim().slice(0, 400)
        : undefined;
    const rawGlossary = Array.isArray(req.body?.glossary) ? req.body.glossary : [];
    const glossary = rawGlossary
      .slice(0, 60)
      .map((item: unknown) => {
        if (!item || typeof item !== 'object') return null;
        const rec = item as { heard?: unknown; expected?: unknown; targetTranslation?: unknown };
        const heard = typeof rec.heard === 'string' ? rec.heard.trim().slice(0, 80) : '';
        const expected = typeof rec.expected === 'string' ? rec.expected.trim().slice(0, 80) : '';
        const targetTranslation =
          typeof rec.targetTranslation === 'string'
            ? rec.targetTranslation.trim().slice(0, 80) || undefined
            : undefined;
        if (!heard || !expected) return null;
        return { heard, expected, targetTranslation };
      })
      .filter((x): x is { heard: string; expected: string; targetTranslation: string | undefined } => Boolean(x));
    const strictInternal = isStrictInternalRequest(req);

    if (!sourceLang || !targetLang) {
      res.status(400).json({
        success: false,
        errorCode: 'MISSING_LANGUAGE_PAIR',
        error: 'Les champs sourceLang et targetLang sont obligatoires.',
      });
      return;
    }

    try {
      const internal = await runInternalTranslate({
        text,
        sourceLang,
        targetLang,
        modelId,
        sessionId: auth.sessionId,
      });
      res.json({ success: true, ...internal });
      return;
    } catch (err) {
      if (strictInternal) {
        if (
          err instanceof LiveInferenceError &&
          (err.errorCode === 'MT_ENGINE_UNAVAILABLE' ||
            err.errorCode === 'INFERENCE_UNREACHABLE' ||
            err.errorCode === 'INFERENCE_TIMEOUT' ||
            err.statusCode === 503 ||
            err.statusCode === 504)
        ) {
          res.status(503).json({
            success: false,
            errorCode: 'MT_ENGINE_UNAVAILABLE',
            error: sanitizeInternalDetail(
              err.message,
              'Le moteur interne de traduction (MT) est actuellement indisponible.'
            ),
          });
          return;
        }
        throw err;
      }

      if (
        err instanceof LiveInferenceError &&
        err.errorCode !== 'INFERENCE_UNREACHABLE' &&
        err.errorCode !== 'INFERENCE_TIMEOUT' &&
        err.errorCode !== 'MT_ENGINE_UNAVAILABLE'
      ) {
        throw err;
      }
    }

    // Non-strict hybrid mode fallback to in-process Node ONNX / neural MT
    const nodeOnnxResult = await translateSingleServerDetailed({
      text,
      sourceLang,
      targetLang,
      modelId,
      glossary: glossary.length > 0 ? glossary : undefined,
      recentContext,
    });
    res.json({ success: true, ...nodeOnnxResult });
  } catch (err) {
    sendLiveError(res, err);
  }
});

liveInterpreterRouter.post('/tts', async (req: Request, res: Response) => {
  try {
    const auth = await verifyLiveInferenceAccess(req, res);
    if (!auth) return;

    const rl = checkSlidingWindowRateLimit(`tts:${auth.rateKey}`);
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSec));
      res.status(429).json({
        success: false,
        errorCode: 'RATE_LIMITED',
        error: 'Trop de requêtes de synthèse vocale. Veuillez patienter.',
      });
      return;
    }

    const text = typeof req.body?.text === 'string' ? req.body.text : '';
    const lang = typeof req.body?.lang === 'string' ? req.body.lang : '';
    const voiceComponentId =
      typeof req.body?.voiceComponentId === 'string' ? req.body.voiceComponentId : undefined;

    if (!lang) {
      res.status(400).json({
        success: false,
        errorCode: 'MISSING_LANGUAGE',
        error: 'Le champ lang est obligatoire.',
      });
      return;
    }

    const result = await runInternalTts({
      text,
      lang,
      voiceComponentId,
      sessionId: auth.sessionId,
    });
    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('X-Simplify-TTS-Component', result.componentId);
    res.setHeader('X-Simplify-License', result.license);
    res.send(result.audioWav);
  } catch (err) {
    if (
      err instanceof LiveInferenceError &&
      (err.errorCode === 'TTS_ENGINE_UNAVAILABLE' ||
        err.errorCode === 'INFERENCE_UNREACHABLE' ||
        err.errorCode === 'INFERENCE_TIMEOUT' ||
        err.statusCode === 503 ||
        err.statusCode === 504)
    ) {
      res.status(503).json({
        success: false,
        errorCode: 'TTS_ENGINE_UNAVAILABLE',
        error: sanitizeInternalDetail(
          err.message,
          'Le moteur interne de synthèse vocale (TTS) est actuellement indisponible.'
        ),
      });
      return;
    }
    sendLiveError(res, err);
  }
});
