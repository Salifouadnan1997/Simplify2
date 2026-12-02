import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  EvaluationDifficulty,
  EvaluationQuestionItem,
  EvaluationQuestionType,
} from '../types/evaluationTypes';
import {
  ALL_QUESTION_TYPES,
  QUESTION_TYPE_META,
  VISUAL_BOARD_PRESETS,
  createBlankQuestionByType,
} from '../utils/evaluationConstants';
import { VisualBoardCanvas } from './VisualBoardCanvas';

interface QuestionEditorCardProps {
  question: EvaluationQuestionItem;
  index: number;
  total: number;
  onChange: (updated: EvaluationQuestionItem) => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onSaveToBank?: (q: EvaluationQuestionItem) => void;
  onRegenerate?: () => void;
  regenerating?: boolean;
}

export const QuestionEditorCard: React.FC<QuestionEditorCardProps> = ({
  question,
  index,
  total,
  onChange,
  onMoveUp,
  onMoveDown,
  onDuplicate,
  onDelete,
  onSaveToBank,
  onRegenerate,
  regenerating,
}) => {
  const { t } = useTranslation();
  const [isExpanded, setIsExpanded] = useState<boolean>(index === 0);
  const [savedBankToast, setSavedBankToast] = useState(false);

  const meta = QUESTION_TYPE_META[question.questionType];
  const presetLabelMap: Record<string, string> = {
    benin_departments: t('simplifyEvaluation.canvas.beninTitle'),
    africa_regions: t('simplifyEvaluation.canvas.africaTitle'),
    plant_cell: t('simplifyEvaluation.canvas.plantCellTitle'),
    electrical_circuit: t('simplifyEvaluation.canvas.circuitTitle'),
  };

  const updateStructure = (patch: Record<string, any>) => {
    onChange({
      ...question,
      structureJson: { ...(question.structureJson || {}), ...patch },
    });
  };

  const handleTypeChange = (nextType: EvaluationQuestionType) => {
    const template = createBlankQuestionByType(nextType, question.evaluationId, question.position);
    onChange({
      ...template,
      id: question.id,
      prompt: question.prompt || template.prompt,
      points: question.points || template.points,
      chapter: question.chapter,
      subject: question.subject,
      classLevel: question.classLevel,
      explanation: question.explanation,
    });
  };

  const handleImageUpload = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      onChange({ ...question, mediaUrl: String(reader.result || '') });
    };
    reader.readAsDataURL(file);
  };

  const syncTemplateBlanks = (templateText: string) => {
    const matches = Array.from(templateText.matchAll(/\{\{([^}]+)\}\}/g));
    const blanks = matches.map((m, i) => ({
      id: `b${i + 1}`,
      label: t('simplifyEvaluation.qCard.blankLabel', { num: i + 1 }),
      acceptedAnswers: m[1]
        .split('|')
        .map((s) => s.trim())
        .filter(Boolean),
      caseSensitive: false,
    }));
    updateStructure({
      templateText,
      blanks: blanks.length > 0 ? blanks : question.structureJson?.blanks || [],
    });
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
      {/* Compact Header Bar */}
      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setIsExpanded(!isExpanded)}
          className="flex items-center gap-2.5 text-left flex-1 min-w-0 cursor-pointer"
        >
          <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white text-xs font-bold tabular-nums shrink-0">
            Q{index + 1}
          </span>
          <span className="text-sm shrink-0" title={t(`simplifyEvaluation.questionTypes.${question.questionType}.label`, { defaultValue: meta.label })}>
            {meta.emoji}
          </span>
          <span className="text-sm font-semibold text-slate-800 truncate">
            {question.prompt || t('simplifyEvaluation.qCard.emptyPrompt')}
          </span>
        </button>

        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 text-xs font-bold tabular-nums">
            {question.points} {question.points > 1 ? t('simplifyEvaluation.preview.pointPlural') : t('simplifyEvaluation.preview.pointSingular')}
          </span>
          <button
            type="button"
            disabled={index === 0}
            onClick={onMoveUp}
            title={t('simplifyEvaluation.qCard.moveUpTitle')}
            className="px-2 py-1 text-xs rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
          >
            ⬆️
          </button>
          <button
            type="button"
            disabled={index === total - 1}
            onClick={onMoveDown}
            title={t('simplifyEvaluation.qCard.moveDownTitle')}
            className="px-2 py-1 text-xs rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
          >
            ⬇️
          </button>
          <button
            type="button"
            onClick={onDuplicate}
            title={t('simplifyEvaluation.qCard.duplicateTitle')}
            className="px-2 py-1 text-xs rounded-lg border border-slate-200 bg-white hover:bg-slate-100 cursor-pointer"
          >
            📄
          </button>
          {onRegenerate && (
            <button
              type="button"
              disabled={regenerating}
              onClick={onRegenerate}
              title={t('simplifyEvaluation.qCard.regenerateTitle')}
              className="px-2 py-1 text-xs rounded-lg border border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100 disabled:opacity-40 cursor-pointer"
            >
              {regenerating ? '⏳' : t('simplifyEvaluation.qCard.regenerateBtn')}
            </button>
          )}
          {onSaveToBank && (
            <button
              type="button"
              onClick={() => {
                onSaveToBank(question);
                setSavedBankToast(true);
                setTimeout(() => setSavedBankToast(false), 1800);
              }}
              title={t('simplifyEvaluation.qCard.saveToBankTitle')}
              className="px-2 py-1 text-xs rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 cursor-pointer"
            >
              {savedBankToast ? t('simplifyEvaluation.qCard.savedToBankBtn') : t('simplifyEvaluation.qCard.bankBtn')}
            </button>
          )}
          <button
            type="button"
            onClick={onDelete}
            title={t('simplifyEvaluation.qCard.deleteTitle')}
            className="px-2 py-1 text-xs rounded-lg border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 cursor-pointer"
          >
            🗑️
          </button>
          <button
            type="button"
            onClick={() => setIsExpanded(!isExpanded)}
            className="px-2.5 py-1 text-xs font-bold rounded-lg border border-slate-300 bg-white hover:bg-slate-100 cursor-pointer"
          >
            {isExpanded ? t('simplifyEvaluation.qCard.collapseBtn') : t('simplifyEvaluation.qCard.expandBtn')}
          </button>
        </div>
      </div>

      {isExpanded && (
        <div className="p-4 space-y-4">
          {/* Metadata Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                {t('simplifyEvaluation.qCard.questionTypeLabel')}
              </label>
              <select
                value={question.questionType}
                onChange={(e) => handleTypeChange(e.target.value as EvaluationQuestionType)}
                className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {ALL_QUESTION_TYPES.map((qt) => (
                  <option key={qt} value={qt}>
                    {QUESTION_TYPE_META[qt].emoji} {t(`simplifyEvaluation.questionTypes.${qt}.label`, { defaultValue: QUESTION_TYPE_META[qt].label })}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">{t('simplifyEvaluation.qCard.pointsLabel')}</label>
              <input
                type="number"
                min={0.25}
                step={0.25}
                value={question.points}
                onChange={(e) =>
                  onChange({ ...question, points: Math.max(0.25, Number(e.target.value || 1)) })
                }
                className="w-full px-3 py-2 text-xs font-semibold tabular-nums rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">{t('simplifyEvaluation.qCard.difficultyLabel')}</label>
              <select
                value={question.difficulty}
                onChange={(e) =>
                  onChange({ ...question, difficulty: e.target.value as EvaluationDifficulty })
                }
                className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="easy">🟢 {t('simplifyEvaluation.difficulties.easy')}</option>
                <option value="medium">🟡 {t('simplifyEvaluation.difficulties.mediumShort')}</option>
                <option value="hard">🔴 {t('simplifyEvaluation.difficulties.hard')}</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                {t('simplifyEvaluation.qCard.chapterLabel')}
              </label>
              <input
                type="text"
                value={question.chapter}
                onChange={(e) => onChange({ ...question, chapter: e.target.value })}
                placeholder={t('simplifyEvaluation.qCard.chapterPlaceholder')}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          {/* Prompt */}
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              {t('simplifyEvaluation.qCard.promptLabel')}
            </label>
            <textarea
              rows={2}
              value={question.prompt}
              onChange={(e) => onChange({ ...question, prompt: e.target.value })}
              placeholder={t('simplifyEvaluation.qCard.promptPlaceholder')}
              className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* Type-specific Editors */}
          {(question.questionType === 'qcu' ||
            question.questionType === 'qcm' ||
            question.questionType === 'true_false') && (
            <div className="space-y-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700">
                  {t('simplifyEvaluation.qCard.choicesHeader', {
                    hint: question.questionType === 'qcm' ? t('simplifyEvaluation.qCard.choicesHintMulti') : t('simplifyEvaluation.qCard.choicesHintSingle'),
                  })}
                </span>
                {question.questionType === 'qcm' && (
                  <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={Boolean(question.structureJson?.partialCredit)}
                      onChange={(e) => updateStructure({ partialCredit: e.target.checked })}
                    />
                    {t('simplifyEvaluation.qCard.partialCreditLabel')}
                  </label>
                )}
              </div>

              {question.choices.map((ch, cIdx) => (
                <div key={ch.id} className="flex items-center gap-2">
                  <input
                    type={question.questionType === 'qcm' ? 'checkbox' : 'radio'}
                    name={`correct_${question.id}`}
                    checked={ch.isCorrect}
                    onChange={() => {
                      const nextChoices = question.choices.map((item, idx) =>
                        question.questionType === 'qcm'
                          ? idx === cIdx
                            ? { ...item, isCorrect: !item.isCorrect }
                            : item
                          : { ...item, isCorrect: idx === cIdx }
                      );
                      onChange({ ...question, choices: nextChoices });
                    }}
                  />
                  <input
                    type="text"
                    value={ch.choiceText}
                    onChange={(e) => {
                      const next = question.choices.map((item, idx) =>
                        idx === cIdx ? { ...item, choiceText: e.target.value } : item
                      );
                      onChange({ ...question, choices: next });
                    }}
                    className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white"
                  />
                  {question.questionType !== 'true_false' && question.choices.length > 2 && (
                    <button
                      type="button"
                      onClick={() =>
                        onChange({
                          ...question,
                          choices: question.choices.filter((_, idx) => idx !== cIdx),
                        })
                      }
                      className="text-xs text-rose-600 px-2 py-1 cursor-pointer"
                    >
                      ✖️
                    </button>
                  )}
                </div>
              ))}

              {question.questionType !== 'true_false' && (
                <button
                  type="button"
                  onClick={() =>
                    onChange({
                      ...question,
                      choices: [
                        ...question.choices,
                        {
                          id: `${question.id}_c${Date.now().toString(36)}`,
                          position: question.choices.length,
                          choiceText: t('simplifyEvaluation.qCard.defaultOptionText', { num: question.choices.length + 1 }),
                          isCorrect: false,
                        },
                      ],
                    })
                  }
                  className="text-xs font-bold text-blue-700 hover:underline cursor-pointer"
                >
                  {t('simplifyEvaluation.qCard.addOptionBtn')}
                </button>
              )}
            </div>
          )}

          {question.questionType === 'fill_blank' && (
            <div className="space-y-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
              <label className="block text-xs font-bold text-slate-700">
                {t('simplifyEvaluation.qCard.fillBlankHelpPrefix')} <code className="bg-white px-1 rounded">{`{{mot}}`}</code> {t('simplifyEvaluation.qCard.fillBlankHelpSuffix')}
              </label>
              <textarea
                rows={2}
                value={question.structureJson?.templateText || ''}
                onChange={(e) => syncTemplateBlanks(e.target.value)}
                placeholder={t('simplifyEvaluation.qCard.fillBlankPlaceholder')}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white"
              />
              {(question.structureJson?.templateText || '').trim() && (
                /\{\{[^}]+\}\}/.test(question.structureJson?.templateText || '') ? (
                  <div className="p-2.5 rounded-lg bg-blue-50/70 border border-blue-200 text-xs text-slate-800">
                    <span className="font-bold text-blue-800">{t('simplifyEvaluation.qCard.candidateRenderLabel')}</span>
                    {(question.structureJson?.templateText || '').replace(
                      /\{\{[^}]+\}\}/g,
                      '[ _____ ]'
                    )}
                  </div>
                ) : (
                  <div className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800 font-semibold">
                    {t('simplifyEvaluation.qCard.noBlankWarning')}
                  </div>
                )
              )}
              <div className="space-y-1.5">
                {(question.structureJson?.blanks || []).map((b, bIdx) => (
                  <div key={b.id} className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-bold text-slate-600">{t('simplifyEvaluation.qCard.blankItemLabel', { num: bIdx + 1 })}</span>
                    <input
                      type="text"
                      value={(b.acceptedAnswers || []).join(' | ')}
                      onChange={(e) => {
                        const nextBlanks = [...(question.structureJson?.blanks || [])];
                        nextBlanks[bIdx] = {
                          ...b,
                          acceptedAnswers: e.target.value
                            .split('|')
                            .map((s) => s.trim())
                            .filter(Boolean),
                        };
                        updateStructure({ blanks: nextBlanks });
                      }}
                      placeholder={t('simplifyEvaluation.qCard.acceptedAnswersPipePlaceholder')}
                      className="flex-1 px-2.5 py-1 rounded-lg border border-slate-300 bg-white"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {question.questionType === 'short_answer' && (
            <div className="space-y-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
              <label className="flex items-center gap-2 text-xs font-bold text-slate-700">
                <input
                  type="checkbox"
                  checked={Boolean(question.requiresManualGrading || question.structureJson?.requiresManualReview)}
                  onChange={(e) => {
                    updateStructure({ requiresManualReview: e.target.checked });
                    onChange({
                      ...question,
                      requiresManualGrading: e.target.checked,
                      structureJson: {
                        ...(question.structureJson || {}),
                        requiresManualReview: e.target.checked,
                      },
                    });
                  }}
                />
                {t('simplifyEvaluation.qCard.requireManualReview')}
              </label>
              <input
                type="text"
                value={(question.structureJson?.acceptedAnswers || []).join(' | ')}
                onChange={(e) =>
                  updateStructure({
                    acceptedAnswers: e.target.value
                      .split('|')
                      .map((s) => s.trim())
                      .filter(Boolean),
                  })
                }
                placeholder={t('simplifyEvaluation.qCard.shortAcceptedPlaceholder')}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white"
              />
            </div>
          )}

          {question.questionType === 'essay' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">{t('simplifyEvaluation.qCard.minWordsLabel')}</label>
                <input
                  type="number"
                  value={question.structureJson?.minWords ?? 50}
                  onChange={(e) => updateStructure({ minWords: Number(e.target.value || 0) })}
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">{t('simplifyEvaluation.qCard.maxWordsLabel')}</label>
                <input
                  type="number"
                  value={question.structureJson?.maxWords ?? 500}
                  onChange={(e) => updateStructure({ maxWords: Number(e.target.value || 0) })}
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  {t('simplifyEvaluation.qCard.rubricLabel')}
                </label>
                <textarea
                  rows={2}
                  value={question.structureJson?.rubricGuidelines || ''}
                  onChange={(e) => updateStructure({ rubricGuidelines: e.target.value })}
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white"
                />
              </div>
            </div>
          )}

          {question.questionType === 'numeric' && (
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">{t('simplifyEvaluation.qCard.expectedValueLabel')}</label>
                <input
                  type="number"
                  step="any"
                  value={question.structureJson?.expectedNumber ?? 0}
                  onChange={(e) => updateStructure({ expectedNumber: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">{t('simplifyEvaluation.qCard.toleranceLabel')}</label>
                <input
                  type="number"
                  step="any"
                  min={0}
                  value={question.structureJson?.tolerance ?? 0}
                  onChange={(e) => updateStructure({ tolerance: Math.max(0, Number(e.target.value || 0)) })}
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">{t('simplifyEvaluation.qCard.toleranceTypeLabel')}</label>
                <select
                  value={question.structureJson?.toleranceType || 'absolute'}
                  onChange={(e) => updateStructure({ toleranceType: e.target.value })}
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white"
                >
                  <option value="absolute">{t('simplifyEvaluation.qCard.toleranceAbs')}</option>
                  <option value="percent">{t('simplifyEvaluation.qCard.tolerancePercent')}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">{t('simplifyEvaluation.qCard.unitLabel')}</label>
                <input
                  type="text"
                  value={question.structureJson?.unitLabel || ''}
                  onChange={(e) => updateStructure({ unitLabel: e.target.value })}
                  placeholder={t('simplifyEvaluation.qCard.unitPlaceholder')}
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white"
                />
              </div>
            </div>
          )}

          {question.questionType === 'matching' && (
            <div className="space-y-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-xs font-bold text-slate-700">{t('simplifyEvaluation.qCard.pairsHeader')}</span>
              {(question.structureJson?.pairs || []).map((p, pIdx) => (
                <div key={p.id} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={p.left}
                    onChange={(e) => {
                      const next = [...(question.structureJson?.pairs || [])];
                      next[pIdx] = { ...p, left: e.target.value };
                      updateStructure({ pairs: next });
                    }}
                    placeholder={t('simplifyEvaluation.qCard.leftItemPlaceholder')}
                    className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white"
                  />
                  <span className="text-xs font-bold">➡️</span>
                  <input
                    type="text"
                    value={p.right}
                    onChange={(e) => {
                      const next = [...(question.structureJson?.pairs || [])];
                      next[pIdx] = { ...p, right: e.target.value };
                      updateStructure({ pairs: next });
                    }}
                    placeholder={t('simplifyEvaluation.qCard.rightItemPlaceholder')}
                    className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      updateStructure({
                        pairs: (question.structureJson?.pairs || []).filter((_, i) => i !== pIdx),
                      })
                    }
                    className="text-xs text-rose-600 cursor-pointer"
                  >
                    ✖️
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  updateStructure({
                    pairs: [
                      ...(question.structureJson?.pairs || []),
                      { id: `p_${Date.now()}`, left: t('simplifyEvaluation.qCard.newPairLeft'), right: t('simplifyEvaluation.qCard.newPairRight') },
                    ],
                  })
                }
                className="text-xs font-bold text-blue-700 hover:underline cursor-pointer"
              >
                {t('simplifyEvaluation.qCard.addPairBtn')}
              </button>
            </div>
          )}

          {question.questionType === 'ordering' && (
            <div className="space-y-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
              <span className="text-xs font-bold text-slate-700">
                {t('simplifyEvaluation.qCard.orderingHeader')}
              </span>
              {(question.structureJson?.orderedItems || []).map((item, iIdx) => (
                <div key={item.id} className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-500 w-6">{iIdx + 1}.</span>
                  <input
                    type="text"
                    value={item.text}
                    onChange={(e) => {
                      const next = [...(question.structureJson?.orderedItems || [])];
                      next[iIdx] = { ...item, text: e.target.value };
                      updateStructure({ orderedItems: next });
                    }}
                    className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      updateStructure({
                        orderedItems: (question.structureJson?.orderedItems || []).filter(
                          (_, i) => i !== iIdx
                        ),
                      })
                    }
                    className="text-xs text-rose-600 cursor-pointer"
                  >
                    ✖️
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  updateStructure({
                    orderedItems: [
                      ...(question.structureJson?.orderedItems || []),
                      { id: `o_${Date.now()}`, text: t('simplifyEvaluation.qCard.defaultStepLabel', { num: (question.structureJson?.orderedItems?.length || 0) + 1 }) },
                    ],
                  })
                }
                className="text-xs font-bold text-blue-700 hover:underline cursor-pointer"
              >
                {t('simplifyEvaluation.qCard.addStepBtn')}
              </button>
            </div>
          )}

          {(question.questionType === 'image_question' ||
            question.questionType === 'geo_map' ||
            question.questionType === 'science_diagram') && (
            <div className="space-y-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    {t('simplifyEvaluation.qCard.responseModeLabel')}
                  </label>
                  <select
                    value={question.structureJson?.responseSubMode || 'zone_labels'}
                    onChange={(e) => updateStructure({ responseSubMode: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white"
                  >
                    <option value="zone_labels">{t('simplifyEvaluation.qCard.subModeZoneLabels')}</option>
                    <option value="qcu">{t('simplifyEvaluation.qCard.subModeQcu')}</option>
                    <option value="short_answer">{t('simplifyEvaluation.qCard.subModeShort')}</option>
                    <option value="essay">{t('simplifyEvaluation.qCard.subModeEssay')}</option>
                  </select>
                </div>

                {question.questionType !== 'image_question' && (
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">
                      {t('simplifyEvaluation.qCard.presetBackgroundLabel')}
                    </label>
                    <select
                      value={
                        question.questionType === 'geo_map'
                          ? question.structureJson?.mapPresetId || ''
                          : question.structureJson?.diagramPresetId || ''
                      }
                      onChange={(e) => {
                        const preset = VISUAL_BOARD_PRESETS.find((p) => p.id === e.target.value);
                        if (question.questionType === 'geo_map') {
                          updateStructure({
                            mapPresetId: e.target.value,
                            zones: preset ? preset.defaultZones : question.structureJson?.zones,
                          });
                        } else {
                          updateStructure({
                            diagramPresetId: e.target.value,
                            zones: preset ? preset.defaultZones : question.structureJson?.zones,
                          });
                        }
                      }}
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white"
                    >
                      <option value="">{t('simplifyEvaluation.qCard.customOption')}</option>
                      {VISUAL_BOARD_PRESETS.filter(
                        (p) => p.category === question.questionType
                      ).map((p) => (
                        <option key={p.id} value={p.id}>
                          {presetLabelMap[p.id] || p.title}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    {t('simplifyEvaluation.qCard.uploadImageLabel')}
                  </label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleImageUpload(f);
                    }}
                    className="w-full text-xs"
                  />
                </div>
              </div>

              <VisualBoardCanvas
                presetId={
                  question.questionType === 'geo_map'
                    ? question.structureJson?.mapPresetId
                    : question.questionType === 'science_diagram'
                    ? question.structureJson?.diagramPresetId
                    : undefined
                }
                mediaUrl={question.mediaUrl}
                mediaCaption={question.mediaCaption}
                zones={
                  question.structureJson?.responseSubMode === 'zone_labels'
                    ? question.structureJson?.zones || []
                    : []
                }
                interactivePinMode={question.structureJson?.responseSubMode === 'zone_labels'}
                onAddOrMovePin={(xPercent, yPercent) => {
                  const zones = question.structureJson?.zones || [];
                  updateStructure({
                    zones: [
                      ...zones,
                      {
                        id: `z_${Date.now().toString(36)}`,
                        label: t('simplifyEvaluation.qCard.defaultPinLabel', { num: zones.length + 1 }),
                        xPercent,
                        yPercent,
                        expectedAnswer: t('simplifyEvaluation.qCard.defaultPinAnswer', { num: zones.length + 1 }),
                      },
                    ],
                  });
                }}
              />

              {question.structureJson?.responseSubMode === 'zone_labels' && (
                <div className="space-y-1.5">
                  <p className="text-xs text-slate-500">
                    {t('simplifyEvaluation.qCard.pinHint')}
                  </p>
                  {(question.structureJson?.zones || []).map((z, zIdx) => (
                    <div key={z.id} className="flex flex-wrap items-center gap-2 text-xs">
                      <input
                        type="text"
                        value={z.label}
                        onChange={(e) => {
                          const next = [...(question.structureJson?.zones || [])];
                          next[zIdx] = { ...z, label: e.target.value };
                          updateStructure({ zones: next });
                        }}
                        placeholder={t('simplifyEvaluation.qCard.pinNamePlaceholder')}
                        className="w-36 px-2 py-1 rounded-lg border border-slate-300 bg-white"
                      />
                      <input
                        type="text"
                        value={z.expectedAnswer}
                        onChange={(e) => {
                          const next = [...(question.structureJson?.zones || [])];
                          next[zIdx] = { ...z, expectedAnswer: e.target.value };
                          updateStructure({ zones: next });
                        }}
                        placeholder={t('simplifyEvaluation.qCard.pinExpectedPlaceholder')}
                        className="flex-1 px-2 py-1 rounded-lg border border-slate-300 bg-white"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          updateStructure({
                            zones: (question.structureJson?.zones || []).filter((_, i) => i !== zIdx),
                          })
                        }
                        className="text-rose-600 cursor-pointer"
                      >
                        ✖️
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {question.structureJson?.responseSubMode === 'qcu' && (
                <div className="space-y-1.5">
                  {question.choices.map((ch, cIdx) => (
                    <div key={ch.id} className="flex items-center gap-2">
                      <input
                        type="radio"
                        name={`vis_correct_${question.id}`}
                        checked={ch.isCorrect}
                        onChange={() =>
                          onChange({
                            ...question,
                            choices: question.choices.map((item, idx) => ({
                              ...item,
                              isCorrect: idx === cIdx,
                            })),
                          })
                        }
                      />
                      <input
                        type="text"
                        value={ch.choiceText}
                        onChange={(e) =>
                          onChange({
                            ...question,
                            choices: question.choices.map((item, idx) =>
                              idx === cIdx ? { ...item, choiceText: e.target.value } : item
                            ),
                          })
                        }
                        className="flex-1 px-2 py-1 text-xs rounded-lg border border-slate-300 bg-white"
                      />
                    </div>
                  ))}
                </div>
              )}

              {question.structureJson?.responseSubMode === 'short_answer' && (
                <input
                  type="text"
                  value={(question.structureJson?.acceptedAnswers || []).join(' | ')}
                  onChange={(e) =>
                    updateStructure({
                      acceptedAnswers: e.target.value
                        .split('|')
                        .map((s) => s.trim())
                        .filter(Boolean),
                    })
                  }
                  placeholder={t('simplifyEvaluation.qCard.acceptedAnswersPipePlaceholder')}
                  className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 bg-white"
                />
              )}
            </div>
          )}

          {question.questionType === 'table_question' && (
            <div className="space-y-2 p-3 rounded-xl bg-slate-50 border border-slate-200 overflow-x-auto">
              <span className="text-xs font-bold text-slate-700">
                {t('simplifyEvaluation.qCard.tableConfigHeader')}
              </span>
              <table className="w-full text-xs border-collapse bg-white rounded-lg overflow-hidden">
                <thead>
                  <tr className="bg-slate-100">
                    {(question.structureJson?.tableHeaders || []).map((h, hIdx) => (
                      <th key={hIdx} className="p-1.5 border border-slate-200">
                        <input
                          type="text"
                          value={h}
                          onChange={(e) => {
                            const nextH = [...(question.structureJson?.tableHeaders || [])];
                            nextH[hIdx] = e.target.value;
                            updateStructure({ tableHeaders: nextH });
                          }}
                          className="w-full px-2 py-1 font-bold bg-transparent"
                        />
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(question.structureJson?.tableRows || []).map((row, rIdx) => (
                    <tr key={rIdx}>
                      {row.map((cell, cIdx) => (
                        <td key={cIdx} className="p-1.5 border border-slate-200 space-y-1">
                          <label className="flex items-center gap-1 text-[11px] text-slate-500">
                            <input
                              type="checkbox"
                              checked={cell.editable}
                              onChange={(e) => {
                                const nextRows = (question.structureJson?.tableRows || []).map((r) =>
                                  r.map((c) => ({ ...c }))
                                );
                                nextRows[rIdx][cIdx].editable = e.target.checked;
                                updateStructure({ tableRows: nextRows });
                              }}
                            />
                            {t('simplifyEvaluation.qCard.tableEditableCheck')}
                          </label>
                          <input
                            type="text"
                            value={cell.editable ? cell.expectedAnswer || '' : cell.value}
                            placeholder={cell.editable ? t('simplifyEvaluation.qCard.tableExpectedPlaceholder') : t('simplifyEvaluation.qCard.tableFixedPlaceholder')}
                            onChange={(e) => {
                              const nextRows = (question.structureJson?.tableRows || []).map((r) =>
                                r.map((c) => ({ ...c }))
                              );
                              if (cell.editable) nextRows[rIdx][cIdx].expectedAnswer = e.target.value;
                              else nextRows[rIdx][cIdx].value = e.target.value;
                              updateStructure({ tableRows: nextRows });
                            }}
                            className="w-full px-2 py-1 rounded border border-slate-200"
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {question.questionType === 'file_upload' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  {t('simplifyEvaluation.qCard.allowedExtLabel')}
                </label>
                <input
                  type="text"
                  value={(question.structureJson?.allowedExtensions || ['.pdf', '.jpg', '.png']).join(', ')}
                  onChange={(e) =>
                    updateStructure({
                      allowedExtensions: e.target.value
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean),
                    })
                  }
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">{t('simplifyEvaluation.qCard.maxSizeMbLabel')}</label>
                <input
                  type="number"
                  min={1}
                  max={25}
                  value={question.structureJson?.maxFileSizeMb ?? 5}
                  onChange={(e) =>
                    updateStructure({ maxFileSizeMb: Math.max(1, Number(e.target.value || 5)) })
                  }
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white"
                />
              </div>
            </div>
          )}

          {/* Explanation / Source reference */}
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              {t('simplifyEvaluation.qCard.explanationLabel')}
            </label>
            <input
              type="text"
              value={question.explanation}
              onChange={(e) => onChange({ ...question, explanation: e.target.value })}
              placeholder={t('simplifyEvaluation.qCard.explanationPlaceholder')}
              className="w-full px-3 py-1.5 text-xs rounded-xl border border-slate-300 bg-white"
            />
          </div>
        </div>
      )}
    </div>
  );
};
