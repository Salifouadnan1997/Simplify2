/**
 * Simplify Évaluation — Server-Side PDF Copy, Score Report, Printable A4 Exam Subject & Teacher Answer Key Generator (pdf-lib)
 */

import { createRequire } from 'module';
import type { PDFPage, PDFFont } from 'pdf-lib';

const require = createRequire(import.meta.url);
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib/cjs/index.js') as typeof import('pdf-lib');
import type {
  CandidateAnswerPayload,
  EvaluationCopyDetail,
  EvaluationQuestionItem,
  EvaluationSummary,
  ExamTemplateSection,
  PrintableExamStyle,
  PrintableHeaderConfig,
} from '../../../src/modules/simplify-evaluation/types/evaluationTypes.ts';
import { ensureSentenceMasksAnswers } from '../../../src/utils/quizGeneratorEngine.ts';

function sanitizeWinAnsi(raw: string): string {
  return String(raw ?? '')
    .replace(/→/g, '->')
    .replace(/←/g, '<-')
    .replace(/≤/g, '<=')
    .replace(/≥/g, '>=')
    .replace(/±/g, '+/-')
    .replace(/[’‘]/g, "'")
    .replace(/[“”«»]/g, '"')
    .replace(/[—–]/g, '-')
    .replace(/…/g, '...')
    // Replace characters outside ISO-8859-1 / WinAnsi printable range
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ');
}

function wrapText(text: string, maxChars = 88): string[] {
  const normalized = String(text ?? '').replace(/\r\n/g, '\n');
  const out: string[] = [];
  for (const rawPara of normalized.split('\n')) {
    const para = sanitizeWinAnsi(rawPara);
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      out.push('');
      continue;
    }
    let line = '';
    for (const w of words) {
      if ((line + ' ' + w).trim().length > maxChars) {
        if (line) out.push(line);
        line = w;
      } else {
        line = line ? `${line} ${w}` : w;
      }
    }
    if (line) out.push(line);
  }
  return out;
}

export function formatAnswerPlainText(
  q: EvaluationQuestionItem,
  payload?: CandidateAnswerPayload
): string {
  if (!payload) return '';
  if (payload.selectedChoiceId) {
    const c = (q.choices || []).find((ch) => ch.id === payload.selectedChoiceId);
    return c ? c.choiceText : payload.selectedChoiceId;
  }
  if (Array.isArray(payload.selectedChoiceIds) && payload.selectedChoiceIds.length > 0) {
    return payload.selectedChoiceIds
      .map((id) => (q.choices || []).find((ch) => ch.id === id)?.choiceText || id)
      .join(', ');
  }
  if (typeof payload.booleanValue === 'boolean') return payload.booleanValue ? 'Vrai' : 'Faux';
  if (payload.numericAnswer !== undefined && payload.numericAnswer !== '') return String(payload.numericAnswer);
  if (payload.textAnswer) return payload.textAnswer;
  if (payload.blankAnswers) return Object.values(payload.blankAnswers).join(' | ');
  if (payload.matchingPairs) return JSON.stringify(payload.matchingPairs);
  if (Array.isArray(payload.orderedItemIds)) {
    return payload.orderedItemIds
      .map((id) => (q.structureJson?.orderedItems || []).find((i) => i.id === id)?.text || id)
      .join(' -> ');
  }
  if (payload.zoneAnswers) return JSON.stringify(payload.zoneAnswers);
  if (payload.tableAnswers) return JSON.stringify(payload.tableAnswers);
  if (payload.attachment?.filename) return `Fichier joint : ${payload.attachment.filename}`;
  return '';
}

export async function generateCandidateCopyPdfBuffer(params: {
  evaluationTitle: string;
  subject: string;
  copyDetail: EvaluationCopyDetail;
}): Promise<Buffer> {
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const { copy, questions, answers } = params.copyDetail;
  const ansMap = new Map(answers.map((a) => [a.questionId, a]));

  let page = pdfDoc.addPage([595.28, 841.89]);
  let y = 790;
  const marginX = 44;

  const drawLine = (text: string, opts?: { size?: number; bold?: boolean; color?: [number, number, number]; indent?: number; gap?: number }) => {
    const size = opts?.size ?? 10;
    const gap = opts?.gap ?? size + 5;
    if (y < 52) {
      page = pdfDoc.addPage([595.28, 841.89]);
      y = 790;
    }
    const c = opts?.color ?? [0.1, 0.14, 0.2];
    page.drawText(sanitizeWinAnsi(text), {
      x: marginX + (opts?.indent ?? 0),
      y,
      size,
      font: opts?.bold ? boldFont : font,
      color: rgb(c[0], c[1], c[2]),
    });
    y -= gap;
  };

  drawLine('Simplify Evaluation - Copie & Releve de notes', { size: 15, bold: true, color: [0.06, 0.28, 0.45], gap: 22 });
  drawLine(`Epreuve : ${params.evaluationTitle} (${params.subject || 'General'})`, { size: 11.5, bold: true, gap: 18 });
  drawLine(
    `Candidat : ${copy.lastName} ${copy.firstName}${copy.matricule ? ` | Matricule : ${copy.matricule}` : ''}${copy.classGroup ? ` | Classe : ${copy.classGroup}` : ''}`,
    { size: 10, gap: 15 }
  );
  drawLine(
    `Version : ${copy.versionCode} | Note finale : ${copy.scaledScore} / ${copy.maxScore} (${copy.percentage}%) | Mention : ${copy.mention} | Decision : ${copy.passed ? 'Admis' : 'Non admis'}`,
    { size: 10, bold: true, color: copy.passed ? [0.04, 0.45, 0.28] : [0.7, 0.15, 0.15], gap: 22 }
  );

  if (copy.teacherGlobalFeedback) {
    for (const line of wrapText(`Appreciation generale : ${copy.teacherGlobalFeedback}`, 86)) {
      drawLine(line, { size: 9.5, gap: 13 });
    }
    y -= 6;
  }

  questions.forEach((q, idx) => {
    const ans = ansMap.get(q.id);
    const pts =
      ans?.manualPoints !== null && ans?.manualPoints !== undefined
        ? ans.manualPoints
        : ans?.awardedPoints ?? 0;

    for (const line of wrapText(`Q${idx + 1}. ${q.prompt} [${pts} / ${q.points} pt(s)]`, 84)) {
      drawLine(line, { size: 10, bold: true, gap: 14 });
    }
    const respText = formatAnswerPlainText(q, ans?.answerPayload) || 'Aucune reponse';
    for (const line of wrapText(`Reponse : ${respText}`, 82)) {
      drawLine(line, { size: 9.5, indent: 10, color: [0.22, 0.26, 0.34], gap: 13 });
    }
    if (ans?.teacherComment) {
      for (const line of wrapText(`Commentaire : ${ans.teacherComment}`, 82)) {
        drawLine(line, { size: 9, indent: 10, color: [0.08, 0.35, 0.58], gap: 12 });
      }
    }
    y -= 6;
  });

  const bytes = await pdfDoc.save();
  return Buffer.from(bytes);
}

export async function generateCandidateResultReportPdfBuffer(data: {
  evaluationTitle: string;
  subject: string;
  candidate: {
    firstName: string;
    lastName: string;
    matricule: string | null;
    classGroup: string | null;
    versionCode: string;
  };
  result: {
    scaledScore: number;
    maxScore: number;
    percentage: number;
    mention: string;
    passed: boolean;
    teacherGlobalFeedback: string;
  };
  questionBreakdown: Array<{
    prompt: string;
    points: number;
    awardedPoints: number;
    teacherComment?: string;
  }>;
}): Promise<Buffer> {
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  let page = pdfDoc.addPage([595.28, 841.89]);
  let y = 790;
  const marginX = 44;

  const drawLine = (text: string, opts?: { size?: number; bold?: boolean; color?: [number, number, number]; gap?: number }) => {
    const size = opts?.size ?? 10;
    const gap = opts?.gap ?? size + 5;
    if (y < 52) {
      page = pdfDoc.addPage([595.28, 841.89]);
      y = 790;
    }
    const c = opts?.color ?? [0.1, 0.14, 0.2];
    page.drawText(sanitizeWinAnsi(text), {
      x: marginX,
      y,
      size,
      font: opts?.bold ? boldFont : font,
      color: rgb(c[0], c[1], c[2]),
    });
    y -= gap;
  };

  drawLine('Simplify Evaluation - Releve officiel de notes', { size: 15, bold: true, color: [0.06, 0.28, 0.45], gap: 22 });
  drawLine(`Epreuve : ${data.evaluationTitle} (${data.subject || 'General'})`, { size: 11.5, bold: true, gap: 18 });
  drawLine(
    `Candidat : ${data.candidate.lastName} ${data.candidate.firstName}${data.candidate.matricule ? ` | Matricule : ${data.candidate.matricule}` : ''} | Version : ${data.candidate.versionCode}`,
    { size: 10, gap: 15 }
  );
  drawLine(
    `Note finale : ${data.result.scaledScore} / ${data.result.maxScore} (${data.result.percentage}%) | Mention : ${data.result.mention} | Decision : ${data.result.passed ? 'Admis' : 'Non admis'}`,
    { size: 10.5, bold: true, color: data.result.passed ? [0.04, 0.45, 0.28] : [0.7, 0.15, 0.15], gap: 22 }
  );

  if (data.result.teacherGlobalFeedback) {
    for (const line of wrapText(`Appreciation : ${data.result.teacherGlobalFeedback}`, 86)) {
      drawLine(line, { size: 9.5, gap: 14 });
    }
    y -= 6;
  }

  data.questionBreakdown.forEach((qb, idx) => {
    for (const line of wrapText(`Q${idx + 1}. ${qb.prompt} (${qb.awardedPoints} / ${qb.points} pt)`, 84)) {
      drawLine(line, { size: 9.5, bold: true, gap: 13 });
    }
    if (qb.teacherComment) {
      for (const line of wrapText(`Observation : ${qb.teacherComment}`, 84)) {
        drawLine(line, { size: 9, color: [0.1, 0.35, 0.55], gap: 12 });
      }
    }
    y -= 4;
  });

  const bytes = await pdfDoc.save();
  return Buffer.from(bytes);
}

// ============================================================================
// PRINTABLE A4 EXAM SUBJECT PDF (CANDIDATE PAPER — NO ANSWERS INCLUDED)
// ============================================================================

function toRoman(num: number): string {
  const romans: Array<[number, string]> = [
    [10, 'X'],
    [9, 'IX'],
    [5, 'V'],
    [4, 'IV'],
    [1, 'I'],
  ];
  let n = Math.max(1, Math.min(30, num));
  let res = '';
  for (const [val, sym] of romans) {
    while (n >= val) {
      res += sym;
      n -= val;
    }
  }
  return res;
}

function stripSectionPrefixFromPrompt(prompt: string): string {
  return String(prompt || '').replace(/^\[[^\]]+\]\s*/, '').trim();
}

function groupQuestionsIntoSections(
  questions: EvaluationQuestionItem[],
  templateSections?: ExamTemplateSection[]
): Array<{
  title: string;
  instructions: string;
  questions: EvaluationQuestionItem[];
  totalPoints: number;
  wordBankEnabled?: boolean;
}> {
  if (Array.isArray(templateSections) && templateSections.length > 0) {
    const usedIds = new Set<string>();
    const groups: Array<{
      title: string;
      instructions: string;
      questions: EvaluationQuestionItem[];
      totalPoints: number;
      wordBankEnabled?: boolean;
    }> = [];

    for (const sec of templateSections) {
      const matching = questions.filter((q) => {
        if (usedIds.has(q.id)) return false;
        const hasTitlePrefix = q.prompt.startsWith(`[${sec.title}]`);
        const sameChapter = q.chapter === sec.title;
        return hasTitlePrefix || sameChapter;
      });

      const chosen =
        matching.length > 0
          ? matching
          : questions
              .filter((q) => !usedIds.has(q.id) && q.questionType === sec.questionType)
              .slice(0, sec.questionCount);

      chosen.forEach((q) => usedIds.add(q.id));
      if (chosen.length > 0) {
        groups.push({
          title: sec.title,
          instructions: sec.instructions,
          questions: chosen,
          totalPoints:
            Math.round(chosen.reduce((s, q) => s + Number(q.points || 1), 0) * 100) / 100,
          wordBankEnabled: sec.wordBankEnabled,
        });
      }
    }

    const leftovers = questions.filter((q) => !usedIds.has(q.id));
    if (leftovers.length > 0) {
      groups.push({
        title: groups.length > 0 ? `Partie ${toRoman(groups.length + 1)} — Questions complémentaires` : 'Questions de l’épreuve',
        instructions: 'Répondez avec précision aux questions ci-dessous.',
        questions: leftovers,
        totalPoints:
          Math.round(leftovers.reduce((s, q) => s + Number(q.points || 1), 0) * 100) / 100,
      });
    }

    if (groups.length > 0) return groups;
  }

  // Fallback grouping by bracket prefix or single group
  const byPrefix = new Map<string, EvaluationQuestionItem[]>();
  for (const q of questions) {
    const m = q.prompt.match(/^\[([^\]]+)\]/);
    const key = m ? m[1].trim() : 'Questions de l’épreuve';
    if (!byPrefix.has(key)) byPrefix.set(key, []);
    byPrefix.get(key)!.push(q);
  }

  return Array.from(byPrefix.entries()).map(([title, qs]) => ({
    title,
    instructions: 'Répondez soigneusement aux questions dans les espaces prévus.',
    questions: qs,
    totalPoints: Math.round(qs.reduce((s, q) => s + Number(q.points || 1), 0) * 100) / 100,
  }));
}

export async function generatePrintableExamSubjectPdfBuffer(params: {
  evaluation: EvaluationSummary;
  questions: EvaluationQuestionItem[];
  style?: PrintableExamStyle;
  headerConfig?: Partial<PrintableHeaderConfig>;
  generalInstructions?: string;
  showWordBank?: boolean;
}): Promise<Buffer> {
  const pdfDoc = await PDFDocument.create();
  const snap = params.evaluation.templateSnapshot;
  const style: PrintableExamStyle =
    params.style || snap?.printStyle || 'classic_framed';

  const isSerif = style === 'university_formal';
  const font: PDFFont = await pdfDoc.embedFont(
    isSerif ? StandardFonts.TimesRoman : StandardFonts.Helvetica
  );
  const boldFont: PDFFont = await pdfDoc.embedFont(
    isSerif ? StandardFonts.TimesRomanBold : StandardFonts.HelveticaBold
  );
  const italicFont: PDFFont = await pdfDoc.embedFont(
    isSerif ? StandardFonts.TimesRomanItalic : StandardFonts.HelveticaOblique
  );

  const headerCfg: PrintableHeaderConfig = {
    institutionName:
      params.headerConfig?.institutionName ??
      snap?.headerConfig?.institutionName ??
      'ÉTABLISSEMENT D’ENSEIGNEMENT / INSTITUTION',
    institutionLogoUrl:
      params.headerConfig?.institutionLogoUrl ??
      snap?.headerConfig?.institutionLogoUrl ??
      null,
    academicYear:
      params.headerConfig?.academicYear ??
      snap?.headerConfig?.academicYear ??
      '2025-2026',
    showCandidateBox:
      params.headerConfig?.showCandidateBox ??
      snap?.headerConfig?.showCandidateBox ??
      true,
    showScoreBox:
      params.headerConfig?.showScoreBox ??
      snap?.headerConfig?.showScoreBox ??
      true,
    showGeneralInstructions:
      params.headerConfig?.showGeneralInstructions ??
      snap?.headerConfig?.showGeneralInstructions ??
      true,
  };

  const generalInstructions =
    params.generalInstructions ??
    snap?.generalInstructions ??
    (params.evaluation.description ||
      'Lisez attentivement chaque question avant de répondre. Écrivez lisiblement dans les espaces prévus.');

  const primaryColor: [number, number, number] =
    style === 'university_formal'
      ? [0.1, 0.12, 0.18]
      : style === 'modern_school'
      ? [0.08, 0.32, 0.58]
      : [0.12, 0.22, 0.38];

  const pageW = 595.28;
  const pageH = 841.89;
  const marginX = 42;
  const contentW = pageW - marginX * 2;
  const bottomLimit = 58;

  const pages: PDFPage[] = [];
  let page = pdfDoc.addPage([pageW, pageH]);
  pages.push(page);
  let y = pageH - 42;

  const addNewPage = () => {
    page = pdfDoc.addPage([pageW, pageH]);
    pages.push(page);
    y = pageH - 48;
    // Running top header on continuation pages
    page.drawText(
      sanitizeWinAnsi(
        `${params.evaluation.title} | ${params.evaluation.subject || 'Épreuve'}${params.evaluation.classGroup ? ` (${params.evaluation.classGroup})` : ''}`
      ),
      {
        x: marginX,
        y: pageH - 30,
        size: 8.5,
        font: italicFont,
        color: rgb(0.42, 0.46, 0.52),
      }
    );
    page.drawLine({
      start: { x: marginX, y: pageH - 35 },
      end: { x: pageW - marginX, y: pageH - 35 },
      thickness: 0.5,
      color: rgb(0.78, 0.82, 0.86),
    });
  };

  const ensureSpace = (neededHeight: number) => {
    if (y - neededHeight < bottomLimit) {
      addNewPage();
    }
  };

  const drawRuledLine = (lineY: number, startX = marginX + 14, endX = pageW - marginX) => {
    page.drawLine({
      start: { x: startX, y: lineY },
      end: { x: endX, y: lineY },
      thickness: 0.6,
      color: rgb(0.55, 0.6, 0.68),
    });
  };

  // Optional embedded logo (PNG/JPG base64)
  let logoXOffset = 0;
  if (headerCfg.institutionLogoUrl && headerCfg.institutionLogoUrl.startsWith('data:image/')) {
    try {
      const base64Part = headerCfg.institutionLogoUrl.split(',')[1];
      if (base64Part) {
        const imgBytes = Buffer.from(base64Part, 'base64');
        const embeddedImg = headerCfg.institutionLogoUrl.includes('image/png')
          ? await pdfDoc.embedPng(imgBytes)
          : headerCfg.institutionLogoUrl.includes('image/jpeg') ||
            headerCfg.institutionLogoUrl.includes('image/jpg')
          ? await pdfDoc.embedJpg(imgBytes)
          : null;
        if (embeddedImg) {
          page.drawImage(embeddedImg, {
            x: marginX,
            y: y - 36,
            width: 38,
            height: 38,
          });
          logoXOffset = 46;
        }
      }
    } catch {
      // Ignore invalid logo format gracefully
    }
  }

  // 1. INSTITUTIONAL HEADER BANNER
  const instName = headerCfg.institutionName || 'ÉTABLISSEMENT SCOLAIRE / UNIVERSITAIRE';
  page.drawText(sanitizeWinAnsi(instName.toUpperCase()), {
    x: marginX + logoXOffset,
    y: y - 10,
    size: 11,
    font: boldFont,
    color: rgb(primaryColor[0], primaryColor[1], primaryColor[2]),
  });

  const rightMeta = `Année académique : ${headerCfg.academicYear || '2025-2026'}`;
  page.drawText(sanitizeWinAnsi(rightMeta), {
    x: pageW - marginX - 165,
    y: y - 10,
    size: 9.5,
    font: boldFont,
    color: rgb(0.25, 0.3, 0.38),
  });

  const subMeta = [
    params.evaluation.subject ? `Matière : ${params.evaluation.subject}` : null,
    params.evaluation.classGroup ? `Classe / Niveau : ${params.evaluation.classGroup}` : null,
    `Durée : ${params.evaluation.durationMinutes} min`,
    `Barème : / ${params.evaluation.maxScore} pts`,
  ]
    .filter(Boolean)
    .join('   |   ');

  page.drawText(sanitizeWinAnsi(subMeta), {
    x: marginX + logoXOffset,
    y: y - 25,
    size: 9.5,
    font,
    color: rgb(0.25, 0.3, 0.38),
  });

  y -= 42;

  // Title banner
  if (style === 'classic_framed' || style === 'modern_school') {
    page.drawRectangle({
      x: marginX,
      y: y - 28,
      width: contentW,
      height: 28,
      color: style === 'modern_school' ? rgb(0.93, 0.96, 1) : rgb(0.95, 0.96, 0.98),
      borderColor: rgb(primaryColor[0], primaryColor[1], primaryColor[2]),
      borderWidth: 1.2,
    });
  } else {
    page.drawLine({
      start: { x: marginX, y },
      end: { x: pageW - marginX, y },
      thickness: 1.4,
      color: rgb(0.1, 0.12, 0.18),
    });
    page.drawLine({
      start: { x: marginX, y: y - 28 },
      end: { x: pageW - marginX, y: y - 28 },
      thickness: 1.4,
      color: rgb(0.1, 0.12, 0.18),
    });
  }

  const cleanTitle = sanitizeWinAnsi(params.evaluation.title.toUpperCase()).slice(0, 72);
  page.drawText(cleanTitle, {
    x: marginX + 12,
    y: y - 18,
    size: 12.5,
    font: boldFont,
    color: rgb(primaryColor[0], primaryColor[1], primaryColor[2]),
  });

  y -= 36;

  // 2. CANDIDATE IDENTIFICATION & SCORE BOX
  if (headerCfg.showCandidateBox !== false) {
    const boxH = 54;
    const scoreW = headerCfg.showScoreBox !== false ? 115 : 0;
    const candW = contentW - (scoreW > 0 ? scoreW + 8 : 0);

    page.drawRectangle({
      x: marginX,
      y: y - boxH,
      width: candW,
      height: boxH,
      borderColor: rgb(0.45, 0.5, 0.58),
      borderWidth: 0.9,
      color: rgb(1, 1, 1),
    });

    page.drawText('NOM & PRÉNOM(S) : _______________________________________________________', {
      x: marginX + 10,
      y: y - 18,
      size: 9.5,
      font: boldFont,
      color: rgb(0.12, 0.16, 0.22),
    });

    page.drawText(
      sanitizeWinAnsi(
        `N° / MATRICULE : _____________________   CLASSE : ${
          params.evaluation.classGroup || '______________'
        }   DATE : ____/____/202__`
      ),
      {
        x: marginX + 10,
        y: y - 40,
        size: 9,
        font,
        color: rgb(0.18, 0.22, 0.28),
      }
    );

    if (scoreW > 0) {
      page.drawRectangle({
        x: marginX + candW + 8,
        y: y - boxH,
        width: scoreW,
        height: boxH,
        borderColor: rgb(primaryColor[0], primaryColor[1], primaryColor[2]),
        borderWidth: 1.1,
        color: rgb(0.98, 0.99, 1),
      });
      page.drawText('NOTE / SCORE', {
        x: marginX + candW + 24,
        y: y - 16,
        size: 8.5,
        font: boldFont,
        color: rgb(primaryColor[0], primaryColor[1], primaryColor[2]),
      });
      page.drawText(sanitizeWinAnsi(`_____ / ${params.evaluation.maxScore}`), {
        x: marginX + candW + 24,
        y: y - 38,
        size: 12,
        font: boldFont,
        color: rgb(0.15, 0.2, 0.28),
      });
    }

    y -= boxH + 10;
  }

  // 3. GENERAL INSTRUCTIONS BOX
  if (headerCfg.showGeneralInstructions !== false && generalInstructions.trim()) {
    const instLines = wrapText(`Consignes générales : ${generalInstructions}`, 88);
    const instBoxH = Math.max(24, instLines.length * 13 + 10);
    ensureSpace(instBoxH + 10);

    page.drawRectangle({
      x: marginX,
      y: y - instBoxH,
      width: contentW,
      height: instBoxH,
      color: rgb(0.97, 0.98, 0.99),
      borderColor: rgb(0.72, 0.76, 0.82),
      borderWidth: 0.7,
    });

    instLines.forEach((line, idx) => {
      page.drawText(sanitizeWinAnsi(line), {
        x: marginX + 8,
        y: y - 14 - idx * 13,
        size: 9,
        font: idx === 0 ? italicFont : font,
        color: rgb(0.2, 0.24, 0.3),
      });
    });

    y -= instBoxH + 12;
  }

  // 4. GROUP QUESTIONS BY SECTION AND RENDER EACH SECTION
  const sections = groupQuestionsIntoSections(params.questions, snap?.sections);
  let globalQNumber = 0;

  for (let sIdx = 0; sIdx < sections.length; sIdx++) {
    const sec = sections[sIdx];
    ensureSpace(48);

    // Section Header Bar
    page.drawRectangle({
      x: marginX,
      y: y - 20,
      width: contentW,
      height: 20,
      color: rgb(0.91, 0.94, 0.98),
      borderColor: rgb(primaryColor[0], primaryColor[1], primaryColor[2]),
      borderWidth: 0.8,
    });

    const secHeaderTitle = sanitizeWinAnsi(
      `${sec.title.toUpperCase()}   (${sec.totalPoints} pt${sec.totalPoints > 1 ? 's' : ''})`
    );
    page.drawText(secHeaderTitle, {
      x: marginX + 8,
      y: y - 14,
      size: 10,
      font: boldFont,
      color: rgb(primaryColor[0], primaryColor[1], primaryColor[2]),
    });
    y -= 24;

    if (sec.instructions) {
      for (const line of wrapText(sec.instructions, 90)) {
        ensureSpace(14);
        page.drawText(sanitizeWinAnsi(line), {
          x: marginX + 4,
          y: y - 10,
          size: 8.8,
          font: italicFont,
          color: rgb(0.32, 0.36, 0.44),
        });
        y -= 12;
      }
      y -= 4;
    }

    // Optional Word Bank Box for fill_blank section
    if (sec.wordBankEnabled || params.showWordBank) {
      const bankWords = Array.from(
        new Set(
          sec.questions.flatMap((q) =>
            Array.isArray(q.structureJson?.wordBank)
              ? q.structureJson!.wordBank!
              : (q.structureJson?.blanks || []).flatMap((b) => b.acceptedAnswers || [])
          )
        )
      )
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b, 'fr'));

      if (bankWords.length > 0) {
        const bankLine = `Banque de mots à utiliser : ${bankWords.join('   •   ')}`;
        const wrappedBank = wrapText(bankLine, 84);
        const bankH = wrappedBank.length * 13 + 10;
        ensureSpace(bankH + 8);
        page.drawRectangle({
          x: marginX + 8,
          y: y - bankH,
          width: contentW - 16,
          height: bankH,
          color: rgb(0.99, 0.98, 0.94),
          borderColor: rgb(0.8, 0.72, 0.45),
          borderWidth: 0.8,
        });
        wrappedBank.forEach((bl, bIdx) => {
          page.drawText(sanitizeWinAnsi(bl), {
            x: marginX + 16,
            y: y - 13 - bIdx * 13,
            size: 9,
            font: bIdx === 0 ? boldFont : font,
            color: rgb(0.25, 0.22, 0.12),
          });
        });
        y -= bankH + 8;
      }
    }

    // Render each question in section
    for (const q of sec.questions) {
      globalQNumber++;
      let cleanPrompt = stripSectionPrefixFromPrompt(q.prompt);
      const rawFillTpl = String(q.structureJson?.templateText || '').trim();
      if (q.questionType === 'fill_blank' && rawFillTpl) {
        const normPrompt = cleanPrompt.replace(/[_{}\s]+/g, ' ').trim().toLowerCase();
        const normTpl = rawFillTpl
          .replace(/\{\{([^}]+)\}\}/g, ' ')
          .replace(/[_{}\s]+/g, ' ')
          .trim()
          .toLowerCase();
        const allAcc = (q.structureJson?.blanks || [])
          .flatMap((b) => b.acceptedAnswers || [])
          .filter(Boolean);
        const promptLeaks = allAcc.some(
          (ans) => ans.length >= 3 && ensureSentenceMasksAnswers(cleanPrompt, [ans]) !== cleanPrompt
        );
        const snippet = normTpl.slice(0, 28);
        if (
          promptLeaks ||
          cleanPrompt.includes('______') ||
          cleanPrompt.includes('_____') ||
          (snippet.length >= 14 && normPrompt.includes(snippet))
        ) {
          cleanPrompt = "Complétez l'énoncé ci-dessous en saisissant le terme manquant :";
        }
      }
      const qHeaderLines = wrapText(
        `${globalQNumber}. ${cleanPrompt}   (${q.points} pt${q.points > 1 ? 's' : ''})`,
        84
      );

      ensureSpace(qHeaderLines.length * 14 + 36);
      for (const ql of qHeaderLines) {
        page.drawText(sanitizeWinAnsi(ql), {
          x: marginX + 4,
          y: y - 11,
          size: 9.8,
          font: boldFont,
          color: rgb(0.1, 0.13, 0.18),
        });
        y -= 14;
      }

      // Render tailored answer zone by questionType (NEVER including answers)
      if (q.questionType === 'qcu' || q.questionType === 'qcm') {
        const choices = q.choices || [];
        for (let cIdx = 0; cIdx < choices.length; cIdx++) {
          const letter = String.fromCharCode(65 + cIdx);
          const choiceLines = wrapText(`${letter}. ${choices[cIdx].choiceText}`, 76);
          ensureSpace(choiceLines.length * 13 + 4);
          // Draw checkbox square [ ]
          page.drawRectangle({
            x: marginX + 18,
            y: y - 10,
            width: 9,
            height: 9,
            borderColor: rgb(0.25, 0.3, 0.38),
            borderWidth: 0.9,
          });
          choiceLines.forEach((cl, lIdx) => {
            page.drawText(sanitizeWinAnsi(cl), {
              x: marginX + 33,
              y: y - 9 - lIdx * 12,
              size: 9.3,
              font,
              color: rgb(0.16, 0.2, 0.26),
            });
          });
          y -= choiceLines.length * 12 + 3;
        }
        y -= 5;
      } else if (q.questionType === 'true_false') {
        ensureSpace(24);
        // True / False checkboxes
        page.drawRectangle({
          x: marginX + 18,
          y: y - 10,
          width: 9,
          height: 9,
          borderColor: rgb(0.25, 0.3, 0.38),
          borderWidth: 0.9,
        });
        page.drawText('VRAI', {
          x: marginX + 31,
          y: y - 9,
          size: 9.2,
          font: boldFont,
          color: rgb(0.16, 0.2, 0.26),
        });

        page.drawRectangle({
          x: marginX + 88,
          y: y - 10,
          width: 9,
          height: 9,
          borderColor: rgb(0.25, 0.3, 0.38),
          borderWidth: 0.9,
        });
        page.drawText('FAUX', {
          x: marginX + 101,
          y: y - 9,
          size: 9.2,
          font: boldFont,
          color: rgb(0.16, 0.2, 0.26),
        });
        y -= 16;

        if (
          q.structureJson?.justificationRequired ||
          q.structureJson?.subVariant === 'justified_true_false' ||
          /justifi/i.test(q.prompt)
        ) {
          ensureSpace(34);
          page.drawText('Justification : ', {
            x: marginX + 18,
            y: y - 9,
            size: 8.8,
            font: italicFont,
            color: rgb(0.3, 0.35, 0.42),
          });
          drawRuledLine(y - 10, marginX + 82, pageW - marginX);
          y -= 16;
          drawRuledLine(y - 8, marginX + 18, pageW - marginX);
          y -= 16;
        }
      } else if (q.questionType === 'fill_blank') {
        const rawTpl = String(q.structureJson?.templateText || '').trim();
        const allAcc = (q.structureJson?.blanks || [])
          .flatMap((b) => b.acceptedAnswers || [])
          .filter(Boolean);
        const maskedRaw = ensureSentenceMasksAnswers(
          rawTpl.replace(/\{\{([^}]+)\}\}/g, '____________'),
          allAcc
        ).replace(/_{3,}/g, '____________');
        const printableTpl = maskedRaw.trim();
        if (printableTpl) {
          const tplLines = wrapText(printableTpl, 80);
          ensureSpace(tplLines.length * 14 + 26);
          for (const tl of tplLines) {
            page.drawText(sanitizeWinAnsi(tl), {
              x: marginX + 16,
              y: y - 10,
              size: 9.4,
              font,
              color: rgb(0.14, 0.17, 0.23),
            });
            y -= 14;
          }
          y -= 4;
        }
        ensureSpace(22);
        const blanks = q.structureJson?.blanks || [];
        const blankCount = Math.max(1, blanks.length);
        const answerSlot =
          blankCount > 1
            ? blanks.map((b, bIdx) => `${bIdx + 1}) ___________________`).join('   ')
            : 'Réponse : ____________________________________________________________';
        page.drawText(sanitizeWinAnsi(answerSlot), {
          x: marginX + 16,
          y: y - 10,
          size: 9.2,
          font,
          color: rgb(0.22, 0.26, 0.34),
        });
        y -= 18;
      } else if (q.questionType === 'matching') {
        const rawPairs =
          Array.isArray(q.structureJson?.pairs) && q.structureJson.pairs.length > 0
            ? q.structureJson.pairs.map((p) => ({ left: p.left, right: p.right }))
            : (q.choices || []).map((c) => ({ left: c.choiceText, right: c.matchTarget || '' }));
        // Shuffle right column deterministically so answer isn't aligned 1-to-1
        const rightTargets = rawPairs.map((p, idx) => ({
          origIdx: idx,
          text: p.right || '',
        }));
        if (rightTargets.length > 1) {
          rightTargets.reverse();
        }

        const rowH = 18;
        const tableH = (rawPairs.length + 1) * rowH + 22;
        ensureSpace(tableH + 10);

        const colAStart = marginX + 14;
        const colBStart = marginX + contentW * 0.48;

        page.drawText('COLONNE A (Notions)', {
          x: colAStart,
          y: y - 10,
          size: 9,
          font: boldFont,
          color: rgb(primaryColor[0], primaryColor[1], primaryColor[2]),
        });
        page.drawText('COLONNE B (Définitions / Cibles)', {
          x: colBStart,
          y: y - 10,
          size: 9,
          font: boldFont,
          color: rgb(primaryColor[0], primaryColor[1], primaryColor[2]),
        });
        y -= 15;

        for (let pIdx = 0; pIdx < rawPairs.length; pIdx++) {
          const leftTxt = `${pIdx + 1}) ${rawPairs[pIdx].left}`.slice(0, 42);
          const rightLetter = String.fromCharCode(65 + pIdx);
          const rightTxt = `${rightLetter}) ${rightTargets[pIdx]?.text || ''}`.slice(0, 48);

          page.drawText(sanitizeWinAnsi(leftTxt), {
            x: colAStart,
            y: y - 10,
            size: 8.8,
            font,
            color: rgb(0.15, 0.18, 0.24),
          });
          page.drawText(sanitizeWinAnsi(rightTxt), {
            x: colBStart,
            y: y - 10,
            size: 8.8,
            font,
            color: rgb(0.15, 0.18, 0.24),
          });
          y -= 15;
        }

        const answerGrid = rawPairs
          .map((_, pIdx) => `${pIdx + 1} -> [ ___ ]`)
          .join('     ');
        page.drawText(sanitizeWinAnsi(`Vos associations :   ${answerGrid}`), {
          x: colAStart,
          y: y - 10,
          size: 9,
          font: boldFont,
          color: rgb(0.2, 0.25, 0.34),
        });
        y -= 20;
      } else if (q.questionType === 'ordering') {
        const items = [...(q.structureJson?.orderedItems || [])];
        if (items.length > 1) items.reverse();
        for (let iIdx = 0; iIdx < items.length; iIdx++) {
          const letter = String.fromCharCode(65 + iIdx);
          ensureSpace(16);
          page.drawText(
            sanitizeWinAnsi(`[ Rang : ___ ]   (${letter}) ${items[iIdx].text.slice(0, 74)}`),
            {
              x: marginX + 16,
              y: y - 10,
              size: 9,
              font,
              color: rgb(0.16, 0.2, 0.26),
            }
          );
          y -= 15;
        }
        y -= 5;
      } else if (q.questionType === 'table_question') {
        const headers = q.structureJson?.tableHeaders || ['Élément', 'À compléter'];
        const rows = q.structureJson?.tableRows || [];
        const colCount = Math.max(2, headers.length);
        const colW = (contentW - 20) / colCount;
        const rowH = 22;

        ensureSpace((rows.length + 1) * rowH + 12);
        // Header row
        for (let c = 0; c < colCount; c++) {
          page.drawRectangle({
            x: marginX + 10 + c * colW,
            y: y - rowH,
            width: colW,
            height: rowH,
            color: rgb(0.93, 0.95, 0.98),
            borderColor: rgb(0.45, 0.5, 0.58),
            borderWidth: 0.8,
          });
          page.drawText(sanitizeWinAnsi((headers[c] || '').slice(0, 36)), {
            x: marginX + 16 + c * colW,
            y: y - 14,
            size: 8.8,
            font: boldFont,
            color: rgb(0.15, 0.2, 0.28),
          });
        }
        y -= rowH;

        for (const r of rows) {
          ensureSpace(rowH + 4);
          const rowCells = Array.isArray(r) ? r : r?.cells || [];
          for (let c = 0; c < colCount; c++) {
            const cell = rowCells[c];
            page.drawRectangle({
              x: marginX + 10 + c * colW,
              y: y - rowH,
              width: colW,
              height: rowH,
              color: rgb(1, 1, 1),
              borderColor: rgb(0.55, 0.6, 0.68),
              borderWidth: 0.7,
            });
            const isEditable = Boolean(cell?.editable ?? cell?.isEditable);
            const cellText = cell && !isEditable ? String(cell.value || '') : '';
            if (cellText) {
              page.drawText(sanitizeWinAnsi(cellText.slice(0, 38)), {
                x: marginX + 16 + c * colW,
                y: y - 14,
                size: 8.6,
                font,
                color: rgb(0.15, 0.18, 0.24),
              });
            }
          }
          y -= rowH;
        }
        y -= 8;
      } else if (
        q.questionType === 'geo_map' ||
        q.questionType === 'science_diagram' ||
        q.questionType === 'image_question'
      ) {
        const zones = q.structureJson?.zones || [];
        const boxH = 54 + zones.length * 16;
        ensureSpace(boxH + 8);
        page.drawRectangle({
          x: marginX + 12,
          y: y - 34,
          width: contentW - 24,
          height: 32,
          color: rgb(0.96, 0.98, 1),
          borderColor: rgb(0.6, 0.68, 0.78),
          borderWidth: 0.8,
        });
        page.drawText(
          sanitizeWinAnsi(
            `Support visuel : ${q.mediaCaption || 'Identifiez les repères numérotés ci-dessous'}`
          ),
          {
            x: marginX + 20,
            y: y - 21,
            size: 8.8,
            font: boldFont,
            color: rgb(0.18, 0.26, 0.4),
          }
        );
        y -= 40;

        zones.forEach((z, zIdx) => {
          ensureSpace(18);
          page.drawText(
            sanitizeWinAnsi(
              `Repère [${zIdx + 1}] (${z.label.slice(0, 42)}) : ________________________________________`
            ),
            {
              x: marginX + 18,
              y: y - 10,
              size: 9,
              font,
              color: rgb(0.16, 0.2, 0.26),
            }
          );
          y -= 16;
        });
        y -= 6;
      } else if (q.questionType === 'numeric') {
        const boxH = 44;
        ensureSpace(boxH + 8);
        page.drawRectangle({
          x: marginX + 14,
          y: y - boxH,
          width: contentW - 28,
          height: boxH,
          color: rgb(0.99, 0.99, 1),
          borderColor: rgb(0.55, 0.6, 0.68),
          borderWidth: 0.8,
        });
        page.drawText('Démarche / Calcul :', {
          x: marginX + 22,
          y: y - 14,
          size: 8.5,
          font: italicFont,
          color: rgb(0.35, 0.4, 0.48),
        });
        page.drawText(
          sanitizeWinAnsi(
            `Résultat final : _______________________ ${q.structureJson?.unitLabel || q.structureJson?.unit || ''}`
          ),
          {
            x: marginX + contentW - 240,
            y: y - 34,
            size: 9.2,
            font: boldFont,
            color: rgb(0.15, 0.2, 0.28),
          }
        );
        y -= boxH + 8;
      } else {
        // short_answer, essay, file_upload -> Ruled lines for handwriting
        const lineCount =
          q.questionType === 'essay' || q.questionType === 'file_upload' ? 6 : 3;
        ensureSpace(lineCount * 17 + 8);
        for (let l = 0; l < lineCount; l++) {
          drawRuledLine(y - 12);
          y -= 17;
        }
        y -= 4;
      }
    }
  }

  // 5. PAGE NUMBERING FOOTER ON ALL PAGES
  const totalPages = pages.length;
  pages.forEach((p, idx) => {
    p.drawLine({
      start: { x: marginX, y: 38 },
      end: { x: pageW - marginX, y: 38 },
      thickness: 0.5,
      color: rgb(0.75, 0.78, 0.82),
    });
    p.drawText(
      sanitizeWinAnsi(
        `${headerCfg.institutionName || 'Simplify Évaluation'} — Sujet d'examen officiel`
      ),
      {
        x: marginX,
        y: 25,
        size: 8,
        font,
        color: rgb(0.45, 0.48, 0.54),
      }
    );
    p.drawText(`Page ${idx + 1} / ${totalPages}`, {
      x: pageW - marginX - 55,
      y: 25,
      size: 8.5,
      font: boldFont,
      color: rgb(0.3, 0.34, 0.4),
    });
  });

  const bytes = await pdfDoc.save();
  return Buffer.from(bytes);
}

// ============================================================================
// SEPARATE PRINTABLE TEACHER ANSWER KEY PDF (CORRIGÉ & BARÈME ENSEIGNANT)
// ============================================================================

function formatExpectedAnswerForTeacherKey(q: EvaluationQuestionItem): string {
  if (q.questionType === 'qcu' || q.questionType === 'qcm' || q.questionType === 'true_false') {
    const correct = (q.choices || [])
      .map((c, idx) => ({ c, letter: String.fromCharCode(65 + idx) }))
      .filter((item) => item.c.isCorrect);
    if (correct.length > 0) {
      return correct
        .map((item) =>
          q.questionType === 'true_false'
            ? item.c.choiceText
            : `${item.letter}. ${item.c.choiceText}`
        )
        .join('  |  ');
    }
  }
  if (q.questionType === 'fill_blank') {
    const blanks = q.structureJson?.blanks || [];
    if (blanks.length > 0) {
      return blanks.map((b) => (b.acceptedAnswers || []).join(' / ')).join(' ; ');
    }
  }
  if (q.questionType === 'short_answer') {
    const acc = q.structureJson?.acceptedAnswers || [];
    if (acc.length > 0) return acc.join('  ou  ');
  }
  if (q.questionType === 'numeric') {
    const numVal = q.structureJson?.expectedNumber ?? q.structureJson?.numericValue;
    if (numVal !== undefined) {
      const unitStr = q.structureJson?.unitLabel || q.structureJson?.unit || '';
      return `${numVal}${unitStr ? ' ' + unitStr : ''}`;
    }
  }
  if (q.questionType === 'matching') {
    const pairs =
      Array.isArray(q.structureJson?.pairs) && q.structureJson.pairs.length > 0
        ? q.structureJson.pairs.map((p) => ({ left: p.left, right: p.right }))
        : (q.choices || []).map((c) => ({ left: c.choiceText, right: c.matchTarget || '' }));
    return pairs.map((p, idx) => `${idx + 1}) ${p.left} -> ${p.right}`).join(' ; ');
  }
  if (q.questionType === 'ordering') {
    return (q.structureJson?.orderedItems || [])
      .map((it, idx) => `${idx + 1}. ${it.text}`)
      .join(' -> ');
  }
  if (q.questionType === 'table_question') {
    const rows = q.structureJson?.tableRows || [];
    return rows
      .map((r: any) => {
        const cells = Array.isArray(r) ? r : r?.cells || [];
        return cells
          .map((c: any) => {
            const isEditable = Boolean(c?.editable ?? c?.isEditable);
            const expected =
              c?.expectedAnswer ||
              (Array.isArray(c?.acceptedVariants) && c.acceptedVariants.length > 0
                ? c.acceptedVariants.join('/')
                : Array.isArray(c?.acceptedAnswers) && c.acceptedAnswers.length > 0
                ? c.acceptedAnswers.join('/')
                : c?.value || '');
            return isEditable ? `[${expected}]` : String(c?.value || '');
          })
          .join(' : ');
      })
      .join(' | ');
  }
  if (
    q.questionType === 'geo_map' ||
    q.questionType === 'science_diagram' ||
    q.questionType === 'image_question'
  ) {
    return (q.structureJson?.zones || [])
      .map((z, idx) => {
        const answers =
          z.expectedAnswer
            ? [z.expectedAnswer, ...(z.acceptedVariants || [])]
            : z.acceptedAnswers || [z.label];
        return `Repère [${idx + 1}] = ${answers.filter(Boolean).join(' / ')}`;
      })
      .join(' ; ');
  }
  if (q.structureJson?.rubricGuidelines) {
    return q.structureJson.rubricGuidelines;
  }
  return q.explanation || 'Correction manuelle par l’enseignant selon la grille.';
}

export async function generatePrintableAnswerKeyPdfBuffer(params: {
  evaluation: EvaluationSummary;
  questions: EvaluationQuestionItem[];
}): Promise<Buffer> {
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const italicFont = await pdfDoc.embedFont(StandardFonts.HelveticaOblique);

  const pageW = 595.28;
  const pageH = 841.89;
  const marginX = 42;
  const contentW = pageW - marginX * 2;

  const pages: PDFPage[] = [];
  let page = pdfDoc.addPage([pageW, pageH]);
  pages.push(page);
  let y = pageH - 44;

  const ensureSpace = (needed: number) => {
    if (y - needed < 54) {
      page = pdfDoc.addPage([pageW, pageH]);
      pages.push(page);
      y = pageH - 46;
    }
  };

  // Confidential Teacher Answer Key Header
  page.drawRectangle({
    x: marginX,
    y: y - 42,
    width: contentW,
    height: 42,
    color: rgb(0.92, 0.97, 0.94),
    borderColor: rgb(0.08, 0.48, 0.28),
    borderWidth: 1.2,
  });

  page.drawText('CORRIGÉ OFFICIEL & BARÈME DE CORRECTION — DOCUMENT ENSEIGNANT SÉPARÉ', {
    x: marginX + 12,
    y: y - 16,
    size: 10.5,
    font: boldFont,
    color: rgb(0.06, 0.4, 0.22),
  });

  page.drawText(
    sanitizeWinAnsi(
      `Épreuve : ${params.evaluation.title} | Matière : ${
        params.evaluation.subject || 'Général'
      } | Barème : / ${params.evaluation.maxScore} pts`
    ),
    {
      x: marginX + 12,
      y: y - 32,
      size: 9,
      font,
      color: rgb(0.15, 0.25, 0.2),
    }
  );

  y -= 56;

  const sections = groupQuestionsIntoSections(
    params.questions,
    params.evaluation.templateSnapshot?.sections
  );
  let qNum = 0;

  for (const sec of sections) {
    ensureSpace(34);
    page.drawRectangle({
      x: marginX,
      y: y - 18,
      width: contentW,
      height: 18,
      color: rgb(0.94, 0.96, 0.98),
    });
    page.drawText(
      sanitizeWinAnsi(`${sec.title.toUpperCase()} (${sec.totalPoints} pts)`),
      {
        x: marginX + 8,
        y: y - 13,
        size: 9.5,
        font: boldFont,
        color: rgb(0.12, 0.24, 0.42),
      }
    );
    y -= 24;

    for (const q of sec.questions) {
      qNum++;
      const cleanPrompt = stripSectionPrefixFromPrompt(q.prompt);
      const qLines = wrapText(
        `Q${qNum}. [${q.points} pt(s)] ${cleanPrompt}`,
        84
      );
      const expectedText = formatExpectedAnswerForTeacherKey(q);
      const ansLines = wrapText(`Réponse attendue : ${expectedText}`, 82);
      const expLines = q.explanation
        ? wrapText(`Justification / Explication : ${q.explanation}`, 82)
        : [];
      const refLine = q.sourceReference
        ? `Référence cours : ${q.sourceReference}${q.chapter ? ` (${q.chapter})` : ''}`
        : '';

      const blockH =
        (qLines.length + ansLines.length + expLines.length + (refLine ? 1 : 0)) * 13 + 14;
      ensureSpace(blockH);

      for (const ql of qLines) {
        page.drawText(sanitizeWinAnsi(ql), {
          x: marginX + 4,
          y: y - 10,
          size: 9.5,
          font: boldFont,
          color: rgb(0.1, 0.14, 0.2),
        });
        y -= 13;
      }

      for (const al of ansLines) {
        page.drawText(sanitizeWinAnsi(al), {
          x: marginX + 14,
          y: y - 10,
          size: 9.2,
          font: boldFont,
          color: rgb(0.05, 0.45, 0.25),
        });
        y -= 13;
      }

      for (const el of expLines) {
        page.drawText(sanitizeWinAnsi(el), {
          x: marginX + 14,
          y: y - 10,
          size: 8.8,
          font,
          color: rgb(0.24, 0.28, 0.36),
        });
        y -= 12;
      }

      if (refLine) {
        page.drawText(sanitizeWinAnsi(refLine.slice(0, 95)), {
          x: marginX + 14,
          y: y - 10,
          size: 8.3,
          font: italicFont,
          color: rgb(0.4, 0.45, 0.54),
        });
        y -= 12;
      }

      y -= 6;
    }
  }

  const totalPages = pages.length;
  pages.forEach((p, idx) => {
    p.drawText(
      sanitizeWinAnsi(`Corrigé enseignant confidentiel — Page ${idx + 1} / ${totalPages}`),
      {
        x: pageW - marginX - 180,
        y: 24,
        size: 8,
        font: boldFont,
        color: rgb(0.06, 0.4, 0.22),
      }
    );
  });

  const bytes = await pdfDoc.save();
  return Buffer.from(bytes);
}
