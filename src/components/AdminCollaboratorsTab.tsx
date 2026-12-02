/**
 * Simplify Global Administration — Administrative Collaborators Management Tab
 *
 * Strictly reserved for the Primary Administrator (`users.role === 'admin'`).
 * Completely isolated from Simplify Live per-meeting collaborators.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { authService, requestSessionReauth } from '../lib/authService';
import { adminFetchWithStepUp } from '../lib/adminStepUp';
import { downloadCsvFile } from '../utils/csvExport';

export interface AdminAccessInfo {
  level: 'primary_admin' | 'admin_collaborator' | 'none';
  isPrimaryAdmin: boolean;
  isAdminCollaborator: boolean;
  hasAdminAccess: boolean;
  permissions: string[];
  collaborator?: {
    id: string;
    fullName: string;
    email: string;
    rolePreset: string;
    status: string;
  } | null;
}

interface AdminCollaboratorItem {
  id: string;
  userId: string | null;
  firebaseUid: string | null;
  email: string;
  fullName: string;
  rolePreset: string;
  permissions: string[];
  status: 'invited' | 'active' | 'suspended' | 'revoked';
  invitedByEmail: string | null;
  inviteExpiresAt: string | null;
  acceptedAt: string | null;
  lastActivityAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface AdminAuditLogItem {
  id: string;
  actorUid: string;
  actorEmail: string | null;
  actorType: string;
  targetCollaboratorId: string | null;
  targetEmail: string | null;
  action: string;
  details: Record<string, unknown>;
  result: string;
  createdAt: string;
}

interface DashboardStats {
  total: number;
  active: number;
  invited: number;
  suspended: number;
  revoked: number;
  recentAuditCount: number;
}

interface EmailDeliveryStatus {
  status: 'sent' | 'failed' | 'unconfigured';
  providerName?: string | null;
  providerMessageId?: string | null;
  errorMessage?: string | null;
}

const DEFAULT_PERMISSIONS = [
  'analytics.read',
  'users.read',
  'users.manage',
  'subscriptions.read',
  'subscriptions.manage',
  'plans.manage',
  'content.moderate',
  'support.manage',
  'ads.manage',
  'technical.diagnostics',
  'settings.read',
];

const ROLE_PRESET_KEYS = [
  'support_manager',
  'community_moderator',
  'analyst',
  'billing_manager',
  'marketing_ads',
  'custom',
];

const STATUS_STYLE: Record<
  AdminCollaboratorItem['status'],
  { emoji: string; className: string }
> = {
  active: {
    emoji: '🟢',
    className: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  invited: {
    emoji: '✉️',
    className: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  },
  suspended: {
    emoji: '⏸️',
    className: 'bg-amber-50 text-amber-900 border-amber-200',
  },
  revoked: {
    emoji: '🚫',
    className: 'bg-rose-50 text-rose-800 border-rose-200',
  },
};

function formatDate(iso: string | null, lang: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(lang || 'fr', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const AdminCollaboratorsTab: React.FC = () => {
  const { t, i18n } = useTranslation();
  const [collaborators, setCollaborators] = useState<AdminCollaboratorItem[]>([]);
  const [stats, setStats] = useState<DashboardStats>({
    total: 0,
    active: 0,
    invited: 0,
    suspended: 0,
    revoked: 0,
    recentAuditCount: 0,
  });
  const [rolePresets, setRolePresets] = useState<Record<string, string[]>>({});
  const [availablePermissions, setAvailablePermissions] = useState<string[]>(DEFAULT_PERMISSIONS);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'invited' | 'suspended' | 'revoked'>('all');
  const [showAuditLogs, setShowAuditLogs] = useState(false);

  // Invite / Create modal state
  const [showAddModal, setShowAddModal] = useState(false);
  const [newFullName, setNewFullName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newRolePreset, setNewRolePreset] = useState('support_manager');
  const [newPermissions, setNewPermissions] = useState<string[]>([
    'users.read',
    'users.manage',
    'support.manage',
  ]);
  const [activateExistingAccount, setActivateExistingAccount] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Edit permissions modal state
  const [editingCollab, setEditingCollab] = useState<AdminCollaboratorItem | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editRolePreset, setEditRolePreset] = useState('custom');
  const [editPermissions, setEditPermissions] = useState<string[]>([]);

  // Invite URL + honest email delivery banner after create or regenerate
  const [generatedInvite, setGeneratedInvite] = useState<{
    email: string;
    fullName: string;
    url: string;
    emailDelivery?: EmailDeliveryStatus | null;
  } | null>(null);
  const [copiedInviteUrl, setCopiedInviteUrl] = useState(false);

  // Inline revoke confirmation
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const permissionsDict = useMemo(() => {
    const raw = t('adminCollaborators.permissions', { returnObjects: true });
    return (raw && typeof raw === 'object' ? raw : {}) as Record<
      string,
      { label: string; description: string }
    >;
  }, [t]);

  const getPermissionMeta = useCallback(
    (perm: string) => ({
      label: permissionsDict[perm]?.label || perm,
      description: permissionsDict[perm]?.description || '',
    }),
    [permissionsDict]
  );

  const getRolePresetLabel = useCallback(
    (presetKey: string) =>
      t(`adminCollaborators.rolePresets.${presetKey}`, { defaultValue: presetKey }),
    [t]
  );

  const authHeaders = useCallback(async () => {
    const token = (await authService.getFreshToken()) || authService.getToken();
    if (!token) {
      throw new Error("Authentification requise : jeton manquant. Veuillez vous reconnecter.");
    }
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    };
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const headers = await authHeaders();
      const [dashRes, logsRes] = await Promise.all([
        fetch('/api/admin/collaborators', { headers, cache: 'no-store' }),
        fetch('/api/admin/collaborators/audit-logs?limit=80', { headers, cache: 'no-store' }),
      ]);
      const dashJson = await dashRes.json().catch(() => ({}));
      if (!dashRes.ok) {
        throw new Error(dashJson?.error || t('adminCollaborators.errors.loadFailed'));
      }
      setCollaborators(Array.isArray(dashJson.collaborators) ? dashJson.collaborators : []);
      if (dashJson.stats) setStats(dashJson.stats);
      if (dashJson.rolePresets) setRolePresets(dashJson.rolePresets);
      if (Array.isArray(dashJson.availablePermissions) && dashJson.availablePermissions.length > 0) {
        setAvailablePermissions(dashJson.availablePermissions);
      }

      if (logsRes.ok) {
        const logsJson = await logsRes.json().catch(() => ({}));
        setAuditLogs(Array.isArray(logsJson.logs) ? logsJson.logs : []);
      }
    } catch (err: any) {
      setError(err?.message || t('adminCollaborators.errors.genericLoad'));
    } finally {
      setLoading(false);
    }
  }, [authHeaders, t]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const showToastMessage = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const filteredCollaborators = useMemo(() => {
    const q = search.trim().toLowerCase();
    return collaborators.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.fullName.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        getRolePresetLabel(c.rolePreset).toLowerCase().includes(q)
      );
    });
  }, [collaborators, search, statusFilter, getRolePresetLabel]);

  const handleSelectPreset = (preset: string, target: 'new' | 'edit') => {
    const presetPerms = rolePresets[preset];
    if (target === 'new') {
      setNewRolePreset(preset);
      if (Array.isArray(presetPerms)) {
        setNewPermissions(presetPerms);
      }
    } else {
      setEditRolePreset(preset);
      if (Array.isArray(presetPerms)) {
        setEditPermissions(presetPerms);
      }
    }
  };

  const togglePermission = (perm: string, target: 'new' | 'edit') => {
    if (target === 'new') {
      setNewPermissions((prev) =>
        prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]
      );
    } else {
      setEditPermissions((prev) =>
        prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]
      );
    }
  };

  const handleCreateCollaborator = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFullName.trim() || !newEmail.trim()) {
      setError(t('adminCollaborators.errors.missingFields'));
      return;
    }
    if (newPermissions.length === 0) {
      setError(t('adminCollaborators.errors.missingPermission'));
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const headers = await authHeaders();
      const res = await adminFetchWithStepUp('/api/admin/collaborators', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          fullName: newFullName.trim(),
          email: newEmail.trim().toLowerCase(),
          rolePreset: newRolePreset,
          permissions: newPermissions,
          activateExistingAccount,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json?.error || t('adminCollaborators.errors.createFailed'));
      }
      const createdEmail = json.collaborator?.email || newEmail.trim();
      const createdFullName = json.collaborator?.fullName || newFullName.trim();
      const emailDelivery: EmailDeliveryStatus | null = json.emailDelivery || null;

      setShowAddModal(false);
      setNewFullName('');
      setNewEmail('');
      if (json.invitePath && typeof window !== 'undefined') {
        setGeneratedInvite({
          email: createdEmail,
          fullName: createdFullName,
          url: `${window.location.origin}${json.invitePath}`,
          emailDelivery,
        });
        if (emailDelivery?.status === 'sent') {
          showToastMessage(
            `✉️ ${t('adminCollaborators.toasts.inviteCreatedAndSent', { email: createdEmail })}`
          );
        } else {
          showToastMessage(`✉️ ${t('adminCollaborators.toasts.inviteCreated')}`);
        }
      } else {
        setGeneratedInvite(null);
        showToastMessage(`✅ ${t('adminCollaborators.toasts.activatedImmediately')}`);
      }
      await loadData();
    } catch (err: any) {
      setError(err?.message || t('adminCollaborators.errors.createFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCollab) return;
    if (editPermissions.length === 0) {
      setError(t('adminCollaborators.errors.keepOnePermission'));
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const headers = await authHeaders();
      const res = await adminFetchWithStepUp(`/api/admin/collaborators/${encodeURIComponent(editingCollab.id)}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          fullName: editFullName.trim() || editingCollab.fullName,
          rolePreset: editRolePreset,
          permissions: editPermissions,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json?.error || t('adminCollaborators.errors.updateFailed'));
      }
      setEditingCollab(null);
      showToastMessage(`✅ ${t('adminCollaborators.toasts.permissionsUpdated')}`);
      await loadData();
    } catch (err: any) {
      setError(err?.message || t('adminCollaborators.errors.updateFailed'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusAction = async (
    collab: AdminCollaboratorItem,
    action: 'suspend' | 'reactivate' | 'revoke' | 'regenerate'
  ) => {
    setBusyId(collab.id);
    setError(null);
    try {
      const headers = await authHeaders();
      let res: Response;
      if (action === 'revoke') {
        res = await adminFetchWithStepUp(`/api/admin/collaborators/${encodeURIComponent(collab.id)}`, {
          method: 'DELETE',
          headers,
        });
      } else if (action === 'regenerate') {
        res = await fetch(
          `/api/admin/collaborators/${encodeURIComponent(collab.id)}/regenerate-invite`,
          { method: 'POST', headers }
        );
      } else {
        const fn = action === 'reactivate' ? adminFetchWithStepUp : fetch;
        res = await fn(
          `/api/admin/collaborators/${encodeURIComponent(collab.id)}/${action}`,
          { method: 'POST', headers }
        );
      }
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json?.error || t('adminCollaborators.errors.actionFailed'));
      }
      if (action === 'regenerate' && json.invitePath && typeof window !== 'undefined') {
        const emailDelivery: EmailDeliveryStatus | null = json.emailDelivery || null;
        setGeneratedInvite({
          email: collab.email,
          fullName: collab.fullName,
          url: `${window.location.origin}${json.invitePath}`,
          emailDelivery,
        });
        if (emailDelivery?.status === 'sent') {
          showToastMessage(
            `🔗 ${t('adminCollaborators.toasts.linkRegeneratedAndSent', { email: collab.email })}`
          );
        } else {
          showToastMessage(`🔗 ${t('adminCollaborators.toasts.linkRegenerated')}`);
        }
      } else if (action === 'suspend') {
        showToastMessage(`⏸️ ${t('adminCollaborators.toasts.suspended', { name: collab.fullName })}`);
      } else if (action === 'reactivate') {
        showToastMessage(`▶️ ${t('adminCollaborators.toasts.reactivated', { name: collab.fullName })}`);
      } else if (action === 'revoke') {
        setConfirmRevokeId(null);
        showToastMessage(`🚫 ${t('adminCollaborators.toasts.revoked', { name: collab.fullName })}`);
      }
      await loadData();
    } catch (err: any) {
      setError(err?.message || t('adminCollaborators.errors.actionFailed'));
    } finally {
      setBusyId(null);
    }
  };

  const copyInviteUrl = async () => {
    if (!generatedInvite?.url || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(generatedInvite.url);
      setCopiedInviteUrl(true);
      setTimeout(() => setCopiedInviteUrl(false), 2500);
    } catch {}
  };

  const handleExportAuditCsv = () => {
    const headers = [
      t('adminCollaborators.audit.csvHeaders.date'),
      t('adminCollaborators.audit.csvHeaders.actor'),
      t('adminCollaborators.audit.csvHeaders.actorType'),
      t('adminCollaborators.audit.csvHeaders.action'),
      t('adminCollaborators.audit.csvHeaders.target'),
      t('adminCollaborators.audit.csvHeaders.result'),
      t('adminCollaborators.audit.csvHeaders.details'),
    ];
    const rows = auditLogs.map((log) => [
      formatDate(log.createdAt, i18n.language),
      log.actorEmail || log.actorUid,
      log.actorType,
      log.action,
      log.targetEmail || '',
      log.result,
      log.details || {},
    ]);
    const filename = downloadCsvFile('simplify-admin-audit', headers, rows);
    showToastMessage(`📥 ${t('adminCollaborators.audit.exportedToast', { filename })}`);
  };

  const selectablePresetKeys = useMemo(() => {
    const keys = new Set<string>(ROLE_PRESET_KEYS);
    Object.keys(rolePresets).forEach((k) => keys.add(k));
    return Array.from(keys);
  }, [rolePresets]);

  return (
    <div className="space-y-5">
      {/* Scope & Isolation Banner */}
      <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="text-lg">🛡️</span>
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
              {t('adminCollaborators.bannerTitle')}
            </h3>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            {t('adminCollaborators.bannerDesc')}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setError(null);
            setNewRolePreset('support_manager');
            setNewPermissions(
              rolePresets.support_manager || ['users.read', 'users.manage', 'support.manage']
            );
            setShowAddModal(true);
          }}
          className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold cursor-pointer shrink-0 shadow-xs"
        >
          ➕ {t('adminCollaborators.addButton')}
        </button>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { key: 'total', label: t('adminCollaborators.kpi.total'), value: stats.total, emoji: '👥', tone: 'bg-white border-slate-200 text-slate-900' },
          { key: 'active', label: t('adminCollaborators.kpi.active'), value: stats.active, emoji: '🟢', tone: 'bg-emerald-50/70 border-emerald-200 text-emerald-900' },
          { key: 'invited', label: t('adminCollaborators.kpi.invited'), value: stats.invited, emoji: '✉️', tone: 'bg-indigo-50/70 border-indigo-200 text-indigo-900' },
          { key: 'suspended', label: t('adminCollaborators.kpi.suspended'), value: stats.suspended, emoji: '⏸️', tone: 'bg-amber-50/70 border-amber-200 text-amber-900' },
          { key: 'revoked', label: t('adminCollaborators.kpi.revoked'), value: stats.revoked, emoji: '🚫', tone: 'bg-rose-50/70 border-rose-200 text-rose-900' },
          { key: 'audit', label: t('adminCollaborators.kpi.audit'), value: stats.recentAuditCount, emoji: '📜', tone: 'bg-slate-50 border-slate-200 text-slate-900' },
        ].map((card) => (
          <div key={card.key} className={`rounded-2xl border p-3 ${card.tone}`}>
            <div className="text-[11px] font-bold opacity-80">
              {card.emoji} {card.label}
            </div>
            <div className="text-xl font-black tabular-nums mt-1">{card.value}</div>
          </div>
        ))}
      </div>

      {toast && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-800 flex items-center justify-between gap-2">
          <span>{toast}</span>
          <button type="button" onClick={() => setToast(null)} className="cursor-pointer font-black">
            ✕
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-bold text-rose-800 flex flex-wrap items-center justify-between gap-2">
          <span>⚠️ {error}</span>
          <div className="flex items-center gap-2 shrink-0">
            {(error.toLowerCase().includes('authentification') ||
              error.toLowerCase().includes('jeton') ||
              error.toLowerCase().includes('session') ||
              error.toLowerCase().includes('reconnecter')) && (
              <button
                type="button"
                onClick={() => requestSessionReauth(error)}
                className="px-3 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-bold hover:bg-slate-800 cursor-pointer"
              >
                🔑 Se reconnecter
              </button>
            )}
            <button type="button" onClick={() => setError(null)} className="cursor-pointer font-black">
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Copyable Invitation Banner + Honest Email Delivery Status */}
      {generatedInvite && (
        <div className="rounded-2xl border-2 border-indigo-300 bg-indigo-50 p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-extrabold text-indigo-950">
              🔗{' '}
              {t('adminCollaborators.inviteBannerTitle', {
                name: generatedInvite.fullName,
                email: generatedInvite.email,
              })}
            </div>
            <button
              type="button"
              onClick={() => setGeneratedInvite(null)}
              className="text-xs font-bold text-indigo-700 hover:text-indigo-950 cursor-pointer"
            >
              ✕
            </button>
          </div>

          {generatedInvite.emailDelivery && (
            <div
              className={`rounded-xl border px-3 py-2 text-[11px] font-bold ${
                generatedInvite.emailDelivery.status === 'sent'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : generatedInvite.emailDelivery.status === 'failed'
                  ? 'bg-rose-50 border-rose-200 text-rose-900'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
              }`}
            >
              {generatedInvite.emailDelivery.status === 'sent' && (
                <span>
                  ✅{' '}
                  {t('adminCollaborators.emailStatus.sent', {
                    provider: generatedInvite.emailDelivery.providerName || 'SMTP/API',
                  })}
                </span>
              )}
              {generatedInvite.emailDelivery.status === 'unconfigured' && (
                <span>ℹ️ {t('adminCollaborators.emailStatus.unconfigured')}</span>
              )}
              {generatedInvite.emailDelivery.status === 'failed' && (
                <span>
                  ⚠️{' '}
                  {t('adminCollaborators.emailStatus.failed', {
                    error: generatedInvite.emailDelivery.errorMessage || 'HTTP error',
                  })}
                </span>
              )}
            </div>
          )}

          <p className="text-[11px] text-indigo-800">
            {t('adminCollaborators.inviteBannerDesc', { email: generatedInvite.email })}
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              readOnly
              value={generatedInvite.url}
              className="flex-1 px-3 py-2 rounded-xl border border-indigo-200 bg-white text-xs font-mono text-slate-800"
            />
            <button
              type="button"
              onClick={() => void copyInviteUrl()}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold cursor-pointer shrink-0"
            >
              {copiedInviteUrl
                ? `✅ ${t('adminCollaborators.linkCopied')}`
                : `📋 ${t('adminCollaborators.copyLink')}`}
            </button>
          </div>
        </div>
      )}

      {/* Filters & Audit Toggle */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-2xl p-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`🔍 ${t('adminCollaborators.searchPlaceholder')}`}
            className="flex-1 min-w-[200px] h-9 px-3 rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-800"
          />
          <div className="flex flex-wrap gap-1">
            {(
              [
                { id: 'all', label: t('adminCollaborators.status.all') },
                { id: 'active', label: `🟢 ${t('adminCollaborators.status.activePlural')}` },
                { id: 'invited', label: `✉️ ${t('adminCollaborators.status.invitedPlural')}` },
                { id: 'suspended', label: `⏸️ ${t('adminCollaborators.status.suspendedPlural')}` },
                { id: 'revoked', label: `🚫 ${t('adminCollaborators.status.revokedPlural')}` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer border ${
                  statusFilter === f.id
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAuditLogs((v) => !v)}
            className={`px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer ${
              showAuditLogs
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-100'
            }`}
          >
            📜 {t('adminCollaborators.auditButton', { count: auditLogs.length })}
          </button>
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            🔄 {t('adminCollaborators.refresh')}
          </button>
        </div>
      </div>

      {/* Collaborators List */}
      {loading ? (
        <div className="py-16 text-center text-xs font-bold text-slate-500">
          ⏳ {t('adminCollaborators.loading')}
        </div>
      ) : filteredCollaborators.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-10 text-center space-y-2">
          <div className="text-3xl">🤝</div>
          <p className="text-sm font-extrabold text-slate-900">
            {t('adminCollaborators.emptyTitle')}
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {t('adminCollaborators.emptyDesc')}
          </p>
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="mt-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold cursor-pointer"
          >
            ➕ {t('adminCollaborators.addFirstButton')}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {filteredCollaborators.map((collab) => {
            const st = STATUS_STYLE[collab.status] || STATUS_STYLE.invited;
            const statusLabel = t(`adminCollaborators.status.${collab.status}`, {
              defaultValue: collab.status,
            });
            const isBusy = busyId === collab.id;
            return (
              <div
                key={collab.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-extrabold text-slate-900">
                        {collab.fullName}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[11px] font-bold ${st.className}`}
                      >
                        {st.emoji} {statusLabel}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-bold">
                        🏷️ {getRolePresetLabel(collab.rolePreset)}
                      </span>
                    </div>
                    <div className="text-xs font-mono text-slate-600">{collab.email}</div>
                    <div className="flex flex-wrap gap-3 text-[11px] text-slate-500">
                      <span>
                        📅{' '}
                        {t('adminCollaborators.createdOn', {
                          date: formatDate(collab.createdAt, i18n.language),
                        })}
                      </span>
                      <span>
                        ⏱️{' '}
                        {t('adminCollaborators.lastActivity', {
                          date: formatDate(collab.lastActivityAt, i18n.language),
                        })}
                      </span>
                      {collab.invitedByEmail && (
                        <span>
                          👑 {t('adminCollaborators.invitedBy', { email: collab.invitedByEmail })}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {collab.status !== 'revoked' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setEditingCollab(collab);
                          setEditFullName(collab.fullName);
                          setEditRolePreset(collab.rolePreset || 'custom');
                          setEditPermissions(collab.permissions || []);
                        }}
                        className="px-2.5 py-1.5 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        ⚙️ {t('adminCollaborators.actions.permissions')}
                      </button>
                    )}

                    {collab.status === 'invited' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleStatusAction(collab, 'regenerate')}
                        className="px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        🔗 {t('adminCollaborators.actions.newLink')}
                      </button>
                    )}

                    {collab.status === 'active' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleStatusAction(collab, 'suspend')}
                        className="px-2.5 py-1.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        ⏸️ {t('adminCollaborators.actions.suspend')}
                      </button>
                    )}

                    {(collab.status === 'suspended' || collab.status === 'revoked') && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleStatusAction(collab, 'reactivate')}
                        className="px-2.5 py-1.5 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        ▶️ {t('adminCollaborators.actions.reactivate')}
                      </button>
                    )}

                    {collab.status !== 'revoked' &&
                      (confirmRevokeId === collab.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleStatusAction(collab, 'revoke')}
                            className="px-2.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold cursor-pointer"
                          >
                            {t('adminCollaborators.actions.confirmRevoke')}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmRevokeId(null)}
                            className="px-2 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700 cursor-pointer"
                          >
                            {t('adminCollaborators.actions.cancel')}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmRevokeId(collab.id)}
                          className="px-2.5 py-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          🚫 {t('adminCollaborators.actions.revoke')}
                        </button>
                      ))}
                  </div>
                </div>

                {/* Granular Permissions Badges */}
                <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-1.5">
                  {collab.permissions.length === 0 ? (
                    <span className="text-[11px] text-slate-400 italic">
                      {t('adminCollaborators.noPermissions')}
                    </span>
                  ) : (
                    collab.permissions.map((perm) => {
                      const meta = getPermissionMeta(perm);
                      return (
                        <span
                          key={perm}
                          className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-semibold"
                          title={meta.description || perm}
                        >
                          ✓ {meta.label}
                        </span>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Immutable Audit Log Panel */}
      {showAuditLogs && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
            <div>
              <h4 className="text-sm font-extrabold text-slate-900">
                📜 {t('adminCollaborators.audit.title')}
              </h4>
              <p className="text-[11px] text-slate-500">
                {t('adminCollaborators.audit.subtitle')}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleExportAuditCsv}
                disabled={auditLogs.length === 0}
                data-testid="admin-audit-export-csv"
                className="px-2.5 py-1 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-[11px] font-extrabold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                📥 {t('adminCollaborators.audit.exportCsv')}
              </button>
              <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-bold">
                🔒 {t('adminCollaborators.audit.readOnly')}
              </span>
            </div>
          </div>

          {auditLogs.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">
              {t('adminCollaborators.audit.empty')}
            </p>
          ) : (
            <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 text-xs">
              {auditLogs.map((log) => (
                <div key={log.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          log.result === 'denied'
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {log.result === 'denied'
                          ? `🚫 ${t('adminCollaborators.audit.denied')}`
                          : `✅ ${t('adminCollaborators.audit.ok')}`}
                      </span>
                      <span className="font-extrabold text-slate-900">{log.action}</span>
                      {log.targetEmail && (
                        <span className="text-slate-600">→ {log.targetEmail}</span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {t('adminCollaborators.audit.actorLabel', {
                        actor: log.actorEmail || log.actorUid,
                        type: log.actorType,
                      })}
                    </div>
                  </div>
                  <span className="text-[11px] text-slate-400 font-mono shrink-0">
                    {formatDate(log.createdAt, i18n.language)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ADD COLLABORATOR MODAL */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 max-w-2xl w-full p-5 shadow-2xl space-y-4 max-h-[90dvh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                ➕ {t('adminCollaborators.modalAdd.title')}
              </h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="w-8 h-8 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateCollaborator} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {t('adminCollaborators.modalAdd.fullName')}
                  </label>
                  <input
                    type="text"
                    required
                    value={newFullName}
                    onChange={(e) => setNewFullName(e.target.value)}
                    placeholder={t('adminCollaborators.modalAdd.fullNamePlaceholder')}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs font-semibold text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {t('adminCollaborators.modalAdd.email')}
                  </label>
                  <input
                    type="email"
                    required
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder={t('adminCollaborators.modalAdd.emailPlaceholder')}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs font-semibold text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {t('adminCollaborators.modalAdd.rolePresetLabel')}
                </label>
                <select
                  value={newRolePreset}
                  onChange={(e) => handleSelectPreset(e.target.value, 'new')}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-slate-50 text-xs font-bold text-slate-900 cursor-pointer"
                >
                  {selectablePresetKeys.map((presetKey) => (
                    <option key={presetKey} value={presetKey}>
                      {getRolePresetLabel(presetKey)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-slate-800">
                    {t('adminCollaborators.modalAdd.permissionsLabel', {
                      count: newPermissions.length,
                    })}
                  </span>
                  <button
                    type="button"
                    onClick={() => setNewPermissions([])}
                    className="text-[11px] font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    {t('adminCollaborators.modalAdd.uncheckAll')}
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {availablePermissions.map((perm) => {
                    const meta = getPermissionMeta(perm);
                    const checked = newPermissions.includes(perm);
                    return (
                      <label
                        key={perm}
                        className={`p-2.5 rounded-xl border text-xs cursor-pointer flex items-start gap-2 transition-colors ${
                          checked
                            ? 'bg-indigo-50/70 border-indigo-300'
                            : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => togglePermission(perm, 'new')}
                          className="mt-0.5 rounded border-slate-300 text-indigo-600"
                        />
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900">{meta.label}</div>
                          {meta.description && (
                            <div className="text-[11px] text-slate-500 leading-snug">
                              {meta.description}
                            </div>
                          )}
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              <label className="flex items-start gap-2 p-3 rounded-xl border border-slate-200 bg-slate-50 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={activateExistingAccount}
                  onChange={(e) => setActivateExistingAccount(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-indigo-600"
                />
                <span className="text-slate-700 font-medium">
                  {t('adminCollaborators.modalAdd.activateExisting')}
                </span>
              </label>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-bold cursor-pointer"
                >
                  {t('adminCollaborators.actions.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
                >
                  {submitting
                    ? `⏳ ${t('adminCollaborators.modalAdd.saving')}`
                    : `✅ ${t('adminCollaborators.modalAdd.submit')}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT PERMISSIONS MODAL */}
      {editingCollab && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 max-w-2xl w-full p-5 shadow-2xl space-y-4 max-h-[90dvh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                  ⚙️ {t('adminCollaborators.modalEdit.title', { name: editingCollab.fullName })}
                </h3>
                <p className="text-[11px] font-mono text-slate-500">{editingCollab.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingCollab(null)}
                className="w-8 h-8 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {t('adminCollaborators.modalEdit.fullName')}
                  </label>
                  <input
                    type="text"
                    value={editFullName}
                    onChange={(e) => setEditFullName(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs font-semibold text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {t('adminCollaborators.modalEdit.rolePreset')}
                  </label>
                  <select
                    value={editRolePreset}
                    onChange={(e) => handleSelectPreset(e.target.value, 'edit')}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-slate-50 text-xs font-bold text-slate-900 cursor-pointer"
                  >
                    {selectablePresetKeys.map((presetKey) => (
                      <option key={presetKey} value={presetKey}>
                        {getRolePresetLabel(presetKey)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {availablePermissions.map((perm) => {
                  const meta = getPermissionMeta(perm);
                  const checked = editPermissions.includes(perm);
                  return (
                    <label
                      key={perm}
                      className={`p-2.5 rounded-xl border text-xs cursor-pointer flex items-start gap-2 ${
                        checked
                          ? 'bg-indigo-50/70 border-indigo-300'
                          : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => togglePermission(perm, 'edit')}
                        className="mt-0.5 rounded border-slate-300 text-indigo-600"
                      />
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900">{meta.label}</div>
                        {meta.description && (
                          <div className="text-[11px] text-slate-500 leading-snug">
                            {meta.description}
                          </div>
                        )}
                      </div>
                    </label>
                  );
                })}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingCollab(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-bold cursor-pointer"
                >
                  {t('adminCollaborators.actions.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
                >
                  {submitting
                    ? `⏳ ${t('adminCollaborators.modalAdd.saving')}`
                    : `💾 ${t('adminCollaborators.modalEdit.submit')}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
