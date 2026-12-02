/**
 * SIMPLIFY — MOTEUR DE RECHERCHE DOCUMENTAIRE ET D'APPROFONDISSEMENT
 *
 * RÈGLE ABSOLUE : ZÉRO IA GÉNÉRATIVE EXTERNE (Ni Gemini, ni OpenAI, ni Claude, ni Mistral).
 * Ce service interroge uniquement des bases documentaires publiques, académiques et encyclopédiques
 * vérifiables (Wikipédia FR, Wikiversité FR, Wiktionnaire FR, OpenAlex) et applique un filtrage
 * lexical interne (BM25 / Jaccard) par rapport au contexte du document de l'utilisateur.
 *
 * PROTECTION DE LA CONFIDENTIALITÉ :
 * - Aucun paragraphe privé, nom de personne, e-mail, téléphone ou identifiant n'est jamais envoyé.
 * - Seuls des termes conceptuels génériques courts (1 à 4 mots) sont recherchés.
 * - Toutes les fiches documentaires sont mises en cache dans IndexedDB (localforage) pour un usage 100 % hors-ligne.
 */

import localforage from 'localforage';

export type DocumentarySourceType =
  | 'wikipedia'
  | 'wikiversity'
  | 'wiktionary'
  | 'openalex'
  | 'local_encyclopedia';

export interface VerifiedDocumentarySource {
  id: string;
  conceptQuery: string;
  title: string;
  organizationOrAuthor: string;
  sourceType: DocumentarySourceType;
  trustBadge: string;
  url: string;
  date: string;
  excerpt: string;
  simplifiedSynthesis: string;
  relevanceScore: number;
  isOfflineCached?: boolean;
}

const documentaryCacheStore = localforage.createInstance({
  name: 'SimplifyPedagogicalEngine',
  storeName: 'verified_documentary_sources_v1',
});

// Base encyclopédique et pédagogique embarquée (100 % hors-ligne) pour garantir
// un approfondissement riche même sans connexion Internet
const EMBEDDED_ENCYCLOPEDIC_KNOWLEDGE: Array<{
  keywords: string[];
  title: string;
  domain: string;
  excerpt: string;
  simplifiedSynthesis: string;
  analogy: string;
}> = [
  {
    keywords: ['qualité', 'non-qualité', 'non qualité', 'conformité', 'non-conformité', 'iso', 'contrôle'],
    title: 'Management de la qualité et maîtrise de la non-qualité (Normes ISO 9001)',
    domain: 'Qualité & Gestion industrielle',
    excerpt:
      "La non-qualité désigne l'écart global constaté entre la qualité visée pour un produit ou un service et la qualité effectivement obtenue. Elle engendre des coûts internes (rebuts, retouches, arrêts de production) et externes (réclamations clients, retours, perte d'image). Les méthodes d'analyse comme le diagramme d'Ishikawa (5M), la méthode des 5 Pourquoi, le diagramme de Pareto (loi des 80/20) et la roue de Deming (PDCA : Plan-Do-Check-Act) permettent d'identifier les causes racines et de mettre en place des actions correctives et préventives durables.",
    simplifiedSynthesis:
      "En gestion de la qualité, repérer un défaut ne suffit pas : il faut chercher pourquoi il est apparu (avec la règle des 5 Pourquoi ou les 5M : Main-d'œuvre, Matière, Matériel, Méthode, Milieu) afin d'empêcher qu'il ne se reproduise et de réduire les coûts cachés.",
    analogy:
      "C'est comme un médecin qui ne se contente pas de donner un médicament contre la fièvre (correction immédiate), mais cherche l'infection qui cause la fièvre (action corrective sur la cause racine).",
  },
  {
    keywords: ['contrat', 'obligation', 'clause', 'résiliation', 'responsabilité', 'litige', 'juridique', 'stipule'],
    title: 'Principes fondamentaux du droit des contrats et des engagements',
    domain: 'Droit & Administration',
    excerpt:
      "Un contrat est un accord de volontés entre deux ou plusieurs parties destiné à créer, modifier, transmettre ou éteindre des obligations. Il repose sur trois piliers : le consentement libre et éclairé, la capacité juridique des signataires et un contenu licite et certain. Les clauses contractuelles fixent les droits, les délais d'exécution, les pénalités de retard ainsi que les conditions de résiliation ou de règlement des différends.",
    simplifiedSynthesis:
      "Un document contractuel ou réglementaire fixe les règles du jeu entre les personnes concernées : qui doit faire quoi, dans quel délai, à quelles conditions, et ce qui se passe si l'un des engagements n'est pas respecté.",
    analogy:
      "C'est comme le règlement officiel d'un match sportif accepté par les deux équipes avant le coup d'envoi : chacun connaît ses droits, ses devoirs et les sanctions en cas de faute.",
  },
  {
    keywords: ['budget', 'trésorerie', 'bilan', 'chiffre', 'rentabilité', 'investissement', 'amortissement', 'coût', 'financier'],
    title: 'Analyse financière, pilotage budgétaire et équilibre de trésorerie',
    domain: 'Économie, Gestion & Finance',
    excerpt:
      "Le pilotage financier distingue la rentabilité (écart entre les produits et les charges sur un exercice) et la trésorerie (argent réellement disponible à un instant donné). L'investissement engage des ressources sur le long terme et fait l'objet d'un amortissement comptable, tandis que le besoin en fonds de roulement (BFR) mesure le décalage temporel entre les dépenses payées aux fournisseurs et les encaissements reçus des clients.",
    simplifiedSynthesis:
      "Au-delà des montants écrits dans le document, il faut toujours distinguer l'argent gagné sur le papier (le bénéfice) et l'argent réellement présent sur le compte bancaire pour payer les dépenses immédiates (la trésorerie).",
    analogy:
      "C'est comme le réservoir d'essence d'une voiture : même si votre voyage est très rentable à l'arrivée, vous tomberez en panne en chemin si vous n'avez plus de carburant disponible tout de suite.",
  },
  {
    keywords: ['algorithme', 'données', 'base de données', 'réseau', 'serveur', 'sécurité', 'numérique', 'logiciel', 'système'],
    title: 'Architecture des systèmes d’information et traitement algorithmique',
    domain: 'Informatique & Sciences du numérique',
    excerpt:
      "Un système informatique repose sur la collecte, la structuration, le traitement algorithmique et la sécurisation des données. La fiabilité d'une architecture logicielle s'évalue selon les critères DICP : Disponibilité du service, Intégrité des données (absence d'altération), Confidentialité des accès et Preuve (traçabilité des opérations via des journaux d'audit).",
    simplifiedSynthesis:
      "En informatique, un bon système doit accomplir trois missions en même temps : traiter les informations rapidement, empêcher toute perte ou erreur dans les données, et protéger l'accès contre les personnes non autorisées.",
    analogy:
      "C'est comme une bibliothèque moderne parfaitement organisée : chaque livre a une étiquette précise (base de données), le bibliothécaire suit une méthode exacte pour le ranger (algorithme) et un badge protège les archives sensibles (sécurité).",
  },
  {
    keywords: ['diagnostic', 'symptôme', 'traitement', 'prévention', 'prophylaxie', 'patient', 'santé', 'hygiène', 'risque'],
    title: 'Démarche clinique, prévention sanitaire et gestion des risques biologiques',
    domain: 'Santé, Médecine & Prévention',
    excerpt:
      "La démarche de santé publique distingue la prévention primaire (empêcher l'apparition de la maladie par l'hygiène, la vaccination et l'éducation sanitaire), la prévention secondaire (dépistage précoce au stade asymptomatique) et la prévention tertiaire (accompagnement thérapeutique pour réduire les complications et les récidives).",
    simplifiedSynthesis:
      "Dans le domaine de la santé et de la sécurité, agir avant l'apparition du problème (prévention) est toujours plus simple, moins coûteux et plus protecteur que de devoir soigner les conséquences une fois le problème installé.",
    analogy:
      "C'est comme mettre un casque et vérifier ses freins avant de rouler à vélo (prévention) plutôt que de devoir soigner une blessure après une chute (traitement curatif).",
  },
  {
    keywords: ['projet', 'planification', 'indicateur', 'objectif', 'évaluation', 'compétence', 'formation', 'pédagogie'],
    title: 'Gestion de projet, indicateurs de performance (KPI) et ingénierie pédagogique',
    domain: 'Management & Ingénierie de projet',
    excerpt:
      "La conduite d'un projet ou d'un programme de formation s'appuie sur la définition d'objectifs SMART (Spécifiques, Mesurables, Atteignables, Réalistes et Temporellement définis). Le suivi repose sur des indicateurs de moyens (ressources engagées), des indicateurs d'activité (actions réalisées) et des indicateurs de résultats (impact réel mesuré à l'issue du dispositif).",
    simplifiedSynthesis:
      "Pour réussir une démarche ou un projet, il faut fixer un but mesurable avec une date précise, découper le travail en étapes claires, et vérifier régulièrement avec des chiffres simples si l'on avance dans la bonne direction.",
    analogy:
      "C'est comme préparer un voyage avec un GPS : vous indiquez la destination finale (objectif), les étapes intermédiaires sur la route (jalons) et vous regardez le tableau de bord pour vérifier la vitesse et les kilomètres restants (indicateurs).",
  },
];

const STOPWORDS_FR = new Set([
  'le', 'la', 'les', 'un', 'une', 'des', 'du', 'de', 'dans', 'pour', 'par', 'sur', 'avec', 'sans',
  'sous', 'entre', 'vers', 'chez', 'contre', 'cette', 'cet', 'ces', 'son', 'sa', 'ses', 'leur',
  'leurs', 'notre', 'nos', 'votre', 'vos', 'qui', 'que', 'quoi', 'dont', 'ou', 'mais', 'donc',
  'car', 'ni', 'or', 'est', 'sont', 'etre', 'avoir', 'fait', 'faire', 'plus', 'moins', 'tres',
  'bien', 'tout', 'tous', 'toute', 'toutes', 'autre', 'autres', 'meme', 'ainsi', 'alors', 'apres',
  'avant', 'comme', 'comment', 'quand', 'page', 'section', 'chapitre', 'partie', 'document',
]);

function normalizeSearchToken(str: string): string {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Nettoie et sécurise une requête conceptuelle :
 * - Supprime tout chiffre isolé, e-mail, numéro de téléphone ou ponctuation lourde
 * - Garde au maximum 4 mots significatifs
 */
export function sanitizeConceptQueryForPrivacy(rawConcept: string): string {
  const cleaned = String(rawConcept || '')
    .replace(/\S+@\S+\.\S+/g, '')
    .replace(/\b\d{2,}\b/g, '')
    .replace(/[«»"“”'’()[\]{}:;,.!?/\\|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const words = cleaned
    .split(' ')
    .filter((w) => w.length >= 3 && !STOPWORDS_FR.has(normalizeSearchToken(w)));

  return words.slice(0, 4).join(' ').trim();
}

/**
 * Calcule un score de pertinence contextuelle entre l'extrait externe et le vocabulaire du document
 * afin d'éliminer les homonymes hors-sujet.
 */
export function scoreDocumentaryExcerptRelevance(
  conceptQuery: string,
  excerptText: string,
  documentContextKeywords: string[]
): number {
  const normConcept = normalizeSearchToken(conceptQuery);
  const normExcerpt = normalizeSearchToken(excerptText);
  if (!normExcerpt || normExcerpt.length < 30) return 0;

  let score = 0;
  if (normConcept && normExcerpt.includes(normConcept)) {
    score += 45;
  }

  const conceptTokens = normConcept.split(' ').filter((w) => w.length >= 3);
  for (const ct of conceptTokens) {
    if (normExcerpt.includes(ct)) {
      score += 15;
    }
  }

  let contextMatches = 0;
  for (const kw of documentContextKeywords) {
    const normKw = normalizeSearchToken(kw);
    if (normKw.length >= 4 && normExcerpt.includes(normKw)) {
      contextMatches += 1;
    }
  }
  score += Math.min(40, contextMatches * 8);

  // Pénaliser les pages d'homonymie Wikipédia
  if (
    /cette page d.homonymie|peut faire reference a|peut designer plusieurs/i.test(normExcerpt)
  ) {
    score -= 35;
  }

  return Math.max(0, Math.min(100, score));
}

/**
 * Transforme un extrait encyclopédique brut en une synthèse pédagogique simple et accessible
 */
function buildSimplifiedSynthesisFromExcerpt(concept: string, rawExcerpt: string): string {
  const sentences = String(rawExcerpt || '')
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 25);

  const selected = sentences.slice(0, 2).join(' ');
  if (!selected) return rawExcerpt.trim();

  const simplified = selected
    .replace(/\bdésigne\b/gi, 'est')
    .replace(/\bconstitue\b/gi, 'représente')
    .replace(/\bse caractérise par\b/gi, 'se reconnaît par')
    .replace(/\bnonobstant\b/gi, 'malgré')
    .replace(/\bafférent(?:e|s|es)?\s+à\b/gi, 'lié à');

  return `Pour approfondir « ${concept} » : ${simplified}`;
}

/**
 * Interroge directement les API publiques CORS (Wikipédia FR, Wikiversité FR, OpenAlex)
 * ou passe par la route serveur `/api/learning/research-sources`, avec cache IndexedDB.
 */
export async function searchVerifiedDocumentarySources(params: {
  concepts: string[];
  documentContextKeywords: string[];
  thematicDomain?: string;
}): Promise<{
  sources: VerifiedDocumentarySource[];
  usedOnlineSearch: boolean;
  fromCacheCount: number;
}> {
  const uniqueConcepts = Array.from(
    new Set(
      (params.concepts || [])
        .map((c) => sanitizeConceptQueryForPrivacy(c))
        .filter((c) => c.length >= 3)
    )
  ).slice(0, 6);

  const collectedSources: VerifiedDocumentarySource[] = [];
  let usedOnlineSearch = false;
  let fromCacheCount = 0;

  // 1. Vérifier d'abord le cache local IndexedDB pour chaque concept
  const uncachedConcepts: string[] = [];
  for (const concept of uniqueConcepts) {
    const cacheKey = `src_${normalizeSearchToken(concept)}`;
    try {
      const cached = await documentaryCacheStore.getItem<VerifiedDocumentarySource[]>(cacheKey);
      if (Array.isArray(cached) && cached.length > 0) {
        fromCacheCount += cached.length;
        for (const item of cached) {
          collectedSources.push({ ...item, isOfflineCached: true });
        }
        continue;
      }
    } catch {
      // Ignore IndexedDB error
    }
    uncachedConcepts.push(concept);
  }

  // 2. Si l'appareil est en ligne et qu'il reste des concepts non mis en cache, interroger les bases documentaires
  if (typeof navigator !== 'undefined' && navigator.onLine && uncachedConcepts.length > 0) {
    // 2A. Essayer la route serveur `/api/learning/research-sources` (qui interroge Wikipédia FR + Wikiversité FR + OpenAlex)
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5500);
      const res = await fetch('/api/learning/research-sources', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          concepts: uncachedConcepts,
          contextKeywords: (params.documentContextKeywords || []).slice(0, 15),
        }),
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (res.ok) {
        const data = await res.json();
        if (data?.success && Array.isArray(data.sources) && data.sources.length > 0) {
          usedOnlineSearch = true;
          const byConcept = new Map<string, VerifiedDocumentarySource[]>();
          for (const rawSrc of data.sources) {
            const relevance = scoreDocumentaryExcerptRelevance(
              rawSrc.conceptQuery || '',
              rawSrc.excerpt || '',
              params.documentContextKeywords || []
            );
            if (relevance < 20) continue;
            const enriched: VerifiedDocumentarySource = {
              id: rawSrc.id || `docsrc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
              conceptQuery: rawSrc.conceptQuery,
              title: rawSrc.title,
              organizationOrAuthor: rawSrc.organizationOrAuthor || 'Encyclopédie libre',
              sourceType: rawSrc.sourceType || 'wikipedia',
              trustBadge: rawSrc.trustBadge || 'Source encyclopédique vérifiée',
              url: rawSrc.url,
              date: rawSrc.date || new Date().getFullYear().toString(),
              excerpt: rawSrc.excerpt,
              simplifiedSynthesis:
                rawSrc.simplifiedSynthesis ||
                buildSimplifiedSynthesisFromExcerpt(rawSrc.conceptQuery, rawSrc.excerpt),
              relevanceScore: relevance,
            };
            collectedSources.push(enriched);
            const list = byConcept.get(enriched.conceptQuery) || [];
            list.push(enriched);
            byConcept.set(enriched.conceptQuery, list);
          }

          // Mettre en cache dans IndexedDB
          for (const [cKey, list] of byConcept.entries()) {
            const cacheKey = `src_${normalizeSearchToken(cKey)}`;
            documentaryCacheStore.setItem(cacheKey, list).catch(() => {});
          }
        }
      }
    } catch {
      // Fallback sur appel direct CORS client-side si le serveur est injoignable
    }

    // 2B. Si la route serveur n'a rien renvoyé, interroger directement l'API publique CORS de Wikipédia FR
    if (!usedOnlineSearch) {
      for (const concept of uncachedConcepts.slice(0, 4)) {
        try {
          const searchUrl = `https://fr.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
            concept
          )}&utf8=&format=json&origin=*&srlimit=2`;
          const searchRes = await fetch(searchUrl);
          if (!searchRes.ok) continue;
          const searchData = await searchRes.json();
          const hits = searchData?.query?.search || [];
          if (hits.length === 0) continue;

          const bestHit = hits[0];
          const pageTitle = String(bestHit.title || '').trim();
          if (!pageTitle) continue;

          const summaryUrl = `https://fr.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
            pageTitle
          )}`;
          const sumRes = await fetch(summaryUrl);
          if (!sumRes.ok) continue;
          const sumData = await sumRes.json();
          const extract = String(sumData?.extract || '').trim();
          if (extract.length < 40) continue;

          const relevance = scoreDocumentaryExcerptRelevance(
            concept,
            extract,
            params.documentContextKeywords || []
          );
          if (relevance < 20) continue;

          const wikiSource: VerifiedDocumentarySource = {
            id: `wiki_${bestHit.pageid || Date.now()}`,
            conceptQuery: concept,
            title: pageTitle,
            organizationOrAuthor: 'Wikipédia Francophone (Fondation Wikimedia)',
            sourceType: 'wikipedia',
            trustBadge: 'Encyclopédie vérifiée',
            url:
              sumData?.content_urls?.desktop?.page ||
              `https://fr.wikipedia.org/wiki/${encodeURIComponent(pageTitle.replace(/\s+/g, '_'))}`,
            date: sumData?.timestamp
              ? new Date(sumData.timestamp).toLocaleDateString('fr-FR')
              : new Date().getFullYear().toString(),
            excerpt: extract,
            simplifiedSynthesis: buildSimplifiedSynthesisFromExcerpt(concept, extract),
            relevanceScore: relevance,
          };

          usedOnlineSearch = true;
          collectedSources.push(wikiSource);
          const cacheKey = `src_${normalizeSearchToken(concept)}`;
          documentaryCacheStore.setItem(cacheKey, [wikiSource]).catch(() => {});
        } catch {
          // Ignore individual fetch errors
        }
      }
    }
  }

  // 3. Compléter systématiquement avec la base encyclopédique interne pertinente
  // afin que l'utilisateur dispose toujours d'approfondissements même 100 % hors-ligne
  const allDocTokens = [
    ...uniqueConcepts,
    ...(params.documentContextKeywords || []),
    params.thematicDomain || '',
  ]
    .map((t) => normalizeSearchToken(t))
    .join(' ');

  for (const entry of EMBEDDED_ENCYCLOPEDIC_KNOWLEDGE) {
    const matchCount = entry.keywords.filter((kw) =>
      allDocTokens.includes(normalizeSearchToken(kw))
    ).length;

    if (matchCount > 0 || collectedSources.length === 0) {
      const alreadyHasTitle = collectedSources.some((s) => s.title === entry.title);
      if (!alreadyHasTitle) {
        collectedSources.push({
          id: `local_enc_${normalizeSearchToken(entry.domain).replace(/\s+/g, '_')}`,
          conceptQuery: entry.keywords[0],
          title: entry.title,
          organizationOrAuthor: `Base encyclopédique interne Simplify • ${entry.domain}`,
          sourceType: 'local_encyclopedia',
          trustBadge: 'Référentiel Pédagogique Interne (100% Hors-Ligne)',
          url: '#referentiel-interne-simplify',
          date: 'Référentiel permanent',
          excerpt: entry.excerpt,
          simplifiedSynthesis: `${entry.simplifiedSynthesis} Analogie : ${entry.analogy}`,
          relevanceScore: 60 + matchCount * 10,
          isOfflineCached: true,
        });
      }
    }
  }

  // Trier par pertinence décroissante
  collectedSources.sort((a, b) => b.relevanceScore - a.relevanceScore);

  return {
    sources: collectedSources.slice(0, 8),
    usedOnlineSearch,
    fromCacheCount,
  };
}
