/**
 * Simplify Évaluation — Deterministic Auto-Grading, Scale & Mentions Engine
 *
 * Handles:
 * - Auto-grading of QCU, QCM (exact or partial credit), True/False, Fill-in-the-blanks,
 *   Short answers (with accepted variants), Matching, Ordering, Numeric (with tolerance),
 *   and structured sub-modes of Image/Map/Diagram/Table questions.
 * - Identification of manual-grading items (Essay, File upload, open Short answers/Images/Maps/Diagrams/Tables).
 * - Custom score scaling, rounding rules, and customizable Mentions brackets.
 */

import type {
  CandidateAnswerPayload,
  EvaluationQuestionItem,
  EvaluationRoundingRule,
  MentionBracket,
} from '../../../src/modules/simplify-evaluation/types/evaluationTypes.ts';

export const DEFAULT_MENTIONS_ON_20: MentionBracket[] = [
  { id: 'm_insuffisant', label: 'Insuffisant', minScore: 0, maxScore: 7.99, color: '#DC2626' },
  { id: 'm_passable', label: 'Passable', minScore: 8, maxScore: 9.99, color: '#D97706' },
  { id: 'm_assez_bien', label: 'Assez bien', minScore: 10, maxScore: 11.99, color: '#0284C7' },
  { id: 'm_bien', label: 'Bien', minScore: 12, maxScore: 13.99, color: '#2563EB' },
  { id: 'm_tres_bien', label: 'Très bien', minScore: 14, maxScore: 15.99, color: '#059669' },
  { id: 'm_excellent', label: 'Excellent', minScore: 16, maxScore: 20, color: '#16A34A' },
];

export function normalizeTextAnswer(raw: string, caseSensitive = false): string {
  const base = String(raw ?? '')
    .trim()
    .replace(/\s+/g, ' ');
  if (caseSensitive) return base;
  return base
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’']/g, "'");
}

export function parseNumericValue(raw: string): number | null {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/\s+/g, '')
    .replace(',', '.');
  if (!cleaned) return null;
  // Support simple fractions like 3/4 or -1/2
  const fracMatch = /^(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)$/.exec(cleaned);
  if (fracMatch) {
    const num = Number(fracMatch[1]);
    const den = Number(fracMatch[2]);
    if (Number.isFinite(num) && Number.isFinite(den) && den !== 0) {
      return num / den;
    }
    return null;
  }
  const numMatch = cleaned.match(/^-?\d+(?:\.\d+)?/);
  if (!numMatch) return null;
  const val = Number(numMatch[0]);
  return Number.isFinite(val) ? val : null;
}

export function isQuestionAutomaticallyGradable(q: EvaluationQuestionItem): boolean {
  if (q.requiresManualGrading) return false;
  switch (q.questionType) {
    case 'qcu':
    case 'qcm':
    case 'true_false':
    case 'fill_blank':
    case 'matching':
    case 'ordering':
    case 'numeric':
      return true;
    case 'short_answer':
      return (
        !q.structureJson?.requiresManualReview &&
        Array.isArray(q.structureJson?.acceptedAnswers) &&
        q.structureJson.acceptedAnswers.some((a) => String(a || '').trim().length > 0)
      );
    case 'image_question':
    case 'geo_map':
    case 'science_diagram': {
      const sub = q.structureJson?.responseSubMode || 'qcu';
      if (sub === 'qcu') return (q.choices || []).some((c) => c.isCorrect);
      if (sub === 'zone_labels') {
        return Array.isArray(q.structureJson?.zones) && q.structureJson.zones.length > 0;
      }
      if (sub === 'short_answer') {
        return (
          !q.structureJson?.requiresManualReview &&
          Array.isArray(q.structureJson?.acceptedAnswers) &&
          q.structureJson.acceptedAnswers.some((a) => String(a || '').trim().length > 0)
        );
      }
      return false;
    }
    case 'table_question': {
      const rows = q.structureJson?.tableRows || [];
      const editableCells = rows.flat().filter((c) => c.editable);
      return (
        editableCells.length > 0 &&
        editableCells.every((c) => String(c.expectedAnswer || '').trim().length > 0)
      );
    }
    case 'essay':
    case 'file_upload':
    default:
      return false;
  }
}

export interface AutoGradeQuestionResult {
  isAutoGraded: boolean;
  requiresManual: boolean;
  isCorrect: boolean | null;
  awardedPoints: number | null;
  maxPoints: number;
}

export function gradeQuestionAnswer(
  question: EvaluationQuestionItem,
  payload: CandidateAnswerPayload | null | undefined
): AutoGradeQuestionResult {
  const maxPoints = Math.max(0, Number(question.points || 1));
  const autoGradable = isQuestionAutomaticallyGradable(question);

  if (!autoGradable) {
    return {
      isAutoGraded: false,
      requiresManual: true,
      isCorrect: null,
      awardedPoints: null,
      maxPoints,
    };
  }

  const ans = payload || {};
  const roundPts = (v: number) => Math.round(Math.max(0, Math.min(maxPoints, v)) * 100) / 100;

  // 1. QCU / True-False / QCU submode on media
  if (
    question.questionType === 'qcu' ||
    question.questionType === 'true_false' ||
    ((question.questionType === 'image_question' ||
      question.questionType === 'geo_map' ||
      question.questionType === 'science_diagram') &&
      (question.structureJson?.responseSubMode || 'qcu') === 'qcu')
  ) {
    const correctChoice = (question.choices || []).find((c) => c.isCorrect);
    if (!correctChoice) {
      return { isAutoGraded: true, requiresManual: false, isCorrect: false, awardedPoints: 0, maxPoints };
    }
    let chosenId = ans.selectedChoiceId || null;
    if (!chosenId && question.questionType === 'true_false' && typeof ans.booleanValue === 'boolean') {
      const targetText = ans.booleanValue ? 'vrai' : 'faux';
      const match = (question.choices || []).find((c) =>
        normalizeTextAnswer(c.choiceText).startsWith(targetText)
      );
      chosenId = match?.id || null;
    }
    const ok = Boolean(chosenId && chosenId === correctChoice.id);
    return {
      isAutoGraded: true,
      requiresManual: false,
      isCorrect: ok,
      awardedPoints: ok ? maxPoints : 0,
      maxPoints,
    };
  }

  // 2. QCM (multiple choice)
  if (question.questionType === 'qcm') {
    const correctIds = new Set((question.choices || []).filter((c) => c.isCorrect).map((c) => c.id));
    const chosenIds = new Set(Array.isArray(ans.selectedChoiceIds) ? ans.selectedChoiceIds : []);
    if (correctIds.size === 0 || chosenIds.size === 0) {
      return { isAutoGraded: true, requiresManual: false, isCorrect: false, awardedPoints: 0, maxPoints };
    }
    let truePositives = 0;
    let falsePositives = 0;
    for (const id of chosenIds) {
      if (correctIds.has(id)) truePositives++;
      else falsePositives++;
    }
    const exactMatch = truePositives === correctIds.size && falsePositives === 0;
    if (exactMatch) {
      return {
        isAutoGraded: true,
        requiresManual: false,
        isCorrect: true,
        awardedPoints: maxPoints,
        maxPoints,
      };
    }
    if (question.structureJson?.partialCredit) {
      const ratio = Math.max(0, (truePositives - falsePositives) / correctIds.size);
      return {
        isAutoGraded: true,
        requiresManual: false,
        isCorrect: false,
        awardedPoints: roundPts(maxPoints * ratio),
        maxPoints,
      };
    }
    return { isAutoGraded: true, requiresManual: false, isCorrect: false, awardedPoints: 0, maxPoints };
  }

  // 3. Fill in the blanks
  if (question.questionType === 'fill_blank') {
    const blanks = question.structureJson?.blanks || [];
    if (blanks.length === 0) {
      return { isAutoGraded: true, requiresManual: false, isCorrect: false, awardedPoints: 0, maxPoints };
    }
    const blankAns = ans.blankAnswers || {};
    let hits = 0;
    for (const b of blanks) {
      const userVal = normalizeTextAnswer(blankAns[b.id] || '', Boolean(b.caseSensitive));
      const matched = (b.acceptedAnswers || []).some(
        (acc) => normalizeTextAnswer(acc, Boolean(b.caseSensitive)) === userVal && userVal.length > 0
      );
      if (matched) hits++;
    }
    const ratio = hits / blanks.length;
    return {
      isAutoGraded: true,
      requiresManual: false,
      isCorrect: hits === blanks.length,
      awardedPoints: roundPts(maxPoints * ratio),
      maxPoints,
    };
  }

  // 4. Short answer (and short_answer sub-mode)
  if (
    question.questionType === 'short_answer' ||
    ((question.questionType === 'image_question' ||
      question.questionType === 'geo_map' ||
      question.questionType === 'science_diagram') &&
      question.structureJson?.responseSubMode === 'short_answer')
  ) {
    const caseSensitive = Boolean(question.structureJson?.caseSensitive);
    const userVal = normalizeTextAnswer(ans.textAnswer || '', caseSensitive);
    const accepted = question.structureJson?.acceptedAnswers || [];
    const ok =
      userVal.length > 0 &&
      accepted.some((acc) => normalizeTextAnswer(acc, caseSensitive) === userVal);
    return {
      isAutoGraded: true,
      requiresManual: false,
      isCorrect: ok,
      awardedPoints: ok ? maxPoints : 0,
      maxPoints,
    };
  }

  // 5. Numeric (with configurable tolerance)
  if (question.questionType === 'numeric') {
    const expected = Number(question.structureJson?.expectedNumber);
    const actual = parseNumericValue(ans.numericAnswer ?? ans.textAnswer ?? '');
    if (!Number.isFinite(expected) || actual === null) {
      return { isAutoGraded: true, requiresManual: false, isCorrect: false, awardedPoints: 0, maxPoints };
    }
    const rawTol = Math.max(0, Number(question.structureJson?.tolerance ?? 0));
    const allowedDiff =
      question.structureJson?.toleranceType === 'percent'
        ? Math.abs(expected) * (rawTol / 100)
        : rawTol;
    const ok = Math.abs(actual - expected) <= allowedDiff + 1e-9;
    return {
      isAutoGraded: true,
      requiresManual: false,
      isCorrect: ok,
      awardedPoints: ok ? maxPoints : 0,
      maxPoints,
    };
  }

  // 6. Matching (Association & correspondance)
  if (question.questionType === 'matching') {
    const pairs = question.structureJson?.pairs || [];
    if (pairs.length === 0) {
      return { isAutoGraded: true, requiresManual: false, isCorrect: false, awardedPoints: 0, maxPoints };
    }
    const userMap = ans.matchingPairs || {};
    let hits = 0;
    for (const pair of pairs) {
      const chosenRight = normalizeTextAnswer(userMap[pair.id] || '');
      if (chosenRight && chosenRight === normalizeTextAnswer(pair.right)) {
        hits++;
      }
    }
    const ratio = hits / pairs.length;
    return {
      isAutoGraded: true,
      requiresManual: false,
      isCorrect: hits === pairs.length,
      awardedPoints: roundPts(maxPoints * ratio),
      maxPoints,
    };
  }

  // 7. Ordering (Classement & remise en ordre)
  if (question.questionType === 'ordering') {
    const expected = (question.structureJson?.orderedItems || []).map((i) => i.id);
    const actual = Array.isArray(ans.orderedItemIds) ? ans.orderedItemIds : [];
    if (expected.length === 0 || actual.length !== expected.length) {
      return { isAutoGraded: true, requiresManual: false, isCorrect: false, awardedPoints: 0, maxPoints };
    }
    let exactPositions = 0;
    for (let i = 0; i < expected.length; i++) {
      if (expected[i] === actual[i]) exactPositions++;
    }
    const allMatch = exactPositions === expected.length;
    const pts = allMatch
      ? maxPoints
      : question.structureJson?.partialCredit
      ? roundPts(maxPoints * (exactPositions / expected.length))
      : 0;
    return {
      isAutoGraded: true,
      requiresManual: false,
      isCorrect: allMatch,
      awardedPoints: pts,
      maxPoints,
    };
  }

  // 8. Zone labels (geo_map / science_diagram / image_question zone_labels)
  if (
    (question.questionType === 'geo_map' ||
      question.questionType === 'science_diagram' ||
      question.questionType === 'image_question') &&
    question.structureJson?.responseSubMode === 'zone_labels'
  ) {
    const zones = question.structureJson?.zones || [];
    if (zones.length === 0) {
      return { isAutoGraded: true, requiresManual: false, isCorrect: false, awardedPoints: 0, maxPoints };
    }
    const zAns = ans.zoneAnswers || {};
    let hits = 0;
    for (const z of zones) {
      const userVal = normalizeTextAnswer(zAns[z.id] || '');
      if (!userVal) continue;
      const accepted = [z.expectedAnswer, ...(z.acceptedVariants || [])];
      if (accepted.some((a) => normalizeTextAnswer(a) === userVal)) {
        hits++;
      }
    }
    const ratio = hits / zones.length;
    return {
      isAutoGraded: true,
      requiresManual: false,
      isCorrect: hits === zones.length,
      awardedPoints: roundPts(maxPoints * ratio),
      maxPoints,
    };
  }

  // 9. Table question (editable cells)
  if (question.questionType === 'table_question') {
    const rows = question.structureJson?.tableRows || [];
    const editableCells = rows.flat().filter((c) => c.editable);
    if (editableCells.length === 0) {
      return { isAutoGraded: true, requiresManual: false, isCorrect: false, awardedPoints: 0, maxPoints };
    }
    const tAns = ans.tableAnswers || {};
    let hits = 0;
    for (const cell of editableCells) {
      const key = `${cell.row}_${cell.col}`;
      const userVal = normalizeTextAnswer(tAns[key] || '');
      const accepted = [cell.expectedAnswer || '', ...(cell.acceptedVariants || [])];
      if (userVal && accepted.some((a) => normalizeTextAnswer(a) === userVal)) {
        hits++;
      }
    }
    const ratio = hits / editableCells.length;
    return {
      isAutoGraded: true,
      requiresManual: false,
      isCorrect: hits === editableCells.length,
      awardedPoints: roundPts(maxPoints * ratio),
      maxPoints,
    };
  }

  return {
    isAutoGraded: false,
    requiresManual: true,
    isCorrect: null,
    awardedPoints: null,
    maxPoints,
  };
}

export function applyRoundingRule(score: number, rule: EvaluationRoundingRule): number {
  if (!Number.isFinite(score)) return 0;
  switch (rule) {
    case '1':
      return Math.round(score);
    case '0.5':
      return Math.round(score * 2) / 2;
    case '0.25':
      return Math.round(score * 4) / 4;
    case '0.01':
    default:
      return Math.round(score * 100) / 100;
  }
}

export function resolveMentionForScore(
  scaledScore: number,
  maxScore: number,
  mentionsConfig: MentionBracket[]
): string {
  const brackets =
    Array.isArray(mentionsConfig) && mentionsConfig.length > 0
      ? mentionsConfig
      : DEFAULT_MENTIONS_ON_20;

  // Normalize to 0..20 if default brackets are /20 while exam maxScore differs and user kept default brackets
  const sorted = [...brackets].sort((a, b) => a.minScore - b.minScore);
  const bracketMax = sorted[sorted.length - 1]?.maxScore || 20;
  const effectiveScore =
    maxScore > 0 && Math.abs(bracketMax - maxScore) > 0.01
      ? (scaledScore / maxScore) * bracketMax
      : scaledScore;

  for (const b of sorted) {
    if (effectiveScore >= b.minScore - 1e-6 && effectiveScore <= b.maxScore + 1e-6) {
      return b.label;
    }
  }
  if (effectiveScore < sorted[0].minScore) return sorted[0].label;
  return sorted[sorted.length - 1].label;
}

export function computeScaledScoreMetrics(params: {
  rawScore: number;
  rawMaxScore: number;
  maxScore: number;
  passingScore: number;
  roundingRule: EvaluationRoundingRule;
  mentionsConfig: MentionBracket[];
}): {
  scaledScore: number;
  percentage: number;
  mention: string;
  passed: boolean;
} {
  const safeRawMax = params.rawMaxScore > 0 ? params.rawMaxScore : 1;
  const ratio = Math.max(0, Math.min(1, params.rawScore / safeRawMax));
  const rawScaled = ratio * (params.maxScore || 20);
  const scaledScore = applyRoundingRule(rawScaled, params.roundingRule || '0.25');
  const percentage = Math.round(ratio * 10000) / 100;
  const mention = resolveMentionForScore(
    scaledScore,
    params.maxScore || 20,
    params.mentionsConfig
  );
  const passed = scaledScore >= (params.passingScore ?? (params.maxScore || 20) / 2);
  return { scaledScore, percentage, mention, passed };
}
