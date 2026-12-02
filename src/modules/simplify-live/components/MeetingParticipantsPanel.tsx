/**
 * Simplify Live — Organizer & Collaborator Control Panel + Participants Roster
 *
 * Strictly distinguishes:
 * - Organizer (meeting owner): full room, mic, speak-request, collaborator delegation, and end-meeting controls.
 * - Meeting Collaborator: sees and executes ONLY permissions delegated for THIS meeting.
 * - Participant: sees roster & active speaker only (no management controls).
 */

import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getLanguageDisplayName } from '../../../i18n';
import { getConferenceStatusLabel, getMicStateLabel } from '../utils/liveI18n';
import type {
  ConferenceMetadata,
  MeetingCollaboratorPermission,
  MeetingCollaboratorRecord,
  MeetingModerationMode,
  MeetingParticipant,
  MeetingRole,
  ParticipantMicState,
  RaiseHandEntry,
  WaitingParticipantEntry,
} from '../types/liveTypes';

const MEETING_PERMISSION_CATALOG: Array<{
  id: MeetingCollaboratorPermission;
  label: string;
  description: string;
}> = [
  {
    id: 'view_participants',
    label: 'Voir la liste complète des participants',
    description: 'Accéder aux langues, statuts micro et présence en temps réel.',
  },
  {
    id: 'manage_speak_requests',
    label: 'Gérer les demandes de parole',
    description: 'Autoriser, refuser et vider la file des demandes de parole.',
  },
  {
    id: 'manage_mics',
    label: 'Gérer les micros (couper / réautoriser)',
    description: 'Couper un micro, couper/réautoriser tous les micros et changer le mode.',
  },
  {
    id: 'revoke_floor',
    label: 'Retirer la parole à un intervenant',
    description: 'Reprendre la parole à un participant autorisé.',
  },
  {
    id: 'kick_participant',
    label: 'Retirer un participant / gérer la salle d’attente',
    description: 'Admettre, refuser ou exclure un participant de la réunion.',
  },
  {
    id: 'lock_entries',
    label: 'Verrouiller / déverrouiller les entrées',
    description: 'Empêcher ou autoriser l’arrivée de nouveaux participants.',
  },
  {
    id: 'view_meeting_info',
    label: 'Voir les informations de la réunion',
    description: 'Consulter les horaires, fuseau et état de la conférence.',
  },
  {
    id: 'view_stats',
    label: 'Voir les statistiques de la réunion',
    description: 'Consulter le compteur de participants, orateurs et demandes.',
  },
  {
    id: 'view_transcript',
    label: 'Accéder à la transcription et au compte rendu',
    description: 'Consulter le fil complet des échanges.',
  },
];

interface MeetingParticipantsPanelProps {
  currentParticipantId: string;
  isModerator: boolean;
  myMeetingRole?: MeetingRole;
  myCollaboratorPermissions?: MeetingCollaboratorPermission[];
  collaborators?: MeetingCollaboratorRecord[];
  moderationMode: MeetingModerationMode;
  entriesLocked?: boolean;
  speakRequestsEnabled?: boolean;
  allMicsMuted?: boolean;
  floorHolderId: string | null;
  activeSpeakerIds: string[];
  participants: MeetingParticipant[];
  raiseHandQueue: RaiseHandEntry[];
  conference?: ConferenceMetadata | null;
  waitingParticipants?: WaitingParticipantEntry[];
  onSetModerationMode?: (mode: MeetingModerationMode) => void;
  onGrantFloor?: (participantId: string) => void;
  onRejectSpeakRequest?: (participantId: string) => void;
  onRevokeFloor?: (participantId?: string) => void;
  onMuteParticipant?: (participantId: string) => void;
  onMuteAllParticipants?: () => void;
  onUnmuteAllParticipants?: () => void;
  onToggleEntriesLock?: (locked: boolean) => void;
  onToggleSpeakRequests?: (enabled: boolean) => void;
  onGrantCollaborator?: (
    participantId: string,
    permissions: MeetingCollaboratorPermission[]
  ) => Promise<{ ok: boolean; error?: string }> | void;
  onRevokeCollaborator?: (
    participantId: string
  ) => Promise<{ ok: boolean; error?: string }> | void;
  onCloseActiveTurn?: () => void;
  onClearHandQueue?: () => void;
  onAdmitParticipant?: (participantId: string) => void;
  onRejectParticipant?: (participantId: string) => void;
  onKickParticipant?: (participantId: string) => void;
  onStartConference?: () => void;
  onExtendConference?: (opts: {
    addMinutes?: number;
    newEndTime?: string;
  }) => Promise<{ ok: boolean; error?: string }> | void;
  onEndConferenceForAll?: (reason?: 'organizer_ended' | 'cancelled') => void;
}

const MIC_STATE_STYLE: Record<
  ParticipantMicState,
  { emoji: string; styleClass: string }
> = {
  mic_enabled: {
    emoji: '🎙️',
    styleClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  speaking: {
    emoji: '🗣️',
    styleClass: 'bg-emerald-50 text-emerald-800 border-emerald-300',
  },
  paused_silence: {
    emoji: '🤫',
    styleClass: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  floor_yielded: {
    emoji: '🤝',
    styleClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  turn_ended: {
    emoji: '🔇',
    styleClass: 'bg-slate-100 text-slate-600 border-slate-200',
  },
};

export const MeetingParticipantsPanel: React.FC<MeetingParticipantsPanelProps> = ({
  currentParticipantId,
  isModerator,
  myMeetingRole,
  myCollaboratorPermissions = [],
  collaborators = [],
  moderationMode,
  entriesLocked = false,
  speakRequestsEnabled = true,
  allMicsMuted = false,
  floorHolderId,
  activeSpeakerIds,
  participants,
  raiseHandQueue,
  conference,
  waitingParticipants = [],
  onSetModerationMode,
  onGrantFloor,
  onRejectSpeakRequest,
  onRevokeFloor,
  onMuteParticipant,
  onMuteAllParticipants,
  onUnmuteAllParticipants,
  onToggleEntriesLock,
  onToggleSpeakRequests,
  onGrantCollaborator,
  onRevokeCollaborator,
  onCloseActiveTurn,
  onClearHandQueue,
  onAdmitParticipant,
  onRejectParticipant,
  onKickParticipant,
  onStartConference,
  onExtendConference,
  onEndConferenceForAll,
}) => {
  const { t, i18n } = useTranslation();
  const [customEndTime, setCustomEndTime] = useState('');
  const [confirmEndForAll, setConfirmEndForAll] = useState(false);

  // Per-meeting collaborator delegation modal (Organizer ONLY)
  const [editingCollaboratorTarget, setEditingCollaboratorTarget] =
    useState<MeetingParticipant | null>(null);
  const [selectedPermissions, setSelectedPermissions] = useState<
    MeetingCollaboratorPermission[]
  >([]);
  const [collabBusy, setCollabBusy] = useState(false);
  const [collabFeedback, setCollabFeedback] = useState<string | null>(null);

  const effectiveRole: MeetingRole =
    myMeetingRole || (isModerator ? 'organizer' : 'participant');
  const isOrganizer = effectiveRole === 'organizer';
  const isCollaborator = effectiveRole === 'collaborator';
  const canManage = isOrganizer || (isCollaborator && myCollaboratorPermissions.length > 0);

  const hasPerm = (perm: MeetingCollaboratorPermission) =>
    isOrganizer || myCollaboratorPermissions.includes(perm);

  const connectedParticipants = participants.filter((p) => p.connected);
  const offlineParticipants = participants.filter((p) => !p.connected);
  const activeSpeakers = participants.filter((p) => activeSpeakerIds.includes(p.id));
  const authorizedSpeakersCount = useMemo(
    () =>
      connectedParticipants.filter((p) => {
        if (typeof p.micAllowed === 'boolean') return p.micAllowed;
        if (p.meetingRole === 'organizer' || p.role === 'moderator') return true;
        if (allMicsMuted) return false;
        return moderationMode === 'free' || floorHolderId === p.id;
      }).length,
    [allMicsMuted, connectedParticipants, floorHolderId, moderationMode]
  );
  const activeLanguages = useMemo(() => {
    const set = new Set<string>();
    for (const p of connectedParticipants) {
      if (p.spokenLang) set.add(p.spokenLang.toUpperCase());
      if (p.targetLang) set.add(p.targetLang.toUpperCase());
    }
    return Array.from(set);
  }, [connectedParticipants]);

  const hasConflict = activeSpeakerIds.length > 1;
  const isConferenceEnded =
    conference?.status === 'ENDED' || conference?.status === 'CANCELLED';

  const openCollaboratorModal = (target: MeetingParticipant) => {
    const existingCollab = collaborators.find(
      (c) => c.participantId === target.id && c.status === 'active'
    );
    const existingPerms =
      target.collaboratorPermissions && target.collaboratorPermissions.length > 0
        ? target.collaboratorPermissions
        : existingCollab?.permissions || [
            'view_participants',
            'manage_speak_requests',
            'manage_mics',
          ];
    setSelectedPermissions(existingPerms);
    setCollabFeedback(null);
    setEditingCollaboratorTarget(target);
  };

  const togglePermissionCheckbox = (perm: MeetingCollaboratorPermission) => {
    setSelectedPermissions((prev) =>
      prev.includes(perm) ? prev.filter((item) => item !== perm) : [...prev, perm]
    );
  };

  const handleSaveCollaborator = async () => {
    if (!editingCollaboratorTarget || !onGrantCollaborator) return;
    if (selectedPermissions.length === 0) {
      setCollabFeedback('Sélectionnez au moins une permission pour ce collaborateur.');
      return;
    }
    setCollabBusy(true);
    setCollabFeedback(null);
    try {
      const res = await onGrantCollaborator(editingCollaboratorTarget.id, selectedPermissions);
      if (res && !res.ok) {
        setCollabFeedback(res.error || 'Impossible d’enregistrer les permissions.');
      } else {
        setEditingCollaboratorTarget(null);
      }
    } finally {
      setCollabBusy(false);
    }
  };

  return (
    <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3.5 shadow-2xs">
      {/* Role & Live Room Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200/80">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-xs sm:text-sm font-extrabold uppercase tracking-wide text-slate-800">
              {isOrganizer
                ? '👑 Panneau de contrôle Organisateur'
                : isCollaborator
                  ? '🤝 Panneau Collaborateur de réunion'
                  : `👥 ${
                      connectedParticipants.length === 1
                        ? t('simplifyLive.participants.roomTitle', {
                            count: connectedParticipants.length,
                          })
                        : t('simplifyLive.participants.roomTitlePlural', {
                            count: connectedParticipants.length,
                          })
                    }`}
            </h3>
            {isOrganizer && (
              <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-200 text-[10px] font-extrabold">
                Propriétaire
              </span>
            )}
            {isCollaborator && (
              <span className="px-2 py-0.5 rounded-md bg-sky-100 text-sky-900 border border-sky-200 text-[10px] font-extrabold">
                {myCollaboratorPermissions.length} permission(s) déléguée(s)
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-500">
            {moderationMode === 'moderated'
              ? `🛡️ ${t('simplifyLive.ui.moderatedModeDesc')}`
              : `🔓 ${t('simplifyLive.ui.freeModeDesc')}`}
            {entriesLocked ? ' · 🔒 Entrées verrouillées' : ''}
            {allMicsMuted ? ' · 🔇 Tous les micros participants coupés' : ''}
            {!speakRequestsEnabled ? ' · ✋ Demandes de parole désactivées' : ''}
          </p>
        </div>

        {/* Live KPI Mini-Badges */}
        {(hasPerm('view_stats') || !canManage) && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
            <span className="px-2 py-1 rounded-lg bg-white border border-slate-200 text-slate-800">
              👥 {connectedParticipants.length} connecté(s)
            </span>
            <span className="px-2 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800">
              🎙️ {authorizedSpeakersCount} autorisé(s)
            </span>
            {raiseHandQueue.length > 0 && (
              <span className="px-2 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-900">
                ✋ {raiseHandQueue.length} demande(s)
              </span>
            )}
            {activeLanguages.length > 0 && (
              <span className="px-2 py-1 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-800">
                🌐 {activeLanguages.join(' · ')}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Room-Wide Controls (Permission-Gated for Organizer & Meeting Collaborators) */}
      {canManage && !isConferenceEnded && (
        <div className="bg-white border border-indigo-200/80 rounded-xl p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-indigo-950">
              🎛️ Contrôles de la salle
              {conference
                ? ` (${getConferenceStatusLabel(conference.status, t, i18n.language)})`
                : ''}
            </span>

            {hasPerm('manage_mics') && onSetModerationMode && (
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                <button
                  type="button"
                  onClick={() => onSetModerationMode('free')}
                  className={`px-2.5 py-1 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                    moderationMode === 'free'
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-600 hover:bg-white'
                  }`}
                >
                  🔓 {t('simplifyLive.participants.freeButton')}
                </button>
                <button
                  type="button"
                  onClick={() => onSetModerationMode('moderated')}
                  className={`px-2.5 py-1 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                    moderationMode === 'moderated'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-white'
                  }`}
                >
                  🛡️ {t('simplifyLive.participants.moderatedButton')}
                </button>
              </div>
            )}
          </div>

          {/* Quick Global Actions */}
          <div className="flex flex-wrap items-center gap-1.5">
            {hasPerm('manage_mics') && onMuteAllParticipants && !allMicsMuted && (
              <button
                type="button"
                onClick={onMuteAllParticipants}
                className="px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-800 text-[11px] font-bold cursor-pointer"
              >
                🔇 Couper tous les micros
              </button>
            )}

            {hasPerm('manage_mics') && onUnmuteAllParticipants && allMicsMuted && (
              <button
                type="button"
                onClick={onUnmuteAllParticipants}
                className="px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[11px] font-bold cursor-pointer"
              >
                🎙️ Réautoriser tous les micros
              </button>
            )}

            {hasPerm('lock_entries') && onToggleEntriesLock && (
              <button
                type="button"
                onClick={() => onToggleEntriesLock(!entriesLocked)}
                className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                  entriesLocked
                    ? 'border-amber-400 bg-amber-100 text-amber-950 hover:bg-amber-200'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {entriesLocked ? '🔓 Déverrouiller les entrées' : '🔒 Verrouiller les entrées'}
              </button>
            )}

            {hasPerm('manage_speak_requests') && onToggleSpeakRequests && (
              <button
                type="button"
                onClick={() => onToggleSpeakRequests(!speakRequestsEnabled)}
                className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                  speakRequestsEnabled
                    ? 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    : 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                }`}
              >
                {speakRequestsEnabled
                  ? '✋ Désactiver demandes de parole'
                  : '✋ Réactiver demandes de parole'}
              </button>
            )}

            {hasPerm('revoke_floor') && onCloseActiveTurn && activeSpeakerIds.length > 0 && (
              <button
                type="button"
                onClick={onCloseActiveTurn}
                className="px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-800 text-[11px] font-bold cursor-pointer"
              >
                ⏹️ {t('simplifyLive.participants.closeTurnButton')}
              </button>
            )}

            {isOrganizer &&
              conference &&
              onStartConference &&
              (conference.status === 'OPEN' || conference.status === 'SCHEDULED') && (
                <button
                  type="button"
                  onClick={onStartConference}
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold cursor-pointer"
                >
                  ▶️ {t('simplifyLive.ui.startLiveButton')}
                </button>
              )}

            {isOrganizer && conference && onExtendConference && (
              <>
                <button
                  type="button"
                  onClick={() => void onExtendConference({ addMinutes: 15 })}
                  className="px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-900 text-[11px] font-bold cursor-pointer"
                >
                  ➕ {t('simplifyLive.participants.extend15Button')}
                </button>
                <button
                  type="button"
                  onClick={() => void onExtendConference({ addMinutes: 30 })}
                  className="px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-900 text-[11px] font-bold cursor-pointer"
                >
                  ➕ {t('simplifyLive.participants.extend30Button')}
                </button>
              </>
            )}
          </div>

          {/* Organizer-Only Schedule Extension & Definitive End Meeting */}
          {isOrganizer && (onExtendConference || onEndConferenceForAll) && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-[11px]">
              {conference && onExtendConference && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!customEndTime) return;
                    void onExtendConference({ newEndTime: customEndTime });
                    setCustomEndTime('');
                  }}
                  className="flex items-center gap-1.5"
                >
                  <span className="font-semibold text-slate-600">
                    {t('simplifyLive.ui.newEndTimeLabel')}
                  </span>
                  <input
                    type="time"
                    value={customEndTime}
                    onChange={(e) => setCustomEndTime(e.target.value)}
                    className="h-7 px-2 rounded-lg border border-slate-300 bg-slate-50 text-xs font-bold text-slate-900"
                  />
                  <button
                    type="submit"
                    disabled={!customEndTime}
                    className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-indigo-600 disabled:opacity-40 text-white font-bold cursor-pointer"
                  >
                    {t('simplifyLive.ui.applyButton')}
                  </button>
                </form>
              )}

              {onEndConferenceForAll && (
                <div className="flex items-center gap-1.5 ms-auto">
                  {!confirmEndForAll ? (
                    <button
                      type="button"
                      onClick={() => setConfirmEndForAll(true)}
                      className="px-2.5 py-1 rounded-lg border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-800 font-extrabold cursor-pointer"
                    >
                      🛑 Terminer la réunion pour tous
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmEndForAll(false);
                          onEndConferenceForAll('organizer_ended');
                        }}
                        className="px-2.5 py-1 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-extrabold cursor-pointer"
                      >
                        ✓ Confirmer la clôture définitive
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmEndForAll(false)}
                        className="px-2 py-1 rounded-lg border border-slate-300 bg-white text-slate-700 font-bold cursor-pointer"
                      >
                        {t('simplifyLive.common.cancel')}
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Waiting Room Approval Queue (Organizer or kick_participant permission) */}
      {canManage && hasPerm('kick_participant') && waitingParticipants.length > 0 && (
        <div className="bg-white border border-indigo-300 rounded-xl p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-indigo-950">
              🛡️{' '}
              {t('simplifyLive.participants.waitingRoomTitle', {
                count: waitingParticipants.length,
              })}
            </span>
          </div>

          <div className="space-y-1.5">
            {waitingParticipants.map((wp) => (
              <div
                key={wp.participantId}
                className="flex flex-wrap items-center justify-between gap-2 text-xs bg-indigo-50/60 border border-indigo-200/80 rounded-lg px-2.5 py-2"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    <span className="font-extrabold text-slate-900 truncate">{wp.name}</span>
                    {wp.statusTitle && (
                      <span className="text-[10px] font-semibold text-indigo-700">
                        · {wp.statusTitle}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-600">
                    <span dir="ltr">
                      🗣️ {getLanguageDisplayName(wp.spokenLang, i18n.language)} → 🎧{' '}
                      {getLanguageDisplayName(wp.targetLang, i18n.language)}
                    </span>
                    {wp.micTested && (
                      <span className="text-emerald-700 font-bold">
                        🎙️ {t('simplifyLive.ui.micOkBadge')}
                      </span>
                    )}
                    {wp.speakerTested && (
                      <span className="text-emerald-700 font-bold">
                        🔊 {t('simplifyLive.ui.audioOkBadge')}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {onAdmitParticipant && (
                    <button
                      type="button"
                      onClick={() => onAdmitParticipant(wp.participantId)}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold cursor-pointer"
                    >
                      ✅ {t('simplifyLive.participants.admitButton')}
                    </button>
                  )}
                  {onRejectParticipant && (
                    <button
                      type="button"
                      onClick={() => onRejectParticipant(wp.participantId)}
                      className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-800 text-[11px] font-bold cursor-pointer"
                    >
                      ❌ {t('simplifyLive.participants.rejectButton')}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Active Speaker & Conflict Banner */}
      {activeSpeakers.length > 0 && (
        <div
          className={`rounded-xl border px-3 py-2 text-xs font-semibold flex flex-wrap items-center justify-between gap-2 ${
            hasConflict
              ? 'bg-amber-50 border-amber-300 text-amber-900'
              : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          <span>
            {hasConflict
              ? `⚠️ ${t('simplifyLive.ui.simultaneousSpeakersList', {
                  names: activeSpeakers.map((s) => s.name).join(' · '),
                })}`
              : `🎙️ ${t('simplifyLive.ui.activeSpeakerWithLang', {
                  name: activeSpeakers[0].name,
                  lang: getLanguageDisplayName(activeSpeakers[0].spokenLang, i18n.language),
                })}`}
          </span>
          {hasConflict && hasPerm('revoke_floor') && onCloseActiveTurn && (
            <button
              type="button"
              onClick={onCloseActiveTurn}
              className="px-2 py-1 rounded-md bg-amber-900 text-white text-[11px] font-bold cursor-pointer"
            >
              {t('simplifyLive.ui.manageConflictButton')}
            </button>
          )}
        </div>
      )}

      {/* Ordered Speak-Request Queue (Approve & Reject) */}
      {raiseHandQueue.length > 0 && (
        <div className="bg-white border border-amber-200 rounded-xl p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-amber-900">
              ✋ Demandes de parole en attente ({raiseHandQueue.length})
            </span>
            {hasPerm('manage_speak_requests') && onClearHandQueue && (
              <button
                type="button"
                onClick={onClearHandQueue}
                className="text-[11px] font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                🧹 {t('simplifyLive.ui.clearQueueFull')}
              </button>
            )}
          </div>

          <div className="space-y-1.5">
            {raiseHandQueue.map((item, idx) => (
              <div
                key={item.participantId}
                className="flex flex-wrap items-center justify-between gap-2 text-xs bg-amber-50/70 border border-amber-200/80 rounded-lg px-2.5 py-1.5"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-extrabold text-amber-900 tabular-nums">#{idx + 1}</span>
                  <span className="font-bold text-slate-900 truncate">{item.participantName}</span>
                  <span className="text-[11px] text-slate-500">
                    ({getLanguageDisplayName(item.spokenLang, i18n.language)})
                  </span>
                </div>
                {hasPerm('manage_speak_requests') && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    {onGrantFloor && (
                      <button
                        type="button"
                        onClick={() => onGrantFloor(item.participantId)}
                        className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer"
                      >
                        ✅ Autoriser
                      </button>
                    )}
                    {onRejectSpeakRequest && (
                      <button
                        type="button"
                        onClick={() => onRejectSpeakRequest(item.participantId)}
                        className="px-2.5 py-1 rounded-md bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-800 text-[11px] font-bold cursor-pointer"
                      >
                        ❌ Refuser
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Active Meeting Collaborators Summary (Organizer Only) */}
      {isOrganizer && collaborators.filter((c) => c.status === 'active').length > 0 && (
        <div className="bg-sky-50/70 border border-sky-200 rounded-xl p-3 space-y-2">
          <div className="text-xs font-extrabold text-sky-950">
            🤝 Collaborateurs nommés pour cette réunion (
            {collaborators.filter((c) => c.status === 'active').length})
          </div>
          <div className="flex flex-wrap gap-2">
            {collaborators
              .filter((c) => c.status === 'active')
              .map((col) => {
                const targetParticipant = participants.find((p) => p.id === col.participantId);
                return (
                  <div
                    key={col.participantId}
                    className="bg-white border border-sky-200 rounded-lg px-2.5 py-1.5 text-[11px] flex items-center gap-2"
                  >
                    <span className="font-bold text-slate-900">{col.displayName}</span>
                    <span className="text-sky-700 font-semibold">
                      {col.permissions.length} droit(s)
                    </span>
                    {targetParticipant && onGrantCollaborator && (
                      <button
                        type="button"
                        onClick={() => openCollaboratorModal(targetParticipant)}
                        className="text-indigo-700 hover:underline font-bold cursor-pointer"
                      >
                        ⚙️ Modifier
                      </button>
                    )}
                    {onRevokeCollaborator && (
                      <button
                        type="button"
                        onClick={() => void onRevokeCollaborator(col.participantId)}
                        className="text-rose-700 hover:underline font-bold cursor-pointer"
                      >
                        🚫 Révoquer
                      </button>
                    )}
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* Participant Roster */}
      {participants.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-4 text-center text-xs text-slate-500">
          Aucun participant connecté pour le moment. Partagez le lien d’invitation pour accueillir
          vos interlocuteurs.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {[...connectedParticipants, ...offlineParticipants].map((p) => {
            const isMe = p.id === currentParticipantId;
            const pRole: MeetingRole =
              p.meetingRole || (p.role === 'moderator' ? 'organizer' : 'participant');
            const isTargetOrganizer = pRole === 'organizer';
            const isTargetCollaborator = pRole === 'collaborator';
            const isFloorHolder = floorHolderId === p.id;
            const micStyle = MIC_STATE_STYLE[p.micState] || MIC_STATE_STYLE.turn_ended;
            const micLabel = getMicStateLabel(p.micState, t, i18n.language);
            const queueIdx = raiseHandQueue.findIndex((q) => q.participantId === p.id);
            const isMicOpen =
              p.micState === 'speaking' ||
              p.micState === 'mic_enabled' ||
              p.micState === 'paused_silence';

            return (
              <div
                key={p.id}
                className={`rounded-xl border p-2.5 bg-white flex flex-col justify-between gap-2 ${
                  p.micState === 'speaking'
                    ? 'border-emerald-400 shadow-2xs'
                    : isFloorHolder
                      ? 'border-indigo-300'
                      : 'border-slate-200'
                } ${!p.connected ? 'opacity-60' : ''}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    {p.photoDataUrl ? (
                      <img
                        src={p.photoDataUrl}
                        alt={p.name}
                        className="w-8 h-8 rounded-lg object-cover border border-slate-200 shrink-0 mt-0.5"
                      />
                    ) : (
                      <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-700 text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                        {isTargetOrganizer ? '👑' : isTargetCollaborator ? '🤝' : '👤'}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap text-xs font-bold text-slate-900">
                        <span className="truncate">
                          {p.name} {isMe ? t('simplifyLive.participants.meBadge') : ''}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold border ${
                            isTargetOrganizer
                              ? 'bg-amber-50 text-amber-900 border-amber-200'
                              : isTargetCollaborator
                                ? 'bg-sky-50 text-sky-900 border-sky-200'
                                : 'bg-slate-100 text-slate-600 border-slate-200'
                          }`}
                        >
                          {isTargetOrganizer
                            ? '👑 Organisateur'
                            : isTargetCollaborator
                              ? '🤝 Collaborateur'
                              : 'Participant'}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-500 mt-0.5">
                        {t('simplifyLive.participants.speaksLabel')}{' '}
                        {getLanguageDisplayName(p.spokenLang, i18n.language)} ·{' '}
                        {t('simplifyLive.participants.receivesLabel')}{' '}
                        {getLanguageDisplayName(p.targetLang, i18n.language)}
                        {!p.connected ? ` · ${t('simplifyLive.participants.offlineLabel')}` : ''}
                      </div>
                    </div>
                  </div>

                  <span
                    className={`px-2 py-0.5 rounded-md border text-[10px] font-bold shrink-0 ${micStyle.styleClass}`}
                  >
                    {micStyle.emoji} {micLabel}
                  </span>
                </div>

                {(queueIdx >= 0 ||
                  isFloorHolder ||
                  (canManage && !isMe && !isTargetOrganizer && p.connected)) && (
                  <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1.5 border-t border-slate-100 text-[11px]">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {isFloorHolder && (
                        <span className="font-bold text-indigo-700">🎤 Parole autorisée</span>
                      )}
                      {queueIdx >= 0 && (
                        <span className="font-bold text-amber-800">
                          ✋ Demande #{queueIdx + 1}
                        </span>
                      )}
                      {p.micAllowed === false && !isTargetOrganizer && (
                        <span className="font-semibold text-slate-500">🔒 Micro verrouillé</span>
                      )}
                    </div>

                    {canManage && !isMe && !isTargetOrganizer && p.connected && !isConferenceEnded && (
                      <div className="flex flex-wrap items-center gap-1">
                        {hasPerm('manage_speak_requests') && onGrantFloor && !isFloorHolder && (
                          <button
                            type="button"
                            onClick={() => onGrantFloor(p.id)}
                            className="px-2 py-1 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold cursor-pointer"
                          >
                            🎤 Autoriser
                          </button>
                        )}
                        {hasPerm('revoke_floor') && onRevokeFloor && (isFloorHolder || p.micAllowed) && (
                          <button
                            type="button"
                            onClick={() => onRevokeFloor(p.id)}
                            className="px-2 py-1 rounded bg-amber-50 hover:bg-amber-100 text-amber-900 font-bold cursor-pointer"
                          >
                            ✋ Retirer parole
                          </button>
                        )}
                        {hasPerm('manage_mics') && onMuteParticipant && isMicOpen && (
                          <button
                            type="button"
                            onClick={() => onMuteParticipant(p.id)}
                            className="px-2 py-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-800 font-bold cursor-pointer"
                          >
                            🔇 Couper micro
                          </button>
                        )}
                        {isOrganizer && onGrantCollaborator && (
                          <button
                            type="button"
                            onClick={() => openCollaboratorModal(p)}
                            className="px-2 py-1 rounded bg-sky-50 hover:bg-sky-100 text-sky-900 font-bold cursor-pointer"
                          >
                            {isTargetCollaborator ? '⚙️ Droits' : '🤝 Collaborateur'}
                          </button>
                        )}
                        {isOrganizer && isTargetCollaborator && onRevokeCollaborator && (
                          <button
                            type="button"
                            onClick={() => void onRevokeCollaborator(p.id)}
                            className="px-2 py-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-800 font-bold cursor-pointer"
                          >
                            🚫 Révoquer
                          </button>
                        )}
                        {hasPerm('kick_participant') && onKickParticipant && (
                          <button
                            type="button"
                            onClick={() => onKickParticipant(p.id)}
                            className="px-2 py-1 rounded bg-slate-100 hover:bg-rose-100 text-slate-700 hover:text-rose-800 font-bold cursor-pointer"
                          >
                            🚫 Retirer
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Organizer-Only Modal: Nominate / Edit Per-Meeting Collaborator Permissions */}
      {isOrganizer && editingCollaboratorTarget && (
        <div className="fixed inset-0 z-[60] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 max-w-lg w-full p-5 shadow-2xl space-y-4 max-h-[85dvh] overflow-y-auto">
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  🤝 Permissions de collaborateur — {editingCollaboratorTarget.name}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Portée strictement limitée à cette réunion. Ne donne aucun accès administratif
                  global.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingCollaboratorTarget(null)}
                className="w-8 h-8 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-2">
              {MEETING_PERMISSION_CATALOG.map((perm) => {
                const checked = selectedPermissions.includes(perm.id);
                return (
                  <label
                    key={perm.id}
                    className={`flex items-start gap-2.5 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                      checked
                        ? 'bg-indigo-50/70 border-indigo-300'
                        : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => togglePermissionCheckbox(perm.id)}
                      className="mt-0.5 rounded border-slate-300 text-indigo-600"
                    />
                    <div className="text-xs">
                      <div className="font-bold text-slate-900">{perm.label}</div>
                      <div className="text-[11px] text-slate-500">{perm.description}</div>
                    </div>
                  </label>
                );
              })}
            </div>

            {collabFeedback && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">
                ⚠️ {collabFeedback}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
              {editingCollaboratorTarget.meetingRole === 'collaborator' && onRevokeCollaborator ? (
                <button
                  type="button"
                  disabled={collabBusy}
                  onClick={async () => {
                    setCollabBusy(true);
                    try {
                      await onRevokeCollaborator(editingCollaboratorTarget.id);
                      setEditingCollaboratorTarget(null);
                    } finally {
                      setCollabBusy(false);
                    }
                  }}
                  className="px-3 py-2 rounded-xl border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-800 text-xs font-bold cursor-pointer"
                >
                  🚫 Révoquer ce collaborateur
                </button>
              ) : (
                <span className="text-[11px] text-slate-500">
                  {selectedPermissions.length} permission(s) sélectionnée(s)
                </span>
              )}

              <div className="flex items-center gap-2 ms-auto">
                <button
                  type="button"
                  onClick={() => setEditingCollaboratorTarget(null)}
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  disabled={collabBusy}
                  onClick={() => void handleSaveCollaborator()}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-extrabold cursor-pointer"
                >
                  {collabBusy ? '⏳ Enregistrement...' : '✅ Enregistrer les droits'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
