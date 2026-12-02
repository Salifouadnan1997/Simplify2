import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import QRCode from 'qrcode';
import type {
  EvaluationQuestionItem,
  EvaluationQuestionType,
  EvaluationSummary,
  MentionBracket,
  PrintableExamStyle,
} from '../types/evaluationTypes';
import {
  ALL_QUESTION_TYPES,
  COMMON_IANA_TIMEZONES,
  DEFAULT_MENTIONS,
  EVALUATION_STATUS_LABELS,
  PRINTABLE_STYLE_META,
  QUESTION_TYPE_META,
  createBlankQuestionByType,
} from '../utils/evaluationConstants';
import { evaluationApi } from '../services/evaluationApi';
import { QuestionEditorCard } from './QuestionEditorCard';
import { QuestionStructurePreview } from './QuestionStructurePreview';
import { ensureSentenceMasksAnswers } from '../../../utils/quizGeneratorEngine';

interface EvaluationEditorProps {
  evaluationId: string;
  onBack: () => void;
  onOpenGrading: (evaluationId: string) => void;
  onOpenStats: (evaluationId: string) => void;
}

type EditorTab = 'questions' | 'preview' | 'printable' | 'settings' | 'publish';

export const EvaluationEditor: React.FC<EvaluationEditorProps> = ({
  evaluationId,
  onBack,
  onOpenGrading,
  onOpenStats,
}) => {
  const { t, i18n } = useTranslation();
  const [tab, setTab] = useState<EditorTab>('questions');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [evaluation, setEvaluation] = useState<EvaluationSummary | null>(null);
  const [questions, setQuestions] = useState<EvaluationQuestionItem[]>([]);
  const [accessCodeInput, setAccessCodeInput] = useState('');
  const [allowedInput, setAllowedInput] = useState('');
  const [statusMessage, setStatusMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [copiedLink, setCopiedLink] = useState(false);
  const [regeneratingIdx, setRegeneratingIdx] = useState<number | null>(null);

  // Printable A4 Exam Subject & Answer Key state
  const [printStyle, setPrintStyle] = useState<PrintableExamStyle>('classic_framed');
  const [institutionName, setInstitutionName] = useState('');
  const [academicYear, setAcademicYear] = useState('2025-2026');
  const [showWordBank, setShowWordBank] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState<'exam' | 'key' | null>(null);

  // Quick combinable import modal/bar state inside editor
  const [showImportDrawer, setShowImportDrawer] = useState(false);
  const [importSourceType, setImportSourceType] = useState<'quiz' | 'bank'>('quiz');
  const [availableQuizzes, setAvailableQuizzes] = useState<any[]>([]);
  const [availableBank, setAvailableBank] = useState<any[]>([]);

  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const loadDetail = async () => {
    setLoading(true);
    try {
      const res = await evaluationApi.getEvaluation(evaluationId);
      setEvaluation(res.evaluation);
      setQuestions(res.questions || []);
      setAllowedInput((res.evaluation.allowedCandidates || []).join('\n'));
      if (res.evaluation.templateSnapshot) {
        setPrintStyle(res.evaluation.templateSnapshot.printStyle || 'classic_framed');
        setInstitutionName(
          res.evaluation.templateSnapshot.headerConfig?.institutionName || ''
        );
        setAcademicYear(
          res.evaluation.templateSnapshot.headerConfig?.academicYear || '2025-2026'
        );
      }
    } catch (e: any) {
      setStatusMessage({ type: 'err', text: e?.message || t('simplifyEvaluation.editor.loadError') });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDetail();
  }, [evaluationId]);

  const publicUrl =
    typeof window !== 'undefined' && evaluation
      ? `${window.location.origin}/eval/${evaluation.publicToken}`
      : '';

  useEffect(() => {
    if (tab !== 'publish' || !publicUrl || !qrCanvasRef.current) return;
    QRCode.toCanvas(qrCanvasRef.current, publicUrl, {
      width: 196,
      margin: 2,
      color: { dark: '#0F172A', light: '#FFFFFF' },
    }).catch(() => {});
  }, [tab, publicUrl]);

  const handleSave = async (silent = false) => {
    if (!evaluation) return null;
    setSaving(true);
    setStatusMessage(null);
    try {
      const payload: any = {
        title: evaluation.title,
        description: evaluation.description,
        subject: evaluation.subject,
        classGroup: evaluation.classGroup,
        timezone: evaluation.timezone,
        timingMode: evaluation.timingMode,
        scheduledDate: evaluation.scheduledDate,
        startTime: evaluation.startTime,
        endTime: evaluation.endTime,
        durationMinutes: evaluation.durationMinutes,
        maxAttempts: evaluation.maxAttempts,
        maxScore: evaluation.maxScore,
        passingScore: evaluation.passingScore,
        coefficient: evaluation.coefficient,
        roundingRule: evaluation.roundingRule,
        mentionsConfig: evaluation.mentionsConfig,
        accessMode: evaluation.accessMode,
        allowedCandidates: allowedInput
          .split(/[\n,;]+/)
          .map((s) => s.trim())
          .filter(Boolean),
        candidateFieldsConfig: evaluation.candidateFieldsConfig,
        resultsPublishMode: evaluation.resultsPublishMode,
        resultsPublishAt: evaluation.resultsPublishAt,
        showCorrectAnswers: evaluation.showCorrectAnswers,
        shuffleQuestions: evaluation.shuffleQuestions,
        shuffleChoices: evaluation.shuffleChoices,
        versionCount: evaluation.versionCount,
        questions,
      };
      if (accessCodeInput.trim()) payload.accessCode = accessCodeInput.trim();

      const res = await evaluationApi.updateEvaluation(evaluation.id, payload);
      setEvaluation(res.evaluation);
      setQuestions(res.questions || []);
      setAccessCodeInput('');
      if (!silent) {
        setStatusMessage({
          type: 'ok',
          text: t('simplifyEvaluation.editor.saveSuccess'),
        });
      }
      return res.evaluation;
    } catch (e: any) {
      setStatusMessage({ type: 'err', text: e?.message || t('simplifyEvaluation.editor.saveError') });
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async () => {
    if (!evaluation) return;
    setPublishing(true);
    setStatusMessage(null);
    try {
      const saved = await handleSave(true);
      if (!saved) return;
      const res = await evaluationApi.publishEvaluation(evaluation.id);
      setEvaluation(res.evaluation);
      setQuestions(res.questions || []);
      setTab('publish');
      setStatusMessage({
        type: 'ok',
        text: t('simplifyEvaluation.editor.publishSuccess'),
      });
    } catch (e: any) {
      setStatusMessage({ type: 'err', text: e?.message || t('simplifyEvaluation.editor.publishError') });
    } finally {
      setPublishing(false);
    }
  };

  const openQuickImport = async () => {
    setShowImportDrawer(!showImportDrawer);
    if (availableQuizzes.length === 0) {
      try {
        const [sources, bank] = await Promise.all([
          evaluationApi.getCreationSources(),
          evaluationApi.listQuestionBank(),
        ]);
        setAvailableQuizzes(sources.quizzes || []);
        setAvailableBank(bank.items || []);
      } catch {}
    }
  };

  const handleAddQuestion = (qType: EvaluationQuestionType) => {
    if (!evaluation) return;
    setQuestions((prev) => [
      ...prev,
      createBlankQuestionByType(qType, evaluation.id, prev.length),
    ]);
  };

  const handleSaveQuestionToBank = async (q: EvaluationQuestionItem) => {
    try {
      await evaluationApi.saveQuestionBankItem({
        questionType: q.questionType,
        prompt: q.prompt,
        points: q.points,
        difficulty: q.difficulty,
        subject: q.subject || evaluation?.subject || '',
        chapter: q.chapter,
        classLevel: q.classLevel || evaluation?.classGroup || '',
        sourceReference: q.sourceReference,
        explanation: q.explanation,
        requiresManualGrading: q.requiresManualGrading,
        structureJson: q.structureJson,
        choicesJson: q.choices,
        mediaUrl: q.mediaUrl,
        mediaCaption: q.mediaCaption,
      });
    } catch {}
  };

  const handleRegenerateSingleQuestion = async (idx: number) => {
    if (!evaluation) return;
    const targetQ = questions[idx];
    const sourceDocId =
      evaluation.sourceDocumentId ||
      evaluation.templateSnapshot?.sourceDocumentIds?.[0];
    if (!sourceDocId || !targetQ) return;

    setRegeneratingIdx(idx);
    try {
      const res = await evaluationApi.regenerateSingleQuestion({
        sourceDocumentId: sourceDocId,
        questionType: targetQ.questionType,
        subVariant: targetQ.structureJson?.subVariant,
        sectionTitle: targetQ.chapter || t('simplifyEvaluation.editor.sectionPartDefault'),
        difficulty: targetQ.difficulty,
        points: targetQ.points,
        subject: evaluation.subject,
        classLevel: evaluation.classGroup,
        excludePrompts: questions.map((q) => q.prompt),
      });
      setQuestions((prev) =>
        prev.map((item, i) =>
          i === idx
            ? {
                ...res.question,
                id: item.id,
                evaluationId: evaluation.id,
                position: idx,
              }
            : item
        )
      );
      setStatusMessage({
        type: 'ok',
        text: t('simplifyEvaluation.editor.regenQuestionOk', { num: idx + 1 }),
      });
    } catch (e: any) {
      setStatusMessage({
        type: 'err',
        text: e?.message || t('simplifyEvaluation.editor.regenQuestionError'),
      });
    } finally {
      setRegeneratingIdx(null);
    }
  };

  if (loading || !evaluation) {
    return (
      <div className="p-8 text-center text-sm text-slate-500">
        {t('simplifyEvaluation.editor.loading')}
      </div>
    );
  }

  const stInfo = EVALUATION_STATUS_LABELS[evaluation.status];
  const rawTotalPts = questions.reduce((acc, q) => acc + Number(q.points || 1), 0);

  return (
    <div className="space-y-4">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-white border border-slate-200">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
          >
            {t('simplifyEvaluation.editor.back')}
          </button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 truncate">
                {evaluation.title}
              </h2>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${stInfo.badgeClass}`}
              >
                {stInfo.emoji}{' '}
                {t(`simplifyEvaluation.statuses.${evaluation.status}`, {
                  defaultValue: stInfo.label,
                })}
              </span>
            </div>
            <p className="text-xs text-slate-500 tabular-nums">
              {t('simplifyEvaluation.editor.headerMeta', {
                count: questions.length,
                raw: Math.round(rawTotalPts * 100) / 100,
                max: evaluation.maxScore,
                duration: evaluation.durationMinutes,
              })}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenGrading(evaluation.id)}
            className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-800 cursor-pointer"
          >
            {t('simplifyEvaluation.editor.copiesBtn')}
          </button>
          <button
            type="button"
            onClick={() => onOpenStats(evaluation.id)}
            className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-800 cursor-pointer"
          >
            {t('simplifyEvaluation.editor.statsBtn')}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave(false)}
            className="px-4 py-1.5 rounded-xl bg-slate-900 text-white hover:bg-slate-800 text-xs font-bold disabled:opacity-50 cursor-pointer"
          >
            {saving
              ? t('simplifyEvaluation.editor.savingBtn')
              : t('simplifyEvaluation.editor.saveBtn')}
          </button>
          <button
            type="button"
            disabled={publishing}
            onClick={handlePublish}
            className="px-4 py-1.5 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 text-xs font-extrabold disabled:opacity-50 cursor-pointer"
          >
            {publishing
              ? t('simplifyEvaluation.editor.publishingBtn')
              : t('simplifyEvaluation.editor.publishBtn')}
          </button>
        </div>
      </div>

      {statusMessage && (
        <div
          className={`px-4 py-2.5 rounded-xl border text-xs font-semibold ${
            statusMessage.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-700'
          }`}
        >
          {statusMessage.type === 'ok' ? '✅' : '⚠️'} {statusMessage.text}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 bg-slate-100 p-1.5 rounded-2xl">
        {(
          [
            {
              id: 'questions',
              label: t('simplifyEvaluation.editor.tabQuestions', { count: questions.length }),
            },
            { id: 'preview', label: t('simplifyEvaluation.editor.tabPreview') },
            { id: 'printable', label: t('simplifyEvaluation.editor.tabPrintable') },
            { id: 'settings', label: t('simplifyEvaluation.editor.tabSettings') },
            { id: 'publish', label: t('simplifyEvaluation.editor.tabPublish') },
          ] as const
        ).map((tabItem) => (
          <button
            key={tabItem.id}
            type="button"
            onClick={() => setTab(tabItem.id)}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
              tab === tabItem.id
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tabItem.label}
          </button>
        ))}
      </div>

      {/* TAB 1: QUESTIONS */}
      {tab === 'questions' && (
        <div className="space-y-4">
          {/* Quick-Add Toolbar (14 types + Combinable import) */}
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-slate-800">
                {t('simplifyEvaluation.editor.addQuestionHeader')}
              </span>
              <button
                type="button"
                onClick={openQuickImport}
                className="px-3 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 cursor-pointer"
              >
                {t('simplifyEvaluation.editor.importFromQuizBankBtn')}
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {ALL_QUESTION_TYPES.map((qType) => (
                <button
                  key={qType}
                  type="button"
                  onClick={() => handleAddQuestion(qType)}
                  title={t(`simplifyEvaluation.questionTypes.${qType}.shortDesc`, {
                    defaultValue: QUESTION_TYPE_META[qType].shortDesc,
                  })}
                  className="px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 hover:border-blue-400 hover:bg-blue-50 text-xs font-semibold text-slate-800 transition-colors cursor-pointer"
                >
                  {QUESTION_TYPE_META[qType].emoji}{' '}
                  {t(`simplifyEvaluation.questionTypes.${qType}.label`, {
                    defaultValue: QUESTION_TYPE_META[qType].label,
                  })}
                </button>
              ))}
            </div>

            {showImportDrawer && (
              <div className="p-3 rounded-xl bg-white border border-blue-200 space-y-2">
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setImportSourceType('quiz')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                      importSourceType === 'quiz' ? 'bg-slate-900 text-white' : 'bg-slate-100'
                    }`}
                  >
                    {t('simplifyEvaluation.editor.quizTabLabel')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setImportSourceType('bank')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                      importSourceType === 'bank' ? 'bg-slate-900 text-white' : 'bg-slate-100'
                    }`}
                  >
                    {t('simplifyEvaluation.editor.bankTabLabel')}
                  </button>
                </div>
                {importSourceType === 'quiz' ? (
                  <div className="flex flex-wrap gap-2">
                    {availableQuizzes.map((qz) => (
                      <button
                        key={qz.id}
                        type="button"
                        onClick={async () => {
                          const res = await evaluationApi.importFromQuiz(
                            qz.id,
                            evaluation.subject,
                            evaluation.classGroup
                          );
                          setQuestions((prev) => [...prev, ...(res.questions || [])]);
                          setShowImportDrawer(false);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 hover:bg-blue-50 text-xs font-semibold cursor-pointer"
                      >
                        ➕ {qz.title} ({qz.questionCount} {t('simplifyEvaluation.hub.questionsAbbr')})
                      </button>
                    ))}
                    {availableQuizzes.length === 0 && (
                      <span className="text-xs text-slate-500">
                        {t('simplifyEvaluation.editor.noQuizAvailable')}
                      </span>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2 max-h-36 overflow-y-auto">
                    {availableBank.map((bk) => (
                      <button
                        key={bk.id}
                        type="button"
                        onClick={() => {
                          setQuestions((prev) => [
                            ...prev,
                            {
                              id: `eq_bk_${Date.now().toString(36)}`,
                              evaluationId: evaluation.id,
                              position: prev.length,
                              questionType: bk.questionType,
                              prompt: bk.prompt,
                              points: bk.points,
                              difficulty: bk.difficulty,
                              subject: bk.subject,
                              chapter: bk.chapter,
                              classLevel: bk.classLevel,
                              sourceType: 'bank',
                              sourceReference: bk.sourceReference,
                              sourceExcerpt: '',
                              explanation: bk.explanation,
                              requiresManualGrading: bk.requiresManualGrading,
                              structureJson: bk.structureJson,
                              mediaUrl: bk.mediaUrl,
                              mediaCaption: bk.mediaCaption,
                              choices: bk.choicesJson || [],
                            },
                          ]);
                          setShowImportDrawer(false);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 hover:bg-emerald-50 text-xs font-semibold cursor-pointer"
                      >
                        ➕ {bk.prompt.slice(0, 60)}
                      </button>
                    ))}
                    {availableBank.length === 0 && (
                      <span className="text-xs text-slate-500">
                        {t('simplifyEvaluation.editor.emptyBank')}
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {questions.length === 0 ? (
            <div className="p-8 rounded-2xl border border-dashed border-slate-300 bg-white text-center text-sm text-slate-500">
              {t('simplifyEvaluation.editor.emptyQuestions')}
            </div>
          ) : (
            <div className="space-y-3">
              {questions.map((q, idx) => (
                <QuestionEditorCard
                  key={q.id}
                  question={q}
                  index={idx}
                  total={questions.length}
                  onChange={(updated) =>
                    setQuestions((prev) => prev.map((item, i) => (i === idx ? updated : item)))
                  }
                  onMoveUp={() => {
                    if (idx === 0) return;
                    const copy = [...questions];
                    [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                    setQuestions(copy);
                  }}
                  onMoveDown={() => {
                    if (idx >= questions.length - 1) return;
                    const copy = [...questions];
                    [copy[idx], copy[idx + 1]] = [copy[idx + 1], copy[idx]];
                    setQuestions(copy);
                  }}
                  onDuplicate={() => {
                    const dup: EvaluationQuestionItem = {
                      ...q,
                      id: `eq_dup_${Date.now().toString(36)}`,
                      choices: q.choices.map((c, cIdx) => ({
                        ...c,
                        id: `ec_dup_${Date.now().toString(36)}_${cIdx}`,
                      })),
                    };
                    setQuestions((prev) => [...prev, dup]);
                  }}
                  onDelete={() =>
                    setQuestions((prev) => prev.filter((_, i) => i !== idx))
                  }
                  onSaveToBank={handleSaveQuestionToBank}
                  onRegenerate={
                    evaluation.sourceDocumentId ||
                    evaluation.templateSnapshot?.sourceDocumentIds?.length
                      ? () => handleRegenerateSingleQuestion(idx)
                      : undefined
                  }
                  regenerating={regeneratingIdx === idx}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: FAITHFUL PREVIEW */}
      {tab === 'preview' && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-900 font-semibold">
            {t('simplifyEvaluation.editor.previewBanner')}
          </div>
          {questions.map((q, idx) => (
            <div key={q.id} className="p-5 rounded-2xl bg-white border border-slate-200">
              <QuestionStructurePreview
                question={q}
                index={idx}
                mode="preview"
                showCorrectMarkers
              />
            </div>
          ))}
        </div>
      )}

      {/* TAB 2B: PRINTABLE A4 EXAM SUBJECT & SEPARATE TEACHER ANSWER KEY */}
      {tab === 'printable' && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                  <span>🖨️</span> {t('simplifyEvaluation.editor.printableTitle')}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {t('simplifyEvaluation.editor.printableDesc')}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={downloadingPdf !== null}
                  onClick={async () => {
                    setDownloadingPdf('exam');
                    try {
                      await handleSave(true);
                      await evaluationApi.downloadPrintableExamSubjectPdf(evaluation.id, {
                        style: printStyle,
                        institutionName,
                        academicYear,
                        showWordBank,
                      });
                    } catch (e: any) {
                      setStatusMessage({
                        type: 'err',
                        text: e?.message || t('simplifyEvaluation.editor.downloadExamPdfError'),
                      });
                    } finally {
                      setDownloadingPdf(null);
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm disabled:opacity-50 cursor-pointer"
                >
                  {downloadingPdf === 'exam'
                    ? t('simplifyEvaluation.editor.generatingPdfBtn')
                    : t('simplifyEvaluation.editor.downloadExamPdfBtn')}
                </button>

                <button
                  type="button"
                  disabled={downloadingPdf !== null}
                  onClick={async () => {
                    setDownloadingPdf('key');
                    try {
                      await handleSave(true);
                      await evaluationApi.downloadPrintableAnswerKeyPdf(evaluation.id);
                    } catch (e: any) {
                      setStatusMessage({
                        type: 'err',
                        text: e?.message || t('simplifyEvaluation.editor.downloadKeyPdfError'),
                      });
                    } finally {
                      setDownloadingPdf(null);
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm disabled:opacity-50 cursor-pointer"
                >
                  {downloadingPdf === 'key'
                    ? t('simplifyEvaluation.editor.generatingPdfBtn')
                    : t('simplifyEvaluation.editor.downloadKeyPdfBtn')}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  {t('simplifyEvaluation.editor.institutionLabel')}
                </label>
                <input
                  type="text"
                  value={institutionName}
                  onChange={(e) => setInstitutionName(e.target.value)}
                  placeholder={t('simplifyEvaluation.editor.institutionPlaceholder')}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  {t('simplifyEvaluation.editor.academicYearLabel')}
                </label>
                <input
                  type="text"
                  value={academicYear}
                  onChange={(e) => setAcademicYear(e.target.value)}
                  placeholder="2025-2026"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  {t('simplifyEvaluation.editor.layoutStyleLabel')}
                </label>
                <select
                  value={printStyle}
                  onChange={(e) => setPrintStyle(e.target.value as PrintableExamStyle)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                >
                  {(Object.keys(PRINTABLE_STYLE_META) as PrintableExamStyle[]).map((st) => (
                    <option key={st} value={st}>
                      {PRINTABLE_STYLE_META[st].emoji}{' '}
                      {t(`simplifyEvaluation.printStyles.${st}.label`, {
                        defaultValue: PRINTABLE_STYLE_META[st].label,
                      })}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center gap-4 pt-1">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showWordBank}
                  onChange={(e) => setShowWordBank(e.target.checked)}
                />
                {t('simplifyEvaluation.editor.includeWordBankLabel')}
              </label>
            </div>
          </div>

          {/* Live Structured A4 Exam Sheet Preview */}
          <div className="bg-white rounded-2xl border-2 border-slate-300 p-6 sm:p-8 max-w-4xl mx-auto shadow-md space-y-5 font-sans">
            <div className="flex flex-wrap items-start justify-between gap-2 border-b-2 border-slate-800 pb-3">
              <div>
                <div className="text-sm font-extrabold uppercase tracking-wide text-slate-900">
                  {institutionName || t('simplifyEvaluation.editor.paperDefaultInstitution')}
                </div>
                <div className="text-xs text-slate-600 mt-0.5">
                  {t('simplifyEvaluation.editor.paperSubjectLabel')}{' '}
                  <b>{evaluation.subject || t('simplifyEvaluation.editor.paperSubjectDefault')}</b>
                  {evaluation.classGroup
                    ? `${t('simplifyEvaluation.editor.paperClassLabel')}${evaluation.classGroup}`
                    : ''}
                  {t('simplifyEvaluation.editor.paperDurationScale', {
                    duration: evaluation.durationMinutes,
                    max: evaluation.maxScore,
                  })}
                </div>
              </div>
              <div className="text-xs font-bold text-slate-700">
                {t('simplifyEvaluation.editor.paperYearPrefix', {
                  year: academicYear || '2025-2026',
                })}
              </div>
            </div>

            <div className="text-center py-2 bg-slate-100 border border-slate-300 rounded-lg">
              <div className="text-base font-extrabold uppercase text-slate-900">
                {evaluation.title}
              </div>
            </div>

            {/* Candidate Identity Box */}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div className="sm:col-span-3 border border-slate-400 rounded-lg p-3 text-xs space-y-2">
                <div className="font-bold text-slate-800">
                  {t('simplifyEvaluation.editor.paperNameLine')}
                </div>
                <div className="text-slate-700">
                  {t('simplifyEvaluation.editor.paperIdLine', {
                    cls: evaluation.classGroup || '____________',
                  })}
                </div>
              </div>
              <div className="border-2 border-slate-800 rounded-lg p-3 flex flex-col items-center justify-center text-center">
                <div className="text-[10px] font-bold uppercase text-slate-600">
                  {t('simplifyEvaluation.editor.paperFinalScoreBox')}
                </div>
                <div className="text-base font-extrabold text-slate-900 mt-1">
                  _____ / {evaluation.maxScore}
                </div>
              </div>
            </div>

            {/* General Instructions */}
            {evaluation.description && (
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-300 text-xs text-slate-700 italic">
                <b>{t('simplifyEvaluation.editor.paperInstructionsPrefix')}</b>{' '}
                {evaluation.description}
              </div>
            )}

            {/* Questions Preview on Paper */}
            <div className="space-y-4 pt-2">
              {questions.map((q, idx) => {
                const rawPrompt = (q.prompt || '').replace(/^\[[^\]]+\]\s*/, '').trim();
                const rawTpl = String(q.structureJson?.templateText || '').trim();
                const fillAcc = (q.structureJson?.blanks || [])
                  .flatMap((b) => b.acceptedAnswers || [])
                  .filter(Boolean);
                const printableFillTpl =
                  q.questionType === 'fill_blank' && rawTpl
                    ? ensureSentenceMasksAnswers(
                        rawTpl.replace(/\{\{([^}]+)\}\}/g, '____________'),
                        fillAcc
                      ).replace(/_{3,}/g, '____________')
                    : '';
                let displayPaperPrompt = rawPrompt;
                if (q.questionType === 'fill_blank' && printableFillTpl) {
                  const normP = rawPrompt.replace(/[_{}\s]+/g, ' ').trim().toLowerCase();
                  const normT = printableFillTpl.replace(/[_{}\s]+/g, ' ').trim().toLowerCase();
                  const leaks = fillAcc.some(
                    (a) => a.length >= 3 && ensureSentenceMasksAnswers(rawPrompt, [a]) !== rawPrompt
                  );
                  if (
                    leaks ||
                    rawPrompt.includes('_____') ||
                    (normT.slice(0, 28).length >= 14 && normP.includes(normT.slice(0, 28)))
                  ) {
                    displayPaperPrompt = t('simplifyEvaluation.preview.fillBlankFallbackPrompt');
                  }
                }

                return (
                  <div key={q.id} className="space-y-2 pb-3 border-b border-slate-100">
                    <div className="text-xs font-bold text-slate-900 flex items-start justify-between gap-2">
                      <span>
                        {idx + 1}. {displayPaperPrompt}
                      </span>
                      <span className="shrink-0 text-slate-600">
                        ({q.points} {q.points > 1 ? t('simplifyEvaluation.preview.pointPlural') : t('simplifyEvaluation.preview.pointSingular')})
                      </span>
                    </div>

                    {(q.questionType === 'qcu' || q.questionType === 'qcm') && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pl-4 text-xs text-slate-800">
                        {(q.choices || []).map((c, cIdx) => (
                          <div key={c.id} className="flex items-center gap-2">
                            <span className="inline-block w-3.5 h-3.5 border border-slate-600 rounded-xs" />
                            <span>
                              {String.fromCharCode(65 + cIdx)}. {c.choiceText}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {q.questionType === 'true_false' && (
                      <div className="pl-4 space-y-1.5 text-xs text-slate-800">
                        <div className="flex items-center gap-6">
                          <span className="inline-flex items-center gap-1.5 font-semibold">
                            <span className="inline-block w-3.5 h-3.5 border border-slate-600" />{' '}
                            {t('simplifyEvaluation.editor.paperTrue')}
                          </span>
                          <span className="inline-flex items-center gap-1.5 font-semibold">
                            <span className="inline-block w-3.5 h-3.5 border border-slate-600" />{' '}
                            {t('simplifyEvaluation.editor.paperFalse')}
                          </span>
                        </div>
                        {(q.structureJson?.justificationRequired ||
                          q.structureJson?.subVariant === 'justified_true_false') && (
                          <div className="text-slate-500 italic">
                            {t('simplifyEvaluation.editor.paperJustification')}
                          </div>
                        )}
                      </div>
                    )}

                    {q.questionType === 'fill_blank' && (
                      <div className="pl-4 space-y-2 text-xs text-slate-800">
                        {printableFillTpl && (
                          <p className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 leading-relaxed">
                            {printableFillTpl}
                          </p>
                        )}
                        {showWordBank &&
                          Array.isArray(q.structureJson?.wordBank) &&
                          q.structureJson.wordBank.length > 0 && (
                            <div className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                              <b>{t('simplifyEvaluation.editor.paperWordBank')}</b>{' '}
                              {[...q.structureJson.wordBank]
                                .sort((a, b) => a.localeCompare(b, i18n.language || 'fr'))
                                .join('  •  ')}
                            </div>
                          )}
                        <div className="text-slate-600">
                          {(q.structureJson?.blanks || []).length > 1
                            ? (q.structureJson?.blanks || [])
                                .map((_, bIdx) => `${bIdx + 1}) ___________________`)
                                .join('    ')
                            : t('simplifyEvaluation.editor.paperAnswerLine')}
                        </div>
                      </div>
                    )}

                    {q.questionType === 'matching' && (
                      <div className="pl-4 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-800">
                        <div className="space-y-1">
                          <div className="font-bold text-slate-600">
                            {t('simplifyEvaluation.editor.paperColA')}
                          </div>
                          {(q.structureJson?.pairs || []).map((p, pIdx) => (
                            <div key={p.id}>
                              {pIdx + 1}) {p.left}
                            </div>
                          ))}
                        </div>
                        <div className="space-y-1">
                          <div className="font-bold text-slate-600">
                            {t('simplifyEvaluation.editor.paperColB')}
                          </div>
                          {[...(q.structureJson?.pairs || [])].reverse().map((p, pIdx) => (
                            <div key={`${p.id}_r`}>
                              {String.fromCharCode(65 + pIdx)}) {p.right}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {q.questionType === 'ordering' && (
                      <div className="pl-4 space-y-1 text-xs text-slate-800">
                        {(q.structureJson?.orderedItems || []).map((it, oIdx) => (
                          <div key={it.id}>
                            [ ___ ] {String.fromCharCode(65 + oIdx)}. {it.text}
                          </div>
                        ))}
                      </div>
                    )}

                    {q.questionType === 'table_question' && (
                      <div className="pl-4 overflow-x-auto">
                        <table className="w-full text-xs border border-slate-300 border-collapse">
                          {(q.structureJson?.tableHeaders || []).length > 0 && (
                            <thead className="bg-slate-100">
                              <tr>
                                {(q.structureJson?.tableHeaders || []).map((h, hIdx) => (
                                  <th
                                    key={hIdx}
                                    className="border border-slate-300 px-2 py-1 text-left font-bold"
                                  >
                                    {h}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                          )}
                          <tbody>
                            {(q.structureJson?.tableRows || []).map((row, rIdx) => (
                              <tr key={rIdx}>
                                {(Array.isArray(row) ? row : []).map((cell, cIdx) => (
                                  <td
                                    key={cIdx}
                                    className="border border-slate-300 px-2 py-1.5"
                                  >
                                    {cell.editable ? '____________________' : cell.value}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {q.questionType === 'numeric' && (
                      <div className="pl-4 text-xs text-slate-700 pt-1">
                        {t('simplifyEvaluation.editor.paperNumericAnswer')}{' '}
                        {q.structureJson?.unitLabel || ''}
                      </div>
                    )}

                    {(q.questionType === 'short_answer' ||
                      q.questionType === 'essay' ||
                      q.questionType === 'file_upload') && (
                      <div className="pl-4 space-y-2 pt-1">
                        <div className="border-b border-dotted border-slate-400 h-4" />
                        <div className="border-b border-dotted border-slate-400 h-4" />
                        {q.questionType === 'essay' && (
                          <>
                            <div className="border-b border-dotted border-slate-400 h-4" />
                            <div className="border-b border-dotted border-slate-400 h-4" />
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: SCHEDULING, ACCESS, FIELDS, SCALE, MENTIONS */}
      {tab === 'settings' && (
        <div className="space-y-5">
          {/* General Info */}
          <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-4">
            <h3 className="text-sm font-extrabold text-slate-900">
              {t('simplifyEvaluation.editor.settingsGeneralTitle')}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  {t('simplifyEvaluation.editor.fieldTitle')}
                </label>
                <input
                  type="text"
                  value={evaluation.title}
                  onChange={(e) => setEvaluation({ ...evaluation, title: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  {t('simplifyEvaluation.editor.fieldSubject')}
                </label>
                <input
                  type="text"
                  value={evaluation.subject}
                  onChange={(e) => setEvaluation({ ...evaluation, subject: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  {t('simplifyEvaluation.editor.fieldClassGroup')}
                </label>
                <input
                  type="text"
                  value={evaluation.classGroup}
                  onChange={(e) => setEvaluation({ ...evaluation, classGroup: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  {t('simplifyEvaluation.editor.fieldInstructions')}
                </label>
                <textarea
                  rows={2}
                  value={evaluation.description}
                  onChange={(e) => setEvaluation({ ...evaluation, description: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300"
                />
              </div>
            </div>
          </div>

          {/* Scheduling & Timers */}
          <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-4">
            <h3 className="text-sm font-extrabold text-slate-900">
              {t('simplifyEvaluation.editor.settingsSchedulingTitle')}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  {t('simplifyEvaluation.editor.fieldTimezone')}
                </label>
                <select
                  value={evaluation.timezone}
                  onChange={(e) => setEvaluation({ ...evaluation, timezone: e.target.value })}
                  className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 bg-slate-50"
                >
                  {COMMON_IANA_TIMEZONES.map((tz) => (
                    <option key={tz.value} value={tz.value}>
                      {tz.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  {t('simplifyEvaluation.editor.fieldTimingMode')}
                </label>
                <select
                  value={evaluation.timingMode}
                  onChange={(e) =>
                    setEvaluation({ ...evaluation, timingMode: e.target.value as any })
                  }
                  className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 bg-slate-50"
                >
                  <option value="individual_duration">
                    {t('simplifyEvaluation.editor.timingModeIndividual')}
                  </option>
                  <option value="common_end">
                    {t('simplifyEvaluation.editor.timingModeCommonEnd')}
                  </option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  {t('simplifyEvaluation.editor.fieldIndividualDuration')}
                </label>
                <input
                  type="number"
                  min={1}
                  max={1440}
                  value={evaluation.durationMinutes}
                  onChange={(e) =>
                    setEvaluation({
                      ...evaluation,
                      durationMinutes: Math.max(1, Number(e.target.value || 60)),
                    })
                  }
                  className="w-full px-3 py-2 text-sm tabular-nums rounded-xl border border-slate-300"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  {t('simplifyEvaluation.editor.fieldScheduledDate')}
                </label>
                <input
                  type="date"
                  value={evaluation.scheduledDate || ''}
                  onChange={(e) =>
                    setEvaluation({ ...evaluation, scheduledDate: e.target.value || null })
                  }
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  {t('simplifyEvaluation.editor.fieldStartTime')}
                </label>
                <input
                  type="time"
                  value={evaluation.startTime || ''}
                  onChange={(e) =>
                    setEvaluation({ ...evaluation, startTime: e.target.value || null })
                  }
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  {t('simplifyEvaluation.editor.fieldEndTime')}
                </label>
                <input
                  type="time"
                  value={evaluation.endTime || ''}
                  onChange={(e) =>
                    setEvaluation({ ...evaluation, endTime: e.target.value || null })
                  }
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
                />
              </div>
            </div>
          </div>

          {/* Access & Candidate Form Fields */}
          <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-4">
            <h3 className="text-sm font-extrabold text-slate-900">
              {t('simplifyEvaluation.editor.settingsAccessTitle')}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  {t('simplifyEvaluation.editor.fieldAccessMode')}
                </label>
                <select
                  value={evaluation.accessMode}
                  onChange={(e) =>
                    setEvaluation({ ...evaluation, accessMode: e.target.value as any })
                  }
                  className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 bg-slate-50"
                >
                  <option value="free">{t('simplifyEvaluation.editor.accessFree')}</option>
                  <option value="access_code">{t('simplifyEvaluation.editor.accessCode')}</option>
                  <option value="allowed_list">
                    {t('simplifyEvaluation.editor.accessAllowedList')}
                  </option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  {t('simplifyEvaluation.editor.fieldMaxAttempts')}
                </label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={evaluation.maxAttempts}
                  onChange={(e) =>
                    setEvaluation({
                      ...evaluation,
                      maxAttempts: Math.max(1, Number(e.target.value || 1)),
                    })
                  }
                  className="w-full px-3 py-2 text-sm tabular-nums rounded-xl border border-slate-300"
                />
              </div>
              {evaluation.accessMode === 'access_code' && (
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    {evaluation.hasAccessCode
                      ? t('simplifyEvaluation.editor.editAccessCode')
                      : t('simplifyEvaluation.editor.setAccessCode')}
                  </label>
                  <input
                    type="text"
                    value={accessCodeInput}
                    onChange={(e) => setAccessCodeInput(e.target.value)}
                    placeholder={
                      evaluation.hasAccessCode
                        ? t('simplifyEvaluation.editor.accessCodeAlreadySetPlaceholder')
                        : t('simplifyEvaluation.editor.accessCodePlaceholder')
                    }
                    className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300"
                  />
                </div>
              )}
            </div>

            {evaluation.accessMode === 'allowed_list' && (
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  {t('simplifyEvaluation.editor.allowedCandidatesLabel')}
                </label>
                <textarea
                  rows={3}
                  value={allowedInput}
                  onChange={(e) => setAllowedInput(e.target.value)}
                  placeholder="etudiant1@ecole.bj&#10;MAT-2026-042"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
                />
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
              {(['matricule', 'email', 'phone', 'classGroup'] as const).map((field) => {
                const fieldLabel = t(`simplifyEvaluation.editor.candidateFields.${field}`);
                return (
                  <div key={field}>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      {t('simplifyEvaluation.editor.candidateFieldPrefix', { label: fieldLabel })}
                    </label>
                    <select
                      value={evaluation.candidateFieldsConfig[field]}
                      onChange={(e) =>
                        setEvaluation({
                          ...evaluation,
                          candidateFieldsConfig: {
                            ...evaluation.candidateFieldsConfig,
                            [field]: e.target.value as any,
                          },
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-slate-50"
                    >
                      <option value="required">{t('simplifyEvaluation.editor.fieldRequired')}</option>
                      <option value="optional">{t('simplifyEvaluation.editor.fieldOptional')}</option>
                      <option value="disabled">{t('simplifyEvaluation.editor.fieldDisabled')}</option>
                    </select>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Scale, Mentions & Multi-versions */}
          <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-4">
            <h3 className="text-sm font-extrabold text-slate-900">
              {t('simplifyEvaluation.editor.settingsScaleTitle')}
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  {t('simplifyEvaluation.editor.fieldMaxScore')}
                </label>
                <input
                  type="number"
                  min={1}
                  value={evaluation.maxScore}
                  onChange={(e) =>
                    setEvaluation({ ...evaluation, maxScore: Math.max(1, Number(e.target.value || 20)) })
                  }
                  className="w-full px-3 py-2 text-sm tabular-nums rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  {t('simplifyEvaluation.editor.fieldPassingScore')}
                </label>
                <input
                  type="number"
                  min={0}
                  step={0.25}
                  value={evaluation.passingScore}
                  onChange={(e) =>
                    setEvaluation({ ...evaluation, passingScore: Math.max(0, Number(e.target.value || 10)) })
                  }
                  className="w-full px-3 py-2 text-sm tabular-nums rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  {t('simplifyEvaluation.editor.fieldRounding')}
                </label>
                <select
                  value={evaluation.roundingRule}
                  onChange={(e) =>
                    setEvaluation({ ...evaluation, roundingRule: e.target.value as any })
                  }
                  className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 bg-slate-50"
                >
                  <option value="0.01">{t('simplifyEvaluation.editor.rounding001')}</option>
                  <option value="0.25">{t('simplifyEvaluation.editor.rounding025')}</option>
                  <option value="0.5">{t('simplifyEvaluation.editor.rounding05')}</option>
                  <option value="1">{t('simplifyEvaluation.editor.rounding1')}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  {t('simplifyEvaluation.editor.fieldVersions')}
                </label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={evaluation.versionCount}
                  onChange={(e) =>
                    setEvaluation({
                      ...evaluation,
                      versionCount: Math.max(1, Math.min(20, Number(e.target.value || 1))),
                    })
                  }
                  className="w-full px-3 py-2 text-sm tabular-nums rounded-xl border border-slate-300"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-4 pt-2">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={evaluation.shuffleQuestions}
                  onChange={(e) => setEvaluation({ ...evaluation, shuffleQuestions: e.target.checked })}
                />
                {t('simplifyEvaluation.editor.shuffleQuestions')}
              </label>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={evaluation.shuffleChoices}
                  onChange={(e) => setEvaluation({ ...evaluation, shuffleChoices: e.target.checked })}
                />
                {t('simplifyEvaluation.editor.shuffleChoices')}
              </label>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={evaluation.showCorrectAnswers}
                  onChange={(e) =>
                    setEvaluation({ ...evaluation, showCorrectAnswers: e.target.checked })
                  }
                />
                {t('simplifyEvaluation.editor.showCorrectAnswers')}
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  {t('simplifyEvaluation.editor.resultsPublishLabel')}
                </label>
                <select
                  value={evaluation.resultsPublishMode}
                  onChange={(e) =>
                    setEvaluation({ ...evaluation, resultsPublishMode: e.target.value as any })
                  }
                  className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 bg-slate-50"
                >
                  <option value="immediate">
                    {t('simplifyEvaluation.editor.publishImmediate')}
                  </option>
                  <option value="manual">{t('simplifyEvaluation.editor.publishManual')}</option>
                  <option value="scheduled">
                    {t('simplifyEvaluation.editor.publishScheduled')}
                  </option>
                </select>
              </div>
              {evaluation.resultsPublishMode === 'scheduled' && (
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    {t('simplifyEvaluation.editor.publishAtLabel')}
                  </label>
                  <input
                    type="datetime-local"
                    value={
                      evaluation.resultsPublishAt
                        ? new Date(evaluation.resultsPublishAt).toISOString().slice(0, 16)
                        : ''
                    }
                    onChange={(e) =>
                      setEvaluation({
                        ...evaluation,
                        resultsPublishAt: e.target.value ? new Date(e.target.value).toISOString() : null,
                      })
                    }
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
                  />
                </div>
              )}
            </div>

            {/* Mentions editor */}
            <div className="space-y-2 pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700">
                  {t('simplifyEvaluation.editor.mentionsHeader')}
                </span>
                <button
                  type="button"
                  onClick={() => setEvaluation({ ...evaluation, mentionsConfig: DEFAULT_MENTIONS })}
                  className="text-xs text-blue-700 font-bold hover:underline cursor-pointer"
                >
                  {t('simplifyEvaluation.editor.resetMentionsBtn')}
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {(evaluation.mentionsConfig || []).map((m: MentionBracket, mIdx: number) => (
                  <div
                    key={m.id}
                    className="flex items-center gap-1.5 p-2 rounded-xl border border-slate-200 bg-slate-50 text-xs"
                  >
                    <input
                      type="text"
                      value={m.label}
                      onChange={(e) => {
                        const next = [...evaluation.mentionsConfig];
                        next[mIdx] = { ...m, label: e.target.value };
                        setEvaluation({ ...evaluation, mentionsConfig: next });
                      }}
                      className="flex-1 min-w-0 px-2 py-1 rounded border border-slate-300 bg-white font-semibold"
                    />
                    <input
                      type="number"
                      step={0.01}
                      value={m.minScore}
                      onChange={(e) => {
                        const next = [...evaluation.mentionsConfig];
                        next[mIdx] = { ...m, minScore: Number(e.target.value) };
                        setEvaluation({ ...evaluation, mentionsConfig: next });
                      }}
                      className="w-14 px-1.5 py-1 rounded border border-slate-300 bg-white tabular-nums"
                    />
                    <span>-</span>
                    <input
                      type="number"
                      step={0.01}
                      value={m.maxScore}
                      onChange={(e) => {
                        const next = [...evaluation.mentionsConfig];
                        next[mIdx] = { ...m, maxScore: Number(e.target.value) };
                        setEvaluation({ ...evaluation, mentionsConfig: next });
                      }}
                      className="w-14 px-1.5 py-1 rounded border border-slate-300 bg-white tabular-nums"
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: PUBLISH, LINK, QR CODE, VERSIONS */}
      {tab === 'publish' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-4">
            <h3 className="text-sm font-extrabold text-slate-900">
              {t('simplifyEvaluation.editor.publicLinkTitle')}
            </h3>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={publicUrl}
                className="flex-1 bg-transparent text-xs font-mono text-slate-800 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(publicUrl);
                  setCopiedLink(true);
                  setTimeout(() => setCopiedLink(false), 1800);
                }}
                className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold cursor-pointer"
              >
                {copiedLink
                  ? t('simplifyEvaluation.editor.copiedBtn')
                  : t('simplifyEvaluation.editor.copyBtn')}
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handlePublish}
                className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
              >
                {t('simplifyEvaluation.editor.publishUpdateBtn')}
              </button>
              {evaluation.status === 'open' || evaluation.status === 'scheduled' ? (
                <button
                  type="button"
                  onClick={async () => {
                    const res = await evaluationApi.setEvaluationStatus(evaluation.id, 'closed');
                    setEvaluation(res.evaluation);
                  }}
                  className="px-4 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold hover:bg-rose-100 cursor-pointer"
                >
                  {t('simplifyEvaluation.editor.closeNowBtn')}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={async () => {
                    const res = await evaluationApi.setEvaluationStatus(evaluation.id, 'open');
                    setEvaluation(res.evaluation);
                  }}
                  className="px-4 py-2 rounded-xl bg-blue-50 border border-blue-200 text-blue-700 text-xs font-bold hover:bg-blue-100 cursor-pointer"
                >
                  {t('simplifyEvaluation.editor.reopenBtn')}
                </button>
              )}
            </div>

            <div className="pt-3 border-t border-slate-100 space-y-2">
              <h4 className="text-xs font-extrabold text-slate-700">
                {t('simplifyEvaluation.editor.generatedVersionsTitle', {
                  count: evaluation.versions?.length || 1,
                })}
              </h4>
              <div className="flex flex-wrap gap-1.5">
                {(evaluation.versions || []).map((v) => (
                  <span
                    key={v.versionCode}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 text-xs font-bold tabular-nums"
                  >
                    {v.versionCode} ({v.questionIds.length} {t('simplifyEvaluation.hub.questionsAbbr')})
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-white border border-slate-200 flex flex-col items-center justify-center space-y-3">
            <h3 className="text-sm font-extrabold text-slate-900">
              {t('simplifyEvaluation.editor.qrCodeTitle')}
            </h3>
            <canvas ref={qrCanvasRef} className="rounded-xl border border-slate-200 bg-white p-2" />
            <button
              type="button"
              onClick={() => {
                const canvas = qrCanvasRef.current;
                if (!canvas) return;
                const a = document.createElement('a');
                a.href = canvas.toDataURL('image/png');
                a.download = `qr-evaluation-${evaluation.publicToken}.png`;
                a.click();
              }}
              className="px-4 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-800 cursor-pointer"
            >
              {t('simplifyEvaluation.editor.downloadQrBtn')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
