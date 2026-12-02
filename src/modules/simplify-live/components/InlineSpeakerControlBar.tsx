import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Hand } from 'lucide-react';
import type { MeetingParticipant, RaiseHandEntry } from '../types/liveTypes';

interface InlineSpeakerControlBarProps {
  currentParticipantId: string;
  participants: MeetingParticipant[];
  raiseHandQueue: RaiseHandEntry[];
  floorHolderId: string | null;
  activeSpeakerIds: string[];
  canGrantFloor: boolean;
  canRevokeFloor: boolean;
  onGrantFloor: (participantId: string) => void;
  onRevokeFloor: (participantId?: string) => void;
}

interface InlineControlItem {
  id: string;
  displayName: string;
  photoDataUrl: string;
  hasHandRaised: boolean;
  isMicOpen: boolean;
  isFloorActive: boolean;
  micAllowed: boolean;
  queueOrder: number;
}

function getDisplayInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return parts
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');
}

export const InlineSpeakerControlBar: React.FC<InlineSpeakerControlBarProps> = ({
  currentParticipantId,
  participants,
  raiseHandQueue,
  floorHolderId,
  activeSpeakerIds,
  canGrantFloor,
  canRevokeFloor,
  onGrantFloor,
  onRevokeFloor,
}) => {
  const { t } = useTranslation();
  const [stagedMicIds, setStagedMicIds] = useState<Record<string, boolean>>({});
  const [trackedIds, setTrackedIds] = useState<Record<string, boolean>>({});
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const items = useMemo((): InlineControlItem[] => {
    const byId = new Map<string, MeetingParticipant>();
    for (const p of participants) {
      byId.set(p.id, p);
    }

    const queueIndexMap = new Map<string, number>();
    const queueById = new Map<string, RaiseHandEntry>();
    raiseHandQueue.forEach((q, idx) => {
      queueIndexMap.set(q.participantId, idx);
      queueById.set(q.participantId, q);
    });

    const candidateIds = new Set<string>();
    for (const q of raiseHandQueue) {
      if (q.participantId !== currentParticipantId) {
        candidateIds.add(q.participantId);
      }
    }
    for (const p of participants) {
      if (p.id === currentParticipantId) continue;
      if (p.meetingRole === 'organizer') continue;
      if (!p.connected) continue;
      const isSpeaking =
        p.micState === 'speaking' ||
        p.micState === 'mic_enabled' ||
        p.micState === 'paused_silence' ||
        activeSpeakerIds.includes(p.id);
      const isHolder = floorHolderId === p.id;
      const isApprovedSpeaker =
        p.speakRequestStatus === 'approved' && p.micAllowed !== false;
      if (
        p.handRaised ||
        isSpeaking ||
        isHolder ||
        isApprovedSpeaker ||
        Boolean(trackedIds[p.id]) ||
        Boolean(stagedMicIds[p.id])
      ) {
        candidateIds.add(p.id);
      }
    }

    const list: InlineControlItem[] = [];
    for (const id of candidateIds) {
      const p = byId.get(id);
      const q = queueById.get(id);
      if (p && !p.connected && !q) continue;
      if (p?.meetingRole === 'organizer') continue;

      const composedName = p
        ? `${p.firstName || ''} ${p.lastName || ''}`.trim() || p.name
        : '';
      const displayName = (
        composedName ||
        q?.participantName ||
        t('simplifyLive.speaker.participant')
      ).trim();

      const photoDataUrl = (p?.photoDataUrl || q?.photoDataUrl || '').trim();
      const hasHandRaised = Boolean(p?.handRaised || q);
      const isMicOpen = Boolean(
        p &&
          (p.micState === 'speaking' ||
            p.micState === 'mic_enabled' ||
            p.micState === 'paused_silence' ||
            activeSpeakerIds.includes(id))
      );
      const isFloorActive = Boolean(
        floorHolderId === id ||
          isMicOpen ||
          (p?.speakRequestStatus === 'approved' && p?.micAllowed !== false && !hasHandRaised)
      );
      const micAllowed = p?.micAllowed !== false;

      list.push({
        id,
        displayName,
        photoDataUrl,
        hasHandRaised,
        isMicOpen,
        isFloorActive,
        micAllowed,
        queueOrder: queueIndexMap.has(id) ? queueIndexMap.get(id)! : 9999,
      });
    }

    return list.sort((a, b) => {
      if (a.isFloorActive !== b.isFloorActive) return a.isFloorActive ? -1 : 1;
      if (a.hasHandRaised !== b.hasHandRaised) return a.hasHandRaised ? -1 : 1;
      if (a.queueOrder !== b.queueOrder) return a.queueOrder - b.queueOrder;
      return a.displayName.localeCompare(b.displayName);
    });
  }, [
    activeSpeakerIds,
    currentParticipantId,
    floorHolderId,
    participants,
    raiseHandQueue,
    stagedMicIds,
    t,
    trackedIds,
  ]);

  const handleGrantFromLockedMic = (id: string) => {
    if (!canGrantFloor) return;
    setTrackedIds((prev) => ({ ...prev, [id]: true }));
    setStagedMicIds((prev) => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
    onGrantFloor(id);
  };

  const handleRevokeFromActiveMic = (id: string) => {
    if (!canRevokeFloor) return;
    setTrackedIds((prev) => ({ ...prev, [id]: true }));
    setStagedMicIds((prev) => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
    onRevokeFloor(id);
  };

  if (items.length === 0) {
    return (
      <div
        data-testid="inline-speaker-control-bar"
        className="flex items-center gap-1.5 text-[11px] text-slate-400 py-0.5 overflow-x-auto whitespace-nowrap"
      >
        <Hand className="w-3.5 h-3.5 shrink-0 text-slate-400" />
        <span className="truncate">{t('simplifyLive.ui.inlineControlEmpty')}</span>
      </div>
    );
  }

  return (
    <div
      data-testid="inline-speaker-control-bar"
      className="flex items-center gap-1.5 overflow-x-auto py-0.5 max-w-full"
    >
      {items.map((item) => {
        const showAvatarImg = Boolean(item.photoDataUrl) && !failedImages[item.id];
        const initials = getDisplayInitials(item.displayName);

        return (
          <div
            key={item.id}
            data-testid={`inline-speaker-item-${item.id}`}
            className={`inline-flex items-center gap-1.5 h-8 px-1.5 rounded-lg border shrink-0 whitespace-nowrap transition-colors ${
              item.isFloorActive
                ? 'bg-emerald-50 border-emerald-300'
                : item.hasHandRaised
                  ? 'bg-amber-50/90 border-amber-300'
                  : 'bg-slate-50 border-slate-200'
            }`}
          >
            {showAvatarImg ? (
              <img
                src={item.photoDataUrl}
                alt={item.displayName}
                referrerPolicy="no-referrer"
                onError={() =>
                  setFailedImages((prev) => ({ ...prev, [item.id]: true }))
                }
                className={`w-5.5 h-5.5 rounded-full object-cover shrink-0 border ${
                  item.isFloorActive ? 'border-emerald-500' : 'border-slate-300'
                }`}
              />
            ) : (
              <span
                className={`w-5.5 h-5.5 rounded-full text-[10px] font-extrabold flex items-center justify-center shrink-0 ${
                  item.isFloorActive
                    ? 'bg-emerald-600 text-white'
                    : item.hasHandRaised
                      ? 'bg-amber-500 text-white'
                      : 'bg-indigo-100 text-indigo-800'
                }`}
              >
                {initials}
              </span>
            )}

            <span
              className="text-[11px] font-bold text-slate-900 truncate max-w-[96px]"
              title={item.displayName}
            >
              {item.displayName}
            </span>

            {item.isFloorActive ? (
              <button
                type="button"
                data-testid={`inline-mic-active-${item.id}`}
                disabled={!canRevokeFloor}
                onClick={() => handleRevokeFromActiveMic(item.id)}
                title={t('simplifyLive.ui.inlineActiveMicRevokeTooltip', {
                  name: item.displayName,
                })}
                aria-label={t('simplifyLive.ui.inlineActiveMicRevokeTooltip', {
                  name: item.displayName,
                })}
                className="h-6 px-2 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-[10.5px] font-extrabold flex items-center gap-1 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors shrink-0"
              >
                <span>✋ Retirer</span>
              </button>
            ) : item.hasHandRaised ? (
              <button
                type="button"
                data-testid={`inline-mic-locked-${item.id}`}
                disabled={!canGrantFloor}
                onClick={() => handleGrantFromLockedMic(item.id)}
                title={t('simplifyLive.ui.inlineLockedMicGrantTooltip', {
                  name: item.displayName,
                })}
                aria-label={t('simplifyLive.ui.inlineLockedMicGrantTooltip', {
                  name: item.displayName,
                })}
                className="h-6 px-2 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[10.5px] font-extrabold flex items-center gap-1 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors shrink-0"
              >
                <span>🎤 Donner</span>
              </button>
            ) : (
              <button
                type="button"
                data-testid={`inline-mic-locked-${item.id}`}
                disabled={!canGrantFloor}
                onClick={() => handleGrantFromLockedMic(item.id)}
                title={t('simplifyLive.ui.inlineLockedMicGrantTooltip', {
                  name: item.displayName,
                })}
                aria-label={t('simplifyLive.ui.inlineLockedMicGrantTooltip', {
                  name: item.displayName,
                })}
                className="h-6 px-2 rounded-md bg-slate-200 hover:bg-emerald-600 text-slate-800 hover:text-white text-[10.5px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors shrink-0"
              >
                <span>🎤 Parole</span>
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
};
