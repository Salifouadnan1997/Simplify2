import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  CandidateAnswerPayload,
  EvaluationQuestionItem,
} from '../types/evaluationTypes';
import {
  clearOfflineAttemptDraft,
  downloadPublicFile,
  evaluationApi,
  loadOfflineAttemptDraft,
  saveOfflineAttemptDraft,
} from '../services/evaluationApi';
import { formatCountdownClock } from '../utils/evaluationConstants';
import { QuestionStructurePreview } from './QuestionStructurePreview';

interface PublicEvaluationViewProps {
  publicToken: string;
  onExit?: () => void;
}

export const PublicEvaluationView: React.FC<PublicEvaluationViewProps> = ({
  publicToken,
  onExit,
}) => {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(true);
  const [evalInfo, setEvalInfo] = useState<any>(null);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [nowMs, setNowMs] = useState(Date.now());
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Identification Form
  const [lastName, setLastName] = useState('');
  const [firstName, setFirstName] = useState('');
  const [matricule, setMatricule] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [classGroup, setClassGroup] = useState('');
  const [whatsappOptIn, setWhatsappOptIn] = useState(false);
  const [accessCode, setAccessCode] = useState('');
  const [customFields, setCustomFields] = useState<Record<string, string>>({});
  const [starting, setStarting] = useState(false);

  // Active Composition Session
  const [attemptToken, setAttemptToken] = useState<string | null>(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      return sp.get('result') || sessionStorage.getItem(`simplify_eval_att_${publicToken}`);
    } catch {
      return null;
    }
  });
  const [versionCode, setVersionCode] = useState('V1');
  const [expiresAtMs, setExpiresAtMs] = useState<number | null>(null);
  const [questions, setQuestions] = useState<EvaluationQuestionItem[]>([]);
  const [answers, setAnswers] = useState<Record<string, CandidateAnswerPayload>>({});
  const [flaggedIds, setFlaggedIds] = useState<string[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'offline_queued'>('idle');
  const [triggeredReminders, setTriggeredReminders] = useState<Set<string>>(new Set());
  const [reminderBanner, setReminderBanner] = useState<string | null>(null);
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Result / Provisional state
  const [resultView, setResultView] = useState<any>(null);

  const answersRef = useRef(answers);
  answersRef.current = answers;
  const flaggedRef = useRef(flaggedIds);
  flaggedRef.current = flaggedIds;
  const saveTimerRef = useRef<any>(null);

  const loadPublicInfo = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await evaluationApi.getPublicEvaluation(publicToken);
      const info = res.evaluation;
      setEvalInfo(info);
      if (info?.serverNowMs) {
        setClockOffsetMs(info.serverNowMs - Date.now());
      }

      // Check if user opened a direct result link (?result=token)
      const sp = new URLSearchParams(window.location.search);
      const directResultToken = sp.get('result');
      if (directResultToken) {
        const resData = await evaluationApi.getAttemptResult(directResultToken);
        if (resData.submitted) {
          setResultView(resData);
          setAttemptToken(directResultToken);
        }
      }
    } catch (e: any) {
      setErrorMsg(e?.message || t('simplifyEvaluation.publicView.notFoundError'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPublicInfo();
  }, [publicToken]);

  // Global 1-second server-aligned clock
  useEffect(() => {
    const iv = setInterval(() => {
      setNowMs(Date.now() + clockOffsetMs);
    }, 1000);
    return () => clearInterval(iv);
  }, [clockOffsetMs]);

  // Online / offline listeners + automatic reconnect sync
  useEffect(() => {
    const onOnline = async () => {
      setIsOnline(true);
      if (attemptToken && questions.length > 0 && !resultView) {
        const offlineDraft = loadOfflineAttemptDraft(attemptToken);
        const payloadAnswers = offlineDraft?.answers || answersRef.current;
        try {
          const res = await evaluationApi.saveAttemptProgress(attemptToken, {
            answers: payloadAnswers,
            flaggedQuestionIds: offlineDraft?.flaggedQuestionIds || flaggedRef.current,
            offlineSync: true,
          });
          if (res.saved) {
            clearOfflineAttemptDraft(attemptToken);
            setSaveState('saved');
          }
        } catch (err: any) {
          if (err?.payload?.expired) {
            // Server already locked attempt at expiry; refresh result screen
            const r = await evaluationApi.getAttemptResult(attemptToken).catch(() => null);
            if (r) setResultView(r);
          }
        }
      }
    };
    const onOffline = () => setIsOnline(false);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [attemptToken, questions.length, resultView]);

  // Pre-open automatic transition once scheduledStartAtMs is reached
  useEffect(() => {
    if (
      evalInfo?.gateState === 'before_open' &&
      evalInfo?.scheduledStartAtMs &&
      nowMs >= evalInfo.scheduledStartAtMs
    ) {
      loadPublicInfo();
    }
  }, [nowMs, evalInfo?.gateState, evalInfo?.scheduledStartAtMs]);

  // Composition remaining time, reminders (30m, 15m, 5m, 1m) & auto-submit at 00:00
  useEffect(() => {
    if (!expiresAtMs || !attemptToken || questions.length === 0 || resultView) return;
    const remSec = Math.floor((expiresAtMs - nowMs) / 1000);

    const checkpoints = [
      { key: '30m', sec: 1800, msg: t('simplifyEvaluation.publicView.rem30m') },
      { key: '15m', sec: 900, msg: t('simplifyEvaluation.publicView.rem15m') },
      { key: '5m', sec: 300, msg: t('simplifyEvaluation.publicView.rem5m') },
      { key: '1m', sec: 60, msg: t('simplifyEvaluation.publicView.rem1m') },
    ];

    for (const cp of checkpoints) {
      if (remSec <= cp.sec && remSec > cp.sec - 15 && !triggeredReminders.has(cp.key)) {
        setTriggeredReminders((prev) => new Set(prev).add(cp.key));
        setReminderBanner(cp.msg);
      }
    }

    if (remSec <= 0 && !submitting) {
      handleSubmit(true);
    }
  }, [nowMs, expiresAtMs, attemptToken, questions.length, resultView, submitting]);

  const scheduleAutoSave = (
    nextAnswers: Record<string, CandidateAnswerPayload>,
    nextFlagged: string[]
  ) => {
    if (!attemptToken) return;
    saveOfflineAttemptDraft(attemptToken, {
      answers: nextAnswers,
      flaggedQuestionIds: nextFlagged,
      updatedAtMs: Date.now(),
    });

    if (!navigator.onLine) {
      setSaveState('offline_queued');
      return;
    }

    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    setSaveState('saving');
    saveTimerRef.current = setTimeout(async () => {
      try {
        const res = await evaluationApi.saveAttemptProgress(attemptToken, {
          answers: nextAnswers,
          flaggedQuestionIds: nextFlagged,
        });
        if (res.saved) {
          clearOfflineAttemptDraft(attemptToken);
          setSaveState('saved');
        }
      } catch (e: any) {
        if (e?.payload?.expired) {
          const r = await evaluationApi.getAttemptResult(attemptToken).catch(() => null);
          if (r) setResultView(r);
        } else {
          setSaveState('offline_queued');
        }
      }
    }, 1200);
  };

  const handleStartExam = async (e: React.FormEvent) => {
    e.preventDefault();
    setStarting(true);
    setErrorMsg(null);
    try {
      const data = await evaluationApi.startCandidateAttempt(publicToken, {
        lastName,
        firstName,
        matricule,
        email,
        phone,
        classGroup,
        whatsappOptIn,
        accessCode,
        customFields,
      });
      setAttemptToken(data.attemptToken);
      try {
        sessionStorage.setItem(`simplify_eval_att_${publicToken}`, data.attemptToken);
      } catch {}
      if (data.serverNowMs) setClockOffsetMs(data.serverNowMs - Date.now());
      setExpiresAtMs(data.expiresAtMs);
      setVersionCode(data.versionCode || 'V1');
      setQuestions(data.questions || []);

      // Merge server saved answers with any local offline draft
      const offline = loadOfflineAttemptDraft(data.attemptToken);
      setAnswers({ ...(data.savedAnswers || {}), ...(offline?.answers || {}) });
      setFlaggedIds(offline?.flaggedQuestionIds || data.flaggedQuestionIds || []);
    } catch (e: any) {
      setErrorMsg(e?.message || t('simplifyEvaluation.publicView.startError'));
    } finally {
      setStarting(false);
    }
  };

  const handleSubmit = async (auto = false) => {
    if (!attemptToken || submitting) return;
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    setSubmitting(true);
    setShowSubmitConfirm(false);
    try {
      const res = await evaluationApi.submitAttempt(attemptToken, answersRef.current);
      clearOfflineAttemptDraft(attemptToken);
      setResultView(res);
    } catch (e: any) {
      if (auto) {
        const r = await evaluationApi.getAttemptResult(attemptToken).catch(() => null);
        if (r) setResultView(r);
      } else {
        setErrorMsg(e?.message || t('simplifyEvaluation.publicView.submitError'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const isQuestionAnswered = (q: EvaluationQuestionItem) => {
    const a = answers[q.id];
    if (!a) return false;
    if (a.selectedChoiceId) return true;
    if (a.selectedChoiceIds && a.selectedChoiceIds.length > 0) return true;
    if (typeof a.booleanValue === 'boolean') return true;
    if (a.textAnswer?.trim()) return true;
    if (a.numericAnswer?.trim()) return true;
    if (a.blankAnswers && Object.values(a.blankAnswers).some((v) => v?.trim())) return true;
    if (a.matchingPairs && Object.values(a.matchingPairs).some((v) => v?.trim())) return true;
    if (a.orderedItemIds && a.orderedItemIds.length > 0) return true;
    if (a.zoneAnswers && Object.values(a.zoneAnswers).some((v) => v?.trim())) return true;
    if (a.tableAnswers && Object.values(a.tableAnswers).some((v) => v?.trim())) return true;
    if (a.attachment?.filename) return true;
    return false;
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 text-sm text-slate-600">
        {t('simplifyEvaluation.publicView.loading')}
      </div>
    );
  }

  if (errorMsg && !evalInfo) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full p-6 rounded-2xl bg-white border border-slate-200 text-center space-y-3">
          <div className="text-3xl">⚠️</div>
          <h2 className="text-lg font-extrabold text-slate-900">{t('simplifyEvaluation.publicView.accessUnavailableTitle')}</h2>
          <p className="text-sm text-slate-600">{errorMsg}</p>
          {onExit && (
            <button
              type="button"
              onClick={onExit}
              className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
            >
              {t('simplifyEvaluation.publicView.backToSimplifyBtn')}
            </button>
          )}
        </div>
      </div>
    );
  }

  // RESULT / PROVISIONAL CONFIRMATION SCREEN
  if (resultView) {
    return (
      <div className="min-h-screen bg-slate-50 p-4 sm:p-8">
        <div className="max-w-3xl mx-auto space-y-5">
          <div className="p-6 rounded-2xl bg-white border border-slate-200 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-xs font-bold text-blue-700 uppercase tracking-wider">
                  🎓 {t('simplifyEvaluation.brandTitle')}
                </span>
                <h1 className="text-xl font-extrabold text-slate-900">
                  {resultView.evaluationTitle || evalInfo?.title}
                </h1>
              </div>
              <span className="px-3 py-1 rounded-full bg-slate-100 text-xs font-bold text-slate-700">
                {resultView.candidate?.lastName} {resultView.candidate?.firstName}
              </span>
            </div>

            {!resultView.published ? (
              <div className="p-5 rounded-2xl bg-amber-50 border border-amber-200 space-y-2">
                <div className="text-base font-extrabold text-amber-900">
                  {t('simplifyEvaluation.publicView.copySubmittedTitle')}
                </div>
                <p className="text-sm text-amber-800 leading-relaxed">{resultView.message}</p>
                <p className="text-xs text-amber-700">
                  {t('simplifyEvaluation.publicView.refreshHint')}
                </p>
                <button
                  type="button"
                  onClick={async () => {
                    if (!attemptToken) return;
                    const refreshed = await evaluationApi.getAttemptResult(attemptToken);
                    setResultView(refreshed);
                  }}
                  className="mt-2 px-4 py-2 rounded-xl bg-amber-600 text-white text-xs font-bold hover:bg-amber-700 cursor-pointer"
                >
                  {t('simplifyEvaluation.publicView.checkResultsBtn')}
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div
                  className={`p-5 rounded-2xl border flex flex-wrap items-center justify-between gap-4 ${
                    resultView.result.passed
                      ? 'bg-emerald-50 border-emerald-200'
                      : 'bg-rose-50 border-rose-200'
                  }`}
                >
                  <div>
                    <div className="text-xs font-bold uppercase text-slate-600">{t('simplifyEvaluation.publicView.finalScoreLabel')}</div>
                    <div className="text-3xl font-extrabold text-slate-900 tabular-nums">
                      {resultView.result.scaledScore} / {resultView.result.maxScore}
                    </div>
                    <div className="text-xs font-semibold text-slate-700 mt-1">
                      {resultView.result.percentage}% • {t('simplifyEvaluation.publicView.mentionPrefix')}{' '}
                      <strong>{resultView.result.mention}</strong> •{' '}
                      <strong>{resultView.result.passed ? t('simplifyEvaluation.publicView.passedBadge') : t('simplifyEvaluation.publicView.failedBadge')}</strong>
                    </div>
                  </div>
                  {attemptToken && (
                    <button
                      type="button"
                      onClick={() =>
                        downloadPublicFile(
                          `/api/public/evaluations/attempts/${encodeURIComponent(attemptToken)}/pdf`,
                          'releve-notes.pdf'
                        )
                      }
                      className="px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 cursor-pointer"
                    >
                      {t('simplifyEvaluation.publicView.downloadTranscriptBtn')}
                    </button>
                  )}
                </div>

                {resultView.result.teacherGlobalFeedback && (
                  <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 text-sm text-blue-950">
                    <strong>{t('simplifyEvaluation.publicView.teacherFeedbackPrefix')}</strong> {resultView.result.teacherGlobalFeedback}
                  </div>
                )}

                <div className="space-y-2.5">
                  <h3 className="text-sm font-extrabold text-slate-900">{t('simplifyEvaluation.publicView.questionDetailTitle')}</h3>
                  {(resultView.questionBreakdown || []).map((qb: any, idx: number) => (
                    <div
                      key={qb.questionId}
                      className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-900">
                          Q{idx + 1}. {String(qb.prompt || '').replace(/^\[[^\]]+\]\s*/, '')}
                        </span>
                        <span className="font-extrabold text-blue-700 tabular-nums shrink-0">
                          {qb.awardedPoints} / {qb.points} {t('simplifyEvaluation.bank.pointUnit')}
                        </span>
                      </div>
                      {qb.teacherComment && (
                        <p className="text-indigo-800 font-medium">💬 {qb.teacherComment}</p>
                      )}
                      {resultView.showCorrectAnswers && qb.correctSummary && (
                        <p className="text-emerald-800">{t('simplifyEvaluation.publicView.expectedAnswerPrefix')} {qb.correctSummary}</p>
                      )}
                      {resultView.showCorrectAnswers && qb.explanation && (
                        <p className="text-slate-600 italic">💡 {qb.explanation}</p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // PRE-OPEN OR CLOSED GATE
  if (questions.length === 0 && evalInfo && evalInfo.gateState !== 'open') {
    const remainingToStartSec = evalInfo.scheduledStartAtMs
      ? Math.max(0, Math.floor((evalInfo.scheduledStartAtMs - nowMs) / 1000))
      : 0;

    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-lg w-full p-6 sm:p-8 rounded-2xl bg-white border border-slate-200 text-center space-y-4 shadow-xs">
          <div className="text-4xl">
            {evalInfo.gateState === 'before_open' ? '🕒' : '🔒'}
          </div>
          <h1 className="text-xl font-extrabold text-slate-900">{evalInfo.title}</h1>
          {evalInfo.subject && (
            <p className="text-xs font-semibold text-slate-500">
              {evalInfo.subject} {evalInfo.classGroup ? `• ${evalInfo.classGroup}` : ''}
            </p>
          )}
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-sm font-bold text-amber-900 leading-relaxed">
            {evalInfo.gateMessage}
          </div>
          {evalInfo.gateState === 'before_open' && remainingToStartSec > 0 && (
            <div className="space-y-1">
              <div className="text-xs font-semibold text-slate-500">
                {t('simplifyEvaluation.publicView.autoOpenCountdown')}
              </div>
              <div className="text-3xl font-extrabold text-slate-900 tabular-nums">
                {formatCountdownClock(remainingToStartSec)}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // IDENTIFICATION & ACCESS CODE FORM
  if (questions.length === 0 && evalInfo) {
    const cfg = evalInfo.candidateFieldsConfig || {};
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <form
          onSubmit={handleStartExam}
          className="max-w-xl w-full p-6 sm:p-8 rounded-2xl bg-white border border-slate-200 space-y-5 shadow-xs"
        >
          <div className="space-y-1 border-b border-slate-100 pb-4">
            <span className="text-xs font-bold text-blue-700">🎓 {t('simplifyEvaluation.brandTitle')}</span>
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">{evalInfo.title}</h1>
            {evalInfo.description && (
              <p className="text-sm text-slate-600">{evalInfo.description}</p>
            )}
            <div className="flex flex-wrap gap-2 pt-2 text-xs font-semibold text-slate-600 tabular-nums">
              <span className="px-2.5 py-1 rounded-lg bg-slate-100">
                {t('simplifyEvaluation.publicView.durationBadge', { min: evalInfo.durationMinutes })}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-slate-100">
                {t('simplifyEvaluation.publicView.questionCountBadge', { count: evalInfo.questionCount })}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-slate-100">
                {t('simplifyEvaluation.publicView.scaleBadge', { max: evalInfo.maxScore })}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">{t('simplifyEvaluation.publicView.lastNameLabel')}</label>
              <input
                type="text"
                required
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">{t('simplifyEvaluation.publicView.firstNameLabel')}</label>
              <input
                type="text"
                required
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300"
              />
            </div>

            {cfg.matricule !== 'disabled' && (
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {t('simplifyEvaluation.publicView.matriculeLabel')} {cfg.matricule === 'required' ? '*' : ''}
                </label>
                <input
                  type="text"
                  required={cfg.matricule === 'required'}
                  value={matricule}
                  onChange={(e) => setMatricule(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300"
                />
              </div>
            )}

            {cfg.classGroup !== 'disabled' && (
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {t('simplifyEvaluation.publicView.classGroupLabel')} {cfg.classGroup === 'required' ? '*' : ''}
                </label>
                <input
                  type="text"
                  required={cfg.classGroup === 'required'}
                  value={classGroup}
                  onChange={(e) => setClassGroup(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300"
                />
              </div>
            )}

            {cfg.email !== 'disabled' && (
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {t('simplifyEvaluation.publicView.emailLabel')} {cfg.email === 'required' ? '*' : ''}
                </label>
                <input
                  type="email"
                  required={cfg.email === 'required'}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300"
                />
              </div>
            )}

            {cfg.phone !== 'disabled' && (
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {t('simplifyEvaluation.publicView.phoneLabel')} {cfg.phone === 'required' ? '*' : ''}
                </label>
                <input
                  type="tel"
                  required={cfg.phone === 'required'}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300"
                />
              </div>
            )}

            {(cfg.customFields || []).map((cf: any) => (
              <div key={cf.id}>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {cf.label} {cf.required ? '*' : ''}
                </label>
                <input
                  type={cf.type === 'number' ? 'number' : 'text'}
                  required={cf.required}
                  value={customFields[cf.id] || ''}
                  onChange={(e) =>
                    setCustomFields((prev) => ({ ...prev, [cf.id]: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300"
                />
              </div>
            ))}

            {evalInfo.accessMode === 'access_code' && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {t('simplifyEvaluation.publicView.accessCodeLabel')}
                </label>
                <input
                  type="password"
                  required
                  value={accessCode}
                  onChange={(e) => setAccessCode(e.target.value)}
                  placeholder={t('simplifyEvaluation.publicView.accessCodePlaceholder')}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300"
                />
              </div>
            )}
          </div>

          {cfg.whatsappOptInEnabled !== false && cfg.phone !== 'disabled' && (
            <label className="flex items-start gap-2 text-xs text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={whatsappOptIn}
                onChange={(e) => setWhatsappOptIn(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                {t('simplifyEvaluation.publicView.whatsappOptInText')}
              </span>
            </label>
          )}

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
              ⚠️ {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={starting}
            className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-extrabold disabled:opacity-50 cursor-pointer"
          >
            {starting ? t('simplifyEvaluation.publicView.startingBtn') : t('simplifyEvaluation.publicView.startBtn')}
          </button>
        </form>
      </div>
    );
  }

  // ACTIVE COMPOSITION VIEW
  const remainingSec = expiresAtMs ? Math.max(0, Math.floor((expiresAtMs - nowMs) / 1000)) : 0;
  const answeredCount = questions.filter((q) => isQuestionAnswered(q)).length;
  const activeQ = questions[activeIndex];
  const isFlagged = activeQ ? flaggedIds.includes(activeQ.id) : false;

  return (
    <div className="min-h-screen bg-slate-50 pb-12">
      {/* Sticky Top Composition Header */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-3 sm:px-6 py-3">
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-sm font-extrabold text-slate-900 truncate">
                {evalInfo?.title}
              </span>
              <span className="px-2 py-0.5 rounded bg-slate-100 text-[11px] font-bold text-slate-700">
                {versionCode}
              </span>
            </div>
            <div className="text-[11px] text-slate-500 tabular-nums">
              {t('simplifyEvaluation.publicView.progressPrefix', { answered: answeredCount, total: questions.length })}
              {!isOnline || saveState === 'offline_queued'
                ? t('simplifyEvaluation.publicView.statusOffline')
                : saveState === 'saving'
                ? t('simplifyEvaluation.publicView.statusSaving')
                : t('simplifyEvaluation.publicView.statusSaved')}
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div
              className={`px-3.5 py-1.5 rounded-xl font-extrabold text-sm tabular-nums border ${
                remainingSec <= 300
                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                  : 'bg-slate-900 text-white border-slate-900'
              }`}
            >
              ⏱️ {formatCountdownClock(remainingSec)}
            </div>
            <button
              type="button"
              onClick={() => setShowSubmitConfirm(true)}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
            >
              {t('simplifyEvaluation.publicView.finishSubmitBtn')}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto p-3 sm:p-6 space-y-4">
        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700 flex items-center justify-between gap-2">
            <span>⚠️ {errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="text-rose-700 cursor-pointer"
            >
              ✖️
            </button>
          </div>
        )}

        {reminderBanner && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs font-extrabold text-amber-900 flex items-center justify-between">
            <span>{reminderBanner}</span>
            <button
              type="button"
              onClick={() => setReminderBanner(null)}
              className="text-amber-800 cursor-pointer"
            >
              ✖️
            </button>
          </div>
        )}

        {/* Progress Bar */}
        <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
          <div
            className="h-full bg-emerald-600 transition-all"
            style={{
              width: `${questions.length > 0 ? Math.round((answeredCount / questions.length) * 100) : 0}%`,
            }}
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Active Question Card */}
          <div className="lg:col-span-8 space-y-4">
            {activeQ && (
              <div className="p-5 sm:p-6 rounded-2xl bg-white border border-slate-200 space-y-5">
                <QuestionStructurePreview
                  question={activeQ}
                  index={activeIndex}
                  mode="candidate"
                  answer={answers[activeQ.id]}
                  onChangeAnswer={(next) => {
                    const updated = { ...answers, [activeQ.id]: next };
                    setAnswers(updated);
                    scheduleAutoSave(updated, flaggedIds);
                  }}
                />

                <div className="flex flex-wrap items-center justify-between gap-2 pt-4 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      const next = isFlagged
                        ? flaggedIds.filter((id) => id !== activeQ.id)
                        : [...flaggedIds, activeQ.id];
                      setFlaggedIds(next);
                      scheduleAutoSave(answers, next);
                    }}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer ${
                      isFlagged
                        ? 'bg-amber-50 border-amber-300 text-amber-800'
                        : 'bg-slate-50 border-slate-200 text-slate-700'
                    }`}
                  >
                    {isFlagged ? t('simplifyEvaluation.publicView.flaggedBtn') : t('simplifyEvaluation.publicView.flagBtn')}
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={activeIndex === 0}
                      onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
                      className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold disabled:opacity-40 cursor-pointer"
                    >
                      {t('simplifyEvaluation.publicView.prevBtn')}
                    </button>
                    {activeIndex < questions.length - 1 ? (
                      <button
                        type="button"
                        onClick={() =>
                          setActiveIndex((i) => Math.min(questions.length - 1, i + 1))
                        }
                        className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 cursor-pointer"
                      >
                        {t('simplifyEvaluation.publicView.nextBtn')}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setShowSubmitConfirm(true)}
                        className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-extrabold hover:bg-emerald-700 cursor-pointer"
                      >
                        {t('simplifyEvaluation.publicView.submitCopyBtn')}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Question Palette */}
          <aside className="lg:col-span-4 p-4 rounded-2xl bg-white border border-slate-200 space-y-3">
            <h3 className="text-xs font-extrabold text-slate-800 uppercase tracking-wide">
              {t('simplifyEvaluation.publicView.navTitle')}
            </h3>
            <div className="grid grid-cols-5 gap-2">
              {questions.map((q, idx) => {
                const answered = isQuestionAnswered(q);
                const flagged = flaggedIds.includes(q.id);
                const active = idx === activeIndex;
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setActiveIndex(idx)}
                    className={`h-9 rounded-xl text-xs font-extrabold tabular-nums border transition-all cursor-pointer relative ${
                      active
                        ? 'ring-2 ring-blue-500 border-blue-600 bg-blue-50 text-blue-900'
                        : answered
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                        : 'bg-slate-50 border-slate-200 text-slate-700'
                    }`}
                  >
                    {idx + 1}
                    {flagged && (
                      <span className="absolute -top-1 -right-1 text-[10px]">🚩</span>
                    )}
                  </button>
                );
              })}
            </div>
            <div className="text-[11px] text-slate-500 space-y-1 pt-2 border-t border-slate-100">
              <div>{t('simplifyEvaluation.publicView.legendAnswered')}</div>
              <div>{t('simplifyEvaluation.publicView.legendFlagged')}</div>
            </div>
          </aside>
        </div>
      </main>

      {/* Clean In-Page Confirmation Modal */}
      {showSubmitConfirm && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="max-w-md w-full p-6 rounded-2xl bg-white border border-slate-200 space-y-4 shadow-2xl">
            <h3 className="text-lg font-extrabold text-slate-900">
              {t('simplifyEvaluation.publicView.confirmModalTitle')}
            </h3>
            <p className="text-sm text-slate-600">
              {t('simplifyEvaluation.publicView.confirmModalBody', { answered: answeredCount, total: questions.length })}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowSubmitConfirm(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold cursor-pointer"
              >
                {t('simplifyEvaluation.publicView.continueExamBtn')}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleSubmit(false)}
                className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-extrabold hover:bg-emerald-700 cursor-pointer"
              >
                {submitting ? t('simplifyEvaluation.publicView.submittingBtn') : t('simplifyEvaluation.publicView.confirmSubmitBtn')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
