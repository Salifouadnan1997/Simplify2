import type {
  DifficultyDistributionMode,
  EvaluationQuestionItem,
  EvaluationQuestionType,
  EvaluationStatus,
  ExamSheetCategory,
  ExamSheetTemplate,
  MentionBracket,
  PrintableExamStyle,
  TemplateEducationLevel,
  TemplatePedagogicalLevel,
} from '../types/evaluationTypes';

export const QUESTION_TYPE_META: Record<
  EvaluationQuestionType,
  { label: string; emoji: string; shortDesc: string; autoGradableLabel: string }
> = {
  qcu: {
    label: 'QCM à réponse unique',
    emoji: '🔘',
    shortDesc: 'Une seule bonne réponse parmi plusieurs choix.',
    autoGradableLabel: 'Auto-corrigé',
  },
  qcm: {
    label: 'QCM à réponses multiples',
    emoji: '☑️',
    shortDesc: 'Plusieurs bonnes réponses possibles (crédit partiel optionnel).',
    autoGradableLabel: 'Auto-corrigé',
  },
  true_false: {
    label: 'Vrai ou Faux',
    emoji: '⚖️',
    shortDesc: 'Affirmation binaire Vrai / Faux.',
    autoGradableLabel: 'Auto-corrigé',
  },
  fill_blank: {
    label: 'Texte à trous',
    emoji: '🧩',
    shortDesc: 'Phrase ou paragraphe avec un ou plusieurs champs à compléter.',
    autoGradableLabel: 'Auto-corrigé',
  },
  short_answer: {
    label: 'Réponse courte',
    emoji: '✍️',
    shortDesc: 'Mot ou expression courte (auto-corrigée ou revue manuelle).',
    autoGradableLabel: 'Auto ou manuel',
  },
  essay: {
    label: 'Développement / Dissertation',
    emoji: '📝',
    shortDesc: 'Rédaction libre avec grille d’évaluation et correction manuelle.',
    autoGradableLabel: 'Correction manuelle',
  },
  matching: {
    label: 'Association & correspondance',
    emoji: '🔗',
    shortDesc: 'Relier chaque élément de gauche à sa correspondance à droite.',
    autoGradableLabel: 'Auto-corrigé',
  },
  ordering: {
    label: 'Classement & remise en ordre',
    emoji: '🔢',
    shortDesc: 'Réordonner des étapes, dates ou séquences.',
    autoGradableLabel: 'Auto-corrigé',
  },
  image_question: {
    label: 'Question avec image',
    emoji: '🖼️',
    shortDesc: 'Question illustrée par une image ou photographie (QCM, texte ou zones).',
    autoGradableLabel: 'Auto ou manuel',
  },
  geo_map: {
    label: 'Carte géographique',
    emoji: '🗺️',
    shortDesc: 'Carte interactive avec repères cliquables (Bénin, Afrique, monde ou personnalisée).',
    autoGradableLabel: 'Auto ou manuel',
  },
  science_diagram: {
    label: 'Schéma scientifique',
    emoji: '🔬',
    shortDesc: 'Schéma annoté (cellule, circuit, cœur ou image importée) à légender.',
    autoGradableLabel: 'Auto ou manuel',
  },
  table_question: {
    label: 'Tableau à compléter',
    emoji: '📊',
    shortDesc: 'Grille structurée avec cellules verrouillées et cellules à remplir.',
    autoGradableLabel: 'Auto ou manuel',
  },
  numeric: {
    label: 'Mathématiques & numérique',
    emoji: '🧮',
    shortDesc: 'Valeur numérique ou fraction avec marge de tolérance configurable.',
    autoGradableLabel: 'Auto-corrigé',
  },
  file_upload: {
    label: 'Pièce jointe (devoir / schéma)',
    emoji: '📎',
    shortDesc: 'Dépôt de fichier PDF, image ou document par le candidat.',
    autoGradableLabel: 'Correction manuelle',
  },
};

export const ALL_QUESTION_TYPES: EvaluationQuestionType[] = Object.keys(
  QUESTION_TYPE_META
) as EvaluationQuestionType[];

export const DEFAULT_MENTIONS: MentionBracket[] = [
  { id: 'm_insuffisant', label: 'Insuffisant', minScore: 0, maxScore: 7.99, color: '#DC2626' },
  { id: 'm_passable', label: 'Passable', minScore: 8, maxScore: 9.99, color: '#D97706' },
  { id: 'm_assez_bien', label: 'Assez bien', minScore: 10, maxScore: 11.99, color: '#0284C7' },
  { id: 'm_bien', label: 'Bien', minScore: 12, maxScore: 13.99, color: '#2563EB' },
  { id: 'm_tres_bien', label: 'Très bien', minScore: 14, maxScore: 15.99, color: '#059669' },
  { id: 'm_excellent', label: 'Excellent', minScore: 16, maxScore: 20, color: '#16A34A' },
];

export const COMMON_IANA_TIMEZONES = [
  { value: 'Africa/Porto-Novo', label: 'Africa/Porto-Novo (Bénin, WAT UTC+1)' },
  { value: 'Africa/Abidjan', label: 'Africa/Abidjan (Côte d’Ivoire, GMT)' },
  { value: 'Africa/Dakar', label: 'Africa/Dakar (Sénégal, GMT)' },
  { value: 'Africa/Lome', label: 'Africa/Lomé (Togo, GMT)' },
  { value: 'Africa/Douala', label: 'Africa/Douala (Cameroun, WAT)' },
  { value: 'Africa/Kinshasa', label: 'Africa/Kinshasa (RDC Ouest, WAT)' },
  { value: 'Africa/Casablanca', label: 'Africa/Casablanca (Maroc)' },
  { value: 'Europe/Paris', label: 'Europe/Paris (France, CET/CEST)' },
  { value: 'Europe/Brussels', label: 'Europe/Brussels (Belgique)' },
  { value: 'America/Montreal', label: 'America/Toronto / Montréal (EST/EDT)' },
  { value: 'UTC', label: 'UTC (Temps universel coordonné)' },
];

export const EVALUATION_STATUS_LABELS: Record<
  EvaluationStatus,
  { label: string; badgeClass: string; emoji: string }
> = {
  draft: {
    label: 'Brouillon',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    emoji: '✏️',
  },
  scheduled: {
    label: 'Programmée',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    emoji: '🕒',
  },
  open: {
    label: 'Ouverte',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    emoji: '🟢',
  },
  closed: {
    label: 'Clôturée',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
    emoji: '🔒',
  },
  archived: {
    label: 'Archivée',
    badgeClass: 'bg-slate-200 text-slate-600 border-slate-300',
    emoji: '📦',
  },
};

export interface VisualBoardPreset {
  id: string;
  title: string;
  category: 'geo_map' | 'science_diagram';
  defaultZones: Array<{ id: string; label: string; xPercent: number; yPercent: number; expectedAnswer: string }>;
}

export const VISUAL_BOARD_PRESETS: VisualBoardPreset[] = [
  {
    id: 'benin_departments',
    title: 'Carte schématique du Bénin (Nord, Centre, Sud)',
    category: 'geo_map',
    defaultZones: [
      { id: 'z1', label: 'Zone 1 (Nord)', xPercent: 52, yPercent: 18, expectedAnswer: 'Alibori' },
      { id: 'z2', label: 'Zone 2 (Centre)', xPercent: 48, yPercent: 52, expectedAnswer: 'Zou' },
      { id: 'z3', label: 'Zone 3 (Capitale / Littoral)', xPercent: 58, yPercent: 84, expectedAnswer: 'Porto-Novo' },
    ],
  },
  {
    id: 'africa_regions',
    title: 'Carte des grandes régions d’Afrique',
    category: 'geo_map',
    defaultZones: [
      { id: 'z1', label: 'Zone A', xPercent: 48, yPercent: 20, expectedAnswer: 'Afrique du Nord' },
      { id: 'z2', label: 'Zone B', xPercent: 26, yPercent: 48, expectedAnswer: "Afrique de l'Ouest" },
      { id: 'z3', label: 'Zone C', xPercent: 72, yPercent: 52, expectedAnswer: "Afrique de l'Est" },
      { id: 'z4', label: 'Zone D', xPercent: 53, yPercent: 80, expectedAnswer: 'Afrique australe' },
    ],
  },
  {
    id: 'plant_cell',
    title: 'Schéma d’une cellule végétale',
    category: 'science_diagram',
    defaultZones: [
      { id: 'z1', label: 'Repère 1', xPercent: 50, yPercent: 32, expectedAnswer: 'Noyau' },
      { id: 'z2', label: 'Repère 2', xPercent: 68, yPercent: 56, expectedAnswer: 'Vacuole' },
      { id: 'z3', label: 'Repère 3', xPercent: 28, yPercent: 64, expectedAnswer: 'Chloroplaste' },
    ],
  },
  {
    id: 'electrical_circuit',
    title: 'Schéma d’un circuit électrique simple',
    category: 'science_diagram',
    defaultZones: [
      { id: 'z1', label: 'Dipôle A', xPercent: 22, yPercent: 50, expectedAnswer: 'Générateur' },
      { id: 'z2', label: 'Dipôle B', xPercent: 52, yPercent: 22, expectedAnswer: 'Interrupteur' },
      { id: 'z3', label: 'Dipôle C', xPercent: 78, yPercent: 50, expectedAnswer: 'Lampe' },
    ],
  },
];

export function createBlankQuestionByType(
  questionType: EvaluationQuestionType,
  evaluationId = 'draft',
  position = 0
): EvaluationQuestionItem {
  const id = `eq_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const base: EvaluationQuestionItem = {
    id,
    evaluationId,
    position,
    questionType,
    prompt: '',
    points: 1,
    difficulty: 'medium',
    subject: '',
    chapter: '',
    classLevel: '',
    sourceType: 'manual',
    sourceReference: '',
    sourceExcerpt: '',
    explanation: '',
    requiresManualGrading: questionType === 'essay' || questionType === 'file_upload',
    structureJson: {},
    choices: [],
  };

  switch (questionType) {
    case 'qcu':
      base.prompt = 'Nouvelle question à choix unique';
      base.choices = [
        { id: `${id}_c1`, position: 0, choiceText: 'Option A', isCorrect: true },
        { id: `${id}_c2`, position: 1, choiceText: 'Option B', isCorrect: false },
        { id: `${id}_c3`, position: 2, choiceText: 'Option C', isCorrect: false },
      ];
      break;
    case 'qcm':
      base.prompt = 'Sélectionnez toutes les bonnes réponses';
      base.structureJson = { partialCredit: true };
      base.choices = [
        { id: `${id}_c1`, position: 0, choiceText: 'Proposition exacte 1', isCorrect: true },
        { id: `${id}_c2`, position: 1, choiceText: 'Proposition exacte 2', isCorrect: true },
        { id: `${id}_c3`, position: 2, choiceText: 'Distracteur', isCorrect: false },
      ];
      break;
    case 'true_false':
      base.prompt = 'Indiquez si l’affirmation suivante est vraie ou fausse.';
      base.choices = [
        { id: `${id}_v`, position: 0, choiceText: 'Vrai', isCorrect: true },
        { id: `${id}_f`, position: 1, choiceText: 'Faux', isCorrect: false },
      ];
      break;
    case 'fill_blank':
      base.prompt = 'Complétez le texte à trous ci-dessous :';
      base.structureJson = {
        templateText: 'La capitale constitutionnelle du Bénin est {{Porto-Novo}}.',
        blanks: [{ id: 'b1', label: 'Ville capitale', acceptedAnswers: ['Porto-Novo'], caseSensitive: false }],
      };
      break;
    case 'short_answer':
      base.prompt = 'Répondez brièvement à la question :';
      base.structureJson = { acceptedAnswers: ['Réponse attendue'], caseSensitive: false, requiresManualReview: false };
      break;
    case 'essay':
      base.prompt = 'Rédigez une réponse structurée et argumentée :';
      base.points = 4;
      base.requiresManualGrading = true;
      base.structureJson = { minWords: 50, maxWords: 500, rubricGuidelines: 'Clarté, arguments pertinents, exemples.' };
      break;
    case 'matching':
      base.prompt = 'Associez chaque élément de gauche à sa correspondance :';
      base.points = 2;
      base.structureJson = {
        pairs: [
          { id: 'p1', left: 'Élément 1', right: 'Correspondance 1' },
          { id: 'p2', left: 'Élément 2', right: 'Correspondance 2' },
        ],
      };
      break;
    case 'ordering':
      base.prompt = 'Remettez ces étapes dans l’ordre chronologique ou logique exact :';
      base.points = 2;
      base.structureJson = {
        orderedItems: [
          { id: 'o1', text: 'Étape 1' },
          { id: 'o2', text: 'Étape 2' },
          { id: 'o3', text: 'Étape 3' },
        ],
        partialCredit: true,
      };
      break;
    case 'image_question':
      base.prompt = 'Observez l’image puis répondez à la question :';
      base.structureJson = { responseSubMode: 'qcu' };
      base.choices = [
        { id: `${id}_c1`, position: 0, choiceText: 'Réponse exacte', isCorrect: true },
        { id: `${id}_c2`, position: 1, choiceText: 'Autre réponse', isCorrect: false },
      ];
      break;
    case 'geo_map':
      base.prompt = 'Identifiez les repères indiqués sur la carte géographique :';
      base.points = 3;
      base.structureJson = {
        responseSubMode: 'zone_labels',
        mapPresetId: 'benin_departments',
        zones: VISUAL_BOARD_PRESETS[0].defaultZones,
      };
      break;
    case 'science_diagram':
      base.prompt = 'Légendez les repères du schéma scientifique :';
      base.points = 3;
      base.structureJson = {
        responseSubMode: 'zone_labels',
        diagramPresetId: 'plant_cell',
        zones: VISUAL_BOARD_PRESETS[2].defaultZones,
      };
      break;
    case 'table_question':
      base.prompt = 'Complétez les cases vides du tableau suivant :';
      base.points = 2;
      base.structureJson = {
        tableHeaders: ['Grandeur', 'Symbole', 'Unité SI'],
        tableRows: [
          [
            { row: 0, col: 0, value: 'Tension électrique', editable: false },
            { row: 0, col: 1, value: '', editable: true, expectedAnswer: 'U' },
            { row: 0, col: 2, value: '', editable: true, expectedAnswer: 'V', acceptedVariants: ['Volt', 'Volts'] },
          ],
          [
            { row: 1, col: 0, value: 'Intensité', editable: false },
            { row: 1, col: 1, value: 'I', editable: false },
            { row: 1, col: 2, value: '', editable: true, expectedAnswer: 'A', acceptedVariants: ['Ampère', 'Ampere'] },
          ],
        ],
      };
      break;
    case 'numeric':
      base.prompt = 'Calculez le résultat numérique exact :';
      base.structureJson = { expectedNumber: 12.5, tolerance: 0.1, toleranceType: 'absolute', unitLabel: '' };
      break;
    case 'file_upload':
      base.prompt = 'Déposez votre devoir ou schéma numérisé (PDF ou image) :';
      base.points = 5;
      base.requiresManualGrading = true;
      base.structureJson = {
        allowedExtensions: ['.pdf', '.jpg', '.jpeg', '.png', '.docx'],
        maxFileSizeMb: 5,
        instructions: 'Nommez clairement votre fichier avant de le déposer.',
      };
      break;
  }

  return base;
}

export function formatCountdownClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hrs > 0) return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  return `${pad(mins)}:${pad(secs)}`;
}

// ============================================================================
// CATALOGUE DES 23 FICHES D'ÉPREUVES PRÉDÉFINIES (CATÉGORIES A À E)
// ============================================================================

export const DIFFICULTY_META: Record<
  'easy' | 'medium' | 'hard',
  { label: string; emoji: string; badgeClass: string }
> = {
  easy: {
    label: 'Facile',
    emoji: '🟢',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  medium: {
    label: 'Intermédiaire',
    emoji: '🟡',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  hard: {
    label: 'Difficile',
    emoji: '🔴',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
  },
};

export const EXAM_SHEET_CATEGORIES: Record<
  ExamSheetCategory,
  {
    code: string;
    title: string;
    label: string;
    shortLabel: string;
    emoji: string;
    description: string;
    badgeClass: string;
  }
> = {
  category_a_choice: {
    code: 'Catégorie A',
    title: 'Épreuves à choix',
    label: 'Catégorie A — Épreuves à choix',
    shortLabel: 'Cat. A • Choix',
    emoji: '🔘',
    description: 'QCU, QCM, Vrai ou Faux et Vrai ou Faux avec justification écrite.',
    badgeClass: 'bg-blue-50 text-blue-800 border-blue-200',
  },
  category_b_completion: {
    code: 'Catégorie B',
    title: 'Épreuves à compléter',
    label: 'Catégorie B — Épreuves à compléter',
    shortLabel: 'Cat. B • Compléter',
    emoji: '🧩',
    description: 'Textes à trous, définitions, réponses courtes et questions de compréhension.',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  category_c_reasoning: {
    code: 'Catégorie C',
    title: 'Épreuves de raisonnement',
    label: 'Catégorie C — Épreuves de raisonnement',
    shortLabel: 'Cat. C • Raisonnement',
    emoji: '🧠',
    description: 'Associations, classement chronologique, problèmes et exercices mathématiques.',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  category_d_visual_practical: {
    code: 'Catégorie D',
    title: 'Épreuves visuelles et pratiques',
    label: 'Catégorie D — Épreuves visuelles et pratiques',
    shortLabel: 'Cat. D • Visuel & Pratique',
    emoji: '🗺️',
    description: 'Analyse d’images, cartes géographiques, schémas scientifiques, tableaux et cas.',
    badgeClass: 'bg-purple-50 text-purple-800 border-purple-200',
  },
  category_e_complete_exams: {
    code: 'Catégorie E',
    title: 'Épreuves complètes',
    label: 'Catégorie E — Épreuves complètes',
    shortLabel: 'Cat. E • Épreuves complètes',
    emoji: '🎓',
    description: 'Contrôles rapides, évaluations standards, épreuves composées et examens finaux.',
    badgeClass: 'bg-slate-900 text-white border-slate-800',
  },
};

export const PEDAGOGICAL_LEVEL_META: Record<
  TemplatePedagogicalLevel,
  { label: string; emoji: string; mappedEngineDifficulty: 'easy' | 'medium' | 'hard' }
> = {
  beginner: { label: 'Débutant', emoji: '🌱', mappedEngineDifficulty: 'easy' },
  easy: { label: 'Facile', emoji: '🟢', mappedEngineDifficulty: 'easy' },
  intermediate: { label: 'Intermédiaire', emoji: '🟡', mappedEngineDifficulty: 'medium' },
  advanced: { label: 'Avancé', emoji: '🟠', mappedEngineDifficulty: 'hard' },
  expert: { label: 'Expert', emoji: '🔴', mappedEngineDifficulty: 'hard' },
};

export const DIFFICULTY_DISTRIBUTION_META: Record<
  DifficultyDistributionMode,
  { label: string; description: string; breakdown: string }
> = {
  easy_majority: {
    label: 'Facile (majorité accessible)',
    description: '60 % faciles, 30 % intermédiaires, 10 % avancées.',
    breakdown: '60% facile / 30% moyen / 10% avancé',
  },
  balanced: {
    label: 'Équilibrée (progressif)',
    description: '35 % faciles, 45 % intermédiaires, 20 % exigeantes.',
    breakdown: '35% facile / 45% moyen / 20% difficile',
  },
  advanced_majority: {
    label: 'Avancée (majorité exigeante)',
    description: '15 % faciles, 35 % intermédiaires, 50 % difficiles.',
    breakdown: '15% facile / 35% moyen / 50% difficile',
  },
};

export const EDUCATION_LEVEL_LABELS: Record<TemplateEducationLevel, string> = {
  school: 'Enseignement scolaire (Primaire / Collège / Lycée)',
  university: 'Enseignement supérieur & Universitaire',
  professional: 'Formation professionnelle & Certification',
  all: 'Tous niveaux (Scolaire, Universitaire, Pro)',
};

export const PRINTABLE_STYLE_META: Record<
  PrintableExamStyle,
  { label: string; emoji: string; description: string }
> = {
  classic_framed: {
    label: 'Cadre Académique Classique',
    emoji: '🏛️',
    description: 'En-tête encadré officiel, cartouche candidat et sections numérotées.',
  },
  university_formal: {
    label: 'Universitaire Solennel',
    emoji: '🎓',
    description: 'Présentation sobre centrée type faculté / grandes écoles avec barème par partie.',
  },
  modern_school: {
    label: 'Scolaire Structuré (Grille de notes)',
    emoji: '🏫',
    description: 'Inclut un tableau récapitulatif des parties et des points obtenus en haut de page.',
  },
};

function buildPredefinedTemplate(params: {
  id: string;
  name: string;
  description: string;
  pedagogicalObjective?: string;
  recommendedSubjects?: string[];
  category: ExamSheetCategory;
  icon: string;
  educationLevel: TemplateEducationLevel;
  defaultDurationMinutes: number;
  defaultMaxScore: number;
  defaultDifficulty: TemplatePedagogicalLevel;
  difficultyDistribution: DifficultyDistributionMode;
  generalInstructions: string;
  footerNote?: string;
  printStyle: PrintableExamStyle;
  showWordBank?: boolean;
  sections: Array<{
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
    difficulty: 'easy' | 'medium' | 'hard';
  }>;
}): ExamSheetTemplate {
  const sections = params.sections.map((s, idx) => {
    const totalPoints = Math.round(s.questionCount * s.pointsPerQuestion * 100) / 100;
    return {
      id: `${params.id}_sec_${idx + 1}`,
      position: idx,
      title: s.title,
      instructions: s.instructions,
      questionType: s.questionType,
      subVariant: s.subVariant || 'standard',
      questionCount: s.questionCount,
      pointsPerQuestion: s.pointsPerQuestion,
      totalPoints,
      totalSectionPoints: totalPoints,
      difficulty: s.difficulty,
      wordBankEnabled: Boolean(params.showWordBank && s.questionType === 'fill_blank'),
    };
  });
  const defaultQuestionCount = sections.reduce((sum, s) => sum + s.questionCount, 0);
  const numMatch = params.id.match(/tpl_sys_(\d+)/);
  const code = numMatch ? `FICHE-${numMatch[1]}` : 'FICHE-SYS';

  return {
    id: params.id,
    ownerId: null,
    name: params.name,
    description: params.description,
    shortDescription: params.description,
    pedagogicalObjective: params.pedagogicalObjective || params.description,
    code,
    recommendedSubjects: params.recommendedSubjects || ['Toutes matières'],
    educationLevels: [params.educationLevel],
    category: params.category,
    icon: params.icon,
    educationLevel: params.educationLevel,
    defaultQuestionCount,
    totalQuestions: defaultQuestionCount,
    defaultDurationMinutes: params.defaultDurationMinutes,
    defaultMaxScore: params.defaultMaxScore,
    defaultDifficulty: params.defaultDifficulty,
    defaultPedagogicalLevel: params.defaultDifficulty,
    difficultyDistribution: params.difficultyDistribution,
    defaultDifficultyDistribution: params.difficultyDistribution,
    generalInstructions: params.generalInstructions,
    printStyle: params.printStyle,
    headerConfig: {
      institutionName: 'Établissement / Institution',
      academicYear: '2025-2026',
      examSessionTitle: params.name,
      showCandidateIdentityBox: true,
      showScoreSummaryTable: params.printStyle === 'modern_school',
      showWordBankForFillBlanks: Boolean(params.showWordBank),
      showCandidateBox: true,
      showScoreBox: true,
      showGeneralInstructions: true,
      footerNote:
        params.footerNote ||
        'Toute rature ou surcharge non paraphée annule la réponse concernée. Vérifiez vos nom et prénom avant de rendre votre copie.',
    },
    sections,
    isSystem: true,
    isShared: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

export const PREDEFINED_EXAM_TEMPLATES: ExamSheetTemplate[] = [
  // ==========================================================================
  // CATÉGORIE A — ÉPREUVES À CHOIX (1 à 4)
  // ==========================================================================
  buildPredefinedTemplate({
    id: 'tpl_sys_01_qcu',
    name: '1. Fiche QCU : une seule bonne réponse',
    description: 'Feuille d’évaluation rapide à choix unique (4 propositions A, B, C, D par question).',
    pedagogicalObjective:
      'Vérifier la maîtrise des connaissances fondamentales et la capacité à discriminer une notion exacte parmi des distracteurs plausibles.',
    recommendedSubjects: ['Toutes matières', 'Histoire-Géo', 'SVT', 'Droit', 'Culture générale'],
    category: 'category_a_choice',
    icon: '🔘',
    educationLevel: 'all',
    defaultDurationMinutes: 30,
    defaultMaxScore: 20,
    defaultDifficulty: 'intermediate',
    difficultyDistribution: 'balanced',
    generalInstructions:
      '1) Durée conseillée : 30 minutes — Aucun document ni téléphone autorisé.\n2) Une seule proposition est exacte par question : cochez lisiblement la case correspondante (A, B, C ou D).\n3) Barème : +2 points par réponse exacte, 0 point en cas d’absence de réponse ou de choix multiple.',
    footerNote: 'Consigne QCU : ne cochez qu’une seule case par question. Toute double marque vaut 0 pt.',
    printStyle: 'classic_framed',
    sections: [
      {
        title: 'Partie I — Questions à Choix Unique (QCU)',
        instructions:
          'Lisez attentivement chaque énoncé et sélectionnez l’unique proposition exacte parmi les choix proposés.',
        questionType: 'qcu',
        questionCount: 10,
        pointsPerQuestion: 2,
        difficulty: 'medium',
      },
    ],
  }),

  buildPredefinedTemplate({
    id: 'tpl_sys_02_qcm',
    name: '2. Fiche QCM : plusieurs bonnes réponses',
    description: 'Épreuve de maîtrise fine où chaque question comporte plusieurs propositions exactes.',
    pedagogicalObjective:
      'Évaluer la précision analytique et la capacité à identifier l’ensemble des critères ou propriétés exactes d’un concept.',
    recommendedSubjects: ['Médecine / Santé', 'Droit', 'Informatique', 'Sciences', 'Management'],
    category: 'category_a_choice',
    icon: '☑️',
    educationLevel: 'university',
    defaultDurationMinutes: 45,
    defaultMaxScore: 20,
    defaultDifficulty: 'advanced',
    difficultyDistribution: 'balanced',
    generalInstructions:
      '1) Durée : 45 minutes — Documents et calculatrices interdits sauf mention contraire.\n2) Chaque question peut comporter UNE ou PLUSIEURS propositions exactes : cochez toutes les réponses justes.\n3) Barème : attribution intégrale des points si toutes les bonnes réponses sont sélectionnées sans erreur (crédit partiel actif selon le barème).',
    footerNote: 'Consigne QCM : vérifiez chaque proposition indépendamment avant de valider vos cases.',
    printStyle: 'university_formal',
    sections: [
      {
        title: 'Section unique — QCM à réponses multiples',
        instructions:
          'Pour chaque question, cochez l’ensemble des affirmations strictement conformes au cours étudié.',
        questionType: 'qcm',
        questionCount: 10,
        pointsPerQuestion: 2,
        difficulty: 'hard',
      },
    ],
  }),

  buildPredefinedTemplate({
    id: 'tpl_sys_03_true_false',
    name: '3. Fiche Vrai ou Faux',
    description: 'Grille d’affirmations Vrai / Faux rapide pour vérifier l’assimilation des notions clés.',
    pedagogicalObjective:
      'Contrôler rapidement la compréhension des règles, définitions et faits essentiels et déceler les idées reçues.',
    recommendedSubjects: ['Toutes matières', 'Éducation civique', 'Sciences', 'Langues', 'Sécurité'],
    category: 'category_a_choice',
    icon: '⚖️',
    educationLevel: 'school',
    defaultDurationMinutes: 20,
    defaultMaxScore: 20,
    defaultDifficulty: 'easy',
    difficultyDistribution: 'easy_majority',
    generalInstructions:
      '1) Durée : 20 minutes — Épreuve individuelle sans document.\n2) Pour chaque affirmation, cochez VRAI si l’énoncé est entièrement exact, ou FAUX s’il comporte une erreur ou une nuance inexacte.\n3) Barème : 2 points par affirmation correctement évaluée.',
    footerNote: 'Une affirmation partiellement inexacte doit être marquée FAUX.',
    printStyle: 'classic_framed',
    sections: [
      {
        title: 'Partie I — Affirmations Vrai ou Faux',
        instructions:
          'Indiquez sans ambiguïté si chaque proposition ci-dessous est Vraie ou Fausse.',
        questionType: 'true_false',
        questionCount: 10,
        pointsPerQuestion: 2,
        difficulty: 'easy',
      },
    ],
  }),

  buildPredefinedTemplate({
    id: 'tpl_sys_04_tf_justified',
    name: '4. Fiche Vrai ou Faux avec justification',
    description: 'Grille Vrai / Faux accompagnée de lignes de justification obligatoire à partir du cours.',
    pedagogicalObjective:
      'Allier vérification factuelle et capacité d’argumentation écrite en exigeant la justification ou la correction des énoncés.',
    recommendedSubjects: ['Histoire-Géo', 'Français', 'Philosophie', 'SVT', 'Économie'],
    category: 'category_a_choice',
    icon: '🧐',
    educationLevel: 'all',
    defaultDurationMinutes: 45,
    defaultMaxScore: 20,
    defaultDifficulty: 'intermediate',
    difficultyDistribution: 'balanced',
    generalInstructions:
      '1) Durée : 45 minutes — Aucun support autorisé.\n2) Partie I : cochez Vrai ou Faux pour chaque énoncé.\n3) Partie II : justifiez obligatoirement votre réponse ou rectifiez les termes inexacts à l’aide du cours. Une réponse non justifiée n’obtient que la moitié des points.',
    footerNote: 'Soignez la rédaction de vos justifications en citant les notions précises du cours.',
    printStyle: 'modern_school',
    sections: [
      {
        title: 'Partie I — Vrai ou Faux (Validation rapide)',
        instructions: 'Cochez Vrai ou Faux pour chacune des affirmations proposées.',
        questionType: 'true_false',
        subVariant: 'justified_true_false',
        questionCount: 5,
        pointsPerQuestion: 2,
        difficulty: 'medium',
      },
      {
        title: 'Partie II — Justification et rectification des énoncés',
        instructions:
          'Justifiez brièvement ou donnez la formulation exacte attendue d’après le cours sur les lignes prévues.',
        questionType: 'short_answer',
        subVariant: 'justified_true_false',
        questionCount: 5,
        pointsPerQuestion: 2,
        difficulty: 'medium',
      },
    ],
  }),

  // ==========================================================================
  // CATÉGORIE B — ÉPREUVES À COMPLÉTER (5 à 8)
  // ==========================================================================
  buildPredefinedTemplate({
    id: 'tpl_sys_05_fill_blank',
    name: '5. Fiche Texte à trous',
    description: 'Énoncés lacunaires avec banque de mots optionnelle pour évaluer le vocabulaire précis.',
    pedagogicalObjective:
      'Évaluer la restitution exacte du lexique disciplinaire, des dates et des concepts clés en contexte.',
    recommendedSubjects: ['Langues', 'Histoire', 'SVT', 'Physique-Chimie', 'Droit'],
    category: 'category_b_completion',
    icon: '🧩',
    educationLevel: 'school',
    defaultDurationMinutes: 30,
    defaultMaxScore: 20,
    defaultDifficulty: 'easy',
    difficultyDistribution: 'easy_majority',
    generalInstructions:
      '1) Durée : 30 minutes — Travail individuel sans document.\n2) Complétez chaque espace vide (_____) avec le terme, la date ou le concept exact issu du cours (aidez-vous éventuellement de la banque de mots si affichée).\n3) Veillez à l’orthographe et aux accords grammaticaux.',
    footerNote: 'Chaque espace correspond à un seul terme ou expression précise du cours.',
    printStyle: 'modern_school',
    showWordBank: true,
    sections: [
      {
        title: 'Exercice unique — Énoncés à compléter',
        instructions:
          'Lisez la phrase en entier pour comprendre le contexte, puis saisissez le terme manquant.',
        questionType: 'fill_blank',
        questionCount: 10,
        pointsPerQuestion: 2,
        difficulty: 'easy',
      },
    ],
  }),

  buildPredefinedTemplate({
    id: 'tpl_sys_06_definitions',
    name: '6. Fiche Définitions à compléter',
    description: 'Contrôle ciblé sur les définitions fondamentales, concepts et terminologie du cours.',
    pedagogicalObjective:
      'Consolider la maîtrise terminologique en alternant identification de concepts et formulation rigoureuse de définitions.',
    recommendedSubjects: ['Toutes matières', 'Économie', 'Droit', 'Biologie', 'Informatique'],
    category: 'category_b_completion',
    icon: '📖',
    educationLevel: 'all',
    defaultDurationMinutes: 40,
    defaultMaxScore: 20,
    defaultDifficulty: 'intermediate',
    difficultyDistribution: 'balanced',
    generalInstructions:
      '1) Durée : 40 minutes — Documents interdits.\n2) Partie I : retrouvez le concept exact correspondant à chaque définition lacunaire.\n3) Partie II : formulez avec précision la définition ou le rôle demandé en utilisant les mots-clés attendus.',
    footerNote: 'Évitez les formulations vagues : employez le vocabulaire scientifique ou technique du cours.',
    printStyle: 'classic_framed',
    sections: [
      {
        title: 'Partie I — Identification de termes et concepts',
        instructions: 'Complétez chaque définition avec le nom exact du concept.',
        questionType: 'fill_blank',
        subVariant: 'definitions',
        questionCount: 5,
        pointsPerQuestion: 2,
        difficulty: 'easy',
      },
      {
        title: 'Partie II — Définitions à formuler',
        instructions:
          'Rédigez une réponse concise donnant le sens précis ou la fonction de chaque notion.',
        questionType: 'short_answer',
        subVariant: 'definitions',
        questionCount: 5,
        pointsPerQuestion: 2,
        difficulty: 'medium',
      },
    ],
  }),

  buildPredefinedTemplate({
    id: 'tpl_sys_07_short_answer',
    name: '7. Fiche Réponses courtes',
    description: 'Feuille de questions ouvertes brèves avec lignes de réponse cadrées sous chaque question.',
    pedagogicalObjective:
      'Tester la compréhension directe sans indice à choix multiples, en exigeant des réponses brèves, exactes et structurées.',
    recommendedSubjects: ['Toutes matières', 'Histoire-Géo', 'Français', 'Sciences', 'Gestion'],
    category: 'category_b_completion',
    icon: '✍️',
    educationLevel: 'all',
    defaultDurationMinutes: 45,
    defaultMaxScore: 20,
    defaultDifficulty: 'intermediate',
    difficultyDistribution: 'balanced',
    generalInstructions:
      '1) Durée : 45 minutes — Aucun document autorisé.\n2) Répondez directement par une phrase simple, un mot-clé ou une valeur exacte dans le champ prévu sous chaque question.\n3) Les réponses hors sujet ou illisibles ne seront pas prises en compte.',
    footerNote: 'Allez à l’essentiel : 1 à 3 lignes suffisent pour chaque question courte.',
    printStyle: 'classic_framed',
    sections: [
      {
        title: 'Questions à réponses courtes',
        instructions:
          'Rédigez une réponse claire, exacte et concise dans l’espace prévu sous chaque question.',
        questionType: 'short_answer',
        questionCount: 8,
        pointsPerQuestion: 2.5,
        difficulty: 'medium',
      },
    ],
  }),

  buildPredefinedTemplate({
    id: 'tpl_sys_08_comprehension',
    name: '8. Fiche Questions de compréhension',
    description: 'Analyse de texte ou de cours combinant questions directes et développement synthétique.',
    pedagogicalObjective:
      'Évaluer la lecture analytique, l’extraction d’informations explicites et la capacité à reformuler et synthétiser un passage.',
    recommendedSubjects: ['Français', 'Anglais', 'Histoire', 'Sciences humaines', 'Communication'],
    category: 'category_b_completion',
    icon: '📚',
    educationLevel: 'all',
    defaultDurationMinutes: 60,
    defaultMaxScore: 20,
    defaultDifficulty: 'intermediate',
    difficultyDistribution: 'balanced',
    generalInstructions:
      '1) Durée : 1 heure — Lisez l’ensemble des questions avant de commencer.\n2) Partie I : répondez avec précision aux questions factuelles.\n3) Partie II : rédigez des paragraphes construits (idée directrice, explication, exemple issu du support) en soignant l’orthographe et la syntaxe.',
    footerNote: 'Appuyez systématiquement vos analyses sur les faits et notions étudiés dans le document.',
    printStyle: 'classic_framed',
    sections: [
      {
        title: 'Partie I — Compréhension factuelle du document',
        instructions: 'Répondez brièvement aux questions de repérage et de vocabulaire.',
        questionType: 'short_answer',
        subVariant: 'reading_comprehension',
        questionCount: 6,
        pointsPerQuestion: 2,
        difficulty: 'medium',
      },
      {
        title: 'Partie II — Questions d’analyse et d’explication',
        instructions:
          'Développez votre réponse de manière structurée et argumentée (80 à 200 mots conseillés).',
        questionType: 'essay',
        subVariant: 'reading_comprehension',
        questionCount: 2,
        pointsPerQuestion: 4,
        difficulty: 'hard',
      },
    ],
  }),

  // ==========================================================================
  // CATÉGORIE C — ÉPREUVES DE RAISONNEMENT (9 à 12)
  // ==========================================================================
  buildPredefinedTemplate({
    id: 'tpl_sys_09_matching',
    name: '9. Fiche Association',
    description: 'Épreuve de correspondance Colonne A / Colonne B (concepts, définitions, dates, fonctions).',
    pedagogicalObjective:
      'Vérifier la capacité à établir des relations logiques bijectives entre termes, auteurs, dates, définitions ou rôles.',
    recommendedSubjects: ['Toutes matières', 'Histoire', 'Vocabulaire', 'Biologie', 'Technologie'],
    category: 'category_c_reasoning',
    icon: '🔗',
    educationLevel: 'school',
    defaultDurationMinutes: 30,
    defaultMaxScore: 20,
    defaultDifficulty: 'intermediate',
    difficultyDistribution: 'balanced',
    generalInstructions:
      '1) Durée : 30 minutes — Aucun document autorisé.\n2) Associez chaque élément numéroté de la Colonne A à sa correspondance unique dans la Colonne B.\n3) Vérifiez qu’aucune correspondance n’est dupliquée ou oubliée avant de valider.',
    footerNote: 'Chaque élément de la Colonne A correspond à un unique élément de la Colonne B.',
    printStyle: 'modern_school',
    sections: [
      {
        title: 'Exercices d’association (Colonne A / Colonne B)',
        instructions:
          'Associez chaque notion ou repère de gauche à sa définition ou valeur exacte à droite.',
        questionType: 'matching',
        questionCount: 5,
        pointsPerQuestion: 4,
        difficulty: 'medium',
      },
    ],
  }),

  buildPredefinedTemplate({
    id: 'tpl_sys_10_ordering',
    name: '10. Fiche Classement et mise en ordre',
    description: 'Remise en ordre chronologique, logique ou procédural d’étapes et de séquences.',
    pedagogicalObjective:
      'Mesurer la maîtrise des enchaînements chronologiques, des protocoles opératoires et des hiérarchies logiques.',
    recommendedSubjects: ['Histoire', 'Informatique / Algo', 'SVT', 'Qualité / Procédures', 'Gestion'],
    category: 'category_c_reasoning',
    icon: '🔢',
    educationLevel: 'all',
    defaultDurationMinutes: 30,
    defaultMaxScore: 20,
    defaultDifficulty: 'intermediate',
    difficultyDistribution: 'balanced',
    generalInstructions:
      '1) Durée : 30 minutes — Épreuve individuelle.\n2) Replacez les éléments proposés dans leur ordre chronologique, logique ou procédural exact (du rang 1 au dernier rang).\n3) Relisez la séquence complète obtenue pour vérifier sa cohérence.',
    footerNote: 'Indiquez clairement l’ordre croissant de 1 (début) à N (fin).',
    printStyle: 'modern_school',
    sections: [
      {
        title: 'Classement et séquences logiques',
        instructions:
          'Ordonnez les étapes ou événements proposés de la première position jusqu’à la dernière.',
        questionType: 'ordering',
        questionCount: 5,
        pointsPerQuestion: 4,
        difficulty: 'medium',
      },
    ],
  }),

  buildPredefinedTemplate({
    id: 'tpl_sys_11_problem_solving',
    name: '11. Fiche Résolution de problèmes',
    description: 'Épreuve structurée combinant questions de cadrage et résolution détaillée de problèmes.',
    pedagogicalObjective:
      'Évaluer la démarche scientifique ou méthodologique : identification des données, pose d’hypothèses, raisonnement et conclusion.',
    recommendedSubjects: ['Mathématiques', 'Physique-Chimie', 'Économie', 'Ingénierie', 'Logique'],
    category: 'category_c_reasoning',
    icon: '🧩',
    educationLevel: 'university',
    defaultDurationMinutes: 90,
    defaultMaxScore: 20,
    defaultDifficulty: 'advanced',
    difficultyDistribution: 'advanced_majority',
    generalInstructions:
      '1) Durée : 1h30 — Calculatrice scientifique non programmable autorisée si précisé par l’enseignant.\n2) Partie I : identifiez les données et principes mobilisés.\n3) Partie II : rédigez toutes les étapes de votre raisonnement (formules littérales avant application numérique, justification des choix, conclusion encadrée).',
    footerNote: 'Un résultat exact sans justification ni démarche explicite ne peut obtenir la totalité des points.',
    printStyle: 'university_formal',
    sections: [
      {
        title: 'Partie I — Analyse préliminaire et données du problème',
        instructions:
          'Identifiez avec précision les notions, paramètres ou hypothèses nécessaires au cadrage.',
        questionType: 'short_answer',
        subVariant: 'problem_solving',
        questionCount: 4,
        pointsPerQuestion: 2,
        difficulty: 'medium',
      },
      {
        title: 'Partie II — Résolution argumentée de problèmes',
        instructions:
          'Détaillez chaque étape de votre résolution de façon structurée jusqu’à la conclusion finale.',
        questionType: 'essay',
        subVariant: 'problem_solving',
        questionCount: 3,
        pointsPerQuestion: 4,
        difficulty: 'hard',
      },
    ],
  }),

  buildPredefinedTemplate({
    id: 'tpl_sys_12_numeric_math',
    name: '12. Fiche Exercices numériques et mathématiques',
    description: 'Épreuve quantitative portant sur les chiffres, grandeurs, calculs, pourcentages et formules.',
    pedagogicalObjective:
      'Tester la précision du calcul, la manipulation d’ordres de grandeur, de pourcentages, de ratios et d’unités.',
    recommendedSubjects: ['Mathématiques', 'Physique', 'Chimie', 'Comptabilité', 'Statistiques'],
    category: 'category_c_reasoning',
    icon: '🧮',
    educationLevel: 'all',
    defaultDurationMinutes: 60,
    defaultMaxScore: 20,
    defaultDifficulty: 'advanced',
    difficultyDistribution: 'balanced',
    generalInstructions:
      '1) Durée : 1 heure — Calculatrice simple autorisée (téléphones interdits).\n2) Saisissez uniquement la valeur numérique attendue (décimal avec point ou virgule, ou fraction exacte) en tenant compte de l’unité indiquée.\n3) Posez vos calculs intermédiaires au brouillon et vérifiez l’ordre de grandeur.',
    footerNote: 'Respectez les unités demandées (%, €, FCFA, ans, heures, etc.) lors de la saisie.',
    printStyle: 'modern_school',
    sections: [
      {
        title: 'Partie I — Calculs et valeurs numériques exactes',
        instructions: 'Inscrivez la valeur numérique exacte dans la zone de réponse prévue.',
        questionType: 'numeric',
        questionCount: 6,
        pointsPerQuestion: 2.5,
        difficulty: 'medium',
      },
      {
        title: 'Partie II — Vérification quantitative (QCU)',
        instructions: 'Sélectionnez la valeur exacte correspondant à l’énoncé parmi les choix.',
        questionType: 'qcu',
        questionCount: 2,
        pointsPerQuestion: 2.5,
        difficulty: 'hard',
      },
    ],
  }),

  // ==========================================================================
  // CATÉGORIE D — ÉPREUVES VISUELLES ET PRATIQUES (13 à 17)
  // ==========================================================================
  buildPredefinedTemplate({
    id: 'tpl_sys_13_image_analysis',
    name: "13. Fiche Analyse d'image",
    description: 'Observation et commentaire de documents iconographiques, photographies ou figures.',
    pedagogicalObjective:
      'Développer la lecture critique de supports visuels (repérage d’éléments clés, contextualisation et interprétation).',
    recommendedSubjects: ['Histoire-Géo', 'Arts', 'SVT', 'Communication', 'Sécurité au travail'],
    category: 'category_d_visual_practical',
    icon: '🖼️',
    educationLevel: 'all',
    defaultDurationMinutes: 45,
    defaultMaxScore: 20,
    defaultDifficulty: 'intermediate',
    difficultyDistribution: 'balanced',
    generalInstructions:
      '1) Durée : 45 minutes — Travail individuel.\n2) Observez attentivement chaque document visuel et ses repères avant de répondre.\n3) Distinguez clairement ce que vous observez directement (Partie I) de votre interprétation à l’aide du cours (Partie II).',
    footerNote: 'Citez systématiquement les repères ou éléments observés sur le support iconographique.',
    printStyle: 'classic_framed',
    sections: [
      {
        title: 'Partie I — Observation et analyse de documents visuels',
        instructions: 'Identifiez les repères et légendes demandés sur les documents visuels.',
        questionType: 'image_question',
        questionCount: 4,
        pointsPerQuestion: 3,
        difficulty: 'medium',
      },
      {
        title: 'Partie II — Interprétation contextuelle',
        instructions:
          'Expliquez brièvement la signification ou la portée des éléments observés d’après le cours.',
        questionType: 'short_answer',
        questionCount: 4,
        pointsPerQuestion: 2,
        difficulty: 'medium',
      },
    ],
  }),

  buildPredefinedTemplate({
    id: 'tpl_sys_14_geo_map',
    name: '14. Fiche Lecture de carte géographique',
    description: 'Épreuve de repérage spatial, localisation sur fond de carte et questions géographiques.',
    pedagogicalObjective:
      'Évaluer la maîtrise des repères territoriaux, la lecture cartographique et la compréhension des dynamiques spatiales.',
    recommendedSubjects: ['Géographie', 'Histoire-Géo', 'Géopolitique', 'Aménagement', 'Tourisme'],
    category: 'category_d_visual_practical',
    icon: '🗺️',
    educationLevel: 'school',
    defaultDurationMinutes: 45,
    defaultMaxScore: 20,
    defaultDifficulty: 'intermediate',
    difficultyDistribution: 'balanced',
    generalInstructions:
      '1) Durée : 45 minutes — Crayons et règle autorisés pour l’édition papier.\n2) Partie I : identifiez avec exactitude chaque repère numéroté sur la carte (orthographe des toponymes exigée).\n3) Partie II : répondez aux questions de géographie associées au territoire étudié.',
    footerNote: 'Écrivez les noms géographiques (pays, régions, villes, cours d’eau) avec une majuscule.',
    printStyle: 'classic_framed',
    sections: [
      {
        title: 'Partie I — Localisation sur carte géographique',
        instructions: 'Nommez chaque zone, région ou repère numéroté sur le fond de carte.',
        questionType: 'geo_map',
        questionCount: 2,
        pointsPerQuestion: 5,
        difficulty: 'medium',
      },
      {
        title: 'Partie II — Questions géographiques associées',
        instructions: 'Sélectionnez la réponse exacte portant sur l’espace géographique étudié.',
        questionType: 'qcu',
        questionCount: 5,
        pointsPerQuestion: 2,
        difficulty: 'medium',
      },
    ],
  }),

  buildPredefinedTemplate({
    id: 'tpl_sys_15_science_diagram',
    name: '15. Fiche Schéma scientifique',
    description: 'Légendage de schémas scientifiques (SVT, Physique-Chimie, Technologie) et questions de fonction.',
    pedagogicalObjective:
      'Vérifier la connaissance anatomique, cellulaire, chimique ou technique des composants et la compréhension de leur rôle.',
    recommendedSubjects: ['SVT / Biologie', 'Physique-Chimie', 'Technologie', 'Anatomie', 'Mécanique'],
    category: 'category_d_visual_practical',
    icon: '🔬',
    educationLevel: 'school',
    defaultDurationMinutes: 45,
    defaultMaxScore: 20,
    defaultDifficulty: 'intermediate',
    difficultyDistribution: 'balanced',
    generalInstructions:
      '1) Durée : 45 minutes — Aucun document autorisé.\n2) Partie I : attribuez à chaque numéro du schéma sa légende scientifique exacte.\n3) Partie II : décrivez brièvement le rôle ou le principe de fonctionnement de chaque élément demandé.',
    footerNote: 'Utilisez exclusivement les termes scientifiques officiels du programme.',
    printStyle: 'modern_school',
    sections: [
      {
        title: 'Partie I — Schéma scientifique à légender',
        instructions: 'Associez chaque repère du schéma à sa légende exacte.',
        questionType: 'science_diagram',
        questionCount: 2,
        pointsPerQuestion: 5,
        difficulty: 'medium',
      },
      {
        title: 'Partie II — Rôle et fonctionnement des organes / composants',
        instructions:
          'Répondez avec précision aux questions sur le rôle et le fonctionnement des éléments.',
        questionType: 'short_answer',
        questionCount: 5,
        pointsPerQuestion: 2,
        difficulty: 'medium',
      },
    ],
  }),

  buildPredefinedTemplate({
    id: 'tpl_sys_16_table_completion',
    name: '16. Fiche Tableau à compléter',
    description: 'Tableaux comparatifs ou synthétiques comportant des cellules vides à renseigner par le candidat.',
    pedagogicalObjective:
      'Structurer les savoirs comparatifs en croisant concepts, caractéristiques, valeurs ou critères dans une grille organisée.',
    recommendedSubjects: ['Toutes matières', 'Physique-Chimie', 'Comptabilité', 'SVT', 'Histoire'],
    category: 'category_d_visual_practical',
    icon: '📊',
    educationLevel: 'all',
    defaultDurationMinutes: 45,
    defaultMaxScore: 20,
    defaultDifficulty: 'intermediate',
    difficultyDistribution: 'balanced',
    generalInstructions:
      '1) Durée : 45 minutes — Travail individuel sans document.\n2) Observez les intitulés de lignes et de colonnes de chaque tableau avant de compléter les cases vides.\n3) Inscrivez uniquement l’information ou le mot-clé correspondant au croisement ligne/colonne.',
    footerNote: 'Ne modifiez pas les cellules pré-remplies ; renseignez uniquement les cases à compléter.',
    printStyle: 'modern_school',
    sections: [
      {
        title: 'Tableaux synthétiques à compléter',
        instructions:
          'Complétez chaque cellule vide du tableau avec le terme ou la donnée exacte issue du cours.',
        questionType: 'table_question',
        questionCount: 4,
        pointsPerQuestion: 5,
        difficulty: 'medium',
      },
    ],
  }),

  buildPredefinedTemplate({
    id: 'tpl_sys_17_case_study',
    name: '17. Fiche Étude de cas pratique',
    description: 'Mise en situation professionnelle ou académique avec analyse structurée et livrable.',
    pedagogicalObjective:
      'Mobiliser les acquis théoriques sur un scénario concret pour poser un diagnostic et formuler des recommandations opérationnelles.',
    recommendedSubjects: ['Management', 'Qualité / HSE', 'Droit', 'Finance', 'Marketing', 'Santé'],
    category: 'category_d_visual_practical',
    icon: '💼',
    educationLevel: 'professional',
    defaultDurationMinutes: 90,
    defaultMaxScore: 20,
    defaultDifficulty: 'advanced',
    difficultyDistribution: 'advanced_majority',
    generalInstructions:
      '1) Durée : 1h30 — Référentiels autorisés uniquement si mentionné par le formateur.\n2) Partie I : identifiez les faits marquants, acteurs, risques ou indicateurs clés du cas.\n3) Partie II : rédigez une note professionnelle structurée (Diagnostic → Enjeux → Plan d’action priorisé).',
    footerNote: 'Justifiez chaque recommandation par des éléments concrets issus du contexte et du référentiel.',
    printStyle: 'university_formal',
    sections: [
      {
        title: 'Partie I — Diagnostic et repérage des enjeux',
        instructions:
          'Répondez de manière synthétique et factuelle aux questions de cadrage et de diagnostic.',
        questionType: 'short_answer',
        subVariant: 'case_study',
        questionCount: 4,
        pointsPerQuestion: 2,
        difficulty: 'medium',
      },
      {
        title: 'Partie II — Étude approfondie et recommandations',
        instructions:
          'Rédigez une réponse argumentée exposant votre analyse et vos recommandations opérationnelles.',
        questionType: 'essay',
        subVariant: 'case_study',
        questionCount: 3,
        pointsPerQuestion: 4,
        difficulty: 'hard',
      },
    ],
  }),

  // ==========================================================================
  // CATÉGORIE E — ÉPREUVES COMPLÈTES (18 à 23)
  // ==========================================================================
  buildPredefinedTemplate({
    id: 'tpl_sys_18_quick_quiz',
    name: '18. Contrôle rapide',
    description: 'Interrogation écrite de 15 à 20 minutes combinant Vrai/Faux et QCU pour un début de séance.',
    pedagogicalObjective:
      'Vérifier en début ou fin de séance la révision des notions essentielles de la leçon précédente.',
    recommendedSubjects: ['Toutes matières', 'Collège', 'Lycée', 'Formation continue'],
    category: 'category_e_complete_exams',
    icon: '⚡',
    educationLevel: 'school',
    defaultDurationMinutes: 15,
    defaultMaxScore: 20,
    defaultDifficulty: 'easy',
    difficultyDistribution: 'easy_majority',
    generalInstructions:
      '1) Durée : 15 minutes strictes — Sans document ni trousse connectée.\n2) Partie I : cochez Vrai ou Faux.\n3) Partie II : cochez l’unique bonne réponse.\n4) Relisez rapidement avant le signal de fin.',
    footerNote: 'Interrogation flash : aucune rature tolérée sur les cases à cocher.',
    printStyle: 'classic_framed',
    sections: [
      {
        title: 'Partie I — Vrai ou Faux',
        instructions: 'Indiquez si chaque affirmation est Vraie ou Fausse.',
        questionType: 'true_false',
        questionCount: 5,
        pointsPerQuestion: 2,
        difficulty: 'easy',
      },
      {
        title: 'Partie II — Questions à Choix Unique',
        instructions: 'Sélectionnez l’unique proposition exacte pour chaque question.',
        questionType: 'qcu',
        questionCount: 5,
        pointsPerQuestion: 2,
        difficulty: 'easy',
      },
    ],
  }),

  buildPredefinedTemplate({
    id: 'tpl_sys_19_standard_eval',
    name: '19. Évaluation standard',
    description: 'Devoir surveillé équilibré en 3 parties : QCU, Texte à trous et Réponses courtes.',
    pedagogicalObjective:
      'Évaluer progressivement la reconnaissance (QCU), la restitution lexicale (à trous) et l’expression brève (réponses courtes).',
    recommendedSubjects: ['Toutes matières', 'Collège', 'Lycée', 'Licence'],
    category: 'category_e_complete_exams',
    icon: '📋',
    educationLevel: 'school',
    defaultDurationMinutes: 60,
    defaultMaxScore: 20,
    defaultDifficulty: 'intermediate',
    difficultyDistribution: 'balanced',
    generalInstructions:
      '1) Durée : 1 heure — Documents et appareils électroniques interdits.\n2) Lisez l’ensemble du sujet pendant 3 minutes puis traitez les trois parties dans l’ordre ou à votre rythme.\n3) Barème total sur 20 points réparti entre les 3 parties (9 pts + 6 pts + 5 pts).',
    footerNote: 'Devoir surveillé officiel — Pensez à vérifier toutes vos réponses avant la remise.',
    printStyle: 'modern_school',
    showWordBank: true,
    sections: [
      {
        title: 'Partie I — Vérification des connaissances (QCU)',
        instructions: 'Cochez ou entourez l’unique bonne réponse pour chaque question.',
        questionType: 'qcu',
        questionCount: 6,
        pointsPerQuestion: 1.5,
        difficulty: 'easy',
      },
      {
        title: 'Partie II — Maîtrise des notions (Texte à trous)',
        instructions: 'Complétez chaque énoncé avec le terme exact issu du cours.',
        questionType: 'fill_blank',
        questionCount: 3,
        pointsPerQuestion: 2,
        difficulty: 'medium',
      },
      {
        title: 'Partie III — Questions à réponses courtes',
        instructions: 'Répondez avec précision et concision dans les espaces prévus.',
        questionType: 'short_answer',
        questionCount: 2,
        pointsPerQuestion: 2.5,
        difficulty: 'medium',
      },
    ],
  }),

  buildPredefinedTemplate({
    id: 'tpl_sys_20_composite_exam',
    name: '20. Épreuve composée',
    description: 'Format officiel en 4 exercices progressifs : Texte à trous, Association, Vrai/Faux et Questions ouvertes.',
    pedagogicalObjective:
      'Offrir une évaluation sommative complète mobilisant quatre modalités complémentaires de restitution et de raisonnement.',
    recommendedSubjects: ['Toutes matières', 'Collège', 'Lycée', 'Concours administratifs'],
    category: 'category_e_complete_exams',
    icon: '🏛️',
    educationLevel: 'school',
    defaultDurationMinutes: 90,
    defaultMaxScore: 20,
    defaultDifficulty: 'intermediate',
    difficultyDistribution: 'balanced',
    generalInstructions:
      '1) Durée : 1h30 — Épreuve individuelle sans document.\n2) Les quatre exercices sont obligatoires et notés respectivement sur 4, 4, 4 et 8 points.\n3) Soignez l’orthographe, la lisibilité et l’argumentation dans l’exercice 4.',
    footerNote: 'Épreuve composée en 4 exercices — Gérez votre temps (~20 min par exercice + 10 min de relecture).',
    printStyle: 'modern_school',
    showWordBank: true,
    sections: [
      {
        title: 'Exercice 1 — Compléter les énoncés (4 pts)',
        instructions: 'Complétez chaque phrase avec le terme exact attendu.',
        questionType: 'fill_blank',
        questionCount: 4,
        pointsPerQuestion: 1,
        difficulty: 'easy',
      },
      {
        title: 'Exercice 2 — Association de notions (4 pts)',
        instructions: 'Associez chaque élément de la Colonne A à sa correspondance dans la Colonne B.',
        questionType: 'matching',
        questionCount: 2,
        pointsPerQuestion: 2,
        difficulty: 'medium',
      },
      {
        title: 'Exercice 3 — Vrai ou Faux (4 pts)',
        instructions: 'Indiquez pour chaque affirmation si elle est Vraie ou Fausse.',
        questionType: 'true_false',
        questionCount: 4,
        pointsPerQuestion: 1,
        difficulty: 'easy',
      },
      {
        title: 'Exercice 4 — Questions d’approfondissement (8 pts)',
        instructions: 'Répondez de façon complète, précise et justifiée aux questions suivantes.',
        questionType: 'short_answer',
        questionCount: 4,
        pointsPerQuestion: 2,
        difficulty: 'hard',
      },
    ],
  }),

  buildPredefinedTemplate({
    id: 'tpl_sys_21_final_exam',
    name: '21. Examen final',
    description: 'Grand examen semestriel ou annuel (Scolaire / Universitaire) combinant QCU, Analyse et Dissertation.',
    pedagogicalObjective:
      'Évaluer de façon certificative l’ensemble du programme : connaissances de base, analyse conceptuelle et synthèse argumentée.',
    recommendedSubjects: ['Université / Grandes Écoles', 'Lycée (Terminale)', 'Concours', 'Toutes disciplines'],
    category: 'category_e_complete_exams',
    icon: '🎓',
    educationLevel: 'university',
    defaultDurationMinutes: 120,
    defaultMaxScore: 20,
    defaultDifficulty: 'advanced',
    difficultyDistribution: 'advanced_majority',
    generalInstructions:
      '1) Durée : 2 heures — Examen terminal officiel. Aucun document ni outil numérique autorisé sauf mention explicite.\n2) Répartition indicative du temps : Section A (25 min), Section B (35 min), Section C (50 min), Relecture (10 min).\n3) La qualité de l’expression écrite, la rigueur du plan et la pertinence des exemples sont évaluées.',
    footerNote: 'Examen final officiel — Toute fraude ou tentative de communication entraîne l’annulation immédiate de l’épreuve.',
    printStyle: 'university_formal',
    sections: [
      {
        title: 'SECTION A — Questions à Choix Unique (6 pts)',
        instructions: 'Répondez à toutes les questions. Une seule proposition est exacte par item.',
        questionType: 'qcu',
        questionCount: 6,
        pointsPerQuestion: 1,
        difficulty: 'medium',
      },
      {
        title: 'SECTION B — Questions Analytiques & Réponses Courtes (6 pts)',
        instructions: 'Définissez et expliquez avec rigueur scientifique les notions demandées.',
        questionType: 'short_answer',
        questionCount: 3,
        pointsPerQuestion: 2,
        difficulty: 'medium',
      },
      {
        title: 'SECTION C — Dissertation / Développement Structuré (8 pts)',
        instructions:
          'Traitez chaque sujet de synthèse avec une introduction (problématique), un développement argumenté et une conclusion.',
        questionType: 'essay',
        questionCount: 2,
        pointsPerQuestion: 4,
        difficulty: 'hard',
      },
    ],
  }),

  buildPredefinedTemplate({
    id: 'tpl_sys_22_reading_eval',
    name: '22. Évaluation de compréhension',
    description: 'Bilan complet de lecture et d’assimilation d’un chapitre ou support pédagogique.',
    pedagogicalObjective:
      'Mesurer l’assimilation globale d’un chapitre : repérage des idées maîtresses, vocabulaire exact et capacité de synthèse personnelle.',
    recommendedSubjects: ['Français', 'Langues', 'Histoire-Géo', 'Sciences sociales', 'Culture générale'],
    category: 'category_e_complete_exams',
    icon: '📘',
    educationLevel: 'all',
    defaultDurationMinutes: 60,
    defaultMaxScore: 20,
    defaultDifficulty: 'intermediate',
    difficultyDistribution: 'balanced',
    generalInstructions:
      '1) Durée : 1 heure — Répondez en vous appuyant exclusivement sur les notions du document étudié.\n2) Partie I (10 pts) : repérage rapide par QCU.\n3) Partie II (6 pts) : restitution de vocabulaire et de faits précis.\n4) Partie III (4 pts) : synthèse rédigée avec vos propres mots sans recopier mot à mot.',
    footerNote: 'Valorisez la reformulation claire et fidèle aux idées du document.',
    printStyle: 'classic_framed',
    sections: [
      {
        title: 'Partie I — Repérage des idées essentielles (QCU)',
        instructions: 'Sélectionnez la proposition qui traduit fidèlement l’idée du document.',
        questionType: 'qcu',
        questionCount: 5,
        pointsPerQuestion: 2,
        difficulty: 'easy',
      },
      {
        title: 'Partie II — Vocabulaire et faits précis',
        instructions: 'Donnez les termes, dates ou valeurs exactes demandées.',
        questionType: 'short_answer',
        questionCount: 3,
        pointsPerQuestion: 2,
        difficulty: 'medium',
      },
      {
        title: 'Partie III — Synthèse personnelle',
        instructions:
          'Expliquez l’idée directrice et les apports majeurs du document avec vos propres mots.',
        questionType: 'essay',
        questionCount: 1,
        pointsPerQuestion: 4,
        difficulty: 'hard',
      },
    ],
  }),

  buildPredefinedTemplate({
    id: 'tpl_sys_23_pro_assessment',
    name: '23. Épreuve professionnelle',
    description: 'Certification de compétences professionnelles : QCM métiers, procédures ordonnées et cas pratique.',
    pedagogicalObjective:
      'Valider les compétences opérationnelles en situation métier : maîtrise réglementaire (QCM), respect des procédures et plan d’action.',
    recommendedSubjects: ['Formation continue', 'Qualité / ISO', 'RH / Management', 'Informatique', 'Santé / Sécurité'],
    category: 'category_e_complete_exams',
    icon: '🏅',
    educationLevel: 'professional',
    defaultDurationMinutes: 75,
    defaultMaxScore: 20,
    defaultDifficulty: 'advanced',
    difficultyDistribution: 'balanced',
    generalInstructions:
      '1) Durée : 1h15 — Épreuve de certification professionnelle.\n2) Volet 1 (8 pts) : cochez toutes les réponses conformes aux normes et référentiels.\n3) Volet 2 (6 pts) : rétablissez l’ordre exact des procédures opérationnelles.\n4) Volet 3 (6 pts) : proposez un diagnostic et un plan d’action réaliste face à la situation décrite.',
    footerNote: 'Certification professionnelle — Justifiez vos choix par les bonnes pratiques du métier.',
    printStyle: 'university_formal',
    sections: [
      {
        title: 'Volet 1 — Maîtrise réglementaire et technique (QCM)',
        instructions: 'Cochez toutes les propositions conformes aux exigences et normes métier.',
        questionType: 'qcm',
        questionCount: 4,
        pointsPerQuestion: 2,
        difficulty: 'medium',
      },
      {
        title: 'Volet 2 — Chronologie des procédures opérationnelles',
        instructions:
          'Remettez les étapes de la procédure dans leur ordre d’exécution exact (du n° 1 au dernier).',
        questionType: 'ordering',
        questionCount: 2,
        pointsPerQuestion: 3,
        difficulty: 'medium',
      },
      {
        title: 'Volet 3 — Mise en situation professionnelle',
        instructions:
          'Analysez la situation décrite, identifiez les écarts et présentez votre plan d’action structuré.',
        questionType: 'essay',
        questionCount: 2,
        pointsPerQuestion: 3,
        difficulty: 'hard',
      },
    ],
  }),
];

