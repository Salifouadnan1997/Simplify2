import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  CandidateAnswerPayload,
  EvaluationQuestionItem,
} from '../types/evaluationTypes';
import { QUESTION_TYPE_META } from '../utils/evaluationConstants';
import { VisualBoardCanvas } from './VisualBoardCanvas';
import { ensureSentenceMasksAnswers } from '../../../utils/quizGeneratorEngine';

interface QuestionStructurePreviewProps {
  question: EvaluationQuestionItem;
  index: number;
  mode: 'candidate' | 'preview' | 'review';
  answer?: CandidateAnswerPayload;
  onChangeAnswer?: (next: CandidateAnswerPayload) => void;
  showCorrectMarkers?: boolean;
}

export const QuestionStructurePreview: React.FC<QuestionStructurePreviewProps> = ({
  question,
  index,
  mode,
  answer = {},
  onChangeAnswer,
  showCorrectMarkers = false,
}) => {
  const { t } = useTranslation();
  const [activeZoneId, setActiveZoneId] = useState<string | null>(
    question.structureJson?.zones?.[0]?.id || null
  );
  const [fileError, setFileError] = useState<string | null>(null);
  const readOnly = mode === 'review';
  const meta = QUESTION_TYPE_META[question.questionType];

  const updateAnswer = (patch: Partial<CandidateAnswerPayload>) => {
    if (readOnly || !onChangeAnswer) return;
    onChangeAnswer({ ...answer, ...patch });
  };

  const countWords = (txt: string) =>
    txt.trim() ? txt.trim().split(/\s+/).filter(Boolean).length : 0;

  const renderChoicesBlock = (multiple: boolean) => {
    const selectedSet = new Set(answer.selectedChoiceIds || []);
    return (
      <div className="space-y-2">
        {(question.choices || []).map((c) => {
          const isChecked = multiple
            ? selectedSet.has(c.id)
            : answer.selectedChoiceId === c.id;
          return (
            <label
              key={c.id}
              className={`flex items-start gap-3 p-3 rounded-xl border transition-colors ${
                isChecked
                  ? 'bg-blue-50 border-blue-400 text-slate-900'
                  : 'bg-white border-slate-200 hover:border-slate-300 text-slate-800'
              } ${readOnly ? 'cursor-default' : 'cursor-pointer'}`}
            >
              <input
                type={multiple ? 'checkbox' : 'radio'}
                name={`q_${question.id}`}
                checked={isChecked}
                disabled={readOnly}
                onChange={() => {
                  if (multiple) {
                    const next = new Set(selectedSet);
                    if (next.has(c.id)) next.delete(c.id);
                    else next.add(c.id);
                    updateAnswer({ selectedChoiceIds: Array.from(next) });
                  } else {
                    updateAnswer({ selectedChoiceId: c.id });
                  }
                }}
                className="mt-0.5 h-4 w-4 accent-blue-600"
              />
              <span className="flex-1 text-sm font-medium">{c.choiceText}</span>
              {showCorrectMarkers && c.isCorrect && (
                <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                  {t('simplifyEvaluation.preview.correctBadge')}
                </span>
              )}
            </label>
          );
        })}
      </div>
    );
  };

  const renderOrderedList = () => {
    const baseItems = question.structureJson?.orderedItems || [];
    const currentIds =
      Array.isArray(answer.orderedItemIds) && answer.orderedItemIds.length === baseItems.length
        ? answer.orderedItemIds
        : baseItems.map((i) => i.id);

    const itemById = new Map(baseItems.map((i) => [i.id, i]));
    const moveItem = (idx: number, dir: -1 | 1) => {
      if (readOnly) return;
      const target = idx + dir;
      if (target < 0 || target >= currentIds.length) return;
      const copy = [...currentIds];
      [copy[idx], copy[target]] = [copy[target], copy[idx]];
      updateAnswer({ orderedItemIds: copy });
    };

    return (
      <div className="space-y-2">
        {currentIds.map((id, idx) => {
          const item = itemById.get(id);
          if (!item) return null;
          return (
            <div
              key={id}
              className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 bg-white"
            >
              <div className="flex items-center gap-3">
                <span className="w-7 h-7 rounded-lg bg-slate-100 text-slate-700 font-bold text-xs flex items-center justify-center tabular-nums">
                  {idx + 1}
                </span>
                <span className="text-sm font-medium text-slate-800">{item.text}</span>
              </div>
              {!readOnly && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveItem(idx, -1)}
                    className="px-2 py-1 text-xs font-bold rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                  >
                    ⬆️
                  </button>
                  <button
                    type="button"
                    disabled={idx === currentIds.length - 1}
                    onClick={() => moveItem(idx, 1)}
                    className="px-2 py-1 text-xs font-bold rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                  >
                    ⬇️
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  const renderMatching = () => {
    const pairs = question.structureJson?.pairs || [];
    const rightOptions = pairs.map((p) => p.right);
    const chosenMap = answer.matchingPairs || {};
    return (
      <div className="space-y-2.5">
        {pairs.map((pair, idx) => (
          <div
            key={pair.id}
            className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center p-3 rounded-xl border border-slate-200 bg-white"
          >
            <div className="text-sm font-semibold text-slate-800">
              {idx + 1}. {pair.left}
            </div>
            <select
              value={chosenMap[pair.id] || ''}
              disabled={readOnly}
              onChange={(e) =>
                updateAnswer({
                  matchingPairs: { ...chosenMap, [pair.id]: e.target.value },
                })
              }
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-slate-50 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">{t('simplifyEvaluation.preview.matchingPlaceholder')}</option>
              {rightOptions.map((opt, rIdx) => (
                <option key={`${pair.id}_${rIdx}`} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>
    );
  };

  const renderTable = () => {
    const headers = question.structureJson?.tableHeaders || [];
    const rows = question.structureJson?.tableRows || [];
    const tableAnswers = answer.tableAnswers || {};

    return (
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-sm border-collapse">
          {headers.length > 0 && (
            <thead className="bg-slate-100 text-slate-700">
              <tr>
                {headers.map((h, hIdx) => (
                  <th key={hIdx} className="text-left px-3 py-2 font-bold border-b border-slate-200">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
          )}
          <tbody>
            {rows.map((row, rIdx) => (
              <tr key={rIdx} className="border-b border-slate-100 last:border-b-0">
                {row.map((cell, cIdx) => {
                  const key = `${cell.row}_${cell.col}`;
                  return (
                    <td key={cIdx} className="px-3 py-2 align-middle">
                      {cell.editable ? (
                        <input
                          type="text"
                          disabled={readOnly}
                          value={tableAnswers[key] || ''}
                          onChange={(e) =>
                            updateAnswer({
                              tableAnswers: { ...tableAnswers, [key]: e.target.value },
                            })
                          }
                          placeholder={t('simplifyEvaluation.preview.tableCellPlaceholder')}
                          className="w-full px-2.5 py-1.5 text-sm rounded-lg border border-blue-300 bg-blue-50/40 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      ) : (
                        <span className="font-medium text-slate-800">{cell.value}</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  const renderVisualSubMode = () => {
    const subMode = question.structureJson?.responseSubMode || 'qcu';
    const presetId =
      question.questionType === 'geo_map'
        ? question.structureJson?.mapPresetId
        : question.questionType === 'science_diagram'
        ? question.structureJson?.diagramPresetId
        : undefined;
    const zones = question.structureJson?.zones || [];
    const zoneAnswers = answer.zoneAnswers || {};

    return (
      <div className="space-y-4">
        <VisualBoardCanvas
          presetId={presetId}
          mediaUrl={question.mediaUrl}
          mediaCaption={question.mediaCaption}
          zones={subMode === 'zone_labels' ? zones : []}
          activeZoneId={activeZoneId}
          zoneAnswers={zoneAnswers}
          onSelectZone={(zId) => setActiveZoneId(zId)}
        />

        {subMode === 'zone_labels' && zones.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {zones.map((z, idx) => (
              <div
                key={z.id}
                onClick={() => setActiveZoneId(z.id)}
                className={`p-2.5 rounded-xl border ${
                  activeZoneId === z.id
                    ? 'border-blue-400 bg-blue-50/60'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  {idx + 1}. {z.label}
                </label>
                <input
                  type="text"
                  disabled={readOnly}
                  value={zoneAnswers[z.id] || ''}
                  onChange={(e) =>
                    updateAnswer({
                      zoneAnswers: { ...zoneAnswers, [z.id]: e.target.value },
                    })
                  }
                  placeholder={t('simplifyEvaluation.preview.zonePlaceholder')}
                  className="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            ))}
          </div>
        )}

        {subMode === 'qcu' && renderChoicesBlock(false)}

        {(subMode === 'short_answer' || subMode === 'essay') && (
          <textarea
            rows={subMode === 'essay' ? 4 : 2}
            disabled={readOnly}
            value={answer.textAnswer || ''}
            onChange={(e) => updateAnswer({ textAnswer: e.target.value })}
            placeholder={t('simplifyEvaluation.preview.visualAnswerPlaceholder')}
            className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        )}
      </div>
    );
  };

  const rawPrompt = (question.prompt || '').trim();
  const sectionBracketMatch = rawPrompt.match(/^\[([^\]]+)\]\s*(.+)$/s);
  const sectionTag = sectionBracketMatch ? sectionBracketMatch[1].trim() : null;
  let displayPrompt = sectionBracketMatch ? sectionBracketMatch[2].trim() : rawPrompt;

  // Backward-compatibility guard for fill_blank: avoid showing the exact same sentence
  // both in displayPrompt AND inside the templateText card below, and never leak accepted answers.
  const rawTemplateText = (question.structureJson?.templateText || '').trim();
  const fillBlankAcceptedAnswers =
    question.questionType === 'fill_blank'
      ? (question.structureJson?.blanks || [])
          .flatMap((b) => b.acceptedAnswers || [])
          .filter(Boolean)
      : [];
  const safeMaskedTemplateText =
    question.questionType === 'fill_blank' && rawTemplateText
      ? ensureSentenceMasksAnswers(
          rawTemplateText.replace(/\{\{([^}]+)\}\}/g, '_____'),
          fillBlankAcceptedAnswers
        )
      : rawTemplateText;

  if (question.questionType === 'fill_blank' && safeMaskedTemplateText) {
    const normalizedPrompt = displayPrompt.replace(/[_{}\s]+/g, ' ').trim().toLowerCase();
    const normalizedTpl = safeMaskedTemplateText
      .replace(/[_{}\s]+/g, ' ')
      .trim()
      .toLowerCase();
    const firstSentenceInTpl = normalizedTpl.slice(0, 32);
    const promptLeaksAnswer = fillBlankAcceptedAnswers.some(
      (ans) =>
        ans.length >= 3 &&
        ensureSentenceMasksAnswers(displayPrompt, [ans]) !== displayPrompt
    );
    if (
      promptLeaksAnswer ||
      displayPrompt.includes('______') ||
      displayPrompt.includes('_____') ||
      (firstSentenceInTpl.length > 14 && normalizedPrompt.includes(firstSentenceInTpl))
    ) {
      displayPrompt = t('simplifyEvaluation.preview.fillBlankFallbackPrompt');
    }
  }

  const renderTemplateWithHighlightedBlanks = (tpl: string) => {
    const parts = tpl.split(/(_{3,})/g);
    const blankTotal = parts.filter((p) => /^_{3,}$/.test(p)).length;
    let blankCounter = 0;
    return parts.map((part, pIdx) => {
      if (/^_{3,}$/.test(part)) {
        blankCounter++;
        return (
          <span
            key={pIdx}
            className="inline-block mx-1 px-2.5 py-0.5 rounded-md border border-dashed border-blue-400 bg-blue-50 text-blue-800 font-bold tracking-wider align-baseline"
          >
            {blankTotal > 1 ? `[ (${blankCounter}) _____ ]` : '[ _____ ]'}
          </span>
        );
      }
      return <React.Fragment key={pIdx}>{part}</React.Fragment>;
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-xs font-bold tabular-nums">
            {t('simplifyEvaluation.preview.questionLabel', { num: index + 1 })}
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold">
            {meta?.emoji} {t(`simplifyEvaluation.questionTypes.${question.questionType}.label`, { defaultValue: meta?.label })}
          </span>
          {sectionTag && (
            <span className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-200 text-xs font-semibold">
              {sectionTag}
            </span>
          )}
          {question.chapter && !sectionTag && (
            <span className="text-xs text-slate-500 font-medium">• {question.chapter}</span>
          )}
        </div>
        <span className="text-xs font-bold text-blue-700 bg-blue-50 px-2.5 py-1 rounded-lg border border-blue-200 tabular-nums">
          {question.points} {question.points > 1 ? t('simplifyEvaluation.preview.pointPlural') : t('simplifyEvaluation.preview.pointSingular')}
        </span>
      </div>

      <p className="text-base font-semibold text-slate-900 leading-relaxed whitespace-pre-wrap">
        {displayPrompt}
      </p>

      {(question.questionType === 'qcu' || question.questionType === 'true_false') && (
        <div className="space-y-3">
          {renderChoicesBlock(false)}
          {question.questionType === 'true_false' &&
            (question.structureJson?.justificationRequired ||
              question.structureJson?.subVariant === 'justified_true_false') && (
              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-600">
                  {t('simplifyEvaluation.preview.justificationLabel')}
                </label>
                <textarea
                  rows={2}
                  disabled={readOnly}
                  value={answer.textAnswer || ''}
                  onChange={(e) => updateAnswer({ textAnswer: e.target.value })}
                  placeholder={t('simplifyEvaluation.preview.justificationPlaceholder')}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            )}
        </div>
      )}

      {question.questionType === 'qcm' && renderChoicesBlock(true)}

      {question.questionType === 'fill_blank' && (
        <div className="space-y-3">
          {safeMaskedTemplateText && (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-sm sm:text-base text-slate-800 leading-relaxed">
              {renderTemplateWithHighlightedBlanks(safeMaskedTemplateText)}
            </div>
          )}
          {Array.isArray(question.structureJson?.wordBank) &&
            question.structureJson.wordBank.length > 0 && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-2">
                <div className="text-xs font-bold text-amber-900">
                  {t('simplifyEvaluation.preview.wordBankHint')}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {question.structureJson.wordBank.map((word, wIdx) => (
                    <button
                      key={`${word}_${wIdx}`}
                      type="button"
                      disabled={readOnly}
                      onClick={() => {
                        const blanksList = question.structureJson?.blanks || [];
                        if (blanksList.length === 0) return;
                        const targetBlank =
                          blanksList.find((b) => !(answer.blankAnswers?.[b.id] || '').trim()) ||
                          blanksList[0];
                        updateAnswer({
                          blankAnswers: {
                            ...(answer.blankAnswers || {}),
                            [targetBlank.id]: word,
                          },
                        });
                      }}
                      className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-xs font-semibold text-slate-800 hover:bg-amber-100 disabled:opacity-60 cursor-pointer transition-colors"
                    >
                      {word}
                    </button>
                  ))}
                </div>
              </div>
            )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {(question.structureJson?.blanks || []).map((b, bIdx) => (
              <div key={b.id} className="space-y-1">
                <label className="text-xs font-bold text-slate-600">
                  {(question.structureJson?.blanks || []).length > 1
                    ? t('simplifyEvaluation.preview.blankFieldLabel', { num: bIdx + 1, label: b.label })
                    : b.label || t('simplifyEvaluation.preview.missingTermDefault')}
                </label>
                <input
                  type="text"
                  disabled={readOnly}
                  value={answer.blankAnswers?.[b.id] || ''}
                  onChange={(e) =>
                    updateAnswer({
                      blankAnswers: { ...(answer.blankAnswers || {}), [b.id]: e.target.value },
                    })
                  }
                  placeholder={t('simplifyEvaluation.preview.missingTermPlaceholder')}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {question.questionType === 'short_answer' && (
        <input
          type="text"
          disabled={readOnly}
          value={answer.textAnswer || ''}
          onChange={(e) => updateAnswer({ textAnswer: e.target.value })}
          placeholder={t('simplifyEvaluation.preview.shortAnswerPlaceholder')}
          className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
      )}

      {question.questionType === 'essay' && (
        <div className="space-y-1.5">
          <textarea
            rows={6}
            disabled={readOnly}
            value={answer.textAnswer || ''}
            onChange={(e) => updateAnswer({ textAnswer: e.target.value })}
            placeholder={t('simplifyEvaluation.preview.essayPlaceholder')}
            className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 leading-relaxed"
          />
          <div className="flex justify-between text-xs text-slate-500 tabular-nums">
            <span>
              {t('simplifyEvaluation.preview.wordCountLabel', { count: countWords(answer.textAnswer || '') })}
              {question.structureJson?.minWords
                ? t('simplifyEvaluation.preview.minWordsSuffix', { min: question.structureJson.minWords })
                : ''}
            </span>
            {question.structureJson?.maxWords && (
              <span>{t('simplifyEvaluation.preview.maxWordsLabel', { max: question.structureJson.maxWords })}</span>
            )}
          </div>
        </div>
      )}

      {question.questionType === 'numeric' && (
        <div className="flex items-center gap-3">
          <input
            type="text"
            inputMode="decimal"
            disabled={readOnly}
            value={answer.numericAnswer ?? ''}
            onChange={(e) => updateAnswer({ numericAnswer: e.target.value })}
            placeholder={t('simplifyEvaluation.preview.numericPlaceholder')}
            className="w-full max-w-xs px-3.5 py-2.5 text-sm font-semibold tabular-nums rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          {question.structureJson?.unitLabel && (
            <span className="text-sm font-bold text-slate-600">
              {question.structureJson.unitLabel}
            </span>
          )}
        </div>
      )}

      {question.questionType === 'matching' && renderMatching()}
      {question.questionType === 'ordering' && renderOrderedList()}
      {(question.questionType === 'image_question' ||
        question.questionType === 'geo_map' ||
        question.questionType === 'science_diagram') &&
        renderVisualSubMode()}
      {question.questionType === 'table_question' && renderTable()}

      {question.questionType === 'file_upload' && (
        <div className="p-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 space-y-2.5">
          {question.structureJson?.instructions && (
            <p className="text-xs text-slate-600">{question.structureJson.instructions}</p>
          )}
          <p className="text-xs text-slate-500">
            {t('simplifyEvaluation.preview.acceptedFormatsLabel', {
              exts: (question.structureJson?.allowedExtensions || ['.pdf', '.jpg', '.png']).join(', '),
              max: question.structureJson?.maxFileSizeMb || 5,
            })}
          </p>
          {!readOnly && (
            <input
              type="file"
              accept={(
                question.structureJson?.allowedExtensions || ['.pdf', '.jpg', '.jpeg', '.png', '.docx']
              ).join(',')}
              onChange={(e) => {
                setFileError(null);
                const file = e.target.files?.[0];
                if (!file) return;
                const maxMb = question.structureJson?.maxFileSizeMb || 5;
                if (file.size > maxMb * 1024 * 1024) {
                  setFileError(t('simplifyEvaluation.preview.fileTooLargeError', { max: maxMb }));
                  return;
                }
                const reader = new FileReader();
                reader.onload = () => {
                  updateAnswer({
                    attachment: {
                      filename: file.name,
                      mimeType: file.type || 'application/octet-stream',
                      sizeBytes: file.size,
                      dataUrl: String(reader.result || ''),
                    },
                  });
                };
                reader.readAsDataURL(file);
              }}
              className="block w-full text-xs text-slate-700 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-blue-600 file:text-white hover:file:bg-blue-700"
            />
          )}
          {fileError && <p className="text-xs font-semibold text-rose-600">⚠️ {fileError}</p>}
          {answer.attachment?.filename && (
            <div className="flex items-center justify-between bg-white px-3 py-2 rounded-lg border border-emerald-200 text-xs">
              <span className="font-semibold text-emerald-800">
                📎 {answer.attachment.filename} (
                {Math.max(1, Math.round(answer.attachment.sizeBytes / 1024))} {t('simplifyEvaluation.preview.sizeKb')})
              </span>
              {!readOnly && (
                <button
                  type="button"
                  onClick={() => updateAnswer({ attachment: null })}
                  className="text-rose-600 font-bold hover:underline cursor-pointer"
                >
                  {t('simplifyEvaluation.preview.removeFileBtn')}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
