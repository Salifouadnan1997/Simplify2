/**
 * Simplify Live — Server-Authoritative Session Store & Socket.IO Gateway (/live-interpreter)
 *
 * Implements real-time bidirectional synchronization for Mode B (Bilingual Conversation
 * & Multilingual Simultaneous Meeting Room) with:
 * - Multi-participant identity registry & reconnection recovery
 * - 5-state continuous microphone & active speaker conflict tracking
 * - Ordered "Lever la main" queue & Moderator floor control ('free' | 'moderated')
 * - Parallel server-cached multi-target translation (`translationsByLang`)
 * - Idempotent turn/subtitle updates, room isolation, barge-in broadcast, & Firestore sync
 */

import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Server as SocketIOServer, Namespace, Socket } from 'socket.io';
import type {
  ConferenceAccessMode,
  ConferenceAccessState,
  ConferenceMetadata,
  ConferenceSchedulingMethod,
  ConferenceStatus,
  LiveSubtitleEntry,
  MeetingCollaboratorPermission,
  MeetingCollaboratorRecord,
  MeetingModerationMode,
  MeetingParticipant,
  MeetingParticipantRole,
  MeetingRole,
  ParticipantMicState,
  RaiseHandEntry,
  SpeakRequestStatus,
  WaitingParticipantEntry,
} from '../../../src/modules/simplify-live/types/liveTypes.ts';
import {
  CONFERENCE_ENDED_EXPIRED_MESSAGE,
  DEFAULT_CONFERENCE_TIMEZONE,
  buildScheduledNotOpenMessage,
  formatTimeInTimezone,
  normalizeTimezone,
} from './conferenceTimezone.ts';
import { translateMultiTargetServer } from './liveServerMt.ts';
import {
  MEETING_COLLABORATOR_PERMISSIONS,
  appendMeetingAuditLog,
  loadMeetingFromDb,
  persistMeetingToDb,
  revokeMeetingCollaboratorInDb,
  sanitizeMeetingPermissions,
  upsertMeetingCollaboratorInDb,
  upsertMeetingParticipantInDb,
} from './meetingPersistenceStore.ts';

export type LiveSpeakerRole = 'user' | 'interlocutor';
export type LiveRoomTurnPhase = 'idle' | 'listening' | 'processing' | 'speaking';

export interface VerifiedLiveSocketUser {
  uid: string;
  email: string;
  userId?: number | null;
}

let socketTokenVerifier: ((token: string) => Promise<VerifiedLiveSocketUser | null>) | null = null;

export function configureLiveSocketTokenVerifier(
  verifier: (token: string) => Promise<VerifiedLiveSocketUser | null>
): void {
  socketTokenVerifier = verifier;
}

export type ModeratorActionType =
  | 'grant_floor'
  | 'revoke_floor'
  | 'reject_speak_request'
  | 'mute_participant'
  | 'mute_all_participants'
  | 'unmute_all_participants'
  | 'close_turn'
  | 'set_moderation_mode'
  | 'toggle_entries_lock'
  | 'toggle_speak_requests'
  | 'clear_hands'
  | 'admit_participant'
  | 'reject_participant'
  | 'kick_participant';

export interface ModeratorActionPayload {
  action: ModeratorActionType;
  targetParticipantId?: string;
  moderationMode?: MeetingModerationMode;
  entriesLocked?: boolean;
  speakRequestsEnabled?: boolean;
}

export interface LiveSessionState {
  sessionId: string;
  guestToken: string;
  hostKey: string;
  ownerUid: string | null;
  ownerUserId: number | null;
  ownerEmail: string;
  title: string;
  description: string;
  organizerName: string;
  timezone: string;
  schedulingMethod: ConferenceSchedulingMethod;
  isScheduled: boolean;
  scheduledDate?: string;
  startTime?: string;
  endTime?: string;
  durationMinutes?: number;
  scheduledStartAt: number | null;
  scheduledEndAt: number | null;
  status: ConferenceStatus;
  accessMode: ConferenceAccessMode;
  entriesLocked: boolean;
  speakRequestsEnabled: boolean;
  allMicsMuted: boolean;
  linkRevoked: boolean;
  startedAt: number | null;
  endedAt: number | null;
  endedReason: 'scheduled_end' | 'organizer_ended' | 'cancelled' | null;
  sentWarnings: number[];
  waitingParticipants: Record<string, WaitingParticipantEntry>;
  admittedParticipantIds: string[];
  rejectedParticipantIds: string[];
  kickedParticipantIds: string[];
  revokedMicParticipantIds: string[];
  collaborators: Record<string, MeetingCollaboratorRecord>;
  userLang: string;
  interlocutorLang: string;
  autoAlternate: boolean;
  moderationMode: MeetingModerationMode;
  hostParticipantId: string | null;
  floorHolderId: string | null;
  activeSpeakerIds: string[];
  participants: Record<string, MeetingParticipant>;
  raiseHandQueue: RaiseHandEntry[];
  sequenceCounter: number;
  activeSpeaker: LiveSpeakerRole | null;
  turnPhase: LiveRoomTurnPhase;
  turns: LiveSubtitleEntry[];
  participantCount: number;
  hostSeenAt: number;
  guestSeenAt: number;
  clearedAt: number;
  createdAt: number;
  updatedAt: number;
}

const SESSION_TTL_MS = 3 * 60 * 60 * 1000; // 3 hours for unscheduled idle rooms
const ENDED_RETENTION_MS = 7 * 24 * 60 * 60 * 1000; // 7 days so expired links show proper message
const SCHEDULED_MAX_AHEAD_MS = 30 * 24 * 60 * 60 * 1000; // 30 days ahead
const MAX_TURNS_PER_SESSION = 250;
const PRESENCE_ACTIVE_WINDOW_MS = 30000;

function isSessionExpiredInMemory(session: LiveSessionState, now = Date.now()): boolean {
  if (session.status === 'ENDED' || session.status === 'CANCELLED') {
    const ref = session.endedAt || session.updatedAt || session.createdAt;
    return now - ref > ENDED_RETENTION_MS;
  }
  if (session.status === 'SCHEDULED' && session.scheduledEndAt) {
    return now > session.scheduledEndAt + ENDED_RETENTION_MS;
  }
  if (session.isScheduled && session.scheduledEndAt) {
    return now > session.scheduledEndAt + ENDED_RETENTION_MS;
  }
  if (now - session.createdAt > SCHEDULED_MAX_AHEAD_MS) {
    return now - session.updatedAt > SESSION_TTL_MS;
  }
  return now - session.updatedAt > SESSION_TTL_MS;
}

function forceStopActiveMicsAndTurns(session: LiveSessionState): string[] {
  const mutedIds: string[] = [];
  for (const p of Object.values(session.participants || {})) {
    if (
      p.micState === 'speaking' ||
      p.micState === 'mic_enabled' ||
      p.micState === 'paused_silence'
    ) {
      p.micState = 'turn_ended';
      mutedIds.push(p.id);
    }
  }
  session.activeSpeakerIds = [];
  session.floorHolderId = null;
  session.activeSpeaker = null;
  session.turnPhase = 'idle';
  return mutedIds;
}

export interface LifecycleEvaluationResult {
  changed: boolean;
  openedNow: boolean;
  endedNow: boolean;
  warningMinutes: number | null;
  forceMutedIds: string[];
}

export function evaluateConferenceLifecycle(
  session: LiveSessionState,
  now = Date.now()
): LifecycleEvaluationResult {
  let changed = false;
  let openedNow = false;
  let endedNow = false;
  let warningMinutes: number | null = null;
  let forceMutedIds: string[] = [];

  if (!Array.isArray(session.sentWarnings)) {
    session.sentWarnings = [];
  }

  if (session.status === 'CANCELLED' || session.status === 'ENDED') {
    return { changed: false, openedNow: false, endedNow: false, warningMinutes: null, forceMutedIds: [] };
  }

  // Transition SCHEDULED -> OPEN (or directly ENDED if end passed)
  if (session.status === 'SCHEDULED' && session.scheduledStartAt && now >= session.scheduledStartAt) {
    if (session.scheduledEndAt && now >= session.scheduledEndAt) {
      session.status = 'ENDED';
      session.endedAt = now;
      session.endedReason = 'scheduled_end';
      session.updatedAt = now;
      forceMutedIds = forceStopActiveMicsAndTurns(session);
      changed = true;
      endedNow = true;
      return { changed, openedNow, endedNow, warningMinutes, forceMutedIds };
    }
    session.status = 'OPEN';
    session.updatedAt = now;
    changed = true;
    openedNow = true;
  }

  // Evaluate end time & pre-end warnings (15 min, 5 min, 1 min)
  if ((session.status === 'OPEN' || session.status === 'LIVE') && session.scheduledEndAt) {
    const remainingMs = session.scheduledEndAt - now;
    if (remainingMs <= 0) {
      session.status = 'ENDED';
      session.endedAt = now;
      session.endedReason = 'scheduled_end';
      session.updatedAt = now;
      forceMutedIds = forceStopActiveMicsAndTurns(session);
      changed = true;
      endedNow = true;
      return { changed, openedNow, endedNow, warningMinutes, forceMutedIds };
    }

    const totalMs = Math.max(
      0,
      session.scheduledEndAt -
        (session.scheduledStartAt || session.startedAt || session.createdAt)
    );
    const thresholds = [15, 5, 1];
    const eligibleToTrigger: number[] = [];

    for (const w of thresholds) {
      if (session.sentWarnings.includes(w)) continue;
      // Avoid spurious 15-min warning right at the start of a 5-min or 10-min meeting
      const minTotalRequiredMs = w === 1 ? 120_000 : (w + 1) * 60_000;
      if (totalMs < minTotalRequiredMs) {
        session.sentWarnings.push(w);
        changed = true;
        continue;
      }
      if (remainingMs <= w * 60_000) {
        eligibleToTrigger.push(w);
      }
    }

    if (eligibleToTrigger.length > 0) {
      // Emit the most urgent newly crossed threshold; mark skipped larger ones as sent
      const targetW = Math.min(...eligibleToTrigger);
      for (const w of eligibleToTrigger) {
        if (!session.sentWarnings.includes(w)) {
          session.sentWarnings.push(w);
        }
      }
      warningMinutes = targetW;
      session.updatedAt = now;
      changed = true;
    }
  }

  return { changed, openedNow, endedNow, warningMinutes, forceMutedIds };
}

interface FirestoreSessionConfig {
  projectId: string;
  databaseId: string;
  apiKey: string;
}

let cachedFsConfig: FirestoreSessionConfig | null | undefined;

function getFirestoreSessionConfig(): FirestoreSessionConfig | null {
  if (String(process.env.SIMPLIFY_STAGING_ISOLATED || '').trim().toLowerCase() === 'true') {
    cachedFsConfig = null;
    return null;
  }
  if (cachedFsConfig !== undefined) return cachedFsConfig;
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(cfgPath)) {
      cachedFsConfig = null;
      return null;
    }
    const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
    if (raw?.projectId && raw?.firestoreDatabaseId && raw?.apiKey) {
      cachedFsConfig = {
        projectId: String(raw.projectId),
        databaseId: String(raw.firestoreDatabaseId),
        apiKey: String(raw.apiKey),
      };
      return cachedFsConfig;
    }
  } catch {
    // Ignore config read errors
  }
  cachedFsConfig = null;
  return null;
}

function getFirestoreSessionDocUrl(sessionId: string): string | null {
  const cfg = getFirestoreSessionConfig();
  if (!cfg) return null;
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    cfg.projectId
  )}/databases/${encodeURIComponent(
    cfg.databaseId
  )}/documents/live_sessions/${encodeURIComponent(sessionId)}?key=${encodeURIComponent(
    cfg.apiKey
  )}`;
}

function normalizeMicState(raw: unknown): ParticipantMicState {
  if (
    raw === 'mic_enabled' ||
    raw === 'speaking' ||
    raw === 'paused_silence' ||
    raw === 'turn_ended' ||
    raw === 'floor_yielded'
  ) {
    return raw;
  }
  return 'turn_ended';
}

function computeActiveSpeakerIds(participants: Record<string, MeetingParticipant>): string[] {
  return Object.values(participants)
    .filter((p) => p.connected && p.micState === 'speaking')
    .map((p) => p.id);
}

function computeEffectiveParticipants(session: LiveSessionState, socketRoomCount = 0): number {
  const now = Date.now();
  const connectedRegistryCount = Object.values(session.participants || {}).filter(
    (p) => p.connected || now - (p.lastSeenAt || 0) < PRESENCE_ACTIVE_WINDOW_MS
  ).length;

  let heartbeatCount = 0;
  if (session.hostSeenAt && now - session.hostSeenAt < PRESENCE_ACTIVE_WINDOW_MS) {
    heartbeatCount += 1;
  }
  if (session.guestSeenAt && now - session.guestSeenAt < PRESENCE_ACTIVE_WINDOW_MS) {
    heartbeatCount += 1;
  }
  return Math.max(1, socketRoomCount, connectedRegistryCount, heartbeatCount);
}

function sortTurnsChronologically(turns: LiveSubtitleEntry[]): LiveSubtitleEntry[] {
  return turns.slice().sort((a, b) => {
    const seqA = typeof a.sequenceNumber === 'number' ? a.sequenceNumber : 0;
    const seqB = typeof b.sequenceNumber === 'number' ? b.sequenceNumber : 0;
    if (seqA > 0 && seqB > 0 && seqA !== seqB) {
      return seqA - seqB;
    }
    return a.createdAt - b.createdAt;
  });
}

export function mergeSessionStates(
  local: LiveSessionState,
  remote: LiveSessionState
): LiveSessionState {
  const latestClear = Math.max(local.clearedAt || 0, remote.clearedAt || 0);
  const turnMap = new Map<string, LiveSubtitleEntry>();

  for (const t of [...(local.turns || []), ...(remote.turns || [])]) {
    if (!t?.id) continue;
    if (latestClear > 0 && t.createdAt < latestClear) continue;
    const prev = turnMap.get(t.id);
    if (!prev) {
      turnMap.set(t.id, t);
    } else if (prev.isPartial && !t.isPartial) {
      turnMap.set(t.id, {
        ...prev,
        ...t,
        translationsByLang: {
          ...(prev.translationsByLang || {}),
          ...(t.translationsByLang || {}),
        },
      });
    } else if (!prev.isPartial && t.isPartial) {
      // keep finalized
    } else {
      turnMap.set(t.id, {
        ...prev,
        ...t,
        translationsByLang: {
          ...(prev.translationsByLang || {}),
          ...(t.translationsByLang || {}),
        },
      });
    }
  }

  const mergedTurns = sortTurnsChronologically(Array.from(turnMap.values())).slice(
    -MAX_TURNS_PER_SESSION
  );

  const mergedParticipants: Record<string, MeetingParticipant> = {};
  for (const [id, p] of Object.entries(remote.participants || {})) {
    if (p?.id) mergedParticipants[id] = p;
  }
  for (const [id, p] of Object.entries(local.participants || {})) {
    if (!p?.id) continue;
    const existing = mergedParticipants[id];
    if (!existing || (p.lastSeenAt || 0) >= (existing.lastSeenAt || 0)) {
      mergedParticipants[id] = p;
    }
  }

  const queueMap = new Map<string, RaiseHandEntry>();
  for (const entry of [...(remote.raiseHandQueue || []), ...(local.raiseHandQueue || [])]) {
    if (!entry?.participantId) continue;
    const participant = mergedParticipants[entry.participantId];
    if (participant && participant.handRaised === false) continue;
    const existing = queueMap.get(entry.participantId);
    if (!existing || entry.requestedAt < existing.requestedAt) {
      queueMap.set(entry.participantId, entry);
    }
  }
  const mergedQueue = Array.from(queueMap.values()).sort(
    (a, b) => a.requestedAt - b.requestedAt
  );

  const newer = (remote.updatedAt || 0) >= (local.updatedAt || 0) ? remote : local;
  const hostSeenAt = Math.max(local.hostSeenAt || 0, remote.hostSeenAt || 0);
  const guestSeenAt = Math.max(local.guestSeenAt || 0, remote.guestSeenAt || 0);

  const admittedSet = new Set<string>([
    ...(local.admittedParticipantIds || []),
    ...(remote.admittedParticipantIds || []),
  ]);
  const rejectedSet = new Set<string>([
    ...(local.rejectedParticipantIds || []),
    ...(remote.rejectedParticipantIds || []),
  ]);
  const kickedSet = new Set<string>([
    ...(local.kickedParticipantIds || []),
    ...(remote.kickedParticipantIds || []),
  ]);
  const waitingMerged: Record<string, WaitingParticipantEntry> = {
    ...(remote.waitingParticipants || {}),
    ...(local.waitingParticipants || {}),
  };
  for (const id of [...admittedSet, ...rejectedSet, ...kickedSet]) {
    delete waitingMerged[id];
  }

  const merged: LiveSessionState = {
    sessionId: local.sessionId || remote.sessionId,
    guestToken: newer.guestToken || local.guestToken || remote.guestToken,
    hostKey: local.hostKey || remote.hostKey || '',
    ownerUid: newer.ownerUid ?? local.ownerUid ?? remote.ownerUid ?? null,
    ownerUserId: newer.ownerUserId ?? local.ownerUserId ?? remote.ownerUserId ?? null,
    ownerEmail: newer.ownerEmail || local.ownerEmail || remote.ownerEmail || '',
    title: newer.title || local.title || 'Conférence Simplify Interpret',
    description: newer.description ?? local.description ?? '',
    organizerName: newer.organizerName || local.organizerName || 'Organisateur',
    timezone: normalizeTimezone(newer.timezone || local.timezone),
    schedulingMethod: newer.schedulingMethod || local.schedulingMethod || 'duration',
    isScheduled: Boolean(newer.isScheduled ?? local.isScheduled),
    scheduledDate: newer.scheduledDate || local.scheduledDate,
    startTime: newer.startTime || local.startTime,
    endTime: newer.endTime || local.endTime,
    durationMinutes: newer.durationMinutes ?? local.durationMinutes,
    scheduledStartAt: newer.scheduledStartAt ?? local.scheduledStartAt ?? null,
    scheduledEndAt: newer.scheduledEndAt ?? local.scheduledEndAt ?? null,
    status: newer.status || local.status || 'OPEN',
    accessMode: newer.accessMode || local.accessMode || 'free',
    entriesLocked: Boolean(newer.entriesLocked ?? local.entriesLocked ?? false),
    speakRequestsEnabled:
      newer.speakRequestsEnabled ?? local.speakRequestsEnabled ?? true,
    allMicsMuted: Boolean(newer.allMicsMuted ?? local.allMicsMuted ?? false),
    linkRevoked: Boolean(newer.linkRevoked),
    startedAt: newer.startedAt ?? local.startedAt ?? null,
    endedAt: newer.endedAt ?? local.endedAt ?? null,
    endedReason: newer.endedReason ?? local.endedReason ?? null,
    sentWarnings: Array.from(new Set([...(local.sentWarnings || []), ...(remote.sentWarnings || [])])),
    waitingParticipants: waitingMerged,
    admittedParticipantIds: Array.from(admittedSet),
    rejectedParticipantIds: Array.from(rejectedSet),
    kickedParticipantIds: Array.from(kickedSet),
    revokedMicParticipantIds: Array.from(
      new Set([
        ...(local.revokedMicParticipantIds || []),
        ...(remote.revokedMicParticipantIds || []),
      ])
    ),
    collaborators: {
      ...(remote.collaborators || {}),
      ...(local.collaborators || {}),
      ...(newer.collaborators || {}),
    },
    userLang: newer.userLang || local.userLang || 'fr',
    interlocutorLang: newer.interlocutorLang || local.interlocutorLang || 'en',
    autoAlternate: Boolean(newer.autoAlternate),
    moderationMode: newer.moderationMode || local.moderationMode || 'free',
    hostParticipantId: newer.hostParticipantId || local.hostParticipantId || null,
    floorHolderId: newer.floorHolderId ?? null,
    activeSpeakerIds: computeActiveSpeakerIds(mergedParticipants),
    participants: mergedParticipants,
    raiseHandQueue: mergedQueue,
    sequenceCounter: Math.max(local.sequenceCounter || 0, remote.sequenceCounter || 0),
    activeSpeaker: newer.activeSpeaker ?? null,
    turnPhase: newer.turnPhase || 'idle',
    turns: mergedTurns,
    participantCount: 1,
    hostSeenAt,
    guestSeenAt,
    clearedAt: latestClear,
    createdAt: Math.min(local.createdAt || Date.now(), remote.createdAt || Date.now()),
    updatedAt: Math.max(local.updatedAt || 0, remote.updatedAt || 0),
  };

  merged.participantCount = computeEffectiveParticipants(merged);
  return merged;
}

async function saveSessionToFirestore(session: LiveSessionState): Promise<void> {
  const url = getFirestoreSessionDocUrl(session.sessionId);
  if (!url) return;
  try {
    const serialized = JSON.stringify(session);
    await fetch(url, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fields: {
          sessionId: { stringValue: session.sessionId },
          guestToken: { stringValue: session.guestToken },
          updatedAt: { integerValue: String(session.updatedAt) },
          payloadJson: { stringValue: serialized },
        },
      }),
    });
  } catch {
    // Non-blocking persistence fallback
  }
}

async function loadSessionFromFirestore(sessionId: string): Promise<LiveSessionState | null> {
  const url = getFirestoreSessionDocUrl(sessionId);
  if (!url) return null;
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const doc: { fields?: { payloadJson?: { stringValue?: string } } } = await res.json();
    const rawJson = doc?.fields?.payloadJson?.stringValue;
    if (typeof rawJson !== 'string' || !rawJson) return null;
    const parsed = JSON.parse(rawJson) as LiveSessionState;
    if (!parsed?.sessionId || !parsed?.guestToken) return null;
    parsed.participants = parsed.participants || {};
    parsed.raiseHandQueue = Array.isArray(parsed.raiseHandQueue) ? parsed.raiseHandQueue : [];
    parsed.activeSpeakerIds = computeActiveSpeakerIds(parsed.participants);
    parsed.moderationMode = parsed.moderationMode || 'free';
    parsed.sequenceCounter = parsed.sequenceCounter || 0;
    parsed.hostKey = parsed.hostKey || '';
    parsed.title = parsed.title || 'Conférence Simplify Interpret';
    parsed.description = parsed.description || '';
    parsed.organizerName = parsed.organizerName || 'Organisateur';
    parsed.timezone = normalizeTimezone(parsed.timezone);
    parsed.schedulingMethod = parsed.schedulingMethod || 'duration';
    parsed.isScheduled = Boolean(parsed.isScheduled);
    parsed.scheduledStartAt = parsed.scheduledStartAt ?? null;
    parsed.scheduledEndAt = parsed.scheduledEndAt ?? null;
    parsed.status = parsed.status || 'OPEN';
    parsed.accessMode = parsed.accessMode === 'waiting_room' ? 'waiting_room' : 'free';
    parsed.linkRevoked = Boolean(parsed.linkRevoked);
    parsed.startedAt = parsed.startedAt ?? null;
    parsed.endedAt = parsed.endedAt ?? null;
    parsed.endedReason = parsed.endedReason ?? null;
    parsed.sentWarnings = Array.isArray(parsed.sentWarnings) ? parsed.sentWarnings : [];
    parsed.waitingParticipants = parsed.waitingParticipants || {};
    parsed.admittedParticipantIds = Array.isArray(parsed.admittedParticipantIds)
      ? parsed.admittedParticipantIds
      : [];
    parsed.rejectedParticipantIds = Array.isArray(parsed.rejectedParticipantIds)
      ? parsed.rejectedParticipantIds
      : [];
    parsed.kickedParticipantIds = Array.isArray(parsed.kickedParticipantIds)
      ? parsed.kickedParticipantIds
      : [];
    return parsed;
  } catch {
    return null;
  }
}

export interface ConferenceAccessEvaluation {
  accessState: ConferenceAccessState;
  allowed: boolean;
  isHost: boolean;
  session: LiveSessionState | null;
  message?: string;
  serverNow: number;
}

export class LiveSessionStore {
  private readonly sessions = new Map<string, LiveSessionState>();

  public pruneExpired(now = Date.now()): void {
    for (const [id, session] of this.sessions.entries()) {
      if (isSessionExpiredInMemory(session, now)) {
        this.sessions.delete(id);
      }
    }
  }

  public getAllActiveSessions(): LiveSessionState[] {
    return Array.from(this.sessions.values());
  }

  public deleteSession(sessionId: string): boolean {
    if (!sessionId) return false;
    return this.sessions.delete(sessionId);
  }

  public async persistSessionToDbNow(session: LiveSessionState): Promise<void> {
    if (!session.ownerUid) return;
    await persistMeetingToDb({
      sessionId: session.sessionId,
      ownerUserId: session.ownerUserId,
      ownerUid: session.ownerUid,
      ownerEmail: session.ownerEmail,
      organizerName: session.organizerName,
      title: session.title,
      description: session.description,
      guestToken: session.guestToken,
      hostKey: session.hostKey,
      timezone: session.timezone,
      schedulingMethod: session.schedulingMethod,
      isScheduled: session.isScheduled,
      scheduledDate: session.scheduledDate ?? null,
      startTime: session.startTime ?? null,
      endTime: session.endTime ?? null,
      durationMinutes: session.durationMinutes ?? null,
      scheduledStartAt: session.scheduledStartAt,
      scheduledEndAt: session.scheduledEndAt,
      status: session.status,
      accessMode: session.accessMode === 'waiting_room' ? 'waiting_room' : 'open',
      entriesLocked: session.entriesLocked,
      speakRequestsEnabled: session.speakRequestsEnabled,
      allMicsMuted: session.allMicsMuted,
      moderationMode: session.moderationMode,
      userLang: session.userLang,
      interlocutorLang: session.interlocutorLang,
      settings: {
        autoAlternate: session.autoAlternate,
        linkRevoked: session.linkRevoked,
        hostParticipantId: session.hostParticipantId,
      },
      turns: session.turns,
      participantCount: computeEffectiveParticipants(session),
      startedAt: session.startedAt,
      endedAt: session.endedAt,
      endedReason: session.endedReason,
      lastActivityAt: session.updatedAt,
    });
  }

  private persistAllStores(session: LiveSessionState): void {
    void saveSessionToFirestore(session);
    if (session.ownerUid) {
      void this.persistSessionToDbNow(session);
    }
  }

  public computeParticipantMicAllowed(
    session: LiveSessionState,
    participant: Pick<MeetingParticipant, 'id' | 'meetingRole' | 'role' | 'firebaseUid'>
  ): boolean {
    if (session.status === 'ENDED' || session.status === 'CANCELLED') {
      return false;
    }
    const isOrg =
      participant.meetingRole === 'organizer' ||
      (Boolean(session.ownerUid) && participant.firebaseUid === session.ownerUid) ||
      (Boolean(session.hostParticipantId) && participant.id === session.hostParticipantId && !session.ownerUid);
    if (isOrg) return true;

    if (session.floorHolderId === participant.id) return true;
    if (session.allMicsMuted) return false;
    if ((session.revokedMicParticipantIds || []).includes(participant.id)) return false;
    if (session.moderationMode === 'moderated') {
      return false;
    }
    return true;
  }

  public syncAllParticipantPermissions(session: LiveSessionState): void {
    const collaborators = session.collaborators || {};
    for (const p of Object.values(session.participants || {})) {
      const isOrg =
        (Boolean(session.ownerUid) && p.firebaseUid === session.ownerUid) ||
        p.meetingRole === 'organizer';
      if (isOrg) {
        p.meetingRole = 'organizer';
        p.role = 'moderator';
        p.collaboratorPermissions = [...MEETING_COLLABORATOR_PERMISSIONS];
      } else {
        const activeCollab =
          (collaborators[p.id]?.status === 'active' ? collaborators[p.id] : null) ||
          (p.firebaseUid
            ? Object.values(collaborators).find(
                (c) => c.status === 'active' && c.firebaseUid && c.firebaseUid === p.firebaseUid
              ) || null
            : null);
        if (activeCollab) {
          p.meetingRole = 'collaborator';
          p.role = 'participant';
          p.collaboratorPermissions = sanitizeMeetingPermissions(activeCollab.permissions);
        } else {
          p.meetingRole = 'participant';
          p.role = 'participant';
          p.collaboratorPermissions = [];
        }
      }
      p.micAllowed = this.computeParticipantMicAllowed(session, p);
    }
  }

  public createSession(params: {
    userLang: string;
    interlocutorLang: string;
    autoAlternate?: boolean;
    moderationMode?: MeetingModerationMode;
    hostParticipantId?: string;
    hostName?: string;
    ownerUid?: string | null;
    ownerUserId?: number | null;
    ownerEmail?: string;
    title?: string;
    description?: string;
    timezone?: string;
    schedulingMethod?: ConferenceSchedulingMethod;
    isScheduled?: boolean;
    scheduledDate?: string;
    startTime?: string;
    endTime?: string;
    durationMinutes?: number;
    scheduledStartAt?: number | null;
    scheduledEndAt?: number | null;
    accessMode?: ConferenceAccessMode;
  }): LiveSessionState {
    this.pruneExpired();
    const sessionId = `sl_${crypto.randomBytes(6).toString('hex')}`;
    const guestToken = crypto.randomBytes(16).toString('hex');
    const hostKey = crypto.randomBytes(16).toString('hex');
    const now = Date.now();
    let userLang = (params.userLang || 'fr').toLowerCase().trim();
    let interlocutorLang = (params.interlocutorLang || 'en').toLowerCase().trim();
    if (userLang === interlocutorLang) {
      interlocutorLang = userLang === 'fr' ? 'en' : 'fr';
    }

    const organizerName = (params.hostName || 'Organisateur').trim().slice(0, 64);
    const participants: Record<string, MeetingParticipant> = {};
    const hostId = (params.hostParticipantId || '').trim() || null;
    if (hostId) {
      participants[hostId] = {
        id: hostId,
        name: organizerName,
        spokenLang: userLang,
        targetLang: userLang,
        role: 'moderator',
        meetingRole: 'organizer',
        collaboratorPermissions: [...MEETING_COLLABORATOR_PERMISSIONS],
        firebaseUid: params.ownerUid || undefined,
        micAllowed: true,
        micState: 'turn_ended',
        speakRequestStatus: 'none',
        handRaised: false,
        handRaisedAt: null,
        connected: true,
        ttsEnabled: true,
        subtitlesOnly: false,
        joinedAt: now,
        lastSeenAt: now,
      };
    }

    const isScheduled = Boolean(params.isScheduled);
    const scheduledStartAt =
      typeof params.scheduledStartAt === 'number' && Number.isFinite(params.scheduledStartAt)
        ? params.scheduledStartAt
        : null;
    const scheduledEndAt =
      typeof params.scheduledEndAt === 'number' && Number.isFinite(params.scheduledEndAt)
        ? params.scheduledEndAt
        : null;

    let initialStatus: ConferenceStatus = 'LIVE';
    let startedAt: number | null = now;
    if (isScheduled && scheduledStartAt) {
      if (scheduledStartAt > now + 1000) {
        initialStatus = 'SCHEDULED';
        startedAt = null;
      } else {
        initialStatus = 'OPEN';
        startedAt = null;
      }
    }

    const session: LiveSessionState = {
      sessionId,
      guestToken,
      hostKey,
      ownerUid: params.ownerUid || null,
      ownerUserId: params.ownerUserId ?? null,
      ownerEmail: params.ownerEmail || '',
      title: (params.title || 'Conférence Simplify Interpret').trim().slice(0, 120),
      description: (params.description || '').trim().slice(0, 500),
      organizerName,
      timezone: normalizeTimezone(params.timezone || DEFAULT_CONFERENCE_TIMEZONE),
      schedulingMethod: params.schedulingMethod === 'end_time' ? 'end_time' : 'duration',
      isScheduled,
      scheduledDate: params.scheduledDate,
      startTime: params.startTime,
      endTime: params.endTime,
      durationMinutes: params.durationMinutes,
      scheduledStartAt,
      scheduledEndAt,
      status: initialStatus,
      accessMode: params.accessMode === 'waiting_room' ? 'waiting_room' : 'free',
      entriesLocked: false,
      speakRequestsEnabled: true,
      allMicsMuted: false,
      linkRevoked: false,
      startedAt,
      endedAt: null,
      endedReason: null,
      sentWarnings: [],
      waitingParticipants: {},
      admittedParticipantIds: hostId ? [hostId] : [],
      rejectedParticipantIds: [],
      kickedParticipantIds: [],
      revokedMicParticipantIds: [],
      collaborators: {},
      userLang,
      interlocutorLang,
      autoAlternate: params.autoAlternate ?? false,
      moderationMode: params.moderationMode === 'moderated' ? 'moderated' : 'free',
      hostParticipantId: hostId,
      floorHolderId: null,
      activeSpeakerIds: [],
      participants,
      raiseHandQueue: [],
      sequenceCounter: 0,
      activeSpeaker: null,
      turnPhase: 'idle',
      turns: [],
      participantCount: 1,
      hostSeenAt: now,
      guestSeenAt: 0,
      clearedAt: 0,
      createdAt: now,
      updatedAt: now,
    };
    this.sessions.set(sessionId, session);
    this.persistAllStores(session);
    if (hostId && session.ownerUid) {
      void upsertMeetingParticipantInDb({
        sessionId,
        participantId: hostId,
        firebaseUid: session.ownerUid,
        userId: session.ownerUserId,
        displayName: organizerName,
        spokenLang: userLang,
        targetLang: userLang,
        meetingRole: 'organizer',
        micAllowed: true,
        micState: 'turn_ended',
        speakRequestStatus: 'none',
        connected: true,
      });
    }
    return session;
  }

  public getSession(sessionId: string): LiveSessionState | null {
    const session = this.sessions.get(sessionId);
    if (!session) return null;
    if (isSessionExpiredInMemory(session)) {
      this.sessions.delete(sessionId);
      return null;
    }
    const evalRes = evaluateConferenceLifecycle(session);
    if (evalRes.changed) {
      void saveSessionToFirestore(session);
    }
    session.activeSpeakerIds = computeActiveSpeakerIds(session.participants);
    session.participantCount = computeEffectiveParticipants(session);
    return session;
  }

  public async loadSessionAsync(sessionId: string): Promise<LiveSessionState | null> {
    if (!sessionId) return null;
    const localFast = this.getSession(sessionId);
    if (localFast) return localFast;

    // 1. Hydrate from PostgreSQL (authoritative persistent store)
    const dbLoaded = await loadMeetingFromDb(sessionId);
    if (dbLoaded) {
      const m = dbLoaded.meeting;
      const collaboratorsMap: Record<string, MeetingCollaboratorRecord> = {};
      for (const c of dbLoaded.collaborators) {
        if (c.status === 'active') {
          collaboratorsMap[c.participantId] = {
            id: c.id,
            participantId: c.participantId,
            firebaseUid: c.firebaseUid,
            displayName: c.displayName,
            email: c.email,
            permissions: c.permissions,
            status: 'active',
            createdAt: c.createdAt,
            updatedAt: c.updatedAt,
          };
        }
      }
      const participantsMap: Record<string, MeetingParticipant> = {};
      for (const p of dbLoaded.participants) {
        participantsMap[p.participantId] = {
          id: p.participantId,
          name: p.displayName,
          spokenLang: p.spokenLang,
          targetLang: p.targetLang,
          role: p.meetingRole === 'organizer' ? 'moderator' : 'participant',
          meetingRole: p.meetingRole,
          firebaseUid: p.firebaseUid || undefined,
          micAllowed: p.micAllowed,
          micState: normalizeMicState(p.micState),
          speakRequestStatus: p.speakRequestStatus,
          handRaised: p.speakRequestStatus === 'pending',
          handRaisedAt: null,
          connected: false,
          ttsEnabled: true,
          subtitlesOnly: false,
          joinedAt: new Date(p.joinedAt).getTime(),
          lastSeenAt: new Date(p.lastSeenAt).getTime(),
        };
      }
      const hydrated: LiveSessionState = {
        sessionId: m.sessionId,
        guestToken: m.guestToken,
        hostKey: m.hostKey,
        ownerUid: m.ownerUid,
        ownerUserId: m.ownerUserId,
        ownerEmail: m.ownerEmail,
        title: m.title,
        description: m.description,
        organizerName: m.organizerName,
        timezone: normalizeTimezone(m.timezone),
        schedulingMethod: m.schedulingMethod === 'end_time' ? 'end_time' : 'duration',
        isScheduled: m.isScheduled,
        scheduledDate: m.scheduledDate ?? undefined,
        startTime: m.startTime ?? undefined,
        endTime: m.endTime ?? undefined,
        durationMinutes: m.durationMinutes ?? undefined,
        scheduledStartAt: m.scheduledStartAt ? new Date(m.scheduledStartAt).getTime() : null,
        scheduledEndAt: m.scheduledEndAt ? new Date(m.scheduledEndAt).getTime() : null,
        status: m.status,
        accessMode: m.accessMode === 'waiting_room' ? 'waiting_room' : 'free',
        entriesLocked: m.entriesLocked,
        speakRequestsEnabled: m.speakRequestsEnabled,
        allMicsMuted: m.allMicsMuted,
        linkRevoked: Boolean((m.settings as any)?.linkRevoked),
        startedAt: m.startedAt ? new Date(m.startedAt).getTime() : null,
        endedAt: m.endedAt ? new Date(m.endedAt).getTime() : null,
        endedReason: (m.endedReason as any) || null,
        sentWarnings: [],
        waitingParticipants: {},
        admittedParticipantIds: Object.keys(participantsMap),
        rejectedParticipantIds: [],
        kickedParticipantIds: [],
        revokedMicParticipantIds: [],
        collaborators: collaboratorsMap,
        userLang: m.userLang,
        interlocutorLang: m.interlocutorLang,
        autoAlternate: Boolean((m.settings as any)?.autoAlternate),
        moderationMode: m.moderationMode,
        hostParticipantId:
          typeof (m.settings as any)?.hostParticipantId === 'string'
            ? (m.settings as any).hostParticipantId
            : null,
        floorHolderId: null,
        activeSpeakerIds: [],
        participants: participantsMap,
        raiseHandQueue: [],
        sequenceCounter: Array.isArray(m.turns) ? m.turns.length : 0,
        activeSpeaker: null,
        turnPhase: 'idle',
        turns: Array.isArray(m.turns) ? (m.turns as LiveSubtitleEntry[]) : [],
        participantCount: m.participantCount,
        hostSeenAt: new Date(m.lastActivityAt).getTime(),
        guestSeenAt: 0,
        clearedAt: 0,
        createdAt: new Date(m.createdAt).getTime(),
        updatedAt: new Date(m.updatedAt).getTime(),
      };
      this.syncAllParticipantPermissions(hydrated);
      this.sessions.set(sessionId, hydrated);
      const evalRes = evaluateConferenceLifecycle(hydrated);
      if (evalRes.changed) {
        this.persistAllStores(hydrated);
      }
      return hydrated;
    }

    const remote = await loadSessionFromFirestore(sessionId);
    const latestLocal = this.getSession(sessionId);

    let resolved: LiveSessionState | null = null;
    if (latestLocal && remote) {
      resolved = mergeSessionStates(latestLocal, remote);
      this.sessions.set(sessionId, resolved);
    } else if (remote) {
      resolved = {
        ownerUid: null,
        ownerUserId: null,
        ownerEmail: '',
        entriesLocked: false,
        speakRequestsEnabled: true,
        allMicsMuted: false,
        revokedMicParticipantIds: [],
        collaborators: {},
        ...remote,
      };
      resolved.participantCount = computeEffectiveParticipants(resolved);
      this.sessions.set(sessionId, resolved);
    } else if (latestLocal) {
      resolved = latestLocal;
    }

    if (resolved) {
      const evalRes = evaluateConferenceLifecycle(resolved);
      if (evalRes.changed) {
        this.persistAllStores(resolved);
      }
    }
    return resolved;
  }

  public resolveActorAuthority(
    session: LiveSessionState,
    params: {
      hostKey?: string;
      actorParticipantId?: string;
      verifiedUid?: string | null;
    }
  ): {
    meetingRole: MeetingRole;
    isOrganizer: boolean;
    isCollaborator: boolean;
    permissions: MeetingCollaboratorPermission[];
  } {
    // 1. Authoritative Firebase owner match (ALWAYS wins, even via invite link or new tab!)
    if (session.ownerUid && params.verifiedUid && session.ownerUid === params.verifiedUid) {
      return {
        meetingRole: 'organizer',
        isOrganizer: true,
        isCollaborator: false,
        permissions: [...MEETING_COLLABORATOR_PERMISSIONS],
      };
    }

    // 2. If session has a persisted ownerUid and caller has a DIFFERENT verifiedUid, NEVER grant organizer via hostKey
    const callerIsDifferentAuthenticatedUser =
      Boolean(session.ownerUid) &&
      Boolean(params.verifiedUid) &&
      params.verifiedUid !== session.ownerUid;

    if (
      !callerIsDifferentAuthenticatedUser &&
      params.hostKey &&
      session.hostKey &&
      params.hostKey === session.hostKey
    ) {
      return {
        meetingRole: 'organizer',
        isOrganizer: true,
        isCollaborator: false,
        permissions: [...MEETING_COLLABORATOR_PERMISSIONS],
      };
    }

    // 3. Check active per-meeting collaborator delegation (strictly scoped to THIS sessionId)
    const collaborators = session.collaborators || {};
    const byPid =
      params.actorParticipantId && collaborators[params.actorParticipantId]?.status === 'active'
        ? collaborators[params.actorParticipantId]
        : null;
    const byUid =
      !byPid && params.verifiedUid
        ? Object.values(collaborators).find(
            (c) => c.status === 'active' && c.firebaseUid && c.firebaseUid === params.verifiedUid
          ) || null
        : null;

    const activeCollab = byPid || byUid;
    if (activeCollab) {
      return {
        meetingRole: 'collaborator',
        isOrganizer: false,
        isCollaborator: true,
        permissions: sanitizeMeetingPermissions(activeCollab.permissions),
      };
    }

    return {
      meetingRole: 'participant',
      isOrganizer: false,
      isCollaborator: false,
      permissions: [],
    };
  }

  public isHostAuthorized(
    session: LiveSessionState,
    params: { hostKey?: string; actorParticipantId?: string; verifiedUid?: string | null }
  ): boolean {
    return this.resolveActorAuthority(session, params).isOrganizer;
  }

  public async evaluateAccessAsync(params: {
    sessionId: string;
    guestToken?: string;
    participantId?: string;
    hostKey?: string;
    verifiedUid?: string | null;
    role?: LiveSpeakerRole;
  }): Promise<
    ConferenceAccessEvaluation & {
      meetingRole?: MeetingRole;
      permissions?: MeetingCollaboratorPermission[];
    }
  > {
    const now = Date.now();
    const session = await this.loadSessionAsync(params.sessionId);
    if (!session) {
      return {
        accessState: 'NOT_FOUND',
        allowed: false,
        isHost: false,
        meetingRole: 'participant',
        permissions: [],
        session: null,
        message: "Ce lien de conférence est invalide ou inexistant.",
        serverNow: now,
      };
    }

    const authority = this.resolveActorAuthority(session, {
      hostKey: params.hostKey,
      actorParticipantId: params.participantId,
      verifiedUid: params.verifiedUid,
    });
    const isHost = authority.isOrganizer;

    if (!isHost && (!params.guestToken || session.guestToken !== params.guestToken || session.linkRevoked)) {
      return {
        accessState: 'LINK_REVOKED',
        allowed: false,
        isHost: false,
        meetingRole: 'participant',
        permissions: [],
        session,
        message:
          "Ce lien d'invitation n'est plus valide ou a été révoqué par l'organisateur.",
        serverNow: now,
      };
    }

    if (session.status === 'CANCELLED') {
      return {
        accessState: 'CANCELLED',
        allowed: false,
        isHost,
        meetingRole: authority.meetingRole,
        permissions: authority.permissions,
        session,
        message: "Cette conférence a été annulée par l'organisateur.",
        serverNow: now,
      };
    }

    if (session.status === 'ENDED') {
      return {
        accessState: 'ENDED',
        allowed: isHost,
        isHost,
        meetingRole: authority.meetingRole,
        permissions: authority.permissions,
        session,
        message: CONFERENCE_ENDED_EXPIRED_MESSAGE,
        serverNow: now,
      };
    }

    if (session.status === 'SCHEDULED' && !isHost) {
      const startMs = session.scheduledStartAt || now;
      return {
        accessState: 'SCHEDULED',
        allowed: false,
        isHost: false,
        meetingRole: authority.meetingRole,
        permissions: authority.permissions,
        session,
        message: buildScheduledNotOpenMessage(startMs, session.timezone),
        serverNow: now,
      };
    }

    const pid = (params.participantId || '').trim();
    const alreadyInRoom = Boolean(pid && session.participants[pid]);
    if (!isHost && session.entriesLocked && !alreadyInRoom && !session.admittedParticipantIds.includes(pid)) {
      return {
        accessState: 'WAITING_APPROVAL',
        allowed: false,
        isHost: false,
        meetingRole: authority.meetingRole,
        permissions: authority.permissions,
        session,
        message: "Les nouvelles entrées sont verrouillées par l'organisateur.",
        serverNow: now,
      };
    }

    if (!isHost && pid) {
      if (session.kickedParticipantIds.includes(pid)) {
        return {
          accessState: 'KICKED',
          allowed: false,
          isHost: false,
          meetingRole: 'participant',
          permissions: [],
          session,
          message: "Vous avez été retiré de cette conférence par l'organisateur.",
          serverNow: now,
        };
      }
      if (session.rejectedParticipantIds.includes(pid)) {
        return {
          accessState: 'REJECTED',
          allowed: false,
          isHost: false,
          meetingRole: 'participant',
          permissions: [],
          session,
          message: "Votre demande d'accès à cette conférence a été refusée par l'organisateur.",
          serverNow: now,
        };
      }
      if (
        session.accessMode === 'waiting_room' &&
        !session.admittedParticipantIds.includes(pid)
      ) {
        return {
          accessState: 'WAITING_APPROVAL',
          allowed: false,
          isHost: false,
          meetingRole: authority.meetingRole,
          permissions: authority.permissions,
          session,
          message: "Vous êtes en salle d'attente. L'organisateur va valider votre entrée.",
          serverNow: now,
        };
      }
    }

    if (!isHost && session.accessMode === 'waiting_room' && !pid) {
      return {
        accessState: 'WAITING_APPROVAL',
        allowed: false,
        isHost: false,
        meetingRole: authority.meetingRole,
        permissions: authority.permissions,
        session,
        message: "Vous êtes en salle d'attente. L'organisateur va valider votre entrée.",
        serverNow: now,
      };
    }

    return {
      accessState: 'ADMITTED',
      allowed: true,
      isHost,
      meetingRole: authority.meetingRole,
      permissions: authority.permissions,
      session,
      serverNow: now,
    };
  }

  public verifyAccess(sessionId: string, guestToken?: string): LiveSessionState | null {
    const session = this.getSession(sessionId);
    if (!session) return null;
    if (session.linkRevoked) return null;
    if (guestToken && guestToken === session.guestToken) {
      return session;
    }
    return null;
  }

  public async verifyAccessAsync(
    sessionId: string,
    guestToken?: string
  ): Promise<LiveSessionState | null> {
    if (!sessionId || !guestToken) return null;
    const resolved = await this.loadSessionAsync(sessionId);
    if (!resolved || resolved.linkRevoked || resolved.guestToken !== guestToken) {
      return null;
    }
    return resolved;
  }

  public upsertWaitingParticipant(
    sessionId: string,
    input: {
      participantId: string;
      name?: string;
      firstName?: string;
      lastName?: string;
      statusTitle?: string;
      spokenLang?: string;
      targetLang?: string;
      micTested?: boolean;
      speakerTested?: boolean;
    }
  ): WaitingParticipantEntry | null {
    const session = this.getSession(sessionId);
    if (!session || !input.participantId) return null;
    const pid = input.participantId.trim();
    if (
      session.admittedParticipantIds.includes(pid) ||
      session.rejectedParticipantIds.includes(pid) ||
      session.kickedParticipantIds.includes(pid)
    ) {
      return null;
    }
    const now = Date.now();
    const prev = session.waitingParticipants[pid];
    const fullName =
      (input.name || `${input.firstName || ''} ${input.lastName || ''}`.trim() || prev?.name || 'Participant')
        .trim()
        .slice(0, 64);

    const entry: WaitingParticipantEntry = {
      participantId: pid,
      name: fullName,
      firstName: input.firstName ?? prev?.firstName,
      lastName: input.lastName ?? prev?.lastName,
      statusTitle: input.statusTitle ?? prev?.statusTitle,
      spokenLang: (input.spokenLang || prev?.spokenLang || session.interlocutorLang || 'en')
        .toLowerCase()
        .trim()
        .split('-')[0],
      targetLang: (input.targetLang || prev?.targetLang || session.interlocutorLang || 'en')
        .toLowerCase()
        .trim()
        .split('-')[0],
      requestedAt: prev?.requestedAt || now,
      lastSeenAt: now,
      micTested: input.micTested ?? prev?.micTested ?? false,
      speakerTested: input.speakerTested ?? prev?.speakerTested ?? false,
    };
    session.waitingParticipants[pid] = entry;
    session.updatedAt = now;
    this.persistAllStores(session);
    return entry;
  }

  public admitWaitingParticipant(sessionId: string, targetParticipantId: string): boolean {
    const session = this.getSession(sessionId);
    if (!session || !targetParticipantId) return false;
    const pid = targetParticipantId.trim();
    delete session.waitingParticipants[pid];
    session.rejectedParticipantIds = session.rejectedParticipantIds.filter((id) => id !== pid);
    session.kickedParticipantIds = session.kickedParticipantIds.filter((id) => id !== pid);
    if (!session.admittedParticipantIds.includes(pid)) {
      session.admittedParticipantIds.push(pid);
    }
    session.updatedAt = Date.now();
    this.persistAllStores(session);
    return true;
  }

  public rejectWaitingParticipant(sessionId: string, targetParticipantId: string): boolean {
    const session = this.getSession(sessionId);
    if (!session || !targetParticipantId) return false;
    const pid = targetParticipantId.trim();
    delete session.waitingParticipants[pid];
    session.admittedParticipantIds = session.admittedParticipantIds.filter((id) => id !== pid);
    if (!session.rejectedParticipantIds.includes(pid)) {
      session.rejectedParticipantIds.push(pid);
    }
    session.updatedAt = Date.now();
    this.persistAllStores(session);
    return true;
  }

  public kickParticipant(sessionId: string, targetParticipantId: string): boolean {
    const session = this.getSession(sessionId);
    if (!session || !targetParticipantId) return false;
    const pid = targetParticipantId.trim();
    if (pid === session.hostParticipantId) return false;
    delete session.waitingParticipants[pid];
    session.admittedParticipantIds = session.admittedParticipantIds.filter((id) => id !== pid);
    if (!session.kickedParticipantIds.includes(pid)) {
      session.kickedParticipantIds.push(pid);
    }
    if (session.participants[pid]) {
      session.participants[pid].connected = false;
      session.participants[pid].micState = 'turn_ended';
    }
    session.raiseHandQueue = session.raiseHandQueue.filter((q) => q.participantId !== pid);
    if (session.floorHolderId === pid) {
      session.floorHolderId = null;
    }
    session.activeSpeakerIds = computeActiveSpeakerIds(session.participants);
    session.participantCount = computeEffectiveParticipants(session);
    session.updatedAt = Date.now();
    this.persistAllStores(session);
    return true;
  }

  public startConference(sessionId: string): LiveSessionState | null {
    const session = this.getSession(sessionId);
    if (!session || session.status === 'ENDED' || session.status === 'CANCELLED') return null;
    const now = Date.now();
    session.status = 'LIVE';
    session.startedAt = session.startedAt || now;
    session.updatedAt = now;
    this.persistAllStores(session);
    return session;
  }

  public extendConference(
    sessionId: string,
    params: { addMinutes?: number; newEndAt?: number }
  ): { ok: boolean; error?: string; session?: LiveSessionState } {
    const session = this.getSession(sessionId);
    if (!session) return { ok: false, error: 'Conférence introuvable.' };
    if (session.status === 'ENDED' || session.status === 'CANCELLED') {
      return { ok: false, error: 'Impossible de prolonger une conférence déjà terminée ou annulée.' };
    }
    const now = Date.now();
    const baseEnd = session.scheduledEndAt && session.scheduledEndAt > now ? session.scheduledEndAt : now;
    let nextEndAt: number;
    if (typeof params.newEndAt === 'number' && Number.isFinite(params.newEndAt)) {
      nextEndAt = params.newEndAt;
    } else {
      const addMin = Math.max(5, Math.min(240, Math.round(Number(params.addMinutes) || 15)));
      nextEndAt = baseEnd + addMin * 60_000;
    }
    if (nextEndAt <= now + 60_000) {
      return { ok: false, error: 'La nouvelle heure de fin doit être dans le futur.' };
    }

    session.scheduledEndAt = nextEndAt;
    session.endTime = formatTimeInTimezone(nextEndAt, session.timezone);
    const startRef = session.scheduledStartAt || session.startedAt || session.createdAt;
    session.durationMinutes = Math.max(5, Math.round((nextEndAt - startRef) / 60_000));
    const newRemainingMin = (nextEndAt - now) / 60_000;
    session.sentWarnings = (session.sentWarnings || []).filter((w) => newRemainingMin <= w);
    session.updatedAt = now;
    this.persistAllStores(session);
    return { ok: true, session };
  }

  public endConferenceForAll(
    sessionId: string,
    reason: 'organizer_ended' | 'cancelled' = 'organizer_ended'
  ): { session: LiveSessionState | null; mutedIds: string[] } {
    const session = this.getSession(sessionId);
    if (!session) return { session: null, mutedIds: [] };
    const now = Date.now();
    session.status = reason === 'cancelled' ? 'CANCELLED' : 'ENDED';
    session.endedAt = now;
    session.endedReason = reason;
    const mutedIds = forceStopActiveMicsAndTurns(session);
    this.syncAllParticipantPermissions(session);
    session.updatedAt = now;
    this.persistAllStores(session);
    if (session.ownerUid) {
      void appendMeetingAuditLog({
        sessionId: session.sessionId,
        actorUid: session.ownerUid,
        actorRole: 'organizer',
        action: reason === 'cancelled' ? 'meeting_cancelled' : 'meeting_ended',
        details: { reason, endedAt: now },
      });
    }
    return { session, mutedIds };
  }

  public revokeAndRegenerateLink(sessionId: string): LiveSessionState | null {
    const session = this.getSession(sessionId);
    if (!session || session.status === 'ENDED' || session.status === 'CANCELLED') return null;
    session.guestToken = crypto.randomBytes(16).toString('hex');
    session.linkRevoked = false;
    session.updatedAt = Date.now();
    this.persistAllStores(session);
    return session;
  }

  public markPresence(sessionId: string, role: LiveSpeakerRole): LiveSessionState | null {
    const session = this.getSession(sessionId);
    if (!session) return null;
    const now = Date.now();
    if (role === 'interlocutor') {
      session.guestSeenAt = now;
    } else {
      session.hostSeenAt = now;
    }
    session.participantCount = computeEffectiveParticipants(session);
    return session;
  }

  public upsertParticipant(
    sessionId: string,
    input: {
      participantId: string;
      name?: string;
      firstName?: string;
      lastName?: string;
      statusTitle?: string;
      shortBio?: string;
      photoDataUrl?: string;
      spokenLang?: string;
      targetLang?: string;
      role?: MeetingParticipantRole;
      meetingRole?: MeetingRole;
      firebaseUid?: string | null;
      userId?: number | null;
      legacyRole?: LiveSpeakerRole;
      micState?: ParticipantMicState;
      ttsEnabled?: boolean;
      subtitlesOnly?: boolean;
      connected?: boolean;
    }
  ): MeetingParticipant | null {
    const session = this.getSession(sessionId);
    if (!session || !input.participantId) return null;

    const now = Date.now();
    const pid = input.participantId.trim();
    const existing = session.participants[pid];
    const verifiedUid = input.firebaseUid ?? existing?.firebaseUid ?? null;

    // Strictly derive role from authoritative server ownership / collaborator registry
    const authority = this.resolveActorAuthority(session, {
      actorParticipantId: pid,
      verifiedUid,
      hostKey: input.role === 'moderator' || input.meetingRole === 'organizer' ? session.hostKey : undefined,
    });

    const isOrganizer =
      authority.isOrganizer ||
      (Boolean(session.ownerUid) && verifiedUid === session.ownerUid);

    if (isOrganizer) {
      session.hostParticipantId = pid;
    }

    const resolvedMeetingRole: MeetingRole = isOrganizer
      ? 'organizer'
      : authority.isCollaborator
        ? 'collaborator'
        : 'participant';
    const resolvedRole: MeetingParticipantRole = isOrganizer ? 'moderator' : 'participant';

    const defaultLang =
      isOrganizer ? session.userLang : session.interlocutorLang;

    const firstName =
      typeof input.firstName === 'string'
        ? input.firstName.trim().slice(0, 36)
        : existing?.firstName || '';
    const lastName =
      typeof input.lastName === 'string'
        ? input.lastName.trim().slice(0, 36)
        : existing?.lastName || '';
    const combinedFullName = `${firstName} ${lastName}`.trim();

    const cleanName =
      typeof input.name === 'string' && input.name.trim()
        ? input.name.trim().slice(0, 64)
        : combinedFullName ||
          existing?.name ||
          (isOrganizer ? session.organizerName || 'Organisateur' : 'Participant');

    const statusTitle =
      typeof input.statusTitle === 'string'
        ? input.statusTitle.trim().slice(0, 80)
        : existing?.statusTitle || '';

    const shortBio =
      typeof input.shortBio === 'string'
        ? input.shortBio.trim().slice(0, 280)
        : existing?.shortBio || '';

    const photoDataUrl =
      typeof input.photoDataUrl === 'string'
        ? input.photoDataUrl.startsWith('data:image/') && input.photoDataUrl.length <= 180000
          ? input.photoDataUrl
          : input.photoDataUrl === ''
            ? ''
            : existing?.photoDataUrl || ''
        : existing?.photoDataUrl || '';

    const spokenLang =
      typeof input.spokenLang === 'string' && input.spokenLang.trim()
        ? input.spokenLang.toLowerCase().trim().split('-')[0]
        : existing?.spokenLang || defaultLang;

    const targetLang =
      typeof input.targetLang === 'string' && input.targetLang.trim()
        ? input.targetLang.toLowerCase().trim().split('-')[0]
        : existing?.targetLang || defaultLang;

    const micState =
      input.micState !== undefined
        ? normalizeMicState(input.micState)
        : existing?.micState || 'turn_ended';

    const participant: MeetingParticipant = {
      id: pid,
      name: cleanName,
      firstName,
      lastName,
      statusTitle,
      shortBio,
      photoDataUrl,
      spokenLang,
      targetLang,
      role: resolvedRole,
      meetingRole: resolvedMeetingRole,
      collaboratorPermissions: authority.permissions,
      firebaseUid: verifiedUid || undefined,
      micAllowed: true,
      micState,
      speakRequestStatus: existing?.speakRequestStatus || 'none',
      handRaised: existing?.handRaised ?? false,
      handRaisedAt: existing?.handRaisedAt ?? null,
      connected: input.connected ?? true,
      ttsEnabled: input.ttsEnabled ?? existing?.ttsEnabled ?? true,
      subtitlesOnly: input.subtitlesOnly ?? existing?.subtitlesOnly ?? false,
      joinedAt: existing?.joinedAt ?? now,
      lastSeenAt: now,
    };
    participant.micAllowed = this.computeParticipantMicAllowed(session, participant);

    session.participants[pid] = participant;

    // Keep queue name & language aligned if participant currently has hand raised
    const qIdx = session.raiseHandQueue.findIndex((q) => q.participantId === pid);
    if (qIdx >= 0) {
      session.raiseHandQueue[qIdx] = {
        ...session.raiseHandQueue[qIdx],
        participantName: participant.name,
        spokenLang: participant.spokenLang,
        photoDataUrl: participant.photoDataUrl || session.raiseHandQueue[qIdx].photoDataUrl,
      };
    }

    session.activeSpeakerIds = computeActiveSpeakerIds(session.participants);
    session.participantCount = computeEffectiveParticipants(session);
    session.updatedAt = now;
    this.persistAllStores(session);
    if (session.ownerUid) {
      void upsertMeetingParticipantInDb({
        sessionId,
        participantId: pid,
        firebaseUid: verifiedUid,
        userId: input.userId ?? null,
        displayName: participant.name,
        spokenLang: participant.spokenLang,
        targetLang: participant.targetLang,
        meetingRole: resolvedMeetingRole,
        micAllowed: Boolean(participant.micAllowed),
        micState: participant.micState,
        speakRequestStatus: participant.speakRequestStatus || 'none',
        connected: participant.connected,
      });
    }
    return participant;
  }

  public markParticipantDisconnected(sessionId: string, participantId: string): void {
    const session = this.getSession(sessionId);
    if (!session || !participantId) return;
    const participant = session.participants[participantId];
    if (!participant) return;

    participant.connected = false;
    if (
      participant.micState === 'speaking' ||
      participant.micState === 'mic_enabled' ||
      participant.micState === 'paused_silence'
    ) {
      participant.micState = 'turn_ended';
    }
    participant.lastSeenAt = Date.now();
    session.activeSpeakerIds = computeActiveSpeakerIds(session.participants);
    if (session.activeSpeakerIds.length === 0 && session.turnPhase === 'listening') {
      session.turnPhase = 'idle';
      session.activeSpeaker = null;
    }
    session.participantCount = computeEffectiveParticipants(session);
    session.updatedAt = Date.now();
    this.persistAllStores(session);
    if (session.ownerUid) {
      void upsertMeetingParticipantInDb({
        sessionId,
        participantId,
        firebaseUid: participant.firebaseUid || null,
        displayName: participant.name,
        spokenLang: participant.spokenLang,
        targetLang: participant.targetLang,
        meetingRole: participant.meetingRole || 'participant',
        micAllowed: Boolean(participant.micAllowed),
        micState: participant.micState,
        speakRequestStatus: participant.speakRequestStatus || 'none',
        connected: false,
      });
    }
  }

  public raiseHand(
    sessionId: string,
    participantId: string,
    fallbackName?: string,
    fallbackLang?: string,
    fallbackPhotoDataUrl?: string
  ): { ok: boolean; error?: string; alreadyPending?: boolean } {
    const session = this.getSession(sessionId);
    if (!session || !participantId) {
      return { ok: false, error: 'Session ou participant introuvable.' };
    }
    if (session.status === 'ENDED' || session.status === 'CANCELLED') {
      return { ok: false, error: 'Cette réunion est terminée.' };
    }
    if (session.speakRequestsEnabled === false) {
      return {
        ok: false,
        error: "Les demandes de parole sont actuellement désactivées par l'organisateur.",
      };
    }

    const safeFallbackPhoto =
      typeof fallbackPhotoDataUrl === 'string' &&
      fallbackPhotoDataUrl.startsWith('data:image/') &&
      fallbackPhotoDataUrl.length <= 180000
        ? fallbackPhotoDataUrl
        : '';

    let participant = session.participants[participantId];
    if (!participant) {
      // Auto-register so speak request never silently fails due to join race
      participant =
        this.upsertParticipant(sessionId, {
          participantId,
          name: fallbackName || 'Participant',
          spokenLang: fallbackLang || session.interlocutorLang,
          targetLang: fallbackLang || session.interlocutorLang,
          photoDataUrl: safeFallbackPhoto || undefined,
          connected: true,
        }) || undefined;
    } else if (!participant.photoDataUrl && safeFallbackPhoto) {
      participant.photoDataUrl = safeFallbackPhoto;
    }
    if (!participant) {
      return { ok: false, error: 'Participant introuvable.' };
    }

    if (
      participant.handRaised &&
      session.raiseHandQueue.some((q) => q.participantId === participantId)
    ) {
      return { ok: true, alreadyPending: true };
    }

    const now = Date.now();
    participant.handRaised = true;
    participant.handRaisedAt = now;
    participant.speakRequestStatus = 'pending';
    participant.lastSeenAt = now;

    session.raiseHandQueue.push({
      participantId,
      participantName: participant.name,
      spokenLang: participant.spokenLang,
      photoDataUrl: participant.photoDataUrl || safeFallbackPhoto || '',
      requestedAt: now,
      status: 'pending',
    });
    session.updatedAt = now;
    this.persistAllStores(session);
    return { ok: true };
  }

  public cancelHand(sessionId: string, participantId: string): boolean {
    const session = this.getSession(sessionId);
    if (!session || !participantId) return false;
    const participant = session.participants[participantId];
    if (participant) {
      participant.handRaised = false;
      participant.handRaisedAt = null;
      if (participant.speakRequestStatus === 'pending') {
        participant.speakRequestStatus = 'cancelled';
      }
      participant.lastSeenAt = Date.now();
    }
    session.raiseHandQueue = session.raiseHandQueue.filter(
      (q) => q.participantId !== participantId
    );
    session.updatedAt = Date.now();
    this.persistAllStores(session);
    return true;
  }

  public yieldFloor(sessionId: string, participantId: string): boolean {
    const session = this.getSession(sessionId);
    if (!session || !participantId) return false;
    const participant = session.participants[participantId];
    if (participant) {
      participant.micState = 'floor_yielded';
      participant.handRaised = false;
      participant.handRaisedAt = null;
      if (participant.speakRequestStatus === 'approved') {
        participant.speakRequestStatus = 'none';
      }
      participant.lastSeenAt = Date.now();
    }
    session.raiseHandQueue = session.raiseHandQueue.filter(
      (q) => q.participantId !== participantId
    );
    if (session.floorHolderId === participantId) {
      session.floorHolderId = null;
    }
    this.syncAllParticipantPermissions(session);
    session.activeSpeakerIds = computeActiveSpeakerIds(session.participants);
    if (session.activeSpeakerIds.length === 0) {
      session.activeSpeaker = null;
      session.turnPhase = 'idle';
    }
    session.updatedAt = Date.now();
    this.persistAllStores(session);
    return true;
  }

  public isAllowedToSpeak(
    sessionId: string,
    participantId?: string,
    verifiedUid?: string | null
  ): boolean {
    const session = this.getSession(sessionId);
    if (!session) return false;
    if (session.status === 'ENDED' || session.status === 'CANCELLED') return false;
    if (session.ownerUid && verifiedUid && session.ownerUid === verifiedUid) {
      return true;
    }
    if (!participantId) return false;
    const p = session.participants[participantId];
    if (p) {
      return this.computeParticipantMicAllowed(session, p);
    }
    if (session.hostParticipantId && participantId === session.hostParticipantId) {
      return true;
    }
    if (session.allMicsMuted) return false;
    if (session.moderationMode === 'moderated') {
      return session.floorHolderId === participantId;
    }
    return true;
  }

  public async setMeetingCollaborator(input: {
    sessionId: string;
    ownerUid: string;
    targetParticipantId: string;
    permissions: MeetingCollaboratorPermission[];
    email?: string | null;
  }): Promise<{ ok: boolean; error?: string; collaborator?: MeetingCollaboratorRecord }> {
    const session = await this.loadSessionAsync(input.sessionId);
    if (!session) return { ok: false, error: 'Réunion introuvable.' };
    if (!session.ownerUid || session.ownerUid !== input.ownerUid) {
      return { ok: false, error: "Seul l'organisateur peut nommer un collaborateur de réunion." };
    }
    const target = session.participants[input.targetParticipantId];
    if (!target) {
      return { ok: false, error: 'Participant introuvable dans cette réunion.' };
    }
    if (target.meetingRole === 'organizer' || target.firebaseUid === session.ownerUid) {
      return { ok: false, error: "L'organisateur dispose déjà de tous les droits." };
    }
    const cleanPerms = sanitizeMeetingPermissions(input.permissions);
    if (cleanPerms.length === 0) {
      return { ok: false, error: 'Sélectionnez au moins une permission pour ce collaborateur.' };
    }

    const saved = await upsertMeetingCollaboratorInDb({
      sessionId: input.sessionId,
      participantId: target.id,
      firebaseUid: target.firebaseUid || null,
      displayName: target.name,
      email: input.email ?? null,
      permissions: cleanPerms,
      grantedByUid: input.ownerUid,
    });

    const record: MeetingCollaboratorRecord = {
      id: saved?.id,
      participantId: target.id,
      firebaseUid: target.firebaseUid || null,
      displayName: target.name,
      email: input.email ?? null,
      permissions: cleanPerms,
      status: 'active',
      createdAt: saved?.createdAt || new Date().toISOString(),
      updatedAt: saved?.updatedAt || new Date().toISOString(),
    };
    session.collaborators = session.collaborators || {};
    session.collaborators[target.id] = record;
    this.syncAllParticipantPermissions(session);
    session.updatedAt = Date.now();
    this.persistAllStores(session);

    void appendMeetingAuditLog({
      sessionId: input.sessionId,
      actorUid: input.ownerUid,
      actorRole: 'organizer',
      targetParticipantId: target.id,
      action: 'meeting_collaborator_granted',
      details: { displayName: target.name, permissions: cleanPerms },
    });

    return { ok: true, collaborator: record };
  }

  public async revokeMeetingCollaborator(input: {
    sessionId: string;
    ownerUid: string;
    targetParticipantId: string;
  }): Promise<{ ok: boolean; error?: string }> {
    const session = await this.loadSessionAsync(input.sessionId);
    if (!session) return { ok: false, error: 'Réunion introuvable.' };
    if (!session.ownerUid || session.ownerUid !== input.ownerUid) {
      return { ok: false, error: "Seul l'organisateur peut révoquer un collaborateur de réunion." };
    }
    const pid = input.targetParticipantId.trim();
    if (session.collaborators && session.collaborators[pid]) {
      delete session.collaborators[pid];
    }
    await revokeMeetingCollaboratorInDb(input.sessionId, pid);
    this.syncAllParticipantPermissions(session);
    session.updatedAt = Date.now();
    this.persistAllStores(session);

    void appendMeetingAuditLog({
      sessionId: input.sessionId,
      actorUid: input.ownerUid,
      actorRole: 'organizer',
      targetParticipantId: pid,
      action: 'meeting_collaborator_revoked',
      details: {},
    });

    return { ok: true };
  }

  public applyModeratorAction(
    sessionId: string,
    actorParticipantId: string,
    _actorLegacyRole: LiveSpeakerRole,
    payload: ModeratorActionPayload,
    actorHostKey?: string,
    actorVerifiedUid?: string | null
  ): {
    ok: boolean;
    error?: string;
    forceMuteParticipantIds: string[];
    grantedParticipantId?: string | null;
    rejectedSpeakParticipantId?: string | null;
    admittedParticipantId?: string | null;
    rejectedParticipantId?: string | null;
    kickedParticipantId?: string | null;
  } {
    const session = this.getSession(sessionId);
    if (!session) {
      return { ok: false, error: 'Session introuvable.', forceMuteParticipantIds: [] };
    }

    const authority = this.resolveActorAuthority(session, {
      hostKey: actorHostKey,
      actorParticipantId,
      verifiedUid: actorVerifiedUid,
    });

    const requiredPermissionMap: Record<
      ModeratorActionType,
      MeetingCollaboratorPermission | 'organizer_only'
    > = {
      grant_floor: 'manage_speak_requests',
      reject_speak_request: 'manage_speak_requests',
      clear_hands: 'manage_speak_requests',
      revoke_floor: 'revoke_floor',
      mute_participant: 'manage_mics',
      mute_all_participants: 'manage_mics',
      unmute_all_participants: 'manage_mics',
      close_turn: 'manage_mics',
      set_moderation_mode: 'manage_speak_requests',
      toggle_entries_lock: 'lock_entries',
      toggle_speak_requests: 'manage_speak_requests',
      admit_participant: 'lock_entries',
      reject_participant: 'lock_entries',
      kick_participant: 'kick_participant',
    };

    const requiredPerm = requiredPermissionMap[payload.action];
    const hasAccess =
      authority.isOrganizer ||
      (authority.isCollaborator &&
        requiredPerm !== 'organizer_only' &&
        (authority.permissions.includes(requiredPerm) ||
          ((payload.action === 'revoke_floor' || payload.action === 'grant_floor') &&
            authority.permissions.includes('manage_mics'))));

    if (!hasAccess) {
      return {
        ok: false,
        error:
          "Action refusée : vous ne disposez pas de la permission requise pour cette opération.",
        forceMuteParticipantIds: [],
      };
    }

    const now = Date.now();
    const forceMuteParticipantIds: string[] = [];
    let grantedParticipantId: string | null | undefined;
    let rejectedSpeakParticipantId: string | null | undefined;
    session.revokedMicParticipantIds = session.revokedMicParticipantIds || [];

    switch (payload.action) {
      case 'grant_floor': {
        const targetId = (payload.targetParticipantId || '').trim();
        if (!targetId || !session.participants[targetId]) {
          return {
            ok: false,
            error: 'Participant introuvable.',
            forceMuteParticipantIds: [],
          };
        }
        // In moderated mode, mute previous non-organizer floor holder if active
        if (
          session.moderationMode === 'moderated' &&
          session.floorHolderId &&
          session.floorHolderId !== targetId
        ) {
          const prev = session.participants[session.floorHolderId];
          if (prev && prev.meetingRole !== 'organizer' && prev.micState !== 'turn_ended') {
            prev.micState = 'turn_ended';
            forceMuteParticipantIds.push(prev.id);
          }
        }
        session.floorHolderId = targetId;
        grantedParticipantId = targetId;
        session.revokedMicParticipantIds = session.revokedMicParticipantIds.filter(
          (id) => id !== targetId
        );
        const target = session.participants[targetId];
        target.handRaised = false;
        target.handRaisedAt = null;
        target.speakRequestStatus = 'approved';
        session.raiseHandQueue = session.raiseHandQueue.filter(
          (q) => q.participantId !== targetId
        );
        break;
      }

      case 'reject_speak_request': {
        const targetId = (payload.targetParticipantId || '').trim();
        if (targetId && session.participants[targetId]) {
          const target = session.participants[targetId];
          target.handRaised = false;
          target.handRaisedAt = null;
          target.speakRequestStatus = 'rejected';
          rejectedSpeakParticipantId = targetId;
        }
        session.raiseHandQueue = session.raiseHandQueue.filter(
          (q) => q.participantId !== targetId
        );
        break;
      }

      case 'revoke_floor': {
        const targetId = (payload.targetParticipantId || session.floorHolderId || '').trim();
        if (targetId && session.participants[targetId]) {
          const target = session.participants[targetId];
          if (target.meetingRole === 'organizer') {
            return {
              ok: false,
              error: "Impossible de retirer la parole à l'organisateur.",
              forceMuteParticipantIds: [],
            };
          }
          target.micState = 'turn_ended';
          target.speakRequestStatus = 'none';
          if (!session.revokedMicParticipantIds.includes(targetId)) {
            session.revokedMicParticipantIds.push(targetId);
          }
          forceMuteParticipantIds.push(targetId);
        }
        if (!targetId || session.floorHolderId === targetId) {
          session.floorHolderId = null;
        }
        break;
      }

      case 'mute_participant': {
        const targetId = (payload.targetParticipantId || '').trim();
        if (targetId && session.participants[targetId]) {
          const target = session.participants[targetId];
          if (target.meetingRole === 'organizer') {
            return {
              ok: false,
              error: "Impossible de couper le micro de l'organisateur.",
              forceMuteParticipantIds: [],
            };
          }
          target.micState = 'turn_ended';
          if (!session.revokedMicParticipantIds.includes(targetId)) {
            session.revokedMicParticipantIds.push(targetId);
          }
          forceMuteParticipantIds.push(targetId);
          if (session.floorHolderId === targetId) {
            session.floorHolderId = null;
          }
        }
        break;
      }

      case 'mute_all_participants': {
        session.allMicsMuted = true;
        session.floorHolderId = null;
        for (const p of Object.values(session.participants)) {
          if (p.meetingRole === 'organizer') continue;
          if (
            p.micState === 'speaking' ||
            p.micState === 'mic_enabled' ||
            p.micState === 'paused_silence'
          ) {
            p.micState = 'turn_ended';
          }
          forceMuteParticipantIds.push(p.id);
        }
        break;
      }

      case 'unmute_all_participants': {
        session.allMicsMuted = false;
        session.revokedMicParticipantIds = [];
        break;
      }

      case 'close_turn': {
        session.floorHolderId = null;
        for (const p of Object.values(session.participants)) {
          if (p.meetingRole === 'organizer') continue;
          if (
            p.micState === 'speaking' ||
            p.micState === 'mic_enabled' ||
            p.micState === 'paused_silence'
          ) {
            p.micState = 'turn_ended';
            forceMuteParticipantIds.push(p.id);
          }
        }
        session.activeSpeaker = null;
        session.turnPhase = 'idle';
        break;
      }

      case 'set_moderation_mode': {
        const nextMode: MeetingModerationMode =
          payload.moderationMode === 'moderated' ? 'moderated' : 'free';
        session.moderationMode = nextMode;
        if (nextMode === 'moderated') {
          for (const p of Object.values(session.participants)) {
            if (
              p.meetingRole !== 'organizer' &&
              p.id !== session.floorHolderId &&
              (p.micState === 'speaking' ||
                p.micState === 'mic_enabled' ||
                p.micState === 'paused_silence')
            ) {
              p.micState = 'turn_ended';
              forceMuteParticipantIds.push(p.id);
            }
          }
        } else {
          session.floorHolderId = null;
          session.revokedMicParticipantIds = [];
        }
        break;
      }

      case 'toggle_entries_lock': {
        session.entriesLocked =
          typeof payload.entriesLocked === 'boolean'
            ? payload.entriesLocked
            : !session.entriesLocked;
        break;
      }

      case 'toggle_speak_requests': {
        session.speakRequestsEnabled =
          typeof payload.speakRequestsEnabled === 'boolean'
            ? payload.speakRequestsEnabled
            : !session.speakRequestsEnabled;
        break;
      }

      case 'clear_hands': {
        session.raiseHandQueue = [];
        for (const p of Object.values(session.participants)) {
          p.handRaised = false;
          p.handRaisedAt = null;
          if (p.speakRequestStatus === 'pending') {
            p.speakRequestStatus = 'cancelled';
          }
        }
        break;
      }

      case 'admit_participant': {
        const targetId = (payload.targetParticipantId || '').trim();
        if (targetId) {
          this.admitWaitingParticipant(sessionId, targetId);
          void appendMeetingAuditLog({
            sessionId,
            actorUid: actorVerifiedUid || null,
            actorParticipantId,
            actorRole: authority.meetingRole,
            targetParticipantId: targetId,
            action: 'admit_participant',
          });
          return {
            ok: true,
            forceMuteParticipantIds,
            admittedParticipantId: targetId,
          };
        }
        break;
      }

      case 'reject_participant': {
        const targetId = (payload.targetParticipantId || '').trim();
        if (targetId) {
          this.rejectWaitingParticipant(sessionId, targetId);
          void appendMeetingAuditLog({
            sessionId,
            actorUid: actorVerifiedUid || null,
            actorParticipantId,
            actorRole: authority.meetingRole,
            targetParticipantId: targetId,
            action: 'reject_participant',
          });
          return {
            ok: true,
            forceMuteParticipantIds,
            rejectedParticipantId: targetId,
          };
        }
        break;
      }

      case 'kick_participant': {
        const targetId = (payload.targetParticipantId || '').trim();
        const target = targetId ? session.participants[targetId] : undefined;
        if (target?.meetingRole === 'organizer' || targetId === session.hostParticipantId) {
          return {
            ok: false,
            error: "Impossible de retirer l'organisateur de sa propre réunion.",
            forceMuteParticipantIds: [],
          };
        }
        if (targetId) {
          this.kickParticipant(sessionId, targetId);
          forceMuteParticipantIds.push(targetId);
          void appendMeetingAuditLog({
            sessionId,
            actorUid: actorVerifiedUid || null,
            actorParticipantId,
            actorRole: authority.meetingRole,
            targetParticipantId: targetId,
            action: 'kick_participant',
          });
          return {
            ok: true,
            forceMuteParticipantIds,
            kickedParticipantId: targetId,
          };
        }
        break;
      }
    }

    this.syncAllParticipantPermissions(session);
    session.activeSpeakerIds = computeActiveSpeakerIds(session.participants);
    session.updatedAt = now;
    this.persistAllStores(session);

    void appendMeetingAuditLog({
      sessionId,
      actorUid: actorVerifiedUid || null,
      actorParticipantId,
      actorRole: authority.meetingRole,
      targetParticipantId: payload.targetParticipantId || null,
      action: payload.action,
      details: {
        moderationMode: session.moderationMode,
        entriesLocked: session.entriesLocked,
        speakRequestsEnabled: session.speakRequestsEnabled,
        allMicsMuted: session.allMicsMuted,
      },
    });

    return {
      ok: true,
      forceMuteParticipantIds,
      grantedParticipantId,
      rejectedSpeakParticipantId,
    };
  }

  public getDistinctTargetLanguages(sessionId: string, extraLangs: string[] = []): string[] {
    const session = this.getSession(sessionId);
    if (!session) return extraLangs;
    const langs = new Set<string>();
    if (session.userLang) langs.add(session.userLang.toLowerCase());
    if (session.interlocutorLang) langs.add(session.interlocutorLang.toLowerCase());
    for (const p of Object.values(session.participants)) {
      if (p.targetLang) langs.add(p.targetLang.toLowerCase());
    }
    for (const l of extraLangs) {
      if (l) langs.add(l.toLowerCase().trim());
    }
    return Array.from(langs);
  }

  public upsertTurn(
    sessionId: string,
    entry: LiveSubtitleEntry
  ): { session: LiveSessionState; created: boolean; storedEntry: LiveSubtitleEntry } | null {
    const session = this.getSession(sessionId);
    if (!session || !entry?.id) return null;

    const speakerProfile =
      entry.speakerId && session.participants[entry.speakerId]
        ? session.participants[entry.speakerId]
        : undefined;

    const enrichedSpeakerFields: Partial<LiveSubtitleEntry> = {
      speakerName: entry.speakerName || speakerProfile?.name,
      speakerFirstName: entry.speakerFirstName || speakerProfile?.firstName,
      speakerLastName: entry.speakerLastName || speakerProfile?.lastName,
      speakerStatus: entry.speakerStatus || speakerProfile?.statusTitle,
      speakerBio: entry.speakerBio || speakerProfile?.shortBio,
      speakerPhoto: entry.speakerPhoto || speakerProfile?.photoDataUrl,
    };

    const existingIdx = session.turns.findIndex((t) => t.id === entry.id);
    let created = false;
    let storedEntry: LiveSubtitleEntry;

    if (existingIdx >= 0) {
      const existing = session.turns[existingIdx];
      if (!existing.isPartial && entry.isPartial) {
        return { session, created: false, storedEntry: existing };
      }
      // Advance monotonic server sequenceNumber whenever a partial turn becomes finalized or its translation updates,
      // so delta polling (`sinceSeq`) ALWAYS delivers finalized translations to all participants.
      const nextSeq =
        !entry.isPartial && (existing.isPartial || entry.translatedText !== existing.translatedText)
          ? ++session.sequenceCounter
          : existing.sequenceNumber || ++session.sequenceCounter;
      storedEntry = {
        ...existing,
        ...entry,
        ...enrichedSpeakerFields,
        sequenceNumber: nextSeq,
        translationsByLang: {
          ...(existing.translationsByLang || {}),
          ...(entry.translationsByLang || {}),
        },
      };
      session.turns[existingIdx] = storedEntry;
    } else {
      created = true;
      // Never rely on client-local sequenceNumber (which resets to 1 on every mic turn);
      // always issue a strictly monotonic server sequenceNumber per room.
      const seq = ++session.sequenceCounter;
      storedEntry = {
        ...entry,
        ...enrichedSpeakerFields,
        sequenceNumber: seq,
      };
      session.turns.push(storedEntry);
      if (session.turns.length > MAX_TURNS_PER_SESSION) {
        session.turns.splice(0, session.turns.length - MAX_TURNS_PER_SESSION);
      }
    }

    session.updatedAt = Date.now();
    if (entry.speakerRole === 'interlocutor') {
      session.guestSeenAt = session.updatedAt;
    } else {
      session.hostSeenAt = session.updatedAt;
    }
    if (entry.speakerId && session.participants[entry.speakerId]) {
      session.participants[entry.speakerId].lastSeenAt = session.updatedAt;
    }
    session.participantCount = computeEffectiveParticipants(session);
    this.persistAllStores(session);
    return { session, created, storedEntry };
  }

  public updateTurnState(
    sessionId: string,
    activeSpeaker: LiveSpeakerRole | null,
    turnPhase: LiveRoomTurnPhase
  ): LiveSessionState | null {
    const session = this.getSession(sessionId);
    if (!session) return null;
    session.activeSpeaker = activeSpeaker;
    session.turnPhase = turnPhase;
    session.updatedAt = Date.now();
    this.persistAllStores(session);
    return session;
  }

  public updateLanguages(
    sessionId: string,
    userLang: string,
    interlocutorLang: string
  ): LiveSessionState | null {
    const session = this.getSession(sessionId);
    if (!session) return null;
    let nextUser = (userLang || session.userLang).toLowerCase().trim();
    let nextInter = (interlocutorLang || session.interlocutorLang).toLowerCase().trim();
    if (nextUser === nextInter) {
      nextInter = nextUser === 'fr' ? 'en' : 'fr';
    }
    session.userLang = nextUser;
    session.interlocutorLang = nextInter;
    session.updatedAt = Date.now();
    this.persistAllStores(session);
    return session;
  }

  public clearTurns(sessionId: string): LiveSessionState | null {
    const session = this.getSession(sessionId);
    if (!session) return null;
    const now = Date.now();
    session.turns = [];
    session.activeSpeaker = null;
    session.turnPhase = 'idle';
    session.sequenceCounter = 0;
    session.clearedAt = now;
    session.updatedAt = now;
    this.persistAllStores(session);
    return session;
  }

  public persistSession(session: LiveSessionState): void {
    this.sessions.set(session.sessionId, session);
    this.persistAllStores(session);
  }
}

export const liveSessionStore = new LiveSessionStore();

let activeLiveNamespace: Namespace | null = null;

export function getLiveConnectedSocketCount(sessionId: string): number {
  if (!activeLiveNamespace) return 0;
  const room = activeLiveNamespace.adapter.rooms.get(`live:${sessionId}`);
  return room ? room.size : 0;
}

export function broadcastToLiveSessionRoom(
  sessionId: string,
  event: string,
  payload: unknown
): void {
  if (!activeLiveNamespace) return;
  activeLiveNamespace.to(`live:${sessionId}`).emit(event, payload);
}

export function emitToLiveNamespaceRoom(
  roomName: string,
  event: string,
  payload: unknown
): void {
  if (!activeLiveNamespace) return;
  activeLiveNamespace.to(roomName).emit(event, payload);
}

export function sanitizeConferenceMetadata(session: LiveSessionState): ConferenceMetadata {
  return {
    sessionId: session.sessionId,
    title: session.title || 'Conférence Simplify Interpret',
    description: session.description || '',
    organizerName: session.organizerName || 'Organisateur',
    timezone: normalizeTimezone(session.timezone),
    schedulingMethod: session.schedulingMethod || 'duration',
    isScheduled: Boolean(session.isScheduled),
    scheduledDate: session.scheduledDate,
    startTime: session.startTime,
    endTime: session.endTime,
    durationMinutes: session.durationMinutes,
    scheduledStartAt: session.scheduledStartAt ?? null,
    scheduledEndAt: session.scheduledEndAt ?? null,
    status: session.status || 'OPEN',
    accessMode: session.accessMode === 'waiting_room' ? 'waiting_room' : 'free',
    moderationMode: session.moderationMode,
    linkRevoked: Boolean(session.linkRevoked),
    startedAt: session.startedAt ?? null,
    endedAt: session.endedAt ?? null,
    endedReason: session.endedReason ?? null,
    userLang: session.userLang,
    interlocutorLang: session.interlocutorLang,
    waitingCount: Object.keys(session.waitingParticipants || {}).length,
    participantCount: computeEffectiveParticipants(session),
    serverNow: Date.now(),
  };
}

export function sanitizePublicSession(
  session: LiveSessionState,
  includeWaitingList = false,
  callerAuthority?: {
    meetingRole: MeetingRole;
    permissions: MeetingCollaboratorPermission[];
    hostKey?: string;
  }
) {
  liveSessionStore.syncAllParticipantPermissions(session);
  const canSeeWaiting =
    includeWaitingList ||
    callerAuthority?.meetingRole === 'organizer' ||
    Boolean(callerAuthority?.permissions?.includes('lock_entries'));

  return {
    sessionId: session.sessionId,
    ownerUid: session.ownerUid || undefined,
    organizerName: session.organizerName,
    conference: sanitizeConferenceMetadata(session),
    waitingParticipants: canSeeWaiting
      ? Object.values(session.waitingParticipants || {}).sort((a, b) => a.requestedAt - b.requestedAt)
      : [],
    userLang: session.userLang,
    interlocutorLang: session.interlocutorLang,
    autoAlternate: session.autoAlternate,
    moderationMode: session.moderationMode,
    entriesLocked: Boolean(session.entriesLocked),
    speakRequestsEnabled: session.speakRequestsEnabled !== false,
    allMicsMuted: Boolean(session.allMicsMuted),
    hostParticipantId: session.hostParticipantId,
    floorHolderId: session.floorHolderId,
    activeSpeakerIds: session.activeSpeakerIds,
    participants: Object.values(session.participants || {}),
    collaborators: Object.values(session.collaborators || {}).filter((c) => c.status === 'active'),
    raiseHandQueue: session.raiseHandQueue || [],
    myMeetingRole: callerAuthority?.meetingRole,
    myCollaboratorPermissions: callerAuthority?.permissions,
    hostKey: callerAuthority?.meetingRole === 'organizer' ? callerAuthority.hostKey : undefined,
    sequenceCounter: session.sequenceCounter || 0,
    activeSpeaker: session.activeSpeaker,
    turnPhase: session.turnPhase,
    turns: session.turns,
    participantCount: computeEffectiveParticipants(session),
    hostSeenAt: session.hostSeenAt,
    guestSeenAt: session.guestSeenAt,
    clearedAt: session.clearedAt,
    updatedAt: session.updatedAt,
    serverNow: Date.now(),
  };
}

export function emitConferenceLifecycleEffects(
  session: LiveSessionState,
  evalRes: LifecycleEvaluationResult
): void {
  if (!activeLiveNamespace) return;
  const meta = sanitizeConferenceMetadata(session);
  if (evalRes.openedNow) {
    activeLiveNamespace.to(`live:${session.sessionId}`).emit('live:conference-opened', {
      sessionId: session.sessionId,
      conference: meta,
      message: `La conférence « ${session.title} » est maintenant ouverte.`,
    });
    activeLiveNamespace.to(`waitroom:${session.sessionId}`).emit('live:conference-opened', {
      sessionId: session.sessionId,
      conference: meta,
    });
  }
  if (evalRes.warningMinutes !== null) {
    const mins = evalRes.warningMinutes;
    const msg =
      mins === 1
        ? 'Attention : cette conférence prendra fin dans 1 minute.'
        : `Attention : cette conférence prendra fin dans ${mins} minutes.`;
    activeLiveNamespace.to(`live:${session.sessionId}`).emit('live:conference-warning', {
      sessionId: session.sessionId,
      minutesRemaining: mins,
      message: msg,
      conference: meta,
    });
  }
  if (evalRes.endedNow) {
    if (evalRes.forceMutedIds.length > 0) {
      activeLiveNamespace.to(`live:${session.sessionId}`).emit('live:force-mute', {
        sessionId: session.sessionId,
        targetParticipantIds: evalRes.forceMutedIds,
        reason: 'conference_ended',
      });
    }
    const endPayload = {
      sessionId: session.sessionId,
      reason: session.endedReason || 'scheduled_end',
      message: CONFERENCE_ENDED_EXPIRED_MESSAGE,
      conference: meta,
    };
    activeLiveNamespace.to(`live:${session.sessionId}`).emit('live:conference-ended', endPayload);
    activeLiveNamespace.to(`waitroom:${session.sessionId}`).emit('live:conference-ended', endPayload);
  }
}

/**
 * Enriches a finalized speech entry with parallel translations for EVERY distinct target language
 * currently requested by participants in the room (e.g., FR -> EN + AR + ES in one round).
 */
export async function enrichEntryWithRoomTranslations(
  sessionId: string,
  entry: LiveSubtitleEntry,
  extraTargetLangs: string[] = []
): Promise<LiveSubtitleEntry> {
  if (entry.isPartial || !entry.sourceText?.trim()) {
    return entry;
  }
  const targetLangs = liveSessionStore.getDistinctTargetLanguages(sessionId, [
    entry.targetLang,
    ...extraTargetLangs,
  ]);
  const existingMap: Record<string, string> = {
    ...(entry.translationsByLang || {}),
  };
  if (entry.translatedText && entry.targetLang) {
    existingMap[entry.targetLang.toLowerCase()] = entry.translatedText;
  }

  const { translationsByLang, mtMs } = await translateMultiTargetServer({
    text: entry.sourceText,
    sourceLang: entry.sourceLang,
    targetLangs,
    existingTranslations: existingMap,
  });

  const primaryTgt = (entry.targetLang || 'en').toLowerCase();
  const primaryTranslated =
    entry.translatedText?.trim() || translationsByLang[primaryTgt] || '';

  return {
    ...entry,
    translatedText: primaryTranslated,
    translationsByLang,
    latencyMetrics: {
      ...(entry.latencyMetrics || { recordedAt: Date.now() }),
      mtMs: entry.latencyMetrics?.mtMs ?? mtMs,
      recordedAt: Date.now(),
    },
  };
}

let lifecycleTickerHandle: ReturnType<typeof setInterval> | null = null;

export function attachLiveInterpreterSocket(io: SocketIOServer): Namespace {
  const nsp = io.of('/live-interpreter');
  activeLiveNamespace = nsp;
  const rateBuckets = new Map<string, { count: number; resetAt: number }>();

  if (!lifecycleTickerHandle) {
    lifecycleTickerHandle = setInterval(() => {
      const now = Date.now();
      for (const session of liveSessionStore.getAllActiveSessions()) {
        if (session.status === 'ENDED' || session.status === 'CANCELLED') continue;
        const evalRes = evaluateConferenceLifecycle(session, now);
        if (evalRes.changed) {
          liveSessionStore.persistSession(session);
          emitConferenceLifecycleEffects(session, evalRes);
        }
      }
    }, 3000);
    if (typeof lifecycleTickerHandle.unref === 'function') {
      lifecycleTickerHandle.unref();
    }
  }

  const allowEvent = (socketId: string): boolean => {
    const now = Date.now();
    const bucket = rateBuckets.get(socketId);
    if (!bucket || now > bucket.resetAt) {
      rateBuckets.set(socketId, { count: 1, resetAt: now + 10000 });
      return true;
    }
    bucket.count += 1;
    return bucket.count <= 240;
  };

  nsp.on('connection', (socket: Socket) => {
    let joinedSessionId: string | null = null;
    let joinedRole: LiveSpeakerRole = 'user';
    let joinedParticipantId = `part_${socket.id}`;
    let joinedIsHost = false;
    let joinedVerifiedUid: string | null = null;
    let joinedVerifiedUserId: number | null = null;
    let waitingRoomSessionId: string | null = null;

    const broadcastRoomRoster = (sessionId: string) => {
      const session = liveSessionStore.getSession(sessionId);
      if (!session) return;
      liveSessionStore.syncAllParticipantPermissions(session);
      const room = nsp.adapter.rooms.get(`live:${sessionId}`);
      const roomSize = room ? room.size : 0;
      session.participantCount = computeEffectiveParticipants(session, roomSize);
      const waitingList = Object.values(session.waitingParticipants || {}).sort(
        (a, b) => a.requestedAt - b.requestedAt
      );
      nsp.to(`live:${sessionId}`).emit('live:presence', {
        sessionId,
        conference: sanitizeConferenceMetadata(session),
        participantCount: session.participantCount,
        participants: Object.values(session.participants),
        collaborators: Object.values(session.collaborators || {}).filter((c) => c.status === 'active'),
        raiseHandQueue: session.raiseHandQueue,
        moderationMode: session.moderationMode,
        entriesLocked: Boolean(session.entriesLocked),
        speakRequestsEnabled: session.speakRequestsEnabled !== false,
        allMicsMuted: Boolean(session.allMicsMuted),
        floorHolderId: session.floorHolderId,
        activeSpeakerIds: session.activeSpeakerIds,
      });
      // Only authenticated host & permitted collaborator sockets receive the waiting room candidate roster
      nsp.to(`host:${sessionId}`).emit('live:waiting-room-updated', {
        sessionId,
        waitingParticipants: waitingList,
        conference: sanitizeConferenceMetadata(session),
      });
    };

    socket.on(
      'live:join',
      async (payload: {
        sessionId?: string;
        guestToken?: string;
        hostKey?: string;
        idToken?: string;
        role?: LiveSpeakerRole;
        participantId?: string;
        participantName?: string;
        firstName?: string;
        lastName?: string;
        statusTitle?: string;
        shortBio?: string;
        photoDataUrl?: string;
        spokenLang?: string;
        targetLang?: string;
        ttsEnabled?: boolean;
        subtitlesOnly?: boolean;
      }) => {
        if (!allowEvent(socket.id)) return;
        const sessionId =
          typeof payload?.sessionId === 'string' ? payload.sessionId.trim() : '';
        const guestToken =
          typeof payload?.guestToken === 'string' ? payload.guestToken.trim() : '';
        const hostKey =
          typeof payload?.hostKey === 'string' ? payload.hostKey.trim() : '';
        const candidatePid =
          typeof payload?.participantId === 'string' && payload.participantId.trim()
            ? payload.participantId.trim()
            : `part_${socket.id}`;
        const candidateRole: LiveSpeakerRole =
          payload?.role === 'interlocutor' ? 'interlocutor' : 'user';

        // Verify Firebase ID token authoritatively on the server
        const rawIdToken =
          (typeof payload?.idToken === 'string' && payload.idToken.trim()) ||
          (typeof socket.handshake.auth?.idToken === 'string' &&
            socket.handshake.auth.idToken.trim()) ||
          (typeof socket.handshake.auth?.token === 'string' &&
            socket.handshake.auth.token.trim()) ||
          '';

        if (rawIdToken && rawIdToken !== 'null' && rawIdToken !== 'undefined' && socketTokenVerifier) {
          try {
            const verified = await socketTokenVerifier(rawIdToken);
            if (verified?.uid) {
              joinedVerifiedUid = verified.uid;
              joinedVerifiedUserId = verified.userId ?? null;
            }
          } catch {
            // Keep unauthenticated guest status
          }
        }

        const evalRes = await liveSessionStore.evaluateAccessAsync({
          sessionId,
          guestToken,
          participantId: candidatePid,
          hostKey,
          verifiedUid: joinedVerifiedUid,
          role: candidateRole,
        });

        if (!evalRes.session) {
          socket.emit('live:access-denied', {
            accessState: evalRes.accessState,
            error: evalRes.message || 'Conférence introuvable.',
            serverNow: evalRes.serverNow,
          });
          return;
        }

        const session = evalRes.session;

        if (!evalRes.allowed) {
          if (evalRes.accessState === 'WAITING_APPROVAL') {
            liveSessionStore.upsertWaitingParticipant(sessionId, {
              participantId: candidatePid,
              name: payload?.participantName,
              firstName: payload?.firstName,
              lastName: payload?.lastName,
              statusTitle: payload?.statusTitle,
              spokenLang: payload?.spokenLang,
              targetLang: payload?.targetLang,
            });
            waitingRoomSessionId = sessionId;
            socket.join(`waitroom:${sessionId}`);
            socket.join(`wait:${sessionId}:${candidatePid}`);
            broadcastRoomRoster(sessionId);
          } else if (evalRes.accessState === 'SCHEDULED') {
            waitingRoomSessionId = sessionId;
            socket.join(`waitroom:${sessionId}`);
          }

          socket.emit('live:access-denied', {
            accessState: evalRes.accessState,
            error: evalRes.message || 'Accès refusé.',
            conference: sanitizeConferenceMetadata(session),
            serverNow: evalRes.serverNow,
          });
          return;
        }

        if (waitingRoomSessionId) {
          socket.leave(`waitroom:${waitingRoomSessionId}`);
          socket.leave(`wait:${waitingRoomSessionId}:${candidatePid}`);
          waitingRoomSessionId = null;
        }

        if (joinedSessionId && joinedSessionId !== sessionId) {
          socket.leave(`live:${joinedSessionId}`);
          socket.leave(`host:${joinedSessionId}`);
          socket.leave(`part:${joinedSessionId}:${joinedParticipantId}`);
          liveSessionStore.markParticipantDisconnected(
            joinedSessionId,
            joinedParticipantId
          );
          broadcastRoomRoster(joinedSessionId);
        }

        joinedSessionId = sessionId;
        joinedRole = evalRes.isHost ? 'user' : candidateRole;
        joinedParticipantId = candidatePid;
        joinedIsHost = evalRes.isHost;

        liveSessionStore.markPresence(sessionId, joinedRole);
        liveSessionStore.upsertParticipant(sessionId, {
          participantId: joinedParticipantId,
          name: payload?.participantName,
          firstName: payload?.firstName,
          lastName: payload?.lastName,
          statusTitle: payload?.statusTitle,
          shortBio: payload?.shortBio,
          photoDataUrl: payload?.photoDataUrl,
          spokenLang: payload?.spokenLang,
          targetLang: payload?.targetLang,
          role: joinedIsHost ? 'moderator' : 'participant',
          meetingRole: evalRes.meetingRole,
          firebaseUid: joinedVerifiedUid,
          userId: joinedVerifiedUserId,
          legacyRole: joinedRole,
          ttsEnabled: payload?.ttsEnabled,
          subtitlesOnly: payload?.subtitlesOnly,
          connected: true,
        });

        socket.join(`live:${sessionId}`);
        socket.join(`part:${sessionId}:${joinedParticipantId}`);
        if (
          joinedIsHost ||
          Boolean(evalRes.permissions?.includes('lock_entries'))
        ) {
          socket.join(`host:${sessionId}`);
        }
        const authority = liveSessionStore.resolveActorAuthority(session, {
          actorParticipantId: joinedParticipantId,
          hostKey: joinedIsHost ? session.hostKey : undefined,
          verifiedUid: joinedVerifiedUid,
        });
        socket.emit(
          'live:state',
          sanitizePublicSession(session, joinedIsHost, {
            meetingRole: authority.meetingRole,
            permissions: authority.permissions,
            hostKey: authority.isOrganizer ? session.hostKey : undefined,
          })
        );
        broadcastRoomRoster(sessionId);
      }
    );

    socket.on(
      'live:participant-update',
      async (payload: {
        sessionId?: string;
        guestToken?: string;
        participantId?: string;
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
      }) => {
        if (!allowEvent(socket.id)) return;
        const sessionId = payload?.sessionId || joinedSessionId || '';
        const session =
          liveSessionStore.verifyAccess(sessionId, payload?.guestToken) ||
          (await liveSessionStore.verifyAccessAsync(sessionId, payload?.guestToken));
        if (!session) return;

        const pid = (payload?.participantId || joinedParticipantId).trim();
        let nextMicState = payload?.micState;
        if (
          (nextMicState === 'speaking' || nextMicState === 'mic_enabled') &&
          !liveSessionStore.isAllowedToSpeak(sessionId, pid, joinedVerifiedUid)
        ) {
          socket.emit('live:error', {
            errorCode: 'FLOOR_REQUIRED',
            error: session.allMicsMuted
              ? "Les micros sont coupés par l'organisateur. Demandez la parole."
              : 'Mode modéré : demandez la parole ou attendez que l’organisateur vous l’accorde.',
          });
          nextMicState = 'turn_ended';
        }

        liveSessionStore.upsertParticipant(sessionId, {
          participantId: pid,
          name: payload?.name,
          firstName: payload?.firstName,
          lastName: payload?.lastName,
          statusTitle: payload?.statusTitle,
          shortBio: payload?.shortBio,
          photoDataUrl: payload?.photoDataUrl,
          spokenLang: payload?.spokenLang,
          targetLang: payload?.targetLang,
          firebaseUid: joinedVerifiedUid,
          micState: nextMicState,
          ttsEnabled: payload?.ttsEnabled,
          subtitlesOnly: payload?.subtitlesOnly,
          connected: true,
        });

        broadcastRoomRoster(sessionId);
      }
    );

    socket.on(
      'live:hand-raise',
      async (
        payload: {
          sessionId?: string;
          guestToken?: string;
          participantId?: string;
          participantName?: string;
          spokenLang?: string;
          photoDataUrl?: string;
          raised?: boolean;
        },
        ack?: (res: { ok: boolean; error?: string; status?: SpeakRequestStatus }) => void
      ) => {
        if (!allowEvent(socket.id)) {
          ack?.({ ok: false, error: 'Trop de requêtes.' });
          return;
        }
        const sessionId = payload?.sessionId || joinedSessionId || '';
        const session =
          liveSessionStore.verifyAccess(sessionId, payload?.guestToken) ||
          (await liveSessionStore.verifyAccessAsync(sessionId, payload?.guestToken));
        if (!session) {
          ack?.({ ok: false, error: 'Session introuvable.' });
          return;
        }

        const pid = (payload?.participantId || joinedParticipantId).trim();
        if (payload?.raised === false) {
          liveSessionStore.cancelHand(sessionId, pid);
          ack?.({ ok: true, status: 'cancelled' });
        } else {
          const res = liveSessionStore.raiseHand(
            sessionId,
            pid,
            payload?.participantName,
            payload?.spokenLang,
            payload?.photoDataUrl
          );
          if (!res.ok) {
            socket.emit('live:error', {
              errorCode: 'SPEAK_REQUEST_DENIED',
              error: res.error || 'Demande de parole refusée.',
            });
            ack?.({ ok: false, error: res.error });
            return;
          }
          ack?.({ ok: true, status: 'pending' });
        }
        broadcastRoomRoster(sessionId);
      }
    );

    socket.on(
      'live:yield-floor',
      async (payload: {
        sessionId?: string;
        guestToken?: string;
        participantId?: string;
      }) => {
        if (!allowEvent(socket.id)) return;
        const sessionId = payload?.sessionId || joinedSessionId || '';
        const session =
          liveSessionStore.verifyAccess(sessionId, payload?.guestToken) ||
          (await liveSessionStore.verifyAccessAsync(sessionId, payload?.guestToken));
        if (!session) return;

        const pid = (payload?.participantId || joinedParticipantId).trim();
        liveSessionStore.yieldFloor(sessionId, pid);
        nsp.to(`live:${sessionId}`).emit('live:floor-yielded', {
          sessionId,
          participantId: pid,
          senderSocketId: socket.id,
        });
        broadcastRoomRoster(sessionId);
      }
    );

    socket.on(
      'live:moderator-action',
      async (
        payload: ModeratorActionPayload & {
          sessionId?: string;
          guestToken?: string;
          hostKey?: string;
          actorParticipantId?: string;
        },
        ack?: (response: { ok: boolean; error?: string }) => void
      ) => {
        if (!allowEvent(socket.id)) {
          ack?.({ ok: false, error: 'Trop de requêtes.' });
          return;
        }
        const sessionId = payload?.sessionId || joinedSessionId || '';
        const session =
          liveSessionStore.verifyAccess(sessionId, payload?.guestToken) ||
          (await liveSessionStore.verifyAccessAsync(sessionId, payload?.guestToken));
        if (!session) {
          ack?.({ ok: false, error: 'Session introuvable.' });
          return;
        }

        const actorId = (payload?.actorParticipantId || joinedParticipantId).trim();
        const res = liveSessionStore.applyModeratorAction(
          sessionId,
          actorId,
          joinedRole,
          payload,
          joinedIsHost ? session.hostKey : payload?.hostKey,
          joinedVerifiedUid
        );
        if (!res.ok) {
          socket.emit('live:error', {
            errorCode: 'MODERATOR_REQUIRED',
            error: res.error || 'Action refusée.',
          });
          ack?.({ ok: false, error: res.error || 'Action refusée.' });
          return;
        }

        if (res.forceMuteParticipantIds.length > 0) {
          nsp.to(`live:${sessionId}`).emit('live:force-mute', {
            sessionId,
            targetParticipantIds: res.forceMuteParticipantIds,
            reason: payload.action,
          });
        }
        if (res.grantedParticipantId) {
          nsp.to(`live:${sessionId}`).emit('live:floor-granted', {
            sessionId,
            participantId: res.grantedParticipantId,
          });
        }
        if (res.rejectedSpeakParticipantId) {
          nsp
            .to(`part:${sessionId}:${res.rejectedSpeakParticipantId}`)
            .emit('live:speak-request-rejected', {
              sessionId,
              participantId: res.rejectedSpeakParticipantId,
              message: "Votre demande de parole n'a pas été acceptée pour le moment.",
            });
        }
        if (res.admittedParticipantId) {
          nsp.to(`wait:${sessionId}:${res.admittedParticipantId}`).emit('live:admission-granted', {
            sessionId,
            participantId: res.admittedParticipantId,
            conference: sanitizeConferenceMetadata(session),
          });
        }
        if (res.rejectedParticipantId) {
          nsp.to(`wait:${sessionId}:${res.rejectedParticipantId}`).emit('live:admission-rejected', {
            sessionId,
            participantId: res.rejectedParticipantId,
            message: "Votre demande d'accès à cette conférence a été refusée par l'organisateur.",
          });
        }
        if (res.kickedParticipantId) {
          nsp.to(`part:${sessionId}:${res.kickedParticipantId}`).emit('live:kicked', {
            sessionId,
            participantId: res.kickedParticipantId,
            message: "Vous avez été retiré de cette conférence par l'organisateur.",
          });
        }
        broadcastRoomRoster(sessionId);
        ack?.({ ok: true });
      }
    );

    socket.on(
      'live:turn-update',
      async (payload: {
        sessionId?: string;
        guestToken?: string;
        activeSpeaker?: LiveSpeakerRole | null;
        turnPhase?: LiveRoomTurnPhase;
      }) => {
        if (!allowEvent(socket.id)) return;
        const sessionId = payload?.sessionId || joinedSessionId || '';
        const session =
          liveSessionStore.verifyAccess(sessionId, payload?.guestToken) ||
          (await liveSessionStore.verifyAccessAsync(sessionId, payload?.guestToken));
        if (!session) return;

        const nextPhase: LiveRoomTurnPhase =
          payload.turnPhase === 'listening' ||
          payload.turnPhase === 'processing' ||
          payload.turnPhase === 'speaking'
            ? payload.turnPhase
            : 'idle';
        const nextSpeaker: LiveSpeakerRole | null =
          payload.activeSpeaker === 'user' || payload.activeSpeaker === 'interlocutor'
            ? payload.activeSpeaker
            : null;

        liveSessionStore.markPresence(sessionId, joinedRole);
        liveSessionStore.updateTurnState(sessionId, nextSpeaker, nextPhase);
        nsp.to(`live:${sessionId}`).emit('live:turn-updated', {
          sessionId,
          activeSpeaker: nextSpeaker,
          turnPhase: nextPhase,
          senderSocketId: socket.id,
        });
      }
    );

    socket.on(
      'live:subtitle-upsert',
      async (
        payload: {
          sessionId?: string;
          guestToken?: string;
          entry?: LiveSubtitleEntry;
        },
        ack?: (response: {
          ok: boolean;
          entry?: LiveSubtitleEntry;
          broadcastMs?: number;
          errorCode?: string;
          error?: string;
        }) => void
      ) => {
        if (!allowEvent(socket.id)) {
          ack?.({ ok: false, errorCode: 'RATE_LIMITED', error: 'Trop de requêtes.' });
          return;
        }
        const sessionId = payload?.sessionId || joinedSessionId || '';
        const session =
          liveSessionStore.verifyAccess(sessionId, payload?.guestToken) ||
          (await liveSessionStore.verifyAccessAsync(sessionId, payload?.guestToken));
        if (!session || !payload?.entry) {
          ack?.({ ok: false, errorCode: 'SESSION_OR_ENTRY_INVALID', error: 'Session ou segment invalide.' });
          return;
        }
        if (session.status === 'ENDED' || session.status === 'CANCELLED') {
          ack?.({
            ok: false,
            errorCode: 'CONFERENCE_ENDED',
            error: CONFERENCE_ENDED_EXPIRED_MESSAGE,
          });
          return;
        }
        if (session.status === 'SCHEDULED' && !joinedIsHost) {
          ack?.({
            ok: false,
            errorCode: 'CONFERENCE_SCHEDULED',
            error: buildScheduledNotOpenMessage(
              session.scheduledStartAt || Date.now(),
              session.timezone
            ),
          });
          return;
        }

        const speakerPid = payload.entry.speakerId || joinedParticipantId;
        if (
          !joinedIsHost &&
          session.accessMode === 'waiting_room' &&
          !session.admittedParticipantIds.includes(speakerPid)
        ) {
          ack?.({
            ok: false,
            errorCode: 'WAITING_APPROVAL',
            error: "Vous devez être admis par l'organisateur avant d'intervenir.",
          });
          return;
        }
        if (
          !payload.entry.isPartial &&
          !liveSessionStore.isAllowedToSpeak(sessionId, speakerPid, joinedVerifiedUid)
        ) {
          const floorErr = 'Mode modéré actif : vous n’avez pas encore la parole.';
          socket.emit('live:error', {
            errorCode: 'FLOOR_REQUIRED',
            error: floorErr,
          });
          ack?.({ ok: false, errorCode: 'FLOOR_REQUIRED', error: floorErr });
          return;
        }

        const broadcastStarted = Date.now();
        const enriched = await enrichEntryWithRoomTranslations(sessionId, {
          ...payload.entry,
          speakerId: payload.entry.speakerId || joinedParticipantId,
        });
        const broadcastMs = Math.max(0, Date.now() - broadcastStarted);
        if (!enriched.isPartial && enriched.latencyMetrics) {
          enriched.latencyMetrics = {
            ...enriched.latencyMetrics,
            broadcastMs,
          };
        }

        const res = liveSessionStore.upsertTurn(sessionId, enriched);
        if (!res) {
          ack?.({ ok: false, errorCode: 'UPSERT_FAILED', error: 'Échec d’enregistrement du tour.' });
          return;
        }

        nsp.to(`live:${sessionId}`).emit('live:subtitle-upserted', {
          sessionId,
          entry: res.storedEntry,
          senderSocketId: socket.id,
        });
        ack?.({
          ok: true,
          entry: res.storedEntry,
          broadcastMs,
        });
      }
    );

    socket.on(
      'live:barge-in',
      async (payload: { sessionId?: string; guestToken?: string; byRole?: LiveSpeakerRole }) => {
        if (!allowEvent(socket.id)) return;
        const sessionId = payload?.sessionId || joinedSessionId || '';
        const session =
          liveSessionStore.verifyAccess(sessionId, payload?.guestToken) ||
          (await liveSessionStore.verifyAccessAsync(sessionId, payload?.guestToken));
        if (!session) return;

        liveSessionStore.updateTurnState(sessionId, null, 'idle');
        nsp.to(`live:${sessionId}`).emit('live:barge-in', {
          sessionId,
          byRole: payload?.byRole || joinedRole,
          senderSocketId: socket.id,
        });
      }
    );

    socket.on(
      'live:languages-update',
      async (payload: {
        sessionId?: string;
        guestToken?: string;
        userLang?: string;
        interlocutorLang?: string;
      }) => {
        if (!allowEvent(socket.id)) return;
        const sessionId = payload?.sessionId || joinedSessionId || '';
        const session =
          liveSessionStore.verifyAccess(sessionId, payload?.guestToken) ||
          (await liveSessionStore.verifyAccessAsync(sessionId, payload?.guestToken));
        if (!session) return;

        const updated = liveSessionStore.updateLanguages(
          sessionId,
          payload.userLang || session.userLang,
          payload.interlocutorLang || session.interlocutorLang
        );
        if (!updated) return;

        nsp.to(`live:${sessionId}`).emit('live:languages-updated', {
          sessionId,
          userLang: updated.userLang,
          interlocutorLang: updated.interlocutorLang,
          senderSocketId: socket.id,
        });
      }
    );

    socket.on(
      'live:auto-alternate-update',
      async (payload: {
        sessionId?: string;
        guestToken?: string;
        autoAlternate?: boolean;
      }) => {
        if (!allowEvent(socket.id)) return;
        const sessionId = payload?.sessionId || joinedSessionId || '';
        const session =
          liveSessionStore.verifyAccess(sessionId, payload?.guestToken) ||
          (await liveSessionStore.verifyAccessAsync(sessionId, payload?.guestToken));
        if (!session) return;

        session.autoAlternate = Boolean(payload?.autoAlternate);
        session.updatedAt = Date.now();
        liveSessionStore.persistSession(session);
        nsp.to(`live:${sessionId}`).emit('live:auto-alternate-updated', {
          sessionId,
          autoAlternate: session.autoAlternate,
          senderSocketId: socket.id,
        });
      }
    );

    socket.on('live:clear', async (payload: { sessionId?: string; guestToken?: string }) => {
      if (!allowEvent(socket.id)) return;
      const sessionId = payload?.sessionId || joinedSessionId || '';
      const session =
        liveSessionStore.verifyAccess(sessionId, payload?.guestToken) ||
        (await liveSessionStore.verifyAccessAsync(sessionId, payload?.guestToken));
      if (!session) return;

      liveSessionStore.clearTurns(sessionId);
      nsp.to(`live:${sessionId}`).emit('live:cleared', { sessionId });
    });

    socket.on('disconnect', () => {
      rateBuckets.delete(socket.id);
      if (joinedSessionId) {
        liveSessionStore.markParticipantDisconnected(joinedSessionId, joinedParticipantId);
        broadcastRoomRoster(joinedSessionId);
      }
    });
  });

  return nsp;
}
