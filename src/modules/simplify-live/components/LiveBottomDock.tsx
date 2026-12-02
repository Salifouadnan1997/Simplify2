import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getLanguageDisplayName } from '../../../i18n';
import type {
  ConferenceStatus,
  LiveLanguageCapability,
  MeetingParticipant,
  ParticipantMicState,
  RaiseHandEntry,
} from '../types/liveTypes';

export interface LiveBottomDockProps {
  // Core participant / room identity
  currentParticipantId: string;
  participants: MeetingParticipant[];
  activeSpeakerParticipant: MeetingParticipant | null;
  raiseHandQueue: RaiseHandEntry[];
  floorHolderId: string | null;
  activeSpeakerIds: string[];

  // Mic & Floor actions for self
  isMyMicOpen: boolean;
  micState: ParticipantMicState;
  activeSpeakerRole?: 'user' | 'interlocutor' | null;
  turnPhase: string;
  conferenceStatus?: ConferenceStatus;
  myMicAllowed: boolean;
  micDisabledReason: string | null;
  mySpeakRequestStatus?: string;
  myHandRaised: boolean;
  myHandQueuePosition?: number | null;
  speakRequestsEnabled: boolean;
  isTwoDevicesSalon: boolean;
  myFlag: string;
  mySpokenLang: string;
  partnerFlag?: string;
  partnerLang?: string;
  onToggleMyMic: () => void;
  onTogglePartnerMic?: () => void;
  onYieldFloor: () => void;
  onToggleRaiseHand: () => void;
  onInterruptAll: () => void;

  // Quick organizer / collaborator controls directly from the bottom dock (no Settings needed)
  canManageMeeting: boolean;
  canGrantFloor: boolean;
  canRevokeFloor: boolean;
  canManageMics: boolean;
  canLockEntries: boolean;
  allMicsMuted: boolean;
  entriesLocked: boolean;
  waitingCount?: number;
  onGrantFloor: (participantId: string) => void;
  onRevokeFloor: (participantId?: string) => void;
  onToggleMuteAll?: () => void;
  onToggleEntriesLock?: () => void;
  onOpenRoomPanel?: () => void;
  onOpenMyProfile: () => void;

  // Language lookup & text input
  getLangMeta: (code: string) => LiveLanguageCapability | undefined;
  manualTextTurn: string;
  onChangeManualText: (value: string) => void;
  onSendManualText: () => void;
  isGuestFooter?: boolean;
}

function getInitials(name: string): string {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '👤';
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
}

function getParticipantDisplayName(p: MeetingParticipant): string {
  const full = `${p.firstName || ''} ${p.lastName || ''}`.trim();
  return full || p.name || 'Participant';
}

export const LiveBottomDock: React.FC<LiveBottomDockProps> = ({
  currentParticipantId,
  participants,
  activeSpeakerParticipant,
  raiseHandQueue,
  floorHolderId,
  activeSpeakerIds,
  isMyMicOpen,
  micState,
  activeSpeakerRole,
  turnPhase,
  conferenceStatus,
  myMicAllowed,
  micDisabledReason,
  mySpeakRequestStatus,
  myHandRaised,
  myHandQueuePosition,
  speakRequestsEnabled,
  isTwoDevicesSalon,
  myFlag,
  mySpokenLang,
  partnerFlag,
  partnerLang,
  onToggleMyMic,
  onTogglePartnerMic,
  onYieldFloor,
  onToggleRaiseHand,
  onInterruptAll,
  canManageMeeting,
  canGrantFloor,
  canRevokeFloor,
  canManageMics,
  canLockEntries,
  allMicsMuted,
  entriesLocked,
  waitingCount = 0,
  onGrantFloor,
  onRevokeFloor,
  onToggleMuteAll,
  onToggleEntriesLock,
  onOpenRoomPanel,
  onOpenMyProfile,
  getLangMeta,
  manualTextTurn,
  onChangeManualText,
  onSendManualText,
  isGuestFooter = false,
}) => {
  const { t, i18n } = useTranslation();
  const [showParticipantsRow, setShowParticipantsRow] = useState(false);
  const [inspectedParticipantId, setInspectedParticipantId] = useState<string | null>(null);
  const [failedPhotos, setFailedPhotos] = useState<Record<string, boolean>>({});

  const langLabel = (code: string) => getLanguageDisplayName(code, i18n.language);

  const isParticipantSpeaking = (p: MeetingParticipant | null | undefined): boolean => {
    if (!p) return false;
    if (p.id === currentParticipantId && isMyMicOpen) return true;
    return (
      p.micState === 'speaking' ||
      p.micState === 'mic_enabled' ||
      p.micState === 'paused_silence' ||
      floorHolderId === p.id ||
      activeSpeakerIds.includes(p.id)
    );
  };

  const raiseHandIdSet = useMemo(
    () => new Set(raiseHandQueue.map((q) => q.participantId)),
    [raiseHandQueue]
  );

  // Ordered connected participants for the single-line scrollable strip
  const orderedParticipants = useMemo(() => {
    const map = new Map<string, MeetingParticipant>();
    for (const p of participants) {
      if (p.connected || p.id === currentParticipantId) {
        map.set(p.id, p);
      }
    }
    if (activeSpeakerParticipant && !map.has(activeSpeakerParticipant.id)) {
      map.set(activeSpeakerParticipant.id, activeSpeakerParticipant);
    }

    const list = Array.from(map.values());
    return list.sort((a, b) => {
      const aSpeaking = isParticipantSpeaking(a);
      const bSpeaking = isParticipantSpeaking(b);
      if (aSpeaking !== bSpeaking) return aSpeaking ? -1 : 1;
      const aRaised = Boolean(a.handRaised || raiseHandIdSet.has(a.id));
      const bRaised = Boolean(b.handRaised || raiseHandIdSet.has(b.id));
      if (aRaised !== bRaised) return aRaised ? -1 : 1;
      if (a.id === currentParticipantId) return -1;
      if (b.id === currentParticipantId) return 1;
      return getParticipantDisplayName(a).localeCompare(getParticipantDisplayName(b));
    });
  }, [
    activeSpeakerIds,
    activeSpeakerParticipant,
    currentParticipantId,
    floorHolderId,
    isMyMicOpen,
    participants,
    raiseHandIdSet,
  ]);

  // Featured speaker avatar shown directly next to the left-aligned action buttons
  const featuredParticipant = useMemo(() => {
    const speakingNow = orderedParticipants.find((p) => isParticipantSpeaking(p));
    if (speakingNow) return speakingNow;
    if (activeSpeakerParticipant) return activeSpeakerParticipant;
    return orderedParticipants[0] || null;
  }, [activeSpeakerParticipant, orderedParticipants]);

  const featuredIsSpeaking = isParticipantSpeaking(featuredParticipant);

  // Next queued raised-hand participant for 1-click "Suivant" handoff
  const nextQueuedHand = useMemo(() => {
    for (const q of raiseHandQueue) {
      if (q.participantId !== featuredParticipant?.id) {
        const match = orderedParticipants.find((p) => p.id === q.participantId);
        if (match) return match;
      }
    }
    return (
      orderedParticipants.find(
        (p) =>
          p.id !== featuredParticipant?.id &&
          Boolean(p.handRaised) &&
          !isParticipantSpeaking(p)
      ) || null
    );
  }, [featuredParticipant?.id, orderedParticipants, raiseHandQueue]);

  // Inspected participant for the floating profile info card
  const inspectedParticipant = useMemo(() => {
    if (!inspectedParticipantId) return null;
    return (
      orderedParticipants.find((p) => p.id === inspectedParticipantId) ||
      (activeSpeakerParticipant?.id === inspectedParticipantId
        ? activeSpeakerParticipant
        : null)
    );
  }, [activeSpeakerParticipant, inspectedParticipantId, orderedParticipants]);

  const handleToggleInspect = (id: string) => {
    setInspectedParticipantId((prev) => (prev === id ? null : id));
  };

  const renderAvatarContent = (p: MeetingParticipant, sizeClass: string) => {
    const displayName = getParticipantDisplayName(p);
    const hasImg = Boolean(p.photoDataUrl) && !failedPhotos[p.id];
    if (hasImg) {
      return (
        <img
          src={p.photoDataUrl}
          alt={displayName}
          referrerPolicy="no-referrer"
          onError={() => setFailedPhotos((prev) => ({ ...prev, [p.id]: true }))}
          className={`${sizeClass} rounded-full object-cover`}
        />
      );
    }
    return (
      <span
        className={`${sizeClass} rounded-full bg-indigo-100 text-indigo-800 font-extrabold text-[11px] flex items-center justify-center`}
      >
        {getInitials(displayName)}
      </span>
    );
  };

  const myMicActive = isMyMicOpen && activeSpeakerRole !== 'interlocutor';
  const partnerMicActive = activeSpeakerRole === 'interlocutor' && turnPhase === 'listening';

  const inspectedSpeaking = isParticipantSpeaking(inspectedParticipant);
  const inspectedRole =
    inspectedParticipant?.meetingRole ||
    (inspectedParticipant?.role === 'moderator' ? 'organizer' : 'participant');
  const inspectedLangMeta = inspectedParticipant
    ? getLangMeta(inspectedParticipant.spokenLang || 'fr')
    : undefined;

  return (
    <div
      className={
        isGuestFooter
          ? 'relative shrink-0 bg-white border-t border-slate-200 px-3 sm:px-5 py-2 shadow-xs'
          : 'relative bg-slate-50 border border-slate-200 rounded-2xl p-2 sm:p-2.5 space-y-2 shadow-2xs'
      }
    >
      <div className={isGuestFooter ? 'max-w-6xl mx-auto space-y-2 relative' : 'space-y-2 relative'}>
        {/* Floating Participant Profile Popover (opens when ANY participant clicks ANY logo; click logo again or ✕ to close) */}
        {inspectedParticipant && (
          <div
            data-testid={`participant-profile-popover-${inspectedParticipant.id}`}
            className="absolute bottom-full left-0 right-0 sm:left-auto sm:right-auto sm:w-80 mb-2 z-40 bg-white border border-slate-200 rounded-2xl p-3.5 shadow-xl space-y-2.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="relative shrink-0">
                  {renderAvatarContent(inspectedParticipant, 'w-11 h-11')}
                  {inspectedSpeaking && (
                    <span
                      className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-emerald-600 text-white text-[10px] flex items-center justify-center border-2 border-white animate-bounce"
                      title="A la parole"
                    >
                      🎤
                    </span>
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <h4 className="text-xs font-extrabold text-slate-900 truncate">
                      {getParticipantDisplayName(inspectedParticipant)}
                    </h4>
                    {inspectedParticipant.id === currentParticipantId && (
                      <span className="text-[10px] font-bold text-indigo-700">(Vous)</span>
                    )}
                  </div>
                  <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5 flex-wrap">
                    <span>
                      {inspectedRole === 'organizer'
                        ? '👑 Organisateur'
                        : inspectedRole === 'collaborator'
                          ? '🤝 Collaborateur'
                          : '👤 Participant'}
                    </span>
                    <span>·</span>
                    <span>
                      {inspectedLangMeta?.flag || '🌐'}{' '}
                      {langLabel(inspectedParticipant.spokenLang || 'fr')}
                    </span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setInspectedParticipantId(null)}
                aria-label="Fermer le profil"
                className="w-7 h-7 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 font-bold text-xs cursor-pointer flex items-center justify-center shrink-0"
              >
                ✕
              </button>
            </div>

            {inspectedParticipant.statusTitle?.trim() && (
              <div className="text-xs font-bold text-indigo-700">
                {inspectedParticipant.statusTitle}
              </div>
            )}

            <div className="rounded-xl bg-slate-50 border border-slate-200/70 px-2.5 py-2 text-[11px] text-slate-700 leading-relaxed">
              {inspectedParticipant.shortBio?.trim() || 'Aucune biographie renseignée.'}
            </div>

            {/* Direct actions inside the profile popover */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <span className="text-[11px] font-bold text-slate-600">
                {inspectedSpeaking
                  ? '🎙️ Parole active'
                  : inspectedParticipant.handRaised || raiseHandIdSet.has(inspectedParticipant.id)
                    ? '✋ Main levée'
                    : '🔇 Micro fermé'}
              </span>

              <div className="flex items-center gap-1.5">
                {inspectedParticipant.id === currentParticipantId ? (
                  <button
                    type="button"
                    onClick={() => {
                      setInspectedParticipantId(null);
                      onOpenMyProfile();
                    }}
                    className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 text-[11px] font-extrabold cursor-pointer"
                  >
                    ✏️ Modifier mon profil
                  </button>
                ) : (
                  <>
                    {inspectedSpeaking && canRevokeFloor && (
                      <button
                        type="button"
                        onClick={() => onRevokeFloor(inspectedParticipant.id)}
                        className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-extrabold cursor-pointer"
                      >
                        🔇 Retirer la parole
                      </button>
                    )}
                    {!inspectedSpeaking && canGrantFloor && (
                      <button
                        type="button"
                        onClick={() => onGrantFloor(inspectedParticipant.id)}
                        className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold cursor-pointer"
                      >
                        🎤 Donner la parole
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Brief status notice only when mic locked or speak request pending/rejected */}
        {((!myMicAllowed && !isMyMicOpen && micDisabledReason) ||
          mySpeakRequestStatus === 'pending' ||
          mySpeakRequestStatus === 'rejected') && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
            {!myMicAllowed && !isMyMicOpen && micDisabledReason && (
              <span className="px-2.5 py-0.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900">
                🔒 {micDisabledReason}
              </span>
            )}
            {mySpeakRequestStatus === 'pending' && (
              <span className="px-2.5 py-0.5 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-800">
                ✋ En attente{myHandQueuePosition ? ` (#${myHandQueuePosition})` : ''}
              </span>
            )}
            {mySpeakRequestStatus === 'rejected' && (
              <span className="px-2.5 py-0.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800">
                ❌ Refusé
              </span>
            )}
          </div>
        )}

        {/* SINGLE-LINE HORIZONTAL BAR: Left compact buttons + Active Speaker Logo + Participants Icon + Scrollable Participants Row */}
        <div className="flex items-center gap-1.5 overflow-x-auto py-1.5 px-0.5">
          {/* 1. LEFT-ALIGNED COMPACT ACTION BUTTONS */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              data-live-mic-trigger="true"
              disabled={
                conferenceStatus === 'ENDED' ||
                conferenceStatus === 'CANCELLED' ||
                (!myMicAllowed && !isMyMicOpen)
              }
              onClick={onToggleMyMic}
              title={
                myMicActive
                  ? t('simplifyLive.bilingual.closeMyMic')
                  : !myMicAllowed && micDisabledReason
                    ? micDisabledReason
                    : t('simplifyLive.bilingual.openMyMic', {
                        lang: langLabel(mySpokenLang),
                      })
              }
              aria-label={
                myMicActive
                  ? t('simplifyLive.bilingual.closeMyMic')
                  : t('simplifyLive.bilingual.openMyMic', {
                      lang: langLabel(mySpokenLang),
                    })
              }
              className={`h-8 px-2 rounded-lg font-bold text-xs transition-colors cursor-pointer flex items-center justify-center gap-1 shadow-2xs disabled:opacity-50 disabled:cursor-not-allowed shrink-0 ${
                myMicActive
                  ? 'bg-slate-900 hover:bg-slate-800 text-white'
                  : 'bg-indigo-600 hover:bg-indigo-700 text-white'
              }`}
            >
              <span className={myMicActive ? 'animate-pulse' : ''}>
                {myMicActive ? '🔇' : '🎤'}
              </span>
              <span className="text-[11px]">{myFlag || '🧑'}</span>
            </button>

            {!isTwoDevicesSalon && onTogglePartnerMic && (
              <button
                type="button"
                data-live-mic-trigger="true"
                onClick={onTogglePartnerMic}
                title={
                  partnerMicActive
                    ? t('simplifyLive.ui.mutePartnerMic')
                    : t('simplifyLive.ui.partnerMicTooltip', {
                        lang: langLabel(partnerLang || 'en'),
                      })
                }
                aria-label={t('simplifyLive.ui.partnerMicTooltip', {
                  lang: langLabel(partnerLang || 'en'),
                })}
                className={`h-8 px-2 rounded-lg font-bold text-xs border transition-colors cursor-pointer flex items-center justify-center gap-1 shrink-0 ${
                  partnerMicActive
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-white hover:bg-slate-100 border-slate-300 text-slate-900'
                }`}
              >
                <span>{partnerMicActive ? '🔇' : '🎤'}</span>
                <span className="text-[11px]">{partnerFlag || '🤝'}</span>
              </button>
            )}

            {isTwoDevicesSalon && (
              <>
                <button
                  type="button"
                  onClick={onYieldFloor}
                  disabled={!isMyMicOpen && floorHolderId !== currentParticipantId}
                  title={t('simplifyLive.bilingual.yieldFloorTooltip')}
                  aria-label={t('simplifyLive.bilingual.yieldFloorTooltip')}
                  className="h-8 w-8 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs cursor-pointer disabled:opacity-40 flex items-center justify-center shrink-0"
                >
                  🤝
                </button>

                <button
                  type="button"
                  data-testid="guest-raise-hand-btn"
                  onClick={onToggleRaiseHand}
                  disabled={!speakRequestsEnabled && !myHandRaised}
                  title={
                    !speakRequestsEnabled && !myHandRaised
                      ? 'Demandes de parole désactivées'
                      : myHandRaised
                        ? t('simplifyLive.bilingual.lowerHandTooltip')
                        : t('simplifyLive.bilingual.raiseHandTooltip')
                  }
                  aria-label={
                    myHandRaised
                      ? t('simplifyLive.bilingual.lowerHandTooltip')
                      : t('simplifyLive.bilingual.raiseHandTooltip')
                  }
                  className={`h-8 min-w-[32px] px-1.5 rounded-lg border text-xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-0.5 shrink-0 ${
                    myHandRaised
                      ? 'bg-amber-500 border-amber-600 text-white hover:bg-amber-600'
                      : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  <span>✋</span>
                  {myHandRaised && myHandQueuePosition ? (
                    <span className="text-[10px] font-extrabold tabular-nums">
                      {myHandQueuePosition}
                    </span>
                  ) : null}
                </button>
              </>
            )}

            {(turnPhase === 'speaking' || turnPhase === 'processing') && (
              <button
                type="button"
                onClick={onInterruptAll}
                title={t('simplifyLive.common.stopAll')}
                aria-label={t('simplifyLive.common.stopAll')}
                className="h-8 w-8 rounded-lg border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-800 text-xs cursor-pointer flex items-center justify-center shrink-0"
              >
                ⏹️
              </button>
            )}
          </div>

          <span className="h-5 w-px bg-slate-200 shrink-0 mx-0.5" aria-hidden="true" />

          {/* 2. FEATURED ACTIVE SPEAKER / PARTICIPANT AVATAR LOGO (with animated moving mic icon) */}
          {featuredParticipant && (
            <div className="relative shrink-0 flex items-center">
              <button
                type="button"
                data-testid="active-speaker-avatar-btn"
                onClick={() => handleToggleInspect(featuredParticipant.id)}
                title={`${getParticipantDisplayName(featuredParticipant)} — Voir le profil`}
                aria-label={`Profil de ${getParticipantDisplayName(featuredParticipant)}`}
                className={`relative w-9 h-9 rounded-full p-0.5 cursor-pointer transition-transform active:scale-95 flex items-center justify-center ${
                  featuredIsSpeaking
                    ? 'ring-2 ring-emerald-500 bg-emerald-50'
                    : inspectedParticipantId === featuredParticipant.id
                      ? 'ring-2 ring-indigo-600 bg-indigo-50'
                      : 'ring-1 ring-slate-300 bg-white hover:ring-indigo-400'
                }`}
              >
                {renderAvatarContent(featuredParticipant, 'w-full h-full')}
              </button>

              {/* Animated moving mic badge when speaking — clickable by organizer/collaborator to cut mic immediately */}
              {featuredIsSpeaking && (
                canRevokeFloor && featuredParticipant.id !== currentParticipantId ? (
                  <button
                    type="button"
                    data-testid={`quick-revoke-mic-${featuredParticipant.id}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onRevokeFloor(featuredParticipant.id);
                    }}
                    title={`Couper le micro de ${getParticipantDisplayName(featuredParticipant)}`}
                    aria-label={`Couper le micro de ${getParticipantDisplayName(featuredParticipant)}`}
                    className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-emerald-600 hover:bg-rose-600 text-white text-[10px] flex items-center justify-center border-2 border-white shadow-xs cursor-pointer animate-bounce transition-colors"
                  >
                    🎤
                  </button>
                ) : (
                  <span
                    className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-emerald-600 text-white text-[10px] flex items-center justify-center border-2 border-white shadow-xs animate-bounce pointer-events-none"
                    title="A la parole"
                  >
                    🎤
                  </span>
                )
              )}
            </div>
          )}

          {/* 2b. QUICK 1-TAP "SUIVANT" HANDOFF WHEN SOMEONE HAS THEIR HAND RAISED */}
          {featuredParticipant &&
            featuredIsSpeaking &&
            nextQueuedHand &&
            canRevokeFloor &&
            canGrantFloor && (
              <button
                type="button"
                data-testid="quick-next-speaker-btn"
                onClick={() => {
                  onRevokeFloor(featuredParticipant.id);
                  onGrantFloor(nextQueuedHand.id);
                }}
                title={`Passer la parole à ${getParticipantDisplayName(nextQueuedHand)}`}
                aria-label={`Passer la parole au suivant : ${getParticipantDisplayName(nextQueuedHand)}`}
                className="h-8 px-2 rounded-lg border border-amber-300 bg-amber-50 hover:bg-emerald-600 hover:border-emerald-600 hover:text-white text-amber-900 text-xs font-extrabold cursor-pointer flex items-center gap-1 shrink-0 transition-colors"
              >
                <span>⏭️</span>
                <span className="max-w-[68px] truncate text-[11px]">
                  {getParticipantDisplayName(nextQueuedHand).split(' ')[0]}
                </span>
              </button>
            )}

          {/* 3. PARTICIPANTS ICON (2-3 heads) TOGGLE FOR SINGLE-LINE SCROLLABLE ROSTER */}
          <button
            type="button"
            data-testid="toggle-participants-strip-btn"
            onClick={() => setShowParticipantsRow((prev) => !prev)}
            aria-expanded={showParticipantsRow}
            title={`Participants (${orderedParticipants.length})`}
            aria-label={`Afficher tous les participants (${orderedParticipants.length})`}
            className={`relative h-8 px-2 rounded-lg border text-xs font-extrabold cursor-pointer flex items-center gap-1 shrink-0 transition-colors ${
              showParticipantsRow
                ? 'bg-indigo-600 border-indigo-600 text-white'
                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <span className="text-sm leading-none" aria-hidden="true">
              👥
            </span>
            <span className="text-[11px] tabular-nums">{orderedParticipants.length}</span>
            {raiseHandQueue.length > 0 && (
              <span className="px-1 rounded-full bg-amber-400 text-slate-950 text-[9px] font-black tabular-nums">
                ✋{raiseHandQueue.length}
              </span>
            )}
          </button>

          {/* 4. SINGLE-LINE HORIZONTALLY SCROLLABLE OTHER PARTICIPANTS STRIP (appears inline on the SAME line!) */}
          {showParticipantsRow && (
            <div
              data-testid="scrollable-participants-strip"
              className="flex flex-nowrap items-center gap-2 pl-1 pr-1 shrink-0"
            >
              {(() => {
                const otherParticipants = orderedParticipants.filter(
                  (p) => p.id !== featuredParticipant?.id
                );
                if (otherParticipants.length === 0) {
                  return (
                    <span className="text-[11px] font-semibold text-slate-400 whitespace-nowrap px-1">
                      Aucun autre participant
                    </span>
                  );
                }
                return otherParticipants.map((p) => {
                  const speaking = isParticipantSpeaking(p);
                  const raised = Boolean(p.handRaised || raiseHandIdSet.has(p.id));
                  const isSelf = p.id === currentParticipantId;
                  const displayName = getParticipantDisplayName(p);

                  return (
                    <div
                      key={p.id}
                      data-testid={`strip-participant-${p.id}`}
                      className="relative shrink-0 flex items-center"
                    >
                      <button
                        type="button"
                        onClick={() => handleToggleInspect(p.id)}
                        title={`${displayName} — Voir le profil`}
                        aria-label={`Profil de ${displayName}`}
                        className={`w-8 h-8 rounded-full p-0.5 cursor-pointer transition-transform active:scale-95 flex items-center justify-center ${
                          speaking
                            ? 'ring-2 ring-emerald-500 bg-emerald-50'
                            : raised
                              ? 'ring-2 ring-amber-400 bg-amber-50'
                              : inspectedParticipantId === p.id
                                ? 'ring-2 ring-indigo-600 bg-indigo-50'
                                : 'ring-1 ring-slate-300 bg-white hover:ring-indigo-400'
                        }`}
                      >
                        {renderAvatarContent(p, 'w-full h-full')}
                      </button>

                      {/* Direct 1-tap mic moderation badge on each avatar (Organizer / Rapporteur / Collaborator) */}
                      {speaking ? (
                        canRevokeFloor && !isSelf ? (
                          <button
                            type="button"
                            data-testid={`strip-revoke-mic-${p.id}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onRevokeFloor(p.id);
                            }}
                            title={`Couper le micro / retirer la parole à ${displayName}`}
                            aria-label={`Couper le micro de ${displayName}`}
                            className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-emerald-600 hover:bg-rose-600 text-white text-[9px] flex items-center justify-center border border-white shadow-xs cursor-pointer animate-bounce transition-colors"
                          >
                            🎤
                          </button>
                        ) : (
                          <span
                            className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-emerald-600 text-white text-[9px] flex items-center justify-center border border-white shadow-xs animate-bounce pointer-events-none"
                            title="Parle actuellement"
                          >
                            🎤
                          </span>
                        )
                      ) : raised ? (
                        canGrantFloor && !isSelf ? (
                          <button
                            type="button"
                            data-testid={`strip-grant-mic-${p.id}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onGrantFloor(p.id);
                            }}
                            title={`Donner la parole à ${displayName}`}
                            aria-label={`Donner la parole à ${displayName}`}
                            className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-amber-500 hover:bg-emerald-600 text-white text-[9px] flex items-center justify-center border border-white shadow-xs cursor-pointer transition-colors"
                          >
                            ✋
                          </button>
                        ) : (
                          <span
                            className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-amber-400 text-slate-950 text-[9px] flex items-center justify-center border border-white shadow-xs pointer-events-none"
                            title="Main levée"
                          >
                            ✋
                          </span>
                        )
                      ) : canGrantFloor && !isSelf ? (
                        <button
                          type="button"
                          data-testid={`strip-grant-mic-${p.id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onGrantFloor(p.id);
                          }}
                          title={`Donner la parole à ${displayName}`}
                          aria-label={`Donner la parole à ${displayName}`}
                          className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-slate-200 hover:bg-emerald-600 text-slate-700 hover:text-white text-[9px] flex items-center justify-center border border-white shadow-xs cursor-pointer transition-colors"
                        >
                          🎤
                        </button>
                      ) : null}
                    </div>
                  );
                });
              })()}
            </div>
          )}

          {/* 5. QUICK ORGANIZER / RAPPORTEUR MODERATION ICONS (manage room directly without Settings) */}
          {canManageMeeting && (
            <div className="flex items-center gap-1 ml-auto pl-1 shrink-0">
              {canManageMics && onToggleMuteAll && (
                <button
                  type="button"
                  data-testid="quick-mute-all-btn"
                  onClick={onToggleMuteAll}
                  title={allMicsMuted ? 'Autoriser tous les micros' : 'Couper tous les micros'}
                  aria-label={allMicsMuted ? 'Autoriser tous les micros' : 'Couper tous les micros'}
                  className={`h-8 w-8 rounded-lg border text-xs cursor-pointer flex items-center justify-center shrink-0 transition-colors ${
                    allMicsMuted
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-amber-50 hover:border-amber-300'
                  }`}
                >
                  {allMicsMuted ? '🔊' : '🔇'}
                </button>
              )}

              {canLockEntries && onToggleEntriesLock && (
                <button
                  type="button"
                  data-testid="quick-lock-entries-btn"
                  onClick={onToggleEntriesLock}
                  title={entriesLocked ? 'Déverrouiller les entrées' : 'Verrouiller les entrées'}
                  aria-label={entriesLocked ? 'Déverrouiller les entrées' : 'Verrouiller les entrées'}
                  className={`h-8 w-8 rounded-lg border text-xs cursor-pointer flex items-center justify-center shrink-0 transition-colors ${
                    entriesLocked
                      ? 'border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {entriesLocked ? '🔓' : '🔒'}
                </button>
              )}

              {onOpenRoomPanel && (
                <button
                  type="button"
                  data-testid="open-room-panel-btn"
                  onClick={onOpenRoomPanel}
                  title="Gestion complète de la salle"
                  aria-label="Gestion complète de la salle"
                  className={`relative h-8 px-2 rounded-lg border text-xs font-bold cursor-pointer flex items-center justify-center gap-1 shrink-0 transition-colors ${
                    waitingCount > 0
                      ? 'border-indigo-300 bg-indigo-600 text-white animate-pulse'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span>{waitingCount > 0 ? '🛎️' : '🎛️'}</span>
                  {waitingCount > 0 && (
                    <span className="text-[10px] font-black tabular-nums">{waitingCount}</span>
                  )}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Compact text message bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!manualTextTurn.trim()) return;
            onSendManualText();
          }}
          className="flex items-center gap-1.5"
        >
          <input
            type="text"
            value={manualTextTurn}
            onChange={(e) => onChangeManualText(e.target.value)}
            placeholder={`⌨️ ${t('simplifyLive.bilingual.typeMessagePlaceholder', {
              lang: langLabel(mySpokenLang),
            })}`}
            className="flex-1 h-8 px-3 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-900 placeholder:text-slate-400"
          />
          <button
            type="submit"
            disabled={!manualTextTurn.trim()}
            title={t('simplifyLive.common.send')}
            aria-label={t('simplifyLive.common.sendTextAria')}
            className="h-8 w-8 rounded-lg bg-slate-900 hover:bg-indigo-600 text-white text-xs font-bold cursor-pointer disabled:opacity-40 flex items-center justify-center shrink-0"
          >
            ➤
          </button>
        </form>
      </div>
    </div>
  );
};
