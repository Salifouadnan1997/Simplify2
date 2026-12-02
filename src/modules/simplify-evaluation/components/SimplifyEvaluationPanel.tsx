import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { EvaluationStatus, EvaluationSummary } from '../types/evaluationTypes';
import { evaluationApi } from '../services/evaluationApi';
import { EVALUATION_STATUS_LABELS } from '../utils/evaluationConstants';
import { EvaluationCreatorModal } from './EvaluationCreatorModal';
import { EvaluationEditor } from './EvaluationEditor';
import { EvaluationGradingPanel } from './EvaluationGradingPanel';
import { EvaluationStatsPanel } from './EvaluationStatsPanel';
import { ExamTemplateLibraryPanel } from './ExamTemplateLibraryPanel';
import { QuestionBankPanel } from './QuestionBankPanel';

interface SimplifyEvaluationPanelProps {
  currentUser?: any;
  onRequireAuth?: () => void;
  onClose?: () => void;
}

type HubSection = 'dashboard' | 'templates' | 'bank';
type SubView =
  | { type: 'list' }
  | { type: 'editor'; id: string }
  | { type: 'grading'; id: string; title: string }
  | { type: 'stats'; id: string; title: string; maxScore: number };

export const SimplifyEvaluationPanel: React.FC<SimplifyEvaluationPanelProps> = ({
  currentUser,
  onRequireAuth,
  onClose,
}) => {
  const { t } = useTranslation();
  const [hubSection, setHubSection] = useState<HubSection>('dashboard');
  const [subView, setSubView] = useState<SubView>({ type: 'list' });
  const [evaluations, setEvaluations] = useState<EvaluationSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'all' | EvaluationStatus>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [showCreator, setShowCreator] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<{ text: string; isError?: boolean } | null>(null);

  const handleNotify = (text: string, isError = false) => {
    setToastMsg({ text, isError });
    setTimeout(() => {
      setToastMsg((prev) => (prev?.text === text ? null : prev));
    }, 3800);
  };

  const loadEvaluations = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await evaluationApi.listEvaluations();
      setEvaluations(res.evaluations || []);
    } catch (e: any) {
      if (e?.status === 401 && onRequireAuth) {
        setErrorMsg(t('simplifyEvaluation.hub.authRequiredError'));
      } else {
        setErrorMsg(e?.message || t('simplifyEvaluation.hub.loadError'));
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (subView.type === 'list' && hubSection === 'dashboard') {
      loadEvaluations();
    }
  }, [subView.type, hubSection]);

  if (!currentUser && onRequireAuth) {
    return (
      <div className="p-8 rounded-2xl bg-white border border-slate-200 text-center space-y-4 max-w-lg mx-auto my-8">
        <div className="text-4xl">🎓</div>
        <h2 className="text-xl font-extrabold text-slate-900">{t('simplifyEvaluation.brandTitle')}</h2>
        <p className="text-sm text-slate-600">
          {t('simplifyEvaluation.hub.authPrompt')}
        </p>
        <button
          type="button"
          onClick={onRequireAuth}
          className="px-5 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-bold hover:bg-blue-700 cursor-pointer"
        >
          {t('simplifyEvaluation.hub.signInBtn')}
        </button>
      </div>
    );
  }

  if (subView.type === 'editor') {
    return (
      <div className="w-full max-w-6xl mx-auto p-3 sm:p-5">
        <EvaluationEditor
          evaluationId={subView.id}
          onBack={() => setSubView({ type: 'list' })}
          onOpenGrading={(id) => {
            const ev = evaluations.find((e) => e.id === id);
            setSubView({ type: 'grading', id, title: ev?.title || t('simplifyEvaluation.defaultEvalTitle') });
          }}
          onOpenStats={(id) => {
            const ev = evaluations.find((e) => e.id === id);
            setSubView({
              type: 'stats',
              id,
              title: ev?.title || t('simplifyEvaluation.defaultEvalTitle'),
              maxScore: ev?.maxScore || 20,
            });
          }}
        />
      </div>
    );
  }

  if (subView.type === 'grading') {
    return (
      <div className="w-full max-w-6xl mx-auto p-3 sm:p-5">
        <EvaluationGradingPanel
          evaluationId={subView.id}
          evaluationTitle={subView.title}
          onBack={() => setSubView({ type: 'list' })}
        />
      </div>
    );
  }

  if (subView.type === 'stats') {
    return (
      <div className="w-full max-w-6xl mx-auto p-3 sm:p-5">
        <EvaluationStatsPanel
          evaluationId={subView.id}
          evaluationTitle={subView.title}
          maxScore={subView.maxScore}
          onBack={() => setSubView({ type: 'list' })}
        />
      </div>
    );
  }

  const filtered = evaluations.filter((ev) => {
    if (statusFilter !== 'all' && ev.status !== statusFilter) return false;
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase();
      const hay = `${ev.title} ${ev.subject} ${ev.classGroup}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const totalCopies = evaluations.reduce((s, e) => s + (e.metrics?.submittedCount || 0), 0);
  const totalPendingManual = evaluations.reduce(
    (s, e) => s + (e.metrics?.pendingManualGradingCount || 0),
    0
  );
  const openCount = evaluations.filter((e) => e.status === 'open').length;

  return (
    <div className="w-full max-w-6xl mx-auto p-3 sm:p-5 space-y-5">
      {/* Header Banner */}
      <div className="p-5 sm:p-6 rounded-2xl bg-slate-900 text-white flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <span className="text-2xl">🎓</span>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
              {t('simplifyEvaluation.brandTitle')}
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-slate-300">
            {t('simplifyEvaluation.hub.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold cursor-pointer"
            >
              {t('simplifyEvaluation.hub.backToTools')}
            </button>
          )}
          <button
            type="button"
            onClick={() => setHubSection('dashboard')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
              hubSection === 'dashboard'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-white/15 hover:bg-white/25 text-white'
            }`}
          >
            {t('simplifyEvaluation.hub.navDashboard')}
          </button>
          <button
            type="button"
            onClick={() => setHubSection('templates')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
              hubSection === 'templates'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-white/15 hover:bg-white/25 text-white'
            }`}
          >
            {t('simplifyEvaluation.hub.navTemplates')}
          </button>
          <button
            type="button"
            onClick={() => setHubSection('bank')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
              hubSection === 'bank'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-white/15 hover:bg-white/25 text-white'
            }`}
          >
            {t('simplifyEvaluation.hub.navBank')}
          </button>
          <button
            type="button"
            onClick={() => setShowCreator(true)}
            className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs sm:text-sm font-extrabold shadow-sm cursor-pointer"
          >
            {t('simplifyEvaluation.hub.newEvalBtn')}
          </button>
        </div>
      </div>

      {toastMsg && (
        <div
          className={`px-4 py-2.5 rounded-xl border text-xs font-semibold ${
            toastMsg.isError
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          {toastMsg.text}
        </div>
      )}

      {hubSection === 'templates' ? (
        <ExamTemplateLibraryPanel
          onEvaluationCreatedFromTemplate={(created) => {
            setSubView({ type: 'editor', id: created.evaluation.id });
          }}
          onNotify={handleNotify}
        />
      ) : hubSection === 'bank' ? (
        <QuestionBankPanel />
      ) : (
        <>
          {/* KPI Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-4 rounded-2xl bg-white border border-slate-200">
              <div className="text-xs font-semibold text-slate-500">{t('simplifyEvaluation.hub.kpiCreated')}</div>
              <div className="text-2xl font-extrabold text-slate-900 tabular-nums mt-1">
                {evaluations.length}
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-white border border-slate-200">
              <div className="text-xs font-semibold text-slate-500">{t('simplifyEvaluation.hub.kpiOpen')}</div>
              <div className="text-2xl font-extrabold text-emerald-700 tabular-nums mt-1">
                {openCount}
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-white border border-slate-200">
              <div className="text-xs font-semibold text-slate-500">{t('simplifyEvaluation.hub.kpiSubmitted')}</div>
              <div className="text-2xl font-extrabold text-blue-700 tabular-nums mt-1">
                {totalCopies}
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-white border border-slate-200">
              <div className="text-xs font-semibold text-slate-500">{t('simplifyEvaluation.hub.kpiManual')}</div>
              <div className="text-2xl font-extrabold text-amber-700 tabular-nums mt-1">
                {totalPendingManual}
              </div>
            </div>
          </div>

          {/* Search & Status Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3 rounded-2xl border border-slate-200">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', label: t('simplifyEvaluation.hub.filterAll') },
                  { id: 'draft', label: t('simplifyEvaluation.hub.filterDraft') },
                  { id: 'scheduled', label: t('simplifyEvaluation.hub.filterScheduled') },
                  { id: 'open', label: t('simplifyEvaluation.hub.filterOpen') },
                  { id: 'closed', label: t('simplifyEvaluation.hub.filterClosed') },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                    statusFilter === tab.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={t('simplifyEvaluation.hub.searchPlaceholder')}
              className="w-full sm:w-64 px-3 py-1.5 text-xs rounded-xl border border-slate-300"
            />
          </div>

          {errorMsg && (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
              ⚠️ {errorMsg}
            </div>
          )}

          {loading ? (
            <div className="p-8 text-center text-sm text-slate-500">
              {t('simplifyEvaluation.hub.loading')}
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-10 rounded-2xl border border-dashed border-slate-300 bg-white text-center space-y-3">
              <div className="text-3xl">📋</div>
              <h3 className="text-base font-extrabold text-slate-900">
                {t('simplifyEvaluation.hub.emptyTitle')}
              </h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {t('simplifyEvaluation.hub.emptyDesc')}
              </p>
              <button
                type="button"
                onClick={() => setShowCreator(true)}
                className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 cursor-pointer"
              >
                {t('simplifyEvaluation.hub.createFirstBtn')}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filtered.map((ev) => {
                const st = EVALUATION_STATUS_LABELS[ev.status];
                const m = ev.metrics;
                return (
                  <div
                    key={ev.id}
                    className="p-4 sm:p-5 rounded-2xl bg-white border border-slate-200 flex flex-col justify-between gap-4 hover:border-slate-300 transition-colors"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-base font-extrabold text-slate-900 truncate">
                            {ev.title}
                          </h3>
                          <p className="text-xs text-slate-500">
                            {ev.subject || t('simplifyEvaluation.hub.generalSubject')}
                            {ev.classGroup ? ` • ${ev.classGroup}` : ''} • {ev.questionCount || 0} {t('simplifyEvaluation.hub.questionsAbbr')} •{' '}
                            {ev.durationMinutes} min
                          </p>
                        </div>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border shrink-0 ${st.badgeClass}`}
                        >
                          {st.emoji} {t(`simplifyEvaluation.statuses.${ev.status}`, { defaultValue: st.label })}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-2 pt-2 text-center bg-slate-50 p-2.5 rounded-xl border border-slate-100 tabular-nums">
                        <div>
                          <div className="text-[11px] text-slate-500">{t('simplifyEvaluation.hub.metricCopies')}</div>
                          <div className="text-sm font-extrabold text-slate-900">
                            {m?.submittedCount || 0}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500">{t('simplifyEvaluation.hub.metricAverage')}</div>
                          <div className="text-sm font-extrabold text-blue-700">
                            {m?.averageScore !== null && m?.averageScore !== undefined
                              ? `${m.averageScore}/${ev.maxScore}`
                              : '—'}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500">{t('simplifyEvaluation.hub.metricPassRate')}</div>
                          <div className="text-sm font-extrabold text-emerald-700">
                            {m?.passRate !== null && m?.passRate !== undefined
                              ? `${m.passRate}%`
                              : '—'}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSubView({ type: 'editor', id: ev.id })}
                          className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 cursor-pointer"
                        >
                          {t('simplifyEvaluation.hub.editBtn')}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setSubView({ type: 'grading', id: ev.id, title: ev.title })
                          }
                          className="px-3 py-1.5 rounded-xl bg-blue-50 text-blue-800 border border-blue-200 text-xs font-bold hover:bg-blue-100 cursor-pointer"
                        >
                          {t('simplifyEvaluation.hub.copiesBtn', { count: m?.submittedCount || 0 })}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setSubView({
                              type: 'stats',
                              id: ev.id,
                              title: ev.title,
                              maxScore: ev.maxScore,
                            })
                          }
                          className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold hover:bg-slate-200 cursor-pointer"
                        >
                          {t('simplifyEvaluation.hub.statsBtn')}
                        </button>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          title={t('simplifyEvaluation.hub.printTitle')}
                          onClick={() => evaluationApi.downloadPrintableExamSubjectPdf(ev.id)}
                          className="px-2 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs hover:bg-slate-100 cursor-pointer"
                        >
                          🖨️
                        </button>
                        <button
                          type="button"
                          title={t('simplifyEvaluation.hub.duplicateTitle')}
                          onClick={async () => {
                            await evaluationApi.duplicateEvaluation(ev.id);
                            loadEvaluations();
                          }}
                          className="px-2 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs hover:bg-slate-100 cursor-pointer"
                        >
                          📄
                        </button>
                        {confirmDeleteId === ev.id ? (
                          <button
                            type="button"
                            onClick={async () => {
                              await evaluationApi.deleteEvaluation(ev.id);
                              setConfirmDeleteId(null);
                              loadEvaluations();
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold cursor-pointer"
                          >
                            {t('simplifyEvaluation.hub.confirmDelete')}
                          </button>
                        ) : (
                          <button
                            type="button"
                            title={t('simplifyEvaluation.hub.deleteTitle')}
                            onClick={() => setConfirmDeleteId(ev.id)}
                            className="px-2 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs hover:bg-rose-100 cursor-pointer"
                          >
                            🗑️
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {showCreator && (
        <EvaluationCreatorModal
          onClose={() => setShowCreator(false)}
          onCreated={(created) => {
            setShowCreator(false);
            setSubView({ type: 'editor', id: created.evaluation.id });
          }}
        />
      )}
    </div>
  );
};
