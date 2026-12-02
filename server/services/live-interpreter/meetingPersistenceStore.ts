/**
 * Simplify Live — PostgreSQL Persistence Store for Meetings, Participants,
 * Meeting Collaborators, and Meeting Audit Logs.
 *
 * STRICT SEPARATION:
 * This store manages ONLY Simplify Live meeting ownership and per-meeting
 * collaborator delegations. It has ZERO connection to global administrative
 * collaborators (`admin_collaborators`).
 */

import crypto from 'crypto';
import { adminPool, pool } from '../../../src/db/index.ts';

export const MEETING_COLLABORATOR_PERMISSIONS = [
  'view_participants',
  'manage_speak_requests',
  'manage_mics',
  'revoke_floor',
  'kick_participant',
  'lock_entries',
  'view_meeting_info',
  'view_stats',
  'view_transcript',
] as const;

export type MeetingCollaboratorPermission =
  (typeof MEETING_COLLABORATOR_PERMISSIONS)[number];

export type MeetingRole = 'organizer' | 'collaborator' | 'participant';

export type SpeakRequestStatus =
  | 'none'
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'cancelled';

export interface PersistedMeetingCollaborator {
  id: string;
  sessionId: string;
  participantId: string;
  firebaseUid: string | null;
  userId: number | null;
  displayName: string;
  email: string | null;
  permissions: MeetingCollaboratorPermission[];
  grantedByUid: string;
  status: 'active' | 'revoked';
  createdAt: string;
  updatedAt: string;
  revokedAt: string | null;
}

export interface PersistedMeetingAuditEntry {
  id: string;
  sessionId: string;
  actorUid: string | null;
  actorParticipantId: string | null;
  actorRole: string;
  targetParticipantId: string | null;
  action: string;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface PersistedMeetingRow {
  sessionId: string;
  ownerUserId: number | null;
  ownerUid: string;
  ownerEmail: string;
  organizerName: string;
  title: string;
  description: string;
  guestToken: string;
  hostKey: string;
  timezone: string;
  schedulingMethod: string;
  isScheduled: boolean;
  scheduledDate: string | null;
  startTime: string | null;
  endTime: string | null;
  durationMinutes: number | null;
  scheduledStartAt: string | null;
  scheduledEndAt: string | null;
  status: 'SCHEDULED' | 'OPEN' | 'LIVE' | 'ENDED' | 'CANCELLED';
  accessMode: 'open' | 'waiting_room';
  entriesLocked: boolean;
  speakRequestsEnabled: boolean;
  allMicsMuted: boolean;
  moderationMode: 'free' | 'moderated';
  userLang: string;
  interlocutorLang: string;
  settings: Record<string, unknown>;
  turns: unknown[];
  participantCount: number;
  connectedCount: number;
  collaboratorCount: number;
  startedAt: string | null;
  endedAt: string | null;
  endedReason: string | null;
  lastActivityAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface OrganizerMeetingsStats {
  total: number;
  active: number;
  scheduled: number;
  ended: number;
  totalParticipants: number;
}

const STALE_ABANDONED_MS = 2 * 60 * 60 * 1000; // 2 hours of zero sockets & zero activity

function getDbPool() {
  return pool;
}

function getDdlPool() {
  return adminPool || pool;
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(5).toString('hex')}`;
}

export function sanitizeMeetingPermissions(raw: unknown): MeetingCollaboratorPermission[] {
  if (!Array.isArray(raw)) return [];
  const allowed = new Set<string>(MEETING_COLLABORATOR_PERMISSIONS);
  const out = new Set<MeetingCollaboratorPermission>();
  for (const item of raw) {
    if (typeof item === 'string' && allowed.has(item)) {
      out.add(item as MeetingCollaboratorPermission);
    }
  }
  return Array.from(out);
}

let initPromise: Promise<void> | null = null;

export async function ensureLiveMeetingsDatabaseInitialized(): Promise<void> {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    const dbp = getDbPool();
    if (dbp) {
      try {
        const check = await dbp.query(`
          SELECT
            (to_regclass('public.live_meetings') IS NOT NULL) AS t1,
            (to_regclass('public.live_meeting_participants') IS NOT NULL) AS t2,
            (to_regclass('public.live_meeting_collaborators') IS NOT NULL) AS t3,
            (to_regclass('public.live_meeting_audit_logs') IS NOT NULL) AS t4
        `);
        const row = check.rows[0];
        if (row?.t1 && row?.t2 && row?.t3 && row?.t4) {
          await dbp.query('SELECT session_id FROM live_meetings LIMIT 1');
          await dbp.query('SELECT id FROM live_meeting_collaborators LIMIT 1');
          return;
        }
      } catch {
        // Fall through to DDL creation & grants
      }
    }

    const ddl = getDdlPool();
    if (!ddl) return;

    await ddl.query(`
      CREATE TABLE IF NOT EXISTS live_meetings (
        session_id TEXT PRIMARY KEY,
        owner_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        owner_uid TEXT NOT NULL,
        owner_email TEXT NOT NULL DEFAULT '',
        organizer_name TEXT NOT NULL DEFAULT 'Organisateur',
        title TEXT NOT NULL DEFAULT 'Réunion bilingue',
        description TEXT NOT NULL DEFAULT '',
        guest_token TEXT NOT NULL,
        host_key TEXT NOT NULL,
        timezone TEXT NOT NULL DEFAULT 'Africa/Porto-Novo',
        scheduling_method TEXT NOT NULL DEFAULT 'immediate',
        is_scheduled BOOLEAN NOT NULL DEFAULT FALSE,
        scheduled_date TEXT,
        start_time TEXT,
        end_time TEXT,
        duration_minutes INTEGER,
        scheduled_start_at TIMESTAMPTZ,
        scheduled_end_at TIMESTAMPTZ,
        status TEXT NOT NULL DEFAULT 'LIVE',
        access_mode TEXT NOT NULL DEFAULT 'open',
        entries_locked BOOLEAN NOT NULL DEFAULT FALSE,
        speak_requests_enabled BOOLEAN NOT NULL DEFAULT TRUE,
        all_mics_muted BOOLEAN NOT NULL DEFAULT FALSE,
        moderation_mode TEXT NOT NULL DEFAULT 'free',
        user_lang TEXT NOT NULL DEFAULT 'fr',
        interlocutor_lang TEXT NOT NULL DEFAULT 'en',
        settings_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        turns_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        participant_count INTEGER NOT NULL DEFAULT 0,
        started_at TIMESTAMPTZ,
        ended_at TIMESTAMPTZ,
        ended_reason TEXT,
        last_activity_at TIMESTAMPTZ DEFAULT NOW(),
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_live_meetings_owner_uid ON live_meetings(owner_uid, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_live_meetings_owner_status ON live_meetings(owner_uid, status);

      CREATE TABLE IF NOT EXISTS live_meeting_participants (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL REFERENCES live_meetings(session_id) ON DELETE CASCADE,
        participant_id TEXT NOT NULL,
        firebase_uid TEXT,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        display_name TEXT NOT NULL DEFAULT 'Participant',
        spoken_lang TEXT NOT NULL DEFAULT 'fr',
        target_lang TEXT NOT NULL DEFAULT 'en',
        meeting_role TEXT NOT NULL DEFAULT 'participant',
        mic_allowed BOOLEAN NOT NULL DEFAULT TRUE,
        mic_state TEXT NOT NULL DEFAULT 'idle',
        speak_request_status TEXT NOT NULL DEFAULT 'none',
        connected BOOLEAN NOT NULL DEFAULT FALSE,
        joined_at TIMESTAMPTZ DEFAULT NOW(),
        last_seen_at TIMESTAMPTZ DEFAULT NOW(),
        left_at TIMESTAMPTZ,
        CONSTRAINT live_meeting_participants_session_pid_key UNIQUE (session_id, participant_id)
      );
      CREATE INDEX IF NOT EXISTS idx_live_meeting_participants_session ON live_meeting_participants(session_id);

      CREATE TABLE IF NOT EXISTS live_meeting_collaborators (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL REFERENCES live_meetings(session_id) ON DELETE CASCADE,
        participant_id TEXT NOT NULL,
        firebase_uid TEXT,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        display_name TEXT NOT NULL DEFAULT 'Collaborateur',
        email TEXT,
        permissions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        granted_by_uid TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'active',
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW(),
        revoked_at TIMESTAMPTZ,
        CONSTRAINT live_meeting_collaborators_session_pid_key UNIQUE (session_id, participant_id)
      );
      CREATE INDEX IF NOT EXISTS idx_live_meeting_collaborators_session ON live_meeting_collaborators(session_id, status);

      CREATE TABLE IF NOT EXISTS live_meeting_audit_logs (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL REFERENCES live_meetings(session_id) ON DELETE CASCADE,
        actor_uid TEXT,
        actor_participant_id TEXT,
        actor_role TEXT NOT NULL DEFAULT 'organizer',
        target_participant_id TEXT,
        action TEXT NOT NULL,
        details_json JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_live_meeting_audit_session ON live_meeting_audit_logs(session_id, created_at DESC);
    `);

    const appUser = process.env.SQL_USER || 'ai_studio_app_user';
    const tables = [
      'live_meetings',
      'live_meeting_participants',
      'live_meeting_collaborators',
      'live_meeting_audit_logs',
    ];
    for (const tbl of tables) {
      try {
        await ddl.query(`GRANT ALL PRIVILEGES ON TABLE ${tbl} TO "${appUser.replace(/"/g, '')}"`);
      } catch {
        // Ignore if role does not exist
      }
      try {
        await ddl.query(`GRANT ALL PRIVILEGES ON TABLE ${tbl} TO PUBLIC`);
      } catch {
        // Ignore
      }
    }
  })().catch((err) => {
    initPromise = null;
    console.warn('[LiveMeetingsStore] DB init warning:', err?.message || err);
  });

  return initPromise;
}

export interface PersistMeetingInput {
  sessionId: string;
  ownerUserId?: number | null;
  ownerUid: string;
  ownerEmail?: string;
  organizerName?: string;
  title: string;
  description?: string;
  guestToken: string;
  hostKey: string;
  timezone?: string;
  schedulingMethod?: string;
  isScheduled?: boolean;
  scheduledDate?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  durationMinutes?: number | null;
  scheduledStartAt?: number | null;
  scheduledEndAt?: number | null;
  status: 'SCHEDULED' | 'OPEN' | 'LIVE' | 'ENDED' | 'CANCELLED';
  accessMode?: 'open' | 'waiting_room';
  entriesLocked?: boolean;
  speakRequestsEnabled?: boolean;
  allMicsMuted?: boolean;
  moderationMode?: 'free' | 'moderated';
  userLang?: string;
  interlocutorLang?: string;
  settings?: Record<string, unknown>;
  turns?: unknown[];
  participantCount?: number;
  startedAt?: number | null;
  endedAt?: number | null;
  endedReason?: string | null;
  lastActivityAt?: number;
}

export async function persistMeetingToDb(input: PersistMeetingInput): Promise<void> {
  await ensureLiveMeetingsDatabaseInitialized();
  const dbp = getDbPool();
  if (!dbp || !input.ownerUid) return;

  try {
    await dbp.query(
      `
      INSERT INTO live_meetings (
        session_id, owner_user_id, owner_uid, owner_email, organizer_name,
        title, description, guest_token, host_key, timezone,
        scheduling_method, is_scheduled, scheduled_date, start_time, end_time,
        duration_minutes, scheduled_start_at, scheduled_end_at, status,
        access_mode, entries_locked, speak_requests_enabled, all_mics_muted,
        moderation_mode, user_lang, interlocutor_lang, settings_json, turns_json,
        participant_count, started_at, ended_at, ended_reason, last_activity_at, updated_at
      ) VALUES (
        $1, $2, $3, $4, $5,
        $6, $7, $8, $9, $10,
        $11, $12, $13, $14, $15,
        $16, $17, $18, $19,
        $20, $21, $22, $23,
        $24, $25, $26, $27::jsonb, $28::jsonb,
        $29, $30, $31, $32, $33, NOW()
      )
      ON CONFLICT (session_id) DO UPDATE SET
        owner_user_id = COALESCE(EXCLUDED.owner_user_id, live_meetings.owner_user_id),
        organizer_name = EXCLUDED.organizer_name,
        title = EXCLUDED.title,
        description = EXCLUDED.description,
        guest_token = EXCLUDED.guest_token,
        timezone = EXCLUDED.timezone,
        scheduling_method = EXCLUDED.scheduling_method,
        is_scheduled = EXCLUDED.is_scheduled,
        scheduled_date = EXCLUDED.scheduled_date,
        start_time = EXCLUDED.start_time,
        end_time = EXCLUDED.end_time,
        duration_minutes = EXCLUDED.duration_minutes,
        scheduled_start_at = EXCLUDED.scheduled_start_at,
        scheduled_end_at = EXCLUDED.scheduled_end_at,
        status = EXCLUDED.status,
        access_mode = EXCLUDED.access_mode,
        entries_locked = EXCLUDED.entries_locked,
        speak_requests_enabled = EXCLUDED.speak_requests_enabled,
        all_mics_muted = EXCLUDED.all_mics_muted,
        moderation_mode = EXCLUDED.moderation_mode,
        user_lang = EXCLUDED.user_lang,
        interlocutor_lang = EXCLUDED.interlocutor_lang,
        settings_json = EXCLUDED.settings_json,
        turns_json = EXCLUDED.turns_json,
        participant_count = GREATEST(live_meetings.participant_count, EXCLUDED.participant_count),
        started_at = COALESCE(EXCLUDED.started_at, live_meetings.started_at),
        ended_at = COALESCE(EXCLUDED.ended_at, live_meetings.ended_at),
        ended_reason = COALESCE(EXCLUDED.ended_reason, live_meetings.ended_reason),
        last_activity_at = EXCLUDED.last_activity_at,
        updated_at = NOW()
      `,
      [
        input.sessionId,
        input.ownerUserId ?? null,
        input.ownerUid,
        input.ownerEmail || '',
        input.organizerName || 'Organisateur',
        input.title || 'Réunion bilingue',
        input.description || '',
        input.guestToken,
        input.hostKey,
        input.timezone || 'Africa/Porto-Novo',
        input.schedulingMethod || 'immediate',
        Boolean(input.isScheduled),
        input.scheduledDate ?? null,
        input.startTime ?? null,
        input.endTime ?? null,
        input.durationMinutes ?? null,
        input.scheduledStartAt ? new Date(input.scheduledStartAt) : null,
        input.scheduledEndAt ? new Date(input.scheduledEndAt) : null,
        input.status,
        input.accessMode || 'open',
        Boolean(input.entriesLocked),
        input.speakRequestsEnabled !== false,
        Boolean(input.allMicsMuted),
        input.moderationMode || 'free',
        input.userLang || 'fr',
        input.interlocutorLang || 'en',
        JSON.stringify(input.settings || {}),
        JSON.stringify(Array.isArray(input.turns) ? input.turns.slice(-150) : []),
        Math.max(0, input.participantCount ?? 0),
        input.startedAt ? new Date(input.startedAt) : null,
        input.endedAt ? new Date(input.endedAt) : null,
        input.endedReason ?? null,
        input.lastActivityAt ? new Date(input.lastActivityAt) : new Date(),
      ]
    );
  } catch (err: any) {
    console.warn('[LiveMeetingsStore] persistMeetingToDb warning:', err?.message || err);
  }
}

export async function upsertMeetingParticipantInDb(input: {
  sessionId: string;
  participantId: string;
  firebaseUid?: string | null;
  userId?: number | null;
  displayName: string;
  spokenLang: string;
  targetLang: string;
  meetingRole: MeetingRole;
  micAllowed: boolean;
  micState: string;
  speakRequestStatus: SpeakRequestStatus;
  connected: boolean;
}): Promise<void> {
  await ensureLiveMeetingsDatabaseInitialized();
  const dbp = getDbPool();
  if (!dbp) return;

  try {
    await dbp.query(
      `
      INSERT INTO live_meeting_participants (
        id, session_id, participant_id, firebase_uid, user_id, display_name,
        spoken_lang, target_lang, meeting_role, mic_allowed, mic_state,
        speak_request_status, connected, joined_at, last_seen_at, left_at
      ) VALUES (
        $1, $2, $3, $4, $5, $6,
        $7, $8, $9, $10, $11,
        $12, $13, NOW(), NOW(), CASE WHEN $13 THEN NULL ELSE NOW() END
      )
      ON CONFLICT (session_id, participant_id) DO UPDATE SET
        firebase_uid = COALESCE(EXCLUDED.firebase_uid, live_meeting_participants.firebase_uid),
        user_id = COALESCE(EXCLUDED.user_id, live_meeting_participants.user_id),
        display_name = EXCLUDED.display_name,
        spoken_lang = EXCLUDED.spoken_lang,
        target_lang = EXCLUDED.target_lang,
        meeting_role = EXCLUDED.meeting_role,
        mic_allowed = EXCLUDED.mic_allowed,
        mic_state = EXCLUDED.mic_state,
        speak_request_status = EXCLUDED.speak_request_status,
        connected = EXCLUDED.connected,
        last_seen_at = NOW(),
        left_at = CASE WHEN EXCLUDED.connected THEN NULL ELSE NOW() END
      `,
      [
        makeId('lmp'),
        input.sessionId,
        input.participantId,
        input.firebaseUid ?? null,
        input.userId ?? null,
        input.displayName || 'Participant',
        input.spokenLang || 'fr',
        input.targetLang || 'en',
        input.meetingRole,
        input.micAllowed,
        input.micState || 'idle',
        input.speakRequestStatus || 'none',
        Boolean(input.connected),
      ]
    );
  } catch (err: any) {
    // Ignore FK violation for transient unowned sessions
    if (!String(err?.message || '').includes('foreign key')) {
      console.warn('[LiveMeetingsStore] upsertParticipant warning:', err?.message || err);
    }
  }
}

export async function loadMeetingFromDb(sessionId: string): Promise<{
  meeting: PersistedMeetingRow;
  collaborators: PersistedMeetingCollaborator[];
  participants: Array<{
    participantId: string;
    firebaseUid: string | null;
    userId: number | null;
    displayName: string;
    spokenLang: string;
    targetLang: string;
    meetingRole: MeetingRole;
    micAllowed: boolean;
    micState: string;
    speakRequestStatus: SpeakRequestStatus;
    connected: boolean;
    joinedAt: string;
    lastSeenAt: string;
  }>;
} | null> {
  await ensureLiveMeetingsDatabaseInitialized();
  const dbp = getDbPool();
  if (!dbp) return null;

  try {
    const res = await dbp.query(`SELECT * FROM live_meetings WHERE session_id = $1 LIMIT 1`, [
      sessionId,
    ]);
    const row = res.rows[0];
    if (!row) return null;

    const [collabRes, partRes] = await Promise.all([
      dbp.query(
        `SELECT * FROM live_meeting_collaborators WHERE session_id = $1 ORDER BY created_at ASC`,
        [sessionId]
      ),
      dbp.query(
        `SELECT * FROM live_meeting_participants WHERE session_id = $1 ORDER BY joined_at ASC`,
        [sessionId]
      ),
    ]);

    const collaborators: PersistedMeetingCollaborator[] = collabRes.rows.map(mapCollaboratorRow);
    const participants = partRes.rows.map((p: any) => ({
      participantId: p.participant_id,
      firebaseUid: p.firebase_uid || null,
      userId: p.user_id ?? null,
      displayName: p.display_name || 'Participant',
      spokenLang: p.spoken_lang || 'fr',
      targetLang: p.target_lang || 'en',
      meetingRole: (p.meeting_role || 'participant') as MeetingRole,
      micAllowed: Boolean(p.mic_allowed),
      micState: p.mic_state || 'idle',
      speakRequestStatus: (p.speak_request_status || 'none') as SpeakRequestStatus,
      connected: Boolean(p.connected),
      joinedAt: p.joined_at ? new Date(p.joined_at).toISOString() : new Date().toISOString(),
      lastSeenAt: p.last_seen_at ? new Date(p.last_seen_at).toISOString() : new Date().toISOString(),
    }));

    return {
      meeting: mapMeetingRow(row, 0, collaborators.filter((c) => c.status === 'active').length),
      collaborators,
      participants,
    };
  } catch (err: any) {
    console.warn('[LiveMeetingsStore] loadMeetingFromDb warning:', err?.message || err);
    return null;
  }
}

function mapMeetingRow(
  row: any,
  connectedCount: number,
  collaboratorCount: number
): PersistedMeetingRow {
  return {
    sessionId: row.session_id,
    ownerUserId: row.owner_user_id ?? null,
    ownerUid: row.owner_uid,
    ownerEmail: row.owner_email || '',
    organizerName: row.organizer_name || 'Organisateur',
    title: row.title || 'Réunion bilingue',
    description: row.description || '',
    guestToken: row.guest_token,
    hostKey: row.host_key,
    timezone: row.timezone || 'Africa/Porto-Novo',
    schedulingMethod: row.scheduling_method || 'immediate',
    isScheduled: Boolean(row.is_scheduled),
    scheduledDate: row.scheduled_date || null,
    startTime: row.start_time || null,
    endTime: row.end_time || null,
    durationMinutes: row.duration_minutes ?? null,
    scheduledStartAt: row.scheduled_start_at ? new Date(row.scheduled_start_at).toISOString() : null,
    scheduledEndAt: row.scheduled_end_at ? new Date(row.scheduled_end_at).toISOString() : null,
    status: (row.status || 'LIVE') as PersistedMeetingRow['status'],
    accessMode: (row.access_mode === 'waiting_room' ? 'waiting_room' : 'open'),
    entriesLocked: Boolean(row.entries_locked),
    speakRequestsEnabled: row.speak_requests_enabled !== false,
    allMicsMuted: Boolean(row.all_mics_muted),
    moderationMode: row.moderation_mode === 'moderated' ? 'moderated' : 'free',
    userLang: row.user_lang || 'fr',
    interlocutorLang: row.interlocutor_lang || 'en',
    settings: typeof row.settings_json === 'object' && row.settings_json ? row.settings_json : {},
    turns: Array.isArray(row.turns_json) ? row.turns_json : [],
    participantCount: Math.max(Number(row.participant_count || 0), connectedCount),
    connectedCount,
    collaboratorCount,
    startedAt: row.started_at ? new Date(row.started_at).toISOString() : null,
    endedAt: row.ended_at ? new Date(row.ended_at).toISOString() : null,
    endedReason: row.ended_reason || null,
    lastActivityAt: row.last_activity_at
      ? new Date(row.last_activity_at).toISOString()
      : new Date().toISOString(),
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : new Date().toISOString(),
  };
}

function mapCollaboratorRow(row: any): PersistedMeetingCollaborator {
  return {
    id: row.id,
    sessionId: row.session_id,
    participantId: row.participant_id,
    firebaseUid: row.firebase_uid || null,
    userId: row.user_id ?? null,
    displayName: row.display_name || 'Collaborateur',
    email: row.email || null,
    permissions: sanitizeMeetingPermissions(row.permissions_json),
    grantedByUid: row.granted_by_uid,
    status: row.status === 'revoked' ? 'revoked' : 'active',
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : new Date().toISOString(),
    revokedAt: row.revoked_at ? new Date(row.revoked_at).toISOString() : null,
  };
}

/**
 * Lists ONLY meetings owned by `ownerUid`, reconciling real liveness against
 * currently connected sockets and schedule expiry so stale/abandoned rooms
 * are NEVER falsely shown as live.
 */
export async function listOrganizerMeetings(options: {
  ownerUid: string;
  statusFilter?: string;
  search?: string;
  getLiveConnectedCount?: (sessionId: string) => number;
}): Promise<{
  meetings: PersistedMeetingRow[];
  stats: OrganizerMeetingsStats;
}> {
  await ensureLiveMeetingsDatabaseInitialized();
  const dbp = getDbPool();
  if (!dbp) {
    return {
      meetings: [],
      stats: { total: 0, active: 0, scheduled: 0, ended: 0, totalParticipants: 0 },
    };
  }

  const res = await dbp.query(
    `
    SELECT
      m.*,
      COALESCE(c.active_collab_count, 0)::int AS active_collab_count,
      COALESCE(p.recorded_part_count, 0)::int AS recorded_part_count
    FROM live_meetings m
    LEFT JOIN (
      SELECT session_id, COUNT(*) AS active_collab_count
      FROM live_meeting_collaborators
      WHERE status = 'active'
      GROUP BY session_id
    ) c ON c.session_id = m.session_id
    LEFT JOIN (
      SELECT session_id, COUNT(*) AS recorded_part_count
      FROM live_meeting_participants
      GROUP BY session_id
    ) p ON p.session_id = m.session_id
    WHERE m.owner_uid = $1
    ORDER BY m.created_at DESC
    LIMIT 200
    `,
    [options.ownerUid]
  );

  const now = Date.now();
  const allMeetings: PersistedMeetingRow[] = [];

  for (const row of res.rows) {
    const connectedCount = options.getLiveConnectedCount
      ? options.getLiveConnectedCount(row.session_id)
      : 0;
    let effectiveStatus = (row.status || 'LIVE') as PersistedMeetingRow['status'];
    let endedReason = row.ended_reason || null;
    let endedAt = row.ended_at ? new Date(row.ended_at).toISOString() : null;

    // Real liveness & abandonment reconciliation
    if (effectiveStatus === 'LIVE' || effectiveStatus === 'OPEN') {
      const schedEndMs = row.scheduled_end_at ? new Date(row.scheduled_end_at).getTime() : null;
      const lastActMs = row.last_activity_at
        ? new Date(row.last_activity_at).getTime()
        : new Date(row.created_at || now).getTime();

      if (connectedCount === 0 && schedEndMs && now > schedEndMs + 10 * 60 * 1000) {
        effectiveStatus = 'ENDED';
        endedReason = endedReason || 'scheduled_end_reached';
        endedAt = endedAt || new Date(schedEndMs).toISOString();
        await dbp
          .query(
            `UPDATE live_meetings SET status = 'ENDED', ended_at = COALESCE(ended_at, $2), ended_reason = COALESCE(ended_reason, $3), updated_at = NOW() WHERE session_id = $1`,
            [row.session_id, new Date(schedEndMs), endedReason]
          )
          .catch(() => {});
      } else if (connectedCount === 0 && now - lastActMs > STALE_ABANDONED_MS) {
        effectiveStatus = 'ENDED';
        endedReason = endedReason || 'abandoned_inactivity';
        endedAt = endedAt || new Date(lastActMs + STALE_ABANDONED_MS).toISOString();
        await dbp
          .query(
            `UPDATE live_meetings SET status = 'ENDED', ended_at = COALESCE(ended_at, $2), ended_reason = COALESCE(ended_reason, $3), updated_at = NOW() WHERE session_id = $1`,
            [row.session_id, new Date(lastActMs + STALE_ABANDONED_MS), endedReason]
          )
          .catch(() => {});
      }
    } else if (effectiveStatus === 'SCHEDULED') {
      const schedEndMs = row.scheduled_end_at ? new Date(row.scheduled_end_at).getTime() : null;
      if (connectedCount === 0 && schedEndMs && now > schedEndMs) {
        effectiveStatus = 'ENDED';
        endedReason = endedReason || 'scheduled_window_expired';
        endedAt = endedAt || new Date(schedEndMs).toISOString();
        await dbp
          .query(
            `UPDATE live_meetings SET status = 'ENDED', ended_at = COALESCE(ended_at, $2), ended_reason = COALESCE(ended_reason, $3), updated_at = NOW() WHERE session_id = $1`,
            [row.session_id, new Date(schedEndMs), endedReason]
          )
          .catch(() => {});
      }
    }

    const mapped = mapMeetingRow(
      {
        ...row,
        status: effectiveStatus,
        ended_reason: endedReason,
        ended_at: endedAt,
        participant_count: Math.max(
          Number(row.participant_count || 0),
          Number(row.recorded_part_count || 0),
          connectedCount
        ),
      },
      connectedCount,
      Number(row.active_collab_count || 0)
    );
    allMeetings.push(mapped);
  }

  const stats: OrganizerMeetingsStats = {
    total: allMeetings.length,
    active: allMeetings.filter((m) => m.status === 'LIVE' || m.status === 'OPEN').length,
    scheduled: allMeetings.filter((m) => m.status === 'SCHEDULED').length,
    ended: allMeetings.filter((m) => m.status === 'ENDED' || m.status === 'CANCELLED').length,
    totalParticipants: allMeetings.reduce((acc, m) => acc + m.participantCount, 0),
  };

  let filtered = allMeetings;
  const statusFilter = (options.statusFilter || 'all').toLowerCase();
  if (statusFilter === 'active') {
    filtered = filtered.filter((m) => m.status === 'LIVE' || m.status === 'OPEN');
  } else if (statusFilter === 'scheduled') {
    filtered = filtered.filter((m) => m.status === 'SCHEDULED');
  } else if (statusFilter === 'ended') {
    filtered = filtered.filter((m) => m.status === 'ENDED' || m.status === 'CANCELLED');
  }

  const search = (options.search || '').trim().toLowerCase();
  if (search) {
    filtered = filtered.filter(
      (m) =>
        m.title.toLowerCase().includes(search) ||
        m.description.toLowerCase().includes(search) ||
        m.sessionId.toLowerCase().includes(search) ||
        m.userLang.toLowerCase().includes(search) ||
        m.interlocutorLang.toLowerCase().includes(search)
    );
  }

  return { meetings: filtered, stats };
}

export async function getOrganizerMeetingDetail(
  sessionId: string,
  ownerUid: string,
  connectedCount = 0
): Promise<{
  meeting: PersistedMeetingRow;
  participants: Array<{
    participantId: string;
    firebaseUid: string | null;
    displayName: string;
    spokenLang: string;
    targetLang: string;
    meetingRole: MeetingRole;
    micAllowed: boolean;
    micState: string;
    speakRequestStatus: SpeakRequestStatus;
    connected: boolean;
    joinedAt: string;
    lastSeenAt: string;
  }>;
  collaborators: PersistedMeetingCollaborator[];
  auditLogs: PersistedMeetingAuditEntry[];
} | null> {
  await ensureLiveMeetingsDatabaseInitialized();
  const dbp = getDbPool();
  if (!dbp) return null;

  const res = await dbp.query(
    `SELECT * FROM live_meetings WHERE session_id = $1 AND owner_uid = $2 LIMIT 1`,
    [sessionId, ownerUid]
  );
  const row = res.rows[0];
  if (!row) return null;

  const [partRes, collabRes, auditRes] = await Promise.all([
    dbp.query(
      `SELECT * FROM live_meeting_participants WHERE session_id = $1 ORDER BY joined_at ASC`,
      [sessionId]
    ),
    dbp.query(
      `SELECT * FROM live_meeting_collaborators WHERE session_id = $1 ORDER BY created_at ASC`,
      [sessionId]
    ),
    dbp.query(
      `SELECT * FROM live_meeting_audit_logs WHERE session_id = $1 ORDER BY created_at DESC LIMIT 100`,
      [sessionId]
    ),
  ]);

  const collaborators = collabRes.rows.map(mapCollaboratorRow);
  return {
    meeting: mapMeetingRow(
      row,
      connectedCount,
      collaborators.filter((c) => c.status === 'active').length
    ),
    participants: partRes.rows.map((p: any) => ({
      participantId: p.participant_id,
      firebaseUid: p.firebase_uid || null,
      displayName: p.display_name || 'Participant',
      spokenLang: p.spoken_lang || 'fr',
      targetLang: p.target_lang || 'en',
      meetingRole: (p.meeting_role || 'participant') as MeetingRole,
      micAllowed: Boolean(p.mic_allowed),
      micState: p.mic_state || 'idle',
      speakRequestStatus: (p.speak_request_status || 'none') as SpeakRequestStatus,
      connected: Boolean(p.connected),
      joinedAt: p.joined_at ? new Date(p.joined_at).toISOString() : new Date().toISOString(),
      lastSeenAt: p.last_seen_at ? new Date(p.last_seen_at).toISOString() : new Date().toISOString(),
    })),
    collaborators,
    auditLogs: auditRes.rows.map((a: any) => ({
      id: a.id,
      sessionId: a.session_id,
      actorUid: a.actor_uid || null,
      actorParticipantId: a.actor_participant_id || null,
      actorRole: a.actor_role || 'organizer',
      targetParticipantId: a.target_participant_id || null,
      action: a.action,
      details: typeof a.details_json === 'object' && a.details_json ? a.details_json : {},
      createdAt: a.created_at ? new Date(a.created_at).toISOString() : new Date().toISOString(),
    })),
  };
}

export async function deleteOrganizerMeetingFromDb(
  sessionId: string,
  ownerUid: string
): Promise<boolean> {
  await ensureLiveMeetingsDatabaseInitialized();
  const dbp = getDbPool();
  if (!dbp) return false;

  const res = await dbp.query(
    `DELETE FROM live_meetings WHERE session_id = $1 AND owner_uid = $2 RETURNING session_id`,
    [sessionId, ownerUid]
  );
  return (res.rowCount || 0) > 0;
}

export async function upsertMeetingCollaboratorInDb(input: {
  sessionId: string;
  participantId: string;
  firebaseUid?: string | null;
  userId?: number | null;
  displayName: string;
  email?: string | null;
  permissions: MeetingCollaboratorPermission[];
  grantedByUid: string;
}): Promise<PersistedMeetingCollaborator | null> {
  await ensureLiveMeetingsDatabaseInitialized();
  const dbp = getDbPool();
  const cleanPerms = sanitizeMeetingPermissions(input.permissions);
  const nowIso = new Date().toISOString();

  if (!dbp) {
    return {
      id: makeId('lmc'),
      sessionId: input.sessionId,
      participantId: input.participantId,
      firebaseUid: input.firebaseUid ?? null,
      userId: input.userId ?? null,
      displayName: input.displayName,
      email: input.email ?? null,
      permissions: cleanPerms,
      grantedByUid: input.grantedByUid,
      status: 'active',
      createdAt: nowIso,
      updatedAt: nowIso,
      revokedAt: null,
    };
  }

  const res = await dbp.query(
    `
    INSERT INTO live_meeting_collaborators (
      id, session_id, participant_id, firebase_uid, user_id,
      display_name, email, permissions_json, granted_by_uid, status,
      created_at, updated_at, revoked_at
    ) VALUES (
      $1, $2, $3, $4, $5,
      $6, $7, $8::jsonb, $9, 'active',
      NOW(), NOW(), NULL
    )
    ON CONFLICT (session_id, participant_id) DO UPDATE SET
      firebase_uid = COALESCE(EXCLUDED.firebase_uid, live_meeting_collaborators.firebase_uid),
      user_id = COALESCE(EXCLUDED.user_id, live_meeting_collaborators.user_id),
      display_name = EXCLUDED.display_name,
      email = COALESCE(EXCLUDED.email, live_meeting_collaborators.email),
      permissions_json = EXCLUDED.permissions_json,
      granted_by_uid = EXCLUDED.granted_by_uid,
      status = 'active',
      revoked_at = NULL,
      updated_at = NOW()
    RETURNING *
    `,
    [
      makeId('lmc'),
      input.sessionId,
      input.participantId,
      input.firebaseUid ?? null,
      input.userId ?? null,
      input.displayName || 'Collaborateur',
      input.email ?? null,
      JSON.stringify(cleanPerms),
      input.grantedByUid,
    ]
  );

  return res.rows[0] ? mapCollaboratorRow(res.rows[0]) : null;
}

export async function revokeMeetingCollaboratorInDb(
  sessionId: string,
  participantId: string
): Promise<boolean> {
  await ensureLiveMeetingsDatabaseInitialized();
  const dbp = getDbPool();
  if (!dbp) return true;

  const res = await dbp.query(
    `
    UPDATE live_meeting_collaborators
    SET status = 'revoked', revoked_at = NOW(), updated_at = NOW()
    WHERE session_id = $1 AND participant_id = $2
    RETURNING id
    `,
    [sessionId, participantId]
  );
  return (res.rowCount || 0) > 0;
}

export async function appendMeetingAuditLog(input: {
  sessionId: string;
  actorUid?: string | null;
  actorParticipantId?: string | null;
  actorRole: string;
  targetParticipantId?: string | null;
  action: string;
  details?: Record<string, unknown>;
}): Promise<void> {
  await ensureLiveMeetingsDatabaseInitialized();
  const dbp = getDbPool();
  if (!dbp) return;

  try {
    await dbp.query(
      `
      INSERT INTO live_meeting_audit_logs (
        id, session_id, actor_uid, actor_participant_id, actor_role,
        target_participant_id, action, details_json, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, NOW())
      `,
      [
        makeId('lma'),
        input.sessionId,
        input.actorUid ?? null,
        input.actorParticipantId ?? null,
        input.actorRole || 'organizer',
        input.targetParticipantId ?? null,
        input.action,
        JSON.stringify(input.details || {}),
      ]
    );
  } catch (err: any) {
    // Ignore FK error if session wasn't persisted yet
    if (!String(err?.message || '').includes('foreign key')) {
      console.warn('[LiveMeetingsStore] audit log warning:', err?.message || err);
    }
  }
}
