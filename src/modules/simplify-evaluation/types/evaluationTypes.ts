export type EvaluationStatus = 'draft' | 'scheduled' | 'open' | 'closed' | 'archived';

export type EvaluationTimingMode = 'individual_duration' | 'common_end';

export type EvaluationAccessMode = 'free' | 'access_code' | 'allowed_list';

export type EvaluationResultsPublishMode = 'immediate' | 'manual' | 'scheduled';

export type EvaluationRoundingRule = '0.01' | '0.25' | '0.5' | '1';

export type EvaluationDifficulty = 'easy' | 'medium' | 'hard';

export type EvaluationQuestionType =
  | 'qcu' // 1. QCM à réponse unique
  | 'qcm' // 2. QCM à réponses multiples
  | 'true_false' // 3. Vrai ou faux
  | 'fill_blank' // 4. Texte à trous
  | 'short_answer' // 5. Réponse courte
  | 'essay' // 6. Questions à développement / dissertation
  | 'matching' // 7. Association et correspondance
  | 'ordering' // 8. Classement et remise en ordre
  | 'image_question' // 9. Questions avec images
  | 'geo_map' // 10. Questions sur cartes géographiques
  | 'science_diagram' // 11. Questions sur schémas scientifiques
  | 'table_question' // 12. Questions avec tableaux
  | 'numeric' // 13. Questions mathématiques et numériques
  | 'file_upload'; // 14. Questions avec pièces jointes

export interface MentionBracket {
  id: string;
  label: string;
  minScore: number; // expressed on evaluation's maxScore (or 0..20 normalized)
  maxScore: number;
  color: string;
}

export type FieldRequirementMode = 'required' | 'optional' | 'disabled';

export interface CustomCandidateFieldConfig {
  id: string;
  label: string;
  required: boolean;
  type: 'text' | 'number' | 'select';
  options?: string[];
}

export interface CandidateFieldsConfig {
  lastName: 'required';
  firstName: 'required';
  matricule: FieldRequirementMode;
  email: FieldRequirementMode;
  phone: FieldRequirementMode;
  classGroup: FieldRequirementMode;
  whatsappOptInEnabled: boolean;
  customFields: CustomCandidateFieldConfig[];
}

export interface EvaluationChoiceItem {
  id: string;
  questionId?: string;
  position: number;
  choiceText: string;
  isCorrect: boolean;
  matchTarget?: string | null;
  weight?: number;
}

export interface InteractiveZonePin {
  id: string;
  label: string;
  xPercent: number; // 0..100
  yPercent: number; // 0..100
  expectedAnswer: string;
  acceptedVariants?: string[];
}

export interface QuestionTableCell {
  row: number;
  col: number;
  value: string;
  editable: boolean;
  expectedAnswer?: string;
  acceptedVariants?: string[];
}

export interface QuestionStructureData {
  subVariant?:
    | 'standard'
    | 'justified_true_false'
    | 'definitions'
    | 'definition_completion'
    | 'reading_comprehension'
    | 'problem_solving'
    | 'case_study';
  justificationRequired?: boolean;
  wordBank?: string[];
  expectedKeywords?: string[];
  // fill_blank
  templateText?: string; // e.g. "La capitale du Bénin est {{Porto-Novo}}."
  blanks?: Array<{
    id: string;
    label: string;
    acceptedAnswers: string[];
    caseSensitive?: boolean;
  }>;
  // short_answer
  acceptedAnswers?: string[];
  caseSensitive?: boolean;
  requiresManualReview?: boolean;
  // essay
  minWords?: number;
  maxWords?: number;
  rubricGuidelines?: string;
  // numeric
  expectedNumber?: number;
  numericValue?: number;
  tolerance?: number; // absolute tolerance e.g. 0.01
  numericTolerance?: number;
  toleranceType?: 'absolute' | 'percent';
  unitLabel?: string;
  unit?: string;
  // matching
  pairs?: Array<{
    id: string;
    left: string;
    right: string;
  }>;
  // ordering
  orderedItems?: Array<{
    id: string;
    text: string;
    correctPosition?: number;
  }>;
  // image_question / geo_map / science_diagram
  responseSubMode?: 'qcu' | 'short_answer' | 'essay' | 'zone_labels';
  mapPresetId?: string;
  diagramPresetId?: string;
  zones?: Array<
    InteractiveZonePin & {
      x?: number;
      y?: number;
      acceptedAnswers?: string[];
    }
  >;
  // table_question
  tableHeaders?: string[];
  tableRows?: any[];
  // file_upload
  allowedExtensions?: string[];
  maxFileSizeMb?: number;
  instructions?: string;
  // qcm partial credit option
  partialCredit?: boolean;
}

export interface EvaluationQuestionItem {
  id: string;
  evaluationId: string;
  position: number;
  questionType: EvaluationQuestionType;
  prompt: string;
  points: number;
  difficulty: EvaluationDifficulty;
  subject: string;
  chapter: string;
  classLevel: string;
  sourceType: 'document' | 'quiz' | 'bank' | 'manual';
  sourceReference: string;
  sourceExcerpt: string;
  explanation: string;
  requiresManualGrading: boolean;
  structureJson: QuestionStructureData;
  mediaUrl?: string | null;
  mediaCaption?: string | null;
  choices: EvaluationChoiceItem[];
  createdAt?: string;
  updatedAt?: string;
}

export interface ExamVersionDescriptor {
  versionCode: string; // 'V1', 'V2', ...
  questionIds: string[];
  choiceOrderByQuestion: Record<string, string[]>;
}

export interface EvaluationSummary {
  id: string;
  ownerId: number;
  publicToken: string;
  title: string;
  description: string;
  subject: string;
  classGroup: string;
  sourceDocumentId?: string | null;
  status: EvaluationStatus;
  computedStatus?: EvaluationStatus;
  timezone: string;
  timingMode: EvaluationTimingMode;
  scheduledDate: string | null;
  startTime: string | null;
  endTime: string | null;
  durationMinutes: number;
  scheduledStartAt: string | null;
  scheduledEndAt: string | null;
  maxAttempts: number;
  maxScore: number;
  passingScore: number;
  coefficient: number;
  roundingRule: EvaluationRoundingRule;
  mentionsConfig: MentionBracket[];
  accessMode: EvaluationAccessMode;
  hasAccessCode?: boolean;
  allowedCandidates: string[];
  candidateFieldsConfig: CandidateFieldsConfig;
  resultsPublishMode: EvaluationResultsPublishMode;
  resultsPublishAt: string | null;
  resultsPublished: boolean;
  showCorrectAnswers: boolean;
  shuffleQuestions: boolean;
  shuffleChoices: boolean;
  versionCount: number;
  versions: ExamVersionDescriptor[];
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  // Optional template lineage (independent snapshot stored on evaluation)
  templateId?: string | null;
  templateSnapshot?: ExamTemplateSnapshot | null;
  // Dashboard KPIs
  questionCount?: number;
  totalRawPoints?: number;
  metrics?: {
    invitedCount: number;
    startedCount: number;
    submittedCount: number;
    pendingManualGradingCount: number;
    averageScore: number | null;
    passRate: number | null;
    highestScore: number | null;
    lowestScore: number | null;
  };
}

export interface CandidateAnswerPayload {
  selectedChoiceId?: string | null;
  selectedChoiceIds?: string[];
  booleanValue?: boolean | null;
  textAnswer?: string;
  blankAnswers?: Record<string, string>; // blankId -> text
  matchingPairs?: Record<string, string>; // pairId/left -> chosen right
  orderedItemIds?: string[];
  numericAnswer?: string;
  zoneAnswers?: Record<string, string>; // zoneId -> text
  tableAnswers?: Record<string, string>; // `${row}_${col}` -> value
  attachment?: {
    filename: string;
    mimeType: string;
    sizeBytes: number;
    dataUrl: string;
  } | null;
}

export interface QuestionBankItem {
  id: string;
  ownerId: number;
  questionType: EvaluationQuestionType;
  prompt: string;
  points: number;
  difficulty: EvaluationDifficulty;
  subject: string;
  chapter: string;
  classLevel: string;
  sourceDocumentId?: string | null;
  sourceReference: string;
  explanation: string;
  requiresManualGrading: boolean;
  structureJson: QuestionStructureData;
  choicesJson: EvaluationChoiceItem[];
  mediaUrl?: string | null;
  mediaCaption?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EvaluationCopyRow {
  attemptId: string;
  evaluationId: string;
  candidateId: string;
  lastName: string;
  firstName: string;
  matricule: string | null;
  email: string | null;
  phone: string | null;
  classGroup: string | null;
  whatsappOptIn: boolean;
  customFieldsJson: Record<string, string>;
  attemptNumber: number;
  versionCode: string;
  attemptStatus: string;
  startedAt: string;
  expiresAt: string;
  submittedAt: string | null;
  autoSubmitted: boolean;
  rawScore: number;
  rawMaxScore: number;
  scaledScore: number;
  maxScore: number;
  percentage: number;
  mention: string;
  passed: boolean;
  gradingStatus: 'provisional' | 'pending_manual_grading' | 'validated';
  teacherGlobalFeedback: string;
  isPublishedToCandidate: boolean;
  validatedAt: string | null;
  publishedAt: string | null;
}

export interface EvaluationCopyDetail {
  copy: EvaluationCopyRow;
  questions: EvaluationQuestionItem[];
  answers: Array<{
    questionId: string;
    answerPayload: CandidateAnswerPayload;
    isAutoGraded: boolean;
    isCorrect: boolean | null;
    awardedPoints: number | null;
    maxPoints: number;
    manualPoints: number | null;
    teacherComment: string;
    gradedAt: string | null;
  }>;
  auditLogs: Array<{
    id: number;
    action: string;
    questionId: string | null;
    actorEmail: string | null;
    previousValueJson: any;
    newValueJson: any;
    reason: string;
    createdAt: string;
  }>;
}

export interface EvaluationStatistics {
  totalSubmitted: number;
  validatedCount: number;
  pendingManualCount: number;
  averageScore: number;
  medianScore: number;
  passRate: number;
  highestScore: number;
  lowestScore: number;
  scoreDistribution: Array<{
    bucketLabel: string;
    count: number;
    percentage: number;
  }>;
  mentionBreakdown: Array<{
    mention: string;
    count: number;
    percentage: number;
  }>;
  questionStats: Array<{
    questionId: string;
    position: number;
    prompt: string;
    questionType: EvaluationQuestionType;
    chapter: string;
    maxPoints: number;
    answeredCount: number;
    correctRate: number; // 0..100
    averagePoints: number;
  }>;
  hardestQuestions: Array<{
    questionId: string;
    prompt: string;
    correctRate: number;
    chapter: string;
  }>;
  weakestChapters: Array<{
    chapter: string;
    questionCount: number;
    averageSuccessRate: number;
  }>;
  performanceByClass: Array<{
    classGroup: string;
    candidateCount: number;
    averageScore: number;
    passRate: number;
  }>;
}

export interface EvaluationNotificationItem {
  id: string;
  evaluationId: string;
  candidateId: string | null;
  attemptId: string | null;
  channel: 'email' | 'whatsapp';
  recipient: string;
  subject: string;
  messageBody: string;
  status: 'pending' | 'sent' | 'delivered' | 'failed' | 'unconfigured';
  providerName: string;
  providerMessageId: string | null;
  errorMessage: string | null;
  sentAt: string | null;
  createdAt: string;
}

// ============================================================================
// BIBLIOTHÈQUE INTELLIGENTE DE FICHES D'ÉPREUVES (EXAM SHEET TEMPLATES)
// ============================================================================

export type ExamSheetCategory =
  | 'category_a_choice' // Catégorie A — Épreuves à choix
  | 'category_b_completion' // Catégorie B — Épreuves à compléter
  | 'category_c_reasoning' // Catégorie C — Épreuves de raisonnement
  | 'category_d_visual_practical' // Catégorie D — Épreuves visuelles et pratiques
  | 'category_e_complete_exams'; // Catégorie E — Épreuves complètes

export type TemplateEducationLevel = 'school' | 'university' | 'professional' | 'all';

export type TemplatePedagogicalLevel =
  | 'beginner' // Débutant
  | 'easy' // Facile
  | 'intermediate' // Intermédiaire
  | 'advanced' // Avancé
  | 'expert'; // Expert

export type DifficultyDistributionMode =
  | 'easy_majority' // Facile : majorité de questions accessibles
  | 'balanced' // Équilibrée : mélange facile, intermédiaire et difficile
  | 'advanced_majority'; // Avancée : majorité de questions exigeantes

export type PrintableExamStyle =
  | 'classic_framed' // Style 1 : Cadre académique classique (type Lycée / Collège)
  | 'university_formal' // Style 2 : Universitaire officiel (en-tête centré solennel)
  | 'modern_school'; // Style 3 : Scolaire structuré (tableau de barème par partie)

export interface PrintableHeaderConfig {
  institutionName?: string;
  institutionLogoUrl?: string | null;
  academicYear?: string;
  examSessionTitle?: string;
  instructorName?: string;
  showCandidateIdentityBox?: boolean;
  showScoreSummaryTable?: boolean;
  showWordBankForFillBlanks?: boolean;
  showCandidateBox?: boolean;
  showScoreBox?: boolean;
  showGeneralInstructions?: boolean;
  footerNote?: string;
}

export interface ExamTemplateSection {
  id: string;
  position: number;
  title: string;
  instructions: string;
  questionType: EvaluationQuestionType;
  subVariant?:
    | 'standard'
    | 'justified_true_false'
    | 'definitions'
    | 'definition_completion'
    | 'reading_comprehension'
    | 'problem_solving'
    | 'case_study';
  questionCount: number;
  pointsPerQuestion: number;
  totalPoints: number;
  totalSectionPoints?: number;
  difficulty: EvaluationDifficulty;
  wordBankEnabled?: boolean;
  targetChapterHint?: string;
}

export interface ExamSheetTemplate {
  id: string;
  ownerId: number | null; // null for predefined system templates
  name: string;
  description: string;
  shortDescription?: string;
  objective?: string;
  pedagogicalObjective?: string;
  code?: string;
  recommendedSubject?: string;
  recommendedSubjects?: string[];
  educationLevels?: TemplateEducationLevel[];
  category: ExamSheetCategory;
  icon?: string;
  educationLevel: TemplateEducationLevel;
  defaultQuestionCount: number;
  totalQuestions?: number;
  defaultDurationMinutes: number;
  defaultMaxScore: number;
  defaultDifficulty: TemplatePedagogicalLevel;
  defaultPedagogicalLevel?: TemplatePedagogicalLevel;
  difficultyDistribution: DifficultyDistributionMode;
  defaultDifficultyDistribution?: DifficultyDistributionMode;
  generalInstructions: string;
  printStyle: PrintableExamStyle;
  headerConfig: PrintableHeaderConfig;
  sections: ExamTemplateSection[];
  isSystem: boolean;
  isShared?: boolean;
  isFavorite?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ExamTemplateSnapshot {
  templateId: string;
  templateName: string;
  templateCode?: string;
  category: ExamSheetCategory;
  pedagogicalLevel: TemplatePedagogicalLevel;
  difficultyDistribution: DifficultyDistributionMode;
  generalInstructions: string;
  printStyle: PrintableExamStyle;
  headerConfig: PrintableHeaderConfig;
  sections: ExamTemplateSection[];
  sourceDocumentIds?: string[];
  sourceDocumentTitles?: string[];
  appliedAt?: string;
}

export interface AnalyzedDocumentSection {
  compositeId: string; // `${sourceDocumentId}::${sectionIndex}`
  sourceDocumentId: string;
  sourceFilename?: string;
  documentTitle?: string;
  sectionIndex?: number;
  index?: number;
  reference: string;
  heading: string;
  wordCount?: number;
  sentenceCount: number;
  bulletCount: number;
  factsCount?: number;
  factCount?: number;
  definitionsCount?: number;
  datesCount?: number;
  numbersCount?: number;
  preview: string;
}

export interface DocumentAnalysisReport {
  sourceDocumentIds?: string[];
  sourceDocuments?: Array<{
    id: string;
    originalFilename: string;
    mimeType: string;
    pageCount: number;
    wordCount: number;
  }>;
  documents?: Array<{
    id: string;
    filename: string;
    wordCount: number;
    pageCount: number;
    sectionCount: number;
  }>;
  totalWordCount: number;
  totalFactsCount?: number;
  totalSectionCount?: number;
  detectedLanguage?: 'fr' | 'en';
  extractedCounts: {
    totalFacts?: number;
    definitions: number;
    dates: number;
    numbers?: number;
    numbersAndFormulas?: number;
    causesAndConcepts?: number;
    causesAndPurposes?: number;
    enumerations: number;
    keyStatements: number;
    tablesDetected?: number;
  };
  keyNotionsPreview: string[];
  sections: AnalyzedDocumentSection[];
  typeCapabilities: any;
  isContentSufficient: boolean;
  warnings: string[];
}

export interface ChapterQuestionQuota {
  compositeId: string;
  questionCount: number;
}

export interface TemplateGenerationQualityReport {
  requestedCount?: number;
  requestedQuestionCount?: number;
  generatedCount?: number;
  generatedQuestionCount?: number;
  duplicatesRemoved?: number;
  deduplicatedCount?: number;
  sourceVerifiedCount?: number;
  allQuestionsVerifiedFromSource?: boolean;
  totalPoints?: number;
  isContentSufficient?: boolean;
  warnings: string[];
  typeLimitations: Array<{
    sectionTitle: string;
    questionType?: EvaluationQuestionType;
    requestedType?: EvaluationQuestionType;
    requested?: number;
    requestedCount?: number;
    generated?: number;
    generatedCount?: number;
    reason: string;
  }>;
}


