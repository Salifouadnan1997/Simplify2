import React, { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { jsPDF } from 'jspdf';
import { authService } from '../lib/authService';
import { extractContentFromFile } from '../utils/contentExtractor';
import { sanitizeSvgMarkup } from '../lib/sanitizeHtml';
import {
  parseDocumentIntoSections,
  type ParsedSection,
  type QuizDifficulty,
  type QuizQuestionType,
  type QuizQuestionTypeMode,
  type QuizLanguage,
} from '../utils/quizGeneratorEngine';
import {
  orderFlashcardsForSpacedRepetition,
  buildQuizSessionsCsvContent,
  generateLocalQrCodeSvg,
  generateStudyGuideDocxBuffer,
  playQuizAnswerSound,
  answerQuestionFromDocument,
  getSuggestedQuestionsFromDocument,
  explainAndRewriteDocumentByLevel,
  generateExplainedDocumentDocxBuffer,
  extractReadableTextFromSmartDocument,
  normalizeFrenchExplanationLevel,
  type FrenchExplanationLevel,
  type ExplainedDocumentResult,
  type DocumentQuestionAnswerResult,
  type StudyGuideChapterSection,
  type StudyGuideConcept,
  type StudyGuideDefinition,
  type StudyGuideNumberOrDate,
  type StudyGuideProcedure,
  type FlashcardCategory,
  type FlashcardMasteryStatus,
} from '../utils/learningEngine';
import {
  searchVerifiedDocumentarySources,
  type VerifiedDocumentarySource,
} from '../utils/documentarySearchService';
import {
  executeInteractiveLearnerCommand,
  buildQuizWrongAnswerRemediation,
  type InteractiveLearnerCommandType,
  type InteractiveConversationTurn,
} from '../utils/pedagogicalComprehensionEngine';
import { hydrateFullDocument } from '../lib/syncService';
import {
  detectDocumentLanguageLocally,
  SUPPORTED_LANGUAGES_CATALOG,
  isRtlLanguageCode,
  type DetectedLanguageResult,
} from '../utils/languageDetector';
import {
  TranslationPacksModal,
} from './TranslationPacksModal';
import { UserEngineModeSelector } from './UserEngineModeSelector';
import {
  getInstalledTranslationPacks,
  syncInstalledPacksWithCache,
  markPairPackInstalled,
  type TranslationPackMeta,
} from '../utils/translationPackManager';
import {
  type DocumentTranslationSession,
  createDocumentTranslationSession,
  computeSessionCompletenessStats,
  rebuildFullTranslatedText,
  translateSingleSegmentLocallyAsync,
  saveTranslationSessionLocally,
  loadTranslationSessionLocally,
  exportTranslatedSessionToPdf,
  exportTranslatedSessionToDocx,
} from '../utils/localTranslationEngine';
import {
  hasNeuralModelForPair,
} from '../utils/neuralTranslationService';
import {
  speakTextSegment,
  stopSpeechSynthesis,
  cleanTextForSpeech,
  isSpeakableText,
} from '../utils/translationSpeechService';
import { SmartDocument } from '../types';

export type QuizAnswerMode = 'evaluation' | 'demonstration';

export interface QuizOptionItem {
  id: string;
  position: number;
  optionText: string;
  isCorrect: boolean;
}

export interface QuizQuestionItem {
  id: string;
  position: number;
  questionType: QuizQuestionType;
  prompt: string;
  hint?: string;
  explanation: string;
  correctAnswerText: string;
  sourceExcerpt: string;
  sourceReference: string;
  confidenceScore: number;
  options: QuizOptionItem[];
}

export interface QuizSummaryItem {
  id: string;
  sourceDocumentId?: string | null;
  slug: string;
  title: string;
  description: string;
  difficulty: QuizDifficulty;
  questionTypeMode: QuizQuestionTypeMode;
  answerMode?: QuizAnswerMode;
  requestedQuestionCount: number;
  timeLimitMinutes: number | null;
  shuffleQuestions: boolean;
  showExplanations: boolean;
  showLeaderboard: boolean;
  status: 'draft' | 'published' | 'archived';
  currentPublishedVersion: number;
  viewsCount: number;
  participationsCount: number;
  createdAt: string;
  publishedAt: string | null;
  updatedAt: string;
}

export interface QuizSessionItem {
  id: string;
  participantName: string | null;
  score: number;
  totalQuestions: number;
  skippedCount?: number;
  isDemo?: boolean;
  percentage: number;
  durationSeconds: number;
  completedAt: string | null;
  startedAt: string;
}

export interface SourceDocumentItem {
  id: string;
  originDocumentId?: string | null;
  originalFilename: string;
  mimeType: string;
  fileSize: number;
  extractedText: string;
  structuredSectionsJson: ParsedSection[];
  pageCount: number;
  usedOcr: boolean;
  createdAt: string;
}

export interface SimplifyMyDocumentItem {
  id: string;
  title: string;
  format: string;
  mimeType: string;
  createdAt: string;
  updatedAt: string;
  coverImage?: string | null;
  pageCount: number;
  wordCount: number;
  hasExtractableText: boolean;
  previewExcerpt: string;
}

export interface StudyGuideItem {
  id: string;
  sourceDocumentId: string | null;
  title: string;
  presentation: string;
  executiveSummary: string;
  essentialConcepts: StudyGuideConcept[];
  definitions: StudyGuideDefinition[];
  numbersAndDates: StudyGuideNumberOrDate[];
  proceduresAndConditions: StudyGuideProcedure[];
  keyMemorizationPoints: string[];
  finalSynthesis: string;
  language: 'fr' | 'en';
  chapters: StudyGuideChapterSection[];
  createdAt: string;
  updatedAt: string;
}

export interface FlashcardDeckItem {
  id: string;
  sourceDocumentId: string | null;
  studyGuideId: string | null;
  title: string;
  description: string;
  difficulty: QuizDifficulty;
  language: 'fr' | 'en';
  cardCount: number;
  masteredCount: number;
  learningCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface FlashcardItem {
  id: string;
  deckId: string;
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

interface QuizModulePanelProps {
  currentUser: any;
  onRequireAuth: () => void;
  initialOpenCreate?: boolean;
  onRequestOpenMyDocumentsPage?: () => void;
  selectedDocumentFromLibrary?: SmartDocument | null;
  onConsumeSelectedDocument?: () => void;
}

const MAX_FILE_SIZE_MB = 25;
const ALLOWED_EXTENSIONS = ['.pdf', '.docx', '.pptx', '.txt'];

type LearningWorkspaceTab = 'hub' | 'guide' | 'quiz' | 'flashcards' | 'qa' | 'explain';
type SubViewMode =
  | 'list'
  | 'create'
  | 'guide_viewer'
  | 'quiz_editor'
  | 'quiz_play'
  | 'quiz_results'
  | 'deck_study'
  | 'qa_chat'
  | 'explain_doc'
  | 'translate_doc';

export const QuizModulePanel: React.FC<QuizModulePanelProps> = ({
  currentUser,
  onRequireAuth,
  initialOpenCreate = false,
  onRequestOpenMyDocumentsPage,
  selectedDocumentFromLibrary,
  onConsumeSelectedDocument,
}) => {
  const { t, i18n } = useTranslation();
  const dateLocale =
    i18n.language === 'ar'
      ? 'ar-SA'
      : i18n.language === 'en'
      ? 'en-US'
      : i18n.language === 'es'
      ? 'es-ES'
      : i18n.language === 'pt'
      ? 'pt-BR'
      : 'fr-FR';
  const [activePillar, setActivePillar] = useState<LearningWorkspaceTab>('hub');
  const [subView, setSubView] = useState<SubViewMode>(initialOpenCreate ? 'create' : 'list');
  const [createTarget, setCreateTarget] = useState<'guide' | 'quiz' | 'flashcards' | 'qa' | 'explain'>('quiz');
  const [hubSavedTab, setHubSavedTab] = useState<'quiz' | 'guide' | 'flashcards'>('quiz');

  // Collections from PostgreSQL
  const [quizzes, setQuizzes] = useState<QuizSummaryItem[]>([]);
  const [studyGuides, setStudyGuides] = useState<StudyGuideItem[]>([]);
  const [flashcardDecks, setFlashcardDecks] = useState<FlashcardDeckItem[]>([]);
  const [sourceDocuments, setSourceDocuments] = useState<SourceDocumentItem[]>([]);
  const [myDocuments, setMyDocuments] = useState<SimplifyMyDocumentItem[]>([]);
  const [isLoadingOverview, setIsLoadingOverview] = useState<boolean>(true);
  const [feedbackMsg, setFeedbackMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // "Choisir dans Mes documents" Modal State (Fonctionnalité 1)
  const [showMyDocumentsModal, setShowMyDocumentsModal] = useState<boolean>(false);
  const [myDocsSearchQuery, setMyDocsSearchQuery] = useState<string>('');
  const [pendingSelectedMyDoc, setPendingSelectedMyDoc] =
    useState<SimplifyMyDocumentItem | null>(null);
  const [isLoadingMyDocs, setIsLoadingMyDocs] = useState<boolean>(false);
  const [isConfirmingMyDoc, setIsConfirmingMyDoc] = useState<boolean>(false);

  // Common Document Source State (shared across Study Guide, Quiz, Flashcards, Q&A & Explain)
  const [activeSourceDocId, setActiveSourceDocId] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [extractedText, setExtractedText] = useState<string>('');
  const [extractedPageCount, setExtractedPageCount] = useState<number>(1);
  const [isExtracting, setIsExtracting] = useState<boolean>(false);
  const [extractionProgress, setExtractionProgress] = useState<number>(0);
  const [extractionStatus, setExtractionStatus] = useState<string>('');
  const [showManualTextArea, setShowManualTextArea] = useState<boolean>(false);
  const [detectedSections, setDetectedSections] = useState<ParsedSection[]>([]);
  const [selectedSectionIndices, setSelectedSectionIndices] = useState<number[]>([]);
  const [language, setLanguage] = useState<QuizLanguage>('auto');
  const [customTitle, setCustomTitle] = useState<string>('');
  const [customDescription, setCustomDescription] = useState<string>('');
  const [isGenerating, setIsGenerating] = useState<boolean>(false);

  // Autonomous Multilingual & Translation Pack State
  const [detectedLanguage, setDetectedLanguage] = useState<DetectedLanguageResult | null>(null);
  const [manualLanguageOverride, setManualLanguageOverride] = useState<string | null>(null);
  const [showLanguagePacksModal, setShowLanguagePacksModal] = useState<boolean>(false);
  const [installedPacks, setInstalledPacks] = useState<TranslationPackMeta[]>(() =>
    getInstalledTranslationPacks()
  );
  const [learningTransTargetLang, setLearningTransTargetLang] = useState<string>('en');
  const [learningTransSession, setLearningTransSession] =
    useState<DocumentTranslationSession | null>(null);
  const [isTranslatingDoc, setIsTranslatingDoc] = useState<boolean>(false);
  const [learningTransStatus, setLearningTransStatus] = useState<string>('');
  const [isSpeakingLearningDoc, setIsSpeakingLearningDoc] = useState<boolean>(false);
  const [speakingLearningMode, setSpeakingLearningMode] = useState<'target' | 'source' | null>(
    null
  );
  const learningTransPauseRef = useRef<boolean>(false);

  // Quiz Parameters (with Custom Number Support)
  const [questionCount, setQuestionCount] = useState<number>(10);
  const [isCustomQuestionCount, setIsCustomQuestionCount] = useState<boolean>(false);
  const [difficulty, setDifficulty] = useState<QuizDifficulty>('medium');
  const [questionTypeMode, setQuestionTypeMode] = useState<QuizQuestionTypeMode>('mixed');
  const [answerMode, setAnswerMode] = useState<QuizAnswerMode>('evaluation');
  const [timeLimitMinutes, setTimeLimitMinutes] = useState<number>(0);
  const [shuffleQuestions, setShuffleQuestions] = useState<boolean>(false);
  const [showExplanations, setShowExplanations] = useState<boolean>(true);
  const [showLeaderboard, setShowLeaderboard] = useState<boolean>(true);
  const [quizSoundEnabled, setQuizSoundEnabled] = useState<boolean>(true);

  // Flashcard Parameters (with Custom Number Support)
  const [cardCountMode, setCardCountMode] = useState<'auto' | number>('auto');
  const [isCustomCardCount, setIsCustomCardCount] = useState<boolean>(false);

  // Document Explanation & Multi-Level French Rewriting + Deep Pedagogical Engine State
  const [explainLevel, setExplainLevel] = useState<FrenchExplanationLevel>('very_easy');
  const [explainedDoc, setExplainedDoc] = useState<ExplainedDocumentResult | null>(null);
  const [explainTab, setExplainTab] = useState<
    'document' | 'nine_blocks' | 'deepening' | 'glossary' | 'interactive'
  >('document');
  const [explainProgressStatus, setExplainProgressStatus] = useState<string>('');
  const [verifiedDocSources, setVerifiedDocSources] = useState<VerifiedDocumentarySource[]>([]);
  const [interactiveTargetConcept, setInteractiveTargetConcept] = useState<string>('');
  const [interactiveTurns, setInteractiveTurns] = useState<InteractiveConversationTurn[]>([]);
  const [revealedSelfCheckIds, setRevealedSelfCheckIds] = useState<Record<string, boolean>>({});
  const [copiedExplainText, setCopiedExplainText] = useState<boolean>(false);
  const [isExportingExplainedDoc, setIsExportingExplainedDoc] = useState<boolean>(false);

  // Active Study Guide State
  const [activeGuide, setActiveGuide] = useState<StudyGuideItem | null>(null);
  const [isEditingGuide, setIsEditingGuide] = useState<boolean>(false);
  const [guideTab, setGuideTab] = useState<'summary' | 'chapters' | 'details'>('summary');
  const [copiedGuideSection, setCopiedGuideSection] = useState<string | null>(null);
  const [showDownloadSummaryMenu, setShowDownloadSummaryMenu] = useState<boolean>(false);
  const [isDownloadingSummary, setIsDownloadingSummary] = useState<boolean>(false);

  // Active Quiz Editor / Player / Results State
  const [activeQuiz, setActiveQuiz] = useState<QuizSummaryItem | null>(null);
  const [questions, setQuestions] = useState<QuizQuestionItem[]>([]);
  const [sessions, setSessions] = useState<QuizSessionItem[]>([]);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isPublishing, setIsPublishing] = useState<boolean>(false);
  const [regeneratingQuestionId, setRegeneratingQuestionId] = useState<string | null>(null);
  const [shareModalQuiz, setShareModalQuiz] = useState<QuizSummaryItem | null>(null);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);

  // In-App Quiz Practice Player State
  const [playIndex, setPlayIndex] = useState<number>(0);
  const [playAnswerMode, setPlayAnswerMode] = useState<'interactive' | 'auto'>('interactive');
  const [playAnswers, setPlayAnswers] = useState<
    Record<string, { selectedOptionId?: string; selectedOptionIds?: string[]; submittedText?: string }>
  >({});
  const [playHintsRevealed, setPlayHintsRevealed] = useState<Record<string, boolean>>({});
  const [playStartedAt, setPlayStartedAt] = useState<number>(0);
  const [playCompletedResult, setPlayCompletedResult] = useState<{
    score: number;
    totalQuestions: number;
    correctCount: number;
    wrongCount: number;
    skippedCount: number;
    percentage: number;
    durationSeconds: number;
    corrections: Array<{
      questionId: string;
      prompt: string;
      isCorrect: boolean;
      isSkipped: boolean;
      userAnswerText: string;
      correctAnswerText: string;
      explanation: string;
      sourceReference: string;
    }>;
  } | null>(null);
  const [playReviewMode, setPlayReviewMode] = useState<boolean>(false);

  // Active Flashcard Deck Study State
  const [activeDeck, setActiveDeck] = useState<FlashcardDeckItem | null>(null);
  const [deckCards, setDeckCards] = useState<FlashcardItem[]>([]);
  const [studyQueue, setStudyQueue] = useState<FlashcardItem[]>([]);
  const [currentCardIdx, setCurrentCardIdx] = useState<number>(0);
  const [isCardFlipped, setIsCardFlipped] = useState<boolean>(false);
  const [isDeckCompleted, setIsDeckCompleted] = useState<boolean>(false);
  const [filterUnmasteredOnly, setFilterUnmasteredOnly] = useState<boolean>(false);

  // Autonomous Document Q&A State ("Poser ses propres questions sur le document")
  const [qaQuestionInput, setQaQuestionInput] = useState<string>('');
  const [qaHistory, setQaHistory] = useState<DocumentQuestionAnswerResult[]>([]);
  const [isAskingQa, setIsAskingQa] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const showNotice = (type: 'success' | 'error', text: string) => {
    setFeedbackMsg({ type, text });
    setTimeout(() => {
      setFeedbackMsg((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  };

  const getAuthHeaders = async (): Promise<Record<string, string>> => {
    const token = await authService.getFreshToken();
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    return headers;
  };

  const fetchLearningOverview = async () => {
    if (!currentUser) {
      setIsLoadingOverview(false);
      return;
    }
    setIsLoadingOverview(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/learning/overview', { headers });
      const data = await res.json();
      if (data.success) {
        setQuizzes(data.quizzes || []);
        setStudyGuides(data.studyGuides || []);
        setFlashcardDecks(data.flashcardDecks || []);
        const docs: SourceDocumentItem[] = data.sourceDocuments || [];
        setSourceDocuments(docs);
        if (Array.isArray(data.myDocuments)) {
          setMyDocuments(data.myDocuments);
        }
        if (!activeSourceDocId && docs.length > 0) {
          selectExistingSourceDocument(docs[0], false);
        }
      }
    } catch (_e) {
      showNotice('error', t('quizModule.errLoadSpace'));
    } finally {
      setIsLoadingOverview(false);
    }
  };

  useEffect(() => {
    fetchLearningOverview();
    syncInstalledPacksWithCache()
      .then((synced) => setInstalledPacks(synced))
      .catch(() => {});
    return () => {
      stopSpeechSynthesis();
    };
  }, [currentUser?.id, currentUser?.email]);

  const handleOpenMyDocumentsModal = () => {
    if (onRequestOpenMyDocumentsPage) {
      onRequestOpenMyDocumentsPage();
    }
  };

  // Load document selected directly from Simplify's native "Mes documents" view (DocumentsList)
  useEffect(() => {
    if (!selectedDocumentFromLibrary) return;
    const rawDoc = selectedDocumentFromLibrary;
    onConsumeSelectedDocument?.();

    const importFromNativeMyDocuments = async () => {
      // 1. Hydrate full multi-page PDF text layers & elements from IndexedDB if lightweight snapshot
      const doc = await hydrateFullDocument(rawDoc);
      const extractedInfo = extractReadableTextFromSmartDocument(doc);
      const localText = (extractedInfo.extractedText || '').trim();
      const pageCount = Math.max(1, extractedInfo.pageCount || 1);

      // 2. Sync with backend source document if online
      try {
        if (navigator.onLine && currentUser) {
          const headers = await getAuthHeaders();
          if (localText.length >= 20) {
            // Send the full hydrated extracted text directly so multi-page PDFs stored in IndexedDB work 100% of the time
            const saveRes = await fetch('/api/learning/sources', {
              method: 'POST',
              headers,
              body: JSON.stringify({
                originalFilename: doc.title || 'Document Simplify',
                mimeType: extractedInfo.mimeType || 'text/plain',
                fileSize: extractedInfo.fileSize || localText.length,
                extractedText: localText,
                pageCount,
                usedOcr: false,
              }),
            });
            if (saveRes.ok) {
              const saveData = await saveRes.json();
              if (saveData.success && saveData.sourceDocument) {
                const sourceDoc: SourceDocumentItem = saveData.sourceDocument;
                setSourceDocuments((prev) => [
                  sourceDoc,
                  ...prev.filter((d) => d.id !== sourceDoc.id),
                ]);
                selectExistingSourceDocument(sourceDoc, false);
                showNotice(
                  'success',
                  t('quizModule.docLoadedFromMyDocs', {
                    title: doc.title,
                    count: sourceDoc.pageCount || pageCount,
                  })
                );
                return;
              }
            }
          } else {
            const res = await fetch('/api/learning/sources/from-document', {
              method: 'POST',
              headers,
              body: JSON.stringify({ documentId: doc.id }),
            });
            if (res.ok) {
              const data = await res.json();
              if (data.success && data.sourceDocument) {
                const sourceDoc: SourceDocumentItem = data.sourceDocument;
                setSourceDocuments((prev) => [
                  sourceDoc,
                  ...prev.filter((d) => d.id !== sourceDoc.id),
                ]);
                selectExistingSourceDocument(sourceDoc, false);
                showNotice(
                  'success',
                  t('quizModule.docLoadedFromMyDocs', {
                    title: doc.title,
                    count: sourceDoc.pageCount || pageCount,
                  })
                );
                return;
              }
            }
          }
        }
      } catch {
        // Fallback to local source document below
      }

      if (!localText) {
        showNotice('error', t('quizModule.docNoExtractableText', { title: doc.title }));
        return;
      }

      const fallbackSourceDoc: SourceDocumentItem = {
        id: doc.id || `local_src_${Date.now()}`,
        originDocumentId: doc.id,
        originalFilename: doc.title || 'Document Simplify',
        mimeType: extractedInfo.mimeType || 'text/plain',
        fileSize: localText.length,
        extractedText: localText,
        structuredSectionsJson: parseDocumentIntoSections(localText),
        pageCount,
        usedOcr: false,
        createdAt: new Date().toISOString(),
      };

      setSourceDocuments((prev) => [
        fallbackSourceDoc,
        ...prev.filter((d) => d.id !== fallbackSourceDoc.id),
      ]);
      selectExistingSourceDocument(fallbackSourceDoc, false);
      showNotice(
        'success',
        t('quizModule.docLoadedFromMyDocs', { title: doc.title, count: pageCount })
      );
    };

    importFromNativeMyDocuments();
  }, [selectedDocumentFromLibrary]);

  const selectExistingSourceDocument = (doc: SourceDocumentItem, notify = true) => {
    setActiveSourceDocId(doc.id);
    setSelectedFile(null);
    setExtractedText(doc.extractedText || '');
    setExtractedPageCount(doc.pageCount || 1);

    // 100% Local Language Detection for selected document
    const langRes = detectDocumentLanguageLocally(doc.extractedText || '');
    setDetectedLanguage(langRes);
    setManualLanguageOverride(null);

    const rawSecs =
      Array.isArray(doc.structuredSectionsJson) && doc.structuredSectionsJson.length > 0
        ? doc.structuredSectionsJson
        : parseDocumentIntoSections(doc.extractedText || '');
    const secs = rawSecs.map((s, idx) => ({
      ...s,
      index: typeof s?.index === 'number' ? s.index : idx,
    }));
    setDetectedSections(secs);
    setSelectedSectionIndices(secs.map((s, idx) => (typeof s.index === 'number' ? s.index : idx)));
    const baseName = (doc.originalFilename || 'Document')
      .replace(/\.(pdf|docx|pptx|txt)$/i, '')
      .replace(/[_-]+/g, ' ')
      .trim();
    setCustomTitle(baseName);
    if (notify) {
      showNotice(
        'success',
        t('quizModule.activeDocSelected', {
          filename: doc.originalFilename,
          count: secs.length,
        })
      );
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const ext = '.' + (file.name.split('.').pop()?.toLowerCase() || '');
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      showNotice('error', t('quizModule.unsupportedFormat'));
      return;
    }

    if (file.size > MAX_FILE_SIZE_MB * 1024 * 1024) {
      showNotice('error', t('quizModule.fileTooLarge', { max: MAX_FILE_SIZE_MB }));
      return;
    }

    setSelectedFile(file);
    setActiveSourceDocId(null);
    setIsExtracting(true);
    setExtractionProgress(10);
    setExtractionStatus(t('quizModule.readingDocument'));

    const baseName = file.name.replace(/\.(pdf|docx|pptx|txt)$/i, '').replace(/[_-]+/g, ' ');
    setCustomTitle(baseName);

    try {
      const result = await extractContentFromFile(file, (progress, status) => {
        setExtractionProgress(progress);
        setExtractionStatus(status);
      });
      const clean = (result.rawText || '').trim();
      const pageCount = result.summary?.pageCount || 1;
      setExtractedText(clean);
      setExtractedPageCount(pageCount);
      const sections = parseDocumentIntoSections(clean);
      setDetectedSections(sections);
      setSelectedSectionIndices(sections.map((s) => s.index));

      // 100% Local & Autonomous Language Detection
      const langRes = detectDocumentLanguageLocally(clean);
      setDetectedLanguage(langRes);
      setManualLanguageOverride(null);

      if (clean.length < 30) {
        showNotice('error', t('quizModule.docLowText'));
      } else {
        // Save immediately as common source document in PostgreSQL so all 3 tools can share it
        const headers = await getAuthHeaders();
        const saveRes = await fetch('/api/learning/sources', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            originalFilename: file.name,
            mimeType: file.type || 'text/plain',
            fileSize: file.size,
            extractedText: clean,
            pageCount,
            usedOcr: false,
          }),
        });
        const saveData = await saveRes.json();
        if (saveData.success && saveData.sourceDocument) {
          setActiveSourceDocId(saveData.sourceDocument.id);
          setSourceDocuments((prev) => [
            saveData.sourceDocument,
            ...prev.filter((d) => d.id !== saveData.sourceDocument.id),
          ]);
        }
        showNotice('success', t('quizModule.docAnalyzedSaved', { count: sections.length }));
      }
    } catch (err: any) {
      showNotice('error', err?.message || t('quizModule.errReadFile'));
    } finally {
      setIsExtracting(false);
    }
  };

  // ==========================================================================
  // GENERATION HANDLERS (SHARED SOURCE -> GUIDE / FLASHCARDS / QUIZ)
  // ==========================================================================

  const handleGenerateStudyGuide = async (overrideSourceDocId?: string | null) => {
    const targetSourceId = overrideSourceDocId ?? activeSourceDocId;
    if (!targetSourceId && extractedText.trim().length < 25) {
      showNotice('error', t('quizModule.needSourceDoc'));
      return;
    }
    setIsGenerating(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/learning/guides/generate', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          sourceDocumentId: targetSourceId,
          originalFilename: selectedFile?.name || 'document.txt',
          mimeType: selectedFile?.type || 'text/plain',
          fileSize: selectedFile?.size || extractedText.length,
          extractedText,
          pageCount: extractedPageCount,
          title: customTitle.trim()
            ? t('quizModule.guideTitlePrefix', { title: customTitle.trim() })
            : undefined,
          language,
          selectedSectionIndices:
            selectedSectionIndices.length > 0 ? selectedSectionIndices : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showNotice('error', data.error || t('quizModule.errGenGuide'));
        return;
      }
      setActiveGuide(data.guide);
      if (data.sourceDocument) {
        setActiveSourceDocId(data.sourceDocument.id);
        setSourceDocuments((prev) => [
          data.sourceDocument,
          ...prev.filter((d) => d.id !== data.sourceDocument.id),
        ]);
      }
      setStudyGuides((prev) => [data.guide, ...prev.filter((g) => g.id !== data.guide.id)]);
      setActivePillar('guide');
      setSubView('guide_viewer');
      showNotice('success', t('quizModule.guideGenSuccess'));
    } catch (_e) {
      showNotice('error', t('quizModule.errNetGuide'));
    } finally {
      setIsGenerating(false);
    }
  };

  const handleGenerateFlashcardDeck = async (options?: {
    sourceDocumentId?: string | null;
    studyGuideId?: string | null;
    baseTitle?: string;
  }) => {
    const targetSourceId = options?.sourceDocumentId ?? activeSourceDocId;
    if (!targetSourceId && !options?.studyGuideId && extractedText.trim().length < 25) {
      showNotice('error', t('quizModule.needSourceOrGuide'));
      return;
    }
    setIsGenerating(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/learning/decks/generate', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          sourceDocumentId: targetSourceId,
          studyGuideId: options?.studyGuideId || null,
          originalFilename: selectedFile?.name || 'document.txt',
          mimeType: selectedFile?.type || 'text/plain',
          fileSize: selectedFile?.size || extractedText.length,
          extractedText,
          pageCount: extractedPageCount,
          title: options?.baseTitle
            ? t('quizModule.flashcardsTitlePrefix', {
                title: options.baseTitle.replace(/^Guide d'étude\s*[—:]\s*/i, ''),
              })
            : customTitle.trim()
            ? t('quizModule.flashcardsTitlePrefix', { title: customTitle.trim() })
            : undefined,
          requestedCardCount: cardCountMode,
          difficulty,
          language,
          selectedSectionIndices:
            selectedSectionIndices.length > 0 ? selectedSectionIndices : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showNotice('error', data.error || t('quizModule.errGenFlashcards'));
        return;
      }
      openDeckStudySession(data.deck, data.cards || [], false);
      if (data.sourceDocument) {
        setActiveSourceDocId(data.sourceDocument.id);
      }
      setFlashcardDecks((prev) => [data.deck, ...prev.filter((d) => d.id !== data.deck.id)]);
      showNotice(
        'success',
        t('quizModule.flashcardsGenSuccess', { count: (data.cards || []).length })
      );
    } catch (_e) {
      showNotice('error', t('quizModule.errNetFlashcards'));
    } finally {
      setIsGenerating(false);
    }
  };

  const handleGenerateQuiz = async (options?: {
    sourceDocumentId?: string | null;
    baseTitle?: string;
  }) => {
    const targetSourceId = options?.sourceDocumentId ?? activeSourceDocId;
    if (!targetSourceId && extractedText.trim().length < 25) {
      showNotice('error', t('quizModule.needDocWithText'));
      return;
    }
    setIsGenerating(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/quizzes/generate', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          sourceDocumentId: targetSourceId,
          originalFilename: selectedFile?.name || 'document.txt',
          mimeType: selectedFile?.type || 'text/plain',
          fileSize: selectedFile?.size || extractedText.length,
          extractedText,
          pageCount: extractedPageCount,
          usedOcr: false,
          title: options?.baseTitle
            ? t('quizModule.quizTitlePrefix', {
                title: options.baseTitle.replace(/^Guide d'étude\s*[—:]\s*/i, ''),
              })
            : customTitle.trim()
            ? t('quizModule.quizTitlePrefix', { title: customTitle.trim() })
            : undefined,
          description: customDescription.trim() || undefined,
          questionCount,
          difficulty,
          questionTypeMode,
          answerMode,
          language,
          selectedSectionIndices:
            selectedSectionIndices.length > 0 ? selectedSectionIndices : undefined,
          timeLimitMinutes: timeLimitMinutes > 0 ? timeLimitMinutes : null,
          shuffleQuestions,
          showExplanations,
          showLeaderboard,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showNotice('error', data.error || t('quizModule.errGenQuiz'));
        return;
      }

      setActiveQuiz(data.quiz);
      const generatedQuestions: QuizQuestionItem[] = data.questions || [];
      setQuestions(generatedQuestions);
      setSessions([]);
      if (data.sourceDocument) {
        setActiveSourceDocId(data.sourceDocument.id);
      }
      setQuizzes((prev) => [data.quiz, ...prev.filter((q) => q.id !== data.quiz.id)]);
      setActivePillar('quiz');
      const targetPlayMode =
        (data.quiz?.answerMode || answerMode) === 'demonstration' ? 'auto' : 'interactive';
      startInAppQuizPlay(generatedQuestions, targetPlayMode);
      showNotice(
        'success',
        data.documentStats?.warningMessage ||
          (targetPlayMode === 'auto'
            ? t('quizModule.quizReadyAuto', { count: generatedQuestions.length })
            : t('quizModule.quizReadyInteractive', { count: generatedQuestions.length }))
      );
    } catch (_e) {
      showNotice('error', t('quizModule.errNetQuiz'));
    } finally {
      setIsGenerating(false);
    }
  };

  // ==========================================================================
  // DOCUMENT EXPLANATION & REWRITING IN EASY FRENCH (100% LOCAL, ANY VOLUME)
  // ==========================================================================

  const handleExplainDocument = async (targetLevel?: FrenchExplanationLevel) => {
    const chosenLevel = normalizeFrenchExplanationLevel(targetLevel || explainLevel);
    setExplainLevel(chosenLevel);

    const docObj = sourceDocuments.find((d) => d.id === activeSourceDocId) || null;
    const raw = (docObj?.extractedText || extractedText || '').trim();
    if (raw.length < 20) {
      showNotice('error', t('quizModule.needDocToExplain'));
      return;
    }

    const docTitle = docObj?.originalFilename || customTitle || 'Document';
    setIsGenerating(true);
    setExplainProgressStatus(t('quizModule.explainStep1'));

    try {
      // 1. Générer d'abord le graphe local initial pour identifier les concepts à approfondir
      const initialResult = explainAndRewriteDocumentByLevel({
        rawText: raw,
        documentTitle: docTitle,
        level: chosenLevel,
        selectedSectionIndices:
          selectedSectionIndices.length > 0 ? selectedSectionIndices : undefined,
        externalSources: verifiedDocSources,
      });

      setExplainedDoc(initialResult);
      if (!interactiveTargetConcept && initialResult.knowledgeGraph.essentialConcepts.length > 0) {
        setInteractiveTargetConcept(initialResult.knowledgeGraph.essentialConcepts[0].concept);
      }
      setActivePillar('explain');
      setSubView('explain_doc');

      // 2. Rechercher les sources documentaires complémentaires (Wikipédia FR, Wikiversité FR, Référentiel interne)
      setExplainProgressStatus(t('quizModule.explainStep2'));
      const conceptsToSearch = [
        ...initialResult.knowledgeGraph.technicalTerms.slice(0, 4).map((termItem) => termItem.term),
        ...initialResult.knowledgeGraph.essentialConcepts.slice(0, 3).map((c) => c.concept),
      ];

      const searchRes = await searchVerifiedDocumentarySources({
        concepts: conceptsToSearch,
        documentContextKeywords: initialResult.knowledgeGraph.contextKeywords,
        thematicDomain: initialResult.knowledgeGraph.thematicDomain,
      });

      setVerifiedDocSources(searchRes.sources);
      setExplainProgressStatus(t('quizModule.explainStep3'));

      const enrichedResult = explainAndRewriteDocumentByLevel({
        rawText: raw,
        documentTitle: docTitle,
        level: chosenLevel,
        selectedSectionIndices:
          selectedSectionIndices.length > 0 ? selectedSectionIndices : undefined,
        externalSources: searchRes.sources,
      });

      setExplainedDoc(enrichedResult);
      showNotice(
        'success',
        t('quizModule.explainSuccess', {
          level: enrichedResult.levelLabel,
          sections: enrichedResult.sections.length,
          terms: enrichedResult.stats.simplifiedTermsCount,
          sources: searchRes.sources.length,
        })
      );
    } catch (_e) {
      showNotice('error', t('quizModule.errExplainDoc'));
    } finally {
      setIsGenerating(false);
      setTimeout(() => setExplainProgressStatus(''), 2500);
    }
  };

  const handleRunInteractiveLearnerCommand = (commandType: InteractiveLearnerCommandType) => {
    if (!explainedDoc?.knowledgeGraph) return;
    const turn = executeInteractiveLearnerCommand({
      graph: explainedDoc.knowledgeGraph,
      commandType,
      targetConcept: interactiveTargetConcept,
      previousTurns: interactiveTurns,
    });
    setInteractiveTurns((prev) => [turn, ...prev]);
    setExplainTab('interactive');
  };

  const handleExportExplainedDocPdf = (explained: ExplainedDocumentResult) => {
    setIsExportingExplainedDoc(true);
    try {
      const doc = new jsPDF({ unit: 'mm', format: 'a4' });
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      const margin = 16;
      const contentWidth = pageWidth - margin * 2;
      let y = 20;

      const checkBreak = (needed = 16) => {
        if (y + needed > pageHeight - 18) {
          doc.addPage();
          y = 20;
        }
      };

      doc.setFillColor(15, 23, 42);
      doc.roundedRect(margin, y, contentWidth, 28, 3, 3, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(125, 211, 252);
      doc.text(
        t('quizModule.pdfExplainedHeader', { level: explained.levelLabel.toUpperCase() }),
        margin + 5,
        y + 8
      );
      doc.setFontSize(13);
      doc.setTextColor(255, 255, 255);
      const titleLines = doc.splitTextToSize(explained.title, contentWidth - 10);
      doc.text(titleLines.slice(0, 2), margin + 5, y + 16);
      y += 35;

      const addBlockText = (txt: string, size = 10, isBold = false) => {
        if (!txt) return;
        doc.setFont('helvetica', isBold ? 'bold' : 'normal');
        doc.setFontSize(size);
        doc.setTextColor(30, 41, 59);
        const lines = doc.splitTextToSize(txt, contentWidth);
        for (const line of lines) {
          checkBreak(6);
          doc.text(line, margin, y);
          y += 5;
        }
        y += 2;
      };

      addBlockText(t('quizModule.pdfExplainedOverview'), 11, true);
      addBlockText(explained.simpleOverview, 10, false);

      if (explained.glossary.length > 0) {
        checkBreak(16);
        addBlockText(
          t('quizModule.pdfExplainedGlossary', { count: explained.glossary.length }),
          11,
          true
        );
        for (const g of explained.glossary) {
          addBlockText(`• ${g.complexTerm} : ${g.simpleMeaning} (${g.contextReference})`, 9.5, false);
        }
      }

      for (const sec of explained.sections) {
        checkBreak(18);
        y += 2;
        addBlockText(`${sec.index + 1}. ${sec.explainedHeading} (${sec.reference})`, 11, true);
        addBlockText(sec.whatItMeansInSimpleWords, 9.5, true);
        for (const p of sec.rewrittenParagraphs) {
          addBlockText(p, 10, false);
        }
        for (const b of sec.rewrittenBullets) {
          addBlockText(`• ${b}`, 9.5, false);
        }
      }

      const totalPages = doc.getNumberOfPages();
      for (let p = 1; p <= totalPages; p++) {
        doc.setPage(p);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(100, 116, 139);
        doc.text(
          t('quizModule.pdfPageFooter', { page: p, total: totalPages }),
          pageWidth - margin - 18,
          pageHeight - 9
        );
      }

      const safeName =
        explained.title
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]+/g, '-') || 'document-francais-facile';
      doc.save(`${safeName}.pdf`);
      showNotice('success', t('quizModule.explainedPdfDownloaded'));
    } catch (_e) {
      showNotice('error', t('quizModule.errDownloadPdf'));
    } finally {
      setIsExportingExplainedDoc(false);
    }
  };

  const handleExportExplainedDocx = async (explained: ExplainedDocumentResult) => {
    setIsExportingExplainedDoc(true);
    try {
      const uint8 = await generateExplainedDocumentDocxBuffer(explained);
      const blob = new Blob([uint8], {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const safeName =
        explained.title
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]+/g, '-') || 'document-francais-facile';
      link.href = url;
      link.download = `${safeName}.docx`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      showNotice('success', t('quizModule.explainedDocxDownloaded'));
    } catch (_e) {
      showNotice('error', t('quizModule.errDownloadDocx'));
    } finally {
      setIsExportingExplainedDoc(false);
    }
  };

  // ==========================================================================
  // STUDY GUIDE ACTIONS (EDIT, COPY, EXPORT PDF)
  // ==========================================================================

  const handleSaveStudyGuideEdits = async () => {
    if (!activeGuide) return;
    setIsSaving(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/learning/guides/${activeGuide.id}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({
          title: activeGuide.title,
          presentation: activeGuide.presentation,
          executiveSummary: activeGuide.executiveSummary,
          finalSynthesis: activeGuide.finalSynthesis,
          keyMemorizationPoints: activeGuide.keyMemorizationPoints,
          chapters: activeGuide.chapters,
        }),
      });
      const data = await res.json();
      if (data.success && data.guide) {
        setActiveGuide(data.guide);
        setStudyGuides((prev) => prev.map((g) => (g.id === data.guide.id ? data.guide : g)));
        setIsEditingGuide(false);
        showNotice('success', t('quizModule.guideSavedSuccess'));
      }
    } catch (_e) {
      showNotice('error', t('quizModule.errSaveGuide'));
    } finally {
      setIsSaving(false);
    }
  };

  /**
   * FONCTIONNALITÉ 2 — Téléchargement du résumé du Guide d'étude en PDF vectoriel multi-pages
   * Ne relance jamais de génération. Inclut page de garde / en-tête, hiérarchie claire, listes à puces et numérotation Page X / Y.
   */
  const handleExportStudyGuidePdf = (guide: StudyGuideItem) => {
    setIsDownloadingSummary(true);
    setShowDownloadSummaryMenu(false);
    try {
      const doc = new jsPDF({ unit: 'mm', format: 'a4' });
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      const margin = 16;
      const contentWidth = pageWidth - margin * 2;
      let y = 20;

      const checkPageBreak = (needed = 18) => {
        if (y + needed > pageHeight - 20) {
          doc.addPage();
          y = 20;
        }
      };

      // 1. Page de garde / En-tête structuré avec le titre du guide
      doc.setFillColor(30, 27, 75);
      doc.roundedRect(margin, y, contentWidth, 34, 3, 3, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(165, 180, 252);
      doc.text(t('quizModule.pdfGuideBanner'), margin + 6, y + 9);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(15);
      doc.setTextColor(255, 255, 255);
      const coverTitleLines = doc.splitTextToSize(
        guide.title || t('quizModule.pdfGuideDefaultTitle'),
        contentWidth - 12
      );
      doc.text(coverTitleLines.slice(0, 2), margin + 6, y + 18);

      const dateStr = guide.createdAt
        ? new Date(guide.createdAt).toLocaleDateString(dateLocale)
        : new Date().toLocaleDateString(dateLocale);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(203, 213, 225);
      doc.text(
        t('quizModule.pdfGuideMeta', {
          date: dateStr,
          chapters: guide.chapters.length,
          definitions: guide.definitions.length,
          refs: guide.numbersAndDates.length,
        }),
        margin + 6,
        y + 30
      );
      y += 42;

      const addSectionHeading = (label: string) => {
        checkPageBreak(18);
        y += 3;
        doc.setFillColor(241, 245, 249);
        doc.roundedRect(margin, y - 5, contentWidth, 9, 1.5, 1.5, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11.5);
        doc.setTextColor(30, 58, 138);
        doc.text(label, margin + 3, y + 1);
        y += 9;
      };

      const addSubHeading = (label: string) => {
        checkPageBreak(14);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10.5);
        doc.setTextColor(15, 23, 42);
        const lines = doc.splitTextToSize(label, contentWidth);
        for (const line of lines) {
          checkPageBreak(7);
          doc.text(line, margin, y);
          y += 5;
        }
        y += 1;
      };

      const addParagraph = (text: string, fontSize = 10, indent = 0) => {
        if (!text) return;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(fontSize);
        doc.setTextColor(30, 41, 59);
        const lines = doc.splitTextToSize(text, contentWidth - indent);
        for (const line of lines) {
          checkPageBreak(6.5);
          doc.text(line, margin + indent, y);
          y += 4.8;
        }
        y += 2;
      };

      const addBulletPoint = (text: string, boldLabel?: string) => {
        const fullText = boldLabel ? `• ${boldLabel} : ${text}` : `• ${text}`;
        addParagraph(fullText, 9.5, 3);
      };

      // 2. Présentation générale du document
      if (guide.presentation) {
        addSectionHeading(t('quizModule.pdfGuideSec1'));
        addParagraph(guide.presentation, 10);
      }

      // 3. Résumé structuré
      if (guide.executiveSummary) {
        addSectionHeading(t('quizModule.pdfGuideSec2'));
        addParagraph(guide.executiveSummary, 10);
      }

      // 4. Chapitres et sous-chapitres
      if (guide.chapters.length > 0) {
        addSectionHeading(t('quizModule.pdfGuideSec3'));
        guide.chapters.forEach((ch, idx) => {
          addSubHeading(
            t('quizModule.pdfGuideChapterHeading', {
              num: idx + 1,
              heading: ch.heading,
              ref: ch.sectionReference || t('quizModule.pdfGuideSectionFallback', { num: idx + 1 }),
            })
          );
          addParagraph(ch.summary, 9.5);
          if (Array.isArray(ch.keyPoints) && ch.keyPoints.length > 0) {
            ch.keyPoints.forEach((kp) => addBulletPoint(kp));
          }
          y += 1.5;
        });
      }

      // 5. Points essentiels à retenir
      if (guide.essentialConcepts.length > 0 || guide.keyMemorizationPoints.length > 0) {
        addSectionHeading(t('quizModule.pdfGuideSec4'));
        guide.essentialConcepts.forEach((c) => {
          addBulletPoint(`${c.explanation} (${c.reference})`, c.concept);
        });
        if (guide.keyMemorizationPoints.length > 0) {
          addSubHeading(t('quizModule.pdfGuideMemoPoints'));
          guide.keyMemorizationPoints.forEach((pt) => addBulletPoint(pt));
        }
      }

      // 6. Définitions importantes
      if (guide.definitions.length > 0) {
        addSectionHeading(t('quizModule.pdfGuideSec5'));
        guide.definitions.forEach((d) => {
          addBulletPoint(`${d.definition} (${d.reference})`, d.term);
        });
      }

      // 7. Dates, chiffres, seuils et pourcentages
      if (guide.numbersAndDates.length > 0) {
        addSectionHeading(t('quizModule.pdfGuideSec6'));
        guide.numbersAndDates.forEach((nd) => {
          addBulletPoint(`${nd.context} (${nd.reference})`, nd.value);
        });
      }

      // 8. Conditions, procédures et étapes importantes
      if (guide.proceduresAndConditions.length > 0) {
        addSectionHeading(t('quizModule.pdfGuideSec7'));
        guide.proceduresAndConditions.forEach((p) => {
          addSubHeading(`${p.title} (${p.reference})`);
          p.steps.forEach((st) => addBulletPoint(st));
        });
      }

      // 9. Synthèse finale
      if (guide.finalSynthesis) {
        addSectionHeading(t('quizModule.pdfGuideSec8'));
        addParagraph(guide.finalSynthesis, 10);
      }

      // Add page numbering on all pages
      const totalPages = doc.getNumberOfPages();
      for (let p = 1; p <= totalPages; p++) {
        doc.setPage(p);
        doc.setDrawColor(226, 232, 240);
        doc.line(margin, pageHeight - 14, pageWidth - margin, pageHeight - 14);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(100, 116, 139);
        doc.text(
          t('quizModule.pdfGuideFooterBrand', { title: guide.title.slice(0, 65) }),
          margin,
          pageHeight - 9
        );
        doc.text(
          t('quizModule.pdfPageFooter', { page: p, total: totalPages }),
          pageWidth - margin - 18,
          pageHeight - 9
        );
      }

      const safeFilename =
        guide.title
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '') || 'resume-guide-etude';
      doc.save(`${safeFilename}.pdf`);
      showNotice('success', t('quizModule.guidePdfDownloaded'));
    } catch (_e) {
      showNotice('error', t('quizModule.errGuidePdf'));
    } finally {
      setIsDownloadingSummary(false);
    }
  };

  /**
   * FONCTIONNALITÉ 2 — Téléchargement du résumé du Guide d'étude au format Word (.docx) modifiable
   * Ne relance jamais de génération.
   */
  const handleExportStudyGuideDocx = async (guide: StudyGuideItem) => {
    setIsDownloadingSummary(true);
    setShowDownloadSummaryMenu(false);
    try {
      const uint8 = await generateStudyGuideDocxBuffer(guide);
      const blob = new Blob([uint8], {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const safeFilename =
        guide.title
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '') || 'resume-guide-etude';
      link.href = url;
      link.download = `${safeFilename}.docx`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      showNotice('success', t('quizModule.guideDocxDownloaded'));
    } catch (_e) {
      showNotice('error', t('quizModule.errGuideDocx'));
    } finally {
      setIsDownloadingSummary(false);
    }
  };

  /**
   * AMÉLIORATION VALIDÉE #1 — Téléchargement d'une planche PDF imprimable des Cartes mémoire (Recto / Verso)
   */
  const handleExportFlashcardsPdf = (deck: FlashcardDeckItem, cards: FlashcardItem[]) => {
    if (!cards || cards.length === 0) return;
    try {
      const doc = new jsPDF({ unit: 'mm', format: 'a4' });
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      const margin = 14;
      const contentWidth = pageWidth - margin * 2;
      const colWidth = (contentWidth - 6) / 2;
      let y = 18;

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14);
      doc.setTextColor(15, 23, 42);
      doc.text(t('quizModule.pdfFlashcardsTitle', { title: deck.title.slice(0, 55) }), margin, y);
      y += 6;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(100, 116, 139);
      doc.text(t('quizModule.pdfFlashcardsSubtitle', { count: cards.length }), margin, y);
      y += 8;

      cards.forEach((card, idx) => {
        const frontLines = doc.splitTextToSize(card.frontPrompt || '', colWidth - 8);
        const backLines = doc.splitTextToSize(card.backAnswer || '', colWidth - 8);
        const maxLines = Math.max(frontLines.length, backLines.length, 2);
        const boxHeight = Math.max(26, maxLines * 4.6 + 14);

        if (y + boxHeight > pageHeight - 18) {
          doc.addPage();
          y = 18;
        }

        // Left box: RECTO (Question)
        doc.setDrawColor(148, 163, 184);
        doc.setFillColor(248, 250, 252);
        doc.roundedRect(margin, y, colWidth, boxHeight, 2, 2, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(37, 99, 235);
        doc.text(
          t('quizModule.pdfFlashcardFront', {
            num: idx + 1,
            ref: card.sourceReference || t('quizModule.pdfFlashcardSourceFallback'),
          }),
          margin + 4,
          y + 6
        );
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor(15, 23, 42);
        doc.text(frontLines, margin + 4, y + 12);

        // Right box: VERSO (Answer)
        const rightX = margin + colWidth + 6;
        doc.setDrawColor(16, 185, 129);
        doc.setFillColor(236, 253, 245);
        doc.roundedRect(rightX, y, colWidth, boxHeight, 2, 2, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(5, 150, 105);
        doc.text(t('quizModule.pdfFlashcardBack', { num: idx + 1 }), rightX + 4, y + 6);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        doc.setTextColor(6, 78, 59);
        doc.text(backLines, rightX + 4, y + 12);

        y += boxHeight + 4;
      });

      const totalPages = doc.getNumberOfPages();
      for (let p = 1; p <= totalPages; p++) {
        doc.setPage(p);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(100, 116, 139);
        doc.text(
          t('quizModule.pdfPageFooter', { page: p, total: totalPages }),
          pageWidth - margin - 18,
          pageHeight - 8
        );
      }

      const safeFilename =
        deck.title
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]+/g, '-') || 'cartes-memoire';
      doc.save(`planche-${safeFilename}.pdf`);
      showNotice('success', t('quizModule.flashcardsPdfDownloaded'));
    } catch (_e) {
      showNotice('error', t('quizModule.errFlashcardsPdf'));
    }
  };

  /**
   * AMÉLIORATION VALIDÉE #2 — Certificat de réussite PDF téléchargeable en fin de Quiz
   */
  const handleDownloadInAppCertificatePdf = () => {
    if (!activeQuiz || !playCompletedResult) return;
    try {
      const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      const w = doc.internal.pageSize.getWidth();
      const h = doc.internal.pageSize.getHeight();

      doc.setFillColor(248, 250, 252);
      doc.rect(0, 0, w, h, 'F');
      doc.setDrawColor(30, 58, 138);
      doc.setLineWidth(2);
      doc.roundedRect(12, 12, w - 24, h - 24, 4, 4, 'S');
      doc.setDrawColor(199, 210, 254);
      doc.setLineWidth(0.6);
      doc.roundedRect(16, 16, w - 32, h - 32, 3, 3, 'S');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(37, 99, 235);
      doc.text(t('quizModule.certHeader'), w / 2, 36, {
        align: 'center',
      });

      doc.setFontSize(26);
      doc.setTextColor(15, 23, 42);
      doc.text(t('quizModule.certTitle'), w / 2, 54, { align: 'center' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(12);
      doc.setTextColor(71, 85, 105);
      doc.text(t('quizModule.certAwardedTo'), w / 2, 72, { align: 'center' });

      const recipient =
        currentUser?.displayName || currentUser?.email || t('quizModule.certLearnerFallback');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(20);
      doc.setTextColor(30, 58, 138);
      doc.text(String(recipient), w / 2, 85, { align: 'center' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(12);
      doc.setTextColor(71, 85, 105);
      doc.text(t('quizModule.certForCompleting'), w / 2, 102, {
        align: 'center',
      });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(16);
      doc.setTextColor(15, 23, 42);
      const quizLines = doc.splitTextToSize(activeQuiz.title, w - 60);
      doc.text(quizLines.slice(0, 2), w / 2, 114, { align: 'center' });

      doc.setFillColor(236, 253, 245);
      doc.setDrawColor(16, 185, 129);
      doc.roundedRect(w / 2 - 48, 128, 96, 22, 3, 3, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14);
      doc.setTextColor(6, 95, 70);
      doc.text(
        t('quizModule.certScoreLine', {
          score: playCompletedResult.score,
          total: playCompletedResult.totalQuestions,
          pct: playCompletedResult.percentage,
        }),
        w / 2,
        142,
        { align: 'center' }
      );

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      doc.setTextColor(100, 116, 139);
      doc.text(
        t('quizModule.certIssuedLine', {
          date: new Date().toLocaleDateString(dateLocale),
          seconds: playCompletedResult.durationSeconds,
        }),
        w / 2,
        175,
        { align: 'center' }
      );

      doc.save(`certificat-${activeQuiz.slug || 'quiz'}.pdf`);
      showNotice('success', t('quizModule.certDownloaded'));
    } catch (_e) {
      showNotice('error', t('quizModule.errCertPdf'));
    }
  };

  // ==========================================================================
  // FLASHCARD STUDY SESSION HANDLERS (PHASE D)
  // ==========================================================================

  const openDeckStudySession = (
    deck: FlashcardDeckItem,
    cards: FlashcardItem[],
    unmasteredOnly = false
  ) => {
    setActiveDeck(deck);
    setDeckCards(cards);
    const ordered = orderFlashcardsForSpacedRepetition(cards, unmasteredOnly);
    setStudyQueue(ordered.length > 0 ? ordered : cards);
    setFilterUnmasteredOnly(unmasteredOnly);
    setCurrentCardIdx(0);
    setIsCardFlipped(false);
    setIsDeckCompleted(false);
    setActivePillar('flashcards');
    setSubView('deck_study');
  };

  const handleOpenExistingDeck = async (deckId: string) => {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/learning/decks/${deckId}`, { headers });
      const data = await res.json();
      if (data.success && data.deck) {
        if (data.deck.sourceDocumentId) {
          setActiveSourceDocId(data.deck.sourceDocumentId);
        }
        openDeckStudySession(data.deck, data.cards || [], false);
      }
    } catch (_e) {
      showNotice('error', t('quizModule.errOpenDeck'));
    }
  };

  const handleRateCurrentFlashcard = async (rating: 'learning' | 'mastered') => {
    if (!activeDeck || !studyQueue[currentCardIdx]) return;
    const currentCard = studyQueue[currentCardIdx];

    // Optimistic local update
    const updatedAllCards = deckCards.map((c) =>
      c.id === currentCard.id
        ? {
            ...c,
            masteryStatus: rating as FlashcardMasteryStatus,
            reviewCount: c.reviewCount + 1,
            correctStreak: rating === 'mastered' ? c.correctStreak + 1 : 0,
          }
        : c
    );
    setDeckCards(updatedAllCards);
    setStudyQueue((prev) =>
      prev.map((c) => (c.id === currentCard.id ? { ...c, masteryStatus: rating } : c))
    );

    const masteredCount = updatedAllCards.filter((c) => c.masteryStatus === 'mastered').length;
    const learningCount = updatedAllCards.filter((c) => c.masteryStatus === 'learning').length;
    const updatedDeckObj = {
      ...activeDeck,
      masteredCount,
      learningCount,
    };
    setActiveDeck(updatedDeckObj);
    setFlashcardDecks((prev) => prev.map((d) => (d.id === activeDeck.id ? updatedDeckObj : d)));

    // Persist in PostgreSQL asynchronously
    getAuthHeaders()
      .then((headers) =>
        fetch(`/api/learning/decks/${activeDeck.id}/review`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ cardId: currentCard.id, rating }),
        })
      )
      .catch(() => {});

    setIsCardFlipped(false);
    if (currentCardIdx < studyQueue.length - 1) {
      setCurrentCardIdx((i) => i + 1);
    } else {
      setIsDeckCompleted(true);
    }
  };

  // ==========================================================================
  // QUIZ ACTIONS (OPEN, SAVE, PUBLISH, PLAY IN-APP, EXPORT CSV, QR CODE)
  // ==========================================================================

  const handleOpenQuiz = async (
    quizId: string,
    targetMode: 'quiz_editor' | 'quiz_play' | 'quiz_results' = 'quiz_editor'
  ) => {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/quizzes/${quizId}`, { headers });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showNotice('error', data.error || t('quizModule.errQuizNotFound'));
        return;
      }
      setActiveQuiz(data.quiz);
      setQuestions(data.questions || []);
      setSessions(data.sessions || []);
      if (data.quiz.sourceDocumentId) {
        setActiveSourceDocId(data.quiz.sourceDocumentId);
      }
      setActivePillar('quiz');
      if (targetMode === 'quiz_play') {
        startInAppQuizPlay(
          data.questions || [],
          data.quiz?.answerMode === 'demonstration' ? 'auto' : 'interactive'
        );
      } else {
        setSubView(targetMode);
      }
    } catch (_e) {
      showNotice('error', t('quizModule.errOpenQuiz'));
    }
  };

  const startInAppQuizPlay = (
    quizQuestions: QuizQuestionItem[],
    modeOverride?: 'interactive' | 'auto'
  ) => {
    setPlayAnswers({});
    setPlayHintsRevealed({});
    setPlayIndex(0);
    setPlayStartedAt(Date.now());
    setPlayCompletedResult(null);
    setPlayReviewMode(false);
    setPlayAnswerMode(
      modeOverride || (activeQuiz?.answerMode === 'demonstration' ? 'auto' : 'interactive')
    );
    if (quizQuestions.length > 0) {
      setSubView('quiz_play');
    }
  };

  const handleAskDocumentQuestion = async (overrideQuestion?: string) => {
    const qText = (overrideQuestion ?? qaQuestionInput).trim();
    if (!qText) return;

    const docForQa = sourceDocuments.find((d) => d.id === activeSourceDocId) || null;
    const rawText = (docForQa?.extractedText || extractedText || '').trim();
    if (rawText.length < 20) {
      showNotice('error', t('quizModule.needDocSelect'));
      return;
    }

    setIsAskingQa(true);
    setQaQuestionInput('');
    try {
      const localResult = answerQuestionFromDocument({
        rawText,
        question: qText,
        documentTitle: docForQa?.originalFilename || customTitle || 'Document',
      });
      setQaHistory((prev) => [localResult, ...prev]);
    } catch (_e) {
      showNotice('error', t('quizModule.errAnalyzeQuestion'));
    } finally {
      setIsAskingQa(false);
    }
  };

  const finishInAppQuizPlay = () => {
    const totalQuestions = questions.length;
    let score = 0;
    let skippedCount = 0;
    const durationSeconds = Math.max(1, Math.round((Date.now() - playStartedAt) / 1000));

    const corrections = questions.map((q) => {
      const ans = playAnswers[q.id] || {};
      let isCorrect = false;
      let isSkipped = false;
      let userAnswerText = t('quizModule.noAnswerSkipped');
      let correctAnswerText = q.correctAnswerText || '';

      if (q.questionType === 'mcq_multiple') {
        const correctOpts = (q.options || []).filter((o) => o.isCorrect);
        const correctIds = new Set(correctOpts.map((o) => o.id));
        correctAnswerText = correctOpts.map((o) => o.optionText).join(' ; ');
        const chosenIds = ans.selectedOptionIds || [];
        const chosenOpts = (q.options || []).filter((o) => chosenIds.includes(o.id));
        if (chosenOpts.length > 0) {
          userAnswerText = chosenOpts.map((o) => o.optionText).join(' ; ');
          isCorrect =
            chosenOpts.length === correctIds.size && chosenOpts.every((o) => correctIds.has(o.id));
        } else {
          isSkipped = true;
        }
      } else if (q.questionType === 'mcq' || q.questionType === 'true_false') {
        const correctOpt = (q.options || []).find((o) => o.isCorrect);
        if (correctOpt) correctAnswerText = correctOpt.optionText;
        const chosenOpt = (q.options || []).find((o) => o.id === ans.selectedOptionId);
        if (chosenOpt) {
          userAnswerText = chosenOpt.optionText;
          isCorrect = Boolean(chosenOpt.isCorrect);
        } else {
          isSkipped = true;
        }
      } else {
        const sub = (ans.submittedText || '').trim();
        if (sub) {
          userAnswerText = sub;
          isCorrect =
            sub.toLowerCase().trim() === (q.correctAnswerText || '').toLowerCase().trim() ||
            (q.correctAnswerText.length >= 4 &&
              sub.toLowerCase().includes(q.correctAnswerText.toLowerCase()));
        } else {
          isSkipped = true;
        }
      }

      if (isCorrect) score++;
      if (isSkipped) skippedCount++;

      return {
        questionId: q.id,
        prompt: q.prompt,
        isCorrect,
        isSkipped,
        userAnswerText,
        correctAnswerText,
        explanation: q.explanation || '',
        sourceReference: q.sourceReference || '',
      };
    });

    const wrongCount = Math.max(0, totalQuestions - score - skippedCount);
    const percentage = totalQuestions > 0 ? Math.round((score / totalQuestions) * 100) : 0;

    setPlayCompletedResult({
      score,
      totalQuestions,
      correctCount: score,
      wrongCount,
      skippedCount,
      percentage,
      durationSeconds,
      corrections,
    });
  };

  const handleSaveQuizChanges = async () => {
    if (!activeQuiz) return;
    setIsSaving(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/quizzes/${activeQuiz.id}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({
          title: activeQuiz.title,
          description: activeQuiz.description,
          difficulty: activeQuiz.difficulty,
          questionTypeMode: activeQuiz.questionTypeMode,
          answerMode: activeQuiz.answerMode || 'evaluation',
          timeLimitMinutes: activeQuiz.timeLimitMinutes,
          shuffleQuestions: activeQuiz.shuffleQuestions,
          showExplanations: activeQuiz.showExplanations,
          showLeaderboard: activeQuiz.showLeaderboard,
          questions,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showNotice('error', data.error || t('quizModule.errSaveQuiz'));
        return;
      }
      setActiveQuiz(data.quiz);
      setQuestions(data.questions || []);
      setQuizzes((prev) => prev.map((q) => (q.id === data.quiz.id ? data.quiz : q)));
      showNotice('success', t('quizModule.quizSavedSuccess'));
    } catch (_e) {
      showNotice('error', t('quizModule.errNetSave'));
    } finally {
      setIsSaving(false);
    }
  };

  const handlePublishQuiz = async () => {
    if (!activeQuiz) return;
    setIsPublishing(true);
    try {
      // Save edits first only when publishing from the Quiz Editor
      if (subView === 'quiz_editor') {
        await handleSaveQuizChanges();
      }
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/quizzes/${activeQuiz.id}/publish`, {
        method: 'POST',
        headers,
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showNotice('error', data.error || t('quizModule.errPublishQuiz'));
        return;
      }
      setActiveQuiz(data.quiz);
      setQuizzes((prev) => prev.map((q) => (q.id === data.quiz.id ? data.quiz : q)));
      setShareModalQuiz(data.quiz);
      showNotice('success', t('quizModule.quizPublishedSuccess'));
    } catch (_e) {
      showNotice('error', t('quizModule.errPublishQuizGeneric'));
    } finally {
      setIsPublishing(false);
    }
  };

  // ==========================================================================
  // UNIFIED ON-DEVICE NEURAL TRANSLATION IN APPRENTISSAGE / QUIZ
  // ==========================================================================
  const handleOpenLearningTranslation = async () => {
    const docObj = sourceDocuments.find((d) => d.id === activeSourceDocId) || null;
    const raw = (docObj?.extractedText || extractedText || '').trim();
    if (raw.length < 10) {
      showNotice('error', t('quizModule.needDocToTranslate'));
      return;
    }

    const srcCode = detectedLanguage?.code || 'fr';
    const tgtCode =
      learningTransTargetLang === srcCode
        ? srcCode === 'fr'
          ? 'en'
          : 'fr'
        : learningTransTargetLang;
    setLearningTransTargetLang(tgtCode);

    const docId = docObj?.id || 'learning_doc';
    const docTitle = docObj?.originalFilename || customTitle || 'Document';
    const pCount = docObj?.pageCount || extractedPageCount || 1;

    const saved = await loadTranslationSessionLocally(docId, srcCode, tgtCode);
    if (saved && saved.segments.length > 0) {
      setLearningTransSession(saved);
    } else {
      const fresh = createDocumentTranslationSession(
        raw,
        docTitle,
        srcCode,
        tgtCode,
        docId,
        pCount
      );
      setLearningTransSession(fresh);
    }
    setSubView('translate_doc');
  };

  const handleRunLearningNeuralTranslation = async (overrideTargetLang?: string) => {
    const docObj = sourceDocuments.find((d) => d.id === activeSourceDocId) || null;
    const raw = (docObj?.extractedText || extractedText || '').trim();
    if (!raw) return;

    const srcCode = detectedLanguage?.code || 'fr';
    const tgtCode = overrideTargetLang || learningTransTargetLang;

    if (srcCode === tgtCode) {
      showNotice('error', t('quizModule.needDifferentTargetLang'));
      return;
    }

    if (!hasNeuralModelForPair(srcCode, tgtCode)) {
      showNotice(
        'error',
        t('quizModule.noLocalNeuralModel', {
          src: srcCode.toUpperCase(),
          tgt: tgtCode.toUpperCase(),
        })
      );
      return;
    }

    stopSpeechSynthesis();
    setIsSpeakingLearningDoc(false);
    setIsTranslatingDoc(true);
    learningTransPauseRef.current = false;

    const docId = docObj?.id || 'learning_doc';
    const docTitle = docObj?.originalFilename || customTitle || 'Document';
    const pCount = docObj?.pageCount || extractedPageCount || 1;

    let working: DocumentTranslationSession =
      learningTransSession &&
      learningTransSession.sourceLang === srcCode &&
      learningTransSession.targetLang === tgtCode &&
      learningTransSession.segments.length > 0
        ? {
            ...learningTransSession,
            segments: learningTransSession.segments.map((s) => ({ ...s })),
          }
        : createDocumentTranslationSession(raw, docTitle, srcCode, tgtCode, docId, pCount);

    working.status = 'translating';
    setLearningTransSession({ ...working });

    const total = working.segments.length;
    for (let i = 0; i < total; i++) {
      if (learningTransPauseRef.current) {
        working.status = 'paused';
        await saveTranslationSessionLocally(working);
        setLearningTransSession({ ...working });
        setIsTranslatingDoc(false);
        setLearningTransStatus(t('quizModule.transPaused'));
        return;
      }

      const seg = working.segments[i];
      if (seg.status === 'completed' && seg.translatedText.trim().length > 0) {
        continue;
      }

      seg.status = 'in_progress';
      setLearningTransStatus(
        t('quizModule.transSegmentProgress', {
          current: i + 1,
          total,
          page: seg.pageNumber,
        })
      );
      setLearningTransSession({ ...working });

      try {
        const translated = await translateSingleSegmentLocallyAsync(
          seg.sourceText,
          srcCode,
          tgtCode,
          (msg) => setLearningTransStatus(`${msg} (${i + 1}/${total})`)
        );
        seg.translatedText = translated;
        seg.status = 'completed';
        seg.errorMessage = undefined;
      } catch (err: any) {
        seg.status = 'error';
        seg.errorMessage = err?.message || t('quizModule.transSegmentErr');
      }

      const stats = computeSessionCompletenessStats(working.segments, pCount);
      working.completedSegments = stats.completedSegments;
      working.failedSegments = stats.failedSegments;
      working.pendingSegments = stats.pendingSegments;
      working.progressPercentage = Math.round(
        (stats.completedSegments / Math.max(1, total)) * 100
      );
      working.completenessStats = stats;
      working.fullTranslatedText = rebuildFullTranslatedText(working.segments);
      setLearningTransSession({ ...working });
      await saveTranslationSessionLocally(working);
    }

    if (working.completedSegments > 0) {
      setInstalledPacks(markPairPackInstalled(srcCode, tgtCode));
    }

    working.status = working.failedSegments === 0 ? 'completed' : 'error';
    setLearningTransStatus(
      working.failedSegments === 0
        ? t('quizModule.transSuccess')
        : t('quizModule.transPartialErr', {
            completed: working.completedSegments,
            total,
            failed: working.failedSegments,
          })
    );
    await saveTranslationSessionLocally(working);
    setLearningTransSession({ ...working });
    setIsTranslatingDoc(false);
  };

  const handlePlayLearningAudio = (mode: 'target' | 'source') => {
    if (!learningTransSession) return;
    if (isSpeakingLearningDoc && speakingLearningMode === mode) {
      stopSpeechSynthesis();
      setIsSpeakingLearningDoc(false);
      setSpeakingLearningMode(null);
      return;
    }

    const textToRead =
      mode === 'target'
        ? learningTransSession.fullTranslatedText ||
          rebuildFullTranslatedText(learningTransSession.segments)
        : learningTransSession.segments.map((s) => s.sourceText).join('\n\n');

    const clean = cleanTextForSpeech(textToRead);
    if (!clean || !isSpeakableText(clean)) {
      showNotice(
        'error',
        mode === 'target' ? t('quizModule.transAudioNeedTrans') : t('quizModule.transAudioNoText')
      );
      return;
    }

    stopSpeechSynthesis();
    setIsSpeakingLearningDoc(true);
    setSpeakingLearningMode(mode);

    const langCode =
      mode === 'target' ? learningTransSession.targetLang : learningTransSession.sourceLang;

    speakTextSegment({
      text: clean,
      langCode,
      rate: 1.0,
      onStart: () => setIsSpeakingLearningDoc(true),
      onEnd: () => {
        setIsSpeakingLearningDoc(false);
        setSpeakingLearningMode(null);
      },
      onError: () => {
        setIsSpeakingLearningDoc(false);
        setSpeakingLearningMode(null);
      },
    });
  };

  const handleExportSessionsCsv = () => {
    if (!activeQuiz || sessions.length === 0) return;
    const csvContent = buildQuizSessionsCsvContent(activeQuiz.title, sessions);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `participations-${activeQuiz.slug || 'quiz'}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showNotice('success', t('quizModule.csvDownloaded'));
  };

  const getPublicQuizUrl = (slug: string) => `${window.location.origin}/quiz/${slug}`;

  // ==========================================================================
  // UNAUTHENTICATED GUARD
  // ==========================================================================
  if (!currentUser) {
    return (
      <div className="max-w-xl mx-auto my-6 p-6 rounded-2xl bg-white border border-slate-200 shadow-xs text-center space-y-4">
        <div className="text-4xl">🎓</div>
        <h2 className="text-lg font-extrabold text-slate-900">{t('quizModule.authTitle')}</h2>
        <p className="text-slate-600 text-xs sm:text-sm">
          {t('quizModule.authDesc')}
        </p>
        <button
          type="button"
          onClick={onRequireAuth}
          className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs cursor-pointer"
        >
          🔑 {t('quizModule.authSignInBtn')}
        </button>
      </div>
    );
  }

  const activeSourceDoc = sourceDocuments.find((d) => d.id === activeSourceDocId) || null;
  const activeRawText = (activeSourceDoc?.extractedText || extractedText || '').trim();
  const suggestedQaQuestions = getSuggestedQuestionsFromDocument(activeRawText);

  return (
    <div className="w-full max-w-5xl mx-auto space-y-4 pb-14">
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.docx,.pptx,.txt"
        onChange={handleFileSelect}
        className="hidden"
      />

      {/* Feedback Toast */}
      {feedbackMsg && (
        <div
          className={`px-3.5 py-2.5 rounded-xl border text-xs font-bold flex items-center justify-between shadow-2xs ${
            feedbackMsg.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span>
            {feedbackMsg.type === 'success' ? '✅ ' : '⚠️ '}
            {feedbackMsg.text}
          </span>
          <button
            type="button"
            onClick={() => setFeedbackMsg(null)}
            className="text-xs font-bold opacity-70 hover:opacity-100 ml-3 cursor-pointer"
          >
            ✖
          </button>
        </div>
      )}

      {/* ====================================================================
          COMPACT TOP DOCUMENT BAR (SCREENSHOT 2 FIX: BUTTONS ALIGNED ABOVE DOCUMENT TITLE)
         ==================================================================== */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3 sm:p-3.5 shadow-2xs space-y-2.5">
        {/* Row 1: Action Buttons aligned ABOVE the document title */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
          <span className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wide">
            📚 {t('quizModule.docSourceLabel')}
          </span>
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-2.5 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 text-[11px] font-bold cursor-pointer"
            >
              💻 {t('quizModule.importBtn')}
            </button>
            <button
              type="button"
              onClick={handleOpenMyDocumentsModal}
              className="px-2.5 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-[11px] font-bold cursor-pointer"
            >
              📂 {t('quizModule.myDocsBtn')}
            </button>
            {subView !== 'list' && (
              <button
                type="button"
                onClick={() => setSubView('list')}
                className="px-2.5 py-1.5 rounded-xl bg-slate-900 text-white text-[11px] font-bold cursor-pointer"
              >
                🏠 {t('quizModule.homeBtn')}
              </button>
            )}
          </div>
        </div>

        {/* Row 2: Dedicated Full-Width Document Title Space */}
        <div className="flex items-center gap-2 min-w-0 w-full">
          <span className="text-base shrink-0">📄</span>
          {sourceDocuments.length > 0 ? (
            <select
              value={activeSourceDocId || ''}
              onChange={(e) => {
                const doc = sourceDocuments.find((d) => d.id === e.target.value);
                if (doc) selectExistingSourceDocument(doc);
              }}
              className="w-full text-xs sm:text-sm font-extrabold text-slate-900 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 outline-none cursor-pointer truncate"
            >
              {sourceDocuments.map((doc, idx) => (
                <option key={doc.id || `sdoc-${idx}`} value={doc.id}>
                  {doc.originalFilename} ({t('quizModule.pagesShort', { count: doc.pageCount || 1 })})
                </option>
              ))}
            </select>
          ) : (
            <div className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-600 truncate">
              {t('quizModule.noDocSelectedHint')}
            </div>
          )}
        </div>

        {/* Row 3: Multilingual Detection & Language Pack Manager Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] font-extrabold text-slate-500">🌐 {t('quizModule.detectedLangLabel')}</span>
            {detectedLanguage ? (
              <div className="flex items-center gap-1.5">
                <span className="px-2 py-0.5 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-900 font-extrabold text-[11px] flex items-center gap-1">
                  <span>{detectedLanguage.flag}</span>
                  <span>{manualLanguageOverride || detectedLanguage.name}</span>
                  {detectedLanguage.isRtl && (
                    <span className="px-1 py-0.2 rounded bg-amber-100 text-amber-900 text-[9px] font-black">
                      RTL ⬅️
                    </span>
                  )}
                  <span className="text-[10px] text-indigo-600 opacity-80">
                    ({detectedLanguage.confidence}%)
                  </span>
                </span>

                {detectedLanguage.isMixed && (
                  <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-bold">
                    🔀 {t('quizModule.multiLangLabel', {
                      breakdown: detectedLanguage.mixedBreakdown.map((b) => `${b.name} ${b.percentage}%`).join(' / '),
                    })}
                  </span>
                )}
              </div>
            ) : (
              <span className="text-[11px] text-slate-400 font-semibold">
                {t('quizModule.importToDetectLang')}
              </span>
            )}

            {/* Manual Correction Selector */}
            <select
              value={manualLanguageOverride || (detectedLanguage?.code || 'auto')}
              onChange={(e) => {
                const val = e.target.value;
                if (val === 'auto') {
                  setManualLanguageOverride(null);
                } else {
                  const found = SUPPORTED_LANGUAGES_CATALOG.find((l) => l.code === val);
                  if (found) {
                    setManualLanguageOverride(found.name);
                    setDetectedLanguage((prev) =>
                      prev
                        ? {
                            ...prev,
                            code: found.code,
                            name: found.name,
                            nativeName: found.nativeName,
                            flag: found.flag,
                            isRtl: found.isRtl,
                          }
                        : null
                    );
                  }
                }
              }}
              className="text-[11px] font-bold text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 outline-none cursor-pointer"
              title={t('quizModule.fixLangTitle')}
            >
              <option value="auto">{t('quizModule.fixLangPlaceholder')}</option>
              {SUPPORTED_LANGUAGES_CATALOG.map((lang) => (
                <option key={`lang-opt-${lang.code}`} value={lang.code}>
                  {lang.flag} {lang.name} ({lang.nativeName}) {lang.isRtl ? '• RTL' : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={handleOpenLearningTranslation}
              className="px-2.5 py-1 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-extrabold cursor-pointer flex items-center gap-1 shrink-0"
            >
              <span>🌐 {t('quizModule.translateDocBtn')}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowLanguagePacksModal(true)}
              className="px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-extrabold cursor-pointer flex items-center gap-1 shrink-0"
            >
              <span>📦 {t('quizModule.langPacksBtn')}</span>
              <span className="w-4 h-4 rounded-full bg-indigo-600 text-white text-[9px] flex items-center justify-center font-bold">
                {installedPacks.filter((p) => p.isInstalled).length}
              </span>
            </button>
          </div>
        </div>
      </div>

      <UserEngineModeSelector
        sourceLang={detectedLanguage?.code || 'fr'}
        targetLang={learningTransTargetLang || 'en'}
        includeAsr={false}
        bidirectional={false}
      />

      {/* ====================================================================
          INTEGRATED ON-DEVICE NEURAL TRANSLATION VIEW IN APPRENTISSAGE
         ==================================================================== */}
      {subView === 'translate_doc' && learningTransSession && (
        <div className="bg-white border border-slate-200 rounded-3xl p-4 sm:p-6 shadow-2xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  stopSpeechSynthesis();
                  setIsSpeakingLearningDoc(false);
                  setSubView('list');
                }}
                className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold text-sm flex items-center justify-center cursor-pointer"
              >
                ‹
              </button>
              <div>
                <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
                  🌐 {t('quizModule.transTitle', { title: learningTransSession.documentTitle })}
                </h2>
                <p className="text-[11px] text-slate-500">
                  {t('quizModule.transSegmentsProgress', {
                    completed: learningTransSession.completedSegments,
                    total: learningTransSession.totalSegments,
                    pct: learningTransSession.progressPercentage,
                  })}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={learningTransTargetLang}
                onChange={(e) => {
                  const nextTgt = e.target.value;
                  setLearningTransTargetLang(nextTgt);
                  const docObj = sourceDocuments.find((d) => d.id === activeSourceDocId) || null;
                  const raw = (docObj?.extractedText || extractedText || '').trim();
                  const fresh = createDocumentTranslationSession(
                    raw,
                    learningTransSession.documentTitle,
                    detectedLanguage?.code || 'fr',
                    nextTgt,
                    docObj?.id || 'learning_doc',
                    docObj?.pageCount || extractedPageCount || 1
                  );
                  setLearningTransSession(fresh);
                }}
                className="px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-extrabold text-slate-900 cursor-pointer"
              >
                {SUPPORTED_LANGUAGES_CATALOG.map((l) => (
                  <option key={`ltgt-${l.code}`} value={l.code}>
                    ➜ {l.flag} {l.name} ({l.nativeName})
                  </option>
                ))}
              </select>

              {isTranslatingDoc ? (
                <button
                  type="button"
                  onClick={() => {
                    learningTransPauseRef.current = true;
                  }}
                  className="px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-extrabold cursor-pointer"
                >
                  ⏸️ {t('quizModule.pauseBtn')}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleRunLearningNeuralTranslation(learningTransTargetLang)}
                  className="px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold cursor-pointer"
                >
                  🚀{' '}
                  {learningTransSession.completedSegments > 0 &&
                  learningTransSession.completedSegments < learningTransSession.totalSegments
                    ? t('quizModule.resumeTransBtn')
                    : t('quizModule.translateNowBtn')}
                </button>
              )}
            </div>
          </div>

          {(isTranslatingDoc || learningTransStatus) && (
            <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 space-y-1.5">
              <div className="flex justify-between text-[11px] font-bold text-blue-950">
                <span>
                  {isTranslatingDoc && (
                    <span className="inline-block animate-spin mr-1">⏳</span>
                  )}
                  {learningTransStatus}
                </span>
                <span>{learningTransSession.progressPercentage}%</span>
              </div>
              <div className="w-full h-1.5 bg-blue-200 rounded-full overflow-hidden">
                <div
                  className="h-full bg-blue-600 transition-all"
                  style={{ width: `${learningTransSession.progressPercentage}%` }}
                />
              </div>
            </div>
          )}

          {/* Audio & Export Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900 text-white p-3 rounded-2xl">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                disabled={learningTransSession.completedSegments === 0}
                onClick={() => handlePlayLearningAudio('target')}
                className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white text-xs font-extrabold cursor-pointer"
              >
                {isSpeakingLearningDoc && speakingLearningMode === 'target'
                  ? `⏹️ ${t('quizModule.stopBtn')}`
                  : `🔊 ${t('quizModule.listenTransBtn', { lang: learningTransSession.targetLangName })}`}
              </button>
              <button
                type="button"
                onClick={() => handlePlayLearningAudio('source')}
                className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold cursor-pointer"
              >
                {isSpeakingLearningDoc && speakingLearningMode === 'source'
                  ? `⏹️ ${t('quizModule.stopBtn')}`
                  : `🔈 ${t('quizModule.listenOrigBtn', { lang: learningTransSession.sourceLangName })}`}
              </button>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                disabled={learningTransSession.completedSegments === 0}
                onClick={() => exportTranslatedSessionToPdf(learningTransSession)}
                className="px-2.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 disabled:opacity-40 text-white text-xs font-bold cursor-pointer"
              >
                📕 {t('quizModule.pdfBtn')}
              </button>
              <button
                type="button"
                disabled={learningTransSession.completedSegments === 0}
                onClick={async () => {
                  const bytes = await exportTranslatedSessionToDocx(learningTransSession);
                  const blob = new Blob([bytes], {
                    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                  });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `${learningTransSession.documentTitle}-traduit-${learningTransSession.targetLang}.docx`;
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                className="px-2.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 disabled:opacity-40 text-white text-xs font-bold cursor-pointer"
              >
                📘 {t('quizModule.wordDocxBtn')}
              </button>
              <button
                type="button"
                disabled={learningTransSession.completedSegments === 0}
                onClick={() => {
                  const full =
                    learningTransSession.fullTranslatedText ||
                    rebuildFullTranslatedText(learningTransSession.segments);
                  if (!full.trim()) return;
                  setExtractedText(full);
                  const secs = parseDocumentIntoSections(full);
                  setDetectedSections(secs);
                  setSelectedSectionIndices(secs.map((s) => s.index));
                  setLanguage(learningTransSession.targetLang === 'en' ? 'en' : 'fr');
                  showNotice(
                    'success',
                    t('quizModule.translatedVersionActivated', { lang: learningTransSession.targetLangName })
                  );
                  setSubView('list');
                }}
                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-extrabold cursor-pointer"
              >
                ✅ {t('quizModule.useTransForStudyBtn')}
              </button>
            </div>
          </div>

          {/* Segment-by-Segment Display */}
          <div className="max-h-[480px] overflow-y-auto space-y-2 pr-1">
            {learningTransSession.segments.map((seg) => (
              <div
                key={seg.id}
                className="grid grid-cols-1 md:grid-cols-2 gap-3 p-3 rounded-2xl border border-slate-200 bg-slate-50/60 text-xs"
              >
                <div>
                  <div className="text-[10px] font-bold text-slate-400 mb-1">
                    {t('quizModule.pageSegmentLabel', { page: seg.pageNumber, num: seg.index + 1 })}
                  </div>
                  <p className="text-slate-700">{seg.sourceText}</p>
                </div>
                <div
                  dir={learningTransSession.isTargetRtl ? 'rtl' : 'ltr'}
                  className="border-t md:border-t-0 md:border-l border-slate-200 md:pl-3 pt-2 md:pt-0 font-semibold text-slate-900"
                >
                  <div className="text-[10px] font-bold text-indigo-600 mb-1">
                    {seg.status === 'completed'
                      ? `✅ ${t('quizModule.segTranslated', { lang: learningTransSession.targetLangName })}`
                      : seg.status === 'in_progress'
                      ? `⏳ ${t('quizModule.segInProgress')}`
                      : seg.status === 'error'
                      ? `❌ ${seg.errorMessage}`
                      : `⏳ ${t('quizModule.segPending')}`}
                  </div>
                  <p>{seg.translatedText || '—'}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ====================================================================
          MAIN HUB VIEW: COMPACT 3-COLUMN MOBILE GRID + TABBED SAVED ITEMS
         ==================================================================== */}
      {subView === 'list' && (
        <div className="space-y-4">
          {/* Screenshot 1 Fix: Small, organized cards aligned 3 per row on mobile */}
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 sm:gap-2.5">
            {/* Outil 1 : Expliquer le document (Français facile / soutenu) */}
            <div className="bg-white border border-slate-200 hover:border-violet-300 rounded-2xl p-2 sm:p-3 shadow-2xs flex flex-col justify-between gap-1.5">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="w-7 h-7 rounded-xl bg-violet-50 flex items-center justify-center text-sm">
                    🗣️
                  </span>
                  <span className="text-[9px] font-extrabold text-violet-700 bg-violet-50 px-1.5 py-0.5 rounded-full">
                    FR
                  </span>
                </div>
                <h2 className="text-[11px] sm:text-xs font-extrabold text-slate-900 leading-tight">
                  {t('quizModule.toolExplainTitle')}
                </h2>
                <p className="text-[9px] sm:text-[10px] text-slate-500 line-clamp-1">
                  {t('quizModule.toolExplainDesc')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleExplainDocument(explainLevel)}
                className="w-full py-1.5 px-1.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white font-bold text-[10px] sm:text-[11px] cursor-pointer"
              >
                {t('quizModule.toolExplainBtn')}
              </button>
            </div>

            {/* Outil 2 : Guide d'étude */}
            <div className="bg-white border border-slate-200 hover:border-indigo-300 rounded-2xl p-2 sm:p-3 shadow-2xs flex flex-col justify-between gap-1.5">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="w-7 h-7 rounded-xl bg-indigo-50 flex items-center justify-center text-sm">
                    📖
                  </span>
                  <span className="text-[9px] font-extrabold text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded-full">
                    {studyGuides.length}
                  </span>
                </div>
                <h2 className="text-[11px] sm:text-xs font-extrabold text-slate-900 leading-tight">
                  {t('quizModule.toolGuideTitle')}
                </h2>
                <p className="text-[9px] sm:text-[10px] text-slate-500 line-clamp-1">
                  {t('quizModule.toolGuideDesc')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCreateTarget('guide');
                  setSubView('create');
                }}
                className="w-full py-1.5 px-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[10px] sm:text-[11px] cursor-pointer"
              >
                {t('quizModule.createBtn')}
              </button>
            </div>

            {/* Outil 3 : Quiz */}
            <div className="bg-white border border-slate-200 hover:border-blue-300 rounded-2xl p-2 sm:p-3 shadow-2xs flex flex-col justify-between gap-1.5">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="w-7 h-7 rounded-xl bg-blue-50 flex items-center justify-center text-sm">
                    📋
                  </span>
                  <span className="text-[9px] font-extrabold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded-full">
                    {quizzes.length}
                  </span>
                </div>
                <h2 className="text-[11px] sm:text-xs font-extrabold text-slate-900 leading-tight">
                  {t('quizModule.toolQuizTitle')}
                </h2>
                <p className="text-[9px] sm:text-[10px] text-slate-500 line-clamp-1">
                  {t('quizModule.toolQuizDesc')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCreateTarget('quiz');
                  setSubView('create');
                }}
                className="w-full py-1.5 px-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-[10px] sm:text-[11px] cursor-pointer"
              >
                {t('quizModule.createBtn')}
              </button>
            </div>

            {/* Outil 4 : Cartes mémoire */}
            <div className="bg-white border border-slate-200 hover:border-emerald-300 rounded-2xl p-2 sm:p-3 shadow-2xs flex flex-col justify-between gap-1.5">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="w-7 h-7 rounded-xl bg-emerald-50 flex items-center justify-center text-sm">
                    🧠
                  </span>
                  <span className="text-[9px] font-extrabold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded-full">
                    {flashcardDecks.length}
                  </span>
                </div>
                <h2 className="text-[11px] sm:text-xs font-extrabold text-slate-900 leading-tight">
                  {t('quizModule.toolCardsTitle')}
                </h2>
                <p className="text-[9px] sm:text-[10px] text-slate-500 line-clamp-1">
                  {t('quizModule.toolCardsDesc')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCreateTarget('flashcards');
                  setSubView('create');
                }}
                className="w-full py-1.5 px-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[10px] sm:text-[11px] cursor-pointer"
              >
                {t('quizModule.createBtn')}
              </button>
            </div>

            {/* Outil 5 : Questions / Réponses sur le document */}
            <div className="bg-white border border-slate-200 hover:border-amber-300 rounded-2xl p-2 sm:p-3 shadow-2xs flex flex-col justify-between gap-1.5">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="w-7 h-7 rounded-xl bg-amber-50 flex items-center justify-center text-sm">
                    💬
                  </span>
                  <span className="text-[9px] font-extrabold text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded-full">
                    {t('quizModule.toolQaBadge')}
                  </span>
                </div>
                <h2 className="text-[11px] sm:text-xs font-extrabold text-slate-900 leading-tight">
                  {t('quizModule.toolQaTitle')}
                </h2>
                <p className="text-[9px] sm:text-[10px] text-slate-500 line-clamp-1">
                  {t('quizModule.toolQaDesc')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActivePillar('qa');
                  setSubView('qa_chat');
                }}
                className="w-full py-1.5 px-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-[10px] sm:text-[11px] cursor-pointer"
              >
                {t('quizModule.toolQaBtn')}
              </button>
            </div>
          </div>

          {/* Compact Filter Tabs for Saved Items */}
          <div className="bg-white border border-slate-200 rounded-2xl p-3 sm:p-4 space-y-3 shadow-2xs">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => setHubSavedTab('quiz')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer transition-all ${
                    hubSavedTab === 'quiz'
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  📋 {t('quizModule.tabMyQuizzes', { count: quizzes.length })}
                </button>
                <button
                  type="button"
                  onClick={() => setHubSavedTab('guide')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer transition-all ${
                    hubSavedTab === 'guide'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  📖 {t('quizModule.tabGuides', { count: studyGuides.length })}
                </button>
                <button
                  type="button"
                  onClick={() => setHubSavedTab('flashcards')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer transition-all ${
                    hubSavedTab === 'flashcards'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  🧠 {t('quizModule.tabCards', { count: flashcardDecks.length })}
                </button>
              </div>
            </div>

            {/* Tab 1: Saved Quizzes (3 per row on desktop, direct play without quiz_editor) */}
            {hubSavedTab === 'quiz' && (
              isLoadingOverview ? (
                <div className="p-4 text-center text-xs text-slate-500">⏳ {t('quizModule.loadingText')}</div>
              ) : quizzes.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-500">
                  {t('quizModule.emptyQuizzes')}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {quizzes.map((q, idx) => (
                    <div
                      key={q.id || `quiz-${idx}`}
                      className="p-3 rounded-xl border border-slate-200 hover:border-blue-300 bg-slate-50/50 flex flex-col justify-between gap-2.5"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-1 text-[10px] font-bold">
                          <span
                            className={`px-2 py-0.5 rounded-full ${
                              q.status === 'published'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {q.status === 'published' ? `🟢 ${t('quizModule.statusPublished')}` : `📝 ${t('quizModule.statusReady')}`}
                          </span>
                          <span className="text-slate-500">
                            👥 {q.participationsCount}
                          </span>
                        </div>
                        <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 line-clamp-1">
                          {q.title}
                        </h4>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenQuiz(q.id, 'quiz_play')}
                          className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold cursor-pointer"
                        >
                          ▶️ {t('quizModule.openQuizBtn')}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenQuiz(q.id, 'quiz_results')}
                          className="px-2 py-1 rounded-lg bg-white border border-slate-200 text-blue-700 text-[11px] font-bold cursor-pointer"
                        >
                          📊 {q.participationsCount}
                        </button>
                        {q.status === 'published' && (
                          <button
                            type="button"
                            onClick={() => setShareModalQuiz(q)}
                            className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold cursor-pointer"
                          >
                            🔗
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={async () => {
                            const headers = await getAuthHeaders();
                            await fetch(`/api/quizzes/${q.id}`, { method: 'DELETE', headers });
                            setQuizzes((prev) => prev.filter((item) => item.id !== q.id));
                            showNotice('success', t('quizModule.quizDeleted'));
                          }}
                          className="px-2 py-1 rounded-lg bg-rose-50 text-rose-700 text-[11px] font-bold ml-auto cursor-pointer"
                        >
                          🗑️
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )
            )}

            {/* Tab 2: Saved Study Guides */}
            {hubSavedTab === 'guide' && (
              studyGuides.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-500">
                  {t('quizModule.emptyGuides')}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {studyGuides.map((g, idx) => (
                    <div
                      key={g.id || `guide-${idx}`}
                      className="p-3 rounded-xl border border-slate-200 hover:border-indigo-300 bg-slate-50/50 flex flex-col justify-between gap-2.5"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[10px] font-bold text-indigo-700">
                          <span>📖 {t('quizModule.chaptersCount', { count: g.chapters.length })}</span>
                          <span className="text-slate-400">
                            {new Date(g.createdAt).toLocaleDateString(dateLocale)}
                          </span>
                        </div>
                        <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 line-clamp-1">
                          {g.title}
                        </h4>
                      </div>
                      <div className="flex items-center justify-between gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveGuide(g);
                            setGuideTab('summary');
                            if (g.sourceDocumentId) setActiveSourceDocId(g.sourceDocumentId);
                            setActivePillar('guide');
                            setSubView('guide_viewer');
                          }}
                          className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold cursor-pointer"
                        >
                          📖 {t('quizModule.openBtn')}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const headers = await getAuthHeaders();
                            await fetch(`/api/learning/guides/${g.id}`, {
                              method: 'DELETE',
                              headers,
                            });
                            setStudyGuides((prev) => prev.filter((item) => item.id !== g.id));
                            showNotice('success', t('quizModule.guideDeleted'));
                          }}
                          className="px-2 py-1 rounded-lg bg-rose-50 text-rose-700 text-[11px] font-bold cursor-pointer"
                        >
                          🗑️
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )
            )}

            {/* Tab 3: Saved Flashcard Decks */}
            {hubSavedTab === 'flashcards' && (
              flashcardDecks.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-500">
                  {t('quizModule.emptyDecks')}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {flashcardDecks.map((d, idx) => {
                    const pct =
                      d.cardCount > 0 ? Math.round((d.masteredCount / d.cardCount) * 100) : 0;
                    return (
                      <div
                        key={d.id || `deck-${idx}`}
                        className="p-3 rounded-xl border border-slate-200 hover:border-emerald-300 bg-slate-50/50 flex flex-col justify-between gap-2.5"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[10px] font-bold text-emerald-700">
                            <span>🧠 {t('quizModule.cardsCount', { count: d.cardCount })}</span>
                            <span>{t('quizModule.masteredPct', { pct })}</span>
                          </div>
                          <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 line-clamp-1">
                            {d.title}
                          </h4>
                        </div>
                        <div className="flex items-center justify-between gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenExistingDeck(d.id)}
                            className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer"
                          >
                            🧠 {t('quizModule.studyBtn')}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const headers = await getAuthHeaders();
                              await fetch(`/api/learning/decks/${d.id}`, {
                                method: 'DELETE',
                                headers,
                              });
                              setFlashcardDecks((prev) => prev.filter((item) => item.id !== d.id));
                              showNotice('success', t('quizModule.deckDeleted'));
                            }}
                            className="px-2 py-1 rounded-lg bg-rose-50 text-rose-700 text-[11px] font-bold cursor-pointer"
                          >
                            🗑️
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )
            )}
          </div>
        </div>
      )}

      {/* ====================================================================
          COMPACT CREATION VIEW (TOOLS SELECTOR + SOURCE + CUSTOM COUNTS)
         ==================================================================== */}
      {subView === 'create' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
              {t('quizModule.createHeader')}
            </h2>
            <button
              type="button"
              onClick={() => setSubView('list')}
              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
            >
              ⬅️ {t('quizModule.backBtn')}
            </button>
          </div>

          {/* Compact 4-Column Tool Selector */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <button
              type="button"
              onClick={() => setCreateTarget('explain')}
              className={`p-2.5 rounded-xl border text-center cursor-pointer transition-all ${
                createTarget === 'explain'
                  ? 'border-violet-600 bg-violet-50 text-violet-950 font-extrabold'
                  : 'border-slate-200 bg-slate-50 text-slate-700 font-bold'
              }`}
            >
              <div className="text-xs sm:text-sm">🗣️ {t('quizModule.targetExplain')}</div>
            </button>
            <button
              type="button"
              onClick={() => setCreateTarget('guide')}
              className={`p-2.5 rounded-xl border text-center cursor-pointer transition-all ${
                createTarget === 'guide'
                  ? 'border-indigo-600 bg-indigo-50 text-indigo-950 font-extrabold'
                  : 'border-slate-200 bg-slate-50 text-slate-700 font-bold'
              }`}
            >
              <div className="text-xs sm:text-sm">📖 {t('quizModule.targetGuide')}</div>
            </button>
            <button
              type="button"
              onClick={() => setCreateTarget('quiz')}
              className={`p-2.5 rounded-xl border text-center cursor-pointer transition-all ${
                createTarget === 'quiz'
                  ? 'border-blue-600 bg-blue-50 text-blue-950 font-extrabold'
                  : 'border-slate-200 bg-slate-50 text-slate-700 font-bold'
              }`}
            >
              <div className="text-xs sm:text-sm">📋 {t('quizModule.targetQuiz')}</div>
            </button>
            <button
              type="button"
              onClick={() => setCreateTarget('flashcards')}
              className={`p-2.5 rounded-xl border text-center cursor-pointer transition-all ${
                createTarget === 'flashcards'
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-950 font-extrabold'
                  : 'border-slate-200 bg-slate-50 text-slate-700 font-bold'
              }`}
            >
              <div className="text-xs sm:text-sm">🧠 {t('quizModule.targetCards')}</div>
            </button>
          </div>

          {/* Compact 2-Column Document Source Selection */}
          <div className="grid grid-cols-2 gap-2.5">
            <div
              onClick={() => fileInputRef.current?.click()}
              className="border border-dashed border-blue-300 hover:border-blue-500 bg-blue-50/30 rounded-xl p-3 text-center cursor-pointer"
            >
              <div className="text-lg">💻</div>
              <div className="text-xs font-extrabold text-slate-900">{t('quizModule.importFileTitle')}</div>
              <div className="text-[10px] text-slate-500">PDF, DOCX, PPTX, TXT</div>
            </div>

            <div
              onClick={handleOpenMyDocumentsModal}
              className="border border-indigo-200 hover:border-indigo-500 bg-indigo-50/30 rounded-xl p-3 text-center cursor-pointer"
            >
              <div className="text-lg">📂</div>
              <div className="text-xs font-extrabold text-slate-900">{t('quizModule.myDocsBtn')}</div>
              <div className="text-[10px] text-slate-500">
                {t('quizModule.myDocsAvailable', { count: myDocuments.length })}
              </div>
            </div>
          </div>

          {activeSourceDoc && (
            <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between text-xs font-bold text-emerald-950">
              <span className="truncate">
                ✅ {t('quizModule.sourceSummary', { filename: activeSourceDoc.originalFilename, pages: activeSourceDoc.pageCount || 1 })}
              </span>
              <button
                type="button"
                onClick={() => setShowManualTextArea((v) => !v)}
                className="text-[11px] text-blue-700 underline ml-2 shrink-0 cursor-pointer"
              >
                {showManualTextArea ? t('quizModule.hideText') : t('quizModule.showText')}
              </button>
            </div>
          )}

          {(showManualTextArea || (!selectedFile && !activeSourceDoc)) && (
            <textarea
              rows={4}
              value={extractedText}
              onChange={(e) => {
                const val = e.target.value;
                setExtractedText(val);
                setActiveSourceDocId(null);
                const secs = parseDocumentIntoSections(val);
                setDetectedSections(secs);
                setSelectedSectionIndices(secs.map((s) => s.index));
              }}
              placeholder={t('quizModule.pasteTextPlaceholder')}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs focus:outline-none focus:border-blue-500"
            />
          )}

          {isExtracting && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
              <div className="flex justify-between text-[11px] font-bold text-slate-700">
                <span>⏳ {extractionStatus}</span>
                <span>{extractionProgress}%</span>
              </div>
              <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                <div
                  className="h-full bg-blue-600 transition-all"
                  style={{ width: `${extractionProgress}%` }}
                />
              </div>
            </div>
          )}

          {/* Compact Parameters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">{t('quizModule.titleLabel')}</label>
              <input
                type="text"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder={t('quizModule.titlePlaceholder')}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">{t('quizModule.languageLabel')}</label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as QuizLanguage)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
              >
                <option value="auto">{t('quizModule.langAuto')}</option>
                <option value="fr">{t('quizModule.langFr')}</option>
                <option value="en">{t('quizModule.langEn')}</option>
              </select>
            </div>
          </div>

          {/* Section Checkboxes */}
          {detectedSections.length > 1 && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-700">
                <span>
                  📑 {t('quizModule.sectionsCount', { selected: selectedSectionIndices.length, total: detectedSections.length })}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedSectionIndices(
                      selectedSectionIndices.length === detectedSections.length
                        ? [detectedSections[0].index]
                        : detectedSections.map((s) => s.index)
                    )
                  }
                  className="text-blue-600 hover:underline cursor-pointer"
                >
                  {selectedSectionIndices.length === detectedSections.length
                    ? t('quizModule.firstSectionOnly')
                    : t('quizModule.selectAll')}
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-28 overflow-y-auto">
                {detectedSections.map((sec, secIdx) => {
                  const secIndex = typeof sec.index === 'number' ? sec.index : secIdx;
                  const checked = selectedSectionIndices.includes(secIndex);
                  return (
                    <label
                      key={`sec-${secIndex}-${secIdx}`}
                      className="flex items-center gap-1.5 text-[11px] text-slate-700 bg-white px-2.5 py-1.5 rounded-lg border border-slate-200 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedSectionIndices((prev) => [...prev, secIndex]);
                          } else if (selectedSectionIndices.length > 1) {
                            setSelectedSectionIndices((prev) =>
                              prev.filter((idx) => idx !== secIndex)
                            );
                          }
                        }}
                      />
                      <span className="truncate font-semibold">
                        {sec.reference} — {sec.heading}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {/* Specific Options for EXPLAIN DOCUMENT (French Level Selection) */}
          {createTarget === 'explain' && (
            <div className="space-y-2.5 p-3 rounded-xl bg-violet-50/50 border border-violet-200">
              <div className="text-xs font-extrabold text-violet-950">
                🗣️ {t('quizModule.explainLevelPrompt')}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {(
                  [
                    {
                      id: 'very_easy' as FrenchExplanationLevel,
                      title: `🟢 ${t('quizModule.lvlVeryEasyTitle')}`,
                      desc: t('quizModule.lvlVeryEasyDesc'),
                    },
                    {
                      id: 'easy' as FrenchExplanationLevel,
                      title: `🔵 ${t('quizModule.lvlEasyTitle')}`,
                      desc: t('quizModule.lvlEasyDesc'),
                    },
                    {
                      id: 'pedagogical' as FrenchExplanationLevel,
                      title: `🟣 ${t('quizModule.lvlPedagogicalTitle')}`,
                      desc: t('quizModule.lvlPedagogicalDesc'),
                    },
                    {
                      id: 'formal' as FrenchExplanationLevel,
                      title: `🟡 ${t('quizModule.lvlFormalTitle')}`,
                      desc: t('quizModule.lvlFormalDesc'),
                    },
                  ]
                ).map((lvl) => (
                  <button
                    key={lvl.id}
                    type="button"
                    onClick={() => setExplainLevel(lvl.id)}
                    className={`p-2.5 rounded-xl border text-left cursor-pointer transition-all ${
                      normalizeFrenchExplanationLevel(explainLevel) === lvl.id
                        ? 'border-violet-600 bg-white shadow-2xs'
                        : 'border-slate-200 bg-slate-50/70 hover:bg-white'
                    }`}
                  >
                    <div className="text-xs font-extrabold text-slate-900">{lvl.title}</div>
                    <div className="text-[10px] text-slate-500 mt-0.5">{lvl.desc}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Specific Options for Flashcards (WITH CUSTOM NUMBER INPUT) */}
          {createTarget === 'flashcards' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-3 rounded-xl bg-emerald-50/50 border border-emerald-200">
              <div className="space-y-1.5">
                <label className="block text-[11px] font-bold text-slate-700">
                  {t('quizModule.cardCountLabel')}
                </label>
                <select
                  value={isCustomCardCount ? 'custom' : String(cardCountMode)}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === 'custom') {
                      setIsCustomCardCount(true);
                      if (cardCountMode === 'auto') setCardCountMode(25);
                    } else {
                      setIsCustomCardCount(false);
                      setCardCountMode(val === 'auto' ? 'auto' : Number(val));
                    }
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                >
                  <option value="auto">{t('quizModule.autoOption')}</option>
                  <option value="5">{t('quizModule.cardsOption', { count: 5 })}</option>
                  <option value="10">{t('quizModule.cardsOption', { count: 10 })}</option>
                  <option value="15">{t('quizModule.cardsOption', { count: 15 })}</option>
                  <option value="20">{t('quizModule.cardsOption', { count: 20 })}</option>
                  <option value="custom">🔢 {t('quizModule.customNumberOption')}</option>
                </select>
                {isCustomCardCount && (
                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="number"
                      min={1}
                      max={500}
                      value={typeof cardCountMode === 'number' ? cardCountMode : 25}
                      onChange={(e) =>
                        setCardCountMode(Math.max(1, Math.min(500, Number(e.target.value) || 1)))
                      }
                      placeholder={t('quizModule.customCardsPlaceholder')}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-emerald-500 bg-white text-xs font-extrabold text-emerald-950"
                    />
                    <span className="text-[11px] font-bold text-emerald-800 shrink-0">{t('quizModule.cardsUnit')}</span>
                  </div>
                )}
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  {t('quizModule.difficultyLabel')}
                </label>
                <select
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value as QuizDifficulty)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                >
                  <option value="easy">{t('quizModule.diffEasy')}</option>
                  <option value="medium">{t('quizModule.diffMedium')}</option>
                  <option value="hard">{t('quizModule.diffHard')}</option>
                </select>
              </div>
            </div>
          )}

          {/* Specific Options for Quiz: Custom Question Count + Clear User Choice for Answer Mode */}
          {createTarget === 'quiz' && (
            <div className="space-y-3 p-3 rounded-xl bg-blue-50/40 border border-blue-200">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-bold text-slate-700">
                    {t('quizModule.questionCountLabel')}
                  </label>
                  <select
                    value={isCustomQuestionCount ? 'custom' : String(questionCount)}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === 'custom') {
                        setIsCustomQuestionCount(true);
                      } else {
                        setIsCustomQuestionCount(false);
                        setQuestionCount(Number(val));
                      }
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                  >
                    <option value="5">{t('quizModule.questionsOption', { count: 5 })}</option>
                    <option value="10">{t('quizModule.questionsOption', { count: 10 })}</option>
                    <option value="15">{t('quizModule.questionsOption', { count: 15 })}</option>
                    <option value="20">{t('quizModule.questionsOption', { count: 20 })}</option>
                    <option value="custom">🔢 {t('quizModule.customNumberOption')}</option>
                  </select>
                  {isCustomQuestionCount && (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={1}
                        max={500}
                        value={questionCount}
                        onChange={(e) =>
                          setQuestionCount(Math.max(1, Math.min(500, Number(e.target.value) || 1)))
                        }
                        placeholder={t('quizModule.customQuestionsPlaceholder')}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-blue-500 bg-white text-xs font-extrabold text-blue-950"
                      />
                      <span className="text-[10px] font-bold text-blue-800 shrink-0">{t('quizModule.questionsUnitShort')}</span>
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    {t('quizModule.difficultyLabel')}
                  </label>
                  <select
                    value={difficulty}
                    onChange={(e) => setDifficulty(e.target.value as QuizDifficulty)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                  >
                    <option value="easy">{t('quizModule.diffEasy')}</option>
                    <option value="medium">{t('quizModule.diffMedium')}</option>
                    <option value="hard">{t('quizModule.diffHard')}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">{t('quizModule.formatLabel')}</label>
                  <select
                    value={questionTypeMode}
                    onChange={(e) => setQuestionTypeMode(e.target.value as QuizQuestionTypeMode)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                  >
                    <option value="mixed">{t('quizModule.fmtMixed')}</option>
                    <option value="mcq">{t('quizModule.fmtMcq')}</option>
                    <option value="mcq_multiple">{t('quizModule.fmtMcqMulti')}</option>
                    <option value="true_false">{t('quizModule.fmtTrueFalse')}</option>
                    <option value="short_answer">{t('quizModule.fmtShortAnswer')}</option>
                  </select>
                </div>
              </div>

              {/* Choix du mode de réponse par l'utilisateur (Lance directement le Quiz sans passer par quiz_editor) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <label
                  onClick={() => setAnswerMode('evaluation')}
                  className={`p-2.5 rounded-xl border cursor-pointer flex items-center gap-2 ${
                    answerMode === 'evaluation'
                      ? 'border-blue-600 bg-white font-extrabold text-blue-950'
                      : 'border-slate-200 bg-slate-50 text-slate-700'
                  }`}
                >
                  <input
                    type="radio"
                    checked={answerMode === 'evaluation'}
                    onChange={() => setAnswerMode('evaluation')}
                  />
                  <span className="text-xs">🎯 {t('quizModule.modeSelfCheck')}</span>
                </label>

                <label
                  onClick={() => setAnswerMode('demonstration')}
                  className={`p-2.5 rounded-xl border cursor-pointer flex items-center gap-2 ${
                    answerMode === 'demonstration'
                      ? 'border-amber-500 bg-white font-extrabold text-amber-950'
                      : 'border-slate-200 bg-slate-50 text-slate-700'
                  }`}
                >
                  <input
                    type="radio"
                    checked={answerMode === 'demonstration'}
                    onChange={() => setAnswerMode('demonstration')}
                  />
                  <span className="text-xs">🤖 {t('quizModule.modeAutoCheck')}</span>
                </label>
              </div>
            </div>
          )}

          {/* Generate Button */}
          <div className="flex justify-end">
            {createTarget === 'explain' && (
              <button
                type="button"
                disabled={isExtracting || isGenerating}
                onClick={() => handleExplainDocument(explainLevel)}
                className="px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white font-extrabold text-xs cursor-pointer"
              >
                {isGenerating ? `⚙️ ${t('quizModule.rewritingBtn')}` : `🗣️ ${t('quizModule.generateExplainBtn')}`}
              </button>
            )}
            {createTarget === 'guide' && (
              <button
                type="button"
                disabled={isExtracting || isGenerating}
                onClick={() => handleGenerateStudyGuide()}
                className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-extrabold text-xs cursor-pointer"
              >
                {isGenerating ? `⚙️ ${t('quizModule.generatingBtn')}` : `📖 ${t('quizModule.generateGuideBtn')}`}
              </button>
            )}
            {createTarget === 'flashcards' && (
              <button
                type="button"
                disabled={isExtracting || isGenerating}
                onClick={() => handleGenerateFlashcardDeck()}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-extrabold text-xs cursor-pointer"
              >
                {isGenerating ? `⚙️ ${t('quizModule.generatingBtn')}` : `🧠 ${t('quizModule.generateCardsBtn')}`}
              </button>
            )}
            {createTarget === 'quiz' && (
              <button
                type="button"
                disabled={isExtracting || isGenerating}
                onClick={() => handleGenerateQuiz()}
                className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-extrabold text-xs cursor-pointer"
              >
                {isGenerating ? `⚙️ ${t('quizModule.generatingBtn')}` : `📋 ${t('quizModule.generateQuizBtn')}`}
              </button>
            )}
          </div>
        </div>
      )}

      {/* ====================================================================
          NEW VIEW: EXPLIQUER & RECRÉER LE DOCUMENT PAR NIVEAU DE FRANÇAIS
         ==================================================================== */}
      {subView === 'explain_doc' && explainedDoc && (
        <div className="max-w-3xl mx-auto bg-white border border-slate-200 rounded-3xl p-4 sm:p-6 shadow-2xs space-y-4">
          {/* Top Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setSubView('list')}
                className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold text-sm flex items-center justify-center shrink-0 cursor-pointer"
              >
                ‹
              </button>
              <div className="min-w-0">
                <h2 className="text-sm sm:text-lg font-extrabold text-slate-900 truncate">
                  🗣️ {explainedDoc.title}
                </h2>
                <p className="text-[11px] font-bold text-violet-700">
                  {t('quizModule.explainMeta', { level: explainedDoc.levelLabel, count: explainedDoc.sections.length })}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                disabled={isExportingExplainedDoc}
                onClick={() => handleExportExplainedDocPdf(explainedDoc)}
                className="px-2.5 py-1.5 rounded-xl bg-violet-50 hover:bg-violet-100 text-violet-900 border border-violet-200 text-[11px] font-extrabold cursor-pointer"
              >
                📕 {t('quizModule.pdfBtn')}
              </button>
              <button
                type="button"
                disabled={isExportingExplainedDoc}
                onClick={() => handleExportExplainedDocx(explainedDoc)}
                className="px-2.5 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-900 border border-blue-200 text-[11px] font-extrabold cursor-pointer"
              >
                📘 {t('quizModule.wordDocxBtn')}
              </button>
              <button
                type="button"
                onClick={() => {
                  const fullTxt = [
                    explainedDoc.title,
                    explainedDoc.simpleOverview,
                    ...explainedDoc.sections.map(
                      (s) =>
                        `${s.index + 1}. ${s.explainedHeading} (${s.reference})\n${s.whatItMeansInSimpleWords}\n${s.rewrittenParagraphs.join('\n')}`
                    ),
                  ].join('\n\n');
                  navigator.clipboard?.writeText(fullTxt);
                  setCopiedExplainText(true);
                  setTimeout(() => setCopiedExplainText(false), 2000);
                }}
                className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
              >
                {copiedExplainText ? `✅ ${t('quizModule.copiedBtn')}` : `📋 ${t('quizModule.copyBtn')}`}
              </button>
            </div>
          </div>

          {/* Real Progress Indicator & Thematic Domain Badge */}
          {explainProgressStatus && (
            <div className="px-3.5 py-2 rounded-xl bg-indigo-50 border border-indigo-200 flex items-center gap-2 text-xs font-bold text-indigo-900">
              <span className="inline-block animate-spin">⏳</span>
              <span>{explainProgressStatus}</span>
            </div>
          )}

          {explainedDoc.knowledgeGraph && (
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
              <span className="px-2.5 py-1 rounded-full bg-violet-100 text-violet-900">
                🏷️ {t('quizModule.domainBadge', { domain: explainedDoc.knowledgeGraph.thematicDomain })}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-900">
                🎓 {t('quizModule.learnerLevelBadge', {
                  level:
                    explainedDoc.learnerLevel === 'beginner'
                      ? t('quizModule.learnerBeginner')
                      : explainedDoc.learnerLevel === 'advanced'
                      ? t('quizModule.learnerAdvanced')
                      : t('quizModule.learnerIntermediate'),
                })}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-blue-50 text-blue-800 border border-blue-200">
                📚 {t('quizModule.verifiedSourcesBadge', {
                  count: explainedDoc.knowledgeGraph.nineBlocksGlobal.deepeningBeyondDocument.verifiedExternalSources.length,
                })}
              </span>
            </div>
          )}

          {/* Level Selector Buttons (Switch Level Instantly) */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-extrabold text-slate-600">
              {t('quizModule.chooseLevelHint')}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(
                [
                  { id: 'very_easy' as FrenchExplanationLevel, label: `🟢 ${t('quizModule.lvlShortVeryEasy')}` },
                  { id: 'easy' as FrenchExplanationLevel, label: `🔵 ${t('quizModule.lvlShortEasy')}` },
                  { id: 'pedagogical' as FrenchExplanationLevel, label: `🟣 ${t('quizModule.lvlShortPedagogical')}` },
                  { id: 'formal' as FrenchExplanationLevel, label: `🟡 ${t('quizModule.lvlShortFormal')}` },
                ]
              ).map((lvl) => (
                <button
                  key={lvl.id}
                  type="button"
                  onClick={() => handleExplainDocument(lvl.id)}
                  className={`py-2 px-2.5 rounded-xl border text-xs font-extrabold cursor-pointer transition-all ${
                    normalizeFrenchExplanationLevel(explainLevel) === lvl.id
                      ? 'bg-violet-600 text-white border-violet-600 shadow-2xs'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-violet-50'
                  }`}
                >
                  {lvl.label}
                </button>
              ))}
            </div>
          </div>

          {/* 6 Interactive Learner Quick-Action Buttons */}
          {explainedDoc.knowledgeGraph && (
            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-slate-800">
                  🧭 {t('quizModule.interactiveHeader')}
                </span>
                <select
                  value={interactiveTargetConcept}
                  onChange={(e) => setInteractiveTargetConcept(e.target.value)}
                  className="px-2.5 py-1 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800 max-w-xs"
                >
                  {explainedDoc.knowledgeGraph.essentialConcepts.map((c, idx) => (
                    <option key={`ec-opt-${idx}`} value={c.concept}>
                      {t('quizModule.notionOption', { concept: c.concept, ref: c.reference })}
                    </option>
                  ))}
                  {explainedDoc.knowledgeGraph.technicalTerms.map((termItem, idx) => (
                    <option key={`tt-opt-${idx}`} value={termItem.term}>
                      {t('quizModule.termOption', { term: termItem.term, ref: termItem.reference })}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { cmd: 'simplify_more' as InteractiveLearnerCommandType, label: `🟢 ${t('quizModule.cmdSimplify')}` },
                    { cmd: 'give_example' as InteractiveLearnerCommandType, label: `💡 ${t('quizModule.cmdExample')}` },
                    { cmd: 'deepen_notion' as InteractiveLearnerCommandType, label: `🌐 ${t('quizModule.cmdDeepen')}` },
                    { cmd: 'explain_term' as InteractiveLearnerCommandType, label: `📘 ${t('quizModule.cmdExplainTerm')}` },
                    { cmd: 'make_comparison' as InteractiveLearnerCommandType, label: `⚖️ ${t('quizModule.cmdCompare')}` },
                    { cmd: 'check_understanding' as InteractiveLearnerCommandType, label: `❓ ${t('quizModule.cmdCheck')}` },
                  ]
                ).map((btn) => (
                  <button
                    key={btn.cmd}
                    type="button"
                    onClick={() => handleRunInteractiveLearnerCommand(btn.cmd)}
                    className="px-2.5 py-1.5 rounded-xl bg-white hover:bg-violet-50 border border-slate-200 hover:border-violet-300 text-slate-800 text-[11px] font-extrabold cursor-pointer transition-all shadow-2xs"
                  >
                    {btn.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* General Explanation Box */}
          <div className="p-3.5 rounded-2xl bg-violet-50/70 border border-violet-200 space-y-1">
            <div className="text-xs font-extrabold text-violet-950">
              💡 {t('quizModule.simpleOverviewTitle')}
            </div>
            <p className="text-xs sm:text-sm text-slate-800 leading-relaxed">
              {explainedDoc.simpleOverview}
            </p>
          </div>

          {/* 5 Pedagogical Navigation Tabs */}
          <div className="flex items-center gap-1.5 flex-wrap border-b border-slate-100 pb-2">
            <button
              type="button"
              onClick={() => setExplainTab('document')}
              className={`px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer ${
                explainTab === 'document'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              📄 {t('quizModule.tabExplainedChapters', { count: explainedDoc.sections.length })}
            </button>
            <button
              type="button"
              onClick={() => setExplainTab('nine_blocks')}
              className={`px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer ${
                explainTab === 'nine_blocks'
                  ? 'bg-violet-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              🎓 {t('quizModule.tabNineBlocks')}
            </button>
            <button
              type="button"
              onClick={() => setExplainTab('deepening')}
              className={`px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer ${
                explainTab === 'deepening'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              🌐 {t('quizModule.tabDeepening', {
                count: explainedDoc.knowledgeGraph?.nineBlocksGlobal.deepeningBeyondDocument.verifiedExternalSources.length || 0,
              })}
            </button>
            <button
              type="button"
              onClick={() => setExplainTab('glossary')}
              className={`px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer ${
                explainTab === 'glossary'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              📘 {t('quizModule.tabTechTerms', { count: explainedDoc.glossary.length })}
            </button>
            {interactiveTurns.length > 0 && (
              <button
                type="button"
                onClick={() => setExplainTab('interactive')}
                className={`px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer ${
                  explainTab === 'interactive'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                }`}
              >
                🧭 {t('quizModule.tabGuidedAnswers', { count: interactiveTurns.length })}
              </button>
            )}
          </div>

          {/* TAB 1: CHAPITRES EXPLIQUÉS PAS À PAS */}
          {explainTab === 'document' && (
            <div className="space-y-3 max-h-[560px] overflow-y-auto pr-1">
              {explainedDoc.sections.map((sec, idx) => (
                <div
                  key={`exp-sec-${idx}`}
                  className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs sm:text-sm font-extrabold text-slate-900">
                      {idx + 1}. {sec.explainedHeading}
                    </h3>
                    <span className="px-2 py-0.5 rounded-lg bg-white border border-slate-200 text-[10px] font-bold text-slate-600 shrink-0">
                      {sec.reference}
                    </span>
                  </div>

                  <div className="p-2.5 rounded-xl bg-emerald-50/80 border border-emerald-200 text-xs font-bold text-emerald-950">
                    {sec.whatItMeansInSimpleWords}
                  </div>

                  <div className="space-y-1.5 text-xs sm:text-sm text-slate-800 leading-relaxed">
                    {sec.rewrittenParagraphs.map((p, pIdx) => (
                      <p key={`p-${idx}-${pIdx}`}>{p}</p>
                    ))}
                  </div>

                  {sec.rewrittenBullets.length > 0 && (
                    <div className="pt-1">
                      <div className="text-[11px] font-extrabold text-violet-900 mb-1">
                        📌 {t('quizModule.chapterKeyPoints')}
                      </div>
                      <ul className="pl-4 list-disc text-xs text-slate-700 space-y-1">
                        {sec.rewrittenBullets.map((kt, kIdx) => (
                          <li key={`kt-${idx}-${kIdx}`}>{kt}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Exemple concret & Analogie du chapitre */}
                  {(sec.concreteExample || sec.analogy) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                      {sec.concreteExample && (
                        <div className="p-2.5 rounded-xl bg-blue-50/70 border border-blue-200 text-[11px] text-blue-950">
                          <span className="font-extrabold">💡 {t('quizModule.concreteExampleLabel')} </span>
                          {sec.concreteExample}
                        </div>
                      )}
                      {sec.analogy && (
                        <div className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-200 text-[11px] text-amber-950">
                          <span className="font-extrabold">🔄 {t('quizModule.analogyLabel')} </span>
                          {sec.analogy}
                        </div>
                      )}
                    </div>
                  )}

                  {sec.commonMistake && (
                    <div className="p-2.5 rounded-xl bg-rose-50/70 border border-rose-200 text-[11px] text-rose-950">
                      <span className="font-extrabold">⚠️ {t('quizModule.commonMistakeLabel')} </span>
                      {sec.commonMistake}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* TAB 2: LES 9 BLOCS PÉDAGOGIQUES COMPLETS */}
          {explainTab === 'nine_blocks' && explainedDoc.knowledgeGraph && (
            <div className="space-y-3.5 max-h-[560px] overflow-y-auto pr-1">
              {/* Prérequis & Objectifs */}
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                <h4 className="text-xs font-extrabold text-slate-900">
                  🎯 {t('quizModule.objectivesPrereqsTitle')}
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <div className="p-2.5 rounded-xl bg-white border border-slate-200 space-y-1">
                    <div className="font-extrabold text-violet-900">{t('quizModule.objectivesTitle')}</div>
                    <ul className="pl-4 list-disc text-slate-700 space-y-1">
                      {explainedDoc.knowledgeGraph.pedagogicalObjectives.map((obj, i) => (
                        <li key={i}>{obj}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white border border-slate-200 space-y-1">
                    <div className="font-extrabold text-indigo-900">{t('quizModule.prereqsTitle')}</div>
                    <ul className="pl-4 list-disc text-slate-700 space-y-1">
                      {explainedDoc.knowledgeGraph.prerequisites.map((pr, i) => (
                        <li key={i}>{pr}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>

              {/* Bloc 1 & 2 : Explication simple + Raisonnement étape par étape */}
              <div className="p-3.5 rounded-2xl bg-emerald-50/60 border border-emerald-200 space-y-2">
                <h4 className="text-xs font-extrabold text-emerald-950">
                  1️⃣ 2️⃣ {t('quizModule.blocks12Title')}
                </h4>
                <p className="text-xs text-slate-800 leading-relaxed">
                  {explainedDoc.knowledgeGraph.nineBlocksGlobal.simpleExplanation}
                </p>
                <div className="space-y-1 pt-1">
                  {explainedDoc.knowledgeGraph.nineBlocksGlobal.detailedStepByStep.map((st, i) => (
                    <div
                      key={i}
                      className="p-2 rounded-xl bg-white border border-emerald-100 text-xs text-slate-800"
                    >
                      {st}
                    </div>
                  ))}
                </div>
              </div>

              {/* Bloc 4 & 5 : Exemples concrets du quotidien & Analogies parlantes */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-2xl bg-blue-50/60 border border-blue-200 space-y-2">
                  <h4 className="text-xs font-extrabold text-blue-950">
                    4️⃣ {t('quizModule.block4Title')}
                  </h4>
                  <ul className="pl-4 list-disc text-xs text-slate-800 space-y-1.5">
                    {explainedDoc.knowledgeGraph.nineBlocksGlobal.concreteDailyExamples.map((ex, i) => (
                      <li key={i}>{ex}</li>
                    ))}
                  </ul>
                </div>

                <div className="p-3.5 rounded-2xl bg-amber-50/60 border border-amber-200 space-y-2">
                  <h4 className="text-xs font-extrabold text-amber-950">
                    5️⃣ {t('quizModule.block5Title')}
                  </h4>
                  <ul className="pl-4 list-disc text-xs text-slate-800 space-y-1.5">
                    {explainedDoc.knowledgeGraph.nineBlocksGlobal.speakingAnalogies.map((an, i) => (
                      <li key={i}>{an}</li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Bloc 7 & 8 : Points essentiels & Erreurs fréquentes */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-2xl bg-violet-50/60 border border-violet-200 space-y-2">
                  <h4 className="text-xs font-extrabold text-violet-950">
                    7️⃣ {t('quizModule.block7Title')}
                  </h4>
                  <ul className="pl-4 list-disc text-xs text-slate-800 space-y-1.5">
                    {explainedDoc.knowledgeGraph.nineBlocksGlobal.essentialTakeaways.map((pt, i) => (
                      <li key={i}>{pt}</li>
                    ))}
                  </ul>
                </div>

                <div className="p-3.5 rounded-2xl bg-rose-50/60 border border-rose-200 space-y-2">
                  <h4 className="text-xs font-extrabold text-rose-950">
                    8️⃣ {t('quizModule.block8Title')}
                  </h4>
                  <div className="space-y-2 text-xs">
                    {explainedDoc.knowledgeGraph.nineBlocksGlobal.commonMistakesAndConfusions.map(
                      (cm, i) => (
                        <div key={i} className="p-2 rounded-xl bg-white border border-rose-100 space-y-1">
                          <div className="font-bold text-rose-800">❌ {cm.mistake}</div>
                          <div className="text-emerald-900 font-semibold">✅ {cm.correction}</div>
                        </div>
                      )
                    )}
                  </div>
                </div>
              </div>

              {/* Bloc 9 : Vérification de compréhension (Questions d'auto-évaluation) */}
              <div className="p-3.5 rounded-2xl bg-slate-900 text-white space-y-2.5">
                <h4 className="text-xs font-extrabold text-amber-300">
                  9️⃣ {t('quizModule.block9Title')}
                </h4>
                <div className="space-y-2">
                  {explainedDoc.knowledgeGraph.nineBlocksGlobal.comprehensionCheckQuestions.map(
                    (chk) => (
                      <div
                        key={chk.id}
                        className="p-3 rounded-xl bg-slate-800 border border-slate-700 space-y-2 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-extrabold text-white">❓ {chk.question}</span>
                          <span className="text-[10px] px-2 py-0.5 rounded-md bg-slate-700 text-slate-300 shrink-0">
                            {chk.reference}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setRevealedSelfCheckIds((prev) => ({
                                ...prev,
                                [chk.id]: !prev[chk.id],
                              }))
                            }
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer"
                          >
                            {revealedSelfCheckIds[chk.id]
                              ? t('quizModule.hideAnswerKey')
                              : `👁️ ${t('quizModule.showExpectedAnswer')}`}
                          </button>
                          <span className="text-[11px] text-slate-300">
                            💡 {t('quizModule.hintPrefix', { hint: chk.hint })}
                          </span>
                        </div>
                        {revealedSelfCheckIds[chk.id] && (
                          <div className="p-2.5 rounded-lg bg-emerald-950/90 border border-emerald-600 text-emerald-100 text-xs">
                            ✅ <span className="font-bold">{t('quizModule.answerKeyLabel')}</span> {chk.modelAnswer}
                          </div>
                        )}
                      </div>
                    )
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: APPROFONDISSEMENT AU-DELÀ DU DOCUMENT, RELATIONS & SOURCES VÉRIFIÉES */}
          {explainTab === 'deepening' && explainedDoc.knowledgeGraph && (
            <div className="space-y-4 max-h-[560px] overflow-y-auto pr-1">
              {/* Distinction stricte : Ce que dit le document vs Approfondissement */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                  <div className="text-xs font-extrabold text-slate-900">
                    📄 {t('quizModule.fromDocTitle')}
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed">
                    {explainedDoc.knowledgeGraph.nineBlocksGlobal.deepeningBeyondDocument.whatDocumentSays}
                  </p>
                </div>

                <div className="p-3.5 rounded-2xl bg-indigo-50/70 border border-indigo-200 space-y-1.5">
                  <div className="text-xs font-extrabold text-indigo-950">
                    🌐 {t('quizModule.deepeningTitle')}
                  </div>
                  <ul className="pl-4 list-disc text-xs text-indigo-950 space-y-1">
                    {explainedDoc.knowledgeGraph.nineBlocksGlobal.deepeningBeyondDocument.pedagogicalDeepening.map(
                      (dp, i) => (
                        <li key={i}>{dp}</li>
                      )
                    )}
                  </ul>
                </div>
              </div>

              {/* Tableaux décodés s'il y en a */}
              {explainedDoc.knowledgeGraph.decodedTables.length > 0 && (
                <div className="p-3.5 rounded-2xl bg-emerald-50/60 border border-emerald-200 space-y-2">
                  <div className="text-xs font-extrabold text-emerald-950">
                    📊 {t('quizModule.decodedTablesTitle', { count: explainedDoc.knowledgeGraph.decodedTables.length })}
                  </div>
                  {explainedDoc.knowledgeGraph.decodedTables.map((tb) => (
                    <div
                      key={`tb-${tb.tableIndex}`}
                      className="p-2.5 rounded-xl bg-white border border-emerald-200 text-xs space-y-1"
                    >
                      <div className="font-bold text-slate-900">
                        {t('quizModule.tableItemTitle', { num: tb.tableIndex, ref: tb.reference, meaning: tb.pedagogicalMeaning })}
                      </div>
                      <ul className="pl-4 list-disc text-[11px] text-slate-700 space-y-0.5">
                        {tb.interpretedRows.slice(0, 4).map((r, rIdx) => (
                          <li key={rIdx}>{r}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              )}

              {/* Graphe de relations entre les notions du document */}
              {explainedDoc.knowledgeGraph.conceptRelations.length > 0 && (
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                  <div className="text-xs font-extrabold text-slate-900">
                    🔗 {t('quizModule.relationsTitle')}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {explainedDoc.knowledgeGraph.conceptRelations.map((rel) => (
                      <div
                        key={rel.id}
                        className="p-2.5 rounded-xl bg-white border border-slate-200 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-1 font-extrabold text-violet-900">
                          <span className="truncate">{rel.sourceConcept}</span>
                          <span className="px-2 py-0.5 rounded-full bg-violet-100 text-violet-800 text-[10px] shrink-0">
                            {rel.relationType}
                          </span>
                        </div>
                        <div className="text-[11px] font-bold text-slate-800">
                          ➜ {rel.targetConcept}
                        </div>
                        <p className="text-[11px] text-slate-600">{rel.explanation}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Sources documentaires et académiques vérifiées */}
              <div className="space-y-2">
                <div className="text-xs font-extrabold text-slate-900">
                  📚 {t('quizModule.sourcesTitle')}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {explainedDoc.knowledgeGraph.nineBlocksGlobal.deepeningBeyondDocument.verifiedExternalSources.map(
                    (src) => (
                      <div
                        key={src.id}
                        className="p-3 rounded-2xl bg-white border border-slate-200 shadow-2xs space-y-1.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-800 font-extrabold text-[10px]">
                            ✅ {src.trustBadge}
                          </span>
                          <span className="text-[10px] text-slate-500">{src.date}</span>
                        </div>
                        <div className="font-extrabold text-slate-900">{src.title}</div>
                        <div className="text-[11px] font-semibold text-slate-500">
                          {src.organizationOrAuthor}
                        </div>
                        <p className="text-[11px] text-slate-700 leading-relaxed">{src.excerpt}</p>
                        <div className="p-2 rounded-xl bg-emerald-50 text-emerald-950 text-[11px] font-semibold">
                          💡 {src.simplifiedSynthesis}
                        </div>
                        {src.url && src.url.startsWith('http') && (
                          <a
                            href={src.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-block text-[11px] font-bold text-blue-600 hover:underline pt-0.5"
                          >
                            🔗 {t('quizModule.consultOriginalSource')}
                          </a>
                        )}
                      </div>
                    )
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: GLOSSAIRE DES TERMES TECHNIQUES & MOTS DIFFICILES */}
          {explainTab === 'glossary' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[480px] overflow-y-auto pr-1">
              {explainedDoc.glossary.length === 0 ? (
                <div className="col-span-2 p-4 text-center text-xs text-slate-500">
                  {t('quizModule.noComplexTerms')}
                </div>
              ) : (
                explainedDoc.glossary.map((item, idx) => (
                  <div
                    key={`term-${idx}`}
                    className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-violet-950 text-sm">
                        📘 « {item.complexTerm} »
                      </span>
                      <span className="px-2 py-0.5 rounded-lg bg-white border border-slate-200 text-[10px] font-bold text-slate-600">
                        {item.contextReference}
                      </span>
                    </div>
                    <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-950 font-bold text-xs">
                      ➜ {item.simpleMeaning}
                    </div>
                    {item.concreteExample && (
                      <p className="text-[11px] text-slate-700">
                        <span className="font-bold">💡 {t('quizModule.exampleLabel')}</span> {item.concreteExample}
                      </p>
                    )}
                    {item.analogy && (
                      <p className="text-[11px] text-amber-900">
                        <span className="font-bold">🔄 {t('quizModule.analogyLabel')}</span> {item.analogy}
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 5: ACCOMPAGNEMENT INTERACTIF DE L'APPRENANT */}
          {explainTab === 'interactive' && (
            <div className="space-y-3 max-h-[520px] overflow-y-auto pr-1">
              {interactiveTurns.map((turn) => (
                <div
                  key={turn.id}
                  className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2.5 py-1 rounded-xl bg-violet-600 text-white font-extrabold">
                      🧭 {turn.userPromptLabel}
                    </span>
                    <span className="text-[10px] text-slate-500">{turn.createdAt}</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white border border-slate-200 text-slate-700">
                    <span className="font-extrabold text-slate-900">📄 {t('quizModule.whatDocSaysLabel')} </span>
                    {turn.whatDocumentSays}
                  </div>
                  <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 font-semibold whitespace-pre-line">
                    <span className="font-extrabold">💡 {t('quizModule.adaptedExpLabel')} </span>
                    {turn.simplifiedExplanation}
                  </div>
                  {turn.concreteExampleOrAnalogy && (
                    <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 whitespace-pre-line">
                      <span className="font-extrabold">🔄 {t('quizModule.exampleAnalogyLabel')} </span>
                      {turn.concreteExampleOrAnalogy}
                    </div>
                  )}
                  {turn.deepeningContent && (
                    <div className="p-2.5 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-950 whitespace-pre-line">
                      <span className="font-extrabold">🌐 {t('quizModule.deepeningLabel')} </span>
                      {turn.deepeningContent}
                    </div>
                  )}
                  {turn.followUpQuestions && turn.followUpQuestions.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      <div className="font-extrabold text-slate-900">
                        ❓ {t('quizModule.checkUnderstandingLabel')}
                      </div>
                      {turn.followUpQuestions.map((fq) => (
                        <div
                          key={fq.id}
                          className="p-2.5 rounded-xl bg-white border border-slate-200 space-y-1"
                        >
                          <div className="font-bold text-slate-900">{fq.question}</div>
                          <div className="text-emerald-800 font-semibold">
                            ✅ {t('quizModule.answerKeyLabel')} {fq.modelAnswer}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Bottom Action Bar */}
          <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => handleGenerateQuiz()}
              className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold cursor-pointer"
            >
              📋 {t('quizModule.testWithQuizBtn')}
            </button>
            <button
              type="button"
              onClick={() => handleGenerateFlashcardDeck()}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
            >
              🧠 {t('quizModule.createCardsBtn')}
            </button>
          </div>
        </div>
      )}

      {/* ====================================================================
          STUDY GUIDE VIEWER (INSPIRED BY SCREENSHOT 2 — CLEAN & FOCUSED)
         ==================================================================== */}
      {subView === 'guide_viewer' && activeGuide && (
        <div className="max-w-3xl mx-auto bg-white border border-slate-200 rounded-3xl p-5 sm:p-7 shadow-2xs space-y-5">
          {/* Top Header like Screenshot 2 */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setSubView('list')}
                className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold text-sm flex items-center justify-center shrink-0 cursor-pointer"
              >
                ‹
              </button>
              {isEditingGuide ? (
                <input
                  type="text"
                  value={activeGuide.title}
                  onChange={(e) => setActiveGuide({ ...activeGuide, title: e.target.value })}
                  className="text-base sm:text-xl font-extrabold text-slate-900 border-b border-indigo-500 focus:outline-none w-full"
                />
              ) : (
                <h2 className="text-base sm:text-xl font-extrabold text-slate-900 truncate">
                  {activeGuide.title}
                </h2>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {isEditingGuide ? (
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={handleSaveStudyGuideEdits}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-extrabold cursor-pointer"
                >
                  💾
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsEditingGuide(true)}
                  className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                  title={t('quizModule.editTitle')}
                >
                  ✏️
                </button>
              )}

              {/* Télécharger le résumé (PDF / Word .docx) */}
              <div className="relative">
                <button
                  type="button"
                  disabled={isDownloadingSummary}
                  onClick={() => setShowDownloadSummaryMenu((v) => !v)}
                  className="px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-xs font-extrabold cursor-pointer"
                >
                  {isDownloadingSummary ? '⏳' : `📥 ${t('quizModule.downloadDropdown')}`}
                </button>
                {showDownloadSummaryMenu && (
                  <div className="absolute right-0 mt-1.5 w-52 rounded-2xl bg-white border border-slate-200 shadow-xl p-1.5 z-30 space-y-1">
                    <button
                      type="button"
                      onClick={() => handleExportStudyGuidePdf(activeGuide)}
                      className="w-full text-left px-3 py-2 rounded-xl hover:bg-indigo-50 text-xs font-bold text-slate-800 flex items-center justify-between cursor-pointer"
                    >
                      <span>📕 {t('quizModule.formatPdf')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportStudyGuideDocx(activeGuide)}
                      className="w-full text-left px-3 py-2 rounded-xl hover:bg-blue-50 text-xs font-bold text-slate-800 flex items-center justify-between cursor-pointer"
                    >
                      <span>📘 {t('quizModule.formatDocx')}</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Compact Pill Tabs like Screenshot 2 ("Résumé" + Optional Details) */}
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setGuideTab('summary')}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer transition-all ${
                  guideTab === 'summary'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {t('quizModule.tabSummary')}
              </button>
              <button
                type="button"
                onClick={() => setGuideTab('chapters')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-all ${
                  guideTab === 'chapters'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {t('quizModule.tabChapters', { count: activeGuide.chapters.length })}
              </button>
              <button
                type="button"
                onClick={() => setGuideTab('details')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-all ${
                  guideTab === 'details'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {t('quizModule.tabDetails')}
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(
                  `${activeGuide.title}\n\n${activeGuide.presentation}\n\n${activeGuide.executiveSummary}\n\n${activeGuide.keyMemorizationPoints.map((p) => `• ${p}`).join('\n')}`
                );
                setCopiedGuideSection('all');
                setTimeout(() => setCopiedGuideSection(null), 2000);
              }}
              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-bold text-slate-700 cursor-pointer"
            >
              {copiedGuideSection === 'all' ? `✅ ${t('quizModule.copiedBtn')}` : `📋 ${t('quizModule.copyBtn')}`}
            </button>
          </div>

          {/* TAB 1: RÉSUMÉ (Structured Bullet Study Path like Screenshot 2) */}
          {guideTab === 'summary' && (
            <div className="space-y-4">
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                {t('quizModule.studyPathHeading', { title: activeGuide.title.replace(/^Guide d'étude\s*[—:]\s*/i, '') })}
              </h3>

              {isEditingGuide ? (
                <textarea
                  rows={5}
                  value={activeGuide.executiveSummary}
                  onChange={(e) =>
                    setActiveGuide({ ...activeGuide, executiveSummary: e.target.value })
                  }
                  className="w-full p-3 rounded-xl border border-slate-300 text-xs sm:text-sm"
                />
              ) : (
                <ul className="space-y-3 text-xs sm:text-sm text-slate-800 leading-relaxed pl-4 list-disc">
                  <li>
                    <span className="font-extrabold text-slate-900">{t('quizModule.mainThreadLabel')} </span>
                    {activeGuide.presentation} {activeGuide.executiveSummary}
                  </li>

                  {activeGuide.chapters.length > 0 && (
                    <li>
                      <span className="font-extrabold text-slate-900">
                        {t('quizModule.knowledgeBlocksLabel')}{' '}
                      </span>
                      {activeGuide.chapters
                        .slice(0, 4)
                        .map((ch, idx) => `(${idx + 1}) ${ch.heading} : ${ch.summary}`)
                        .join(' ; ')}
                    </li>
                  )}

                  {activeGuide.numbersAndDates.length > 0 && (
                    <li>
                      <span className="font-extrabold text-slate-900">
                        {t('quizModule.keyNumbersDatesLabel')}{' '}
                      </span>
                      {activeGuide.numbersAndDates
                        .slice(0, 6)
                        .map((nd) => `${nd.value} (${nd.context})`)
                        .join(' • ')}
                    </li>
                  )}

                  {activeGuide.keyMemorizationPoints.map((pt, idx) => (
                    <li key={`mem-${idx}`}>{pt}</li>
                  ))}

                  {activeGuide.finalSynthesis && (
                    <li>
                      <span className="font-extrabold text-slate-900">
                        {t('quizModule.finalReviewLabel')}{' '}
                      </span>
                      {activeGuide.finalSynthesis}
                    </li>
                  )}
                </ul>
              )}
            </div>
          )}

          {/* TAB 2: CHAPITRES */}
          {guideTab === 'chapters' && (
            <div className="space-y-3">
              {activeGuide.chapters.map((ch, idx) => (
                <div
                  key={ch.id || `ch-${idx}`}
                  className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5"
                >
                  <div className="flex items-center justify-between text-xs font-extrabold text-indigo-900">
                    <span>
                      {idx + 1}. {ch.heading}
                    </span>
                    <span className="text-[11px] text-slate-500">{ch.sectionReference}</span>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">{ch.summary}</p>
                  {ch.keyPoints && ch.keyPoints.length > 0 && (
                    <ul className="pl-4 list-disc text-xs text-slate-600 space-y-1">
                      {ch.keyPoints.map((kp, kIdx) => (
                        <li key={kIdx}>{kp}</li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* TAB 3: REPÈRES & DÉFINITIONS */}
          {guideTab === 'details' && (
            <div className="space-y-4">
              {activeGuide.definitions.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-extrabold text-slate-700 uppercase">
                    📘 {t('quizModule.keyDefsHeading', { count: activeGuide.definitions.length })}
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {activeGuide.definitions.map((d, idx) => (
                      <div
                        key={idx}
                        className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-0.5"
                      >
                        <div className="font-extrabold text-slate-900">« {d.term} »</div>
                        <div className="text-slate-700">{d.definition}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {activeGuide.numbersAndDates.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-extrabold text-slate-700 uppercase">
                    🔢 {t('quizModule.numbersDatesHeading', { count: activeGuide.numbersAndDates.length })}
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {activeGuide.numbersAndDates.map((nd, idx) => (
                      <div
                        key={idx}
                        className="p-3 rounded-xl bg-amber-50/60 border border-amber-200 text-xs space-y-0.5"
                      >
                        <div className="font-extrabold text-amber-900">{nd.value}</div>
                        <div className="text-slate-700">{nd.context}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Bottom Action Bar */}
          <div className="pt-3 border-t border-slate-200 flex items-center gap-2.5">
            <button
              type="button"
              disabled={isGenerating}
              onClick={() =>
                handleGenerateQuiz({
                  sourceDocumentId: activeGuide.sourceDocumentId,
                  baseTitle: activeGuide.title,
                })
              }
              className="px-3.5 py-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-900 text-xs font-extrabold shrink-0 cursor-pointer"
            >
              📋 {t('quizModule.createQuizFromGuideBtn')}
            </button>
            <button
              type="button"
              disabled={isGenerating}
              onClick={() =>
                handleGenerateFlashcardDeck({
                  sourceDocumentId: activeGuide.sourceDocumentId,
                  studyGuideId: activeGuide.id,
                  baseTitle: activeGuide.title,
                })
              }
              className="flex-1 py-2.5 px-4 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-extrabold text-center shadow-xs cursor-pointer"
            >
              🧠 {t('quizModule.createCardFromGuideBtn')}
            </button>
            <button
              type="button"
              onClick={() => {
                if (activeGuide.sourceDocumentId) {
                  setActiveSourceDocId(activeGuide.sourceDocumentId);
                }
                setSubView('qa_chat');
              }}
              className="px-3 py-2.5 rounded-2xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs font-extrabold shrink-0 cursor-pointer"
              title={t('quizModule.askQuestionTooltip')}
            >
              💬 {t('quizModule.questionBtn')}
            </button>
          </div>
        </div>
      )}

      {/* ====================================================================
          NEW TOOL: POSER SES PROPRES QUESTIONS SUR LE DOCUMENT (100% AUTONOME)
         ==================================================================== */}
      {subView === 'qa_chat' && (
        <div className="max-w-3xl mx-auto bg-white border border-slate-200 rounded-3xl p-4 sm:p-6 shadow-2xs space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                💬 {t('quizModule.qaTitle')}
              </h2>
              <p className="text-xs text-slate-500">
                {t('quizModule.qaSubtitle')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSubView('list')}
              className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
            >
              ⬅️ {t('quizModule.backBtn')}
            </button>
          </div>

          {/* Suggested Questions from the Document */}
          {suggestedQaQuestions.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {suggestedQaQuestions.map((sq, idx) => (
                <button
                  key={`sq-${idx}`}
                  type="button"
                  onClick={() => handleAskDocumentQuestion(sq)}
                  className="px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-blue-50 hover:text-blue-800 text-slate-700 text-[11px] font-semibold cursor-pointer transition-colors text-left"
                >
                  💡 {sq}
                </button>
              ))}
            </div>
          )}

          {/* Question Input Box */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAskDocumentQuestion();
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={qaQuestionInput}
              onChange={(e) => setQaQuestionInput(e.target.value)}
              placeholder={t('quizModule.qaPlaceholder')}
              className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs sm:text-sm focus:outline-none focus:border-blue-600"
            />
            <button
              type="submit"
              disabled={isAskingQa || !qaQuestionInput.trim()}
              className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-extrabold shrink-0 cursor-pointer"
            >
              {isAskingQa ? '⏳' : t('quizModule.sendBtn')}
            </button>
          </form>

          {/* Answers List */}
          {qaHistory.length === 0 ? (
            <div className="p-6 rounded-2xl bg-slate-50 border border-slate-200/80 text-center text-xs text-slate-500">
              {t('quizModule.qaEmptyHint')}
            </div>
          ) : (
            <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
              {qaHistory.map((item, idx) => (
                <div
                  key={`qa-${idx}`}
                  className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-blue-900">
                      ❓ {item.question}
                    </span>
                    <span className="px-2 py-0.5 rounded-lg bg-white border border-slate-200 text-[10px] font-bold text-slate-600 shrink-0">
                      📄 {item.sourceReference}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl bg-emerald-50/80 border border-emerald-200 text-xs sm:text-sm text-emerald-950 font-semibold leading-relaxed">
                    ✅ <span className="font-bold">{t('quizModule.whatDocSaysLabel')}</span> {item.directAnswer}
                  </div>
                  {item.pedagogicalExplanation && (
                    <div className="p-2.5 rounded-xl bg-violet-50 border border-violet-200 text-xs text-violet-950">
                      💡 <span className="font-bold">{t('quizModule.simplifiedExpLabel')}</span>{' '}
                      {item.pedagogicalExplanation}
                    </div>
                  )}
                  {item.concreteExampleOrAnalogy && (
                    <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950">
                      🔄 <span className="font-bold">{t('quizModule.analogyExampleLabel')}</span>{' '}
                      {item.concreteExampleOrAnalogy}
                    </div>
                  )}
                  {item.supportingPoints.length > 0 && (
                    <ul className="pl-4 list-disc text-xs text-slate-700 space-y-1">
                      {item.supportingPoints.map((pt, pIdx) => (
                        <li key={pIdx}>{pt}</li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ====================================================================
          INTERACTIVE FLASHCARD STUDY EXPERIENCE (COMPACT & CLEAN)
         ==================================================================== */}
      {subView === 'deck_study' && activeDeck && (
        <div className="max-w-2xl mx-auto space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm sm:text-base font-extrabold text-slate-900 truncate">
              🧠 {activeDeck.title}
            </h2>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleExportFlashcardsPdf(activeDeck, deckCards)}
                className="px-2.5 py-1.5 rounded-xl bg-emerald-50 text-emerald-800 text-[11px] font-bold cursor-pointer"
              >
                🖨️ {t('quizModule.pdfBtn')}
              </button>
              <button
                type="button"
                onClick={() => setSubView('list')}
                className="px-2.5 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-[11px] font-bold cursor-pointer"
              >
                ⬅️ {t('quizModule.backBtn')}
              </button>
            </div>
          </div>

          {!isDeckCompleted && studyQueue[currentCardIdx] ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs font-bold text-slate-500 px-1">
                <span>
                  {t('quizModule.cardProgress', { current: currentCardIdx + 1, total: studyQueue.length })}
                </span>
                <span>📄 {studyQueue[currentCardIdx].sourceReference}</span>
              </div>

              <div
                onClick={() => setIsCardFlipped((f) => !f)}
                className={`min-h-[220px] rounded-2xl p-6 border-2 shadow-2xs flex flex-col justify-between cursor-pointer transition-all select-none ${
                  isCardFlipped
                    ? 'bg-emerald-50 border-emerald-400 text-slate-900'
                    : 'bg-white border-slate-200 hover:border-blue-400 text-slate-900'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] font-extrabold">
                  <span
                    className={`px-2.5 py-0.5 rounded-full ${
                      isCardFlipped
                        ? 'bg-emerald-600 text-white'
                        : 'bg-blue-50 text-blue-700'
                    }`}
                  >
                    {isCardFlipped ? `✨ ${t('quizModule.cardAnswerBadge')}` : `❓ ${t('quizModule.cardQuestionBadge')}`}
                  </span>
                  <span className="text-slate-400">🔄 {t('quizModule.tapToFlip')}</span>
                </div>

                <div className="my-auto py-4 text-center">
                  {!isCardFlipped ? (
                    <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
                      {studyQueue[currentCardIdx].frontPrompt}
                    </h3>
                  ) : (
                    <p className="text-sm sm:text-base font-bold text-emerald-950 whitespace-pre-line">
                      {studyQueue[currentCardIdx].backAnswer}
                    </p>
                  )}
                </div>

                <div className="text-center text-[11px] text-slate-400">
                  {isCardFlipped ? t('quizModule.rateMasteryHint') : ''}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={currentCardIdx === 0}
                  onClick={() => {
                    setIsCardFlipped(false);
                    setCurrentCardIdx((i) => Math.max(0, i - 1));
                  }}
                  className="px-3 py-2 rounded-xl bg-slate-100 disabled:opacity-40 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  ⬅️
                </button>

                <div className="flex items-center gap-2 flex-1 justify-center">
                  <button
                    type="button"
                    onClick={() => handleRateCurrentFlashcard('learning')}
                    className="flex-1 max-w-[150px] py-2.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 font-extrabold text-xs cursor-pointer"
                  >
                    🔁 {t('quizModule.reviewAgainBtn')}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRateCurrentFlashcard('mastered')}
                    className="flex-1 max-w-[150px] py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs cursor-pointer"
                  >
                    ✅ {t('quizModule.masteredBtn')}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setIsCardFlipped((f) => !f)}
                  className="px-3 py-2 rounded-xl bg-blue-50 text-xs font-bold text-blue-700 cursor-pointer"
                >
                  🔄
                </button>
              </div>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-4">
              <div className="text-4xl">🎉</div>
              <h3 className="text-lg font-extrabold text-slate-900">{t('quizModule.deckCompletedTitle')}</h3>
              <div className="flex flex-wrap justify-center gap-2">
                {deckCards.some((c) => c.masteryStatus !== 'mastered') && (
                  <button
                    type="button"
                    onClick={() => openDeckStudySession(activeDeck, deckCards, true)}
                    className="px-4 py-2 rounded-xl bg-amber-500 text-white text-xs font-extrabold cursor-pointer"
                  >
                    🔁 {t('quizModule.reviewUnmasteredBtn')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openDeckStudySession(activeDeck, deckCards, false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-800 text-xs font-extrabold cursor-pointer"
                >
                  🔄 {t('quizModule.restartBtn')}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ====================================================================
          IN-APP QUIZ PLAYER (USER CLICKS ANSWERS OR AUTO MODE + GREEN/RED BANDS + LOUD DISTINCT SOUNDS)
         ==================================================================== */}
      {subView === 'quiz_play' && activeQuiz && (
        <div className="max-w-2xl mx-auto space-y-4">
          {/* Compact Top Bar with Mode Toggle, Sound Toggle & Direct Publish/Share (No quiz_editor) */}
          <div className="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-2xs flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm sm:text-base font-extrabold text-slate-900 truncate">
              {activeQuiz.title}
            </h2>
            <div className="flex items-center gap-1.5 flex-wrap">
              {/* Toggle: User clicks answers vs Auto-generated answers display */}
              <button
                type="button"
                onClick={() =>
                  setPlayAnswerMode((m) => (m === 'interactive' ? 'auto' : 'interactive'))
                }
                className={`px-2.5 py-1 rounded-xl text-[11px] font-extrabold border cursor-pointer transition-all ${
                  playAnswerMode === 'interactive'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-amber-100 text-amber-900 border-amber-300'
                }`}
              >
                {playAnswerMode === 'interactive'
                  ? `🎯 ${t('quizModule.modeSelfShort')}`
                  : `🤖 ${t('quizModule.modeAutoShort')}`}
              </button>
              <button
                type="button"
                onClick={() => setQuizSoundEnabled((s) => !s)}
                className="px-2 py-1 rounded-xl bg-slate-100 text-slate-700 text-[11px] font-bold cursor-pointer"
                title={t('quizModule.toggleSoundTitle')}
              >
                {quizSoundEnabled ? `🔊 ${t('quizModule.soundOn')}` : `🔇 ${t('quizModule.soundOff')}`}
              </button>
              {activeQuiz.status === 'published' ? (
                <button
                  type="button"
                  onClick={() => setShareModalQuiz(activeQuiz)}
                  className="px-2.5 py-1 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[11px] font-extrabold cursor-pointer"
                >
                  🔗 {t('quizModule.shareBtn')}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isPublishing}
                  onClick={handlePublishQuiz}
                  className="px-2.5 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-75 text-white text-[11px] font-extrabold cursor-pointer inline-flex items-center gap-1"
                >
                  {isPublishing ? (
                    <>
                      <span className="inline-block animate-spin">⏳</span>
                      <span>{t('quizModule.publishingBtn')}</span>
                    </>
                  ) : (
                    <span>🚀 {t('quizModule.publishBtn')}</span>
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => setSubView('list')}
                className="px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-slate-200 text-[11px] font-bold text-slate-700 cursor-pointer"
              >
                ⬅️
              </button>
            </div>
          </div>

          {!playCompletedResult && questions[playIndex] ? (
            (() => {
              const q = questions[playIndex];
              const ans = playAnswers[q.id];
              const isAutoMode = playAnswerMode === 'auto';
              const hasUserAnswered = Boolean(
                ans?.selectedOptionId ||
                  (ans?.selectedOptionIds && ans.selectedOptionIds.length > 0) ||
                  (ans?.submittedText || '').trim()
              );

              return (
                <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-2xs space-y-4">
                  <div className="flex items-center justify-between text-xs font-extrabold text-slate-500">
                    <span>
                      {t('quizModule.questionProgress', { current: playIndex + 1, total: questions.length })}
                    </span>
                    <span>📄 {q.sourceReference}</span>
                  </div>

                  <h3 className="text-sm sm:text-lg font-extrabold text-slate-900 leading-snug">
                    {q.prompt}
                  </h3>

                  {/* Hint Button */}
                  {q.hint && (
                    <div>
                      <button
                        type="button"
                        onClick={() =>
                          setPlayHintsRevealed((prev) => ({ ...prev, [q.id]: !prev[q.id] }))
                        }
                        className="px-3 py-1 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-bold cursor-pointer"
                      >
                        💡 {playHintsRevealed[q.id] ? t('quizModule.hideHint') : t('quizModule.needHint')}
                      </button>
                      {playHintsRevealed[q.id] && (
                        <div className="mt-1.5 p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950">
                          💡 {q.hint}
                        </div>
                      )}
                    </div>
                  )}

                  {q.questionType === 'short_answer' ? (
                    <div className="space-y-2">
                      <input
                        type="text"
                        value={ans?.submittedText || ''}
                        onChange={(e) =>
                          setPlayAnswers((prev) => ({
                            ...prev,
                            [q.id]: { submittedText: e.target.value },
                          }))
                        }
                        placeholder={t('quizModule.yourAnswerPlaceholder')}
                        className="w-full px-3.5 py-2.5 rounded-xl border-2 border-slate-300 text-xs sm:text-sm font-semibold"
                      />
                      {(isAutoMode || hasUserAnswered) && (
                        <div className="p-2.5 rounded-xl bg-emerald-600 text-white text-xs font-extrabold">
                          ✅ {t('quizModule.rightAnswerPrefix', { answer: q.correctAnswerText })}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {q.options.map((opt, idx) => {
                        const isMulti = q.questionType === 'mcq_multiple';
                        const isSelected = isMulti
                          ? (ans?.selectedOptionIds || []).includes(opt.id)
                          : ans?.selectedOptionId === opt.id;
                        const isRightOption = Boolean(opt.isCorrect);

                        // In interactive mode: show green band with ✅ if user clicked right, red band with ❌ if user clicked wrong
                        const showAsGreenBand =
                          (isAutoMode && isRightOption) || (isSelected && isRightOption);
                        const showAsRedBand = !isAutoMode && isSelected && !isRightOption;
                        const showCorrectionOutline =
                          !isAutoMode && hasUserAnswered && !isSelected && isRightOption;

                        return (
                          <button
                            key={opt.id || `opt-${idx}`}
                            type="button"
                            onClick={() => {
                              if (isMulti) {
                                const cur = playAnswers[q.id]?.selectedOptionIds || [];
                                const next = cur.includes(opt.id)
                                  ? cur.filter((id) => id !== opt.id)
                                  : [...cur, opt.id];
                                setPlayAnswers((prev) => ({
                                  ...prev,
                                  [q.id]: { selectedOptionIds: next },
                                }));
                                if (quizSoundEnabled) {
                                  playQuizAnswerSound(Boolean(opt.isCorrect));
                                }
                              } else {
                                setPlayAnswers((prev) => ({
                                  ...prev,
                                  [q.id]: { selectedOptionId: opt.id },
                                }));
                                if (quizSoundEnabled) {
                                  playQuizAnswerSound(Boolean(opt.isCorrect));
                                }
                              }
                            }}
                            className={`w-full text-left p-3.5 rounded-2xl border-2 flex items-center justify-between gap-2.5 transition-all cursor-pointer ${
                              showAsGreenBand
                                ? 'bg-emerald-600 border-emerald-600 text-white font-extrabold shadow-xs'
                                : showAsRedBand
                                ? 'bg-rose-600 border-rose-600 text-white font-extrabold shadow-xs'
                                : showCorrectionOutline
                                ? 'bg-emerald-50 border-emerald-500 text-emerald-950 font-extrabold'
                                : 'border-slate-200 hover:border-blue-300 bg-slate-50/60 text-slate-800 font-semibold'
                            }`}
                          >
                            <span className="text-xs sm:text-sm">
                              {String.fromCharCode(65 + idx)}. {opt.optionText}
                            </span>

                            {showAsGreenBand && (
                              <span className="px-2 py-0.5 rounded-lg bg-white/20 text-white text-[11px] font-extrabold shrink-0">
                                ✅ {t('quizModule.rightAnswerBadge')}
                              </span>
                            )}
                            {showAsRedBand && (
                              <span className="px-2 py-0.5 rounded-lg bg-white/20 text-white text-[11px] font-extrabold shrink-0">
                                ❌ {t('quizModule.wrongAnswerBadge')}
                              </span>
                            )}
                            {showCorrectionOutline && (
                              <span className="px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-800 text-[11px] font-extrabold shrink-0">
                                ✅ {t('quizModule.rightAnswerBadge')}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Show explanation & full pedagogical remediation after user clicks an answer (or if Auto mode is chosen) */}
                  {(isAutoMode || hasUserAnswered) &&
                    (() => {
                      const selectedOpt = q.options.find((o) => o.id === ans?.selectedOptionId);
                      const isWrongChoice =
                        !isAutoMode &&
                        hasUserAnswered &&
                        q.questionType !== 'short_answer' &&
                        selectedOpt &&
                        !selectedOpt.isCorrect;

                      if (isWrongChoice) {
                        const remediation = buildQuizWrongAnswerRemediation({
                          questionPrompt: q.prompt,
                          chosenAnswerText: selectedOpt.optionText,
                          correctAnswerText: q.correctAnswerText,
                          explanationText: q.explanation,
                          sourceReference: q.sourceReference,
                          sourceExcerpt: q.sourceExcerpt,
                          rawDocumentText: extractedText,
                        });
                        return (
                          <div className="p-3.5 rounded-2xl bg-rose-50/80 border border-rose-200 space-y-2 text-xs">
                            <div className="font-extrabold text-rose-900">
                              🎓 {t('quizModule.remediationTitle')}
                            </div>
                            <p className="text-rose-950">{remediation.whyChosenIsWrong}</p>
                            <div className="p-2 rounded-xl bg-emerald-50 border border-emerald-200 font-bold text-emerald-950">
                              ✅ {remediation.correctAnswerReminder}
                            </div>
                            <p className="text-slate-800">{remediation.conceptSimplifiedExplanation}</p>
                            <div className="p-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-950">
                              🔄 <span className="font-bold">{t('quizModule.analogyToRemember')}</span>{' '}
                              {remediation.concreteAnalogy}
                            </div>
                          </div>
                        );
                      }

                      return q.explanation ? (
                        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700">
                          📖 <span className="font-bold">{t('quizModule.explanationWithRef', { ref: q.sourceReference })}</span>{' '}
                          {q.explanation}
                        </div>
                      ) : null;
                    })()}

                  <div className="flex items-center justify-between pt-1">
                    <button
                      type="button"
                      disabled={playIndex === 0}
                      onClick={() => setPlayIndex((i) => Math.max(0, i - 1))}
                      className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-xs font-bold text-slate-700 cursor-pointer"
                    >
                      ⬅️ {t('quizModule.prevBtn')}
                    </button>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setPlayAnswers((prev) => {
                            const copy = { ...prev };
                            delete copy[q.id];
                            return copy;
                          });
                          if (playIndex < questions.length - 1) {
                            setPlayIndex((i) => i + 1);
                          } else {
                            finishInAppQuizPlay();
                          }
                        }}
                        className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-600 cursor-pointer"
                      >
                        ⏭️ {t('quizModule.skipBtn')}
                      </button>

                      {playIndex < questions.length - 1 ? (
                        <button
                          type="button"
                          onClick={() => setPlayIndex((i) => i + 1)}
                          className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold cursor-pointer"
                        >
                          {t('quizModule.nextBtn')} ➡️
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={finishInAppQuizPlay}
                          className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
                        >
                          ✅ {t('quizModule.finishBtn')}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })()
          ) : (
            playCompletedResult && (
              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-2xs">
                <div className="text-center space-y-1">
                  <div className="text-3xl">🏆</div>
                  <h3 className="text-xl font-extrabold text-slate-900">
                    {t('quizModule.scoreHeading', {
                      score: playCompletedResult.score,
                      total: playCompletedResult.totalQuestions,
                      pct: playCompletedResult.percentage,
                    })}
                  </h3>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
                    <div className="text-[10px] font-bold text-emerald-700">✅ {t('quizModule.statCorrect')}</div>
                    <div className="text-base font-extrabold text-emerald-900">
                      {playCompletedResult.correctCount}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200">
                    <div className="text-[10px] font-bold text-rose-700">❌ {t('quizModule.statWrong')}</div>
                    <div className="text-base font-extrabold text-rose-900">
                      {playCompletedResult.wrongCount}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200">
                    <div className="text-[10px] font-bold text-amber-800">⏭️ {t('quizModule.statSkipped')}</div>
                    <div className="text-base font-extrabold text-amber-900">
                      {playCompletedResult.skippedCount}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPlayReviewMode((v) => !v)}
                    className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-extrabold cursor-pointer"
                  >
                    🔍 {playReviewMode ? t('quizModule.hideCorrection') : t('quizModule.showCorrection')}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadInAppCertificatePdf}
                    className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-extrabold cursor-pointer"
                  >
                    🎓 {t('quizModule.certificatePdfBtn')}
                  </button>
                  <button
                    type="button"
                    onClick={() => startInAppQuizPlay(questions, playAnswerMode)}
                    className="px-4 py-2 rounded-xl bg-slate-100 text-slate-800 text-xs font-extrabold cursor-pointer"
                  >
                    🔄 {t('quizModule.restartBtn')}
                  </button>
                </div>

                {playReviewMode && (
                  <div className="space-y-2 pt-2">
                    {playCompletedResult.corrections.map((c, idx) => (
                      <div
                        key={c.questionId || `corr-${idx}`}
                        className={`p-3 rounded-xl border text-xs space-y-1 ${
                          c.isCorrect
                            ? 'bg-emerald-50 border-emerald-300'
                            : 'bg-rose-50 border-rose-300'
                        }`}
                      >
                        <div className="flex justify-between font-extrabold">
                          <span>
                            {idx + 1}. {c.prompt}
                          </span>
                          <span>{c.isCorrect ? '✅' : '❌'}</span>
                        </div>
                        <div>
                          {t('quizModule.yourChoiceLabel')} <span className="font-bold">{c.userAnswerText}</span>
                        </div>
                        {!c.isCorrect && (
                          <div className="text-emerald-800 font-bold">
                            ✅ {t('quizModule.rightAnswerPrefix', { answer: c.correctAnswerText })}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )
          )}
        </div>
      )}

      {/* ====================================================================
          QUIZ EDITOR VIEW (CLICK ANY OPTION TO SET CORRECT/WRONG ANSWER)
         ==================================================================== */}
      {subView === 'quiz_editor' && activeQuiz && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-1 min-w-[200px]">
              <button
                type="button"
                onClick={() => setSubView('list')}
                className="px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
              >
                ⬅️
              </button>
              <input
                type="text"
                value={activeQuiz.title}
                onChange={(e) => setActiveQuiz({ ...activeQuiz, title: e.target.value })}
                className="flex-1 text-sm sm:text-base font-extrabold text-slate-900 border-b border-transparent focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <select
                value={activeQuiz.answerMode || 'evaluation'}
                onChange={(e) =>
                  setActiveQuiz({
                    ...activeQuiz,
                    answerMode: e.target.value as QuizAnswerMode,
                  })
                }
                className="px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-bold"
              >
                <option value="evaluation">🎯 {t('quizModule.editorModeEval')}</option>
                <option value="demonstration">🤖 {t('quizModule.editorModeDemo')}</option>
              </select>
              <button
                type="button"
                onClick={() => startInAppQuizPlay(questions)}
                className="px-3 py-1.5 rounded-xl bg-indigo-50 text-indigo-800 text-xs font-extrabold cursor-pointer"
              >
                ▶️ {t('quizModule.testBtn')}
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={handleSaveQuizChanges}
                className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-800 text-xs font-bold cursor-pointer"
              >
                {isSaving ? '⏳' : `💾 ${t('quizModule.saveBtn')}`}
              </button>
              <button
                type="button"
                disabled={isPublishing}
                onClick={handlePublishQuiz}
                className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-75 text-white text-xs font-extrabold cursor-pointer inline-flex items-center gap-1"
              >
                {isPublishing ? (
                  <>
                    <span className="inline-block animate-spin">⏳</span>
                    <span>{t('quizModule.publishingBtn')}</span>
                  </>
                ) : (
                  <span>🚀 {t('quizModule.publishBtn')}</span>
                )}
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {questions.map((q, qIdx) => (
              <div
                key={q.id || `q-${qIdx}`}
                className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 text-xs font-extrabold">
                    Q{qIdx + 1} • {q.sourceReference || t('quizModule.docFallback')}
                  </span>
                  <button
                    type="button"
                    disabled={regeneratingQuestionId === q.id}
                    onClick={async () => {
                      setRegeneratingQuestionId(q.id);
                      const headers = await getAuthHeaders();
                      const res = await fetch(`/api/quizzes/${activeQuiz.id}/regenerate`, {
                        method: 'POST',
                        headers,
                        body: JSON.stringify({ replaceQuestionId: q.id }),
                      });
                      const data = await res.json();
                      if (data.success) setQuestions(data.questions || []);
                      setRegeneratingQuestionId(null);
                    }}
                    className="px-2 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
                  >
                    🔄 {t('quizModule.regenerateBtn')}
                  </button>
                </div>

                <input
                  type="text"
                  value={q.prompt}
                  onChange={(e) =>
                    setQuestions((prev) =>
                      prev.map((item) =>
                        item.id === q.id ? { ...item, prompt: e.target.value } : item
                      )
                    )
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm font-semibold"
                />

                {/* Interactive Option Bands: Click to set which option is the correct answer */}
                {q.options && q.options.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold text-slate-500">
                      {t('quizModule.clickOptionHint')}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {q.options.map((opt, oIdx) => (
                        <div
                          key={opt.id || `ed-opt-${oIdx}`}
                          className={`p-2 rounded-xl border flex items-center gap-2 ${
                            opt.isCorrect
                              ? 'bg-emerald-50 border-emerald-500 text-emerald-950'
                              : 'bg-rose-50/40 border-rose-200 text-slate-800'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setQuestions((prev) =>
                                prev.map((item) => {
                                  if (item.id !== q.id) return item;
                                  const isMulti = item.questionType === 'mcq_multiple';
                                  const updatedOpts = item.options.map((o) => {
                                    if (isMulti) {
                                      return o.id === opt.id
                                        ? { ...o, isCorrect: !o.isCorrect }
                                        : o;
                                    }
                                    return { ...o, isCorrect: o.id === opt.id };
                                  });
                                  const firstRight = updatedOpts.find((o) => o.isCorrect);
                                  return {
                                    ...item,
                                    options: updatedOpts,
                                    correctAnswerText:
                                      firstRight?.optionText || item.correctAnswerText,
                                  };
                                })
                              )
                            }
                            className={`px-2 py-1 rounded-lg text-[11px] font-extrabold shrink-0 cursor-pointer ${
                              opt.isCorrect
                                ? 'bg-emerald-600 text-white'
                                : 'bg-rose-100 text-rose-700'
                            }`}
                          >
                            {opt.isCorrect ? '✅' : '❌'}
                          </button>
                          <input
                            type="text"
                            value={opt.optionText}
                            onChange={(e) =>
                              setQuestions((prev) =>
                                prev.map((item) =>
                                  item.id === q.id
                                    ? {
                                        ...item,
                                        options: item.options.map((o) =>
                                          o.id === opt.id
                                            ? { ...o, optionText: e.target.value }
                                            : o
                                        ),
                                      }
                                    : item
                                )
                              )
                            }
                            className="flex-1 bg-transparent text-xs font-semibold focus:outline-none"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ====================================================================
          QUIZ RESULTS & CSV EXPORT VIEW
         ==================================================================== */}
      {subView === 'quiz_results' && activeQuiz && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 shadow-2xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-extrabold text-slate-900">
              📊 {t('quizModule.resultsTitle', { title: activeQuiz.title })}
            </h2>
            <div className="flex items-center gap-2">
              {sessions.length > 0 && (
                <button
                  type="button"
                  onClick={handleExportSessionsCsv}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-extrabold cursor-pointer"
                >
                  📥 {t('quizModule.csvBtn')}
                </button>
              )}
              <button
                type="button"
                onClick={() => setSubView('list')}
                className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
              >
                ⬅️ {t('quizModule.backBtn')}
              </button>
            </div>
          </div>

          {sessions.length === 0 ? (
            <div className="p-6 rounded-xl bg-slate-50 text-center text-xs text-slate-500">
              {t('quizModule.noParticipations')}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 px-2">{t('quizModule.colParticipant')}</th>
                    <th className="py-2 px-2">{t('quizModule.colScore')}</th>
                    <th className="py-2 px-2">%</th>
                    <th className="py-2 px-2">{t('quizModule.colDate')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sessions.map((s, idx) => (
                    <tr key={s.id || `sess-${idx}`}>
                      <td className="py-2 px-2 font-bold text-slate-800">
                        {s.participantName || t('quizModule.anonymousParticipant')}
                      </td>
                      <td className="py-2 px-2">
                        {s.score}/{s.totalQuestions}
                      </td>
                      <td className="py-2 px-2 font-bold text-emerald-700">
                        {Math.round(s.percentage)}%
                      </td>
                      <td className="py-2 px-2 text-slate-500">
                        {s.completedAt ? new Date(s.completedAt).toLocaleDateString(dateLocale) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ====================================================================
          SHARE MODAL WITH LOCAL QR CODE GENERATOR
         ==================================================================== */}
      {shareModalQuiz && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-xl border border-slate-200">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-900 truncate">
                🔗 {t('quizModule.shareModalTitle', { title: shareModalQuiz.title })}
              </h3>
              <button
                type="button"
                onClick={() => setShareModalQuiz(null)}
                className="text-slate-400 hover:text-slate-700 font-bold cursor-pointer"
              >
                ✖
              </button>
            </div>

            <div className="flex flex-col items-center justify-center p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div
                className="w-36 h-36 bg-white p-2 rounded-xl border border-slate-200 flex items-center justify-center"
                dangerouslySetInnerHTML={{
                  __html: sanitizeSvgMarkup(generateLocalQrCodeSvg(getPublicQuizUrl(shareModalQuiz.slug), 130)),
                }}
              />
            </div>

            <div className="p-2.5 rounded-xl bg-slate-100 text-[11px] font-mono text-slate-800 break-all">
              {getPublicQuizUrl(shareModalQuiz.slug)}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(getPublicQuizUrl(shareModalQuiz.slug));
                  setCopiedLink(true);
                  setTimeout(() => setCopiedLink(false), 2500);
                }}
                className="py-2.5 rounded-xl bg-blue-600 text-white font-bold text-xs cursor-pointer"
              >
                {copiedLink ? `✅ ${t('quizModule.copiedExcl')}` : `📋 ${t('quizModule.copyBtn')}`}
              </button>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(
                  t('quizModule.whatsappShareText', {
                    title: shareModalQuiz.title,
                    url: getPublicQuizUrl(shareModalQuiz.slug),
                  })
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="py-2.5 rounded-xl bg-emerald-600 text-white font-bold text-xs text-center"
              >
                💬 WhatsApp
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Offline Translation Packs Manager Modal */}
      <TranslationPacksModal
        isOpen={showLanguagePacksModal}
        onClose={() => setShowLanguagePacksModal(false)}
        onPacksUpdated={(updated) => setInstalledPacks(updated)}
      />
    </div>
  );
};

export default QuizModulePanel;
