/**
 * Simplify — Phase 2 Monetization Catalog & Idempotent Schema Bootstrap
 *
 * - Runs additive migration `drizzle/0021_monetization_core.sql` via adminPool.
 * - Seeds modules, external/local providers, capabilities (with strict `is_free_by_policy`
 *   protection for all free tools), validated PAYG credit packs, and decoupled plan rules.
 * - Strictly idempotent (`ON CONFLICT DO NOTHING`) — NEVER alters existing plans, prices,
 *   user subscriptions, or existing credit balances.
 */

import fs from 'fs';
import path from 'path';
import { adminPool, pool } from '../../../src/db/index.ts';
import type { BillingMode, QuotaPeriod } from './types.ts';

let monetizationInitPromise: Promise<void> | null = null;
let monetizationInitialized = false;

interface ModuleSeed {
  code: string;
  name: string;
  description: string;
  category: string;
  iconEmoji: string;
  displayOrder: number;
}

interface ProviderSeed {
  code: string;
  name: string;
  providerType: string;
  defaultModel: string | null;
  isPaidExternal: boolean;
  priority: number;
  inputCostPer1mUsd: number;
  outputCostPer1mUsd: number;
  requestCostUsd: number;
  dailySoftCap: number | null;
}

interface CapabilitySeed {
  code: string;
  moduleCode: string;
  name: string;
  description: string;
  billingMode: BillingMode;
  isFreeByPolicy: boolean;
  isAiPowered: boolean;
  requiresExternalApi: boolean;
  defaultProviderCode: string | null;
  creditCost: number;
  unitLabel: string;
  estimatedUnitCostUsdMicros: number;
  defaultQuotaPeriod: QuotaPeriod;
  legacyResourceKey: string | null;
}

interface CreditPackSeed {
  id: string;
  slug: string;
  name: string;
  description: string;
  creditsAmount: number;
  price: number;
  currency: string;
  isPopular: boolean;
  displayOrder: number;
}

interface PlanRuleSeed {
  planId: string;
  capabilityCode: string;
  enabled: boolean;
  billingModeOverride?: BillingMode | null;
  quotaLimit: number | null;
  quotaPeriod: QuotaPeriod;
  creditCostOverride?: number | null;
  priorityTier?: number;
}

export const MONETIZATION_MODULES_SEED: ModuleSeed[] = [
  { code: 'editor_documents', name: 'Éditeur & Documents', description: 'Création, édition, signatures, mise en page et gestion documentaire', category: 'core', iconEmoji: '📄', displayOrder: 10 },
  { code: 'flipbooks_export', name: 'Flipbooks & Exports', description: 'Publication interactive HTML autonome, PDF, DOCX et partages', category: 'core', iconEmoji: '📖', displayOrder: 20 },
  { code: 'ai_assistant', name: 'Assistant IA Documentaire', description: 'Rédaction, correction, synthèse, SEO, extraction de tableaux et analyse IA', category: 'ai', iconEmoji: '✨', displayOrder: 30 },
  { code: 'studio_documentaire', name: 'Simplify Studio Documentaire', description: 'Production structurée de documents longs avec recherche vérifiée et calculs', category: 'ai', iconEmoji: '🏛️', displayOrder: 40 },
  { code: 'ocr_vision', name: 'OCR & Vision', description: 'Extraction de texte locale et reconnaissance manuscrite / vision IA', category: 'ai', iconEmoji: '🔎', displayOrder: 50 },
  { code: 'audio_tts', name: 'Audio & Synthèse Vocale', description: 'Transcription audio, voix navigateur gratuite et synthèse vocale avancée', category: 'communication', iconEmoji: '🎙️', displayOrder: 60 },
  { code: 'simplify_translate', name: 'Simplify Translate', description: 'Traduction multilingue de textes, documents et contenus interactifs', category: 'communication', iconEmoji: '🌐', displayOrder: 70 },
  { code: 'simplify_live', name: 'Simplify Live', description: 'Interprétation multilingue en temps réel et gestion de réunions', category: 'communication', iconEmoji: '🎧', displayOrder: 80 },
  { code: 'simplify_learn', name: 'Simplify Learn', description: 'Guides d’étude, flashcards et quiz autonomes sans IA', category: 'education', iconEmoji: '🎓', displayOrder: 90 },
  { code: 'simplify_evaluation', name: 'Simplify Évaluation', description: 'Création d’examens, composition, correction et publication de résultats', category: 'education', iconEmoji: '📝', displayOrder: 100 },
  { code: 'forms_marketplace', name: 'Formulaires & Marketplace', description: 'Formulaires d’inscription, candidatures et offres d’opportunités', category: 'enterprise', iconEmoji: '📋', displayOrder: 110 },
  { code: 'excel_assistant', name: 'Assistant Excel', description: 'Import, analyse structurée, transformations et export de classeurs', category: 'productivity', iconEmoji: '📊', displayOrder: 120 },
  { code: 'geolocation_maps', name: 'Cartographie & Géolocalisation', description: 'Cartes interactives, géocodage et localisation de sites', category: 'productivity', iconEmoji: '🗺️', displayOrder: 130 },
  { code: 'compression_tools', name: 'Compression & Utilitaires', description: 'Compression PDF, images, médias et outils locaux sans IA', category: 'productivity', iconEmoji: '🗜️', displayOrder: 140 },
];

export const MONETIZATION_PROVIDERS_SEED: ProviderSeed[] = [
  { code: 'local_free', name: 'Moteur Local / Gratuit', providerType: 'local', defaultModel: null, isPaidExternal: false, priority: 10, inputCostPer1mUsd: 0, outputCostPer1mUsd: 0, requestCostUsd: 0, dailySoftCap: null },
  { code: 'gemini', name: 'Google Gemini', providerType: 'ai_llm', defaultModel: 'gemini-2.5-flash', isPaidExternal: true, priority: 20, inputCostPer1mUsd: 0.15, outputCostPer1mUsd: 0.60, requestCostUsd: 0, dailySoftCap: 5000 },
  { code: 'openai', name: 'OpenAI', providerType: 'ai_llm', defaultModel: 'gpt-4o-mini', isPaidExternal: true, priority: 30, inputCostPer1mUsd: 0.15, outputCostPer1mUsd: 0.60, requestCostUsd: 0, dailySoftCap: 3000 },
  { code: 'anthropic', name: 'Anthropic Claude', providerType: 'ai_llm', defaultModel: 'claude-3-5-haiku-latest', isPaidExternal: true, priority: 40, inputCostPer1mUsd: 0.80, outputCostPer1mUsd: 4.00, requestCostUsd: 0, dailySoftCap: 2000 },
  { code: 'deepseek', name: 'DeepSeek', providerType: 'ai_llm', defaultModel: 'deepseek-chat', isPaidExternal: true, priority: 50, inputCostPer1mUsd: 0.27, outputCostPer1mUsd: 1.10, requestCostUsd: 0, dailySoftCap: 3000 },
  { code: 'tavily', name: 'Tavily Web Search', providerType: 'search', defaultModel: 'basic', isPaidExternal: true, priority: 20, inputCostPer1mUsd: 0, outputCostPer1mUsd: 0, requestCostUsd: 0.008, dailySoftCap: 500 },
  { code: 'serper', name: 'Serper Search', providerType: 'search', defaultModel: 'search', isPaidExternal: true, priority: 30, inputCostPer1mUsd: 0, outputCostPer1mUsd: 0, requestCostUsd: 0.001, dailySoftCap: 1000 },
  { code: 'brave', name: 'Brave Search', providerType: 'search', defaultModel: 'web', isPaidExternal: true, priority: 40, inputCostPer1mUsd: 0, outputCostPer1mUsd: 0, requestCostUsd: 0.003, dailySoftCap: 1000 },
  { code: 'mapbox', name: 'Mapbox Maps & Geocoding', providerType: 'geo', defaultModel: 'styles-v12', isPaidExternal: true, priority: 20, inputCostPer1mUsd: 0, outputCostPer1mUsd: 0, requestCostUsd: 0.0005, dailySoftCap: 15000 },
  { code: 'moneroo', name: 'Moneroo Payments', providerType: 'payment', defaultModel: null, isPaidExternal: true, priority: 10, inputCostPer1mUsd: 0, outputCostPer1mUsd: 0, requestCostUsd: 0, dailySoftCap: null },
];

export const MONETIZATION_CAPABILITIES_SEED: CapabilitySeed[] = [
  // --- Outils gratuits par politique (NE DOIVENT JAMAIS DEVENIR PAYANTS AUTOMATIQUEMENT) ---
  { code: 'editor.create_edit', moduleCode: 'editor_documents', name: 'Édition & mise en forme de base', description: 'Création et édition locale de documents', billingMode: 'FREE', isFreeByPolicy: true, isAiPowered: false, requiresExternalApi: false, defaultProviderCode: 'local_free', creditCost: 0, unitLabel: 'operation', estimatedUnitCostUsdMicros: 0, defaultQuotaPeriod: 'none', legacyResourceKey: null },
  { code: 'editor.signature', moduleCode: 'editor_documents', name: 'Signature électronique visuelle', description: 'Apposition de signature manuscrite ou tampon sur document', billingMode: 'FREE', isFreeByPolicy: true, isAiPowered: false, requiresExternalApi: false, defaultProviderCode: 'local_free', creditCost: 0, unitLabel: 'operation', estimatedUnitCostUsdMicros: 0, defaultQuotaPeriod: 'none', legacyResourceKey: 'signatures' },
  { code: 'flipbook.standalone_html', moduleCode: 'flipbooks_export', name: 'Flipbook HTML autonome', description: 'Génération et lecture de flipbooks HTML autonomes', billingMode: 'FREE', isFreeByPolicy: true, isAiPowered: false, requiresExternalApi: false, defaultProviderCode: 'local_free', creditCost: 0, unitLabel: 'operation', estimatedUnitCostUsdMicros: 0, defaultQuotaPeriod: 'none', legacyResourceKey: null },
  { code: 'translate.text', moduleCode: 'simplify_translate', name: 'Traduction multilingue gratuite', description: 'Traduction de textes et documents via cascade linguistique', billingMode: 'FREE', isFreeByPolicy: true, isAiPowered: false, requiresExternalApi: false, defaultProviderCode: 'local_free', creditCost: 0, unitLabel: 'operation', estimatedUnitCostUsdMicros: 0, defaultQuotaPeriod: 'none', legacyResourceKey: null },
  { code: 'translate.linguistic_tts', moduleCode: 'audio_tts', name: 'Lecture vocale linguistique (Flipbooks)', description: 'Synthèse vocale linguistique gratuite pour flipbooks et textes', billingMode: 'FREE', isFreeByPolicy: true, isAiPowered: false, requiresExternalApi: false, defaultProviderCode: 'local_free', creditCost: 0, unitLabel: 'operation', estimatedUnitCostUsdMicros: 0, defaultQuotaPeriod: 'none', legacyResourceKey: null },
  { code: 'audio.browser_tts', moduleCode: 'audio_tts', name: 'Synthèse vocale navigateur', description: 'Lecture vocale locale côté navigateur', billingMode: 'FREE', isFreeByPolicy: true, isAiPowered: false, requiresExternalApi: false, defaultProviderCode: 'local_free', creditCost: 0, unitLabel: 'operation', estimatedUnitCostUsdMicros: 0, defaultQuotaPeriod: 'none', legacyResourceKey: null },
  { code: 'live.realtime_session', moduleCode: 'simplify_live', name: 'Interprétation Live (cascade gratuite)', description: 'Réunions et interprétation temps réel sans API payante obligatoire', billingMode: 'FREE', isFreeByPolicy: true, isAiPowered: false, requiresExternalApi: false, defaultProviderCode: 'local_free', creditCost: 0, unitLabel: 'operation', estimatedUnitCostUsdMicros: 0, defaultQuotaPeriod: 'none', legacyResourceKey: null },
  { code: 'learn.autonomous', moduleCode: 'simplify_learn', name: 'Guides d’étude, Flashcards & Quiz autonomes', description: 'Apprentissage structuré 100 % sans IA', billingMode: 'FREE', isFreeByPolicy: true, isAiPowered: false, requiresExternalApi: false, defaultProviderCode: 'local_free', creditCost: 0, unitLabel: 'operation', estimatedUnitCostUsdMicros: 0, defaultQuotaPeriod: 'none', legacyResourceKey: null },
  { code: 'evaluation.exams', moduleCode: 'simplify_evaluation', name: 'Examens & Corrections Simplify Évaluation', description: 'Création, composition et correction d’évaluations', billingMode: 'FREE', isFreeByPolicy: true, isAiPowered: false, requiresExternalApi: false, defaultProviderCode: 'local_free', creditCost: 0, unitLabel: 'operation', estimatedUnitCostUsdMicros: 0, defaultQuotaPeriod: 'none', legacyResourceKey: null },
  { code: 'excel.assistant', moduleCode: 'excel_assistant', name: 'Assistant Excel local', description: 'Import, analyse, transformations et export de feuilles Excel', billingMode: 'FREE', isFreeByPolicy: true, isAiPowered: false, requiresExternalApi: false, defaultProviderCode: 'local_free', creditCost: 0, unitLabel: 'operation', estimatedUnitCostUsdMicros: 0, defaultQuotaPeriod: 'none', legacyResourceKey: null },
  { code: 'geo.maps_lookup', moduleCode: 'geolocation_maps', name: 'Cartes & Géolocalisation', description: 'Affichage cartographique et recherche d’adresses protégée par cache', billingMode: 'FREE', isFreeByPolicy: true, isAiPowered: false, requiresExternalApi: true, defaultProviderCode: 'mapbox', creditCost: 0, unitLabel: 'operation', estimatedUnitCostUsdMicros: 500, defaultQuotaPeriod: 'daily', legacyResourceKey: null },
  { code: 'compress.asset', moduleCode: 'compression_tools', name: 'Compression locale PDF/Images/Médias', description: 'Compression locale protégée par plafond de concurrence', billingMode: 'FREE', isFreeByPolicy: true, isAiPowered: false, requiresExternalApi: false, defaultProviderCode: 'local_free', creditCost: 0, unitLabel: 'operation', estimatedUnitCostUsdMicros: 0, defaultQuotaPeriod: 'none', legacyResourceKey: null },
  { code: 'ocr.local_extract', moduleCode: 'ocr_vision', name: 'OCR local (sans IA payante)', description: 'Extraction de texte locale fallback', billingMode: 'FREE', isFreeByPolicy: true, isAiPowered: false, requiresExternalApi: false, defaultProviderCode: 'local_free', creditCost: 0, unitLabel: 'operation', estimatedUnitCostUsdMicros: 0, defaultQuotaPeriod: 'none', legacyResourceKey: null },
  { code: 'forms.manage', moduleCode: 'forms_marketplace', name: 'Formulaires & Inscriptions', description: 'Création et collecte de formulaires et candidatures', billingMode: 'FREE', isFreeByPolicy: true, isAiPowered: false, requiresExternalApi: false, defaultProviderCode: 'local_free', creditCost: 0, unitLabel: 'operation', estimatedUnitCostUsdMicros: 0, defaultQuotaPeriod: 'none', legacyResourceKey: null },

  // --- Capacités soumises à QUOTA / SUBSCRIPTION_INCLUDED ---
  { code: 'documents.cloud_storage', moduleCode: 'editor_documents', name: 'Stockage cloud de documents', description: 'Nombre de documents sauvegardés dans le cloud selon l’offre', billingMode: 'QUOTA', isFreeByPolicy: false, isAiPowered: false, requiresExternalApi: false, defaultProviderCode: 'local_free', creditCost: 0, unitLabel: 'document', estimatedUnitCostUsdMicros: 0, defaultQuotaPeriod: 'lifetime', legacyResourceKey: 'documents' },
  { code: 'flipbook.cloud_share', moduleCode: 'flipbooks_export', name: 'Partage cloud de Flipbooks', description: 'Hébergement de liens partagés de flipbooks', billingMode: 'QUOTA', isFreeByPolicy: false, isAiPowered: false, requiresExternalApi: false, defaultProviderCode: 'local_free', creditCost: 0, unitLabel: 'flipbook', estimatedUnitCostUsdMicros: 0, defaultQuotaPeriod: 'lifetime', legacyResourceKey: 'shared_flipbooks' },
  { code: 'export.watermark_free', moduleCode: 'flipbooks_export', name: 'Exports professionnels sans filigrane', description: 'Exports PDF/DOCX propres inclus dans les offres payantes', billingMode: 'SUBSCRIPTION_INCLUDED', isFreeByPolicy: false, isAiPowered: false, requiresExternalApi: false, defaultProviderCode: 'local_free', creditCost: 0, unitLabel: 'export', estimatedUnitCostUsdMicros: 0, defaultQuotaPeriod: 'monthly', legacyResourceKey: 'exports' },

  // --- Capacités IA / Externes facturées en CREDITS, USAGE_METERED ou HYBRID ---
  { code: 'ai.chat', moduleCode: 'ai_assistant', name: 'Assistant IA (Chat / Rédaction)', description: 'Interaction conversationnelle et aide rédactionnelle IA', billingMode: 'HYBRID', isFreeByPolicy: false, isAiPowered: true, requiresExternalApi: true, defaultProviderCode: 'gemini', creditCost: 2, unitLabel: 'operation', estimatedUnitCostUsdMicros: 1500, defaultQuotaPeriod: 'monthly', legacyResourceKey: 'assistant' },
  { code: 'ai.generate_document', moduleCode: 'ai_assistant', name: 'Génération de document IA', description: 'Rédaction structurée d’un document par IA', billingMode: 'CREDITS', isFreeByPolicy: false, isAiPowered: true, requiresExternalApi: true, defaultProviderCode: 'gemini', creditCost: 5, unitLabel: 'document', estimatedUnitCostUsdMicros: 4000, defaultQuotaPeriod: 'monthly', legacyResourceKey: 'assistant' },
  { code: 'ai.correct_document', moduleCode: 'ai_assistant', name: 'Correction & amélioration IA', description: 'Relecture orthographique, stylistique et reformulation IA', billingMode: 'CREDITS', isFreeByPolicy: false, isAiPowered: true, requiresExternalApi: true, defaultProviderCode: 'gemini', creditCost: 2, unitLabel: 'operation', estimatedUnitCostUsdMicros: 1500, defaultQuotaPeriod: 'monthly', legacyResourceKey: 'assistant' },
  { code: 'ai.summarize', moduleCode: 'ai_assistant', name: 'Synthèse IA de document', description: 'Résumé exécutif intelligent d’un document', billingMode: 'CREDITS', isFreeByPolicy: false, isAiPowered: true, requiresExternalApi: true, defaultProviderCode: 'gemini', creditCost: 2, unitLabel: 'operation', estimatedUnitCostUsdMicros: 1500, defaultQuotaPeriod: 'monthly', legacyResourceKey: 'assistant' },
  { code: 'ai.extract_table', moduleCode: 'ai_assistant', name: 'Extraction IA de tableau', description: 'Structuration intelligente de tableaux depuis texte ou document', billingMode: 'CREDITS', isFreeByPolicy: false, isAiPowered: true, requiresExternalApi: true, defaultProviderCode: 'gemini', creditCost: 3, unitLabel: 'operation', estimatedUnitCostUsdMicros: 2500, defaultQuotaPeriod: 'monthly', legacyResourceKey: 'pdf_analysis' },
  { code: 'ai.analyze_seo', moduleCode: 'ai_assistant', name: 'Analyse SEO IA', description: 'Audit éditorial et recommandations SEO par IA', billingMode: 'CREDITS', isFreeByPolicy: false, isAiPowered: true, requiresExternalApi: true, defaultProviderCode: 'gemini', creditCost: 2, unitLabel: 'operation', estimatedUnitCostUsdMicros: 1500, defaultQuotaPeriod: 'monthly', legacyResourceKey: 'assistant' },
  { code: 'ai.analyze_pdf', moduleCode: 'ai_assistant', name: 'Analyse approfondie PDF IA', description: 'Extraction structurée et compréhension IA de PDF', billingMode: 'HYBRID', isFreeByPolicy: false, isAiPowered: true, requiresExternalApi: true, defaultProviderCode: 'gemini', creditCost: 4, unitLabel: 'document', estimatedUnitCostUsdMicros: 3500, defaultQuotaPeriod: 'monthly', legacyResourceKey: 'pdf_analysis' },
  { code: 'ai.generate_cover', moduleCode: 'ai_assistant', name: 'Génération de couverture visuelle IA', description: 'Création de couverture graphique par modèle d’image IA', billingMode: 'HYBRID', isFreeByPolicy: false, isAiPowered: true, requiresExternalApi: true, defaultProviderCode: 'gemini', creditCost: 10, unitLabel: 'image', estimatedUnitCostUsdMicros: 20000, defaultQuotaPeriod: 'monthly', legacyResourceKey: 'cover' },
  { code: 'ocr.ai_vision', moduleCode: 'ocr_vision', name: 'OCR & Manuscrit IA Vision', description: 'Reconnaissance optique avancée de scans et écritures manuscrites', billingMode: 'HYBRID', isFreeByPolicy: false, isAiPowered: true, requiresExternalApi: true, defaultProviderCode: 'gemini', creditCost: 3, unitLabel: 'page', estimatedUnitCostUsdMicros: 3000, defaultQuotaPeriod: 'monthly', legacyResourceKey: 'ocr' },
  { code: 'audio.ai_transcribe', moduleCode: 'audio_tts', name: 'Transcription audio IA', description: 'Transcription fidèle d’enregistrements audio par IA', billingMode: 'HYBRID', isFreeByPolicy: false, isAiPowered: true, requiresExternalApi: true, defaultProviderCode: 'gemini', creditCost: 5, unitLabel: 'minute', estimatedUnitCostUsdMicros: 5000, defaultQuotaPeriod: 'monthly', legacyResourceKey: 'audio' },
  { code: 'audio.ai_tts_premium', moduleCode: 'audio_tts', name: 'Synthèse vocale neurale IA (optionnelle)', description: 'Voix IA premium à la demande (facturée aux crédits)', billingMode: 'CREDITS', isFreeByPolicy: false, isAiPowered: true, requiresExternalApi: true, defaultProviderCode: 'gemini', creditCost: 2, unitLabel: '1k_chars', estimatedUnitCostUsdMicros: 3000, defaultQuotaPeriod: 'monthly', legacyResourceKey: 'tts' },

  // --- Bibliothèque Vocale Multilingue (Translate & Flybook) ---
  { code: 'voice.basic_tts', moduleCode: 'audio_tts', name: 'Voix basiques gratuites (5 voix internes)', description: 'Synthèse vocale interne gratuite (3 voix masculines, 2 voix féminines) sans consommation de crédits', billingMode: 'FREE', isFreeByPolicy: true, isAiPowered: false, requiresExternalApi: false, defaultProviderCode: 'internal', creditCost: 0, unitLabel: 'operation', estimatedUnitCostUsdMicros: 0, defaultQuotaPeriod: 'none', legacyResourceKey: null },
  { code: 'voice.pro_tts_short', moduleCode: 'audio_tts', name: 'Voix professionnelle premium (texte court)', description: 'Génération audio haute qualité avec voix professionnelle et style de lecture', billingMode: 'CREDITS', isFreeByPolicy: false, isAiPowered: true, requiresExternalApi: true, defaultProviderCode: 'gemini', creditCost: 2, unitLabel: '1k_chars', estimatedUnitCostUsdMicros: 3000, defaultQuotaPeriod: 'monthly', legacyResourceKey: 'tts' },
  { code: 'voice.pro_tts_long_segment', moduleCode: 'audio_tts', name: 'Voix professionnelle premium (document / livre segmenté)', description: 'Génération audio segmentée pour document complet ou livre Flybook', billingMode: 'CREDITS', isFreeByPolicy: false, isAiPowered: true, requiresExternalApi: true, defaultProviderCode: 'gemini', creditCost: 2, unitLabel: 'segment', estimatedUnitCostUsdMicros: 3000, defaultQuotaPeriod: 'monthly', legacyResourceKey: 'tts' },
  { code: 'voice.clone_create_profile', moduleCode: 'audio_tts', name: 'Création d’un profil de voix clonée', description: 'Analyse d’échantillon vocal et création d’un profil de voix clonée personnel isolé', billingMode: 'CREDITS', isFreeByPolicy: false, isAiPowered: true, requiresExternalApi: true, defaultProviderCode: 'gemini', creditCost: 15, unitLabel: 'profile', estimatedUnitCostUsdMicros: 25000, defaultQuotaPeriod: 'monthly', legacyResourceKey: 'tts' },
  { code: 'voice.clone_tts_generation', moduleCode: 'audio_tts', name: 'Génération audio avec voix clonée', description: 'Synthèse vocale multilingue utilisant le profil de voix clonée de l’utilisateur', billingMode: 'CREDITS', isFreeByPolicy: false, isAiPowered: true, requiresExternalApi: true, defaultProviderCode: 'gemini', creditCost: 3, unitLabel: '1k_chars', estimatedUnitCostUsdMicros: 4500, defaultQuotaPeriod: 'monthly', legacyResourceKey: 'tts' },

  // --- Studio Documentaire (USAGE_METERED / CREDITS) ---
  { code: 'studio.plan_outline', moduleCode: 'studio_documentaire', name: 'Planification IA Studio Documentaire', description: 'Structuration intelligente du plan détaillé', billingMode: 'CREDITS', isFreeByPolicy: false, isAiPowered: true, requiresExternalApi: true, defaultProviderCode: 'gemini', creditCost: 2, unitLabel: 'operation', estimatedUnitCostUsdMicros: 2000, defaultQuotaPeriod: 'monthly', legacyResourceKey: 'assistant' },
  { code: 'studio.generate_section', moduleCode: 'studio_documentaire', name: 'Rédaction IA de section Studio', description: 'Production contrôlée d’une section documentaire longue', billingMode: 'USAGE_METERED', isFreeByPolicy: false, isAiPowered: true, requiresExternalApi: true, defaultProviderCode: 'gemini', creditCost: 2, unitLabel: 'section', estimatedUnitCostUsdMicros: 4000, defaultQuotaPeriod: 'monthly', legacyResourceKey: 'assistant' },
  { code: 'studio.ai_action', moduleCode: 'studio_documentaire', name: 'Action éditoriale IA Studio', description: 'Enrichissement, réécriture ou vérification qualité IA d’une section', billingMode: 'CREDITS', isFreeByPolicy: false, isAiPowered: true, requiresExternalApi: true, defaultProviderCode: 'gemini', creditCost: 1, unitLabel: 'operation', estimatedUnitCostUsdMicros: 1500, defaultQuotaPeriod: 'monthly', legacyResourceKey: 'assistant' },
  { code: 'studio.web_research', moduleCode: 'studio_documentaire', name: 'Recherche documentaire externe vérifiée', description: 'Recherche web structurée (Tavily/Serper/Brave + sources académiques)', billingMode: 'QUOTA', isFreeByPolicy: false, isAiPowered: false, requiresExternalApi: true, defaultProviderCode: 'tavily', creditCost: 0, unitLabel: 'search', estimatedUnitCostUsdMicros: 8000, defaultQuotaPeriod: 'daily', legacyResourceKey: null },
];

export const VALIDATED_CREDIT_PACKS_SEED: CreditPackSeed[] = [
  {
    id: 'pack_150',
    slug: 'pack-150-credits',
    name: 'Pack Découverte — 150 crédits',
    description: '150 crédits IA indépendants de votre abonnement, sans date d’expiration.',
    creditsAmount: 150,
    price: 2500,
    currency: 'XOF',
    isPopular: false,
    displayOrder: 10,
  },
  {
    id: 'pack_500',
    slug: 'pack-500-credits',
    name: 'Pack Standard — 500 crédits',
    description: '500 crédits IA indépendants de votre abonnement, idéals pour Studio Documentaire.',
    creditsAmount: 500,
    price: 7500,
    currency: 'XOF',
    isPopular: true,
    displayOrder: 20,
  },
  {
    id: 'pack_1500',
    slug: 'pack-1500-credits',
    name: 'Pack Intensif — 1 500 crédits',
    description: '1 500 crédits IA permanents à tarif dégressif pour une production régulière.',
    creditsAmount: 1500,
    price: 19500,
    currency: 'XOF',
    isPopular: false,
    displayOrder: 30,
  },
  {
    id: 'pack_5000',
    slug: 'pack-5000-credits',
    name: 'Pack Organisation — 5 000 crédits',
    description: '5 000 crédits IA permanents pour équipes, cabinets et établissements.',
    creditsAmount: 5000,
    price: 55000,
    currency: 'XOF',
    isPopular: false,
    displayOrder: 40,
  },
];

// Default decoupled rules attached ONLY to existing legacy plan IDs ('free', 'pro', 'business')
// without altering any row, price, or column in the legacy `plans` table.
const LEGACY_PLAN_RULES_SEED: PlanRuleSeed[] = [
  // FREE plan rules
  { planId: 'free', capabilityCode: 'documents.cloud_storage', enabled: true, quotaLimit: 5, quotaPeriod: 'lifetime' },
  { planId: 'free', capabilityCode: 'flipbook.cloud_share', enabled: true, quotaLimit: 1, quotaPeriod: 'lifetime' },
  { planId: 'free', capabilityCode: 'export.watermark_free', enabled: false, quotaLimit: 0, quotaPeriod: 'monthly' },
  { planId: 'free', capabilityCode: 'studio.web_research', enabled: true, quotaLimit: 40, quotaPeriod: 'daily' },
  { planId: 'free', capabilityCode: 'ai.chat', enabled: true, billingModeOverride: 'CREDITS', quotaLimit: -1, quotaPeriod: 'monthly' },
  { planId: 'free', capabilityCode: 'ai.analyze_pdf', enabled: true, billingModeOverride: 'CREDITS', quotaLimit: -1, quotaPeriod: 'monthly' },
  { planId: 'free', capabilityCode: 'ai.generate_cover', enabled: true, billingModeOverride: 'CREDITS', quotaLimit: -1, quotaPeriod: 'monthly' },
  { planId: 'free', capabilityCode: 'ocr.ai_vision', enabled: true, billingModeOverride: 'CREDITS', quotaLimit: -1, quotaPeriod: 'monthly' },
  { planId: 'free', capabilityCode: 'audio.ai_transcribe', enabled: true, billingModeOverride: 'CREDITS', quotaLimit: -1, quotaPeriod: 'monthly' },

  // PRO plan rules
  { planId: 'pro', capabilityCode: 'documents.cloud_storage', enabled: true, quotaLimit: -1, quotaPeriod: 'lifetime' },
  { planId: 'pro', capabilityCode: 'flipbook.cloud_share', enabled: true, quotaLimit: 20, quotaPeriod: 'lifetime' },
  { planId: 'pro', capabilityCode: 'export.watermark_free', enabled: true, quotaLimit: -1, quotaPeriod: 'monthly' },
  { planId: 'pro', capabilityCode: 'studio.web_research', enabled: true, quotaLimit: 80, quotaPeriod: 'daily', priorityTier: 1 },
  { planId: 'pro', capabilityCode: 'ai.chat', enabled: true, quotaLimit: -1, quotaPeriod: 'monthly', priorityTier: 1 },
  { planId: 'pro', capabilityCode: 'ai.analyze_pdf', enabled: true, quotaLimit: -1, quotaPeriod: 'monthly', priorityTier: 1 },
  { planId: 'pro', capabilityCode: 'ai.generate_cover', enabled: true, quotaLimit: -1, quotaPeriod: 'monthly', priorityTier: 1 },
  { planId: 'pro', capabilityCode: 'ocr.ai_vision', enabled: true, quotaLimit: -1, quotaPeriod: 'monthly', priorityTier: 1 },
  { planId: 'pro', capabilityCode: 'audio.ai_transcribe', enabled: true, quotaLimit: -1, quotaPeriod: 'monthly', priorityTier: 1 },

  // BUSINESS plan rules
  { planId: 'business', capabilityCode: 'documents.cloud_storage', enabled: true, quotaLimit: -1, quotaPeriod: 'lifetime', priorityTier: 2 },
  { planId: 'business', capabilityCode: 'flipbook.cloud_share', enabled: true, quotaLimit: -1, quotaPeriod: 'lifetime', priorityTier: 2 },
  { planId: 'business', capabilityCode: 'export.watermark_free', enabled: true, quotaLimit: -1, quotaPeriod: 'monthly', priorityTier: 2 },
  { planId: 'business', capabilityCode: 'studio.web_research', enabled: true, quotaLimit: 200, quotaPeriod: 'daily', priorityTier: 2 },
  { planId: 'business', capabilityCode: 'ai.chat', enabled: true, quotaLimit: -1, quotaPeriod: 'monthly', priorityTier: 2 },
  { planId: 'business', capabilityCode: 'ai.analyze_pdf', enabled: true, quotaLimit: -1, quotaPeriod: 'monthly', priorityTier: 2 },
  { planId: 'business', capabilityCode: 'ai.generate_cover', enabled: true, quotaLimit: -1, quotaPeriod: 'monthly', priorityTier: 2 },
  { planId: 'business', capabilityCode: 'ocr.ai_vision', enabled: true, quotaLimit: -1, quotaPeriod: 'monthly', priorityTier: 2 },
  { planId: 'business', capabilityCode: 'audio.ai_transcribe', enabled: true, quotaLimit: -1, quotaPeriod: 'monthly', priorityTier: 2 },
  // ESSENTIEL plan rules (4 900 FCFA/mois, 300 crédits mensuels)
  { planId: 'essentiel', capabilityCode: 'documents.cloud_storage', enabled: true, quotaLimit: 50, quotaPeriod: 'lifetime', priorityTier: 1 },
  { planId: 'essentiel', capabilityCode: 'flipbook.cloud_share', enabled: true, quotaLimit: 5, quotaPeriod: 'lifetime', priorityTier: 1 },
  { planId: 'essentiel', capabilityCode: 'export.watermark_free', enabled: true, quotaLimit: -1, quotaPeriod: 'monthly', priorityTier: 1 },
  { planId: 'essentiel', capabilityCode: 'studio.web_research', enabled: true, quotaLimit: 60, quotaPeriod: 'daily', priorityTier: 1 },
  { planId: 'essentiel', capabilityCode: 'ai.chat', enabled: true, quotaLimit: -1, quotaPeriod: 'monthly', priorityTier: 1 },
  { planId: 'essentiel', capabilityCode: 'ai.analyze_pdf', enabled: true, quotaLimit: -1, quotaPeriod: 'monthly', priorityTier: 1 },
  { planId: 'essentiel', capabilityCode: 'ai.generate_cover', enabled: true, quotaLimit: -1, quotaPeriod: 'monthly', priorityTier: 1 },
  { planId: 'essentiel', capabilityCode: 'ocr.ai_vision', enabled: true, quotaLimit: -1, quotaPeriod: 'monthly', priorityTier: 1 },
  { planId: 'essentiel', capabilityCode: 'audio.ai_transcribe', enabled: true, quotaLimit: -1, quotaPeriod: 'monthly', priorityTier: 1 },

  // EDUCATION plan rules (Sur devis — établissements & universités)
  { planId: 'education', capabilityCode: 'documents.cloud_storage', enabled: true, quotaLimit: -1, quotaPeriod: 'lifetime', priorityTier: 2 },
  { planId: 'education', capabilityCode: 'flipbook.cloud_share', enabled: true, quotaLimit: -1, quotaPeriod: 'lifetime', priorityTier: 2 },
  { planId: 'education', capabilityCode: 'export.watermark_free', enabled: true, quotaLimit: -1, quotaPeriod: 'monthly', priorityTier: 2 },
  { planId: 'education', capabilityCode: 'studio.web_research', enabled: true, quotaLimit: 150, quotaPeriod: 'daily', priorityTier: 2 },
  { planId: 'education', capabilityCode: 'ai.chat', enabled: true, quotaLimit: -1, quotaPeriod: 'monthly', priorityTier: 2 },
  { planId: 'education', capabilityCode: 'ai.analyze_pdf', enabled: true, quotaLimit: -1, quotaPeriod: 'monthly', priorityTier: 2 },
  { planId: 'education', capabilityCode: 'ai.generate_cover', enabled: true, quotaLimit: -1, quotaPeriod: 'monthly', priorityTier: 2 },
  { planId: 'education', capabilityCode: 'ocr.ai_vision', enabled: true, quotaLimit: -1, quotaPeriod: 'monthly', priorityTier: 2 },
  { planId: 'education', capabilityCode: 'audio.ai_transcribe', enabled: true, quotaLimit: -1, quotaPeriod: 'monthly', priorityTier: 2 },
];

export const VALIDATED_COMMERCIAL_PLANS_SEED = [
  {
    id: 'free',
    name: 'Gratuit',
    slug: 'free',
    description: 'Outils essentiels gratuits + bonus initial unique de 25 crédits IA',
    price: 0,
    currency: 'XOF',
    billingPeriod: 'monthly',
    active: true,
    apiCredits: 0,
    storageLimit: 100,
    maxDocuments: 5,
    maxSharedFlipbooks: 1,
    maxAssistantRequests: 25,
    maxAudioRequests: 3,
    maxOcrRequests: 5,
    maxCoverGenerations: 2,
    maxPdfAnalysis: 3,
    maxTtsRequests: 10,
    quotas: {
      documents: 5,
      shared_flipbooks: 1,
      assistant: 25,
      ocr: 5,
      audio: 3,
      cover: 2,
      pdf_analysis: 3,
      tts: 10,
      storage_mb: 100,
      downloads: -1,
      signatures: -1,
    },
    features: [
      'Bonus initial unique de 25 crédits IA',
      'Tous les outils locaux & gratuits inclus (Translate, Live, Learn, Évaluation, Excel, Compression)',
      "Jusqu'à 5 documents cloud & 1 Flipbook hébergé",
      '100 Mo de stockage cloud sécurisé',
      'Rechargeable à tout moment par packs PAYG',
    ],
  },
  {
    id: 'essentiel',
    name: 'Essentiel',
    slug: 'essentiel',
    description: 'Idéal pour étudiants, indépendants et producteurs réguliers',
    price: 4900,
    currency: 'XOF',
    billingPeriod: 'monthly',
    active: true,
    apiCredits: 300,
    storageLimit: 2048,
    maxDocuments: 50,
    maxSharedFlipbooks: 5,
    maxAssistantRequests: 150,
    maxAudioRequests: 30,
    maxOcrRequests: 40,
    maxCoverGenerations: 15,
    maxPdfAnalysis: 25,
    maxTtsRequests: 40,
    quotas: {
      documents: 50,
      shared_flipbooks: 5,
      assistant: 150,
      ocr: 40,
      audio: 30,
      cover: 15,
      pdf_analysis: 25,
      tts: 40,
      storage_mb: 2048,
      downloads: -1,
      signatures: -1,
    },
    features: [
      '300 crédits IA mensuels inclus',
      'Exports PDF, Word & Flipbooks sans filigrane',
      "Jusqu'à 50 documents cloud & 5 Flipbooks hébergés",
      '2 Go de stockage cloud sécurisé',
      'Accès Studio Documentaire + recherche vérifiée (60/jour)',
    ],
  },
  {
    id: 'pro',
    name: 'Pro',
    slug: 'pro',
    description: 'Pour les professionnels, consultants et créateurs intensifs',
    price: 14900,
    currency: 'XOF',
    billingPeriod: 'monthly',
    active: true,
    apiCredits: 1200,
    storageLimit: 10240,
    maxDocuments: -1,
    maxSharedFlipbooks: 20,
    maxAssistantRequests: -1,
    maxAudioRequests: 120,
    maxOcrRequests: 150,
    maxCoverGenerations: 60,
    maxPdfAnalysis: 100,
    maxTtsRequests: 150,
    quotas: {
      documents: -1,
      shared_flipbooks: 20,
      assistant: -1,
      ocr: 150,
      audio: 120,
      cover: 60,
      pdf_analysis: 100,
      tts: 150,
      storage_mb: 10240,
      downloads: -1,
      signatures: -1,
    },
    features: [
      '1 200 crédits IA mensuels inclus',
      'Documents cloud illimités & 20 Flipbooks hébergés',
      'Exports professionnels sans filigrane',
      '10 Go de stockage cloud sécurisé',
      'Studio Documentaire prioritaire + recherche vérifiée (80/jour)',
      'Support prioritaire',
    ],
  },
  {
    id: 'business',
    name: 'Business',
    slug: 'business',
    description: 'Pour les cabinets, PME et organisations à fort volume documentaire',
    price: 39000,
    currency: 'XOF',
    billingPeriod: 'monthly',
    active: true,
    apiCredits: 3500,
    storageLimit: 51200,
    maxDocuments: -1,
    maxSharedFlipbooks: -1,
    maxAssistantRequests: -1,
    maxAudioRequests: -1,
    maxOcrRequests: -1,
    maxCoverGenerations: -1,
    maxPdfAnalysis: -1,
    maxTtsRequests: -1,
    quotas: {
      documents: -1,
      shared_flipbooks: -1,
      assistant: -1,
      ocr: -1,
      audio: -1,
      cover: -1,
      pdf_analysis: -1,
      tts: -1,
      storage_mb: 51200,
      downloads: -1,
      signatures: -1,
    },
    features: [
      '3 500 crédits IA mensuels inclus',
      'Documents, Flipbooks & Exports sans filigrane illimités',
      '50 Go de stockage cloud haute disponibilité',
      'Studio Documentaire haute priorité + recherche vérifiée (200/jour)',
      'Support dédié & accompagnement organisation',
    ],
  },
  {
    id: 'education',
    name: 'Éducation',
    slug: 'education',
    description: 'Offre sur devis dédiée aux écoles, universités et centres de formation',
    price: 0,
    currency: 'XOF',
    billingPeriod: 'custom',
    active: true,
    apiCredits: 0,
    storageLimit: 51200,
    maxDocuments: -1,
    maxSharedFlipbooks: -1,
    maxAssistantRequests: -1,
    maxAudioRequests: -1,
    maxOcrRequests: -1,
    maxCoverGenerations: -1,
    maxPdfAnalysis: -1,
    maxTtsRequests: -1,
    quotas: {
      documents: -1,
      shared_flipbooks: -1,
      assistant: -1,
      ocr: -1,
      audio: -1,
      cover: -1,
      pdf_analysis: -1,
      tts: -1,
      storage_mb: 51200,
      downloads: -1,
      signatures: -1,
    },
    features: [
      'Tarification sur devis adaptée aux effectifs',
      'Simplify Learn & Simplify Évaluation pour enseignants et étudiants',
      'Enveloppe de crédits IA mutualisés sur mesure',
      'Déploiement multi-comptes et accompagnement pédagogique',
    ],
  },
];

/**
 * Phase 3: Aligns the 5 validated canonical commercial offers (free, essentiel, pro, business, education)
 * without deleting or touching any custom/legacy plans or existing user subscriptions.
 */
export async function syncValidatedCommercialPlans(): Promise<void> {
  for (const p of VALIDATED_COMMERCIAL_PLANS_SEED) {
    await pool.query(
      `INSERT INTO plans (
        id, name, slug, description, price, currency, billing_period, active,
        quotas, api_credits, storage_limit, features,
        max_documents, max_shared_flipbooks, max_assistant_requests,
        max_audio_requests, max_ocr_requests, max_cover_generations,
        max_pdf_analysis, max_tts_requests, created_at, updated_at
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8,
        $9::jsonb, $10, $11, $12::jsonb,
        $13, $14, $15, $16, $17, $18, $19, $20, NOW(), NOW()
      )
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        slug = EXCLUDED.slug,
        description = EXCLUDED.description,
        price = EXCLUDED.price,
        currency = EXCLUDED.currency,
        billing_period = EXCLUDED.billing_period,
        active = EXCLUDED.active,
        quotas = EXCLUDED.quotas,
        api_credits = EXCLUDED.api_credits,
        storage_limit = EXCLUDED.storage_limit,
        features = EXCLUDED.features,
        max_documents = EXCLUDED.max_documents,
        max_shared_flipbooks = EXCLUDED.max_shared_flipbooks,
        max_assistant_requests = EXCLUDED.max_assistant_requests,
        max_audio_requests = EXCLUDED.max_audio_requests,
        max_ocr_requests = EXCLUDED.max_ocr_requests,
        max_cover_generations = EXCLUDED.max_cover_generations,
        max_pdf_analysis = EXCLUDED.max_pdf_analysis,
        max_tts_requests = EXCLUDED.max_tts_requests,
        updated_at = NOW()`,
      [
        p.id,
        p.name,
        p.slug,
        p.description,
        p.price,
        p.currency,
        p.billingPeriod,
        p.active,
        JSON.stringify(p.quotas),
        p.apiCredits,
        p.storageLimit,
        JSON.stringify(p.features),
        p.maxDocuments,
        p.maxSharedFlipbooks,
        p.maxAssistantRequests,
        p.maxAudioRequests,
        p.maxOcrRequests,
        p.maxCoverGenerations,
        p.maxPdfAnalysis,
        p.maxTtsRequests,
      ]
    );
  }
}

export async function ensureMonetizationDatabaseInitialized(): Promise<void> {
  if (monetizationInitialized) return;
  if (monetizationInitPromise) return monetizationInitPromise;

  monetizationInitPromise = (async () => {
    const ddl = adminPool || pool;
    const migration21Path = path.join(process.cwd(), 'drizzle', '0021_monetization_core.sql');
    await ddl.query(fs.readFileSync(migration21Path, 'utf8'));
    const migration22Path = path.join(process.cwd(), 'drizzle', '0022_monetization_guardrails.sql');
    if (fs.existsSync(migration22Path)) {
      await ddl.query(fs.readFileSync(migration22Path, 'utf8'));
    }
    await syncValidatedCommercialPlans();
    await seedMonetizationCatalogIfNeeded();
    monetizationInitialized = true;
  })().catch((err) => {
    monetizationInitPromise = null;
    throw err;
  });

  return monetizationInitPromise;
}

export async function seedMonetizationCatalogIfNeeded(): Promise<void> {
  const db = pool;

  for (const mod of MONETIZATION_MODULES_SEED) {
    await db.query(
      `INSERT INTO monetization_modules (
        code, name, description, category, icon_emoji, is_active, display_order
      ) VALUES ($1, $2, $3, $4, $5, TRUE, $6)
      ON CONFLICT (code) DO NOTHING`,
      [mod.code, mod.name, mod.description, mod.category, mod.iconEmoji, mod.displayOrder]
    );
  }

  for (const prov of MONETIZATION_PROVIDERS_SEED) {
    await db.query(
      `INSERT INTO monetization_providers (
        code, name, provider_type, default_model, is_paid_external, is_enabled,
        priority, input_cost_per_1m_usd, output_cost_per_1m_usd, request_cost_usd, daily_soft_cap
      ) VALUES ($1, $2, $3, $4, $5, TRUE, $6, $7, $8, $9, $10)
      ON CONFLICT (code) DO NOTHING`,
      [
        prov.code,
        prov.name,
        prov.providerType,
        prov.defaultModel,
        prov.isPaidExternal,
        prov.priority,
        prov.inputCostPer1mUsd,
        prov.outputCostPer1mUsd,
        prov.requestCostUsd,
        prov.dailySoftCap,
      ]
    );
  }

  for (const cap of MONETIZATION_CAPABILITIES_SEED) {
    await db.query(
      `INSERT INTO monetization_capabilities (
        code, module_code, name, description, billing_mode, is_free_by_policy,
        is_ai_powered, requires_external_api, default_provider_code, credit_cost,
        unit_label, estimated_unit_cost_usd_micros, default_quota_period, legacy_resource_key, status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, 'active')
      ON CONFLICT (code) DO NOTHING`,
      [
        cap.code,
        cap.moduleCode,
        cap.name,
        cap.description,
        cap.billingMode,
        cap.isFreeByPolicy,
        cap.isAiPowered,
        cap.requiresExternalApi,
        cap.defaultProviderCode,
        cap.creditCost,
        cap.unitLabel,
        cap.estimatedUnitCostUsdMicros,
        cap.defaultQuotaPeriod,
        cap.legacyResourceKey,
      ]
    );
  }

  for (const pack of VALIDATED_CREDIT_PACKS_SEED) {
    await db.query(
      `INSERT INTO credit_packs (
        id, slug, name, description, credits_amount, price, currency, is_active, is_popular, display_order
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE, $8, $9)
      ON CONFLICT (id) DO NOTHING`,
      [
        pack.id,
        pack.slug,
        pack.name,
        pack.description,
        pack.creditsAmount,
        pack.price,
        pack.currency,
        pack.isPopular,
        pack.displayOrder,
      ]
    );
  }

  // Only insert plan_capability_rules for plans that actually exist in `plans`
  const existingPlansRes = await db.query(`SELECT id FROM plans`);
  const existingPlanIds = new Set<string>(existingPlansRes.rows.map((r: any) => String(r.id)));

  for (const rule of LEGACY_PLAN_RULES_SEED) {
    if (!existingPlanIds.has(rule.planId)) continue;
    await db.query(
      `INSERT INTO plan_capability_rules (
        plan_id, capability_code, enabled, billing_mode_override,
        quota_limit, quota_period, credit_cost_override, priority_tier
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      ON CONFLICT (plan_id, capability_code) DO NOTHING`,
      [
        rule.planId,
        rule.capabilityCode,
        rule.enabled,
        rule.billingModeOverride ?? null,
        rule.quotaLimit,
        rule.quotaPeriod,
        rule.creditCostOverride ?? null,
        rule.priorityTier ?? 0,
      ]
    );
  }

  // Phase 5: Seed default financial guardrails & provider daily USD budgets (idempotent)
  const defaultGuardrails: Array<{
    scopeType: string;
    scopeKey: string;
    displayName: string;
    dailyUserOps: number | null;
    dailyUserCredits: number | null;
    maxConcurrent: number | null;
    dailyBudgetMicros: number | null;
    dailyProviderOps: number | null;
    alertPct: number;
    autoSuspendOnBudget: boolean;
    errorRatePct: number;
  }> = [
    { scopeType: 'global', scopeKey: 'default', displayName: 'Sécurité globale par défaut', dailyUserOps: 200, dailyUserCredits: 500, maxConcurrent: 3, dailyBudgetMicros: null, dailyProviderOps: null, alertPct: 80, autoSuspendOnBudget: true, errorRatePct: 60 },
    { scopeType: 'provider', scopeKey: 'gemini', displayName: 'Google Gemini', dailyUserOps: null, dailyUserCredits: null, maxConcurrent: null, dailyBudgetMicros: 25_000_000, dailyProviderOps: 5000, alertPct: 80, autoSuspendOnBudget: true, errorRatePct: 60 },
    { scopeType: 'provider', scopeKey: 'openai', displayName: 'OpenAI', dailyUserOps: null, dailyUserCredits: null, maxConcurrent: null, dailyBudgetMicros: 20_000_000, dailyProviderOps: 3000, alertPct: 80, autoSuspendOnBudget: true, errorRatePct: 60 },
    { scopeType: 'plan', scopeKey: 'free', displayName: 'Offre Gratuit', dailyUserOps: 40, dailyUserCredits: 60, maxConcurrent: 2, dailyBudgetMicros: null, dailyProviderOps: null, alertPct: 80, autoSuspendOnBudget: false, errorRatePct: 60 },
    { scopeType: 'plan', scopeKey: 'essentiel', displayName: 'Offre Essentiel', dailyUserOps: 120, dailyUserCredits: 200, maxConcurrent: 3, dailyBudgetMicros: null, dailyProviderOps: null, alertPct: 80, autoSuspendOnBudget: false, errorRatePct: 60 },
    { scopeType: 'plan', scopeKey: 'pro', displayName: 'Offre Pro', dailyUserOps: 300, dailyUserCredits: 600, maxConcurrent: 4, dailyBudgetMicros: null, dailyProviderOps: null, alertPct: 80, autoSuspendOnBudget: false, errorRatePct: 60 },
    { scopeType: 'plan', scopeKey: 'business', displayName: 'Offre Business', dailyUserOps: 800, dailyUserCredits: 1800, maxConcurrent: 6, dailyBudgetMicros: null, dailyProviderOps: null, alertPct: 80, autoSuspendOnBudget: false, errorRatePct: 60 },
    { scopeType: 'capability', scopeKey: 'ai.generate_cover', displayName: 'Génération couverture IA (Imagen)', dailyUserOps: 20, dailyUserCredits: null, maxConcurrent: 1, dailyBudgetMicros: null, dailyProviderOps: null, alertPct: 80, autoSuspendOnBudget: true, errorRatePct: 60 },
  ];

  for (const g of defaultGuardrails) {
    await db.query(
      `INSERT INTO monetization_guardrail_policies (
        scope_type, scope_key, display_name,
        daily_user_ops_limit, daily_user_credits_limit, max_concurrent_user_ops,
        daily_provider_budget_usd_micros, daily_provider_ops_limit,
        alert_threshold_pct, auto_suspend_on_budget, auto_suspend_error_rate_pct
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      ON CONFLICT (scope_type, scope_key) DO NOTHING`,
      [
        g.scopeType,
        g.scopeKey,
        g.displayName,
        g.dailyUserOps,
        g.dailyUserCredits,
        g.maxConcurrent,
        g.dailyBudgetMicros,
        g.dailyProviderOps,
        g.alertPct,
        g.autoSuspendOnBudget,
        g.errorRatePct,
      ]
    );
  }
}

export async function getMonetizationCatalogSnapshot() {
  await ensureMonetizationDatabaseInitialized();
  const [modulesRes, capabilitiesRes, packsRes, providersRes] = await Promise.all([
    pool.query(
      `SELECT code, name, description, category, icon_emoji, display_order
       FROM monetization_modules
       WHERE is_active = TRUE
       ORDER BY display_order ASC, code ASC`
    ),
    pool.query(
      `SELECT code, module_code, name, description, billing_mode, is_free_by_policy,
              is_ai_powered, requires_external_api, default_provider_code, credit_cost,
              unit_label, default_quota_period, status
       FROM monetization_capabilities
       WHERE status IN ('active', 'beta')
       ORDER BY module_code ASC, code ASC`
    ),
    pool.query(
      `SELECT id, slug, name, description, credits_amount, price, currency, is_popular, display_order
       FROM credit_packs
       WHERE is_active = TRUE
       ORDER BY display_order ASC, credits_amount ASC`
    ),
    pool.query(
      `SELECT code, name, provider_type, default_model, is_paid_external, is_enabled, priority
       FROM monetization_providers
       WHERE is_enabled = TRUE
       ORDER BY priority ASC, code ASC`
    ),
  ]);

  return {
    billingModes: ['FREE', 'QUOTA', 'SUBSCRIPTION_INCLUDED', 'CREDITS', 'USAGE_METERED', 'HYBRID'] as const,
    modules: modulesRes.rows.map((r: any) => ({
      code: r.code,
      name: r.name,
      description: r.description,
      category: r.category,
      iconEmoji: r.icon_emoji,
      displayOrder: Number(r.display_order || 0),
    })),
    capabilities: capabilitiesRes.rows.map((r: any) => ({
      code: r.code,
      moduleCode: r.module_code,
      name: r.name,
      description: r.description,
      billingMode: r.billing_mode,
      isFreeByPolicy: Boolean(r.is_free_by_policy),
      isAiPowered: Boolean(r.is_ai_powered),
      requiresExternalApi: Boolean(r.requires_external_api),
      defaultProviderCode: r.default_provider_code || null,
      creditCost: Number(r.credit_cost || 0),
      unitLabel: r.unit_label || 'operation',
      defaultQuotaPeriod: r.default_quota_period || 'monthly',
      status: r.status,
    })),
    creditPacks: packsRes.rows.map((r: any) => ({
      id: r.id,
      slug: r.slug,
      name: r.name,
      description: r.description,
      creditsAmount: Number(r.credits_amount || 0),
      price: Number(r.price || 0),
      currency: r.currency || 'XOF',
      isPopular: Boolean(r.is_popular),
      displayOrder: Number(r.display_order || 0),
    })),
    providers: providersRes.rows.map((r: any) => ({
      code: r.code,
      name: r.name,
      providerType: r.provider_type,
      defaultModel: r.default_model || null,
      isPaidExternal: Boolean(r.is_paid_external),
      priority: Number(r.priority || 100),
    })),
  };
}
