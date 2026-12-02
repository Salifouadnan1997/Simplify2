import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { EvaluationQuestionType, QuestionBankItem } from '../types/evaluationTypes';
import { evaluationApi } from '../services/evaluationApi';
import {
  ALL_QUESTION_TYPES,
  QUESTION_TYPE_META,
  createBlankQuestionByType,
} from '../utils/evaluationConstants';

export const QuestionBankPanel: React.FC = () => {
  const { t } = useTranslation();
  const [items, setItems] = useState<QuestionBankItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [difficultyFilter, setDifficultyFilter] = useState('');
  const [showNewForm, setShowNewForm] = useState(false);

  const [newType, setNewType] = useState<EvaluationQuestionType>('qcu');
  const [newPrompt, setNewPrompt] = useState('');
  const [newSubject, setNewSubject] = useState('');
  const [newChapter, setNewChapter] = useState('');
  const [newDifficulty, setNewDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [newPoints, setNewPoints] = useState(1);

  const loadItems = async () => {
    setLoading(true);
    try {
      const filters: Record<string, string> = {};
      if (search.trim()) filters.search = search.trim();
      if (subjectFilter.trim()) filters.subject = subjectFilter.trim();
      if (typeFilter) filters.questionType = typeFilter;
      if (difficultyFilter) filters.difficulty = difficultyFilter;
      const res = await evaluationApi.listQuestionBank(filters);
      setItems(res.items || []);
    } catch {
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadItems();
  }, [typeFilter, difficultyFilter]);

  const handleCreateQuick = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPrompt.trim()) return;
    const blank = createBlankQuestionByType(newType, 'bank', 0);
    await evaluationApi.saveQuestionBankItem({
      questionType: newType,
      prompt: newPrompt.trim(),
      points: newPoints,
      difficulty: newDifficulty,
      subject: newSubject.trim(),
      chapter: newChapter.trim(),
      structureJson: blank.structureJson,
      choicesJson: blank.choices,
      requiresManualGrading: blank.requiresManualGrading,
    });
    setNewPrompt('');
    setShowNewForm(false);
    await loadItems();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-200">
        <div>
          <h3 className="text-base font-extrabold text-slate-900">
            {t('simplifyEvaluation.bank.title')}
          </h3>
          <p className="text-xs text-slate-500">
            {t('simplifyEvaluation.bank.subtitle')}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowNewForm(!showNewForm)}
          className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 cursor-pointer"
        >
          {showNewForm ? t('simplifyEvaluation.bank.closeBtn') : t('simplifyEvaluation.bank.newBtn')}
        </button>
      </div>

      {showNewForm && (
        <form
          onSubmit={handleCreateQuick}
          className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <select
              value={newType}
              onChange={(e) => setNewType(e.target.value as EvaluationQuestionType)}
              className="px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 bg-white"
            >
              {ALL_QUESTION_TYPES.map((qt) => (
                <option key={qt} value={qt}>
                  {QUESTION_TYPE_META[qt].emoji} {t(`simplifyEvaluation.questionTypes.${qt}.label`, { defaultValue: QUESTION_TYPE_META[qt].label })}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={newSubject}
              onChange={(e) => setNewSubject(e.target.value)}
              placeholder={t('simplifyEvaluation.bank.subjectPlaceholder')}
              className="px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
            />
            <input
              type="text"
              value={newChapter}
              onChange={(e) => setNewChapter(e.target.value)}
              placeholder={t('simplifyEvaluation.bank.chapterPlaceholder')}
              className="px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
            />
            <div className="flex gap-2">
              <select
                value={newDifficulty}
                onChange={(e) => setNewDifficulty(e.target.value as any)}
                className="flex-1 px-2 py-2 text-xs rounded-xl border border-slate-300 bg-white"
              >
                <option value="easy">{t('simplifyEvaluation.difficulties.easy')}</option>
                <option value="medium">{t('simplifyEvaluation.difficulties.mediumShort')}</option>
                <option value="hard">{t('simplifyEvaluation.difficulties.hard')}</option>
              </select>
              <input
                type="number"
                min={0.5}
                step={0.5}
                value={newPoints}
                onChange={(e) => setNewPoints(Math.max(0.5, Number(e.target.value || 1)))}
                className="w-16 px-2 py-2 text-xs rounded-xl border border-slate-300 bg-white tabular-nums"
              />
            </div>
          </div>
          <textarea
            rows={2}
            value={newPrompt}
            onChange={(e) => setNewPrompt(e.target.value)}
            placeholder={t('simplifyEvaluation.bank.promptPlaceholder')}
            required
            className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 bg-white"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
          >
            {t('simplifyEvaluation.bank.saveBtn')}
          </button>
        </form>
      )}

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 bg-white p-3 rounded-2xl border border-slate-200">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && loadItems()}
          placeholder={t('simplifyEvaluation.bank.searchPlaceholder')}
          className="px-3 py-2 text-xs rounded-xl border border-slate-300"
        />
        <input
          type="text"
          value={subjectFilter}
          onChange={(e) => setSubjectFilter(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && loadItems()}
          placeholder={t('simplifyEvaluation.bank.subjectFilterPlaceholder')}
          className="px-3 py-2 text-xs rounded-xl border border-slate-300"
        />
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="px-3 py-2 text-xs rounded-xl border border-slate-300 bg-slate-50"
        >
          <option value="">{t('simplifyEvaluation.bank.allFormats')}</option>
          {ALL_QUESTION_TYPES.map((qt) => (
            <option key={qt} value={qt}>
              {QUESTION_TYPE_META[qt].emoji} {t(`simplifyEvaluation.questionTypes.${qt}.label`, { defaultValue: QUESTION_TYPE_META[qt].label })}
            </option>
          ))}
        </select>
        <div className="flex gap-2">
          <select
            value={difficultyFilter}
            onChange={(e) => setDifficultyFilter(e.target.value)}
            className="flex-1 px-3 py-2 text-xs rounded-xl border border-slate-300 bg-slate-50"
          >
            <option value="">{t('simplifyEvaluation.bank.allDifficulties')}</option>
            <option value="easy">{t('simplifyEvaluation.difficulties.easy')}</option>
            <option value="medium">{t('simplifyEvaluation.difficulties.mediumShort')}</option>
            <option value="hard">{t('simplifyEvaluation.difficulties.hard')}</option>
          </select>
          <button
            type="button"
            onClick={loadItems}
            className="px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
          >
            {t('simplifyEvaluation.bank.filterBtn')}
          </button>
        </div>
      </div>

      {loading ? (
        <p className="text-xs text-slate-500 p-4">{t('simplifyEvaluation.bank.loading')}</p>
      ) : items.length === 0 ? (
        <div className="p-8 rounded-2xl border border-dashed border-slate-300 bg-white text-center text-sm text-slate-500">
          {t('simplifyEvaluation.bank.empty')}
        </div>
      ) : (
        <div className="space-y-2">
          {items.map((item) => (
            <div
              key={item.id}
              className="p-3.5 rounded-2xl bg-white border border-slate-200 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span>{QUESTION_TYPE_META[item.questionType]?.emoji}</span>
                  <span className="font-bold text-slate-700">
                    {t(`simplifyEvaluation.questionTypes.${item.questionType}.label`, { defaultValue: QUESTION_TYPE_META[item.questionType]?.label })}
                  </span>
                  {item.subject && (
                    <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 font-semibold">
                      {item.subject}
                    </span>
                  )}
                  {item.chapter && (
                    <span className="text-slate-500 font-medium">{item.chapter}</span>
                  )}
                  <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 tabular-nums font-bold">
                    {item.points} {t('simplifyEvaluation.bank.pointUnit')}
                  </span>
                </div>
                <p className="text-sm font-semibold text-slate-900">{item.prompt}</p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await evaluationApi.deleteQuestionBankItem(item.id);
                  loadItems();
                }}
                className="px-2.5 py-1.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold hover:bg-rose-100 cursor-pointer"
              >
                {t('simplifyEvaluation.bank.deleteBtn')}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
