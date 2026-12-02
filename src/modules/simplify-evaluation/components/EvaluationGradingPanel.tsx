import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  EvaluationCopyDetail,
  EvaluationCopyRow,
  EvaluationNotificationItem,
} from '../types/evaluationTypes';
import { downloadAuthorizedFile, evaluationApi } from '../services/evaluationApi';
import { QuestionStructurePreview } from './QuestionStructurePreview';

interface EvaluationGradingPanelProps {
  evaluationId: string;
  evaluationTitle: string;
  onBack: () => void;
}

export const EvaluationGradingPanel: React.FC<EvaluationGradingPanelProps> = ({
  evaluationId,
  evaluationTitle,
  onBack,
}) => {
  const { t, i18n } = useTranslation();
  const [copies, setCopies] = useState<EvaluationCopyRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'validated'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDetail, setSelectedDetail] = useState<EvaluationCopyDetail | null>(null);
  const [globalFeedback, setGlobalFeedback] = useState('');
  const [gradeInputs, setGradeInputs] = useState<Record<string, { points: string; comment: string }>>({});
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Notifications
  const [notifAvailability, setNotifAvailability] = useState<any>(null);
  const [notifications, setNotifications] = useState<EvaluationNotificationItem[]>([]);
  const [showNotifSection, setShowNotifSection] = useState(false);

  const loadCopies = async () => {
    setLoading(true);
    try {
      const [cRes, nRes] = await Promise.all([
        evaluationApi.listCopies(evaluationId),
        evaluationApi.listNotifications(evaluationId),
      ]);
      setCopies(cRes.copies || []);
      setNotifAvailability(nRes.availability);
      setNotifications(nRes.notifications || []);
    } catch {
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCopies();
  }, [evaluationId]);

  const openCopyDetail = async (attemptId: string) => {
    setBusyMsg(t('simplifyEvaluation.grading.loadingCopy'));
    try {
      const detail = await evaluationApi.getCopyDetail(evaluationId, attemptId);
      setSelectedDetail(detail);
      setGlobalFeedback(detail.copy.teacherGlobalFeedback || '');
      const initGrades: Record<string, { points: string; comment: string }> = {};
      for (const q of detail.questions) {
        const a = detail.answers.find((ans) => ans.questionId === q.id);
        const currentPts =
          a?.manualPoints !== null && a?.manualPoints !== undefined
            ? a.manualPoints
            : a?.awardedPoints ?? 0;
        initGrades[q.id] = {
          points: String(currentPts),
          comment: a?.teacherComment || '',
        };
      }
      setGradeInputs(initGrades);
    } finally {
      setBusyMsg(null);
    }
  };

  const handleSaveQuestionGrade = async (questionId: string) => {
    if (!selectedDetail) return;
    const entry = gradeInputs[questionId];
    if (!entry) return;
    setBusyMsg(t('simplifyEvaluation.grading.savingGrade'));
    try {
      const updated = await evaluationApi.gradeCopyQuestion(
        evaluationId,
        selectedDetail.copy.attemptId,
        {
          questionId,
          manualPoints: Number(entry.points || 0),
          teacherComment: entry.comment,
          reason: t('simplifyEvaluation.grading.defaultReason'),
        }
      );
      setSelectedDetail(updated);
      await loadCopies();
      setToast(t('simplifyEvaluation.grading.gradeSavedToast'));
      setTimeout(() => setToast(null), 2500);
    } catch (e: any) {
      setToast(t('simplifyEvaluation.grading.errorPrefix', { msg: e?.message || '' }));
    } finally {
      setBusyMsg(null);
    }
  };

  const handleValidateCopy = async (publishToCandidate: boolean) => {
    if (!selectedDetail) return;
    setBusyMsg(t('simplifyEvaluation.grading.validatingCopy'));
    try {
      const updated = await evaluationApi.validateCopy(
        evaluationId,
        selectedDetail.copy.attemptId,
        { teacherGlobalFeedback: globalFeedback, publishToCandidate }
      );
      setSelectedDetail(updated);
      await loadCopies();
      setToast(
        publishToCandidate
          ? t('simplifyEvaluation.grading.validatedPublishedToast')
          : t('simplifyEvaluation.grading.validatedDeferredToast')
      );
      setTimeout(() => setToast(null), 3000);
    } finally {
      setBusyMsg(null);
    }
  };

  const filteredCopies = copies.filter((c) => {
    if (statusFilter === 'pending' && c.gradingStatus !== 'pending_manual_grading') return false;
    if (statusFilter === 'validated' && c.gradingStatus !== 'validated') return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const hay = `${c.lastName} ${c.firstName} ${c.matricule || ''} ${c.classGroup || ''} ${c.email || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-white border border-slate-200">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold cursor-pointer"
          >
            {t('simplifyEvaluation.grading.back')}
          </button>
          <div>
            <h3 className="text-base font-extrabold text-slate-900">
              {t('simplifyEvaluation.grading.headerTitle', { title: evaluationTitle })}
            </h3>
            <p className="text-xs text-slate-500 tabular-nums">
              {t('simplifyEvaluation.grading.headerSummary', {
                total: copies.length,
                pending: copies.filter((c) => c.gradingStatus === 'pending_manual_grading').length,
              })}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={async () => {
              const res = await evaluationApi.publishAllValidatedResults(evaluationId);
              await loadCopies();
              setToast(t('simplifyEvaluation.grading.publishedCountToast', { count: res.publishedCount }));
            }}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
          >
            {t('simplifyEvaluation.grading.publishAllBtn')}
          </button>
          <button
            type="button"
            onClick={() =>
              downloadAuthorizedFile(
                `/api/evaluations/${encodeURIComponent(evaluationId)}/export/excel`,
                'resultats.xlsx'
              )
            }
            className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold cursor-pointer"
          >
            {t('simplifyEvaluation.grading.exportExcel')}
          </button>
          <button
            type="button"
            onClick={() =>
              downloadAuthorizedFile(
                `/api/evaluations/${encodeURIComponent(evaluationId)}/export/csv`,
                'resultats.csv'
              )
            }
            className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold cursor-pointer"
          >
            {t('simplifyEvaluation.grading.exportCsv')}
          </button>
          <button
            type="button"
            onClick={() =>
              downloadAuthorizedFile(
                `/api/evaluations/${encodeURIComponent(evaluationId)}/export/zip`,
                'copies-pdf.zip'
              )
            }
            className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold cursor-pointer"
          >
            {t('simplifyEvaluation.grading.exportZip')}
          </button>
          <button
            type="button"
            onClick={() => setShowNotifSection(!showNotifSection)}
            className="px-3 py-2 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-800 text-xs font-bold cursor-pointer"
          >
            {t('simplifyEvaluation.grading.notificationsBtn', { count: notifications.length })}
          </button>
        </div>
      </div>

      {toast && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
          ✅ {toast}
        </div>
      )}

      {/* Honest Notification Dispatch Drawer */}
      {showNotifSection && (
        <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-extrabold text-slate-900">
                {t('simplifyEvaluation.grading.notifCenterTitle')}
              </h4>
              <p className="text-xs text-slate-600">
                {t('simplifyEvaluation.grading.notifStatusEmail')}{' '}
                <strong className={notifAvailability?.emailConfigured ? 'text-emerald-700' : 'text-amber-700'}>
                  {notifAvailability?.emailProviderName || t('simplifyEvaluation.grading.notConfigured')}
                </strong>{' '}
                • {t('simplifyEvaluation.grading.notifStatusWhatsapp')}{' '}
                <strong className={notifAvailability?.whatsappConfigured ? 'text-emerald-700' : 'text-amber-700'}>
                  {notifAvailability?.whatsappProviderName || t('simplifyEvaluation.grading.notConfigured')}
                </strong>
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={async () => {
                  const res = await evaluationApi.sendNotifications(evaluationId, {
                    channels: ['email'],
                  });
                  setNotifications((prev) => [...res.results, ...prev]);
                  setToast(t('simplifyEvaluation.grading.sendEmailToast', { count: res.dispatchedCount }));
                }}
                className="px-3 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 cursor-pointer"
              >
                {t('simplifyEvaluation.grading.sendEmailBtn')}
              </button>
              <button
                type="button"
                onClick={async () => {
                  const res = await evaluationApi.sendNotifications(evaluationId, {
                    channels: ['whatsapp'],
                  });
                  setNotifications((prev) => [...res.results, ...prev]);
                  setToast(t('simplifyEvaluation.grading.sendWhatsappToast', { count: res.dispatchedCount }));
                }}
                className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
              >
                {t('simplifyEvaluation.grading.sendWhatsappBtn')}
              </button>
            </div>
          </div>

          {notifications.length > 0 && (
            <div className="max-h-44 overflow-y-auto bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 text-xs">
              {notifications.map((n) => (
                <div key={n.id} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {n.channel === 'email' ? '📧' : '💬'} <strong>{n.recipient}</strong> —{' '}
                    {n.providerName}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full font-bold ${
                      n.status === 'sent'
                        ? 'bg-emerald-100 text-emerald-800'
                        : n.status === 'unconfigured'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-rose-100 text-rose-800'
                    }`}
                  >
                    {n.status} {n.errorMessage ? `(${n.errorMessage})` : ''}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left List of Copies */}
        <div className="lg:col-span-5 space-y-3">
          <div className="flex flex-wrap gap-2 bg-white p-3 rounded-2xl border border-slate-200">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('simplifyEvaluation.grading.searchPlaceholder')}
              className="flex-1 min-w-[140px] px-3 py-1.5 text-xs rounded-xl border border-slate-300"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="px-2.5 py-1.5 text-xs rounded-xl border border-slate-300 bg-slate-50"
            >
              <option value="all">{t('simplifyEvaluation.grading.filterAll', { count: copies.length })}</option>
              <option value="pending">{t('simplifyEvaluation.grading.filterPending')}</option>
              <option value="validated">{t('simplifyEvaluation.grading.filterValidated')}</option>
            </select>
          </div>

          {loading ? (
            <p className="text-xs text-slate-500 p-4">{t('simplifyEvaluation.grading.loadingCopies')}</p>
          ) : filteredCopies.length === 0 ? (
            <div className="p-6 rounded-2xl border border-dashed border-slate-300 bg-white text-center text-xs text-slate-500">
              {t('simplifyEvaluation.grading.noCopies')}
            </div>
          ) : (
            <div className="space-y-2 max-h-[65vh] overflow-y-auto">
              {filteredCopies.map((c) => {
                const isSelected = selectedDetail?.copy.attemptId === c.attemptId;
                return (
                  <button
                    key={c.attemptId}
                    type="button"
                    onClick={() => openCopyDetail(c.attemptId)}
                    className={`w-full text-left p-3.5 rounded-2xl border transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-blue-500 bg-blue-50/70'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-extrabold text-slate-900">
                        {c.lastName} {c.firstName}
                      </span>
                      <span className="text-sm font-extrabold text-blue-700 tabular-nums">
                        {c.scaledScore}/{c.maxScore}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mt-1 text-xs text-slate-500">
                      <span>
                        {c.matricule ? `${c.matricule} • ` : ''}
                        {c.classGroup || t('simplifyEvaluation.grading.noClass')} • {c.versionCode}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full font-bold ${
                          c.gradingStatus === 'validated'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {c.gradingStatus === 'validated'
                          ? c.isPublishedToCandidate
                            ? t('simplifyEvaluation.grading.badgePublished')
                            : t('simplifyEvaluation.grading.badgeValidated')
                          : t('simplifyEvaluation.grading.badgePending')}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Copy Detail & Grading */}
        <div className="lg:col-span-7">
          {!selectedDetail ? (
            <div className="p-10 rounded-2xl border border-dashed border-slate-300 bg-white text-center text-sm text-slate-500">
              {t('simplifyEvaluation.grading.emptySelectionHint')}
            </div>
          ) : (
            <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
                <div>
                  <h4 className="text-base font-extrabold text-slate-900">
                    {selectedDetail.copy.lastName} {selectedDetail.copy.firstName}
                  </h4>
                  <p className="text-xs text-slate-500 tabular-nums">
                    {t('simplifyEvaluation.grading.versionScoreMeta', { version: selectedDetail.copy.versionCode })}{' '}
                    <strong>
                      {selectedDetail.copy.scaledScore} / {selectedDetail.copy.maxScore}
                    </strong>{' '}
                    ({selectedDetail.copy.mention})
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      downloadAuthorizedFile(
                        `/api/evaluations/${encodeURIComponent(evaluationId)}/copies/${encodeURIComponent(selectedDetail.copy.attemptId)}/export/pdf`,
                        `copie-${selectedDetail.copy.lastName}.pdf`
                      )
                    }
                    className="px-3 py-1.5 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-bold cursor-pointer"
                  >
                    {t('simplifyEvaluation.grading.copyPdfBtn')}
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(busyMsg)}
                    onClick={() => handleValidateCopy(true)}
                    className="px-3.5 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-extrabold hover:bg-emerald-700 cursor-pointer"
                  >
                    {t('simplifyEvaluation.grading.validatePublishBtn')}
                  </button>
                </div>
              </div>

              {selectedDetail.questions.map((q, idx) => {
                const ans = selectedDetail.answers.find((a) => a.questionId === q.id);
                const input = gradeInputs[q.id] || { points: '0', comment: '' };
                return (
                  <div
                    key={q.id}
                    className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
                  >
                    <QuestionStructurePreview
                      question={q}
                      index={idx}
                      mode="review"
                      answer={ans?.answerPayload}
                      showCorrectMarkers
                    />
                    {ans?.answerPayload?.attachment?.dataUrl && (
                      <a
                        href={ans.answerPayload.attachment.dataUrl}
                        download={ans.answerPayload.attachment.filename}
                        className="inline-block px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-bold"
                      >
                        {t('simplifyEvaluation.grading.downloadAttachment', { name: ans.answerPayload.attachment.filename })}
                      </a>
                    )}
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200">
                      <label className="text-xs font-bold text-slate-700">{t('simplifyEvaluation.grading.scoreInputLabel', { max: q.points })}</label>
                      <input
                        type="number"
                        min={0}
                        max={q.points}
                        step={0.25}
                        value={input.points}
                        onChange={(e) =>
                          setGradeInputs((prev) => ({
                            ...prev,
                            [q.id]: { ...input, points: e.target.value },
                          }))
                        }
                        className="w-20 px-2.5 py-1.5 text-xs font-bold tabular-nums rounded-lg border border-slate-300 bg-white"
                      />
                      <input
                        type="text"
                        value={input.comment}
                        onChange={(e) =>
                          setGradeInputs((prev) => ({
                            ...prev,
                            [q.id]: { ...input, comment: e.target.value },
                          }))
                        }
                        placeholder={t('simplifyEvaluation.grading.commentPlaceholder')}
                        className="flex-1 min-w-[180px] px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveQuestionGrade(q.id)}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 cursor-pointer"
                      >
                        {t('simplifyEvaluation.grading.saveGradeBtn')}
                      </button>
                    </div>
                  </div>
                );
              })}

              {/* Global Feedback */}
              <div className="space-y-2 pt-2 border-t border-slate-200">
                <label className="block text-xs font-bold text-slate-700">
                  {t('simplifyEvaluation.grading.globalFeedbackLabel')}
                </label>
                <textarea
                  rows={2}
                  value={globalFeedback}
                  onChange={(e) => setGlobalFeedback(e.target.value)}
                  placeholder={t('simplifyEvaluation.grading.globalFeedbackPlaceholder')}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
                />
              </div>

              {/* Audit Log Trail */}
              {selectedDetail.auditLogs.length > 0 && (
                <div className="pt-2 border-t border-slate-200 space-y-1.5">
                  <h5 className="text-xs font-extrabold text-slate-700">
                    {t('simplifyEvaluation.grading.auditLogTitle')}
                  </h5>
                  <div className="max-h-32 overflow-y-auto space-y-1 text-[11px] text-slate-600">
                    {selectedDetail.auditLogs.map((log) => (
                      <div key={log.id} className="bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200">
                        <strong>{log.action}</strong> • {log.actorEmail || t('simplifyEvaluation.grading.systemActor')} •{' '}
                        {new Date(log.createdAt).toLocaleString(i18n.language || 'fr')}
                        {log.reason ? ` — ${log.reason}` : ''}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
