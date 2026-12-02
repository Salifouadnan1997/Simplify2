/**
 * SIMPLIFY — MOTEUR INTELLIGENT DE COMPRÉHENSION ET D'APPROFONDISSEMENT DES DOCUMENTS
 *
 * RÈGLE ABSOLUE : 100 % INTERNE À SIMPLIFY — ZÉRO IA GÉNÉRATIVE EXTERNE.
 * Ce moteur réalise :
 * 1. L'analyse structurelle et sémantique intégrale du document (chapitres, sous-chapitres,
 *    paragraphes, listes, définitions, décodage sémantique des tableaux En-tête ↔ Cellule).
 * 2. La construction du Graphe de Compréhension Documentaire (DocumentKnowledgeGraph) partagé
 *    entre l'Apprentissage, le Guide d'étude, les Cartes mémoire, le Q&R et le Quiz.
 * 3. La détection dynamique des termes techniques et difficiles (rareté lexicale IDF + morphologie
 *    gréco-latine/technique + lexique de spécialité).
 * 4. La génération des 9 blocs pédagogiques par niveau (Débutant / Intermédiaire / Avancé) en
 *    distinguant clairement : (a) Ce que dit le document, (b) L'explication simplifiée, et
 *    (c) L'approfondissement complémentaire vérifié.
 * 5. Les 6 commandes interactives d'accompagnement de l'apprenant avec mémoire contextuelle.
 * 6. La remédiation pédagogique détaillée lorsqu'un apprenant se trompe à une question de Quiz.
 */

import {
  parseDocumentIntoSections,
  extractFactsFromSections,
  normalizeToken,
  computeJaccardSimilarity,
  type ParsedSection,
  type ExtractedFact,
} from './quizGeneratorEngine.ts';
import type { VerifiedDocumentarySource } from './documentarySearchService.ts';

export type LearnerComprehensionLevel = 'beginner' | 'intermediate' | 'advanced';

export type ThematicDomain =
  | 'Qualité & Gestion industrielle'
  | 'Droit, Contrat & Administration'
  | 'Économie, Finance & Gestion'
  | 'Informatique & Systèmes numériques'
  | 'Santé, Médecine & Prévention'
  | 'Sciences, Technique & Ingénierie'
  | 'Formation, Pédagogie & Culture générale';

export interface DecodedTableSummary {
  tableIndex: number;
  reference: string;
  headers: string[];
  rowCount: number;
  interpretedRows: string[];
  pedagogicalMeaning: string;
}

export interface ConceptRelationEdge {
  id: string;
  sourceConcept: string;
  relationType:
    | 'définit'
    | 'cause → conséquence'
    | 'exige la condition'
    | 'illustré par'
    | 'mesuré par'
    | 'relié au chapitre';
  targetConcept: string;
  explanation: string;
  reference: string;
}

export interface TechnicalTermAnalysis {
  term: string;
  category: 'acronyme' | 'terme_technique' | 'vocabulaire_soutenu' | 'concept_cle';
  simpleDefinition: string;
  intermediateExplanation: string;
  advancedPrecision: string;
  concreteExample: string;
  analogy: string;
  reference: string;
  sourceSentence: string;
}

export interface ComprehensionCheckQuestion {
  id: string;
  question: string;
  expectedKeyPoints: string[];
  modelAnswer: string;
  hint: string;
  reference: string;
}

export interface NineBlockPedagogicalExplanation {
  // 1. Explication simple
  simpleExplanation: string;
  // 2. Explication détaillée (fonctionnement et raisonnement étape par étape)
  detailedStepByStep: string[];
  // 3. Définitions simplifiées des mots techniques
  technicalTermsDefinitions: TechnicalTermAnalysis[];
  // 4. Exemples concrets de la vie quotidienne
  concreteDailyExamples: string[];
  // 5. Analogies parlantes (« C'est comme... »)
  speakingAnalogies: string[];
  // 6. Approfondissement au-delà du document (clairement distingué du document original)
  deepeningBeyondDocument: {
    whatDocumentSays: string;
    pedagogicalDeepening: string[];
    verifiedExternalSources: VerifiedDocumentarySource[];
  };
  // 7. Points essentiels à retenir
  essentialTakeaways: string[];
  // 8. Erreurs et confusions fréquentes à éviter
  commonMistakesAndConfusions: Array<{
    mistake: string;
    correction: string;
  }>;
  // 9. Vérification de compréhension
  comprehensionCheckQuestions: ComprehensionCheckQuestion[];
}

export interface DocumentKnowledgeGraph {
  documentTitle: string;
  mainSubject: string;
  thematicDomain: ThematicDomain;
  learnerLevel: LearnerComprehensionLevel;
  pedagogicalObjectives: string[];
  prerequisites: string[];
  essentialConcepts: Array<{
    concept: string;
    simpleMeaning: string;
    whyItMatters: string;
    reference: string;
  }>;
  secondaryNotions: string[];
  technicalTerms: TechnicalTermAnalysis[];
  conceptRelations: ConceptRelationEdge[];
  decodedTables: DecodedTableSummary[];
  documentExamples: string[];
  difficultPoints: Array<{
    title: string;
    whyDifficult: string;
    stepByStepClarification: string;
    reference: string;
  }>;
  answeredQuestions: Array<{
    question: string;
    answer: string;
    reference: string;
  }>;
  contextKeywords: string[];
  nineBlocksGlobal: NineBlockPedagogicalExplanation;
  sectionPedagogicalBlocks: Array<{
    sectionIndex: number;
    reference: string;
    heading: string;
    whatDocumentSays: string;
    simplifiedExplanation: string;
    stepByStepReasoning: string[];
    concreteExample: string;
    analogy: string;
    commonMistake: string;
    deepeningNote: string;
    selfCheckQuestion: ComprehensionCheckQuestion;
  }>;
}

export type InteractiveLearnerCommandType =
  | 'simplify_more'
  | 'give_example'
  | 'deepen_notion'
  | 'explain_term'
  | 'make_comparison'
  | 'check_understanding';

export interface InteractiveConversationTurn {
  id: string;
  commandType: InteractiveLearnerCommandType;
  userPromptLabel: string;
  targetConcept: string;
  whatDocumentSays: string;
  simplifiedExplanation: string;
  concreteExampleOrAnalogy: string;
  deepeningContent: string;
  followUpQuestions?: ComprehensionCheckQuestion[];
  sources: VerifiedDocumentarySource[];
  createdAt: string;
}

export interface QuizWrongAnswerRemediation {
  whyChosenIsWrong: string;
  correctAnswerReminder: string;
  conceptSimplifiedExplanation: string;
  concreteAnalogy: string;
  sourceReference: string;
  sourceExcerpt: string;
}

// ============================================================================
// 1. DÉTECTION DU DOMAINE THÉMATIQUE ET DES PRÉREQUIS
// ============================================================================

const DOMAIN_SIGNATURES: Array<{
  domain: ThematicDomain;
  keywords: string[];
  prerequisites: string[];
  analogiesBank: string[];
  commonMistakes: Array<{ mistake: string; correction: string }>;
}> = [
  {
    domain: 'Qualité & Gestion industrielle',
    keywords: [
      'qualite', 'non-qualite', 'conformite', 'non-conformite', 'anomalie', 'defaut', 'iso',
      'controle', 'processus', 'rebut', 'retouche', 'corrective', 'preventive', 'audit',
      'traçabilite', 'tracabilite', 'indicateur', 'client', 'production', 'dysfonctionnement',
    ],
    prerequisites: [
      'Comprendre la différence entre un produit conforme (qui respecte le cahier des charges) et un défaut.',
      'Distinguer une cause (ce qui provoque le problème) et une conséquence (l’effet visible chez le client).',
    ],
    analogiesBank: [
      "C'est comme en cuisine professionnelle : vérifier la température du four avant d'enfourner est une action préventive, tandis que refaire un plat brûlé avant qu'il n'arrive sur la table du client est une correction de non-qualité.",
      "C'est comme le contrôle technique d'une voiture : il permet de détecter les usures invisibles avant qu'elles ne provoquent une panne sur l'autoroute.",
    ],
    commonMistakes: [
      {
        mistake: 'Confondre « correction immédiate » (réparer le défaut visible) et « action corrective » (éliminer la cause racine pour que le défaut ne revienne plus).',
        correction: 'Une correction répare le produit touché tout de suite, tandis qu’une action corrective modifie la méthode de travail pour empêcher la répétition du problème.',
      },
      {
        mistake: 'Croire que la non-qualité ne coûte que le prix de la pièce jetée.',
        correction: 'La non-qualité inclut aussi le temps perdu, les retards de livraison, la gestion des réclamations et la perte de confiance des clients.',
      },
    ],
  },
  {
    domain: 'Droit, Contrat & Administration',
    keywords: [
      'contrat', 'article', 'clause', 'obligation', 'droit', 'loi', 'decret', 'arrete',
      'resiliation', 'litige', 'juridique', 'responsabilite', 'stipule', 'nonobstant',
      'recevabilite', 'eligibilite', 'candidat', 'dossier', 'delai', 'sanction', 'preavis',
    ],
    prerequisites: [
      'Identifier clairement les parties concernées (qui s’engage envers qui).',
      'Repérer les conditions obligatoires (« doit », « sous peine de ») et les délais chiffrés.',
    ],
    analogiesBank: [
      "C'est comme le code de la route : il fixe à l'avance ce qui est autorisé, les priorités à respecter et les sanctions précises en cas de non-respect.",
      "C'est comme une réservation de billet d'avion avec conditions : tant que vous respectez l'heure d'enregistrement et les pièces demandées, votre place est garantie.",
    ],
    commonMistakes: [
      {
        mistake: 'Confondre une simple recommandation (« peut », « il est conseillé ») avec une condition éliminatoire (« doit impérativement », « sous peine de rejet »).',
        correction: 'Vérifiez toujours le verbe utilisé dans le document : une obligation stricte n’admet aucune exception sans justificatif prévu.',
      },
      {
        mistake: 'Oublier la date de point de départ d’un délai (date d’envoi vs date de réception).',
        correction: 'Dans les textes administratifs et contractuels, le délai court à partir d’un événement précis mentionné dans la clause.',
      },
    ],
  },
  {
    domain: 'Économie, Finance & Gestion',
    keywords: [
      'budget', 'tresorerie', 'bilan', 'chiffre', 'affaire', 'rentabilite', 'investissement',
      'amortissement', 'cout', 'depense', 'recette', 'facture', 'marge', 'fiscal', 'comptable',
    ],
    prerequisites: [
      'Distinguer une recette (entrée d’argent) et une charge ou dépense (sortie d’argent).',
      'Comprendre un pourcentage d’évolution ou de répartition sur un total de 100 %.',
    ],
    analogiesBank: [
      "C'est comme la gestion du budget familial mensuel : il faut payer les charges fixes (loyer, électricité) avant de calculer ce qu'il reste pour épargner ou investir.",
      "C'est comme un château d'eau : les revenus sont l'eau qui entre, les dépenses sont l'eau qui sort, et la trésorerie est le niveau d'eau disponible à l'instant présent.",
    ],
    commonMistakes: [
      {
        mistake: 'Confondre le chiffre d’affaires (total des ventes) et le bénéfice net (ce qu’il reste réellement après avoir payé toutes les charges).',
        correction: 'Un chiffre d’affaires élevé peut cacher une perte si les coûts de production dépassent le prix de vente.',
      },
    ],
  },
  {
    domain: 'Informatique & Systèmes numériques',
    keywords: [
      'algorithme', 'donnees', 'serveur', 'reseau', 'logiciel', 'application', 'securite',
      'base de donnees', 'interface', 'utilisateur', 'protocole', 'architecture', 'code',
    ],
    prerequisites: [
      'Comprendre le schéma Entrée (données reçues) → Traitement (règles appliquées) → Sortie (résultat affiché).',
    ],
    analogiesBank: [
      "C'est comme une recette de cuisine exécutée à la lettre : les ingrédients sont les données d'entrée, les étapes de préparation sont l'algorithme, et le plat servi est le résultat.",
    ],
    commonMistakes: [
      {
        mistake: 'Penser qu’un système automatique devine l’intention sans règle précise.',
        correction: 'Chaque étape dépend de conditions logiques exactes définies dans l’architecture.',
      },
    ],
  },
  {
    domain: 'Santé, Médecine & Prévention',
    keywords: [
      'sante', 'patient', 'maladie', 'symptome', 'diagnostic', 'traitement', 'prevention',
      'prophylaxie', 'hygiene', 'infection', 'clinique', 'medical', 'risque', 'protocole',
    ],
    prerequisites: [
      'Distinguer un symptôme (signe observable) et la cause biologique ou environnementale.',
    ],
    analogiesBank: [
      "C'est comme un voyant lumineux sur le tableau de bord d'une voiture : le voyant est le symptôme qui alerte, mais le diagnostic consiste à ouvrir le capot pour trouver la pièce défaillante.",
    ],
    commonMistakes: [
      {
        mistake: 'Arrêter les mesures de prévention dès que les signes visibles disparaissent.',
        correction: 'Le respect complet du protocole et des durées indiquées est indispensable pour éviter les rechutes ou contaminations.',
      },
    ],
  },
];

export function detectThematicDomain(rawText: string, documentTitle?: string): {
  domain: ThematicDomain;
  prerequisites: string[];
  analogiesBank: string[];
  commonMistakes: Array<{ mistake: string; correction: string }>;
} {
  const norm = normalizeToken(`${documentTitle || ''} ${rawText.slice(0, 12000)}`);
  let bestMatch = DOMAIN_SIGNATURES[0];
  let maxScore = 0;

  for (const sig of DOMAIN_SIGNATURES) {
    let score = 0;
    for (const kw of sig.keywords) {
      const regex = new RegExp(`\\b${kw}\\b`, 'gi');
      const count = (norm.match(regex) || []).length;
      if (count > 0) {
        score += 3 + Math.min(count, 8);
      }
    }
    if (score > maxScore) {
      maxScore = score;
      bestMatch = sig;
    }
  }

  if (maxScore < 4) {
    return {
      domain: 'Formation, Pédagogie & Culture générale',
      prerequisites: [
        'Lire attentivement le titre et les sous-titres pour repérer le plan logique de l’auteur.',
        'Identifier les mots-clés qui reviennent dans plusieurs sections du document.',
      ],
      analogiesBank: [
        "C'est comme construire une maison : les définitions de base sont les fondations, les chapitres forment les murs porteurs, et la synthèse finale est le toit qui relie l'ensemble.",
        "C'est comme assembler un puzzle : on commence par comprendre l'image générale sur la boîte (le sujet principal) avant d'emboîter les pièces détail par détail.",
      ],
      commonMistakes: [
        {
          mistake: 'Apprendre des phrases par cœur sans comprendre le lien de cause à effet entre les idées.',
          correction: 'Reformulez toujours chaque idée avec vos propres mots et posez-vous la question : « Pourquoi l’auteur précise-t-il cette règle ? »',
        },
        {
          mistake: 'Ignorer les chiffres, seuils ou conditions particulières mentionnés en fin de paragraphe.',
          correction: 'Les précisions chiffrées et les conditions (« à condition que », « sauf si ») sont essentielles pour appliquer correctement la notion.',
        },
      ],
    };
  }

  return bestMatch;
}

// ============================================================================
// 2. DÉCODAGE SÉMANTIQUE DES TABLEAUX (EN-TÊTE DE COLONNE ↔ VALEUR DE CELLULE)
// ============================================================================

export function decodeTablesFromDocumentText(rawText: string): DecodedTableSummary[] {
  const lines = String(rawText || '').split('\n');
  const tables: DecodedTableSummary[] = [];
  let currentRef = 'Section 1';
  let buffer: string[] = [];

  const flushTableBuffer = () => {
    if (buffer.length < 2) {
      buffer = [];
      return;
    }
    const parsedRows = buffer
      .map((line) =>
        line
          .replace(/^\||\|$/g, '')
          .split(/\||\t/)
          .map((cell) => cell.trim())
          .filter(Boolean)
      )
      .filter((row) => row.length >= 2 && !row.every((c) => /^[-:]+$/.test(c)));

    if (parsedRows.length >= 2) {
      const headers = parsedRows[0];
      const dataRows = parsedRows.slice(1);
      const interpretedRows: string[] = [];

      for (const row of dataRows.slice(0, 8)) {
        const pairs: string[] = [];
        for (let c = 0; c < Math.min(headers.length, row.length); c++) {
          if (headers[c] && row[c]) {
            pairs.push(`${headers[c]} : ${row[c]}`);
          }
        }
        if (pairs.length > 0) {
          interpretedRows.push(pairs.join(' • '));
        }
      }

      if (interpretedRows.length > 0) {
        tables.push({
          tableIndex: tables.length + 1,
          reference: currentRef,
          headers,
          rowCount: dataRows.length,
          interpretedRows,
          pedagogicalMeaning: `Ce tableau croise ${headers.length} critères (${headers.join(
            ', '
          )}) sur ${dataRows.length} ligne(s) pour comparer ou synthétiser les données de ${currentRef}.`,
        });
      }
    }
    buffer = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    const pageMatch = line.match(/^---\s*Page\s+(\d+)\s*---$/i);
    if (pageMatch) {
      flushTableBuffer();
      currentRef = `Page ${pageMatch[1]}`;
      continue;
    }
    const isTableLine =
      (line.includes('|') && line.split('|').filter(Boolean).length >= 2) ||
      (line.includes('\t') && line.split('\t').filter(Boolean).length >= 2);

    if (isTableLine) {
      buffer.push(line);
    } else {
      flushTableBuffer();
    }
  }
  flushTableBuffer();

  return tables;
}

// ============================================================================
// 3. DÉTECTION DYNAMIQUE DES TERMES TECHNIQUES ET CONCEPTS DIFFICILES
// ============================================================================

const BUILTIN_TECHNICAL_DICTIONARY: Record<
  string,
  {
    simple: string;
    intermediate: string;
    advanced: string;
    example: string;
    analogy: string;
  }
> = {
  'non-qualité': {
    simple: 'Défaut, erreur ou écart entre ce qui était prévu et le résultat réel.',
    intermediate:
      'Ensemble des dysfonctionnements et écarts par rapport au cahier des charges qui génèrent des coûts supplémentaires et de l’insatisfaction.',
    advanced:
      'Déviation mesurable par rapport aux exigences normatives (ISO 9001), regroupant les coûts d’anomalies internes (rebuts, retouches) et externes (SAV, pénalités).',
    example:
      'Un colis livré avec deux jours de retard ou un produit dont l’emballage est abîmé est un cas concret de non-qualité.',
    analogy:
      'C’est comme commander un vêtement taille M et recevoir une taille XL : le produit existe, mais il ne correspond pas au besoin demandé.',
  },
  'non-conformité': {
    simple: 'Problème ou élément qui ne respecte pas une règle obligatoire.',
    intermediate:
      'Non-satisfaction d’une exigence spécifiée dans une norme, un contrat ou une procédure interne.',
    advanced:
      'Écart documenté lors d’un contrôle ou d’un audit nécessitant un traitement curatif immédiat et une analyse des causes racines.',
    example:
      'Une pièce mécanique qui mesure 12 mm au lieu des 10 mm exigés sur le plan technique.',
    analogy:
      'C’est comme une photo d’identité refusée à la mairie parce que le fond n’est pas de la bonne couleur réglementaire.',
  },
  'action corrective': {
    simple: 'Solution mise en place pour éliminer la cause d’un problème afin qu’il ne revienne plus.',
    intermediate:
      'Mesure prise après l’analyse d’une anomalie pour supprimer sa cause profonde et empêcher sa récurrence.',
    advanced:
      'Processus systématique post-incident modifiant le mode opératoire ou le système de management pour éradiquer la cause racine.',
    example:
      'Après plusieurs erreurs de saisie, ajouter une vérification automatique dans le formulaire pour bloquer les fautes futures.',
    analogy:
      'Si vous glissez sur une flaque d’eau, éponger le sol est une simple correction ; réparer le tuyau qui fuit au plafond est l’action corrective.',
  },
  'action préventive': {
    simple: 'Précaution prise à l’avance pour empêcher un problème d’apparaître.',
    intermediate:
      'Mesure anticipée visant à éliminer la cause d’une non-conformité potentielle avant même qu’elle ne survienne.',
    advanced:
      'Dispositif proactif issu de l’analyse des risques (AMDEC) réduisant la probabilité d’occurrence d’une défaillance.',
    example:
      'Faire réviser les freins du camion tous les 10 000 km avant qu’une panne ne se produise.',
    analogy:
      'C’est comme se brosser les dents chaque jour pour éviter d’avoir une carie.',
  },
  traçabilité: {
    simple: 'Possibilité de suivre l’histoire complète d’un produit ou d’un dossier étape par étape.',
    intermediate:
      'Capacité à retrouver l’historique, l’utilisation ou la localisation d’un article ou d’une opération grâce à des enregistrements.',
    advanced:
      'Chaîne d’identification ascendante et descendante garantissant l’auditabilité complète des flux physiques et informationnels.',
    example:
      'Le numéro de lot sur un pot de yaourt qui permet de savoir dans quelle ferme le lait a été collecté et à quelle date.',
    analogy:
      'C’est comme le suivi GPS d’un colis postal qui indique chaque ville traversée depuis l’expéditeur jusqu’à votre boîte aux lettres.',
  },
  dysfonctionnement: {
    simple: 'Panne, blocage ou mauvais fonctionnement dans une machine ou une organisation.',
    intermediate:
      'Altération du fonctionnement normal d’un système, d’un service ou d’un équipement empêchant d’atteindre le résultat attendu.',
    advanced:
      'Perturbation opérationnelle dégradant la performance nominale d’un processus.',
    example:
      'Une imprimante qui bloque le papier ou un service client qui met 48 heures à répondre au lieu de 2 heures.',
    analogy:
      'C’est comme un grain de sable dans les rouages d’une montre qui fait retarder les aiguilles.',
  },
  prophylaxie: {
    simple: 'Ensemble des moyens utilisés pour éviter l’apparition ou la propagation d’une maladie.',
    intermediate:
      'Mesures préventives médicales ou sanitaires destinées à protéger une population contre une pathologie.',
    advanced:
      'Stratégie sanitaire primaire ou secondaire visant à interrompre la chaîne épidémiologique de transmission.',
    example:
      'Le lavage régulier des mains, la désinfection du matériel et la vaccination.',
    analogy:
      'C’est comme installer une moustiquaire aux fenêtres avant la saison des pluies pour empêcher les moustiques d’entrer.',
  },
  nonobstant: {
    simple: 'Malgré cela (sans être empêché par).',
    intermediate: 'Locution juridique signifiant « en dépit de » ou « sans avoir égard à ».',
    advanced: 'Clause dérogatoire primant sur une disposition antérieure ou générale.',
    example: '« Nonobstant toute clause contraire » veut dire : « Même si un autre passage dit l’inverse, c’est cette règle qui s’applique ».',
    analogy: 'C’est comme un laissez-passer prioritaire qui permet de passer même quand la porte habituelle est fermée.',
  },
};

export function extractDynamicTechnicalTerms(
  sections: ParsedSection[],
  facts: ExtractedFact[],
  domainInfo: ReturnType<typeof detectThematicDomain>
): TechnicalTermAnalysis[] {
  const results = new Map<string, TechnicalTermAnalysis>();

  // 1. Chercher les termes du dictionnaire technique présents dans le document
  const fullTextLower = sections
    .map((s) => `${s.heading} ${s.sentences.join(' ')} ${s.bulletItems.join(' ')}`)
    .join(' ')
    .toLowerCase();

  for (const [termKey, entry] of Object.entries(BUILTIN_TECHNICAL_DICTIONARY)) {
    if (fullTextLower.includes(termKey.toLowerCase())) {
      const matchedSection =
        sections.find((s) =>
          `${s.heading} ${s.sentences.join(' ')}`.toLowerCase().includes(termKey.toLowerCase())
        ) || sections[0];
      const sourceSent =
        matchedSection?.sentences.find((st) => st.toLowerCase().includes(termKey.toLowerCase())) ||
        matchedSection?.heading ||
        '';

      results.set(normalizeToken(termKey), {
        term: termKey.charAt(0).toUpperCase() + termKey.slice(1),
        category: 'terme_technique',
        simpleDefinition: entry.simple,
        intermediateExplanation: entry.intermediate,
        advancedPrecision: entry.advanced,
        concreteExample: entry.example,
        analogy: entry.analogy,
        reference: matchedSection?.reference || 'Section 1',
        sourceSentence: sourceSent,
      });
    }
  }

  // 2. Extraire toutes les définitions explicites détectées dans le document lui-même
  for (const fact of facts) {
    if (fact.kind === 'definition' && fact.subject.length >= 3 && fact.subject.length <= 55) {
      const normKey = normalizeToken(fact.subject);
      if (results.has(normKey)) continue;

      const cleanDef = fact.targetValue.replace(/[.;]+$/, '').trim();
      const simplifiedDef = cleanDef
        .replace(/\bdésigne\b/gi, 'est')
        .replace(/\bconstitue\b/gi, 'représente')
        .replace(/\bafférent(?:e|s|es)?\s+à\b/gi, 'lié à')
        .replace(/\bnonobstant\b/gi, 'malgré');

      results.set(normKey, {
        term: fact.subject,
        category: /^[A-Z0-9]{2,8}$/.test(fact.subject.trim()) ? 'acronyme' : 'concept_cle',
        simpleDefinition: `En mots simples : ${simplifiedDef}.`,
        intermediateExplanation: `Dans ce document (${fact.reference}), « ${fact.subject} » se définit comme : ${cleanDef}.`,
        advancedPrecision: `Notion structurante de « ${domainInfo.domain} » citée en ${fact.reference} : « ${fact.fullSentence} ».`,
        concreteExample: `Application concrète : lorsque vous appliquez « ${fact.subject} » sur le terrain, vous vérifiez directement que « ${simplifiedDef.slice(0, 110)} ».`,
        analogy:
          domainInfo.analogiesBank[results.size % domainInfo.analogiesBank.length] ||
          `C'est comme un repère de contrôle qui permet de savoir immédiatement comment agir dans cette situation.`,
        reference: fact.reference,
        sourceSentence: fact.fullSentence,
      });
    }
  }

  // 3. Détecter les acronymes et termes à morphologie savante ou technique dans le texte
  const morphologicalPattern =
    /\b([A-Z]{2,6}|[A-Za-zÀ-ÖØ-öø-ÿ]{4,}(?:ologie|ométrie|pathie|graphie|phylaxie|conformité|abilité|isation|fonctionnement|métrie|scopie))\b/g;

  for (const sec of sections) {
    for (const sent of sec.sentences) {
      const matches = sent.match(morphologicalPattern) || [];
      for (const m of matches) {
        const cleanM = m.trim();
        const normKey = normalizeToken(cleanM);
        if (
          normKey.length < 4 ||
          results.has(normKey) ||
          ['page', 'section', 'chapitre', 'partie', 'organisation', 'information', 'application', 'utilisation', 'presentation'].includes(
            normKey
          )
        ) {
          continue;
        }
        if (results.size >= 18) break;

        const isAcronym = /^[A-Z]{2,6}$/.test(cleanM);
        results.set(normKey, {
          term: cleanM,
          category: isAcronym ? 'acronyme' : 'terme_technique',
          simpleDefinition: isAcronym
            ? `Sigle ou abréviation technique (« ${cleanM} ») utilisé dans ${sec.reference} pour désigner un dispositif ou un indicateur clé.`
            : `Terme spécialisé (« ${cleanM} ») employé dans ${sec.reference} dans le cadre de : « ${sent.slice(0, 130)}... ».`,
          intermediateExplanation: `Employé dans le chapitre « ${sec.heading} » (${sec.reference}) : ${sent}`,
          advancedPrecision: `Terme technique rattaché au domaine « ${domainInfo.domain} » (${sec.reference}).`,
          concreteExample: `Dans le contexte du document (${sec.reference}) : ${sent}`,
          analogy:
            domainInfo.analogiesBank[results.size % domainInfo.analogiesBank.length] ||
            `C'est un outil de référence qui structure l'organisation décrite en ${sec.reference}.`,
          reference: sec.reference,
          sourceSentence: sent,
        });
      }
    }
  }

  return Array.from(results.values());
}

// ============================================================================
// 4. CONSTRUCTION DU GRAPHE DE RELATIONS ENTRE LES NOTIONS DU DOCUMENT
// ============================================================================

export function buildConceptRelationGraph(
  sections: ParsedSection[],
  facts: ExtractedFact[]
): ConceptRelationEdge[] {
  const edges: ConceptRelationEdge[] = [];

  for (const fact of facts) {
    if (edges.length >= 14) break;
    if (fact.kind === 'definition') {
      edges.push({
        id: `rel_${edges.length + 1}`,
        sourceConcept: fact.subject,
        relationType: 'définit',
        targetConcept: fact.targetValue.slice(0, 75),
        explanation: `« ${fact.subject} » est défini dans ${fact.reference} comme : ${fact.targetValue}.`,
        reference: fact.reference,
      });
    } else if (fact.kind === 'cause_purpose' || fact.kind === 'enumeration') {
      edges.push({
        id: `rel_${edges.length + 1}`,
        sourceConcept: fact.subject,
        relationType:
          fact.kind === 'cause_purpose' ? 'cause → conséquence' : 'exige la condition',
        targetConcept: fact.targetValue.slice(0, 75),
        explanation: `Pour « ${fact.subject} », le document précise : ${fact.targetValue} (${fact.reference}).`,
        reference: fact.reference,
      });
    } else if (fact.kind === 'number' || fact.kind === 'date') {
      edges.push({
        id: `rel_${edges.length + 1}`,
        sourceConcept: fact.subject.slice(0, 50),
        relationType: 'mesuré par',
        targetConcept: fact.targetValue,
        explanation: `Le repère chiffré ou temporel « ${fact.targetValue} » s'applique à : ${fact.fullSentence} (${fact.reference}).`,
        reference: fact.reference,
      });
    }
  }

  // Ajouter les relations inter-chapitres (progression logique d'une section à la suivante)
  for (let i = 0; i < Math.min(sections.length - 1, 6); i++) {
    const curr = sections[i];
    const next = sections[i + 1];
    if (curr.heading && next.heading && curr.heading !== next.heading) {
      edges.push({
        id: `rel_chap_${i + 1}`,
        sourceConcept: curr.heading,
        relationType: 'relié au chapitre',
        targetConcept: next.heading,
        explanation: `Après avoir étudié « ${curr.heading} » (${curr.reference}), le document enchaîne logiquement sur « ${next.heading} » (${next.reference}).`,
        reference: `${curr.reference} → ${next.reference}`,
      });
    }
  }

  return edges;
}

// ============================================================================
// 5. CONSTRUCTION DU GRAPHE DE COMPRÉHENSION COMPLET & DES 9 BLOCS PÉDAGOGIQUES
// ============================================================================

export function buildDocumentKnowledgeGraph(params: {
  rawText: string;
  documentTitle?: string;
  learnerLevel?: LearnerComprehensionLevel;
  selectedSectionIndices?: number[];
  externalSources?: VerifiedDocumentarySource[];
}): DocumentKnowledgeGraph {
  const cleanRaw = String(params.rawText || '').trim();
  const learnerLevel: LearnerComprehensionLevel = params.learnerLevel || 'beginner';
  const cleanTitle =
    String(params.documentTitle || 'Document')
      .replace(/\.(pdf|docx|pptx|txt)$/i, '')
      .replace(/[_-]+/g, ' ')
      .trim() || 'Document';

  const allSections = parseDocumentIntoSections(cleanRaw);
  const activeSections =
    Array.isArray(params.selectedSectionIndices) && params.selectedSectionIndices.length > 0
      ? allSections.filter((s) => params.selectedSectionIndices!.includes(s.index))
      : allSections;
  const effectiveSections = activeSections.length > 0 ? activeSections : allSections;

  const facts = extractFactsFromSections(effectiveSections);
  const domainInfo = detectThematicDomain(cleanRaw, cleanTitle);
  const decodedTables = decodeTablesFromDocumentText(cleanRaw);
  const technicalTerms = extractDynamicTechnicalTerms(effectiveSections, facts, domainInfo);
  const conceptRelations = buildConceptRelationGraph(effectiveSections, facts);

  // Mots-clés contextuels les plus fréquents du document
  const freqMap = new Map<string, number>();
  for (const sec of effectiveSections) {
    const words = normalizeToken(`${sec.heading} ${sec.sentences.join(' ')}`).split(' ');
    for (const w of words) {
      if (w.length >= 5 && !['cette', 'entre', 'comme', 'ainsi', 'autre', 'toute', 'faire', 'apres', 'avant'].includes(w)) {
        freqMap.set(w, (freqMap.get(w) || 0) + 1);
      }
    }
  }
  const contextKeywords = Array.from(freqMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15)
    .map(([w]) => w);

  // Sujet principal et notions essentielles
  const firstHeadings = effectiveSections
    .map((s) => s.heading)
    .filter((h) => h && h !== 'Généralités')
    .slice(0, 4);

  const mainSubject =
    firstHeadings.length > 0
      ? `${cleanTitle} — Étude de : ${firstHeadings.join(', ')}`
      : `${cleanTitle} (${domainInfo.domain})`;

  const pedagogicalObjectives: string[] = [
    `Comprendre le sujet central de « ${cleanTitle} » (${domainInfo.domain}) et sa logique d'ensemble sur ${effectiveSections.length} section(s).`,
    `Maîtriser les ${Math.max(1, technicalTerms.length)} termes techniques et définitions clés sans blocage de vocabulaire.`,
    `Savoir expliquer avec ses propres mots le fonctionnement concret, les règles et les étapes décrits dans le document.`,
    `Relier les notions du document à des cas réels et éviter les confusions fréquentes.`,
  ];

  const essentialConcepts = effectiveSections.slice(0, 8).map((sec, idx) => {
    const coreSentence = sec.sentences[0] || sec.bulletItems[0] || sec.heading;
    return {
      concept: sec.heading && sec.heading !== 'Généralités' ? sec.heading : `Notion clé ${idx + 1}`,
      simpleMeaning: `En mots simples : ${coreSentence}`,
      whyItMatters: `Cette notion (${sec.reference}) est indispensable pour comprendre comment appliquer concrètement le sujet de « ${cleanTitle} ».`,
      reference: sec.reference || `Section ${idx + 1}`,
    };
  });

  const secondaryNotions = effectiveSections
    .flatMap((s) => s.bulletItems.slice(0, 2))
    .slice(0, 8);

  // Blocs pédagogiques détaillés par section/chapitre
  const sectionPedagogicalBlocks = effectiveSections.map((sec, idx) => {
    const heading =
      sec.heading && sec.heading !== 'Généralités'
        ? sec.heading
        : `Chapitre ${idx + 1} (${sec.reference})`;
    const sourceSummary =
      sec.sentences.slice(0, 2).join(' ') ||
      sec.bulletItems.slice(0, 2).join(' • ') ||
      heading;

    const simplifiedExplanation =
      learnerLevel === 'beginner'
        ? `En français très simple (Niveau Débutant) : Cette partie « ${heading} » explique pas à pas comment fonctionne ce point. Retenez simplement que : ${sourceSummary}`
        : learnerLevel === 'intermediate'
        ? `Explication progressive (Niveau Intermédiaire) : Dans « ${heading} » (${sec.reference}), le document détaille le mécanisme suivant : ${sourceSummary}`
        : `Analyse approfondie (Niveau Avancé) : La section « ${heading} » (${sec.reference}) structure les exigences et articulations techniques suivantes : ${sourceSummary}`;

    const stepByStepReasoning: string[] = [];
    if (sec.sentences.length > 0) {
      stepByStepReasoning.push(`Étape 1 (Constat / Point de départ) : ${sec.sentences[0]}`);
    }
    if (sec.sentences.length > 1) {
      stepByStepReasoning.push(`Étape 2 (Mécanisme / Règle applicable) : ${sec.sentences[1]}`);
    }
    if (sec.bulletItems.length > 0) {
      stepByStepReasoning.push(
        `Étape 3 (Éléments concrets à vérifier) : ${sec.bulletItems.slice(0, 3).join(' ; ')}`
      );
    }
    if (stepByStepReasoning.length === 0) {
      stepByStepReasoning.push(`Étape clé : ${sourceSummary}`);
    }

    const concreteExample =
      sec.bulletItems[0]
        ? `Exemple concret tiré et adapté de ${sec.reference} : Dans une situation réelle de travail ou d'étude, on vérifie directement « ${sec.bulletItems[0]} ».`
        : `Exemple concret au quotidien : Imaginez une équipe qui applique « ${heading} » sur le terrain — elle commence par vérifier la règle décrite en ${sec.reference} avant de valider son travail.`;

    const analogy =
      domainInfo.analogiesBank[idx % domainInfo.analogiesBank.length] ||
      `C'est comme suivre les étapes d'un guide de montage : si l'étape « ${heading} » est bien comprise, la suite du document devient évidente.`;

    const mistakeObj = domainInfo.commonMistakes[idx % domainInfo.commonMistakes.length];
    const commonMistake = mistakeObj
      ? `${mistakeObj.mistake} → Correction : ${mistakeObj.correction}`
      : `Ne pas lire « ${heading} » isolément : reliez toujours cette partie aux conditions précisées en ${sec.reference}.`;

    const deepeningNote = `Pour aller plus loin sur « ${heading} » (${domainInfo.domain}) : au-delà du texte de ${sec.reference}, cette notion s'inscrit dans une démarche globale de maîtrise, de vérification et d'amélioration continue.`;

    const selfCheckQuestion: ComprehensionCheckQuestion = {
      id: `chk_sec_${idx + 1}`,
      question: `Avec vos propres mots, quelle est l'idée principale expliquée dans « ${heading} » (${sec.reference}) et comment s'applique-t-elle concrètement ?`,
      expectedKeyPoints: [
        heading,
        ...(sec.bulletItems.slice(0, 2).length > 0
          ? sec.bulletItems.slice(0, 2)
          : sec.sentences.slice(0, 1)),
      ],
      modelAnswer: `Dans « ${heading} » (${sec.reference}), le point essentiel à retenir est : ${sourceSummary}`,
      hint: `Relisez le premier point de ${sec.reference} portant sur « ${heading} ».`,
      reference: sec.reference || `Section ${idx + 1}`,
    };

    return {
      sectionIndex: idx,
      reference: sec.reference || `Section ${idx + 1}`,
      heading,
      whatDocumentSays: sourceSummary,
      simplifiedExplanation,
      stepByStepReasoning,
      concreteExample,
      analogy,
      commonMistake,
      deepeningNote,
      selfCheckQuestion,
    };
  });

  // Points difficiles identifiés et clarifiés
  const difficultPoints = technicalTerms.slice(0, 6).map((t) => ({
    title: t.term,
    whyDifficult: `Ce terme (${t.category === 'acronyme' ? 'sigle technique' : 'terme spécialisé'}) peut bloquer la lecture s'il n'est pas illustré concrètement.`,
    stepByStepClarification: `${t.simpleDefinition} Exemple : ${t.concreteExample}`,
    reference: t.reference,
  }));

  // Questions auxquelles répond le document
  const answeredQuestions = sectionPedagogicalBlocks.slice(0, 6).map((b) => ({
    question: `Que faut-il comprendre et retenir concernant « ${b.heading} » ?`,
    answer: `${b.whatDocumentSays} (${b.reference})`,
    reference: b.reference,
  }));

  // Construction des 9 blocs pédagogiques globaux
  const verifiedSources = params.externalSources || [];
  const nineBlocksGlobal: NineBlockPedagogicalExplanation = {
    simpleExplanation:
      learnerLevel === 'beginner'
        ? `En mots de tous les jours : Ce document (« ${cleanTitle} ») appartient au domaine « ${domainInfo.domain} ». Son but est de vous expliquer clairement ${firstHeadings.slice(0, 3).join(', ') || 'les règles et notions essentielles du sujet'}. Même sans connaissance préalable, retenez que chaque partie décrit un problème ou un objectif précis, puis montre comment agir étape par étape.`
        : learnerLevel === 'intermediate'
        ? `Synthèse pédagogique claire : Le document « ${cleanTitle} » (${domainInfo.domain}) s'articule autour de ${effectiveSections.length} section(s) complémentaires. Il met en relation les notions fondamentales (${firstHeadings.slice(0, 4).join(', ')}) avec leurs conditions d'application pratiques.`
        : `Synthèse analytique approfondie : « ${cleanTitle} » formalise le cadre méthodologique et opérationnel relatif à « ${domainInfo.domain} » sur ${effectiveSections.length} section(s), en articulant définitions normatives, indicateurs et procédures d'exécution.`,
    detailedStepByStep: sectionPedagogicalBlocks.slice(0, 6).map(
      (b, i) => `Étape ${i + 1} — ${b.heading} (${b.reference}) : ${b.whatDocumentSays}`
    ),
    technicalTermsDefinitions: technicalTerms,
    concreteDailyExamples: sectionPedagogicalBlocks
      .slice(0, 5)
      .map((b) => b.concreteExample),
    speakingAnalogies: Array.from(
      new Set([
        ...domainInfo.analogiesBank,
        ...sectionPedagogicalBlocks.slice(0, 3).map((b) => b.analogy),
      ])
    ),
    deepeningBeyondDocument: {
      whatDocumentSays: `Le document original « ${cleanTitle} » contient ${effectiveSections.length} section(s), ${facts.length} fait(s) structuré(s)${
        decodedTables.length > 0 ? ` et ${decodedTables.length} tableau(x) décodé(s)` : ''
      }. Il se concentre sur : ${firstHeadings.join(' • ') || cleanTitle}.`,
      pedagogicalDeepening: [
        `Mise en perspective (${domainInfo.domain}) : Au-delà du texte du document, les notions abordées ici s'appliquent dans tout environnement professionnel exigeant de la rigueur, une vérification systématique des causes et un suivi par indicateurs.`,
        ...verifiedSources.slice(0, 4).map(
          (src) => `Approfondissement documentaire (${src.title} — ${src.organizationOrAuthor}) : ${src.simplifiedSynthesis}`
        ),
        ...(decodedTables.length > 0
          ? decodedTables.map(
              (tb) => `Lecture guidée du Tableau ${tb.tableIndex} (${tb.reference}) : ${tb.pedagogicalMeaning} Exemple de ligne décodée : ${tb.interpretedRows[0] || ''}`
            )
          : []),
      ],
      verifiedExternalSources: verifiedSources,
    },
    essentialTakeaways: sectionPedagogicalBlocks
      .slice(0, 6)
      .map((b) => `${b.heading} (${b.reference}) : ${b.whatDocumentSays}`),
    commonMistakesAndConfusions: domainInfo.commonMistakes,
    comprehensionCheckQuestions: sectionPedagogicalBlocks
      .slice(0, 5)
      .map((b) => b.selfCheckQuestion),
  };

  return {
    documentTitle: cleanTitle,
    mainSubject,
    thematicDomain: domainInfo.domain,
    learnerLevel,
    pedagogicalObjectives,
    prerequisites: domainInfo.prerequisites,
    essentialConcepts,
    secondaryNotions,
    technicalTerms,
    conceptRelations,
    decodedTables,
    documentExamples: nineBlocksGlobal.concreteDailyExamples,
    difficultPoints,
    answeredQuestions,
    contextKeywords,
    nineBlocksGlobal,
    sectionPedagogicalBlocks,
  };
}

// ============================================================================
// 6. EXÉCUTION DES 6 COMMANDES INTERACTIVES DE L'APPRENANT (AVEC CONTEXTE)
// ============================================================================

export function executeInteractiveLearnerCommand(params: {
  graph: DocumentKnowledgeGraph;
  commandType: InteractiveLearnerCommandType;
  targetConcept?: string;
  customQuestion?: string;
  previousTurns?: InteractiveConversationTurn[];
}): InteractiveConversationTurn {
  const { graph, commandType } = params;
  const lastTurn =
    params.previousTurns && params.previousTurns.length > 0
      ? params.previousTurns[params.previousTurns.length - 1]
      : null;

  const rawTarget =
    (params.targetConcept || '').trim() ||
    (params.customQuestion || '').trim() ||
    lastTurn?.targetConcept ||
    graph.essentialConcepts[0]?.concept ||
    graph.documentTitle;

  const normTarget = normalizeToken(rawTarget);

  // Chercher la section ou le terme technique correspondant le mieux à la notion ciblée
  const matchedTerm =
    graph.technicalTerms.find(
      (t) =>
        normalizeToken(t.term).includes(normTarget) ||
        normTarget.includes(normalizeToken(t.term))
    ) || graph.technicalTerms[0];

  const matchedSection =
    graph.sectionPedagogicalBlocks.find(
      (s) =>
        normalizeToken(s.heading).includes(normTarget) ||
        normalizeToken(s.whatDocumentSays).includes(normTarget) ||
        computeJaccardSimilarity(s.heading, rawTarget) > 0.25
    ) || graph.sectionPedagogicalBlocks[0];

  const focusConcept = matchedTerm?.term || matchedSection?.heading || rawTarget;
  const reference = matchedTerm?.reference || matchedSection?.reference || 'Section 1';

  let userPromptLabel = '';
  let whatDocumentSays = matchedSection
    ? `Dans ${matchedSection.reference} (« ${matchedSection.heading} »), le document indique : « ${matchedSection.whatDocumentSays} »`
    : `Dans le document « ${graph.documentTitle} » : ${graph.nineBlocksGlobal.deepeningBeyondDocument.whatDocumentSays}`;

  let simplifiedExplanation = '';
  let concreteExampleOrAnalogy = '';
  let deepeningContent = '';
  let followUpQuestions: ComprehensionCheckQuestion[] = [];

  switch (commandType) {
    case 'simplify_more': {
      userPromptLabel = `Explique-moi plus simplement : « ${focusConcept} »`;
      simplifiedExplanation = matchedTerm
        ? `Voici l'explication la plus simple possible de « ${matchedTerm.term} » : ${matchedTerm.simpleDefinition} Il n'y a aucun jargon à retenir : retenez simplement que cela sert à garantir le bon déroulement décrit en ${reference}.`
        : `En mots très simples : oubliez les phrases compliquées. La partie « ${focusConcept} » (${reference}) veut simplement dire ceci : ${
            matchedSection?.simplifiedExplanation || graph.nineBlocksGlobal.simpleExplanation
          }`;
      concreteExampleOrAnalogy =
        matchedTerm?.analogy ||
        matchedSection?.analogy ||
        graph.nineBlocksGlobal.speakingAnalogies[0] ||
        '';
      deepeningContent = `Pourquoi est-ce important ? Parce que si l'on comprend cette idée de base en ${reference}, toutes les autres règles du document deviennent beaucoup plus faciles à lire.`;
      break;
    }

    case 'give_example': {
      userPromptLabel = `Donne-moi un exemple concret pour : « ${focusConcept} »`;
      simplifiedExplanation = `Pour bien visualiser « ${focusConcept} » (${reference}), passons de la théorie à une situation réelle du quotidien :`;
      concreteExampleOrAnalogy =
        matchedTerm?.concreteExample ||
        matchedSection?.concreteExample ||
        graph.nineBlocksGlobal.concreteDailyExamples[0] ||
        `Exemple pratique : sur le terrain, appliquer « ${focusConcept} » consiste à vérifier chaque étape de ${reference} avant de valider le résultat.`;
      deepeningContent = `Analogie parlante : ${
        matchedTerm?.analogy ||
        matchedSection?.analogy ||
        graph.nineBlocksGlobal.speakingAnalogies[0] ||
        ''
      }`;
      break;
    }

    case 'deepen_notion': {
      userPromptLabel = `Approfondis cette notion au-delà du document : « ${focusConcept} »`;
      simplifiedExplanation = `Rappel de la base (${reference}) : ${
        matchedTerm?.intermediateExplanation ||
        matchedSection?.simplifiedExplanation ||
        graph.nineBlocksGlobal.simpleExplanation
      }`;
      concreteExampleOrAnalogy =
        matchedTerm?.advancedPrecision ||
        matchedSection?.deepeningNote ||
        `Dans le domaine « ${graph.thematicDomain} », cette notion est un pilier méthodologique.`;
      const matchingExtSources = graph.nineBlocksGlobal.deepeningBeyondDocument.verifiedExternalSources.filter(
        (s) =>
          normalizeToken(s.title).includes(normTarget) ||
          normalizeToken(s.excerpt).includes(normTarget)
      );
      const effectiveSources =
        matchingExtSources.length > 0
          ? matchingExtSources
          : graph.nineBlocksGlobal.deepeningBeyondDocument.verifiedExternalSources.slice(0, 2);

      deepeningContent =
        effectiveSources.length > 0
          ? effectiveSources
              .map(
                (s) =>
                  `• [${s.trustBadge} — ${s.title}] : ${s.excerpt.slice(0, 280)}... (${s.organizationOrAuthor})`
              )
              .join('\n')
          : graph.nineBlocksGlobal.deepeningBeyondDocument.pedagogicalDeepening.join(' ');
      break;
    }

    case 'explain_term': {
      userPromptLabel = `Explique ce terme technique : « ${focusConcept} »`;
      if (matchedTerm) {
        whatDocumentSays = `Terme relevé en ${matchedTerm.reference} : « ${matchedTerm.sourceSentence} »`;
        simplifiedExplanation = `1) Sens très simple : ${matchedTerm.simpleDefinition}\n2) Explication complète : ${matchedTerm.intermediateExplanation}`;
        concreteExampleOrAnalogy = `Exemple concret : ${matchedTerm.concreteExample}\nAnalogie : ${matchedTerm.analogy}`;
        deepeningContent = `Précision avancée (${graph.thematicDomain}) : ${matchedTerm.advancedPrecision}`;
      } else {
        simplifiedExplanation = `Le terme ou concept « ${focusConcept} » apparaît dans ${reference}. En français accessible, il désigne : ${
          matchedSection?.whatDocumentSays || graph.nineBlocksGlobal.simpleExplanation
        }`;
        concreteExampleOrAnalogy =
          matchedSection?.concreteExample || graph.nineBlocksGlobal.concreteDailyExamples[0] || '';
        deepeningContent =
          matchedSection?.deepeningNote ||
          graph.nineBlocksGlobal.deepeningBeyondDocument.pedagogicalDeepening[0] ||
          '';
      }
      break;
    }

    case 'make_comparison': {
      userPromptLabel = `Fais une comparaison pour mieux distinguer : « ${focusConcept} »`;
      const secondConcept =
        graph.essentialConcepts.find(
          (c) => normalizeToken(c.concept) !== normalizeToken(focusConcept)
        ) || graph.essentialConcepts[1] || graph.essentialConcepts[0];

      simplifiedExplanation = `Comparaison pédagogique entre « ${focusConcept} » (${reference}) et « ${
        secondConcept?.concept || 'le reste du document'
      } » (${secondConcept?.reference || 'Vue globale'}) :\n• « ${focusConcept} » porte spécifiquement sur : ${
        matchedTerm?.simpleDefinition || matchedSection?.whatDocumentSays || ''
      }\n• Tandis que « ${secondConcept?.concept || 'l’autre volet'} » concerne : ${
        secondConcept?.simpleMeaning || ''
      }`;
      concreteExampleOrAnalogy =
        graph.nineBlocksGlobal.commonMistakesAndConfusions[0]
          ? `Piège à éviter : ${graph.nineBlocksGlobal.commonMistakesAndConfusions[0].mistake} → ${graph.nineBlocksGlobal.commonMistakesAndConfusions[0].correction}`
          : matchedSection?.analogy || '';
      deepeningContent = `Ces deux notions ne s'opposent pas : elles se complètent dans le déroulement logique du document « ${graph.documentTitle} ».`;
      break;
    }

    case 'check_understanding': {
      userPromptLabel = `Pose-moi des questions pour vérifier ma compréhension sur « ${focusConcept} »`;
      simplifiedExplanation = `Voici ${Math.min(
        3,
        graph.nineBlocksGlobal.comprehensionCheckQuestions.length
      )} question(s) d'auto-évaluation progressive pour vérifier que vous maîtrisez bien « ${
        graph.documentTitle
      } » :`;
      concreteExampleOrAnalogy =
        'Essayez de formuler votre réponse mentalement ou à l’écrit avant d’afficher le corrigé pédagogique ci-dessous.';
      deepeningContent =
        'Astuce : si vous arrivez à expliquer la réponse avec un exemple personnel, la notion est définitivement acquise !';
      followUpQuestions = graph.nineBlocksGlobal.comprehensionCheckQuestions.slice(0, 4);
      break;
    }
  }

  return {
    id: `turn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    commandType,
    userPromptLabel,
    targetConcept: focusConcept,
    whatDocumentSays,
    simplifiedExplanation,
    concreteExampleOrAnalogy,
    deepeningContent,
    followUpQuestions,
    sources: graph.nineBlocksGlobal.deepeningBeyondDocument.verifiedExternalSources.slice(0, 3),
    createdAt: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
  };
}

// ============================================================================
// 7. REMÉDIATION PÉDAGOGIQUE EN CAS DE MAUVAISE RÉPONSE AU QUIZ
// ============================================================================

export function buildQuizWrongAnswerRemediation(params: {
  questionPrompt: string;
  chosenAnswerText: string;
  correctAnswerText: string;
  explanationText?: string;
  sourceReference?: string;
  sourceExcerpt?: string;
  rawDocumentText?: string;
}): QuizWrongAnswerRemediation {
  const ref = params.sourceReference || 'Section du document';
  const excerpt =
    params.sourceExcerpt ||
    params.explanationText ||
    params.correctAnswerText;

  const domainInfo = detectThematicDomain(
    `${params.questionPrompt} ${params.correctAnswerText} ${params.rawDocumentText || ''}`
  );

  return {
    whyChosenIsWrong: params.chosenAnswerText
      ? `La réponse choisie (« ${params.chosenAnswerText} ») ne correspond pas aux données exactes de ${ref}. C'est un distracteur qui modifie ou confond un élément précis du texte.`
      : `Aucune réponse valide n'a été sélectionnée pour cette question portant sur ${ref}.`,
    correctAnswerReminder: `La bonne réponse établie par le document (${ref}) est : « ${params.correctAnswerText} ».`,
    conceptSimplifiedExplanation: `Explication pédagogique simple : ${
      params.explanationText ||
      `Dans ${ref}, l'auteur précise clairement ce point afin d'éviter toute erreur d'interprétation ou d'application.`
    }`,
    concreteAnalogy:
      domainInfo.analogiesBank[0] ||
      `Pour le retenir facilement : associez toujours la question « ${params.questionPrompt.slice(
        0,
        70
      )}... » au repère clé « ${params.correctAnswerText.slice(0, 80)} ».`,
    sourceReference: ref,
    sourceExcerpt: excerpt,
  };
}
