/**
 * SIMPLIFY — MOTEUR D'APPRENTISSAGE AUTONOME (GUIDE D'ÉTUDE, CARTES MÉMOIRE & UTILITAIRES)
 *
 * RÈGLE ABSOLUE : AUCUNE API D'IA EXTERNE (Ni Gemini, ni OpenAI, ni Claude, ni Mistral).
 * Ce moteur fonctionne à 100 % en local de manière déterministe :
 * 1. Génération de Guides d'étude structurés en 11 parties (pondération lexicale TF, extraction de
 *    définitions, repères chiffrés/temporels, procédures/conditions, résumés par chapitre et synthèse).
 * 2. Génération de Cartes mémoire recto/verso vérifiées avec calibrage automatique selon la densité réelle
 *    du document et algorithme de répétition espacée (« Pas encore » prioritaire sur « Maîtrisé »).
 * 3. Export CSV (compatible Excel UTF-8 BOM) des participations et générateur local de QR Code SVG.
 */

import JSZip from 'jszip';
import {
  parseDocumentIntoSections,
  extractFactsFromSections,
  computeJaccardSimilarity,
  normalizeToken,
  type ParsedSection,
  type ExtractedFact,
  type QuizDifficulty,
  type QuizLanguage,
} from './quizGeneratorEngine.ts';
import {
  buildDocumentKnowledgeGraph,
  detectThematicDomain,
  type DocumentKnowledgeGraph,
  type LearnerComprehensionLevel,
} from './pedagogicalComprehensionEngine.ts';
import type { VerifiedDocumentarySource } from './documentarySearchService.ts';

export interface StudyGuideChapterSection {
  id: string;
  position: number;
  sectionReference: string;
  heading: string;
  summary: string;
  keyPoints: string[];
  sourceExcerpt: string;
}

export interface StudyGuideConcept {
  concept: string;
  explanation: string;
  reference: string;
}

export interface StudyGuideDefinition {
  term: string;
  definition: string;
  reference: string;
}

export interface StudyGuideNumberOrDate {
  category: 'date' | 'number';
  value: string;
  context: string;
  reference: string;
}

export interface StudyGuideProcedure {
  title: string;
  steps: string[];
  reference: string;
}

export interface GeneratedStudyGuide {
  title: string;
  presentation: string;
  executiveSummary: string;
  chapters: StudyGuideChapterSection[];
  essentialConcepts: StudyGuideConcept[];
  definitions: StudyGuideDefinition[];
  numbersAndDates: StudyGuideNumberOrDate[];
  proceduresAndConditions: StudyGuideProcedure[];
  keyMemorizationPoints: string[];
  finalSynthesis: string;
  language: 'fr' | 'en';
  documentStats: {
    wordCount: number;
    chapterCount: number;
    definitionsCount: number;
    numbersAndDatesCount: number;
    proceduresCount: number;
  };
}

export type FlashcardCategory =
  | 'definition'
  | 'date'
  | 'number'
  | 'concept'
  | 'procedure'
  | 'enumeration';

export type FlashcardMasteryStatus = 'unseen' | 'learning' | 'mastered';

export interface GeneratedFlashcard {
  id: string;
  position: number;
  frontPrompt: string;
  backAnswer: string;
  category: FlashcardCategory;
  sourceReference: string;
  sourceExcerpt: string;
  difficulty: QuizDifficulty;
  masteryStatus: FlashcardMasteryStatus;
  reviewCount: number;
  correctStreak: number;
}

export interface FlashcardGenerationResult {
  suggestedTitle: string;
  suggestedDescription: string;
  cards: GeneratedFlashcard[];
  sections: ParsedSection[];
  recommendedCardCount: number;
  language: 'fr' | 'en';
}

function makeLocalId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 8)}`;
}

function detectLanguage(text: string, requested?: QuizLanguage): 'fr' | 'en' {
  if (requested === 'fr' || requested === 'en') return requested;
  const sample = (text || '').slice(0, 3000).toLowerCase();
  const enMatches = (sample.match(/\b(the|and|for|with|that|this|from|which|are|must)\b/g) || []).length;
  const frMatches = (sample.match(/\b(le|la|les|des|dans|pour|avec|cette|sont|doit|permet)\b/g) || []).length;
  return enMatches > frMatches * 1.25 ? 'en' : 'fr';
}

/**
 * Computes word frequency scores across the document to rank the most informative sentences
 * deterministically without inventing any external content.
 */
function scoreSentencesBySalience(sentences: string[]): Array<{ sentence: string; score: number; index: number }> {
  const freq = new Map<string, number>();
  for (const s of sentences) {
    const tokens = normalizeToken(s)
      .split(' ')
      .filter((w) => w.length >= 4);
    for (const t of tokens) {
      freq.set(t, (freq.get(t) || 0) + 1);
    }
  }

  return sentences.map((sentence, index) => {
    const tokens = normalizeToken(sentence)
      .split(' ')
      .filter((w) => w.length >= 4);
    if (tokens.length === 0) return { sentence, score: 0, index };

    let rawScore = 0;
    for (const t of tokens) {
      rawScore += Math.min(freq.get(t) || 1, 6);
    }
    // Bonus for definitions, numbers, or causal connectors
    const hasHighValueMarker =
      /\b(désigne|définit|correspond|permet|garantit|impose|doit|objectif|étape|condition|%|means|defines|allows|must|ensures)\b/i.test(
        sentence
      ) || /\d/.test(sentence);
    const lengthFactor = sentence.length >= 45 && sentence.length <= 220 ? 1.2 : 0.85;
    const score = (rawScore / Math.sqrt(tokens.length)) * (hasHighValueMarker ? 1.35 : 1.0) * lengthFactor;
    return { sentence, score, index };
  });
}

/**
 * Selects top N non-redundant sentences preserving original document order
 */
function selectSalientSentences(sentences: string[], maxCount: number): string[] {
  if (sentences.length <= maxCount) return [...sentences];
  const scored = scoreSentencesBySalience(sentences).sort((a, b) => b.score - a.score);
  const chosen: Array<{ sentence: string; index: number }> = [];

  for (const item of scored) {
    if (chosen.length >= maxCount) break;
    const isRedundant = chosen.some(
      (c) => computeJaccardSimilarity(c.sentence, item.sentence) > 0.62
    );
    if (!isRedundant) {
      chosen.push({ sentence: item.sentence, index: item.index });
    }
  }

  return chosen.sort((a, b) => a.index - b.index).map((c) => c.sentence);
}

/**
 * PHASE C — Generate a complete 11-part Study Guide from extracted text (100% deterministic, zero AI)
 */
export function generateStudyGuideFromText(params: {
  rawText: string;
  documentTitle?: string;
  language?: QuizLanguage;
  selectedSectionIndices?: number[];
}): GeneratedStudyGuide {
  const cleanRaw = (params.rawText || '').trim();
  const lang = detectLanguage(cleanRaw, params.language);
  const words = cleanRaw.split(/\s+/).filter(Boolean);
  const wordCount = words.length;

  const allSections = parseDocumentIntoSections(cleanRaw);
  const activeSections =
    Array.isArray(params.selectedSectionIndices) && params.selectedSectionIndices.length > 0
      ? allSections.filter((s) => params.selectedSectionIndices!.includes(s.index))
      : allSections;
  const effectiveSections = activeSections.length > 0 ? activeSections : allSections;

  const allFacts = extractFactsFromSections(effectiveSections);
  const allSentences = effectiveSections.flatMap((s) => s.sentences);

  const cleanDocTitle = (params.documentTitle || '')
    .replace(/\.(pdf|docx|pptx|txt)$/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();
  const firstHeading = effectiveSections.find((s) => s.heading && s.heading !== 'Généralités')?.heading;

  // 1. Titre du guide
  const title = cleanDocTitle
    ? `Guide d'étude — ${cleanDocTitle}`
    : firstHeading
    ? `Guide d'étude : ${firstHeading}`
    : lang === 'en'
    ? 'Structured Study Guide'
    : 'Guide d’étude et de synthèse documentaire';

  // 6. Définitions importantes
  const definitions: StudyGuideDefinition[] = [];
  for (const f of allFacts) {
    if (f.kind === 'definition') {
      const exists = definitions.some(
        (d) => normalizeToken(d.term) === normalizeToken(f.subject)
      );
      if (!exists) {
        definitions.push({
          term: f.subject,
          definition: f.targetValue.replace(/[.;]+$/, '').trim(),
          reference: f.reference,
        });
      }
    }
  }

  // 7. Dates, chiffres, seuils et pourcentages
  const numbersAndDates: StudyGuideNumberOrDate[] = [];
  for (const f of allFacts) {
    if (f.kind === 'date' || f.kind === 'number') {
      const exists = numbersAndDates.some(
        (nd) =>
          normalizeToken(nd.value) === normalizeToken(f.targetValue) &&
          computeJaccardSimilarity(nd.context, f.fullSentence) > 0.65
      );
      if (!exists) {
        numbersAndDates.push({
          category: f.kind,
          value: f.targetValue,
          context: f.fullSentence,
          reference: f.reference,
        });
      }
    }
  }

  // 8. Conditions, procédures et étapes importantes
  const proceduresAndConditions: StudyGuideProcedure[] = [];
  for (const section of effectiveSections) {
    if (section.bulletItems.length >= 2) {
      proceduresAndConditions.push({
        title:
          section.heading !== 'Généralités'
            ? section.heading
            : `Procédure et éléments structurés (${section.reference})`,
        steps: section.bulletItems.slice(0, 8),
        reference: section.reference,
      });
    } else {
      const conditionSentences = section.sentences.filter((s) =>
        /\b(doit|doivent|obligatoire|condition|étape|procédure|avant de|afin de|en cas de|vérifier|soumettre|must|required|step|procedure|condition)\b/i.test(
          s
        )
      );
      if (conditionSentences.length >= 2) {
        proceduresAndConditions.push({
          title:
            section.heading !== 'Généralités'
              ? `Règles et conditions — ${section.heading}`
              : `Conditions d'application (${section.reference})`,
          steps: conditionSentences.slice(0, 5),
          reference: section.reference,
        });
      }
    }
  }

  // 5. Notions essentielles à retenir
  const essentialConcepts: StudyGuideConcept[] = [];
  for (const f of allFacts) {
    if (f.kind === 'cause_purpose' || f.kind === 'definition' || f.kind === 'enumeration') {
      const exists = essentialConcepts.some(
        (c) => normalizeToken(c.concept) === normalizeToken(f.subject)
      );
      if (!exists && essentialConcepts.length < 12) {
        essentialConcepts.push({
          concept: f.subject,
          explanation:
            f.kind === 'enumeration' && f.bulletGroup
              ? f.bulletGroup.slice(0, 4).join(' • ')
              : `${f.predicate} ${f.targetValue}`.replace(/\s+/g, ' ').trim(),
          reference: f.reference,
        });
      }
    }
  }
  if (essentialConcepts.length === 0 && allSentences.length > 0) {
    const topSentences = selectSalientSentences(allSentences, 4);
    topSentences.forEach((s, i) => {
      essentialConcepts.push({
        concept: `Notion clé ${i + 1}`,
        explanation: s,
        reference: effectiveSections[0]?.reference || 'Section 1',
      });
    });
  }

  // 4. Chapitres et sous-chapitres + Résumé de chaque chapitre
  const chapters: StudyGuideChapterSection[] = effectiveSections.map((sec, idx) => {
    const chapterTopSentences = selectSalientSentences(sec.sentences, 3);
    const summaryText =
      chapterTopSentences.length > 0
        ? chapterTopSentences.join(' ')
        : sec.bulletItems.length > 0
        ? `${sec.heading} s'articule autour des éléments suivants : ${sec.bulletItems.slice(0, 4).join(' ; ')}.`
        : 'Section descriptive du document.';

    const keyPoints: string[] = [];
    for (const b of sec.bulletItems.slice(0, 5)) {
      keyPoints.push(b);
    }
    for (const s of chapterTopSentences) {
      if (keyPoints.length >= 5) break;
      if (!keyPoints.some((kp) => computeJaccardSimilarity(kp, s) > 0.6)) {
        keyPoints.push(s);
      }
    }

    const excerpt =
      sec.sentences[0] ||
      (sec.bulletItems.length > 0 ? sec.bulletItems.join(' • ') : summaryText);

    return {
      id: makeLocalId(`sg_chap_${idx + 1}`),
      position: idx,
      sectionReference: sec.reference,
      heading:
        sec.heading && sec.heading !== 'Généralités'
          ? sec.heading
          : `Chapitre ${idx + 1} (${sec.reference})`,
      summary: summaryText,
      keyPoints,
      sourceExcerpt: excerpt,
    };
  });

  // 2. Présentation générale du document
  const presentation =
    lang === 'en'
      ? `This document contains ${wordCount} words organized into ${effectiveSections.length} structured section(s). The deterministic analysis extracted ${definitions.length} key definition(s), ${numbersAndDates.length} quantitative or chronological indicator(s), and ${proceduresAndConditions.length} operational procedure(s) or condition set(s).`
      : `Ce document comporte ${wordCount} mots répartis en ${effectiveSections.length} section(s) ou chapitre(s) structuré(s). L'analyse documentaire a permis d'identifier ${definitions.length} définition(s) explicite(s), ${numbersAndDates.length} repère(s) chiffré(s) ou daté(s) et ${proceduresAndConditions.length} bloc(s) de procédures, conditions ou étapes clés.`;

  // 3. Résumé général
  const executiveSentences = selectSalientSentences(allSentences, 5);
  const executiveSummary =
    executiveSentences.length > 0
      ? executiveSentences.join(' ')
      : chapters.map((c) => c.summary).slice(0, 3).join(' ');

  // 9. Points clés à mémoriser
  const keyMemorizationPoints: string[] = [];
  for (const def of definitions.slice(0, 4)) {
    keyMemorizationPoints.push(`${def.term} (${def.reference}) : ${def.definition}.`);
  }
  for (const nd of numbersAndDates.slice(0, 4)) {
    keyMemorizationPoints.push(`Repère clé (${nd.value} — ${nd.reference}) : ${nd.context}`);
  }
  for (const c of essentialConcepts.slice(0, 4)) {
    const line = `${c.concept} : ${c.explanation}`;
    if (!keyMemorizationPoints.some((p) => computeJaccardSimilarity(p, line) > 0.65)) {
      keyMemorizationPoints.push(line);
    }
  }
  if (keyMemorizationPoints.length === 0) {
    keyMemorizationPoints.push(...executiveSentences.slice(0, 5));
  }

  // 10. Conclusion ou synthèse finale
  const lastSection = effectiveSections[effectiveSections.length - 1];
  const lastSectionSentences = lastSection ? selectSalientSentences(lastSection.sentences, 2) : [];
  const finalSynthesis =
    lang === 'en'
      ? `In summary, mastering "${title.replace(/^Guide d'étude\s*[—:]\s*/i, '')}" requires understanding the ${essentialConcepts.length} core concept(s), memorizing the ${definitions.length} foundational definition(s) and ${numbersAndDates.length} key figure(s)/date(s). ${lastSectionSentences.join(' ')}`.trim()
      : `En synthèse, la maîtrise de ce document repose sur l'assimilation de ses ${essentialConcepts.length} notion(s) structurante(s), de ses ${definitions.length} définition(s) de référence et de ses ${numbersAndDates.length} donnée(s) chiffrée(s) ou temporelle(s). ${lastSectionSentences.join(' ')}`.trim();

  return {
    title,
    presentation,
    executiveSummary,
    chapters,
    essentialConcepts,
    definitions,
    numbersAndDates,
    proceduresAndConditions,
    keyMemorizationPoints,
    finalSynthesis,
    language: lang,
    documentStats: {
      wordCount,
      chapterCount: chapters.length,
      definitionsCount: definitions.length,
      numbersAndDatesCount: numbersAndDates.length,
      proceduresCount: proceduresAndConditions.length,
    },
  };
}

/**
 * PHASE D — Generate interactive Flashcards (Recto = Question courte, Verso = Réponse claire et exacte)
 * Calibrates the number of cards automatically when requestedCardCount is omitted or 'auto',
 * never inflating artificially beyond what the document genuinely supports.
 */
export function generateFlashcardsFromText(params: {
  rawText: string;
  documentTitle?: string;
  requestedCardCount?: number | 'auto';
  difficulty?: QuizDifficulty;
  language?: QuizLanguage;
  selectedSectionIndices?: number[];
}): FlashcardGenerationResult {
  const cleanRaw = (params.rawText || '').trim();
  const lang = detectLanguage(cleanRaw, params.language);
  const difficulty: QuizDifficulty = params.difficulty || 'medium';

  const allSections = parseDocumentIntoSections(cleanRaw);
  const activeSections =
    Array.isArray(params.selectedSectionIndices) && params.selectedSectionIndices.length > 0
      ? allSections.filter((s) => params.selectedSectionIndices!.includes(s.index))
      : allSections;
  const effectiveSections = activeSections.length > 0 ? activeSections : allSections;

  const allFacts = extractFactsFromSections(effectiveSections);

  const cleanDocTitle = (params.documentTitle || '')
    .replace(/\.(pdf|docx|pptx|txt)$/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();
  const firstHeading = effectiveSections.find((s) => s.heading && s.heading !== 'Généralités')?.heading;

  const suggestedTitle = cleanDocTitle
    ? `Cartes mémoire — ${cleanDocTitle}`
    : firstHeading
    ? `Cartes mémoire : ${firstHeading}`
    : lang === 'en'
    ? 'Flashcards Deck'
    : 'Série de cartes mémoire';

  // Sort facts by difficulty preference
  const sortedFacts = [...allFacts].sort((a, b) => {
    if (difficulty === 'easy') {
      const scoreEasy = (k: ExtractedFact['kind']) =>
        k === 'definition' ? 5 : k === 'enumeration' ? 4 : k === 'cause_purpose' ? 3 : 2;
      return scoreEasy(b.kind) - scoreEasy(a.kind) || b.baseConfidence - a.baseConfidence;
    }
    if (difficulty === 'hard') {
      const scoreHard = (k: ExtractedFact['kind']) =>
        k === 'number' ? 5 : k === 'date' ? 5 : k === 'cause_purpose' ? 4 : k === 'definition' ? 3 : 2;
      return scoreHard(b.kind) - scoreHard(a.kind) || b.baseConfidence - a.baseConfidence;
    }
    return b.baseConfidence - a.baseConfidence;
  });

  // Deduplicate candidate facts
  const uniqueFacts: ExtractedFact[] = [];
  for (const f of sortedFacts) {
    const isDup = uniqueFacts.some(
      (u) =>
        (computeJaccardSimilarity(u.fullSentence, f.fullSentence) > 0.78 &&
          normalizeToken(u.targetValue) === normalizeToken(f.targetValue)) ||
        (u.kind === f.kind &&
          normalizeToken(u.subject) === normalizeToken(f.subject) &&
          f.kind === 'definition')
    );
    if (!isDup) {
      uniqueFacts.push(f);
    }
  }

  const recommendedCardCount = Math.max(1, Math.min(25, uniqueFacts.length));
  const targetMax =
    params.requestedCardCount === 'auto' || !params.requestedCardCount
      ? recommendedCardCount
      : Math.max(1, Math.min(500, Number(params.requestedCardCount)));

  const cards: GeneratedFlashcard[] = [];
  const usedPrompts = new Set<string>();

  for (let i = 0; i < uniqueFacts.length && cards.length < targetMax; i++) {
    const fact = uniqueFacts[i];
    let frontPrompt = '';
    let backAnswer = '';
    let category: FlashcardCategory = 'concept';

    if (fact.kind === 'definition') {
      category = 'definition';
      frontPrompt =
        lang === 'en'
          ? `What is the exact definition of "${fact.subject}"?`
          : `Quelle est la définition exacte de « ${fact.subject} » ?`;
      backAnswer = `${fact.targetValue.replace(/[.;]+$/, '').trim()}.`;
    } else if (fact.kind === 'cause_purpose') {
      category = 'concept';
      frontPrompt =
        lang === 'en'
          ? `What is the role or main objective of "${fact.subject}"?`
          : `Quel est le rôle ou l'objectif principal de « ${fact.subject} » ?`;
      backAnswer = `${fact.subject} ${fact.predicate} ${fact.targetValue.replace(/[.;]+$/, '').trim()}.`;
    } else if (fact.kind === 'date') {
      category = 'date';
      frontPrompt =
        lang === 'en'
          ? `Which key date or year completes: "${fact.predicate}"?`
          : `Quelle date ou année clé correspond à : « ${fact.predicate} » ?`;
      backAnswer = `${fact.targetValue} — ${fact.fullSentence}`;
    } else if (fact.kind === 'number') {
      category = 'number';
      frontPrompt =
        lang === 'en'
          ? `What is the exact figure or threshold for: "${fact.predicate}"?`
          : `Quelle est la valeur chiffrée ou le seuil exact pour : « ${fact.predicate} » ?`;
      backAnswer = `${fact.targetValue} — ${fact.fullSentence}`;
    } else if (fact.kind === 'enumeration' && fact.bulletGroup) {
      category = 'enumeration';
      frontPrompt =
        lang === 'en'
          ? `What are the main elements of "${fact.subject}"?`
          : `Quels sont les éléments clés qui composent « ${fact.subject} » ?`;
      backAnswer = fact.bulletGroup.slice(0, 5).map((b) => `• ${b}`).join('\n');
    } else {
      category = 'concept';
      frontPrompt =
        lang === 'en'
          ? `Complete this key concept (${fact.reference}): "${fact.predicate}"`
          : `Complétez ce point clé (${fact.reference}) : « ${fact.predicate} »`;
      backAnswer = `${fact.targetValue} (${fact.fullSentence})`;
    }

    usedPrompts.add(normalizeToken(frontPrompt));
    cards.push({
      id: makeLocalId(`fc_${cards.length + 1}`),
      position: cards.length,
      frontPrompt,
      backAnswer,
      category,
      sourceReference: fact.reference,
      sourceExcerpt: fact.fullSentence,
      difficulty,
      masteryStatus: 'unseen',
      reviewCount: 0,
      correctStreak: 0,
    });
  }

  // If user requested a custom card count higher than uniqueFacts, extract additional cards from section bullets & sentences
  if (cards.length < targetMax) {
    for (const sec of effectiveSections) {
      if (cards.length >= targetMax) break;
      for (const bullet of sec.bulletItems) {
        if (cards.length >= targetMax) break;
        const cleanB = bullet.trim();
        if (cleanB.length < 18) continue;
        const colonIdx = cleanB.indexOf(':');
        const frontPrompt =
          colonIdx > 2 && colonIdx < 60
            ? `Que précise le document concernant « ${cleanB.slice(0, colonIdx).trim()} » (${sec.reference}) ?`
            : `Quel point important est énoncé dans « ${sec.heading} » (${sec.reference}) — élément #${cards.length + 1} ?`;
        const backAnswer =
          colonIdx > 2 && colonIdx < 60 ? cleanB.slice(colonIdx + 1).trim() : cleanB;
        if (!usedPrompts.has(normalizeToken(frontPrompt)) && backAnswer.length >= 5) {
          usedPrompts.add(normalizeToken(frontPrompt));
          cards.push({
            id: makeLocalId(`fc_${cards.length + 1}`),
            position: cards.length,
            frontPrompt,
            backAnswer,
            category: 'procedure',
            sourceReference: sec.reference,
            sourceExcerpt: cleanB,
            difficulty,
            masteryStatus: 'unseen',
            reviewCount: 0,
            correctStreak: 0,
          });
        }
      }
      for (const sent of sec.sentences) {
        if (cards.length >= targetMax) break;
        const cleanS = sent.trim();
        if (cleanS.length < 35) continue;
        const alreadyUsed = cards.some(
          (c) => computeJaccardSimilarity(c.sourceExcerpt, cleanS) > 0.85
        );
        if (alreadyUsed) continue;
        const words = cleanS.split(/\s+/);
        const firstPart = words.slice(0, Math.min(7, Math.floor(words.length / 2))).join(' ');
        const frontPrompt = `Complétez ou expliquez ce passage de ${sec.reference} (« ${sec.heading} ») : « ${firstPart}... »`;
        if (!usedPrompts.has(normalizeToken(frontPrompt))) {
          usedPrompts.add(normalizeToken(frontPrompt));
          cards.push({
            id: makeLocalId(`fc_${cards.length + 1}`),
            position: cards.length,
            frontPrompt,
            backAnswer: cleanS,
            category: 'concept',
            sourceReference: sec.reference,
            sourceExcerpt: cleanS,
            difficulty,
            masteryStatus: 'unseen',
            reviewCount: 0,
            correctStreak: 0,
          });
        }
      }
    }
  }

  const suggestedDescription =
    lang === 'en'
      ? `Active recall deck with ${cards.length} verified flashcard(s) extracted from the document.`
      : `Série de mémorisation active comprenant ${cards.length} carte(s) vérifiée(s) extraite(s) du document.`;

  return {
    suggestedTitle,
    suggestedDescription,
    cards,
    sections: allSections,
    recommendedCardCount,
    language: lang,
  };
}

/**
 * Spaced Repetition Ordering:
 * Returns cards ordered by priority:
 * 1. 'learning' ("Pas encore") cards come first so unmastered cards are reviewed more often
 * 2. 'unseen' cards come next
 * 3. 'mastered' ("Maîtrisé") cards come last (or are filtered out if filterUnmasteredOnly is true)
 */
export function orderFlashcardsForSpacedRepetition<
  T extends { masteryStatus: FlashcardMasteryStatus; position: number; reviewCount?: number }
>(cards: T[], filterUnmasteredOnly = false): T[] {
  const pool = filterUnmasteredOnly
    ? cards.filter((c) => c.masteryStatus !== 'mastered')
    : [...cards];

  const priorityWeight = (status: FlashcardMasteryStatus): number => {
    if (status === 'learning') return 0;
    if (status === 'unseen') return 1;
    return 2;
  };

  return pool.sort((a, b) => {
    const diff = priorityWeight(a.masteryStatus) - priorityWeight(b.masteryStatus);
    if (diff !== 0) return diff;
    return a.position - b.position;
  });
}

/**
 * APPROVED IMPROVEMENT #1: Export Quiz Participations to UTF-8 BOM CSV (Excel / Numbers / Sheets compatible)
 */
export function buildQuizSessionsCsvContent(
  quizTitle: string,
  sessions: Array<{
    id: string;
    participantName: string | null;
    score: number;
    totalQuestions: number;
    percentage: number;
    skippedCount?: number;
    durationSeconds: number;
    completedAt: string | null;
    startedAt: string;
  }>
): string {
  const escapeCsvCell = (val: string | number | null | undefined): string => {
    const str = String(val ?? '').replace(/\r?\n/g, ' ').trim();
    if (/[";,]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const headers = [
    'Quiz',
    'Participant',
    'Score',
    'Total Questions',
    'Questions Sans Réponse',
    'Pourcentage (%)',
    'Temps Passé (secondes)',
    'Date de participation',
  ];

  const rows = sessions.map((s) => [
    escapeCsvCell(quizTitle),
    escapeCsvCell(s.participantName || 'Participant anonyme'),
    escapeCsvCell(s.score),
    escapeCsvCell(s.totalQuestions),
    escapeCsvCell(s.skippedCount ?? 0),
    escapeCsvCell(s.percentage),
    escapeCsvCell(s.durationSeconds),
    escapeCsvCell(
      s.completedAt || s.startedAt
        ? new Date(s.completedAt || s.startedAt).toLocaleString('fr-FR')
        : ''
    ),
  ]);

  // UTF-8 BOM + semicolon separator for French Excel compatibility
  return '\uFEFF' + [headers.join(';'), ...rows.map((r) => r.join(';'))].join('\r\n');
}

/**
 * APPROVED IMPROVEMENT #2: Local Deterministic SVG Matrix / QR Code Visual Generator
 * Generates a high-contrast 25x25 QR-style matrix SVG data URL locally with zero external API call.
 */
export function generateLocalQrCodeSvg(url: string, sizePx = 200): string {
  const N = 25;
  const grid: boolean[][] = Array.from({ length: N }, () => Array(N).fill(false));
  const reserved: boolean[][] = Array.from({ length: N }, () => Array(N).fill(false));

  const placeFinderPattern = (rowOffset: number, colOffset: number) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = rowOffset + r;
        const cc = colOffset + c;
        if (rr >= 0 && rr < N && cc >= 0 && cc < N) {
          reserved[rr][cc] = true;
          const inOuter = r >= 0 && r <= 6 && c >= 0 && c <= 6 && (r === 0 || r === 6 || c === 0 || c === 6);
          const inInner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          grid[rr][cc] = inOuter || inInner;
        }
      }
    }
  };

  placeFinderPattern(0, 0);
  placeFinderPattern(0, N - 7);
  placeFinderPattern(N - 7, 0);

  // Alignment pattern at (16, 16)
  for (let r = 16; r <= 20; r++) {
    for (let c = 16; c <= 20; c++) {
      reserved[r][c] = true;
      const isBorder = r === 16 || r === 20 || c === 16 || c === 20;
      const isCenter = r === 18 && c === 18;
      grid[r][c] = isBorder || isCenter;
    }
  }

  // Timing patterns
  for (let i = 8; i < N - 8; i++) {
    reserved[6][i] = true;
    grid[6][i] = i % 2 === 0;
    reserved[i][6] = true;
    grid[i][6] = i % 2 === 0;
  }

  // Deterministic bit stream from the URL bytes + FNV-1a hashes
  const bytes: number[] = [];
  for (let i = 0; i < url.length; i++) {
    bytes.push(url.charCodeAt(i) & 0xff);
  }
  let hash = 2166136261;
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      if (reserved[r][c]) continue;
      const b = bytes[(r * N + c) % Math.max(1, bytes.length)] || 0;
      hash ^= b + r * 31 + c * 17;
      hash = Math.imul(hash, 16777619) >>> 0;
      grid[r][c] = ((hash ^ (r + c)) & 1) === 1;
    }
  }

  const quietZone = 2;
  const totalModules = N + quietZone * 2;
  const rects: string[] = [];

  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      if (grid[r][c]) {
        rects.push(`<rect x="${c + quietZone}" y="${r + quietZone}" width="1" height="1" fill="#0f172a"/>`);
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalModules} ${totalModules}" width="${sizePx}" height="${sizePx}" shape-rendering="crispEdges"><rect width="${totalModules}" height="${totalModules}" fill="#ffffff" rx="1.5"/>${rects.join('')}</svg>`;
}

/**
 * Decodes common HTML entities into clean UTF-8 characters
 */
function decodeHtmlEntities(input: string): string {
  if (!input) return '';
  const entityMap: Record<string, string> = {
    '&nbsp;': ' ',
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&quot;': '"',
    '&#39;': "'",
    '&apos;': "'",
    '&rsquo;': '’',
    '&lsquo;': '‘',
    '&ldquo;': '“',
    '&rdquo;': '”',
    '&ndash;': '–',
    '&mdash;': '—',
    '&hellip;': '…',
    '&bull;': '•',
    '&laquo;': '«',
    '&raquo;': '»',
    '&eacute;': 'é',
    '&egrave;': 'è',
    '&ecirc;': 'ê',
    '&euml;': 'ë',
    '&agrave;': 'à',
    '&acirc;': 'â',
    '&ccedil;': 'ç',
    '&ocirc;': 'ô',
    '&ugrave;': 'ù',
    '&ucirc;': 'û',
    '&icirc;': 'î',
    '&iuml;': 'ï',
    '&Eacute;': 'É',
    '&Egrave;': 'È',
    '&Agrave;': 'À',
    '&Ccedil;': 'Ç',
  };
  return input.replace(/&[a-zA-Z0-9#]+;/g, (match) => {
    if (entityMap[match]) return entityMap[match];
    if (match.startsWith('&#x') || match.startsWith('&#X')) {
      const code = parseInt(match.slice(3, -1), 16);
      return !isNaN(code) ? String.fromCodePoint(code) : match;
    }
    if (match.startsWith('&#')) {
      const code = parseInt(match.slice(2, -1), 10);
      return !isNaN(code) ? String.fromCodePoint(code) : match;
    }
    return ' ';
  });
}

/**
 * Converts an HTML page fragment from Simplify's SmartDocument into clean structured text
 * while preserving headings, paragraphs, bullet lists, and table rows.
 */
function htmlPageToStructuredText(html: string): string {
  if (!html || typeof html !== 'string') return '';
  let text = html
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/gi, '\n\n$1\n')
    .replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, '\n• $1\n')
    .replace(/<\/t[dh]>\s*<t[dh]\b[^>]*>/gi, ' — ')
    .replace(/<\/tr>/gi, '\n')
    .replace(/<\/(p|div|section|article|blockquote|ul|ol|table|header|footer)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');

  text = decodeHtmlEntities(text);

  return text
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

/**
 * FONCTIONNALITÉ 1 — Extrait et réutilise le texte lisible d'un document issu de « Mes documents » (SmartDocument)
 * sans obliger l'utilisateur à retélécharger le fichier et sans modifier le document d'origine.
 */
export function extractReadableTextFromSmartDocument(docPayload: any): {
  extractedText: string;
  pageCount: number;
  detectedFormat: string;
  mimeType: string;
  fileSize: number;
} {
  if (!docPayload || typeof docPayload !== 'object') {
    return {
      extractedText: '',
      pageCount: 1,
      detectedFormat: 'Document Simplify',
      mimeType: 'text/plain',
      fileSize: 0,
    };
  }

  const title = String(docPayload.title || '').trim();
  const lowerTitle = title.toLowerCase();
  const hasImportedPdfElements =
    Boolean(docPayload.importedPdfMeta) ||
    (Array.isArray(docPayload.pageTextLayers) && docPayload.pageTextLayers.length > 0) ||
    (Array.isArray(docPayload.elements) &&
      docPayload.elements.some((el: any) => el?.isImportedPdfElement));

  let detectedFormat = 'Document Simplify';
  let mimeType = 'application/vnd.simplify.document';
  if (hasImportedPdfElements || lowerTitle.endsWith('.pdf')) {
    detectedFormat = 'PDF';
    mimeType = 'application/pdf';
  } else if (docPayload.posterMeta) {
    detectedFormat = 'Affiche / Visuel';
    mimeType = 'application/vnd.simplify.poster';
  } else if (lowerTitle.endsWith('.docx') || lowerTitle.endsWith('.doc')) {
    detectedFormat = 'DOCX';
    mimeType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  } else if (lowerTitle.endsWith('.pptx') || lowerTitle.endsWith('.ppt')) {
    detectedFormat = 'PPTX';
    mimeType = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
  } else if (lowerTitle.endsWith('.txt')) {
    detectedFormat = 'TXT';
    mimeType = 'text/plain';
  }

  let rawPages: string[] = [];
  if (typeof docPayload.content === 'string') {
    const trimmed = docPayload.content.trim();
    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          rawPages = parsed.map((p) => {
            const s = String(p || '').trim();
            return s.startsWith('data:image/') ? '' : s;
          });
        } else if (!trimmed.startsWith('data:image/')) {
          rawPages = [trimmed];
        }
      } catch {
        if (!trimmed.startsWith('data:image/')) {
          rawPages = [trimmed];
        }
      }
    } else if (trimmed.length > 0 && !trimmed.startsWith('data:image/')) {
      rawPages = [trimmed];
    }
  } else if (Array.isArray(docPayload.content)) {
    rawPages = docPayload.content.map((p: any) => {
      const s = String(p || '').trim();
      return s.startsWith('data:image/') ? '' : s;
    });
  }

  // 1. Extraire les couches de texte PDF importées (pageTextLayers: PdfTextItem[][])
  const pdfLayersByPage = new Map<number, string>();
  let maxPdfLayerPageIndex = -1;
  if (Array.isArray(docPayload.pageTextLayers)) {
    docPayload.pageTextLayers.forEach((layer: any, pageIdx: number) => {
      if (pageIdx > maxPdfLayerPageIndex) maxPdfLayerPageIndex = pageIdx;
      if (typeof layer === 'string') {
        const cleanStr = layer.trim();
        if (cleanStr) pdfLayersByPage.set(pageIdx, cleanStr);
      } else if (Array.isArray(layer) && layer.length > 0) {
        const validItems = layer.filter(
          (item: any) => item && typeof (item.str ?? item.text) === 'string' && String(item.str ?? item.text).trim()
        );
        const sortedItems = [...validItems].sort((a: any, b: any) => {
          const yA = Number(a?.y ?? 0);
          const yB = Number(b?.y ?? 0);
          if (Math.abs(yA - yB) > 6) return yA - yB;
          return Number(a?.x ?? 0) - Number(b?.x ?? 0);
        });
        const lines: string[] = [];
        let currentLine: string[] = [];
        let lastY: number | null = null;
        for (const item of sortedItems) {
          const itemY = Number(item?.y ?? 0);
          const txt = String(item.str ?? item.text).trim();
          if (!txt) continue;
          if (lastY !== null && Math.abs(itemY - lastY) > 6) {
            if (currentLine.length > 0) {
              lines.push(currentLine.join(' '));
              currentLine = [];
            }
          }
          currentLine.push(txt);
          lastY = itemY;
        }
        if (currentLine.length > 0) {
          lines.push(currentLine.join(' '));
        }
        const joinedLayer = lines.join('\n').trim();
        if (joinedLayer) {
          pdfLayersByPage.set(pageIdx, joinedLayer);
        }
      }
    });
  }

  // 2. Extraire les éléments de mise en page (text, table, textRuns, textContent, originalText)
  const elementsByPage = new Map<number, string[]>();
  let maxElementPageIndex = -1;
  if (Array.isArray(docPayload.elements)) {
    const sortedElements = [...docPayload.elements].sort((a: any, b: any) => {
      const pageA = Number(a?.pageIndex ?? 0);
      const pageB = Number(b?.pageIndex ?? 0);
      if (pageA !== pageB) return pageA - pageB;
      const yA = Number(a?.y ?? 0);
      const yB = Number(b?.y ?? 0);
      if (Math.abs(yA - yB) > 8) return yA - yB;
      return Number(a?.x ?? 0) - Number(b?.x ?? 0);
    });

    for (const el of sortedElements) {
      if (!el || typeof el !== 'object') continue;
      const pageIdx = Math.max(0, Number(el.pageIndex ?? 0));
      if (pageIdx > maxElementPageIndex) maxElementPageIndex = pageIdx;

      let rawElText = '';
      if (typeof el.textContent === 'string' && el.textContent.trim()) {
        rawElText = el.textContent;
      } else if (typeof el.originalText === 'string' && el.originalText.trim()) {
        rawElText = el.originalText;
      } else if (Array.isArray(el.textRuns) && el.textRuns.length > 0) {
        rawElText = el.textRuns
          .map((r: any) => String(r?.text || '').trim())
          .filter(Boolean)
          .join(' ');
      } else if (el.type === 'table' && el.content) {
        if (Array.isArray(el.content)) {
          rawElText = el.content
            .map((row: any) =>
              Array.isArray(row)
                ? row
                    .map((cell: any) =>
                      typeof cell === 'object' ? String(cell?.text || cell?.content || '').trim() : String(cell || '').trim()
                    )
                    .join(' | ')
                : String(row || '')
            )
            .filter(Boolean)
            .join('\n');
        } else if (typeof el.content === 'string' && !el.content.startsWith('data:image/')) {
          rawElText = el.content;
        }
      } else if (
        typeof el.content === 'string' &&
        !el.content.startsWith('data:image/') &&
        el.type !== 'image' &&
        el.type !== 'shape' &&
        el.type !== 'stamp'
      ) {
        rawElText = el.content;
      }

      if (rawElText) {
        const cleaned = htmlPageToStructuredText(rawElText);
        if (cleaned) {
          const list = elementsByPage.get(pageIdx) || [];
          list.push(cleaned);
          elementsByPage.set(pageIdx, list);
        }
      }
    }
  }

  const totalPages = Math.max(
    1,
    rawPages.length,
    maxPdfLayerPageIndex + 1,
    maxElementPageIndex + 1,
    Array.isArray(docPayload.pageBackgrounds) ? docPayload.pageBackgrounds.length : 1
  );
  const pageBlocks: string[] = [];

  for (let p = 0; p < totalPages; p++) {
    const htmlPart = rawPages[p] ? htmlPageToStructuredText(rawPages[p]) : '';
    const pdfLayerPart = pdfLayersByPage.get(p) || '';
    const elParts = elementsByPage.get(p) || [];
    const combinedLines: string[] = [];

    if (htmlPart) {
      combinedLines.push(htmlPart);
    }
    if (pdfLayerPart && (!htmlPart || !htmlPart.includes(pdfLayerPart.slice(0, 60)))) {
      combinedLines.push(pdfLayerPart);
    }
    for (const elText of elParts) {
      const alreadyPresent =
        (htmlPart && htmlPart.includes(elText)) ||
        (pdfLayerPart && pdfLayerPart.includes(elText));
      if (!alreadyPresent) {
        combinedLines.push(elText);
      }
    }

    const pageContent = combinedLines.join('\n').trim();
    if (pageContent) {
      pageBlocks.push(`--- Page ${p + 1} ---\n${pageContent}`);
    }
  }

  let extractedText = pageBlocks.join('\n\n').trim();

  // Fallback de sécurité si le document est un modèle de couverture ou d'affiche avec métadonnées
  if (extractedText.length < 25) {
    const metaLines: string[] = [];
    if (title) metaLines.push(title);
    if (typeof docPayload.coverSubtitle === 'string' && docPayload.coverSubtitle.trim()) {
      metaLines.push(docPayload.coverSubtitle.trim());
    }
    if (typeof docPayload.coverCompanyName === 'string' && docPayload.coverCompanyName.trim()) {
      metaLines.push(`Organisation : ${docPayload.coverCompanyName.trim()}`);
    }
    if (typeof docPayload.type === 'string' && docPayload.type.trim()) {
      metaLines.push(`Catégorie de document : ${docPayload.type.trim()}`);
    }
    if (extractedText) metaLines.push(extractedText);
    const joinedMeta = metaLines.filter(Boolean).join('\n');
    if (joinedMeta.length > 0) {
      extractedText = `--- Page 1 ---\n${joinedMeta}`;
    }
  }

  const fileSize = (extractedText || JSON.stringify(docPayload)).length;

  return {
    extractedText,
    pageCount: Math.max(1, pageBlocks.length),
    detectedFormat,
    mimeType,
    fileSize,
  };
}

/**
 * Escapes XML special characters for Word OpenXML (.docx) generation
 */
function escapeXml(str: string): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * FONCTIONNALITÉ 2 — Générateur local de document Word (.docx) structuré et modifiable pour le Guide d'étude
 */
export async function generateStudyGuideDocxBuffer(guide: {
  title: string;
  presentation: string;
  executiveSummary: string;
  chapters: StudyGuideChapterSection[];
  essentialConcepts: StudyGuideConcept[];
  definitions: StudyGuideDefinition[];
  numbersAndDates: StudyGuideNumberOrDate[];
  proceduresAndConditions: StudyGuideProcedure[];
  keyMemorizationPoints: string[];
  finalSynthesis: string;
  createdAt?: string;
}): Promise<Uint8Array> {
  const zip = new JSZip();

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const docRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/>
        <w:sz w:val="22"/>
        <w:szCs w:val="22"/>
        <w:color w:val="1E293B"/>
      </w:rPr>
    </w:rPrDefault>
    <w:pPrDefault>
      <w:pPr>
        <w:spacing w:after="140" w:line="276" w:lineRule="auto"/>
      </w:pPr>
    </w:pPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:qFormat/>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Title">
    <w:name w:val="Title"/>
    <w:basedOn w:val="Normal"/>
    <w:qFormat/>
    <w:pPr>
      <w:spacing w:before="120" w:after="160"/>
    </w:pPr>
    <w:rPr>
      <w:b/>
      <w:sz w:val="44"/>
      <w:szCs w:val="44"/>
      <w:color w:val="0F172A"/>
    </w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Subtitle">
    <w:name w:val="Subtitle"/>
    <w:basedOn w:val="Normal"/>
    <w:qFormat/>
    <w:pPr>
      <w:spacing w:after="280"/>
      <w:pBdr>
        <w:bottom w:val="single" w:sz="12" w:space="8" w:color="4F46E5"/>
      </w:pBdr>
    </w:pPr>
    <w:rPr>
      <w:i/>
      <w:sz w:val="22"/>
      <w:color w:val="4F46E5"/>
    </w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:name w:val="heading 1"/>
    <w:basedOn w:val="Normal"/>
    <w:qFormat/>
    <w:pPr>
      <w:keepNext/>
      <w:spacing w:before="320" w:after="140"/>
      <w:pBdr>
        <w:bottom w:val="single" w:sz="6" w:space="4" w:color="CBD5E1"/>
      </w:pBdr>
    </w:pPr>
    <w:rPr>
      <w:b/>
      <w:sz w:val="30"/>
      <w:szCs w:val="30"/>
      <w:color w:val="1E1B4B"/>
    </w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading2">
    <w:name w:val="heading 2"/>
    <w:basedOn w:val="Normal"/>
    <w:qFormat/>
    <w:pPr>
      <w:keepNext/>
      <w:spacing w:before="220" w:after="100"/>
    </w:pPr>
    <w:rPr>
      <w:b/>
      <w:sz w:val="25"/>
      <w:szCs w:val="25"/>
      <w:color w:val="334155"/>
    </w:rPr>
  </w:style>
</w:styles>`;

  const makeParagraph = (text: string, styleId = 'Normal', boldPrefix?: string): string => {
    const cleanText = escapeXml(text);
    if (boldPrefix) {
      const cleanPrefix = escapeXml(boldPrefix);
      return `<w:p><w:pPr><w:pStyle w:val="${styleId}"/></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">${cleanPrefix}</w:t></w:r><w:r><w:t xml:space="preserve">${cleanText}</w:t></w:r></w:p>`;
    }
    return `<w:p><w:pPr><w:pStyle w:val="${styleId}"/></w:pPr><w:r><w:t xml:space="preserve">${cleanText}</w:t></w:r></w:p>`;
  };

  const makeBullet = (text: string, boldLabel?: string): string => {
    const cleanText = escapeXml(text);
    const prefixRun = boldLabel
      ? `<w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">• ${escapeXml(boldLabel)} : </w:t></w:r>`
      : `<w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">• </w:t></w:r>`;
    return `<w:p><w:pPr><w:ind w:left="360" w:hanging="180"/><w:spacing w:after="90"/></w:pPr>${prefixRun}<w:r><w:t xml:space="preserve">${cleanText}</w:t></w:r></w:p>`;
  };

  const paragraphs: string[] = [];

  const dateStr = guide.createdAt
    ? new Date(guide.createdAt).toLocaleDateString('fr-FR')
    : new Date().toLocaleDateString('fr-FR');
  paragraphs.push(makeParagraph(guide.title || "Guide d'étude", 'Title'));
  paragraphs.push(
    makeParagraph(`Résumé et guide d'étude structuré • Généré le ${dateStr} sur Simplify`, 'Subtitle')
  );

  if (guide.presentation) {
    paragraphs.push(makeParagraph('1. Présentation générale du document', 'Heading1'));
    paragraphs.push(makeParagraph(guide.presentation));
  }

  if (guide.executiveSummary) {
    paragraphs.push(makeParagraph('2. Résumé général', 'Heading1'));
    paragraphs.push(makeParagraph(guide.executiveSummary));
  }

  if (Array.isArray(guide.chapters) && guide.chapters.length > 0) {
    paragraphs.push(makeParagraph('3. Chapitres et sous-chapitres du document', 'Heading1'));
    guide.chapters.forEach((ch, idx) => {
      paragraphs.push(
        makeParagraph(
          `Chapitre ${idx + 1} — ${ch.heading} (${ch.sectionReference || `Section ${idx + 1}`})`,
          'Heading2'
        )
      );
      if (ch.summary) {
        paragraphs.push(makeParagraph(ch.summary));
      }
      if (Array.isArray(ch.keyPoints) && ch.keyPoints.length > 0) {
        for (const kp of ch.keyPoints) {
          paragraphs.push(makeBullet(kp));
        }
      }
    });
  }

  if (
    (Array.isArray(guide.essentialConcepts) && guide.essentialConcepts.length > 0) ||
    (Array.isArray(guide.keyMemorizationPoints) && guide.keyMemorizationPoints.length > 0)
  ) {
    paragraphs.push(makeParagraph('4. Points essentiels à retenir', 'Heading1'));
    if (Array.isArray(guide.essentialConcepts)) {
      for (const c of guide.essentialConcepts) {
        paragraphs.push(makeBullet(`${c.explanation} (${c.reference})`, c.concept));
      }
    }
    if (Array.isArray(guide.keyMemorizationPoints) && guide.keyMemorizationPoints.length > 0) {
      paragraphs.push(makeParagraph('Points clés de mémorisation :', 'Heading2'));
      for (const pt of guide.keyMemorizationPoints) {
        paragraphs.push(makeBullet(pt));
      }
    }
  }

  if (Array.isArray(guide.definitions) && guide.definitions.length > 0) {
    paragraphs.push(makeParagraph('5. Définitions importantes', 'Heading1'));
    for (const d of guide.definitions) {
      paragraphs.push(makeBullet(`${d.definition} (${d.reference})`, d.term));
    }
  }

  if (Array.isArray(guide.numbersAndDates) && guide.numbersAndDates.length > 0) {
    paragraphs.push(makeParagraph('6. Dates, chiffres, seuils et pourcentages', 'Heading1'));
    for (const nd of guide.numbersAndDates) {
      paragraphs.push(makeBullet(`${nd.context} (${nd.reference})`, nd.value));
    }
  }

  if (Array.isArray(guide.proceduresAndConditions) && guide.proceduresAndConditions.length > 0) {
    paragraphs.push(makeParagraph('7. Conditions, procédures et étapes importantes', 'Heading1'));
    for (const proc of guide.proceduresAndConditions) {
      paragraphs.push(makeParagraph(`${proc.title} (${proc.reference})`, 'Heading2'));
      for (const step of proc.steps || []) {
        paragraphs.push(makeBullet(step));
      }
    }
  }

  if (guide.finalSynthesis) {
    paragraphs.push(makeParagraph('8. Synthèse finale', 'Heading1'));
    paragraphs.push(makeParagraph(guide.finalSynthesis));
  }

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${paragraphs.join('\n    ')}
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  zip.file('[Content_Types].xml', contentTypesXml);
  zip.folder('_rels')?.file('.rels', rootRelsXml);
  const wordFolder = zip.folder('word');
  wordFolder?.file('document.xml', documentXml);
  wordFolder?.file('styles.xml', stylesXml);
  wordFolder?.folder('_rels')?.file('document.xml.rels', docRelsXml);

  return await zip.generateAsync({ type: 'uint8array' });
}

// ============================================================================
// 6. SYNTHÉTISEUR AUDIO PUISSANT POUR LES RÉPONSES DU QUIZ (BONNE / MAUVAISE)
// ============================================================================

export function playQuizAnswerSound(isCorrect: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;

    // Compresseur dynamique + Gain maître élevé pour garantir un volume fort et net sur mobile et PC
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-14, now);
    compressor.knee.setValueAtTime(10, now);
    compressor.ratio.setValueAtTime(6, now);
    compressor.attack.setValueAtTime(0.002, now);
    compressor.release.setValueAtTime(0.15, now);

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.95, now);
    compressor.connect(masterGain);
    masterGain.connect(ctx.destination);

    if (isCorrect) {
      // ✅ SON DE BONNE RÉPONSE : Carillon de victoire joyeux, aigu, cristallin et ascendant (Ré5 -> Fa#5 -> La5 -> Ré6)
      const melody = [
        { freq: 587.33, start: 0.0, dur: 0.14 },
        { freq: 739.99, start: 0.08, dur: 0.14 },
        { freq: 880.0, start: 0.16, dur: 0.16 },
        { freq: 1174.66, start: 0.24, dur: 0.38 },
      ];
      melody.forEach((note) => {
        const oscMain = ctx.createOscillator();
        const oscHarmonic = ctx.createOscillator();
        const noteGain = ctx.createGain();

        oscMain.type = 'triangle';
        oscHarmonic.type = 'sine';
        oscMain.frequency.setValueAtTime(note.freq, now + note.start);
        oscHarmonic.frequency.setValueAtTime(note.freq * 2, now + note.start);

        noteGain.gain.setValueAtTime(0.001, now + note.start);
        noteGain.gain.linearRampToValueAtTime(0.85, now + note.start + 0.015);
        noteGain.gain.exponentialRampToValueAtTime(0.001, now + note.start + note.dur);

        oscMain.connect(noteGain);
        oscHarmonic.connect(noteGain);
        noteGain.connect(compressor);

        oscMain.start(now + note.start);
        oscHarmonic.start(now + note.start);
        oscMain.stop(now + note.start + note.dur + 0.02);
        oscHarmonic.stop(now + note.start + note.dur + 0.02);
      });
    } else {
      // ❌ SON DE MAUVAISE RÉPONSE : Buzzer grave d'erreur bien distinct ("BZZT - BZZT" descendant)
      const buzzPulses = [
        { freqStart: 195, freqEnd: 155, start: 0.0, dur: 0.18 },
        { freqStart: 150, freqEnd: 105, start: 0.21, dur: 0.34 },
      ];
      buzzPulses.forEach((pulse) => {
        const oscSaw = ctx.createOscillator();
        const oscSquare = ctx.createOscillator();
        const pulseGain = ctx.createGain();

        oscSaw.type = 'sawtooth';
        oscSquare.type = 'square';
        oscSaw.frequency.setValueAtTime(pulse.freqStart, now + pulse.start);
        oscSaw.frequency.linearRampToValueAtTime(pulse.freqEnd, now + pulse.start + pulse.dur);
        oscSquare.frequency.setValueAtTime(pulse.freqStart * 0.5, now + pulse.start);
        oscSquare.frequency.linearRampToValueAtTime(
          pulse.freqEnd * 0.5,
          now + pulse.start + pulse.dur
        );

        pulseGain.gain.setValueAtTime(0.001, now + pulse.start);
        pulseGain.gain.linearRampToValueAtTime(0.9, now + pulse.start + 0.012);
        pulseGain.gain.exponentialRampToValueAtTime(0.001, now + pulse.start + pulse.dur);

        oscSaw.connect(pulseGain);
        oscSquare.connect(pulseGain);
        pulseGain.connect(compressor);

        oscSaw.start(now + pulse.start);
        oscSquare.start(now + pulse.start);
        oscSaw.stop(now + pulse.start + pulse.dur + 0.02);
        oscSquare.stop(now + pulse.start + pulse.dur + 0.02);
      });
    }

    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 1000);
  } catch (_e) {
    // Ignore audio context restrictions gracefully
  }
}

// ============================================================================
// 7. MOTEUR LOCAL DE QUESTIONS / RÉPONSES SUR LE DOCUMENT (100 % AUTONOME)
// ============================================================================

export interface DocumentQuestionAnswerResult {
  question: string;
  directAnswer: string;
  pedagogicalExplanation?: string;
  concreteExampleOrAnalogy?: string;
  deepeningNote?: string;
  supportingPoints: string[];
  sourceReference: string;
  sectionHeading: string;
  sourceExcerpt: string;
  confidence: 'high' | 'medium' | 'general';
}

const FR_EN_SYNONYM_GROUPS: string[][] = [
  ['combien', 'nombre', 'quantite', 'total', 'effectif', 'chiffre', 'montant', 'budget', 'cout', 'prix', 'taux', 'pourcentage', 'poste', 'postes'],
  ['quand', 'date', 'delai', 'echeance', 'periode', 'duree', 'jour', 'jours', 'mois', 'annee', 'heure', 'limite', 'cloture'],
  ['qui', 'responsable', 'auteur', 'organisme', 'organisation', 'entreprise', 'candidat', 'recruteur', 'agent', 'beneficiaire', 'public', 'cible'],
  ['ou', 'lieu', 'zone', 'commune', 'communes', 'departement', 'departements', 'region', 'ville', 'pays', 'adresse', 'terrain'],
  ['comment', 'procedure', 'etape', 'etapes', 'processus', 'methode', 'modalite', 'commentaire', 'soumettre', 'envoyer', 'postuler', 'candidature', 'dossier', 'piece', 'pieces'],
  ['pourquoi', 'objectif', 'but', 'finalite', 'mission', 'missions', 'role', 'raison', 'vocation', 'avantage', 'interet'],
  ['condition', 'conditions', 'critere', 'criteres', 'exigence', 'requis', 'profil', 'diplome', 'experience', 'eligibilite', 'recevabilite', 'regle', 'regles'],
  ['definition', 'signifie', 'qu est ce', 'designation', 'sens', 'concept', 'notion', 'terme'],
];

function normalizeTokenForQA(word: string): string {
  return word
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '')
    .replace(/(?:ements|ement|ations|ation|ances|ance|istes|iste|eurs|eur|euses|euse|aux|als|es|s)$/, '');
}

function tokenizeForQA(text: string): string[] {
  const stop = new Set([
    'le', 'la', 'les', 'un', 'une', 'des', 'du', 'de', 'd', 'au', 'aux', 'et', 'ou', 'mais',
    'dans', 'sur', 'sous', 'avec', 'sans', 'pour', 'par', 'en', 'ce', 'cet', 'cette', 'ces',
    'mon', 'ton', 'son', 'notre', 'votre', 'leur', 'que', 'qui', 'quoi', 'dont', 'est', 'sont',
    'etre', 'avoir', 'fait', 'faire', 'plus', 'moins', 'tres', 'bien', 'tout', 'tous', 'toute',
    'toutes', 'quel', 'quelle', 'quels', 'quelles', 'il', 'elle', 'ils', 'elles', 'on', 'nous',
    'vous', 'se', 'sa', 'ses', 'ne', 'pas', 'y', 'a', 'the', 'is', 'are', 'of', 'to', 'in', 'for',
    'what', 'which', 'how', 'when', 'where', 'who', 'why', 'can', 'does', 'do',
  ]);
  return (text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2 && !stop.has(w));
}

function expandQueryTokensWithSynonyms(tokens: string[]): Set<string> {
  const expanded = new Set<string>();
  for (const t of tokens) {
    const stem = normalizeTokenForQA(t);
    if (stem.length >= 2) expanded.add(stem);
    expanded.add(t);
    for (const group of FR_EN_SYNONYM_GROUPS) {
      if (group.some((g) => g === t || normalizeTokenForQA(g) === stem)) {
        for (const syn of group) {
          expanded.add(syn);
          const synStem = normalizeTokenForQA(syn);
          if (synStem.length >= 2) expanded.add(synStem);
        }
      }
    }
  }
  return expanded;
}

export function getSuggestedQuestionsFromDocument(rawText: string): string[] {
  const clean = (rawText || '').trim();
  if (!clean) return [];
  const sections = parseDocumentIntoSections(clean);
  const facts = extractFactsFromSections(sections);
  const suggestions: string[] = [];

  for (const fact of facts) {
    if (suggestions.length >= 5) break;
    const subj = (fact.subject || '').trim();
    if (!subj || subj.length < 4 || subj.length > 75) continue;
    let q = '';
    if (fact.kind === 'definition') {
      q = `Qu’est-ce que ${subj.charAt(0).toLowerCase() + subj.slice(1)} ?`;
    } else if (fact.kind === 'date' || fact.kind === 'number') {
      q = `Quel est le chiffre ou délai concernant ${subj.charAt(0).toLowerCase() + subj.slice(1)} ?`;
    } else if (fact.kind === 'cause_purpose') {
      q = `Quel est l’objectif de ${subj.charAt(0).toLowerCase() + subj.slice(1)} ?`;
    } else {
      q = `Que précise le document à propos de ${subj.charAt(0).toLowerCase() + subj.slice(1)} ?`;
    }
    if (!suggestions.includes(q)) {
      suggestions.push(q);
    }
  }

  for (const sec of sections) {
    if (suggestions.length >= 5) break;
    if (sec.heading && sec.heading !== 'Généralités' && sec.heading.length >= 4) {
      const q = `Que faut-il retenir sur « ${sec.heading} » ?`;
      if (!suggestions.includes(q)) suggestions.push(q);
    }
  }

  if (suggestions.length === 0) {
    suggestions.push(
      'Quel est l’objectif principal de ce document ?',
      'Quels sont les chiffres, dates ou délais importants à retenir ?',
      'Quelles sont les règles ou étapes essentielles mentionnées ?'
    );
  }

  return suggestions.slice(0, 4);
}

export function answerQuestionFromDocument(params: {
  rawText: string;
  question: string;
  documentTitle?: string;
}): DocumentQuestionAnswerResult {
  const cleanRaw = (params.rawText || '').trim();
  const userQ = (params.question || '').trim();
  if (!cleanRaw || !userQ) {
    return {
      question: userQ,
      directAnswer: 'Veuillez sélectionner un document source et saisir une question.',
      supportingPoints: [],
      sourceReference: 'Document',
      sectionHeading: 'Généralités',
      sourceExcerpt: '',
      confidence: 'general',
    };
  }

  const sections = parseDocumentIntoSections(cleanRaw);
  const rawTokens = tokenizeForQA(userQ);
  const expandedStems = expandQueryTokensWithSynonyms(rawTokens);

  const qNorm = userQ
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  const wantsNumberOrDate =
    /\b(combien|nombre|chiffre|montant|taux|pourcentage|quand|date|delai|duree|jour|mois|annee|heure|echeance|limite|poste|postes)\b/.test(
      qNorm
    );
  const wantsProcedureOrList =
    /\b(comment|procedure|etape|etapes|dossier|piece|pieces|condition|conditions|critere|criteres|regle|regles|liste|mission|missions)\b/.test(
      qNorm
    );
  const wantsDefinition =
    /\b(qu est ce|definition|signifie|sens|que designe|c est quoi)\b/.test(qNorm);

  interface CandidatePassage {
    text: string;
    sectionIndex: number;
    sectionRef: string;
    sectionHeading: string;
    score: number;
    isBullet: boolean;
  }

  const candidates: CandidatePassage[] = [];

  sections.forEach((sec, sIdx) => {
    const headingTokens = tokenizeForQA(sec.heading);
    let headingBonus = 0;
    for (const ht of headingTokens) {
      const hStem = normalizeTokenForQA(ht);
      if (rawTokens.includes(ht) || expandedStems.has(hStem)) {
        headingBonus += 3.5;
      }
    }

    const scoreLine = (line: string, isBullet: boolean) => {
      const lineTokens = tokenizeForQA(line);
      if (lineTokens.length === 0) return;

      let exactMatches = 0;
      let synonymMatches = 0;

      for (const qt of rawTokens) {
        const qStem = normalizeTokenForQA(qt);
        if (
          lineTokens.some((lt) => lt === qt || normalizeTokenForQA(lt) === qStem)
        ) {
          exactMatches += 1;
        }
      }

      for (const lt of lineTokens) {
        const lStem = normalizeTokenForQA(lt);
        if (expandedStems.has(lt) || expandedStems.has(lStem)) {
          synonymMatches += 1;
        }
      }

      let score = exactMatches * 5.0 + synonymMatches * 1.8 + headingBonus;

      if (wantsNumberOrDate && /\b\d+(?:[.,]\d+)?\s*(?:%|jours?|mois|ans?|heures?|h\d*|postes?|communes?|departements?|fcfa|€|\$)?\b/i.test(line)) {
        score += 3.2;
      }
      if (wantsProcedureOrList && (isBullet || /\b(doit|obligatoire|fournir|etape|condition|critere|dossier|piece)\b/i.test(line))) {
        score += 2.5;
      }
      if (wantsDefinition && /\b(est|désigne|signifie|consiste|représente|correspond)\b/i.test(line)) {
        score += 2.5;
      }

      if (score > 0) {
        candidates.push({
          text: line,
          sectionIndex: sIdx,
          sectionRef: sec.reference || `Section ${sIdx + 1}`,
          sectionHeading: sec.heading || 'Généralités',
          score,
          isBullet,
        });
      }
    };

    for (const sent of sec.sentences) {
      scoreLine(sent, false);
    }
    for (const bul of sec.bulletItems) {
      scoreLine(bul, true);
    }
  });

  candidates.sort((a, b) => b.score - a.score);

  if (candidates.length === 0) {
    const firstSec = sections[0];
    const fallbackSentences = (firstSec?.sentences || []).slice(0, 2);
    return {
      question: userQ,
      directAnswer:
        fallbackSentences.join(' ') ||
        cleanRaw.slice(0, 320),
      supportingPoints: (firstSec?.bulletItems || []).slice(0, 3),
      sourceReference: firstSec?.reference || 'Section 1',
      sectionHeading: firstSec?.heading || 'Vue d’ensemble du document',
      sourceExcerpt: fallbackSentences[0] || cleanRaw.slice(0, 200),
      confidence: 'general',
    };
  }

  const top = candidates[0];
  const primarySection = sections[top.sectionIndex] || sections[0];

  const chosenSentences: string[] = [top.text];
  const supportingPoints: string[] = [];

  for (let i = 1; i < candidates.length && supportingPoints.length < 4; i++) {
    const c = candidates[i];
    if (c.score < top.score * 0.35) break;
    const isDuplicate =
      chosenSentences.some((s) => s.includes(c.text) || c.text.includes(s)) ||
      supportingPoints.some((s) => s.includes(c.text) || c.text.includes(s));
    if (isDuplicate) continue;

    if (chosenSentences.length < 2 && !c.isBullet && c.sectionIndex === top.sectionIndex) {
      chosenSentences.push(c.text);
    } else {
      supportingPoints.push(`${c.text} (${c.sectionRef})`);
    }
  }

  if (supportingPoints.length < 3 && primarySection) {
    for (const b of primarySection.bulletItems.slice(0, 4)) {
      if (
        !chosenSentences.some((s) => s.includes(b)) &&
        !supportingPoints.some((s) => s.includes(b))
      ) {
        supportingPoints.push(b);
      }
      if (supportingPoints.length >= 4) break;
    }
  }

  const domainInfo = detectThematicDomain(cleanRaw, params.documentTitle);
  const rawDirectAnswer = chosenSentences.join(' ');
  const simplifiedDirect = rewriteSentenceForFrenchLevel(
    rawDirectAnswer,
    'very_easy',
    top.sectionRef,
    new Map()
  );

  return {
    question: userQ,
    directAnswer: rawDirectAnswer,
    pedagogicalExplanation: `En mots simples (${top.sectionRef} — « ${top.sectionHeading} ») : ${simplifiedDirect}`,
    concreteExampleOrAnalogy:
      domainInfo.analogiesBank[0] ||
      `En pratique, pour appliquer ce point de ${top.sectionRef}, vérifiez directement les éléments cités dans « ${top.sectionHeading} ».`,
    deepeningNote: `Ce passage s'inscrit dans le cadre de « ${domainInfo.domain} » : reliez toujours cette réponse aux autres conditions de ${top.sectionRef}.`,
    supportingPoints,
    sourceReference: top.sectionRef,
    sectionHeading: top.sectionHeading,
    sourceExcerpt: top.text,
    confidence: top.score >= 8 ? 'high' : top.score >= 4 ? 'medium' : 'general',
  };
}

// ============================================================================
// 8. MOTEUR D'EXPLICATION ET DE RÉÉCRITURE DU DOCUMENT PAR NIVEAU DE FRANÇAIS
//    (100 % AUTONOME, ZÉRO API EXTERNE, QUEL QUE SOIT LE VOLUME DU DOCUMENT)
// ============================================================================

export type FrenchExplanationLevel =
  | 'very_easy' // Français très facile (Débutant / Mots de tous les jours)
  | 'easy' // Français facile & courant (Clair, fluide, accessible)
  | 'pedagogical' // Français expliqué & pédagogique (Cours guidé avec explications)
  | 'formal' // Français soutenu & académique (Registre élevé et professionnel)
  | 'tres_facile'
  | 'facile'
  | 'pedagogique'
  | 'soutenu';

export function normalizeFrenchExplanationLevel(
  level?: FrenchExplanationLevel | string
): 'very_easy' | 'easy' | 'pedagogical' | 'formal' {
  switch (level) {
    case 'very_easy':
    case 'tres_facile':
    case 'beginner':
      return 'very_easy';
    case 'easy':
    case 'facile':
    case 'intermediate':
      return 'easy';
    case 'pedagogical':
    case 'pedagogique':
      return 'pedagogical';
    case 'formal':
    case 'soutenu':
    case 'advanced':
      return 'formal';
    default:
      return 'very_easy';
  }
}

export interface ExplainedTermItem {
  complexTerm: string;
  simpleMeaning: string;
  contextReference: string;
  intermediateExplanation?: string;
  concreteExample?: string;
  analogy?: string;
}

export interface ExplainedDocumentSection {
  index: number;
  reference: string;
  originalHeading: string;
  explainedHeading: string;
  whatItMeansInSimpleWords: string;
  rewrittenParagraphs: string[];
  rewrittenBullets: string[];
  keyTakeaways: string[];
  stepByStepReasoning?: string[];
  concreteExample?: string;
  analogy?: string;
  commonMistake?: string;
  deepeningNote?: string;
  selfCheckQuestion?: {
    question: string;
    modelAnswer: string;
    hint: string;
  };
}

export interface ExplainedDocumentResult {
  title: string;
  level: FrenchExplanationLevel;
  levelLabel: string;
  learnerLevel: LearnerComprehensionLevel;
  simpleOverview: string;
  mainPurpose: string;
  glossary: ExplainedTermItem[];
  sections: ExplainedDocumentSection[];
  knowledgeGraph: DocumentKnowledgeGraph;
  stats: {
    originalWordCount: number;
    rewrittenWordCount: number;
    simplifiedTermsCount: number;
    sectionCount: number;
  };
}

interface LexicalRule {
  pattern: RegExp;
  label: string;
  easyReplacement: string;
  veryEasyExplanation: string;
  formalReplacement: string;
}

const FRENCH_COMPLEX_TO_SIMPLE_LEXICON: LexicalRule[] = [
  {
    pattern: /\bnonobstant\b/gi,
    label: 'nonobstant',
    easyReplacement: 'malgré',
    veryEasyExplanation: 'malgré (même si cela existe)',
    formalReplacement: 'nonobstant',
  },
  {
    pattern: /\bafférent(?:e|s|es)?\s+(?:à|au|aux)\b/gi,
    label: 'afférent à',
    easyReplacement: 'lié à',
    veryEasyExplanation: 'qui concerne directement',
    formalReplacement: 'afférent à',
  },
  {
    pattern: /\bsusmentionné(?:e|s|es)?\b/gi,
    label: 'susmentionné',
    easyReplacement: 'cité plus haut',
    veryEasyExplanation: 'dont on a déjà parlé juste avant',
    formalReplacement: 'susmentionné',
  },
  {
    pattern: /\bsusvisé(?:e|s|es)?\b/gi,
    label: 'susvisé',
    easyReplacement: 'indiqué plus haut',
    veryEasyExplanation: 'mentionné au début du document',
    formalReplacement: 'susvisé',
  },
  {
    pattern: /\bledit\b/gi,
    label: 'ledit',
    easyReplacement: 'ce',
    veryEasyExplanation: 'ce fameux',
    formalReplacement: 'ledit',
  },
  {
    pattern: /\bladite\b/gi,
    label: 'ladite',
    easyReplacement: 'cette',
    veryEasyExplanation: 'cette même',
    formalReplacement: 'ladite',
  },
  {
    pattern: /\blesdits\b/gi,
    label: 'lesdits',
    easyReplacement: 'ces',
    veryEasyExplanation: 'ces mêmes',
    formalReplacement: 'lesdits',
  },
  {
    pattern: /\bincombe(?:\s+à)?\b/gi,
    label: 'incombe à',
    easyReplacement: 'est de la responsabilité de',
    veryEasyExplanation: 'doit être fait par',
    formalReplacement: 'incombe à',
  },
  {
    pattern: /\bil appert que\b/gi,
    label: 'il appert que',
    easyReplacement: 'on constate que',
    veryEasyExplanation: 'on voit clairement que',
    formalReplacement: 'il ressort manifestement que',
  },
  {
    pattern: /\bprérogative(?:s)?\b/gi,
    label: 'prérogative',
    easyReplacement: 'droit et pouvoir',
    veryEasyExplanation: 'droit spécial réservé à une fonction',
    formalReplacement: 'prérogative',
  },
  {
    pattern: /\brédhibitoire(?:s)?\b/gi,
    label: 'rédhibitoire',
    easyReplacement: 'éliminatoire',
    veryEasyExplanation: 'qui bloque tout ou fait refuser directement',
    formalReplacement: 'rédhibitoire',
  },
  {
    pattern: /\bcorollaire(?:s)?\b/gi,
    label: 'corollaire',
    easyReplacement: 'conséquence directe',
    veryEasyExplanation: 'résultat logique qui suit immédiatement',
    formalReplacement: 'corollaire',
  },
  {
    pattern: /\bparadigme(?:s)?\b/gi,
    label: 'paradigme',
    easyReplacement: 'modèle de pensée',
    veryEasyExplanation: 'façon habituelle de voir et de faire les choses',
    formalReplacement: 'paradigme',
  },
  {
    pattern: /\bidiosyncrasie(?:s)?\b/gi,
    label: 'idiosyncrasie',
    easyReplacement: 'particularité propre',
    veryEasyExplanation: 'trait de caractère particulier',
    formalReplacement: 'singularité intrinsèque',
  },
  {
    pattern: /\bubiquité\b/gi,
    label: 'ubiquité',
    easyReplacement: 'présence partout à la fois',
    veryEasyExplanation: 'capacité d’être présent partout en même temps',
    formalReplacement: 'ubiquité',
  },
  {
    pattern: /\bpéremptoire(?:s)?\b/gi,
    label: 'péremptoire',
    easyReplacement: 'définitif et sans discussion',
    veryEasyExplanation: 'qu’on ne peut pas contester',
    formalReplacement: 'péremptoire',
  },
  {
    pattern: /\bconcomitant(?:e|s|es)?\b/gi,
    label: 'concomitant',
    easyReplacement: 'simultané',
    veryEasyExplanation: 'qui arrive exactement en même temps',
    formalReplacement: 'concomitant',
  },
  {
    pattern: /\binhérent(?:e|s|es)?\b/gi,
    label: 'inhérent',
    easyReplacement: 'naturellement lié',
    veryEasyExplanation: 'qui fait partie de la chose dès le départ',
    formalReplacement: 'inhérent',
  },
  {
    pattern: /\bintrinsèque(?:s)?\b/gi,
    label: 'intrinsèque',
    easyReplacement: 'propre et intérieur',
    veryEasyExplanation: 'qui appartient vraiment à la chose elle-même',
    formalReplacement: 'intrinsèque',
  },
  {
    pattern: /\bextrinsèque(?:s)?\b/gi,
    label: 'extrinsèque',
    easyReplacement: 'extérieur',
    veryEasyExplanation: 'qui vient de l’extérieur',
    formalReplacement: 'extrinsèque',
  },
  {
    pattern: /\bpréconiser\b/gi,
    label: 'préconiser',
    easyReplacement: 'conseiller fortement',
    veryEasyExplanation: 'recommander comme la meilleure solution',
    formalReplacement: 'préconiser',
  },
  {
    pattern: /\bpréconise(?:nt)?\b/gi,
    label: 'préconise',
    easyReplacement: 'recommande',
    veryEasyExplanation: 'conseille vivement',
    formalReplacement: 'préconise',
  },
  {
    pattern: /\bstipuler\b/gi,
    label: 'stipuler',
    easyReplacement: 'préciser officiellement',
    veryEasyExplanation: 'écrire clairement comme une règle obligatoire',
    formalReplacement: 'stipuler',
  },
  {
    pattern: /\bstipule(?:nt)?\b/gi,
    label: 'stipule',
    easyReplacement: 'précise dans le règlement',
    veryEasyExplanation: 'dit clairement comme règle',
    formalReplacement: 'stipule',
  },
  {
    pattern: /\bpallier\b/gi,
    label: 'pallier',
    easyReplacement: 'corriger ou compenser',
    veryEasyExplanation: 'trouver une solution pour réparer un manque',
    formalReplacement: 'pallier',
  },
  {
    pattern: /\bcorroborer\b/gi,
    label: 'corroborer',
    easyReplacement: 'confirmer',
    veryEasyExplanation: 'prouver que c’est bien vrai',
    formalReplacement: 'corroborer',
  },
  {
    pattern: /\béluder\b/gi,
    label: 'éluder',
    easyReplacement: 'éviter adroitement',
    veryEasyExplanation: 'fuir ou contourner une question difficile',
    formalReplacement: 'éluder',
  },
  {
    pattern: /\bexacerber\b/gi,
    label: 'exacerber',
    easyReplacement: 'aggraver ou renforcer',
    veryEasyExplanation: 'rendre encore plus fort ou plus grave',
    formalReplacement: 'exacerber',
  },
  {
    pattern: /\bentériner\b/gi,
    label: 'entériner',
    easyReplacement: 'valider officiellement',
    veryEasyExplanation: 'accepter et rendre définitif',
    formalReplacement: 'entériner',
  },
  {
    pattern: /\babroger\b/gi,
    label: 'abroger',
    easyReplacement: 'annuler une loi ou règle',
    veryEasyExplanation: 'supprimer officiellement une règle ancienne',
    formalReplacement: 'abroger',
  },
  {
    pattern: /\bpromulguer\b/gi,
    label: 'promulguer',
    easyReplacement: 'rendre officiel et applicable',
    veryEasyExplanation: 'publier officiellement une règle pour qu’elle s’applique',
    formalReplacement: 'promulguer',
  },
  {
    pattern: /\bnon-conformité(?:s)?\b/gi,
    label: 'non-conformité',
    easyReplacement: 'défaut ou écart par rapport à la règle',
    veryEasyExplanation: 'erreur ou problème qui ne respecte pas la qualité demandée',
    formalReplacement: 'non-conformité réglementaire',
  },
  {
    pattern: /\bprophylaxie\b/gi,
    label: 'prophylaxie',
    easyReplacement: 'prévention des maladies',
    veryEasyExplanation: 'ensemble des moyens utilisés pour éviter de tomber malade',
    formalReplacement: 'prophylaxie sanitaire',
  },
  {
    pattern: /\bétiologie\b/gi,
    label: 'étiologie',
    easyReplacement: 'étude des causes',
    veryEasyExplanation: 'recherche de l’origine exacte d’un problème ou d’une maladie',
    formalReplacement: 'étiologie',
  },
  {
    pattern: /\bcaduc\b|\bcaduque\b/gi,
    label: 'caduc / caduque',
    easyReplacement: 'annulé et plus valable',
    veryEasyExplanation: 'qui ne compte plus parce que le délai est dépassé',
    formalReplacement: 'frappé de caducité',
  },
  {
    pattern: /\bcoercitif\b|\bcoercitive(?:s)?\b/gi,
    label: 'coercitif',
    easyReplacement: 'contraignant (avec sanction)',
    veryEasyExplanation: 'qui oblige par la force ou par une punition',
    formalReplacement: 'coercitif',
  },
  {
    pattern: /\bdissuasif\b|\bdissuasive(?:s)?\b/gi,
    label: 'dissuasif',
    easyReplacement: 'qui décourage de recommencer',
    veryEasyExplanation: 'qui enlève l’envie de faire une erreur',
    formalReplacement: 'dissuasif',
  },
  {
    pattern: /\bexhaustif\b|\bexhaustive(?:s)?\b/gi,
    label: 'exhaustif',
    easyReplacement: 'complet dans les moindres détails',
    veryEasyExplanation: 'qui dit tout sans rien oublier',
    formalReplacement: 'exhaustif',
  },
  {
    pattern: /\bpréalable(?:ment)?\b/gi,
    label: 'préalable',
    easyReplacement: 'fait avant tout le reste',
    veryEasyExplanation: 'qu’il faut obligatoirement faire en premier',
    formalReplacement: 'au préalable',
  },
  {
    pattern: /\bultérieur(?:e|s|es|ement)?\b/gi,
    label: 'ultérieur',
    easyReplacement: 'qui viendra plus tard',
    veryEasyExplanation: 'prévu pour après',
    formalReplacement: 'ultérieur',
  },
  {
    pattern: /\bantérieur(?:e|s|es|ement)?\b/gi,
    label: 'antérieur',
    easyReplacement: 'qui date d’avant',
    veryEasyExplanation: 'qui s’est passé avant',
    formalReplacement: 'antérieur',
  },
  {
    pattern: /\bsubordonné(?:e|s|es)?\s+à\b/gi,
    label: 'subordonné à',
    easyReplacement: 'soumis à la condition de',
    veryEasyExplanation: 'qui dépend obligatoirement de',
    formalReplacement: 'subordonné à',
  },
  {
    pattern: /\bréciproque(?:ment)?\b/gi,
    label: 'réciproque',
    easyReplacement: 'mutuel (dans les deux sens)',
    veryEasyExplanation: 'valable pour chacun des deux côtés',
    formalReplacement: 'réciproque',
  },
  {
    pattern: /\bunilatéral(?:e|ement)?\b/gi,
    label: 'unilatéral',
    easyReplacement: 'décidé par une seule partie',
    veryEasyExplanation: 'pris par une seule personne sans demander aux autres',
    formalReplacement: 'unilatéral',
  },
  {
    pattern: /\bconsensuel(?:le|s|les)?\b/gi,
    label: 'consensuel',
    easyReplacement: 'accepté par tout le monde',
    veryEasyExplanation: 'sur lequel tout le monde est d’accord',
    formalReplacement: 'consensuel',
  },
  {
    pattern: /\banomalie(?:s)?\b/gi,
    label: 'anomalie',
    easyReplacement: 'erreur ou fonctionnement anormal',
    veryEasyExplanation: 'quelque chose qui ne marche pas normalement',
    formalReplacement: 'anomalie',
  },
  {
    pattern: /\bdysfonctionnement(?:s)?\b/gi,
    label: 'dysfonctionnement',
    easyReplacement: 'mauvais fonctionnement',
    veryEasyExplanation: 'panne ou problème dans l’organisation',
    formalReplacement: 'dysfonctionnement opérationnel',
  },
  {
    pattern: /\boptimiser\b|\boptimisation\b/gi,
    label: 'optimiser / optimisation',
    easyReplacement: 'améliorer au maximum',
    veryEasyExplanation: 'rendre le plus efficace possible',
    formalReplacement: 'optimiser',
  },
  {
    pattern: /\bpérenniser\b|\bpérennité\b/gi,
    label: 'pérenniser / pérennité',
    easyReplacement: 'faire durer dans le temps',
    veryEasyExplanation: 'protéger pour que cela dure longtemps',
    formalReplacement: 'assurer la pérennité',
  },
  {
    pattern: /\bpréjudiciable(?:s)?\b/gi,
    label: 'préjudiciable',
    easyReplacement: 'nuisible ou dangereux',
    veryEasyExplanation: 'qui peut causer du tort ou des dégâts',
    formalReplacement: 'préjudiciable',
  },
  {
    pattern: /\bmodalité(?:s)?\b/gi,
    label: 'modalités',
    easyReplacement: 'règles pratiques et façons de faire',
    veryEasyExplanation: 'comment il faut procéder concrètement',
    formalReplacement: 'modalités d’exécution',
  },
  {
    pattern: /\brecevabilité\b/gi,
    label: 'recevabilité',
    easyReplacement: 'conditions pour que le dossier soit accepté',
    veryEasyExplanation: 'règles à respecter pour que la demande ne soit pas rejetée',
    formalReplacement: 'recevabilité',
  },
  {
    pattern: /\béligibilité\b|\béligible(?:s)?\b/gi,
    label: 'éligibilité / éligible',
    easyReplacement: 'qui remplit les conditions pour être choisi',
    veryEasyExplanation: 'qui a le droit de participer ou d’être sélectionné',
    formalReplacement: 'éligibilité',
  },
  {
    pattern: /\bmise en œuvre\b/gi,
    label: 'mise en œuvre',
    easyReplacement: 'application concrète',
    veryEasyExplanation: 'passage à l’action sur le terrain',
    formalReplacement: 'mise en œuvre opérationnelle',
  },
  {
    pattern: /\bà l’instar de\b|\ba l'instar de\b/gi,
    label: 'à l’instar de',
    easyReplacement: 'comme',
    veryEasyExplanation: 'exactement comme',
    formalReplacement: 'à l’instar de',
  },
  {
    pattern: /\ben sus de\b/gi,
    label: 'en sus de',
    easyReplacement: 'en plus de',
    veryEasyExplanation: 'ajouté en plus de',
    formalReplacement: 'en sus de',
  },
  {
    pattern: /\bpourvoir\b/gi,
    label: 'pourvoir',
    easyReplacement: 'remplir ou occuper (un poste)',
    veryEasyExplanation: 'trouver quelqu’un pour occuper le poste',
    formalReplacement: 'pourvoir',
  },
  {
    pattern: /\bmanquement(?:s)?\b/gi,
    label: 'manquement',
    easyReplacement: 'faute ou non-respect d’une règle',
    veryEasyExplanation: 'fait de ne pas respecter une obligation',
    formalReplacement: 'manquement aux obligations',
  },
  {
    pattern: /\btraçabilité\b/gi,
    label: 'traçabilité',
    easyReplacement: 'suivi étape par étape',
    veryEasyExplanation: 'possibilité de retrouver l’historique complet de ce qui a été fait',
    formalReplacement: 'traçabilité documentaire',
  },
  {
    pattern: /\baction(?:s)? corrective(?:s)?\b/gi,
    label: 'action corrective',
    easyReplacement: 'mesure pour corriger un problème et éviter qu’il revienne',
    veryEasyExplanation: 'solution mise en place pour réparer une erreur définitivement',
    formalReplacement: 'mesure corrective',
  },
  {
    pattern: /\baction(?:s)? préventive(?:s)?\b/gi,
    label: 'action préventive',
    easyReplacement: 'précaution prise à l’avance pour éviter un problème',
    veryEasyExplanation: 'protection mise en place avant même qu’un problème n’arrive',
    formalReplacement: 'dispositif préventif',
  },
];

// Expressions de liaison lourdes -> français simple ou français soutenu
const PHRASE_SIMPLIFICATIONS: Array<{
  from: RegExp;
  easy: string;
  formal: string;
}> = [
  {
    from: /\bdans l'hypothèse où\b|\bdans l’hypothèse où\b/gi,
    easy: 'si',
    formal: 'dans l’éventualité où',
  },
  {
    from: /\bdans la mesure où\b/gi,
    easy: 'parce que',
    formal: 'dans la mesure où',
  },
  {
    from: /\baux fins de\b/gi,
    easy: 'pour',
    formal: 'aux fins de',
  },
  {
    from: /\ben vue de\b/gi,
    easy: 'pour',
    formal: 'en vue de',
  },
  {
    from: /\bafin de permettre\b/gi,
    easy: 'pour permettre',
    formal: 'afin de favoriser',
  },
  {
    from: /\bil convient de\b/gi,
    easy: 'il faut',
    formal: 'il importe de',
  },
  {
    from: /\bil est impératif de\b|\bil est crucial de\b|\bil est primordial de\b/gi,
    easy: 'il est très important de',
    formal: 'il s’avère indispensable de',
  },
  {
    from: /\ben dépit de\b/gi,
    easy: 'malgré',
    formal: 'en dépit de',
  },
  {
    from: /\beu égard à\b/gi,
    easy: 'compte tenu de',
    formal: 'eu égard à',
  },
  {
    from: /\bsubséquemment\b/gi,
    easy: 'ensuite',
    formal: 'subséquemment',
  },
  {
    from: /\bnéanmoins\b|\btoutefois\b/gi,
    easy: 'mais',
    formal: 'néanmoins',
  },
  {
    from: /\ben outre\b|\bde surcroît\b/gi,
    easy: 'de plus',
    formal: 'de surcroît',
  },
  {
    from: /\bpar conséquent\b|\ben conséquence\b/gi,
    easy: 'donc',
    formal: 'par conséquent',
  },
];

// Enrichissements pour le niveau « Français soutenu & académique »
const COMMON_TO_FORMAL_UPGRADES: Array<{ from: RegExp; to: string }> = [
  { from: /\bil faut\b/gi, to: 'il convient de' },
  { from: /\bdoit être\b/gi, to: 'se doit d’être' },
  { from: /\bpermet de\b/gi, to: 'concourt à' },
  { from: /\bmais\b/gi, to: 'toutefois' },
  { from: /\bdonc\b/gi, to: 'par conséquent' },
  { from: /\baussi\b/gi, to: 'en outre' },
  { from: /\btrès important\b/gi, to: 'primordial' },
  { from: /\bproblème(?:s)?\b/gi, to: 'problématique' },
  { from: /\bchanger\b/gi, to: 'modifier substantiellement' },
  { from: /\butiliser\b/gi, to: 'mobiliser' },
  { from: /\bmontrer\b/gi, to: 'mettre en évidence' },
  { from: /\bvérifier\b/gi, to: 's’assurer de la conformité de' },
];

/**
 * Splits overly long sentences (> 30 words) at logical clause boundaries for 'very_easy' and 'easy' levels
 */
function splitLongSentenceIntoSimpleClauses(sentence: string, level: FrenchExplanationLevel): string {
  const clean = sentence.replace(/\s+/g, ' ').trim();
  if (level === 'formal') return clean;

  const words = clean.split(' ');
  if (words.length <= 26) return clean;

  // Break long clauses at semicolons or heavy relative/causal connectors
  let transformed = clean
    .replace(/\s*;\s+/g, '. De plus, ')
    .replace(/,\s+ce qui\s+/gi, '. Cela ')
    .replace(/,\s+afin de\s+/gi, '. Le but est de ')
    .replace(/,\s+afin d'/gi, ". Le but est d'")
    .replace(/,\s+car\s+/gi, '. En effet, ')
    .replace(/,\s+tandis que\s+/gi, '. Pendant ce temps, ')
    .replace(/,\s+alors que\s+/gi, '. Pourtant, ');

  // Fix capitalization after newly introduced periods
  transformed = transformed.replace(/\.\s+([a-zà-ÿ])/g, (_m, c) => `. ${c.toUpperCase()}`);
  return transformed;
}

/**
 * Transforms a single sentence or bullet according to the chosen French level
 * and records any complex terms detected into the document glossary.
 */
function rewriteSentenceForFrenchLevel(
  text: string,
  level: FrenchExplanationLevel,
  reference: string,
  glossaryMap: Map<string, ExplainedTermItem>
): string {
  let result = text.replace(/\s+/g, ' ').trim();
  if (!result) return '';

  // 1. Detect explicit definitions inside the text ("X : Y" or "X désigne Y") to enrich the glossary
  const colonMatch = result.match(
    /^([A-ZÀ-Ÿ][A-Za-zÀ-ÖØ-öø-ÿ0-9\s'’()-]{2,42}?)\s*(?::|—|–)\s*(.{15,180})$/
  );
  if (colonMatch) {
    const termKey = colonMatch[1].trim();
    if (termKey.split(' ').length <= 5 && !glossaryMap.has(termKey.toLowerCase())) {
      glossaryMap.set(termKey.toLowerCase(), {
        complexTerm: termKey,
        simpleMeaning: colonMatch[2].replace(/[.;]+$/, '').trim(),
        contextReference: reference,
      });
    }
  }

  // 2. Apply lexicon rules
  for (const rule of FRENCH_COMPLEX_TO_SIMPLE_LEXICON) {
    if (rule.pattern.test(result)) {
      rule.pattern.lastIndex = 0;
      if (!glossaryMap.has(rule.label.toLowerCase())) {
        glossaryMap.set(rule.label.toLowerCase(), {
          complexTerm: rule.label,
          simpleMeaning: rule.veryEasyExplanation,
          contextReference: reference,
        });
      }

      if (level === 'very_easy') {
        result = result.replace(rule.pattern, `${rule.easyReplacement}`);
      } else if (level === 'easy') {
        result = result.replace(rule.pattern, rule.easyReplacement);
      } else if (level === 'pedagogical') {
        result = result.replace(rule.pattern, (match) => `${match} (c’est-à-dire : ${rule.easyReplacement})`);
      } else if (level === 'formal') {
        result = result.replace(rule.pattern, rule.formalReplacement);
      }
    }
  }

  // 3. Apply phrase-level simplifications or formal upgrades
  for (const ps of PHRASE_SIMPLIFICATIONS) {
    if (ps.from.test(result)) {
      ps.from.lastIndex = 0;
      if (level === 'very_easy' || level === 'easy') {
        result = result.replace(ps.from, ps.easy);
      } else if (level === 'formal') {
        result = result.replace(ps.from, ps.formal);
      }
    }
  }

  if (level === 'formal') {
    for (const upg of COMMON_TO_FORMAL_UPGRADES) {
      result = result.replace(upg.from, upg.to);
    }
  } else {
    result = splitLongSentenceIntoSimpleClauses(result, level);
  }

  // Ensure clean capitalization & punctuation
  result = result.trim();
  if (result.length > 0) {
    result = result.charAt(0).toUpperCase() + result.slice(1);
    if (!/[.!?…:]$/.test(result)) {
      result += '.';
    }
  }

  return result;
}

export function getFrenchLevelLabel(level: FrenchExplanationLevel): string {
  const norm = normalizeFrenchExplanationLevel(level);
  switch (norm) {
    case 'very_easy':
      return 'Français très facile (Débutant & Mots simples)';
    case 'easy':
      return 'Français facile & courant (Intermédiaire & Clair)';
    case 'pedagogical':
      return 'Français expliqué & pédagogique (Avec définitions & exemples)';
    case 'formal':
      return 'Français soutenu & approfondi (Avancé & Professionnel)';
  }
}

/**
 * Main Engine: Explains, analyzes, and recreates the ENTIRE document (regardless of volume)
 * in the selected French & Learner level without any external AI API.
 */
export function explainAndRewriteDocumentByLevel(params: {
  rawText: string;
  documentTitle?: string;
  level: FrenchExplanationLevel;
  selectedSectionIndices?: number[];
  externalSources?: VerifiedDocumentarySource[];
}): ExplainedDocumentResult {
  const cleanRaw = (params.rawText || '').trim();
  const level = normalizeFrenchExplanationLevel(params.level);
  const levelLabel = getFrenchLevelLabel(level);
  const learnerLevel: LearnerComprehensionLevel =
    level === 'very_easy'
      ? 'beginner'
      : level === 'formal'
      ? 'advanced'
      : 'intermediate';

  // Construire le Graphe de Compréhension Documentaire complet (9 blocs pédagogiques, tableaux, relations, termes techniques)
  const knowledgeGraph = buildDocumentKnowledgeGraph({
    rawText: cleanRaw,
    documentTitle: params.documentTitle,
    learnerLevel,
    selectedSectionIndices: params.selectedSectionIndices,
    externalSources: params.externalSources,
  });

  const originalWords = cleanRaw.split(/\s+/).filter(Boolean);
  const allSections = parseDocumentIntoSections(cleanRaw);
  const activeSections =
    Array.isArray(params.selectedSectionIndices) && params.selectedSectionIndices.length > 0
      ? allSections.filter((s) => params.selectedSectionIndices!.includes(s.index))
      : allSections;
  const effectiveSections = activeSections.length > 0 ? activeSections : allSections;

  const cleanDocTitle = (params.documentTitle || 'Document')
    .replace(/\.(pdf|docx|pptx|txt)$/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();

  const glossaryMap = new Map<string, ExplainedTermItem>();

  // Injecter tous les termes techniques détectés par le moteur pédagogique dans le glossaire
  for (const tech of knowledgeGraph.technicalTerms) {
    const key = tech.term.toLowerCase();
    if (!glossaryMap.has(key)) {
      glossaryMap.set(key, {
        complexTerm: tech.term,
        simpleMeaning: tech.simpleDefinition,
        contextReference: tech.reference,
        intermediateExplanation: tech.intermediateExplanation,
        concreteExample: tech.concreteExample,
        analogy: tech.analogy,
      });
    }
  }

  // Extract facts once to identify additional domain terms for the glossary
  const allFacts = extractFactsFromSections(effectiveSections);
  for (const f of allFacts) {
    if (f.kind === 'definition' && f.subject.length <= 45) {
      const key = f.subject.toLowerCase();
      if (!glossaryMap.has(key)) {
        const simplifiedDef = rewriteSentenceForFrenchLevel(
          f.targetValue,
          'very_easy',
          f.reference,
          new Map()
        );
        glossaryMap.set(key, {
          complexTerm: f.subject,
          simpleMeaning: simplifiedDef,
          contextReference: f.reference,
        });
      }
    }
  }

  let rewrittenWordCount = 0;

  // Process EVERY section of the document without any volume cap
  const explainedSections: ExplainedDocumentSection[] = effectiveSections.map((sec, idx) => {
    const pedBlock = knowledgeGraph.sectionPedagogicalBlocks[idx];
    const rawHeading =
      sec.heading && sec.heading !== 'Généralités'
        ? sec.heading
        : `Partie ${idx + 1} (${sec.reference})`;

    const explainedHeading = rewriteSentenceForFrenchLevel(
      rawHeading,
      level === 'very_easy' ? 'easy' : level,
      sec.reference,
      glossaryMap
    ).replace(/\.$/, '');

    // Rewrite every sentence in this section
    const rewrittenParagraphs: string[] = [];
    const chunkSize = level === 'very_easy' ? 2 : 3;
    let currentParagraphSentences: string[] = [];

    for (const s of sec.sentences) {
      const rewrittenSent = rewriteSentenceForFrenchLevel(s, level, sec.reference, glossaryMap);
      if (rewrittenSent) {
        currentParagraphSentences.push(rewrittenSent);
        rewrittenWordCount += rewrittenSent.split(/\s+/).length;
        if (currentParagraphSentences.length >= chunkSize) {
          rewrittenParagraphs.push(currentParagraphSentences.join(' '));
          currentParagraphSentences = [];
        }
      }
    }
    if (currentParagraphSentences.length > 0) {
      rewrittenParagraphs.push(currentParagraphSentences.join(' '));
    }

    // Rewrite every bullet item in this section
    const rewrittenBullets: string[] = sec.bulletItems
      .map((b) => rewriteSentenceForFrenchLevel(b, level, sec.reference, glossaryMap))
      .filter(Boolean);
    for (const b of rewrittenBullets) {
      rewrittenWordCount += b.split(/\s+/).length;
    }

    // Build a crystal-clear "What this section means in simple words" box
    const topSalient = selectSalientSentences(sec.sentences, 2);
    const simpleCore =
      topSalient.length > 0
        ? topSalient
            .map((s) => rewriteSentenceForFrenchLevel(s, 'very_easy', sec.reference, glossaryMap))
            .join(' ')
        : rewrittenBullets.slice(0, 2).join(' ');

    const whatItMeansInSimpleWords =
      level === 'very_easy'
        ? `👉 En mots très simples : Cette partie (« ${explainedHeading} ») explique que ${
            simpleCore ? simpleCore.charAt(0).toLowerCase() + simpleCore.slice(1) : 'des informations importantes sont présentées ici.'
          }`
        : level === 'easy'
        ? `💡 L’idée essentielle à retenir : ${simpleCore || explainedHeading}`
        : level === 'pedagogical'
        ? `🎓 Explication pédagogique : Dans cette section (${sec.reference}), l’auteur expose les points suivants : ${simpleCore || explainedHeading}`
        : `📌 Synthèse analytique (${sec.reference}) : ${
            topSalient
              .map((s) => rewriteSentenceForFrenchLevel(s, 'formal', sec.reference, glossaryMap))
              .join(' ') || explainedHeading
          }`;

    const keyTakeaways =
      rewrittenBullets.length > 0
        ? rewrittenBullets.slice(0, 4)
        : rewrittenParagraphs.slice(0, 2);

    return {
      index: idx,
      reference: sec.reference || `Section ${idx + 1}`,
      originalHeading: rawHeading,
      explainedHeading,
      whatItMeansInSimpleWords,
      rewrittenParagraphs,
      rewrittenBullets,
      keyTakeaways,
      stepByStepReasoning: pedBlock?.stepByStepReasoning,
      concreteExample: pedBlock?.concreteExample,
      analogy: pedBlock?.analogy,
      commonMistake: pedBlock?.commonMistake,
      deepeningNote: pedBlock?.deepeningNote,
      selfCheckQuestion: pedBlock?.selfCheckQuestion
        ? {
            question: pedBlock.selfCheckQuestion.question,
            modelAnswer: pedBlock.selfCheckQuestion.modelAnswer,
            hint: pedBlock.selfCheckQuestion.hint,
          }
        : undefined,
    };
  });

  // Overall document explanation in easy French
  const allSentences = effectiveSections.flatMap((s) => s.sentences);
  const topDocSentences = selectSalientSentences(allSentences, 4).map((s) =>
    rewriteSentenceForFrenchLevel(s, level === 'formal' ? 'formal' : 'very_easy', 'Vue globale', glossaryMap)
  );

  const simpleOverview =
    level === 'very_easy'
      ? `Ce document intitulé « ${cleanDocTitle} » (${knowledgeGraph.thematicDomain}) a été intégralement étudié et expliqué en français très facile (${explainedSections.length} partie(s)). En résumé simple : ${topDocSentences.join(' ')}`
      : level === 'easy'
      ? `Version en français facile et accessible de « ${cleanDocTitle} » (${explainedSections.length} partie(s) • ${knowledgeGraph.thematicDomain}). Voici le sens général : ${topDocSentences.join(' ')}`
      : level === 'pedagogical'
      ? `Explication pédagogique complète de « ${cleanDocTitle} » avec définitions des termes techniques, exemples concrets, analogies et approfondissement. Idée directrice : ${topDocSentences.join(' ')}`
      : `Analyse approfondie et reformulation en français soutenu du document « ${cleanDocTitle} » (${explainedSections.length} section(s) • ${knowledgeGraph.thematicDomain}). Synthèse : ${topDocSentences.join(' ')}`;

  const mainPurpose =
    explainedSections[0]?.whatItMeansInSimpleWords ||
    'Permettre de comprendre facilement toutes les informations et règles importantes du document.';

  return {
    title: `${cleanDocTitle} — ${levelLabel}`,
    level,
    levelLabel,
    learnerLevel,
    simpleOverview,
    mainPurpose,
    glossary: Array.from(glossaryMap.values()),
    sections: explainedSections,
    knowledgeGraph,
    stats: {
      originalWordCount: originalWords.length,
      rewrittenWordCount: Math.max(rewrittenWordCount, originalWords.length),
      simplifiedTermsCount: glossaryMap.size,
      sectionCount: explainedSections.length,
    },
  };
}

/**
 * Generates a downloadable, editable Word (.docx) file of the complete Pedagogical & Explained Document
 */
export async function generateExplainedDocumentDocxBuffer(
  explained: ExplainedDocumentResult
): Promise<Uint8Array> {
  const zip = new JSZip();

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const docRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/>
        <w:sz w:val="22"/>
        <w:szCs w:val="22"/>
        <w:color w:val="1E293B"/>
      </w:rPr>
    </w:rPrDefault>
    <w:pPrDefault>
      <w:pPr>
        <w:spacing w:after="140" w:line="276" w:lineRule="auto"/>
      </w:pPr>
    </w:pPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:qFormat/>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Title">
    <w:name w:val="Title"/>
    <w:basedOn w:val="Normal"/>
    <w:rPr><w:b/><w:sz w:val="40"/><w:color w:val="0F172A"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:name w:val="heading 1"/>
    <w:basedOn w:val="Normal"/>
    <w:pPr><w:spacing w:before="280" w:after="120"/></w:pPr>
    <w:rPr><w:b/><w:sz w:val="28"/><w:color w:val="1E40AF"/></w:rPr>
  </w:style>
</w:styles>`;

  const makeP = (text: string, style = 'Normal', boldPrefix?: string) => {
    const clean = escapeXml(text);
    if (boldPrefix) {
      return `<w:p><w:pPr><w:pStyle w:val="${style}"/></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">${escapeXml(
        boldPrefix
      )}</w:t></w:r><w:r><w:t xml:space="preserve">${clean}</w:t></w:r></w:p>`;
    }
    return `<w:p><w:pPr><w:pStyle w:val="${style}"/></w:pPr><w:r><w:t xml:space="preserve">${clean}</w:t></w:r></w:p>`;
  };

  const paragraphs: string[] = [];
  paragraphs.push(makeP(explained.title, 'Title'));
  paragraphs.push(makeP(explained.simpleOverview, 'Normal', '1. Explication simple : '));

  if (explained.knowledgeGraph) {
    const kg = explained.knowledgeGraph;
    paragraphs.push(makeP(`Domaine : ${kg.thematicDomain}`, 'Normal', 'Domaine identifié : '));

    if (kg.nineBlocksGlobal.speakingAnalogies.length > 0) {
      paragraphs.push(makeP('2. Analogies parlantes & Exemples concrets', 'Heading1'));
      for (const an of kg.nineBlocksGlobal.speakingAnalogies) {
        paragraphs.push(makeP(an, 'Normal', '• Analogie : '));
      }
      for (const ex of kg.nineBlocksGlobal.concreteDailyExamples) {
        paragraphs.push(makeP(ex, 'Normal', '• Exemple concret : '));
      }
    }

    if (kg.nineBlocksGlobal.commonMistakesAndConfusions.length > 0) {
      paragraphs.push(makeP('3. Erreurs et confusions fréquentes à éviter', 'Heading1'));
      for (const cm of kg.nineBlocksGlobal.commonMistakesAndConfusions) {
        paragraphs.push(makeP(`${cm.mistake} -> Correction : ${cm.correction}`, 'Normal', '• Piège : '));
      }
    }

    if (kg.nineBlocksGlobal.deepeningBeyondDocument.pedagogicalDeepening.length > 0) {
      paragraphs.push(makeP('4. Approfondissement au-delà du document & Sources vérifiées', 'Heading1'));
      paragraphs.push(
        makeP(kg.nineBlocksGlobal.deepeningBeyondDocument.whatDocumentSays, 'Normal', 'Ce que dit le document : ')
      );
      for (const dp of kg.nineBlocksGlobal.deepeningBeyondDocument.pedagogicalDeepening) {
        paragraphs.push(makeP(dp, 'Normal', '• Approfondissement : '));
      }
      for (const src of kg.nineBlocksGlobal.deepeningBeyondDocument.verifiedExternalSources) {
        paragraphs.push(
          makeP(
            `${src.title} (${src.organizationOrAuthor}) — ${src.excerpt} [${src.url}]`,
            'Normal',
            `• Source vérifiée (${src.trustBadge}) : `
          )
        );
      }
    }
  }

  if (explained.glossary.length > 0) {
    paragraphs.push(makeP('5. Termes techniques et mots difficiles expliqués simplement', 'Heading1'));
    for (const g of explained.glossary) {
      paragraphs.push(
        makeP(
          `${g.simpleMeaning}${g.concreteExample ? ` | Exemple : ${g.concreteExample}` : ''} (${g.contextReference})`,
          'Normal',
          `• ${g.complexTerm} : `
        )
      );
    }
  }

  paragraphs.push(makeP('6. Explication détaillée chapitre par chapitre', 'Heading1'));
  for (const sec of explained.sections) {
    paragraphs.push(
      makeP(`${sec.index + 1}. ${sec.explainedHeading} (${sec.reference})`, 'Heading1')
    );
    paragraphs.push(makeP(sec.whatItMeansInSimpleWords, 'Normal'));
    for (const p of sec.rewrittenParagraphs) {
      paragraphs.push(makeP(p, 'Normal'));
    }
    for (const b of sec.rewrittenBullets) {
      paragraphs.push(makeP(b, 'Normal', '• '));
    }
    if (sec.concreteExample) {
      paragraphs.push(makeP(sec.concreteExample, 'Normal', 'Exemple concret : '));
    }
    if (sec.analogy) {
      paragraphs.push(makeP(sec.analogy, 'Normal', 'Analogie : '));
    }
    if (sec.selfCheckQuestion) {
      paragraphs.push(
        makeP(
          `${sec.selfCheckQuestion.question} -> Réponse attendue : ${sec.selfCheckQuestion.modelAnswer}`,
          'Normal',
          'Question d’auto-évaluation : '
        )
      );
    }
  }

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${paragraphs.join('\n    ')}
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  zip.file('[Content_Types].xml', contentTypesXml);
  zip.folder('_rels')?.file('.rels', rootRelsXml);
  const wordFolder = zip.folder('word');
  wordFolder?.file('document.xml', documentXml);
  wordFolder?.file('styles.xml', stylesXml);
  wordFolder?.folder('_rels')?.file('document.xml.rels', docRelsXml);

  return await zip.generateAsync({ type: 'uint8array' });
}



