import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { extractContentFromFile } from '../../../utils/contentExtractor';
import type {
  EvaluationDifficulty,
  EvaluationQuestionItem,
  EvaluationSummary,
  QuestionBankItem,
} from '../types/evaluationTypes';
import { evaluationApi } from '../services/evaluationApi';
import { QUESTION_TYPE_META, createBlankQuestionByType } from '../utils/evaluationConstants';

interface EvaluationCreatorModalProps {
  onClose: () => void;
  onCreated: (created: { evaluation: EvaluationSummary; questions: EvaluationQuestionItem[] }) => void;
}

type CreationMethod = 'document' | 'manual' | 'reuse';

export const EvaluationCreatorModal: React.FC<EvaluationCreatorModalProps> = ({
  onClose,
  onCreated,
}) => {
  const { t } = useTranslation();
  const [method, setMethod] = useState<CreationMethod>('document');
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [classGroup, setClassGroup] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(60);

  // Loaded sources from Simplify Learn + Bank + Past Evals
  const [sourcesLoading, setSourcesLoading] = useState(true);
  const [simplifyDocs, setSimplifyDocs] = useState<any[]>([]);
  const [learningSources, setLearningSources] = useState<any[]>([]);
  const [quizzes, setQuizzes] = useState<any[]>([]);
  const [pastEvals, setPastEvals] = useState<any[]>([]);
  const [bankItems, setBankItems] = useState<QuestionBankItem[]>([]);

  // Document workflow
  const [docPickerTab, setDocPickerTab] = useState<'my_docs' | 'sources' | 'upload'>('my_docs');
  const [selectedSimplifyDocId, setSelectedSimplifyDocId] = useState('');
  const [selectedSourceDocId, setSelectedSourceDocId] = useState('');
  const [resolvedSourceId, setResolvedSourceId] = useState('');
  const [sections, setSections] = useState<
    Array<{ index: number; reference: string; heading: string; preview: string; sentenceCount: number }>
  >([]);
  const [selectedSectionIndices, setSelectedSectionIndices] = useState<number[]>([]);
  const [questionCount, setQuestionCount] = useState(8);
  const [difficulty, setDifficulty] = useState<EvaluationDifficulty>('medium');
  const [questionTypeMode, setQuestionTypeMode] = useState<'mixed' | 'mcq' | 'mcq_multiple' | 'true_false' | 'short_answer'>('mixed');

  // Reuse workflow
  const [reuseKind, setReuseKind] = useState<'quiz' | 'bank' | 'past_eval'>('quiz');
  const [selectedQuizId, setSelectedQuizId] = useState('');
  const [selectedPastEvalId, setSelectedPastEvalId] = useState('');
  const [selectedBankIds, setSelectedBankIds] = useState<Set<string>>(new Set());

  // Draft reviewed questions
  const [draftQuestions, setDraftQuestions] = useState<EvaluationQuestionItem[]>([]);
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [sources, bank] = await Promise.all([
          evaluationApi.getCreationSources(),
          evaluationApi.listQuestionBank(),
        ]);
        if (!active) return;
        setSimplifyDocs(sources.simplifyDocuments || []);
        setLearningSources(sources.learningSources || []);
        setQuizzes(sources.quizzes || []);
        setPastEvals(sources.pastEvaluations || []);
        setBankItems(bank.items || []);
      } catch (e: any) {
        if (active) setErrorMsg(e?.message || t('simplifyEvaluation.creator.loadSourcesError'));
      } finally {
        if (active) setSourcesLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleLoadSections = async (payload: any) => {
    setErrorMsg(null);
    setBusyMessage(t('simplifyEvaluation.creator.analyzingMsg'));
    try {
      const res = await evaluationApi.resolveSourceSections(payload);
      setResolvedSourceId(res.sourceDocument.id);
      setSections(res.sections || []);
      setSelectedSectionIndices((res.sections || []).map((s) => s.index));
      if (!title.trim()) {
        setTitle(t('simplifyEvaluation.creator.evalPrefix', { name: res.sourceDocument.originalFilename.replace(/\.[^.]+$/, '') }));
      }
    } catch (e: any) {
      setErrorMsg(e?.message || t('simplifyEvaluation.creator.readDocError'));
    } finally {
      setBusyMessage(null);
    }
  };

  const handleUploadFile = async (file: File) => {
    setErrorMsg(null);
    setBusyMessage(t('simplifyEvaluation.creator.extractingFileMsg'));
    try {
      const ext = await extractContentFromFile(file);
      await handleLoadSections({
        extractedText: ext.rawText,
        originalFilename: file.name,
        mimeType: file.type || 'application/octet-stream',
        fileSize: file.size,
        pageCount: ext.summary?.pageCount || 1,
        usedOcr: false,
      });
    } catch (e: any) {
      setErrorMsg(e?.message || t('simplifyEvaluation.creator.extractFileError'));
      setBusyMessage(null);
    }
  };

  const handleGenerateQuestionsFromDoc = async () => {
    if (!resolvedSourceId) {
      setErrorMsg(t('simplifyEvaluation.creator.selectDocFirstError'));
      return;
    }
    setErrorMsg(null);
    setBusyMessage(t('simplifyEvaluation.creator.generatingMsg'));
    try {
      const res = await evaluationApi.generateQuestionsFromSource({
        sourceDocumentId: resolvedSourceId,
        questionCount,
        difficulty,
        questionTypeMode,
        selectedSectionIndices:
          selectedSectionIndices.length > 0 && selectedSectionIndices.length < sections.length
            ? selectedSectionIndices
            : undefined,
        subject,
        classLevel: classGroup,
      });
      setDraftQuestions((prev) => [...prev, ...(res.questions || [])]);
      if (!title.trim() && res.suggestedTitle) setTitle(res.suggestedTitle);
    } catch (e: any) {
      setErrorMsg(e?.message || t('simplifyEvaluation.creator.genError'));
    } finally {
      setBusyMessage(null);
    }
  };

  const handleImportQuiz = async () => {
    if (!selectedQuizId) return;
    setErrorMsg(null);
    setBusyMessage(t('simplifyEvaluation.creator.importingQuizMsg'));
    try {
      const res = await evaluationApi.importFromQuiz(selectedQuizId, subject, classGroup);
      setDraftQuestions((prev) => [...prev, ...(res.questions || [])]);
      if (!title.trim()) setTitle(t('simplifyEvaluation.creator.evalPrefix', { name: res.quizTitle }));
    } catch (e: any) {
      setErrorMsg(e?.message || t('simplifyEvaluation.creator.importQuizError'));
    } finally {
      setBusyMessage(null);
    }
  };

  const handleImportPastEval = async () => {
    if (!selectedPastEvalId) return;
    setErrorMsg(null);
    setBusyMessage(t('simplifyEvaluation.creator.importingEvalMsg'));
    try {
      const res = await evaluationApi.getEvaluation(selectedPastEvalId);
      const cloned = (res.questions || []).map((q, idx) => ({
        ...q,
        id: `eq_imp_${Date.now().toString(36)}_${idx}`,
      }));
      setDraftQuestions((prev) => [...prev, ...cloned]);
      if (!title.trim()) setTitle(`${res.evaluation.title} ${t('simplifyEvaluation.creator.newSessionSuffix')}`);
    } catch (e: any) {
      setErrorMsg(e?.message || t('simplifyEvaluation.creator.fetchEvalError'));
    } finally {
      setBusyMessage(null);
    }
  };

  const handleImportSelectedBank = () => {
    const chosen = bankItems.filter((b) => selectedBankIds.has(b.id));
    if (chosen.length === 0) return;
    const mapped: EvaluationQuestionItem[] = chosen.map((b, idx) => ({
      id: `eq_bk_${Date.now().toString(36)}_${idx}`,
      evaluationId: 'draft',
      position: draftQuestions.length + idx,
      questionType: b.questionType,
      prompt: b.prompt,
      points: b.points,
      difficulty: b.difficulty,
      subject: b.subject || subject,
      chapter: b.chapter,
      classLevel: b.classLevel || classGroup,
      sourceType: 'bank',
      sourceReference: b.sourceReference || t('simplifyEvaluation.creator.bankSourceRef'),
      sourceExcerpt: '',
      explanation: b.explanation,
      requiresManualGrading: b.requiresManualGrading,
      structureJson: b.structureJson,
      mediaUrl: b.mediaUrl,
      mediaCaption: b.mediaCaption,
      choices: b.choicesJson || [],
    }));
    setDraftQuestions((prev) => [...prev, ...mapped]);
    setSelectedBankIds(new Set());
  };

  const handleCreateEvaluation = async () => {
    const cleanTitle = title.trim() || t('simplifyEvaluation.creator.defaultTitle');
    const initialQuestions =
      draftQuestions.length > 0
        ? draftQuestions
        : [createBlankQuestionByType('qcu', 'draft', 0)];

    setErrorMsg(null);
    setBusyMessage(t('simplifyEvaluation.creator.creatingMsg'));
    try {
      const res = await evaluationApi.createEvaluation({
        title: cleanTitle,
        subject: subject.trim(),
        classGroup: classGroup.trim(),
        sourceDocumentId: resolvedSourceId || null,
        timezone: 'Africa/Porto-Novo',
        durationMinutes,
        questions: initialQuestions,
      });
      onCreated(res);
    } catch (e: any) {
      setErrorMsg(e?.message || t('simplifyEvaluation.creator.createError'));
      setBusyMessage(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
          <div>
            <h3 className="text-base sm:text-lg font-extrabold">
              {t('simplifyEvaluation.creator.modalTitle')}
            </h3>
            <p className="text-xs text-slate-300">
              {t('simplifyEvaluation.creator.modalSubtitle')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold cursor-pointer"
          >
            {t('simplifyEvaluation.creator.closeBtn')}
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {/* Basic Info */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {t('simplifyEvaluation.creator.titleLabel')}
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t('simplifyEvaluation.creator.titlePlaceholder')}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">{t('simplifyEvaluation.creator.subjectLabel')}</label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder={t('simplifyEvaluation.creator.subjectPlaceholder')}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {t('simplifyEvaluation.creator.classDurationLabel')}
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={classGroup}
                  onChange={(e) => setClassGroup(e.target.value)}
                  placeholder={t('simplifyEvaluation.creator.classPlaceholder')}
                  className="w-1/2 px-2.5 py-2 text-sm rounded-xl border border-slate-300 bg-white"
                />
                <input
                  type="number"
                  min={5}
                  max={480}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Math.max(5, Number(e.target.value || 60)))}
                  title={t('simplifyEvaluation.creator.durationTitle')}
                  className="w-1/2 px-2.5 py-2 text-sm rounded-xl border border-slate-300 bg-white tabular-nums"
                />
              </div>
            </div>
          </div>

          {/* 3 Creation Modes Tabs */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => setMethod('document')}
              className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                method === 'document'
                  ? 'border-blue-500 bg-blue-50 text-blue-950'
                  : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
              }`}
            >
              <div className="text-sm font-extrabold">{t('simplifyEvaluation.creator.methodDocTitle')}</div>
              <div className="text-xs opacity-80">
                {t('simplifyEvaluation.creator.methodDocDesc')}
              </div>
            </button>
            <button
              type="button"
              onClick={() => setMethod('reuse')}
              className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                method === 'reuse'
                  ? 'border-blue-500 bg-blue-50 text-blue-950'
                  : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
              }`}
            >
              <div className="text-sm font-extrabold">{t('simplifyEvaluation.creator.methodReuseTitle')}</div>
              <div className="text-xs opacity-80">
                {t('simplifyEvaluation.creator.methodReuseDesc')}
              </div>
            </button>
            <button
              type="button"
              onClick={() => setMethod('manual')}
              className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                method === 'manual'
                  ? 'border-blue-500 bg-blue-50 text-blue-950'
                  : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
              }`}
            >
              <div className="text-sm font-extrabold">{t('simplifyEvaluation.creator.methodManualTitle')}</div>
              <div className="text-xs opacity-80">
                {t('simplifyEvaluation.creator.methodManualDesc')}
              </div>
            </button>
          </div>

          {/* Method A: Document Bridge */}
          {method === 'document' && (
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-4">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setDocPickerTab('my_docs')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    docPickerTab === 'my_docs'
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-700'
                  }`}
                >
                  {t('simplifyEvaluation.creator.tabMyDocs', { count: simplifyDocs.length })}
                </button>
                <button
                  type="button"
                  onClick={() => setDocPickerTab('sources')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    docPickerTab === 'sources'
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-700'
                  }`}
                >
                  {t('simplifyEvaluation.creator.tabSources', { count: learningSources.length })}
                </button>
                <button
                  type="button"
                  onClick={() => setDocPickerTab('upload')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    docPickerTab === 'upload'
                      ? 'bg-slate-900 text-white'
                      : 'bg-white border border-slate-200 text-slate-700'
                  }`}
                >
                  {t('simplifyEvaluation.creator.tabUpload')}
                </button>
              </div>

              {sourcesLoading ? (
                <p className="text-xs text-slate-500">{t('simplifyEvaluation.creator.loadingDocs')}</p>
              ) : docPickerTab === 'my_docs' ? (
                <div className="flex flex-wrap gap-2">
                  <select
                    value={selectedSimplifyDocId}
                    onChange={(e) => setSelectedSimplifyDocId(e.target.value)}
                    className="flex-1 min-w-[220px] px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                  >
                    <option value="">{t('simplifyEvaluation.creator.selectSimplifyDocOpt')}</option>
                    {simplifyDocs.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.title} ({d.wordCount || 0} {t('simplifyEvaluation.creator.wordsSuffix')})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!selectedSimplifyDocId || Boolean(busyMessage)}
                    onClick={() => handleLoadSections({ simplifyDocumentId: selectedSimplifyDocId })}
                    className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                  >
                    {t('simplifyEvaluation.creator.analyzeChaptersBtn')}
                  </button>
                </div>
              ) : docPickerTab === 'sources' ? (
                <div className="flex flex-wrap gap-2">
                  <select
                    value={selectedSourceDocId}
                    onChange={(e) => setSelectedSourceDocId(e.target.value)}
                    className="flex-1 min-w-[220px] px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                  >
                    <option value="">{t('simplifyEvaluation.creator.selectSourceDocOpt')}</option>
                    {learningSources.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.originalFilename} ({s.pageCount || 1} p.)
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!selectedSourceDocId || Boolean(busyMessage)}
                    onClick={() => handleLoadSections({ sourceDocumentId: selectedSourceDocId })}
                    className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                  >
                    {t('simplifyEvaluation.creator.analyzeChaptersBtn')}
                  </button>
                </div>
              ) : (
                <div>
                  <input
                    type="file"
                    accept=".pdf,.docx,.doc,.pptx,.txt,.md,.csv"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleUploadFile(f);
                    }}
                    className="block w-full text-xs text-slate-700 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:bg-blue-600 file:text-white file:font-bold"
                  />
                </div>
              )}

              {sections.length > 0 && (
                <div className="space-y-3 pt-2 border-t border-slate-200">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700">
                      {t('simplifyEvaluation.creator.detectedSections', { selected: selectedSectionIndices.length, total: sections.length })}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedSectionIndices(
                          selectedSectionIndices.length === sections.length
                            ? []
                            : sections.map((s) => s.index)
                        )
                      }
                      className="text-xs font-bold text-blue-700 hover:underline cursor-pointer"
                    >
                      {t('simplifyEvaluation.creator.toggleAllBtn')}
                    </button>
                  </div>
                  <div className="max-h-40 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {sections.map((sec) => {
                      const checked = selectedSectionIndices.includes(sec.index);
                      return (
                        <label
                          key={sec.index}
                          className={`flex items-start gap-2 p-2 rounded-lg border text-xs cursor-pointer ${
                            checked ? 'bg-blue-50 border-blue-300' : 'bg-white border-slate-200'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setSelectedSectionIndices((prev) =>
                                checked
                                  ? prev.filter((i) => i !== sec.index)
                                  : [...prev, sec.index]
                              )
                            }
                          />
                          <div className="min-w-0">
                            <div className="font-bold text-slate-800 truncate">
                              {sec.reference} — {sec.heading}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">{sec.preview}</div>
                          </div>
                        </label>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        {t('simplifyEvaluation.creator.questionCountLabel')}
                      </label>
                      <input
                        type="number"
                        min={3}
                        max={30}
                        value={questionCount}
                        onChange={(e) =>
                          setQuestionCount(Math.max(3, Math.min(30, Number(e.target.value || 8))))
                        }
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        {t('simplifyEvaluation.creator.difficultyLabel')}
                      </label>
                      <select
                        value={difficulty}
                        onChange={(e) => setDifficulty(e.target.value as EvaluationDifficulty)}
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white"
                      >
                        <option value="easy">{t('simplifyEvaluation.difficulties.easy')}</option>
                        <option value="medium">{t('simplifyEvaluation.difficulties.mediumShort')}</option>
                        <option value="hard">{t('simplifyEvaluation.difficulties.hard')}</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        {t('simplifyEvaluation.creator.generatedFormatsLabel')}
                      </label>
                      <select
                        value={questionTypeMode}
                        onChange={(e) => setQuestionTypeMode(e.target.value as any)}
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white"
                      >
                        <option value="mixed">{t('simplifyEvaluation.creator.formatMixed')}</option>
                        <option value="mcq">{t('simplifyEvaluation.creator.formatMcq')}</option>
                        <option value="mcq_multiple">{t('simplifyEvaluation.creator.formatMcqMultiple')}</option>
                        <option value="true_false">{t('simplifyEvaluation.creator.formatTrueFalse')}</option>
                        <option value="short_answer">{t('simplifyEvaluation.creator.formatShortAnswer')}</option>
                      </select>
                    </div>
                    <button
                      type="button"
                      disabled={Boolean(busyMessage)}
                      onClick={handleGenerateQuestionsFromDoc}
                      className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                    >
                      {t('simplifyEvaluation.creator.generateAddBtn')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Method C: Reuse Quiz / Bank / Past Eval */}
          {method === 'reuse' && (
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-3">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setReuseKind('quiz')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    reuseKind === 'quiz' ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200'
                  }`}
                >
                  {t('simplifyEvaluation.creator.reuseQuizTab', { count: quizzes.length })}
                </button>
                <button
                  type="button"
                  onClick={() => setReuseKind('bank')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    reuseKind === 'bank' ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200'
                  }`}
                >
                  {t('simplifyEvaluation.creator.reuseBankTab', { count: bankItems.length })}
                </button>
                <button
                  type="button"
                  onClick={() => setReuseKind('past_eval')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    reuseKind === 'past_eval' ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200'
                  }`}
                >
                  {t('simplifyEvaluation.creator.reusePastEvalTab', { count: pastEvals.length })}
                </button>
              </div>

              {reuseKind === 'quiz' && (
                <div className="flex flex-wrap gap-2">
                  <select
                    value={selectedQuizId}
                    onChange={(e) => setSelectedQuizId(e.target.value)}
                    className="flex-1 min-w-[220px] px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                  >
                    <option value="">{t('simplifyEvaluation.creator.chooseQuizOpt')}</option>
                    {quizzes.map((q) => (
                      <option key={q.id} value={q.id}>
                        {q.title} ({q.questionCount || 0} {t('simplifyEvaluation.creator.questionsSuffix')})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!selectedQuizId || Boolean(busyMessage)}
                    onClick={handleImportQuiz}
                    className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
                  >
                    {t('simplifyEvaluation.creator.importQuestionsBtn')}
                  </button>
                </div>
              )}

              {reuseKind === 'past_eval' && (
                <div className="flex flex-wrap gap-2">
                  <select
                    value={selectedPastEvalId}
                    onChange={(e) => setSelectedPastEvalId(e.target.value)}
                    className="flex-1 min-w-[220px] px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
                  >
                    <option value="">{t('simplifyEvaluation.creator.choosePastEvalOpt')}</option>
                    {pastEvals.map((ev) => (
                      <option key={ev.id} value={ev.id}>
                        {ev.title} ({ev.questionCount} {t('simplifyEvaluation.creator.questionsSuffix')})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!selectedPastEvalId || Boolean(busyMessage)}
                    onClick={handleImportPastEval}
                    className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
                  >
                    {t('simplifyEvaluation.creator.importQuestionsBtn')}
                  </button>
                </div>
              )}

              {reuseKind === 'bank' && (
                <div className="space-y-2">
                  {bankItems.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      {t('simplifyEvaluation.creator.emptyBankMsg')}
                    </p>
                  ) : (
                    <>
                      <div className="max-h-40 overflow-y-auto space-y-1.5">
                        {bankItems.map((b) => {
                          const checked = selectedBankIds.has(b.id);
                          return (
                            <label
                              key={b.id}
                              className={`flex items-center gap-2 p-2 rounded-lg border text-xs cursor-pointer ${
                                checked ? 'bg-blue-50 border-blue-300' : 'bg-white border-slate-200'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => {
                                  const next = new Set(selectedBankIds);
                                  if (next.has(b.id)) next.delete(b.id);
                                  else next.add(b.id);
                                  setSelectedBankIds(next);
                                }}
                              />
                              <span>{QUESTION_TYPE_META[b.questionType]?.emoji}</span>
                              <span className="flex-1 font-semibold truncate">{b.prompt}</span>
                              <span className="text-slate-500">{b.subject || b.chapter}</span>
                            </label>
                          );
                        })}
                      </div>
                      <button
                        type="button"
                        disabled={selectedBankIds.size === 0}
                        onClick={handleImportSelectedBank}
                        className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                      >
                        {t('simplifyEvaluation.creator.addSelectedBankBtn', { count: selectedBankIds.size })}
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Method B quick helper */}
          {method === 'manual' && (
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-700 flex items-center justify-between gap-3">
              <span>
                {t('simplifyEvaluation.creator.manualHelperText')}
              </span>
              <button
                type="button"
                onClick={() =>
                  setDraftQuestions((prev) => [
                    ...prev,
                    createBlankQuestionByType('qcu', 'draft', prev.length),
                  ])
                }
                className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 font-bold hover:bg-slate-100 shrink-0 cursor-pointer"
              >
                {t('simplifyEvaluation.creator.preAddQuestionBtn')}
              </button>
            </div>
          )}

          {/* Draft Questions Preview before Saving */}
          {draftQuestions.length > 0 && (
            <div className="space-y-2 border-t border-slate-200 pt-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-extrabold text-slate-800">
                  {t('simplifyEvaluation.creator.draftPreviewTitle', { count: draftQuestions.length })}
                </h4>
                <button
                  type="button"
                  onClick={() => setDraftQuestions([])}
                  className="text-xs font-bold text-rose-600 hover:underline cursor-pointer"
                >
                  {t('simplifyEvaluation.creator.clearSelectionBtn')}
                </button>
              </div>
              <div className="max-h-52 overflow-y-auto space-y-2">
                {draftQuestions.map((dq, i) => (
                  <div
                    key={dq.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-slate-200 bg-white text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span className="font-bold text-slate-500">Q{i + 1}</span>
                      <span>{QUESTION_TYPE_META[dq.questionType]?.emoji}</span>
                      <input
                        type="text"
                        value={dq.prompt}
                        onChange={(e) => {
                          const next = [...draftQuestions];
                          next[i] = { ...dq, prompt: e.target.value };
                          setDraftQuestions(next);
                        }}
                        className="flex-1 px-2 py-1 rounded border border-slate-200 font-medium"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setDraftQuestions((prev) => prev.filter((_, idx) => idx !== i))
                      }
                      className="text-rose-600 px-2 py-1 cursor-pointer"
                    >
                      🗑️
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {busyMessage && (
            <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs font-semibold text-blue-800">
              ⏳ {busyMessage}
            </div>
          )}
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
              ⚠️ {errorMsg}
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            {t('simplifyEvaluation.creator.cancelBtn')}
          </button>
          <button
            type="button"
            disabled={Boolean(busyMessage)}
            onClick={handleCreateEvaluation}
            className="px-5 py-2 rounded-xl bg-blue-600 text-white text-xs font-extrabold hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
          >
            {t('simplifyEvaluation.creator.createOpenEditorBtn', { count: draftQuestions.length || 1 })}
          </button>
        </div>
      </div>
    </div>
  );
};
