/**
 * SIMPLIFY — MOTEUR ALGORITHMIQUE AUTONOME DE GÉNÉRATION DE QUIZ (100% SANS IA)
 *
 * RÈGLE ABSOLUE : AUCUNE API D'IA (Ni Gemini, ni OpenAI, ni Claude, ni Mistral).
 * Ce moteur utilise exclusivement :
 * - Segmentation structurelle (pages, diapositives, chapitres, listes, paragraphes, tableaux)
 * - Analyse grammaticale et lexicale déterministe par expressions régulières Unicode (FR / EN)
 * - Extraction de définitions, dates, chiffres/statistiques (avec séparateurs de milliers et %),
 *   concepts clés, causes/conséquences et énumérations à puces
 * - Prise en charge des 4 formats : QCM à réponse unique (mcq), QCM à réponses multiples (mcq_multiple),
 *   Vrai ou Faux (true_false) et Réponse courte (short_answer)
 * - Filtrage par chapitres sélectionnés, langue (FR / EN / Auto) et déduplication par similarité de Jaccard
 */

export type QuizDifficulty = 'easy' | 'medium' | 'hard';
export type QuizQuestionType = 'mcq' | 'mcq_multiple' | 'true_false' | 'short_answer';
export type QuizQuestionTypeMode = 'mcq' | 'mcq_multiple' | 'true_false' | 'short_answer' | 'mixed';
export type QuizLanguage = 'fr' | 'en' | 'auto';

export interface GeneratedQuizOption {
  id: string;
  position: number;
  optionText: string;
  isCorrect: boolean;
}

export interface GeneratedQuizQuestion {
  id: string;
  position: number;
  questionType: QuizQuestionType;
  prompt: string;
  hint: string;
  explanation: string;
  correctAnswerText: string;
  sourceExcerpt: string;
  sourceReference: string;
  confidenceScore: number;
  options: GeneratedQuizOption[];
}

export interface QuizGenerationParams {
  rawText: string;
  documentTitle?: string;
  questionCount: number; // 3..30
  difficulty: QuizDifficulty;
  questionTypeMode: QuizQuestionTypeMode;
  language?: QuizLanguage;
  selectedSectionIndices?: number[];
  excludePrompts?: string[];
}

export interface ParsedSection {
  index: number;
  reference: string; // e.g., "Page 1", "Diapositive 2", "Section 1"
  heading: string;
  sentences: string[];
  bulletItems: string[];
}

export interface QuizGenerationResult {
  suggestedTitle: string;
  suggestedDescription: string;
  questions: GeneratedQuizQuestion[];
  sections: ParsedSection[];
  documentStats: {
    wordCount: number;
    sectionCount: number;
    candidateFactsCount: number;
    isContentSufficient: boolean;
    detectedLanguage: 'fr' | 'en';
    warningMessage?: string;
  };
}

export interface ExtractedFact {
  kind: 'definition' | 'date' | 'number' | 'cause_purpose' | 'enumeration' | 'key_statement';
  subject: string;
  predicate: string;
  targetValue: string;
  fullSentence: string;
  reference: string;
  heading: string;
  baseConfidence: number;
  bulletGroup?: string[];
}

const STOPWORDS_FR = new Set([
  'le', 'la', 'les', 'un', 'une', 'des', 'du', 'de', 'd', 'au', 'aux', 'ce', 'cet', 'cette', 'ces',
  'mon', 'ton', 'son', 'notre', 'votre', 'leur', 'leurs', 'je', 'tu', 'il', 'elle', 'on', 'nous',
  'vous', 'ils', 'elles', 'qui', 'que', 'quoi', 'dont', 'où', 'et', 'ou', 'mais', 'donc', 'or',
  'ni', 'car', 'dans', 'sur', 'sous', 'avec', 'sans', 'pour', 'par', 'en', 'vers', 'chez', 'entre',
  'est', 'sont', 'sera', 'seront', 'été', 'être', 'avoir', 'a', 'ont', 'avait', 'plus', 'moins',
  'très', 'tout', 'tous', 'toute', 'toutes', 'comme', 'ainsi', 'alors', 'après', 'avant', 'autre',
  'autres', 'même', 'mêmes', 'chaque', 'plusieurs', 'certains', 'certaines', 'peut', 'peuvent',
  'selon', 'afin', 'lors', 'dont', 'cela', 'ceci', 'telle', 'telles', 'tels', 'leurs'
]);

const STOPWORDS_EN = new Set([
  'the', 'a', 'an', 'of', 'to', 'in', 'for', 'on', 'with', 'at', 'by', 'from', 'up', 'about',
  'into', 'over', 'after', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has',
  'had', 'do', 'does', 'did', 'will', 'would', 'shall', 'should', 'can', 'could', 'may', 'might',
  'must', 'and', 'or', 'but', 'if', 'because', 'as', 'until', 'while', 'this', 'that', 'these',
  'those', 'it', 'its', 'they', 'them', 'their', 'we', 'our', 'you', 'your', 'which', 'who'
]);

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 8)}`;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildUnicodeWordRegex(cleanTerm: string): RegExp {
  const escaped = escapeRegExp(cleanTerm);
  return new RegExp(`(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])`, 'giu');
}

function stripLeadingArticle(term: string): string {
  return term
    .replace(/^(?:le|la|les|un|une|des|du|de la|de l['’]|l['’]|the|an|a)\s+/iu, '')
    .trim();
}

/**
 * Replaces ALL occurrences of an exact Unicode word/phrase (including French accented characters,
 * ligatures, numbers, and non-Latin scripts such as Arabic) with "______".
 */
export function maskTermInSentence(sentence: string, term: string): string {
  const cleanTerm = (term || '').trim();
  if (!cleanTerm || !sentence) return sentence;

  const fullRegex = buildUnicodeWordRegex(cleanTerm);
  if (fullRegex.test(sentence)) {
    return sentence.replace(fullRegex, '______');
  }

  // If term starts with a definite/indefinite article (e.g. "La membrane plasmique"),
  // also mask occurrences of the core noun phrase ("membrane plasmique").
  const coreTerm = stripLeadingArticle(cleanTerm);
  if (coreTerm && coreTerm !== cleanTerm && coreTerm.length >= 4) {
    const coreRegex = buildUnicodeWordRegex(coreTerm);
    if (coreRegex.test(sentence)) {
      return sentence.replace(coreRegex, '______');
    }
  }

  return sentence;
}

/**
 * Ensures none of the expected answers remain visible in a masked sentence.
 */
export function ensureSentenceMasksAnswers(sentence: string, answers: string[]): string {
  let out = sentence || '';
  const ordered = [...(answers || [])]
    .map((a) => String(a || '').trim())
    .filter((a) => a.length >= 2)
    .sort((a, b) => b.length - a.length);
  for (const ans of ordered) {
    out = maskTermInSentence(out, ans);
  }
  return out;
}

export function extractBestKeywordFromSentence(
  sentence: string,
  excludeTerms: string[] = []
): string | null {
  const excludedSet = new Set(excludeTerms.map((t) => normalizeToken(t)).filter(Boolean));
  const rawTokens = (sentence || '').split(/\s+/);
  const candidates = rawTokens
    .slice(1)
    .map((w) => w.replace(/^[^A-Za-zÀ-ÖØ-öø-ÿ0-9]+|[^A-Za-zÀ-ÖØ-öø-ÿ0-9-]+$/g, ''))
    .filter((w) => {
      if (w.length < 4) return false;
      const lower = w.toLowerCase();
      if (STOPWORDS_FR.has(lower) || STOPWORDS_EN.has(lower)) return false;
      if (excludedSet.has(normalizeToken(w))) return false;
      return maskTermInSentence(sentence, w).includes('______');
    })
    .sort((a, b) => b.length - a.length);

  if (candidates.length > 0) return candidates[0];

  // Fallback including first word if needed
  const anyToken = rawTokens
    .map((w) => w.replace(/^[^A-Za-zÀ-ÖØ-öø-ÿ0-9]+|[^A-Za-zÀ-ÖØ-öø-ÿ0-9-]+$/g, ''))
    .find(
      (w) =>
        w.length >= 4 &&
        !STOPWORDS_FR.has(w.toLowerCase()) &&
        !STOPWORDS_EN.has(w.toLowerCase()) &&
        !excludedSet.has(normalizeToken(w)) &&
        maskTermInSentence(sentence, w).includes('______')
    );
  return anyToken || null;
}

export function normalizeToken(str: string): string {
  return (str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function computeJaccardSimilarity(a: string, b: string): number {
  const tokensA = new Set(
    normalizeToken(a)
      .split(' ')
      .filter((w) => w.length > 2 && !STOPWORDS_FR.has(w) && !STOPWORDS_EN.has(w))
  );
  const tokensB = new Set(
    normalizeToken(b)
      .split(' ')
      .filter((w) => w.length > 2 && !STOPWORDS_FR.has(w) && !STOPWORDS_EN.has(w))
  );
  if (tokensA.size === 0 || tokensB.size === 0) return 0;
  let intersection = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) intersection++;
  }
  const union = tokensA.size + tokensB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function detectDocumentLanguage(text: string, requested?: QuizLanguage): 'fr' | 'en' {
  if (requested === 'fr' || requested === 'en') return requested;
  const sample = (text || '').slice(0, 3000).toLowerCase();
  const words = sample.split(/[^a-zà-ÿ]+/).filter(Boolean);
  let frHits = 0;
  let enHits = 0;
  for (const w of words) {
    if (STOPWORDS_FR.has(w)) frHits++;
    if (STOPWORDS_EN.has(w)) enHits++;
  }
  return enHits > frHits * 1.25 ? 'en' : 'fr';
}

function cleanTextLine(line: string): string {
  return line
    .replace(/\u00A0/g, ' ')
    // Normalize table pipe separators into clean readable dashes
    .replace(/\s*\|\s*/g, ' — ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isNoiseLine(line: string): boolean {
  if (!line || line.length < 4) return true;
  if (/^(page|p\.)\s*\d+(\s*\/\s*\d+)?$/i.test(line)) return true;
  if (/^[-_=*•·.…\s0-9/—]+$/.test(line)) return true;
  if (/^(https?:\/\/|www\.)\S+$/i.test(line)) return true;
  if (/^(confidentiel|tous droits réservés|copyright|©|all rights reserved)/i.test(line) && line.length < 70) {
    return true;
  }
  return false;
}

/**
 * Step 1: Parse raw text into structured sections (Pages, Slides, Headings, Sentences, Bullet lists)
 */
export function parseDocumentIntoSections(rawText: string): ParsedSection[] {
  const lines = (rawText || '').split(/\r?\n/);
  const sections: ParsedSection[] = [];

  let currentRef = 'Section 1';
  let currentHeading = 'Généralités';
  let currentSentences: string[] = [];
  let currentBullets: string[] = [];
  let paragraphBuffer: string[] = [];

  const flushParagraphBuffer = () => {
    if (paragraphBuffer.length === 0) return;
    const joined = paragraphBuffer.join(' ').replace(/\s+/g, ' ').trim();
    paragraphBuffer = [];
    if (joined.length < 3) return;

    const rawSentences = joined
      .split(/(?<=[.!?])\s+(?=[A-ZÀ-Ÿ0-9«"\u0600-\u06FF])/g)
      .map((s) => s.trim())
      .filter((s) => s.length >= 3);

    for (const s of rawSentences) {
      if (s.length <= 380) {
        currentSentences.push(s);
      } else {
        // Split very long unpunctuated blocks into clean clauses without losing any text
        const subParts = s
          .split(/(?<=[;:,—–])\s+/g)
          .map((p) => p.trim())
          .filter(Boolean);
        let acc = '';
        for (const part of subParts) {
          if (!acc) {
            acc = part;
          } else if (acc.length + 1 + part.length <= 360) {
            acc += ' ' + part;
          } else {
            currentSentences.push(acc);
            acc = part;
          }
        }
        if (acc) {
          // If still > 450 chars with no punctuation at all, chunk by words
          if (acc.length > 450) {
            const words = acc.split(/\s+/);
            let wBuf = '';
            for (const w of words) {
              if (!wBuf) wBuf = w;
              else if (wBuf.length + 1 + w.length <= 340) wBuf += ' ' + w;
              else {
                currentSentences.push(wBuf);
                wBuf = w;
              }
            }
            if (wBuf) currentSentences.push(wBuf);
          } else {
            currentSentences.push(acc);
          }
        }
      }
    }
  };

  const pushCurrentSection = () => {
    flushParagraphBuffer();
    if (currentSentences.length > 0 || currentBullets.length > 0) {
      sections.push({
        index: sections.length,
        reference: currentRef,
        heading: currentHeading,
        sentences: [...currentSentences],
        bulletItems: [...currentBullets],
      });
      currentSentences = [];
      currentBullets = [];
    }
  };

  for (const rawLine of lines) {
    const line = cleanTextLine(rawLine);
    if (!line) {
      flushParagraphBuffer();
      continue;
    }

    // Page or Slide marker: --- Page 2 --- or --- Diapositive 3 ---
    const pageMarker = line.match(/^---\s*(Page|Diapositive|Feuille|Slide)\s+([0-9A-Za-zÀ-ÿ\s-]+?)\s*---$/i);
    if (pageMarker) {
      pushCurrentSection();
      currentRef = `${pageMarker[1]} ${pageMarker[2].trim()}`;
      continue;
    }

    if (isNoiseLine(line)) continue;

    // Bullet item detection
    const bulletMatch = line.match(/^(?:[•\-*▪▫▸►]|\d+[.)]|[a-z][.)])\s+(.+)$/i);
    if (bulletMatch) {
      flushParagraphBuffer();
      const itemText = bulletMatch[1].trim();
      if (itemText.length >= 2) {
        currentBullets.push(itemText);
        if (
          itemText.length >= 15 &&
          /[:;,.—]|\b(est|sont|permet|désigne|doit|comprend|is|are|allows|means|must)\b/i.test(itemText)
        ) {
          currentSentences.push(itemText.endsWith('.') ? itemText : `${itemText}.`);
        }
      }
      continue;
    }

    // Heading detection
    const isAllCaps =
      line.length >= 4 &&
      line.length <= 85 &&
      line === line.toUpperCase() &&
      /[A-ZÀ-Ÿ]{3,}/.test(line);
    const isStructuredHeading =
      /^(CHAPITRE|CHAPTER|ARTICLE|SECTION|PARTIE|PART|MODULE|THÈME|TITRE|OBJECTIF|INTRODUCTION|DÉFINITION|CONCLUSION|[IVX]+\.|[0-9]+(\.[0-9]+)*)\b/i.test(
        line
      ) &&
      line.length <= 95 &&
      !line.endsWith('.');

    if (isAllCaps || isStructuredHeading) {
      flushParagraphBuffer();
      if (currentSentences.length > 0 || currentBullets.length > 0) {
        pushCurrentSection();
      }
      currentHeading = line.replace(/^[-•#\s]+/, '').trim();
      if (currentRef.startsWith('Section ')) {
        currentRef = `Section ${sections.length + 1}`;
      }
      continue;
    }

    // If a line looks like a converted table row with 2+ " — " separators, treat it as a standalone sentence
    if ((line.match(/\s—\s/g) || []).length >= 2 && line.length >= 25) {
      flushParagraphBuffer();
      currentSentences.push(line.endsWith('.') ? line : `${line}.`);
      continue;
    }

    paragraphBuffer.push(line);
  }

  pushCurrentSection();
  return sections;
}

/**
 * Step 2: Extract structured educational facts from sections using deterministic patterns
 */
export function extractFactsFromSections(sections: ParsedSection[]): ExtractedFact[] {
  const facts: ExtractedFact[] = [];

  for (const section of sections) {
    // A. Enumeration / List facts (when a section has 3+ clean bullet points)
    if (section.bulletItems.length >= 3) {
      const cleanBullets = section.bulletItems
        .map((b) => b.replace(/[.;:]+$/, '').trim())
        .filter((b) => b.length >= 5 && b.length <= 150);

      if (cleanBullets.length >= 3) {
        facts.push({
          kind: 'enumeration',
          subject:
            section.heading !== 'Généralités'
              ? section.heading
              : `les éléments clés de la ${section.reference}`,
          predicate: 'comprend notamment',
          targetValue: cleanBullets[0],
          fullSentence: `${section.heading} : ${cleanBullets.slice(0, 4).join(' ; ')}.`,
          reference: section.reference,
          heading: section.heading,
          baseConfidence: 90,
          bulletGroup: cleanBullets,
        });
      }
    }

    for (const sentence of section.sentences) {
      const cleanSent = sentence.replace(/\s+/g, ' ').trim();

      // B. Definition Pattern 1: "[Terme] : [Explication]" or "[Terme] — [Explication]"
      // Skip if there are multiple " — " from a 3-column table row where the last segment is a number/duration
      const dashCount = (cleanSent.match(/\s—\s/g) || []).length;
      const colonDef = cleanSent.match(
        /^([A-ZÀ-Ÿ0-9][A-Za-zÀ-ÖØ-öø-ÿ0-9\s'’()-]{2,48}?)\s*(?::|—|–)\s*(.{20,220})$/
      );
      if (colonDef && dashCount <= 1) {
        const subject = colonDef[1].trim();
        const defBody = colonDef[2].replace(/\.$/, '').trim();
        if (
          subject.split(' ').length <= 7 &&
          !/^(page|figure|tableau|exemple|note|remarque|niveau|étape)\b/i.test(subject)
        ) {
          facts.push({
            kind: 'definition',
            subject,
            predicate: 'se définit comme',
            targetValue: defBody,
            fullSentence: cleanSent,
            reference: section.reference,
            heading: section.heading,
            baseConfidence: 94,
          });
          continue;
        }
      }

      // C. Definition Pattern 2 (FR & EN): "[Sujet] (est défini comme|désigne|correspond à|is defined as|refers to|means) [Définition]"
      const verbDef = cleanSent.match(
        /^([A-ZÀ-Ÿ][A-Za-zÀ-ÖØ-öø-ÿ0-9\s'’()-]{2,55}?)\s+(est défini(?:e)? comme|désigne|correspond à|correspond au|signifie|consiste à|consiste en|représente|est un(?:e)?|est le|est la|is defined as|refers to|corresponds to|means|represents|is a|is an|is the)\s+(.{18,220}?)[.!?]?$/i
      );
      if (verbDef) {
        const subject = verbDef[1].trim();
        const verb = verbDef[2].trim();
        const target = verbDef[3].trim();
        if (
          subject.split(' ').length <= 8 &&
          !/^(il|elle|on|ce|cela|ceci|cette|cet|qui|que|dans|selon|pour|it|this|that|there|which)\b/i.test(
            subject
          )
        ) {
          facts.push({
            kind: 'definition',
            subject,
            predicate: verb,
            targetValue: target,
            fullSentence: cleanSent,
            reference: section.reference,
            heading: section.heading,
            baseConfidence: 92,
          });
          continue;
        }
      }

      // D. Cause / Purpose / Function Pattern: "[Sujet] (permet de|a pour objectif de|sert à|vise à|garantit|assure|allows to|aims to|ensures) [Action]"
      const purposeMatch = cleanSent.match(
        /^([A-ZÀ-Ÿ][A-Za-zÀ-ÖØ-öø-ÿ0-9\s'’()-]{3,60}?)\s+(permet de|permet d'|a pour objectif de|a pour but de|sert à|vise à|garantit|assure|impose|allows to|enables|aims to|is used to|ensures|guarantees)\s+(.{18,210}?)[.!?]?$/i
      );
      if (purposeMatch) {
        const subject = purposeMatch[1].trim();
        const verb = purposeMatch[2].trim();
        const target = purposeMatch[3].trim();
        if (!/^(il|elle|on|cela|ceci|it|this|that)\b/i.test(subject)) {
          facts.push({
            kind: 'cause_purpose',
            subject,
            predicate: verb,
            targetValue: target,
            fullSentence: cleanSent,
            reference: section.reference,
            heading: section.heading,
            baseConfidence: 89,
          });
          continue;
        }
      }

      // E. Date / Year Pattern
      const dateMatch = cleanSent.match(
        /(?<![A-Za-zÀ-ÖØ-öø-ÿ0-9])((?:en\s+|depuis\s+|le\s+|du\s+|année\s+|in\s+|since\s+|on\s+)?)(\d{1,2}\s+(?:janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre|january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{4}|(?:18|19|20)\d{2})(?![A-Za-zÀ-ÖØ-öø-ÿ0-9])/i
      );
      if (dateMatch && cleanSent.length >= 30 && cleanSent.length <= 240) {
        const dateValue = dateMatch[2].trim();
        const contextWithoutDate = ensureSentenceMasksAnswers(
          cleanSent.replace(dateMatch[0], '______').replace(/\s+/g, ' ').trim(),
          [dateValue]
        );
        facts.push({
          kind: 'date',
          subject: section.heading !== 'Généralités' ? section.heading : 'Repère temporel',
          predicate: contextWithoutDate,
          targetValue: dateValue,
          fullSentence: cleanSent,
          reference: section.reference,
          heading: section.heading,
          baseConfidence: 88,
        });
        continue;
      }

      // F. Quantitative / Number / Percentage / Duration / Currency / Threshold Pattern
      // Supports space-separated thousands (e.g. "10 000 000 FCFA") and symbols like "%", "€", "$" without \b failure
      const numMatch = cleanSent.match(
        /(?<![A-Za-zÀ-ÖØ-öø-ÿ0-9])(\d{1,3}(?:[\s\u00A0]\d{3})+(?:[.,]\d+)?|\d+(?:[.,]\d+)?)\s*(%|pour\s*cent|percent|jours?|days?|mois|months?|ans?|années?|years?|heures?|hours?|minutes?|secondes?|seconds?|FCFA|XOF|EUR|USD|€|\$|millions?|milliards?|billions?|km|kg|Mo|Go|MB|GB|degrés?|°C|articles?|étapes?|niveaux?|phases?|points?)(?![A-Za-zÀ-ÖØ-öø-ÿ0-9])/i
      );
      if (numMatch && cleanSent.length >= 30 && cleanSent.length <= 240) {
        const numValue = `${numMatch[1].trim()} ${numMatch[2].trim()}`.replace(/\s+/g, ' ');
        const blankedSentence = ensureSentenceMasksAnswers(
          cleanSent.replace(numMatch[0], '______'),
          [numValue, numMatch[1].trim()]
        );
        facts.push({
          kind: 'number',
          subject: section.heading,
          predicate: blankedSentence,
          targetValue: numValue,
          fullSentence: cleanSent,
          reference: section.reference,
          heading: section.heading,
          baseConfidence: 87,
        });
        continue;
      }

      // G. Fallback Key Statement (informative sentence with strong keywords, properly masked with Unicode boundary)
      if (cleanSent.length >= 32 && cleanSent.length <= 280) {
        const words = cleanSent.split(/\s+/);
        const candidateTerms = words
          .slice(1)
          .map((w) => w.replace(/^[^A-Za-zÀ-ÖØ-öø-ÿ0-9]+|[^A-Za-zÀ-ÖØ-öø-ÿ0-9-]+$/g, ''))
          .filter(
            (w) =>
              w.length >= 5 &&
              !STOPWORDS_FR.has(w.toLowerCase()) &&
              !STOPWORDS_EN.has(w.toLowerCase())
          )
          .sort((a, b) => b.length - a.length);

        const primaryTerm = candidateTerms[0];
        if (primaryTerm) {
          const maskedPredicate = maskTermInSentence(cleanSent, primaryTerm);
          if (maskedPredicate.includes('______')) {
            facts.push({
              kind: 'key_statement',
              subject: section.heading,
              predicate: maskedPredicate,
              targetValue: primaryTerm,
              fullSentence: cleanSent,
              reference: section.reference,
              heading: section.heading,
              baseConfidence: 76,
            });
          }
        }

        // Secondary distinct term from the same rich sentence to support high custom question counts
        const secondaryTerm = candidateTerms.find(
          (w) => primaryTerm && normalizeToken(w) !== normalizeToken(primaryTerm) && w.length >= 6
        );
        if (secondaryTerm && cleanSent.length >= 65) {
          const maskedSecondary = maskTermInSentence(cleanSent, secondaryTerm);
          if (maskedSecondary.includes('______')) {
            facts.push({
              kind: 'key_statement',
              subject: section.heading,
              predicate: maskedSecondary,
              targetValue: secondaryTerm,
              fullSentence: cleanSent,
              reference: section.reference,
              heading: section.heading,
              baseConfidence: 71,
            });
          }
        }
      }
    }
  }

  return facts;
}

/**
 * Helper to generate realistic distractors without AI
 */
function negateStatementText(sentence: string, lang: 'fr' | 'en'): string | null {
  if (!sentence) return null;
  if (/\b(est|sont|permet|doit|peut|garantit|assure|vise|constitue|représente|désigne)\b/i.test(sentence)) {
    const mutated = sentence.replace(
      /\b(est|sont|permet|doit|peut|garantit|assure|vise|constitue|représente|désigne)\b/i,
      (m) => (/^[aeiouyéèê]/i.test(m) ? `n'${m} aucunement` : `ne ${m} aucunement`)
    );
    if (mutated !== sentence) return mutated;
  }
  if (/\b(is|are|was|were)\b/i.test(sentence) && !/\b(is|are|was|were)\s+not\b/i.test(sentence)) {
    const mutated = sentence.replace(/\b(is|are|was|were)\b/i, (m) => `${m} not`);
    if (mutated !== sentence) return mutated;
  }
  if (/\b(allows|enables|ensures|guarantees|represents|means|requires|provides)\b/i.test(sentence)) {
    const mutated = sentence.replace(
      /\b(allows|enables|ensures|guarantees|represents|means|requires|provides)\b/i,
      (m) => `does not ${m.replace(/s$/, '')}`
    );
    if (mutated !== sentence) return mutated;
  }
  if (/\b(can|must|should|will)\b/i.test(sentence) && !/\b(cannot|can not|must not|should not|will not)\b/i.test(sentence)) {
    const mutated = sentence.replace(/\b(can|must|should|will)\b/i, (m) =>
      m.toLowerCase() === 'can' ? 'cannot' : `${m} not`
    );
    if (mutated !== sentence) return mutated;
  }
  return lang === 'en' ? null : null;
}

function buildDistractorsForFact(
  fact: ExtractedFact,
  allFacts: ExtractedFact[],
  allBullets: string[],
  lang: 'fr' | 'en',
  forMultipleChoice = false
): string[] {
  const correctNorm = normalizeToken(fact.targetValue);
  const distractors: string[] = [];

  const addCandidate = (cand: string) => {
    const clean = cand.replace(/[.;]+$/, '').trim();
    if (!clean || clean.length < 2) return;
    const norm = normalizeToken(clean);
    if (!norm || norm === correctNorm) return;
    if (distractors.some((d) => normalizeToken(d) === norm)) return;
    if (computeJaccardSimilarity(clean, fact.targetValue) > 0.78) return;
    distractors.push(clean);
  };

  if (forMultipleChoice && fact.kind !== 'enumeration') {
    // For "Which statements are accurate?" never use other TRUE facts as false distractors;
    // instead negate or alter other facts from the document so they are genuinely false.
    const otherFacts = allFacts.filter(
      (f) => f !== fact && normalizeToken(f.fullSentence) !== normalizeToken(fact.fullSentence)
    );
    for (const f of otherFacts) {
      if (distractors.length >= 3) break;
      const negated = negateStatementText(f.fullSentence, lang);
      if (negated) {
        addCandidate(negated);
      } else if (f.kind === 'date') {
        const y = f.targetValue.match(/\b((?:18|19|20)\d{2})\b/);
        if (y) {
          const alt = String(parseInt(y[1], 10) + 7);
          addCandidate(f.fullSentence.replace(y[1], alt));
        }
      }
    }
  } else if (fact.kind === 'date') {
    const yearMatch = fact.targetValue.match(/\b((?:18|19|20)\d{2})\b/);
    for (const f of allFacts) {
      if (f.kind === 'date' && f.targetValue !== fact.targetValue) {
        addCandidate(f.targetValue);
      }
    }
    if (yearMatch) {
      const year = parseInt(yearMatch[1], 10);
      const offsets = [-3, 2, -7, 5, -12, 1];
      for (const off of offsets) {
        const altYear = String(year + off);
        addCandidate(fact.targetValue.replace(String(year), altYear));
      }
    }
  } else if (fact.kind === 'number') {
    for (const f of allFacts) {
      if (f.kind === 'number' && f.targetValue !== fact.targetValue) {
        addCandidate(f.targetValue);
      }
    }
    const numParts = fact.targetValue.match(/^(\d{1,3}(?:[\s\u00A0]\d{3})+|\d+(?:[.,]\d+)?)\s*(.*)$/);
    if (numParts) {
      const cleanNumericStr = numParts[1].replace(/[\s\u00A0]/g, '').replace(',', '.');
      const rawNum = parseFloat(cleanNumericStr);
      const hasSpaces = /\s/.test(numParts[1]);
      const unit = numParts[2] ? ` ${numParts[2].trim()}` : '';
      const formatNum = (n: number) =>
        hasSpaces ? n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ') : String(n).replace('.', ',');

      if (!isNaN(rawNum)) {
        const candidates =
          rawNum <= 10
            ? [rawNum + 2, Math.max(1, rawNum - 1), rawNum * 2, rawNum + 4]
            : [
                Math.round(rawNum * 0.5),
                Math.round(rawNum * 1.5),
                Math.round(rawNum * 2),
                Math.max(1, Math.round(rawNum * 0.75)),
              ];
        for (const c of candidates) {
          addCandidate(`${formatNum(c)}${unit}`);
        }
      }
    }
  } else if (fact.kind === 'enumeration') {
    for (const b of allBullets) {
      if (!fact.bulletGroup?.some((item) => normalizeToken(item) === normalizeToken(b))) {
        addCandidate(b);
      }
    }
    for (const f of allFacts) {
      if ((f.kind === 'definition' || f.kind === 'cause_purpose') && f.targetValue.length <= 120) {
        addCandidate(f.targetValue);
      }
    }
  } else if (fact.kind === 'definition' || fact.kind === 'cause_purpose') {
    const sameKind = allFacts.filter(
      (f) =>
        (f.kind === 'definition' || f.kind === 'cause_purpose') &&
        normalizeToken(f.subject) !== normalizeToken(fact.subject)
    );
    for (const other of sameKind) {
      addCandidate(other.targetValue);
    }
    for (const b of allBullets) {
      if (b.length >= 18 && b.length <= 150) {
        addCandidate(b);
      }
    }
  } else {
    for (const f of allFacts) {
      if (f.kind === 'key_statement' || f.kind === 'definition') {
        addCandidate(f.kind === 'definition' ? f.subject : f.targetValue);
      }
    }
  }

  const genericFallbacks =
    lang === 'en'
      ? [
          'An optional procedure not mentioned in the reference document',
          'A secondary element excluded from the scope described in the text',
          'An external condition independent of the rules stated in this document',
          'None of the statements extracted from this section of the document',
        ]
      : [
          'Une procédure facultative non mentionnée dans le document de référence',
          'Un élément secondaire exclu du périmètre principal décrit dans le texte',
          'Une condition externe indépendante des règles exposées dans ce document',
          'Aucune des propositions issues de cette section du document',
        ];
  for (const fb of genericFallbacks) {
    if (distractors.length >= 3) break;
    addCandidate(fb);
  }

  return distractors.slice(0, 3);
}

/**
 * Deterministic option rotation using a seed index
 */
function rotateOptions(
  options: Array<{ text: string; isCorrect: boolean }>,
  seed: number
): GeneratedQuizOption[] {
  const len = options.length;
  const rotated: Array<{ text: string; isCorrect: boolean }> = [];
  for (let i = 0; i < len; i++) {
    rotated.push(options[(i + seed) % len]);
  }
  return rotated.map((opt, idx) => ({
    id: makeId(`opt_${idx + 1}`),
    position: idx,
    optionText: opt.text,
    isCorrect: opt.isCorrect,
  }));
}

function buildPedagogicalHint(
  fact: ExtractedFact,
  targetType: QuizQuestionType,
  lang: 'fr' | 'en'
): string {
  const sectionLabel =
    fact.heading && fact.heading !== 'Généralités'
      ? `${fact.reference} (« ${fact.heading} »)`
      : fact.reference;

  if (lang === 'en') {
    if (targetType === 'true_false') {
      return `Check the exact wording in ${sectionLabel} regarding "${fact.subject}". Pay attention to any numerical values or negations.`;
    }
    if (fact.kind === 'definition') {
      return `Consult ${sectionLabel}: this question focuses on the definition and core characteristics of "${fact.subject}".`;
    }
    if (fact.kind === 'date') {
      return `Look at the chronological milestones in ${sectionLabel} (${fact.targetValue.length <= 4 ? 'a 4-digit year' : 'a specific date'}).`;
    }
    if (fact.kind === 'number') {
      const unitClue = fact.targetValue.replace(/[0-9\s.,]+/g, '').trim();
      return `Refer to the quantitative indicators in ${sectionLabel}${unitClue ? ` (expressed in ${unitClue})` : ''}.`;
    }
    if (fact.kind === 'enumeration') {
      return `Review the bulleted list under ${sectionLabel} concerning "${fact.subject}".`;
    }
    return `Re-read the passage in ${sectionLabel} related to "${fact.subject}".`;
  }

  if (targetType === 'true_false') {
    return `Indice (${sectionLabel}) : vérifiez si l'affirmation respecte fidèlement le sens, les chiffres ou les conditions énoncés à propos de « ${fact.subject} ».`;
  }
  if (fact.kind === 'definition') {
    return `Indice (${sectionLabel}) : relisez la définition consacrée à « ${fact.subject} » et identifiez sa fonction principale dans le document.`;
  }
  if (fact.kind === 'date') {
    return `Indice (${sectionLabel}) : recherchez le repère temporel (${fact.targetValue.length <= 4 ? 'une année à 4 chiffres' : 'une date précise'}) mentionné dans cette section.`;
  }
  if (fact.kind === 'number') {
    const unitClue = fact.targetValue.replace(/[0-9\s.,]+/g, '').trim();
    return `Indice (${sectionLabel}) : concentrez-vous sur la donnée chiffrée ou le seuil${unitClue ? ` exprimé en « ${unitClue} »` : ''} indiqué dans ce passage.`;
  }
  if (fact.kind === 'enumeration') {
    return `Indice (${sectionLabel}) : reportez-vous à la liste structurée décrivant les composantes de « ${fact.subject} ».`;
  }
  return `Indice (${sectionLabel}) : appuyez-vous sur le passage traitant de « ${fact.subject} » dans cette partie du document.`;
}

/**
 * Converts an ExtractedFact into a concrete GeneratedQuizQuestion
 */
function convertFactToQuestion(
  fact: ExtractedFact,
  targetType: QuizQuestionType,
  index: number,
  allFacts: ExtractedFact[],
  allBullets: string[],
  difficulty: QuizDifficulty,
  lang: 'fr' | 'en'
): GeneratedQuizQuestion {
  const qId = makeId(`q_${index + 1}`);
  const explanation =
    lang === 'en'
      ? `Document excerpt (${fact.reference}): "${fact.fullSentence}"`
      : `Extrait du document (${fact.reference}) : « ${fact.fullSentence} »`;
  const hint = buildPedagogicalHint(fact, targetType, lang);

  // 1. TRUE / FALSE QUESTION (Strictly declarative affirmation, NEVER an interrogative sentence)
  if (targetType === 'true_false') {
    const makeFalseStatement = index % 2 === 1;
    let statement = fact.fullSentence;
    let isTrue = true;

    if (makeFalseStatement) {
      const distractors = buildDistractorsForFact(fact, allFacts, allBullets, lang);
      if (
        (fact.kind === 'date' || fact.kind === 'number') &&
        distractors.length > 0 &&
        fact.fullSentence.includes(fact.targetValue) &&
        distractors[0].length <= 36
      ) {
        const replaced = fact.fullSentence.replace(fact.targetValue, distractors[0]);
        if (replaced !== fact.fullSentence) {
          statement = replaced;
          isTrue = false;
        }
      } else {
        const negated = negateStatementText(fact.fullSentence, lang);
        if (negated && negated !== fact.fullSentence) {
          statement = negated;
          isTrue = false;
        } else if (
          fact.kind === 'definition' &&
          distractors.length > 0 &&
          fact.fullSentence.includes(fact.targetValue) &&
          !distractors[0].startsWith('An optional') &&
          !distractors[0].startsWith('Une procédure')
        ) {
          const replaced = fact.fullSentence.replace(fact.targetValue, distractors[0]);
          if (replaced !== fact.fullSentence) {
            statement = replaced;
            isTrue = false;
          }
        }
      }
    }

    // Ensure statement is a pure declarative sentence ending with "." and never containing "?" or interrogative prefixes
    const cleanAffirmation = statement
      .replace(/^(?:vrai ou faux\s*:\s*|true or false\s*:\s*|est-ce que\s+|quel(?:le)?s?\s+|comment\s+|pourquoi\s+)/i, '')
      .replace(/[?!.]+$/g, '')
      .replace(/\?/g, '.')
      .trim();
    const prompt = `${cleanAffirmation.charAt(0).toUpperCase()}${cleanAffirmation.slice(1)}.`;

    const trueLabel = lang === 'en' ? 'True' : 'Vrai';
    const falseLabel = lang === 'en' ? 'False' : 'Faux';
    const correctAnswerText = isTrue ? trueLabel : falseLabel;

    return {
      id: qId,
      position: index,
      questionType: 'true_false',
      prompt,
      hint,
      explanation,
      correctAnswerText,
      sourceExcerpt: fact.fullSentence,
      sourceReference: fact.reference,
      confidenceScore: fact.baseConfidence,
      options: [
        {
          id: makeId('opt_true'),
          position: 0,
          optionText: trueLabel,
          isCorrect: isTrue,
        },
        {
          id: makeId('opt_false'),
          position: 1,
          optionText: falseLabel,
          isCorrect: !isTrue,
        },
      ],
    };
  }

  // 2. SHORT ANSWER QUESTION
  if (targetType === 'short_answer') {
    let prompt = '';
    let expectedAnswer = fact.targetValue;

    if (fact.kind === 'definition' && fact.subject.length <= 45) {
      const safeDef = ensureSentenceMasksAnswers(fact.targetValue, [fact.subject]);
      prompt =
        lang === 'en'
          ? `Which term or concept from the document matches this definition: "${safeDef}"?`
          : `Quel terme ou concept du document correspond à la définition suivante : « ${safeDef} » ?`;
      expectedAnswer = fact.subject;
    } else if (fact.kind === 'cause_purpose') {
      prompt =
        lang === 'en'
          ? `According to the document, what is the main role or objective of "${fact.subject}"?`
          : `Selon le document, quel est le rôle ou l'objectif principal de « ${fact.subject} » ?`;
      expectedAnswer = `${fact.predicate} ${fact.targetValue}`.replace(/[.;]+$/, '').trim();
    } else if (fact.kind === 'enumeration') {
      prompt =
        lang === 'en'
          ? `Name one key element associated with "${fact.subject}" according to the document:`
          : `Citez un élément clé associé à « ${fact.subject} » selon le document :`;
      expectedAnswer = fact.targetValue;
    } else if (fact.kind === 'date') {
      const basePred = fact.predicate.includes('______')
        ? fact.predicate
        : maskTermInSentence(fact.fullSentence, fact.targetValue);
      const maskedPred = ensureSentenceMasksAnswers(basePred, [fact.targetValue]);
      prompt =
        lang === 'en'
          ? `Which date or year completes the following statement: "${maskedPred}"?`
          : `À quelle date ou année correspond l'élément suivant : « ${maskedPred} » ?`;
      expectedAnswer = fact.targetValue;
    } else if (fact.kind === 'number') {
      const basePred = fact.predicate.includes('______')
        ? fact.predicate
        : maskTermInSentence(fact.fullSentence, fact.targetValue);
      const maskedPred = ensureSentenceMasksAnswers(basePred, [fact.targetValue]);
      prompt =
        lang === 'en'
          ? `What exact value or figure completes this statement from the document: "${maskedPred}"?`
          : `Quelle est la valeur ou mesure exacte qui complète cet énoncé du document : « ${maskedPred} » ?`;
      expectedAnswer = fact.targetValue;
    } else {
      let finalTarget = fact.targetValue;
      let maskedPred = fact.predicate.includes('______')
        ? ensureSentenceMasksAnswers(fact.predicate, [finalTarget])
        : maskTermInSentence(fact.fullSentence, finalTarget);
      if (!maskedPred.includes('______')) {
        const kw = extractBestKeywordFromSentence(fact.fullSentence);
        if (kw) {
          maskedPred = maskTermInSentence(fact.fullSentence, kw);
          finalTarget = kw;
        }
      }
      if (maskedPred.includes('______')) {
        maskedPred = ensureSentenceMasksAnswers(maskedPred, [finalTarget]);
        prompt =
          lang === 'en'
            ? `Complete the missing word in this excerpt from ${fact.reference}: "${maskedPred}"`
            : `Complétez le mot manquant dans cet extrait de ${fact.reference} : « ${maskedPred} »`;
      } else {
        prompt =
          lang === 'en'
            ? `According to ${fact.reference}, what is the key concept regarding "${fact.subject}"?`
            : `Selon ${fact.reference}, quel est le concept clé associé à « ${fact.subject} » ?`;
      }
      expectedAnswer = finalTarget;
    }

    return {
      id: qId,
      position: index,
      questionType: 'short_answer',
      prompt,
      hint,
      explanation,
      correctAnswerText: expectedAnswer.replace(/[.;]+$/, '').trim(),
      sourceExcerpt: fact.fullSentence,
      sourceReference: fact.reference,
      confidenceScore: fact.baseConfidence,
      options: [],
    };
  }

  // 3. MULTIPLE CHOICE WITH MULTIPLE CORRECT ANSWERS (mcq_multiple)
  if (targetType === 'mcq_multiple') {
    let correctItems: string[] = [];
    let prompt = '';

    if (fact.kind === 'enumeration' && fact.bulletGroup && fact.bulletGroup.length >= 2) {
      correctItems = fact.bulletGroup.slice(0, 2).map((b) => b.replace(/[.;]+$/, '').trim());
      prompt =
        lang === 'en'
          ? `Which of the following elements belong to "${fact.subject}" according to the document? (Select all correct answers)`
          : `Quelles propositions font explicitement partie de « ${fact.subject} » selon le document ? (Plusieurs réponses possibles)`;
    } else {
      // Combine current fact with a second verified statement from the same section/document
      const primaryCorrect =
        fact.kind === 'definition'
          ? `${fact.subject} : ${fact.targetValue}`
          : fact.kind === 'cause_purpose'
          ? `${fact.subject} ${fact.predicate} ${fact.targetValue}`
          : fact.fullSentence.replace(/\.$/, '');
      const companionFact = allFacts.find(
        (f) =>
          f !== fact &&
          normalizeToken(f.fullSentence) !== normalizeToken(fact.fullSentence) &&
          (f.reference === fact.reference || f.heading === fact.heading)
      ) || allFacts.find((f) => f !== fact);

      const secondaryCorrect = companionFact
        ? companionFact.kind === 'definition'
          ? `${companionFact.subject} : ${companionFact.targetValue}`
          : companionFact.fullSentence.replace(/\.$/, '')
        : '';

      correctItems = [primaryCorrect, secondaryCorrect].filter(Boolean);
      const cleanHeading =
        fact.heading && fact.heading !== 'Généralités' ? ` (« ${fact.heading} »)` : '';
      prompt =
        lang === 'en'
          ? `Which statements are accurate according to ${fact.reference}${cleanHeading}? (Select all correct answers)`
          : `Quelles affirmations sont exactes d'après ${fact.reference}${cleanHeading} ? (Plusieurs réponses possibles)`;
    }

    const distractors = buildDistractorsForFact(fact, allFacts, allBullets, lang, true);
    const rawOptions: Array<{ text: string; isCorrect: boolean }> = [
      ...correctItems.map((c) => ({ text: c, isCorrect: true })),
      ...distractors.slice(0, Math.max(2, 4 - correctItems.length)).map((d) => ({ text: d, isCorrect: false })),
    ];

    const options = rotateOptions(rawOptions.slice(0, 4), index + 1);
    const correctAnswerText = options
      .filter((o) => o.isCorrect)
      .map((o) => o.optionText)
      .join(' ; ');

    return {
      id: qId,
      position: index,
      questionType: 'mcq_multiple',
      prompt,
      hint,
      explanation,
      correctAnswerText,
      sourceExcerpt: fact.fullSentence,
      sourceReference: fact.reference,
      confidenceScore: fact.baseConfidence,
      options,
    };
  }

  // 4. SINGLE-ANSWER MULTIPLE CHOICE QUESTION (mcq - 4 options, 1 correct)
  let prompt = '';
  let correctOptionText = fact.targetValue.replace(/[.;]+$/, '').trim();

  if (fact.kind === 'definition') {
    if (difficulty === 'hard' && fact.subject.length <= 45) {
      prompt =
        lang === 'en'
          ? `Which concept in the document is defined as: "${fact.targetValue}"?`
          : `Quel concept du document est défini par : « ${fact.targetValue} » ?`;
      correctOptionText = fact.subject;
    } else {
      prompt =
        lang === 'en'
          ? `According to the document, how is "${fact.subject}" defined or characterized?`
          : `Selon le document, comment se définit ou se caractérise « ${fact.subject} » ?`;
    }
  } else if (fact.kind === 'cause_purpose') {
    prompt =
      lang === 'en'
        ? `According to the document, what is the main purpose or role of "${fact.subject}"?`
        : `D'après le document, quel est le rôle ou l'objectif principal de « ${fact.subject} » ?`;
    correctOptionText = `${fact.predicate} ${fact.targetValue}`.replace(/[.;]+$/, '').trim();
  } else if (fact.kind === 'date') {
    prompt =
      lang === 'en'
        ? `Which date or period accurately completes the following statement: "${fact.predicate}"?`
        : `Quelle date ou période complète exactement l'affirmation suivante : « ${fact.predicate} » ?`;
  } else if (fact.kind === 'number') {
    prompt =
      lang === 'en'
        ? `Which numerical value accurately completes the following statement: "${fact.predicate}"?`
        : `Quelle donnée chiffrée complète exactement l'énoncé suivant : « ${fact.predicate} » ?`;
  } else if (fact.kind === 'enumeration') {
    prompt =
      lang === 'en'
        ? `Which of the following explicitly belongs to "${fact.subject}" according to the document?`
        : `Parmi les propositions suivantes, laquelle fait explicitement partie de « ${fact.subject} » selon le document ?`;
  } else {
    prompt =
      lang === 'en'
        ? `Which term accurately completes this excerpt from the document (${fact.reference}): "${fact.predicate}"?`
        : `Quel terme complète fidèlement cet extrait du document (${fact.reference}) : « ${fact.predicate} » ?`;
  }

  let distractors: string[] = [];
  if (fact.kind === 'definition' && difficulty === 'hard' && correctOptionText === fact.subject) {
    const otherSubjects = allFacts
      .filter((f) => f.kind === 'definition' && normalizeToken(f.subject) !== normalizeToken(fact.subject))
      .map((f) => f.subject);
    distractors = otherSubjects.slice(0, 3);
  }
  if (distractors.length < 3) {
    const built = buildDistractorsForFact(fact, allFacts, allBullets, lang);
    for (const b of built) {
      if (distractors.length >= 3) break;
      if (normalizeToken(b) !== normalizeToken(correctOptionText)) {
        distractors.push(b);
      }
    }
  }

  const rawOptions = [
    { text: correctOptionText, isCorrect: true },
    ...distractors.slice(0, 3).map((d) => ({ text: d, isCorrect: false })),
  ];

  const options = rotateOptions(rawOptions, index + 1);

  return {
    id: qId,
    position: index,
    questionType: 'mcq',
    prompt,
    hint,
    explanation,
    correctAnswerText: correctOptionText,
    sourceExcerpt: fact.fullSentence,
    sourceReference: fact.reference,
    confidenceScore: fact.baseConfidence,
    options,
  };
}

/**
 * Main Entry Point: Generate a complete, validated Quiz from document text (100% Rule-Based, Zero AI)
 */
export function generateQuizFromText(params: QuizGenerationParams): QuizGenerationResult {
  const {
    rawText,
    documentTitle,
    questionCount = 10,
    difficulty = 'medium',
    questionTypeMode = 'mixed',
    language = 'auto',
    selectedSectionIndices,
    excludePrompts = [],
  } = params;

  const cleanRaw = (rawText || '').trim();
  const words = cleanRaw.split(/\s+/).filter(Boolean);
  const wordCount = words.length;
  const detectedLang = detectDocumentLanguage(cleanRaw, language);

  const allSections = parseDocumentIntoSections(cleanRaw);
  const activeSections =
    Array.isArray(selectedSectionIndices) && selectedSectionIndices.length > 0
      ? allSections.filter((s) => selectedSectionIndices.includes(s.index))
      : allSections;
  const effectiveSections = activeSections.length > 0 ? activeSections : allSections;

  const allFacts = extractFactsFromSections(effectiveSections);
  const allBullets = effectiveSections.flatMap((s) => s.bulletItems);

  const firstHeading = effectiveSections.find((s) => s.heading && s.heading !== 'Généralités')?.heading;
  const cleanDocTitle = (documentTitle || '')
    .replace(/\.(pdf|docx|pptx|txt)$/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();
  const suggestedTitle = cleanDocTitle
    ? `Quiz — ${cleanDocTitle}`
    : firstHeading
    ? `Quiz : ${firstHeading}`
    : detectedLang === 'en'
    ? 'Interactive Knowledge Quiz'
    : 'Quiz de révision et d’évaluation';

  const suggestedDescription =
    detectedLang === 'en'
      ? `Test your knowledge on the key points of this document (${Math.min(
          questionCount,
          Math.max(1, allFacts.length)
        )} questions).`
      : `Évaluez vos connaissances sur les points clés de ce document (${Math.min(
          questionCount,
          Math.max(1, allFacts.length)
        )} questions).`;

  if (wordCount < 20 || allFacts.length === 0) {
    return {
      suggestedTitle,
      suggestedDescription,
      questions: [],
      sections: allSections,
      documentStats: {
        wordCount,
        sectionCount: allSections.length,
        candidateFactsCount: allFacts.length,
        isContentSufficient: false,
        detectedLanguage: detectedLang,
        warningMessage:
          detectedLang === 'en'
            ? 'The imported document contains too little usable text to automatically generate questions. Please import a fuller document or add your questions manually.'
            : 'Le document importé contient trop peu de texte exploitable pour générer automatiquement des questions pertinentes. Veuillez importer un document plus complet ou ajouter vos questions manuellement.',
      },
    };
  }

  // Sort facts according to requested difficulty
  const prioritizedFacts = [...allFacts].sort((a, b) => {
    if (difficulty === 'easy') {
      const rankEasy = (k: ExtractedFact['kind']) =>
        k === 'definition' ? 5 : k === 'enumeration' ? 4 : k === 'cause_purpose' ? 3 : 2;
      return rankEasy(b.kind) - rankEasy(a.kind) || b.baseConfidence - a.baseConfidence;
    }
    if (difficulty === 'hard') {
      const rankHard = (k: ExtractedFact['kind']) =>
        k === 'number' ? 5 : k === 'date' ? 5 : k === 'cause_purpose' ? 4 : k === 'definition' ? 3 : 2;
      return rankHard(b.kind) - rankHard(a.kind) || b.baseConfidence - a.baseConfidence;
    }
    return b.baseConfidence - a.baseConfidence;
  });

  // Deduplicate facts & filter out excluded prompts
  const selectedFacts: ExtractedFact[] = [];
  const excludedNorms = new Set(excludePrompts.map(normalizeToken));

  for (const candidate of prioritizedFacts) {
    if (selectedFacts.length >= Math.max(questionCount * 2, 60)) break;
    const isDuplicate = selectedFacts.some(
      (existing) =>
        computeJaccardSimilarity(existing.fullSentence, candidate.fullSentence) > 0.78 &&
        normalizeToken(existing.targetValue) === normalizeToken(candidate.targetValue)
    );
    if (!isDuplicate) {
      selectedFacts.push(candidate);
    }
  }

  const questions: GeneratedQuizQuestion[] = [];

  for (let i = 0; i < selectedFacts.length && questions.length < questionCount; i++) {
    const fact = selectedFacts[i];

    let qType: QuizQuestionType = 'mcq';
    if (questionTypeMode === 'mcq') {
      qType = 'mcq';
    } else if (questionTypeMode === 'mcq_multiple') {
      qType = 'mcq_multiple';
    } else if (questionTypeMode === 'true_false') {
      qType = 'true_false';
    } else if (questionTypeMode === 'short_answer') {
      qType = 'short_answer';
    } else {
      const canBeShortAnswer =
        fact.targetValue.split(' ').length <= 4 && fact.targetValue.length <= 35;
      if (fact.kind === 'enumeration' && fact.bulletGroup && fact.bulletGroup.length >= 3) {
        qType = 'mcq_multiple';
      } else if (i % 5 === 2) {
        qType = 'true_false';
      } else if (i % 5 === 4 && canBeShortAnswer) {
        qType = 'short_answer';
      } else {
        qType = 'mcq';
      }
    }

    const generated = convertFactToQuestion(
      fact,
      qType,
      questions.length,
      allFacts,
      allBullets,
      difficulty,
      detectedLang
    );

    if (excludedNorms.has(normalizeToken(generated.prompt))) {
      continue;
    }

    excludedNorms.add(normalizeToken(generated.prompt));
    questions.push(generated);
  }

  // Second pass if the user requested a custom count larger than first-pass facts
  if (questions.length < questionCount && prioritizedFacts.length > 0) {
    for (let i = 0; i < prioritizedFacts.length && questions.length < questionCount; i++) {
      const fact = prioritizedFacts[i];
      const altType: QuizQuestionType =
        questionTypeMode === 'true_false'
          ? 'true_false'
          : questionTypeMode === 'short_answer'
          ? 'short_answer'
          : i % 2 === 0
          ? 'true_false'
          : 'mcq';
      const generated = convertFactToQuestion(
        fact,
        altType,
        questions.length,
        allFacts,
        allBullets,
        difficulty,
        detectedLang
      );
      if (!excludedNorms.has(normalizeToken(generated.prompt))) {
        excludedNorms.add(normalizeToken(generated.prompt));
        questions.push(generated);
      }
    }
  }

  const isContentSufficient = questions.length >= Math.min(3, questionCount);
  const warningMessage =
    questions.length < questionCount
      ? `Le document a permis d'extraire ${questions.length} question(s) fiable(s) sur les ${questionCount} demandées. Vous pouvez compléter ou modifier librement les questions ci-dessous.`
      : undefined;

  return {
    suggestedTitle,
    suggestedDescription,
    questions,
    sections: allSections,
    documentStats: {
      wordCount,
      sectionCount: allSections.length,
      candidateFactsCount: allFacts.length,
      isContentSufficient,
      detectedLanguage: detectedLang,
      warningMessage,
    },
  };
}
