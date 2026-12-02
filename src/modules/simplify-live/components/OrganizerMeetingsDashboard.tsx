/**
 * Simplify Live — Organizer Persistent Meetings History Dashboard ("Mes réunions")
 *
 * Allows authenticated organizers to view all their persistent meetings from PostgreSQL
 * (active, scheduled, ended), filter/search, export timestamped CSV reports, copy invite
 * links & QR codes, inspect participants/transcripts/audit details, end active meetings
 * definitively, or reopen any live/scheduled meeting with full organizer controls restored.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { authService } from '../../../lib/authService';
import { downloadCsvFile } from '../../../utils/csvExport';
import { LocalQrCodeCanvas } from './LocalQrCodeCanvas';
import type {
  OrganizerMeetingSummary,
  OrganizerMeetingsStats,
} from '../types/liveTypes';

interface OrganizerMeetingsDashboardProps {
  onOpenMeeting: (meeting: {
    sessionId: string;
    guestToken: string;
    hostKey: string;
  }) => void;
  onCreateNewMeeting: () => void;
  onRequestLogin?: () => void;
}

interface MeetingDetailPayload {
  meeting: OrganizerMeetingSummary;
  participants: Array<{
    participantId: string;
    displayName: string;
    email: string | null;
    meetingRole: string;
    spokenLang: string;
    targetLang: string;
    micAllowed: boolean;
    connected: boolean;
    joinedAt: string;
  }>;
  collaborators: Array<{
    participantId: string;
    displayName: string;
    permissions: string[];
    status: string;
  }>;
  auditLogs: Array<{
    id: string;
    actorRole: string;
    action: string;
    createdAt: string;
  }>;
}

const STATUS_STYLE: Record<
  OrganizerMeetingSummary['status'],
  { emoji: string; className: string }
> = {
  LIVE: {
    emoji: '🟢',
    className: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  OPEN: {
    emoji: '🔵',
    className: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  },
  SCHEDULED: {
    emoji: '📅',
    className: 'bg-amber-50 text-amber-900 border-amber-200',
  },
  ENDED: {
    emoji: '⏹️',
    className: 'bg-slate-100 text-slate-600 border-slate-200',
  },
  CANCELLED: {
    emoji: '🚫',
    className: 'bg-rose-50 text-rose-800 border-rose-200',
  },
};

export const OrganizerMeetingsDashboard: React.FC<OrganizerMeetingsDashboardProps> = ({
  onOpenMeeting,
  onCreateNewMeeting,
  onRequestLogin,
}) => {
  const { t, i18n } = useTranslation();
  const [meetings, setMeetings] = useState<OrganizerMeetingSummary[]>([]);
  const [stats, setStats] = useState<OrganizerMeetingsStats>({
    total: 0,
    active: 0,
    scheduled: 0,
    ended: 0,
    totalParticipants: 0,
  });
  const [loading, setLoading] = useState(true);
  const [authMissing, setAuthMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exportToast, setExportToast] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'scheduled' | 'ended'>('all');
  const [search, setSearch] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [qrMeeting, setQrMeeting] = useState<OrganizerMeetingSummary | null>(null);
  const [detailData, setDetailData] = useState<MeetingDetailPayload | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [endingSessionId, setEndingSessionId] = useState<string | null>(null);
  const [confirmEndId, setConfirmEndId] = useState<string | null>(null);
  const [deletingSessionId, setDeletingSessionId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [selectedSessionIds, setSelectedSessionIds] = useState<Set<string>>(() => new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [confirmBulkMode, setConfirmBulkMode] = useState<'selected' | 'ended' | null>(null);

  const showExportToast = (filename: string) => {
    setExportToast(t('organizerMeetings.detailModal.exportedToast', { filename }));
    setTimeout(() => setExportToast(null), 3500);
  };

  const showActionToast = (message: string) => {
    setExportToast(message);
    setTimeout(() => setExportToast(null), 3500);
  };

  const getStatusLabel = useCallback(
    (status: OrganizerMeetingSummary['status']) =>
      t(`organizerMeetings.status.${status}`, { defaultValue: status }),
    [t]
  );

  const loadMeetings = useCallback(async () => {
    setLoading(true);
    setError(null);
    setAuthMissing(false);
    try {
      const token = await authService.getFreshToken();
      if (!token) {
        setAuthMissing(true);
        setMeetings([]);
        return;
      }
      const params = new URLSearchParams();
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (search.trim()) params.set('search', search.trim());

      const res = await fetch(
        `/api/live-interpreter/my-meetings${params.toString() ? `?${params.toString()}` : ''}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
          cache: 'no-store',
        }
      );
      if (res.status === 401) {
        setAuthMissing(true);
        setMeetings([]);
        return;
      }
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setError(data?.error || t('organizerMeetings.errors.loadFailed'));
        return;
      }
      setMeetings(Array.isArray(data.meetings) ? data.meetings : []);
      if (data.stats) setStats(data.stats);
    } catch {
      setError(t('organizerMeetings.errors.networkError'));
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, t]);

  useEffect(() => {
    void loadMeetings();
  }, [loadMeetings]);

  const buildInviteUrl = (m: OrganizerMeetingSummary) => {
    if (typeof window === 'undefined') return '';
    return `${window.location.origin}/live/${encodeURIComponent(
      m.sessionId
    )}?token=${encodeURIComponent(m.guestToken)}`;
  };

  const handleCopyLink = async (m: OrganizerMeetingSummary) => {
    const url = buildInviteUrl(m);
    if (!url || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(m.sessionId);
      setTimeout(() => setCopiedId(null), 2200);
    } catch {}
  };

  const handleOpenDetail = async (m: OrganizerMeetingSummary) => {
    setDetailLoading(true);
    setDetailData(null);
    try {
      const token = await authService.getFreshToken();
      if (!token) return;
      const res = await fetch(
        `/api/live-interpreter/my-meetings/${encodeURIComponent(m.sessionId)}`,
        {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        }
      );
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        setDetailData({
          meeting: data.meeting,
          participants: data.participants || [],
          collaborators: data.collaborators || [],
          auditLogs: data.auditLogs || [],
        });
      }
    } finally {
      setDetailLoading(false);
    }
  };

  const handleEndMeeting = async (m: OrganizerMeetingSummary) => {
    setEndingSessionId(m.sessionId);
    try {
      const token = await authService.getFreshToken();
      if (!token) return;
      const res = await fetch(
        `/api/live-interpreter/sessions/${encodeURIComponent(m.sessionId)}/conference/end`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            hostKey: m.hostKey,
            reason: 'organizer_ended',
          }),
        }
      );
      if (res.ok) {
        setConfirmEndId(null);
        await loadMeetings();
      }
    } finally {
      setEndingSessionId(null);
    }
  };

  const handleDeleteMeeting = async (m: OrganizerMeetingSummary) => {
    setDeletingSessionId(m.sessionId);
    setError(null);
    try {
      const token = await authService.getFreshToken();
      if (!token) return;
      const res = await fetch(
        `/api/live-interpreter/my-meetings/${encodeURIComponent(m.sessionId)}`,
        {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setError(data?.error || 'Impossible de supprimer cette réunion.');
        return;
      }
      setConfirmDeleteId(null);
      setSelectedSessionIds((prev) => {
        if (!prev.has(m.sessionId)) return prev;
        const next = new Set(prev);
        next.delete(m.sessionId);
        return next;
      });
      if (detailData?.meeting.sessionId === m.sessionId) {
        setDetailData(null);
      }
      showActionToast('Réunion supprimée de l’historique.');
      await loadMeetings();
    } catch {
      setError('Erreur réseau lors de la suppression de la réunion.');
    } finally {
      setDeletingSessionId(null);
    }
  };

  const toggleSelectMeeting = (sessionId: string) => {
    setSelectedSessionIds((prev) => {
      const next = new Set(prev);
      if (next.has(sessionId)) next.delete(sessionId);
      else next.add(sessionId);
      return next;
    });
  };

  const handleBulkDelete = async (targetIds: string[], toastLabel: string) => {
    if (targetIds.length === 0) return;
    setBulkDeleting(true);
    setError(null);
    try {
      const token = await authService.getFreshToken();
      if (!token) return;
      let deletedCount = 0;
      for (const sid of targetIds) {
        const res = await fetch(
          `/api/live-interpreter/my-meetings/${encodeURIComponent(sid)}`,
          {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${token}` },
          }
        );
        if (res.ok) deletedCount += 1;
      }
      setConfirmBulkMode(null);
      setSelectedSessionIds((prev) => {
        const next = new Set(prev);
        for (const sid of targetIds) next.delete(sid);
        return next;
      });
      if (detailData && targetIds.includes(detailData.meeting.sessionId)) {
        setDetailData(null);
      }
      if (deletedCount > 0) {
        showActionToast(`${deletedCount} ${toastLabel}`);
      } else {
        setError('Aucune réunion n’a pu être supprimée.');
      }
      await loadMeetings();
    } catch {
      setError('Erreur réseau lors de la suppression groupée.');
    } finally {
      setBulkDeleting(false);
    }
  };

  const formatDate = useCallback(
    (iso: string | null) => {
      if (!iso) return '—';
      try {
        return new Intl.DateTimeFormat(i18n.language || 'fr', {
          dateStyle: 'medium',
          timeStyle: 'short',
        }).format(new Date(iso));
      } catch {
        return iso;
      }
    },
    [i18n.language]
  );

  const filteredMeetings = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return meetings;
    return meetings.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        m.sessionId.toLowerCase().includes(q) ||
        m.userLang.toLowerCase().includes(q) ||
        m.interlocutorLang.toLowerCase().includes(q)
    );
  }, [meetings, search]);

  const handleExportMeetingsCsv = () => {
    const headers = [
      t('organizerMeetings.csv.meetingId'),
      t('organizerMeetings.csv.title'),
      t('organizerMeetings.csv.status'),
      t('organizerMeetings.csv.languages'),
      t('organizerMeetings.csv.participants'),
      t('organizerMeetings.csv.collaborators'),
      t('organizerMeetings.csv.createdAt'),
      t('organizerMeetings.csv.endedAt'),
    ];
    const rows = filteredMeetings.map((m) => [
      m.sessionId,
      m.title,
      getStatusLabel(m.status),
      `${m.userLang.toUpperCase()} <-> ${m.interlocutorLang.toUpperCase()}`,
      `${m.connectedCount}/${m.participantCount}`,
      m.collaboratorCount,
      formatDate(m.createdAt),
      m.endedAt ? formatDate(m.endedAt) : '',
    ]);
    const filename = downloadCsvFile('simplify-meetings-history', headers, rows);
    showExportToast(filename);
  };

  const handleExportDetailAuditCsv = () => {
    if (!detailData) return;
    const headers = [
      t('organizerMeetings.csv.auditDate'),
      t('organizerMeetings.csv.actorRole'),
      t('organizerMeetings.csv.action'),
    ];
    const rows = detailData.auditLogs.map((log) => [
      formatDate(log.createdAt),
      log.actorRole,
      log.action,
    ]);
    const filename = downloadCsvFile(
      `simplify-meeting-audit-${detailData.meeting.sessionId}`,
      headers,
      rows
    );
    showExportToast(filename);
  };

  if (authMissing) {
    return (
      <div className="bg-slate-50 border border-slate-200 rounded-2xl p-6 text-center space-y-3">
        <div className="text-3xl">🔐</div>
        <h3 className="text-base font-extrabold text-slate-900">
          {t('organizerMeetings.authTitle')}
        </h3>
        <p className="text-xs text-slate-600 max-w-md mx-auto">
          {t('organizerMeetings.authDesc')}
        </p>
        {onRequestLogin && (
          <button
            type="button"
            onClick={onRequestLogin}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold cursor-pointer"
          >
            🔑 {t('organizerMeetings.loginButton')}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header + Primary CTA */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-extrabold text-slate-900">
            📋 {t('organizerMeetings.title')}
          </h3>
          <p className="text-xs text-slate-500">
            {t('organizerMeetings.subtitle')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportMeetingsCsv}
            disabled={filteredMeetings.length === 0}
            data-testid="organizer-meetings-export-csv"
            className="px-3 py-2 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-xs font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            📥 {t('organizerMeetings.exportHistoryCsv')}
          </button>
          <button
            type="button"
            onClick={() => void loadMeetings()}
            disabled={loading}
            className="px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
          >
            🔄 {t('organizerMeetings.refresh')}
          </button>
          <button
            type="button"
            onClick={onCreateNewMeeting}
            className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold cursor-pointer shadow-2xs"
          >
            ➕ {t('organizerMeetings.createNew')}
          </button>
        </div>
      </div>

      {exportToast && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-800 flex items-center justify-between gap-2">
          <span>📥 {exportToast}</span>
          <button
            type="button"
            onClick={() => setExportToast(null)}
            className="cursor-pointer font-black"
          >
            ✕
          </button>
        </div>
      )}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3">
          <div className="text-[11px] font-bold text-slate-500">{t('organizerMeetings.kpi.total')}</div>
          <div className="text-xl font-extrabold text-slate-900 tabular-nums">{stats.total}</div>
        </div>
        <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-3">
          <div className="text-[11px] font-bold text-emerald-700">🟢 {t('organizerMeetings.kpi.active')}</div>
          <div className="text-xl font-extrabold text-emerald-900 tabular-nums">{stats.active}</div>
        </div>
        <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-3">
          <div className="text-[11px] font-bold text-amber-800">📅 {t('organizerMeetings.kpi.scheduled')}</div>
          <div className="text-xl font-extrabold text-amber-950 tabular-nums">
            {stats.scheduled}
          </div>
        </div>
        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3">
          <div className="text-[11px] font-bold text-slate-500">⏹️ {t('organizerMeetings.kpi.ended')}</div>
          <div className="text-xl font-extrabold text-slate-800 tabular-nums">{stats.ended}</div>
        </div>
        <div className="bg-indigo-50/70 border border-indigo-200 rounded-2xl p-3 col-span-2 sm:col-span-1">
          <div className="text-[11px] font-bold text-indigo-700">👥 {t('organizerMeetings.kpi.participants')}</div>
          <div className="text-xl font-extrabold text-indigo-950 tabular-nums">
            {stats.totalParticipants}
          </div>
        </div>
      </div>

      {/* Search & Status Filters */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 bg-slate-50 border border-slate-200 rounded-2xl p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: t('organizerMeetings.filters.all') },
              { id: 'active', label: `🟢 ${t('organizerMeetings.filters.active')}` },
              { id: 'scheduled', label: `📅 ${t('organizerMeetings.filters.scheduled')}` },
              { id: 'ended', label: `⏹️ ${t('organizerMeetings.filters.ended')}` },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                statusFilter === f.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={`🔍 ${t('organizerMeetings.searchPlaceholder')}`}
          className="h-9 px-3 rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-900 sm:w-64"
        />
      </div>

      {/* Bulk Cleanup Bar (Select all / Delete selected / Clear ended) */}
      {!loading && filteredMeetings.length > 0 && (() => {
        const visibleIds = filteredMeetings.map((m) => m.sessionId);
        const selectedVisibleIds = visibleIds.filter((id) => selectedSessionIds.has(id));
        const endedMeetingIds = meetings
          .filter((m) => m.status === 'ENDED' || m.status === 'CANCELLED')
          .map((m) => m.sessionId);
        const allVisibleSelected =
          visibleIds.length > 0 && selectedVisibleIds.length === visibleIds.length;

        return (
          <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200 rounded-2xl px-3.5 py-2">
            <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={allVisibleSelected}
                onChange={() => {
                  setConfirmBulkMode(null);
                  setSelectedSessionIds((prev) => {
                    const next = new Set(prev);
                    if (allVisibleSelected) {
                      for (const id of visibleIds) next.delete(id);
                    } else {
                      for (const id of visibleIds) next.add(id);
                    }
                    return next;
                  });
                }}
                className="w-4 h-4 rounded border-slate-300 text-indigo-600 cursor-pointer"
              />
              <span>
                {selectedVisibleIds.length > 0
                  ? `${selectedVisibleIds.length} sélectionnée(s)`
                  : 'Tout sélectionner'}
              </span>
            </label>

            <div className="flex flex-wrap items-center gap-1.5">
              {selectedVisibleIds.length > 0 &&
                (confirmBulkMode === 'selected' ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      data-testid="confirm-bulk-delete-selected"
                      disabled={bulkDeleting}
                      onClick={() =>
                        void handleBulkDelete(
                          selectedVisibleIds,
                          'réunion(s) supprimée(s).'
                        )
                      }
                      className="px-2.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
                    >
                      {bulkDeleting ? '⏳...' : `✓ Supprimer (${selectedVisibleIds.length})`}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmBulkMode(null)}
                      className="px-2 py-1.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-bold cursor-pointer"
                    >
                      Annuler
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    data-testid="bulk-delete-selected-btn"
                    onClick={() => setConfirmBulkMode('selected')}
                    className="px-2.5 py-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer"
                  >
                    🗑️ Supprimer la sélection ({selectedVisibleIds.length})
                  </button>
                ))}

              {endedMeetingIds.length > 0 &&
                (confirmBulkMode === 'ended' ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      data-testid="confirm-clear-ended-meetings"
                      disabled={bulkDeleting}
                      onClick={() =>
                        void handleBulkDelete(
                          endedMeetingIds,
                          'réunion(s) terminée(s) supprimée(s).'
                        )
                      }
                      className="px-2.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
                    >
                      {bulkDeleting ? '⏳...' : `✓ Vider (${endedMeetingIds.length})`}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmBulkMode(null)}
                      className="px-2 py-1.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-bold cursor-pointer"
                    >
                      Annuler
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    data-testid="clear-ended-meetings-btn"
                    onClick={() => setConfirmBulkMode('ended')}
                    className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 text-slate-700 text-xs font-bold cursor-pointer"
                  >
                    🧹 Vider les terminées ({endedMeetingIds.length})
                  </button>
                ))}
            </div>
          </div>
        );
      })()}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
          ⚠️ {error}
        </div>
      )}

      {/* Meetings List */}
      {loading ? (
        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-8 text-center text-xs font-semibold text-slate-500">
          ⏳ {t('organizerMeetings.loading')}
        </div>
      ) : filteredMeetings.length === 0 ? (
        <div className="bg-slate-50 border border-dashed border-slate-300 rounded-2xl p-8 text-center space-y-3">
          <div className="text-3xl">🗓️</div>
          <h4 className="text-sm font-extrabold text-slate-900">
            {t('organizerMeetings.emptyTitle')}
          </h4>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {t('organizerMeetings.emptyDesc')}
          </p>
          <button
            type="button"
            onClick={onCreateNewMeeting}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold cursor-pointer"
          >
            ➕ {t('organizerMeetings.createNew')}
          </button>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredMeetings.map((m) => {
            const badge = STATUS_STYLE[m.status] || STATUS_STYLE.ENDED;
            const isEnded = m.status === 'ENDED' || m.status === 'CANCELLED';

            const isSelected = selectedSessionIds.has(m.sessionId);

            return (
              <div
                key={m.sessionId}
                className={`bg-white border rounded-2xl p-4 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3 transition-colors ${
                  isSelected ? 'border-indigo-400 bg-indigo-50/20' : 'border-slate-200'
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => toggleSelectMeeting(m.sessionId)}
                    aria-label={`Sélectionner ${m.title}`}
                    className="mt-1 w-4 h-4 rounded border-slate-300 text-indigo-600 cursor-pointer shrink-0"
                  />
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`px-2 py-0.5 rounded-lg border text-[11px] font-extrabold ${badge.className}`}
                      >
                        {badge.emoji} {getStatusLabel(m.status)}
                      </span>
                      <h4 className="text-sm font-extrabold text-slate-900 truncate">{m.title}</h4>
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-bold">
                        🌐 {m.userLang.toUpperCase()} ⇄ {m.interlocutorLang.toUpperCase()}
                      </span>
                    </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600">
                    <span>
                      🕒 {t('organizerMeetings.createdOn', { date: formatDate(m.createdAt) })}
                    </span>
                    {m.isScheduled && m.scheduledDate && (
                      <span>
                        📅 {m.scheduledDate} · {m.startTime || ''}
                        {m.endTime ? `–${m.endTime}` : ''} ({m.timezone})
                      </span>
                    )}
                    <span>
                      👥{' '}
                      {t('organizerMeetings.connectedCount', {
                        connected: m.connectedCount,
                        total: m.participantCount,
                      })}
                    </span>
                    {m.collaboratorCount > 0 && (
                      <span>
                        🤝{' '}
                        {t('organizerMeetings.collaboratorsCount', { count: m.collaboratorCount })}
                      </span>
                    )}
                    {m.endedAt && (
                      <span>
                        ⏹️ {t('organizerMeetings.endedOn', { date: formatDate(m.endedAt) })}
                      </span>
                    )}
                  </div>
                  </div>
                </div>

                {/* Valid Actions Only */}
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {!isEnded && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenMeeting({
                          sessionId: m.sessionId,
                          guestToken: m.guestToken,
                          hostKey: m.hostKey,
                        })
                      }
                      className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold cursor-pointer"
                    >
                      👑 {t('organizerMeetings.actions.resumeControl')}
                    </button>
                  )}

                  {!isEnded && (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleCopyLink(m)}
                        className="px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold cursor-pointer"
                      >
                        {copiedId === m.sessionId
                          ? `✅ ${t('organizerMeetings.actions.linkCopied')}`
                          : `📋 ${t('organizerMeetings.actions.copyLink')}`}
                      </button>
                      <button
                        type="button"
                        onClick={() => setQrMeeting(m)}
                        className="px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold cursor-pointer"
                      >
                        📲 {t('organizerMeetings.actions.qr')}
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleOpenDetail(m)}
                    className="px-2.5 py-1.5 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-bold cursor-pointer"
                  >
                    📊 {t('organizerMeetings.actions.details')}
                  </button>

                  {!isEnded &&
                    (confirmEndId === m.sessionId ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={endingSessionId === m.sessionId}
                          onClick={() => void handleEndMeeting(m)}
                          className="px-2.5 py-1.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-extrabold cursor-pointer"
                        >
                          {endingSessionId === m.sessionId
                            ? '⏳...'
                            : `✓ ${t('organizerMeetings.actions.confirmEnd')}`}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmEndId(null)}
                          className="px-2 py-1.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-bold cursor-pointer"
                        >
                          {t('organizerMeetings.actions.cancel')}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteId(null);
                          setConfirmEndId(m.sessionId);
                        }}
                        className="px-2.5 py-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-800 text-xs font-bold cursor-pointer"
                      >
                        🛑 {t('organizerMeetings.actions.end')}
                      </button>
                    ))}

                  {confirmDeleteId === m.sessionId ? (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        data-testid={`confirm-delete-meeting-${m.sessionId}`}
                        disabled={deletingSessionId === m.sessionId}
                        onClick={() => void handleDeleteMeeting(m)}
                        className="px-2.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
                      >
                        {deletingSessionId === m.sessionId
                          ? '⏳...'
                          : `✓ ${t('organizerMeetings.actions.confirmDelete', { defaultValue: 'Supprimer' })}`}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2 py-1.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-bold cursor-pointer"
                      >
                        {t('organizerMeetings.actions.cancel')}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      data-testid={`delete-meeting-${m.sessionId}`}
                      onClick={() => {
                        setConfirmEndId(null);
                        setConfirmDeleteId(m.sessionId);
                      }}
                      className="px-2.5 py-1.5 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 text-xs font-bold cursor-pointer"
                    >
                      🗑️ {t('organizerMeetings.actions.delete', { defaultValue: 'Supprimer' })}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* QR Invite Modal */}
      {qrMeeting && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 max-w-md w-full p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="text-sm font-extrabold text-slate-900">
                📲 {t('organizerMeetings.qrModal.title', { title: qrMeeting.title })}
              </h3>
              <button
                type="button"
                onClick={() => setQrMeeting(null)}
                className="w-8 h-8 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="flex flex-col items-center gap-3">
              <LocalQrCodeCanvas value={buildInviteUrl(qrMeeting)} size={180} />
              <div className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-[11px] font-mono text-slate-700 break-all">
                {buildInviteUrl(qrMeeting)}
              </div>
              <button
                type="button"
                onClick={() => void handleCopyLink(qrMeeting)}
                className="w-full py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold cursor-pointer"
              >
                {copiedId === qrMeeting.sessionId
                  ? `✅ ${t('organizerMeetings.qrModal.copiedInviteLink')}`
                  : `📋 ${t('organizerMeetings.qrModal.copyInviteLink')}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Meeting Detail & Audit Modal */}
      {(detailLoading || detailData) && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 max-w-2xl w-full p-5 shadow-xl space-y-4 max-h-[85dvh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="text-sm font-extrabold text-slate-900">
                📊 {t('organizerMeetings.detailModal.title')}{' '}
                {detailData ? `— ${detailData.meeting.title}` : ''}
              </h3>
              <button
                type="button"
                onClick={() => setDetailData(null)}
                className="w-8 h-8 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs cursor-pointer"
              >
                ✕
              </button>
            </div>

            {detailLoading ? (
              <div className="py-8 text-center text-xs text-slate-500">
                ⏳ {t('organizerMeetings.detailModal.loading')}
              </div>
            ) : (
              detailData && (
                <div className="space-y-4 text-xs">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                      <div className="text-[10px] text-slate-500 font-bold">
                        {t('organizerMeetings.detailModal.status')}
                      </div>
                      <div className="font-extrabold text-slate-900">
                        {getStatusLabel(detailData.meeting.status)}
                      </div>
                    </div>
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                      <div className="text-[10px] text-slate-500 font-bold">
                        {t('organizerMeetings.detailModal.languages')}
                      </div>
                      <div className="font-extrabold text-slate-900">
                        {detailData.meeting.userLang.toUpperCase()} ⇄{' '}
                        {detailData.meeting.interlocutorLang.toUpperCase()}
                      </div>
                    </div>
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                      <div className="text-[10px] text-slate-500 font-bold">
                        {t('organizerMeetings.detailModal.participants')}
                      </div>
                      <div className="font-extrabold text-slate-900">
                        {detailData.participants.length}
                      </div>
                    </div>
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                      <div className="text-[10px] text-slate-500 font-bold">
                        {t('organizerMeetings.detailModal.collaborators')}
                      </div>
                      <div className="font-extrabold text-slate-900">
                        {detailData.collaborators.filter((c) => c.status === 'active').length}
                      </div>
                    </div>
                  </div>

                  <div>
                    <h4 className="font-extrabold text-slate-800 mb-1.5">
                      👥 {t('organizerMeetings.detailModal.participants')} ({detailData.participants.length})
                    </h4>
                    {detailData.participants.length === 0 ? (
                      <p className="text-slate-500">
                        {t('organizerMeetings.detailModal.noParticipants')}
                      </p>
                    ) : (
                      <div className="space-y-1.5">
                        {detailData.participants.map((p) => (
                          <div
                            key={p.participantId}
                            className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
                          >
                            <div>
                              <span className="font-bold text-slate-900">{p.displayName}</span>
                              <span className="ms-2 text-[10px] font-bold text-indigo-700">
                                ({p.meetingRole})
                              </span>
                            </div>
                            <span className="text-[11px] text-slate-600">
                              {p.spokenLang.toUpperCase()} → {p.targetLang.toUpperCase()}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {detailData.auditLogs.length > 0 && (
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <h4 className="font-extrabold text-slate-800">
                          📜{' '}
                          {t('organizerMeetings.detailModal.auditTitle', {
                            count: detailData.auditLogs.length,
                          })}
                        </h4>
                        <button
                          type="button"
                          onClick={handleExportDetailAuditCsv}
                          data-testid="meeting-detail-audit-export-csv"
                          className="px-2.5 py-1 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-[11px] font-extrabold cursor-pointer"
                        >
                          📥 {t('organizerMeetings.detailModal.exportAuditCsv')}
                        </button>
                      </div>
                      <div className="space-y-1 max-h-48 overflow-y-auto">
                        {detailData.auditLogs.map((log) => (
                          <div
                            key={log.id}
                            className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-[11px]"
                          >
                            <span className="font-semibold text-slate-800">
                              [{log.actorRole}] {log.action}
                            </span>
                            <span className="text-slate-500 shrink-0">
                              {formatDate(log.createdAt)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
};
