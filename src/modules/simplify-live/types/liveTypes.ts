/**
 * Simplify Live — Core Types & Contracts
 * Commercial-safe, auditable contracts for real-time voice interpretation.
 */

export type LiveConversationMode =
  | 'personal_interpreter' // Mode A: Captures interlocutor only; user replies directly
  | 'bilingual_conversation'; // Mode B: Reliable alternating turn-taking + subtitles + TTS

export type EngineProcessingTarget = 'internal_server' | 'client_local';

export type ComponentCategory =
  | 'vad'
  | 'asr'
  | 'mt'
  | 'tts'
  | 'g2p'
  | 'runtime'
  | 'voice_asset';

export type LicenseValidationStatus =
  | 'APPROVED'
  | 'CONDITIONAL_ISOLATED'
  | 'EXCLUDED';

export interface LicenseRegistryEntry {
  id: string;
  name: string;
  category: ComponentCategory;
  version: string;
  originUrl: string;
  originalLicense: string;
  downloadedVersionLicense: string;
  onnxConversionLicense: string;
  dependencyLicenses: string[];
  voiceRightsLicense: string;
  commercialAllowed: boolean;
  requiresAttribution: boolean;
  obligations: string[];
  validationStatus: LicenseValidationStatus;
  statusRationale: string;
  runtimeTarget: 'client_local' | 'internal_server' | 'both' | 'none';
  supportedLanguageCodes: string[];
  estimatedDiskSizeMb?: number;
  sha256Required: boolean;
}

export type LanguageReadinessLevel =
  | 'COMMERCIAL_READY' // Verified permissive ASR + MT + TTS all available
  | 'PARTIAL_TTS_PENDING' // Commercial ASR + MT verified; internal commercial TTS still pending
  | 'EXPERIMENTAL_LIMITED' // Partial or weak quality; not guaranteed for v1 production
  | 'UNAVAILABLE'; // Missing permissive ASR/MT/TTS without NC restriction

export interface EngineSupportDetail {
  supported: boolean;
  componentIds: string[];
  notes: string;
}

export interface LiveLanguageCapability {
  code: string; // ISO 639-1 or ISO 639-3
  nameFr: string;
  nativeName: string;
  flag: string;
  isRtl: boolean;
  readiness: LanguageReadinessLevel;
  offlineLocalCapable: boolean;
  serverCapable: boolean;
  asr: EngineSupportDetail;
  mt: EngineSupportDetail;
  tts: EngineSupportDetail;
}

export interface DeviceCapabilityReport {
  hasSecureContext: boolean;
  hasAudioWorklet: boolean;
  hasWebGpu: boolean;
  hasSharedArrayBuffer: boolean;
  deviceMemoryGb: number | null;
  hardwareConcurrency: number;
  storageQuotaMb: number | null;
  recommendedTarget: EngineProcessingTarget;
  offlineEligible: boolean;
  reason: string;
}

export type ParticipantMicState =
  | 'mic_enabled'
  | 'speaking'
  | 'paused_silence'
  | 'turn_ended'
  | 'floor_yielded';

export type MeetingModerationMode = 'free' | 'moderated';
export type MeetingParticipantRole = 'moderator' | 'participant';
export type MeetingRole = 'organizer' | 'collaborator' | 'participant';

export type MeetingCollaboratorPermission =
  | 'view_participants'
  | 'manage_speak_requests'
  | 'manage_mics'
  | 'revoke_floor'
  | 'kick_participant'
  | 'lock_entries'
  | 'view_meeting_info'
  | 'view_stats'
  | 'view_transcript';

export type SpeakRequestStatus =
  | 'none'
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'cancelled';

export interface MeetingCollaboratorRecord {
  id?: string;
  participantId: string;
  firebaseUid?: string | null;
  displayName: string;
  email?: string | null;
  permissions: MeetingCollaboratorPermission[];
  status: 'active' | 'revoked';
  createdAt?: string;
  updatedAt?: string;
}

export interface OrganizerMeetingSummary {
  sessionId: string;
  title: string;
  description: string;
  organizerName: string;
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
  status: ConferenceStatus;
  accessMode: ConferenceAccessMode;
  entriesLocked: boolean;
  speakRequestsEnabled: boolean;
  allMicsMuted: boolean;
  moderationMode: MeetingModerationMode;
  userLang: string;
  interlocutorLang: string;
  participantCount: number;
  connectedCount: number;
  collaboratorCount: number;
  startedAt: string | null;
  endedAt: string | null;
  endedReason: string | null;
  lastActivityAt: string;
  createdAt: string;
}

export interface OrganizerMeetingsStats {
  total: number;
  active: number;
  scheduled: number;
  ended: number;
  totalParticipants: number;
}

export interface StageLatencyMetrics {
  asrMs?: number;
  mtMs?: number;
  ttsMs?: number;
  broadcastMs?: number;
  totalFirstOutputMs?: number;
  engineTarget?: EngineProcessingTarget | 'browser_hybrid';
  recordedAt: number;
}

export interface MeetingParticipant {
  id: string;
  name: string;
  firstName?: string;
  lastName?: string;
  statusTitle?: string;
  shortBio?: string;
  photoDataUrl?: string;
  spokenLang: string;
  targetLang: string;
  role: MeetingParticipantRole;
  meetingRole?: MeetingRole;
  collaboratorPermissions?: MeetingCollaboratorPermission[];
  firebaseUid?: string;
  micAllowed?: boolean;
  micState: ParticipantMicState;
  speakRequestStatus?: SpeakRequestStatus;
  handRaised: boolean;
  handRaisedAt: number | null;
  connected: boolean;
  ttsEnabled: boolean;
  subtitlesOnly: boolean;
  joinedAt: number;
  lastSeenAt: number;
}

export interface RaiseHandEntry {
  participantId: string;
  participantName: string;
  spokenLang: string;
  photoDataUrl?: string;
  requestedAt: number;
  status?: SpeakRequestStatus;
}

export type LivePipelineState =
  | 'IDLE'
  | 'INITIALIZING'
  | 'LISTENING'
  | 'SPEECH_DETECTED'
  | 'TRANSCRIBING'
  | 'TRANSLATING'
  | 'SYNTHESIZING'
  | 'PLAYING'
  | 'SILENCE'
  | 'RECOVERING'
  | 'ERROR'
  | 'STOPPED';

export type SegmentLifecycleStage =
  | 'recognized'
  | 'translated'
  | 'audioGenerated'
  | 'audioTransmitted'
  | 'audioReceived'
  | 'audioPlayed'
  | 'failed';

export interface SegmentLifecycleRecord {
  segmentId: string;
  stage: SegmentLifecycleStage;
  timestamps: Partial<Record<SegmentLifecycleStage, number>>;
  errorReason?: string;
}

export interface LiveSubtitleEntry {
  id: string;
  speakerRole: 'interlocutor' | 'user';
  speakerId?: string;
  speakerName?: string;
  speakerFirstName?: string;
  speakerLastName?: string;
  speakerStatus?: string;
  speakerBio?: string;
  speakerPhoto?: string;
  sourceLang: string;
  targetLang: string;
  sourceText: string;
  rawSourceText?: string;
  translatedText: string;
  asrOnlyMode?: boolean;
  translationsByLang?: Record<string, string>;
  sequenceNumber?: number;
  isPartial: boolean;
  createdAt: number;
  ttsReplayAvailable: boolean;
  pipelineStage?: SegmentLifecycleStage;
  mtError?: string;
  latencyMetrics?: StageLatencyMetrics;
}

export interface LiveSessionSummary {
  sessionId: string;
  mode: LiveConversationMode;
  userLang: string;
  interlocutorLang: string;
  processingTarget: EngineProcessingTarget;
  guestJoinToken?: string;
  createdAt: string;
}

export type ConferenceStatus =
  | 'SCHEDULED'
  | 'OPEN'
  | 'LIVE'
  | 'ENDED'
  | 'CANCELLED';

export type ConferenceAccessMode = 'free' | 'waiting_room';
export type ConferenceSchedulingMethod = 'end_time' | 'duration';
export type ParticipantAdmissionStatus =
  | 'pending'
  | 'admitted'
  | 'rejected'
  | 'kicked';

export interface WaitingParticipantEntry {
  participantId: string;
  name: string;
  firstName?: string;
  lastName?: string;
  statusTitle?: string;
  spokenLang: string;
  targetLang: string;
  requestedAt: number;
  lastSeenAt: number;
  micTested?: boolean;
  speakerTested?: boolean;
}

export interface ConferenceMetadata {
  sessionId: string;
  title: string;
  description?: string;
  organizerName: string;
  timezone: string;
  schedulingMethod: ConferenceSchedulingMethod;
  isScheduled: boolean;
  scheduledDate?: string; // YYYY-MM-DD
  startTime?: string; // HH:mm
  endTime?: string; // HH:mm
  durationMinutes?: number;
  scheduledStartAt?: number | null;
  scheduledEndAt?: number | null;
  status: ConferenceStatus;
  accessMode: ConferenceAccessMode;
  moderationMode: MeetingModerationMode;
  linkRevoked: boolean;
  startedAt?: number | null;
  endedAt?: number | null;
  endedReason?: 'scheduled_end' | 'organizer_ended' | 'cancelled' | null;
  userLang: string;
  interlocutorLang: string;
  waitingCount: number;
  participantCount: number;
  serverNow: number;
}

export type ConferenceAccessState =
  | 'ADMITTED'
  | 'SCHEDULED'
  | 'WAITING_APPROVAL'
  | 'REJECTED'
  | 'KICKED'
  | 'ENDED'
  | 'CANCELLED'
  | 'LINK_REVOKED'
  | 'NOT_FOUND';

