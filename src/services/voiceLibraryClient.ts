/**
 * SIMPLIFY SHARED VOICE LIBRARY CLIENT & SEGMENTED AUDIO QUEUE MANAGER
 * Used by both Simplify Translate and Simplify Flybook.
 *
 * Features:
 * - Fetches and caches the centralized voice catalog (5 Free Basic voices, Professional voices, User's Cloned voices, 10 Reading Styles).
 * - Persists user's active voice selection & reading style across Translate and Flybook.
 * - Pre-flight credit cost estimation and balance check.
 * - IndexedDB audio segment cache (`simplify_voice_segments_db_v1`) so already generated segments
 *   for long documents or Flybook books are stored locally and NEVER regenerated or double-billed on resume.
 */

import { auth } from '../lib/firebase';

export type VoiceCategory = 'basic' | 'professional' | 'cloned';
export type VoiceGender = 'male' | 'female';
export type VoiceRegion = 'internal' | 'americas' | 'europe' | 'africa' | 'arab_world' | 'custom';

export type ProfessionalReadingStyleId =
  | 'education'
  | 'journalism'
  | 'narration'
  | 'documentary'
  | 'audiobook'
  | 'conference'
  | 'professional_presentation'
  | 'academic'
  | 'news'
  | 'institutional';

export interface ReadingStyleMetadata {
  id: ProfessionalReadingStyleId;
  nameFr: string;
  descriptionFr: string;
  icon: string;
  tempoFactor: number;
  pitchSemitones: number;
  sentencePauseMs: number;
  bassGainDb: number;
  trebleGainDb: number;
}

export interface AcousticVoiceProfile {
  pitchSemitones: number;
  tempoFactor: number;
  bassBoostDb: number;
  trebleGainDb: number;
  clientPitch: number;
  clientRate: number;
  formantRatio?: number;
  ttsLocale?: string;
}

export interface VoiceCatalogEntry {
  id: string;
  name: string;
  language: string;
  langCode: string;
  supportedLangCodes: string[];
  accent: string;
  region: VoiceRegion;
  regionLabelFr: string;
  gender: VoiceGender;
  readingStyle: ProfessionalReadingStyleId;
  supportedStyles: ProfessionalReadingStyleId[];
  category: VoiceCategory;
  ttsEngine: string;
  provider: 'internal_free' | 'simplify_neural_pro' | 'simplify_voice_clone';
  license: string;
  isAvailable: boolean;
  creditCostPer1kChars: number;
  flatCreditCost: number;
  audioQuality: string;
  audioFormat: 'mp3' | 'wav';
  previewText: string;
  canPreview: boolean;
  descriptionFr: string;
  badgeLabelFr: string;
  avatarPath?: string;
  ownerUserId?: number | null;
  acousticProfile: AcousticVoiceProfile;
}

export type VoiceDefinition = VoiceCatalogEntry;
export type ReadingStyleId = ProfessionalReadingStyleId;

export interface VoiceCatalogSnapshot {
  basicVoices: VoiceCatalogEntry[];
  professionalVoices: VoiceCatalogEntry[];
  proVoices: VoiceCatalogEntry[];
  clonedVoices: VoiceCatalogEntry[];
  readingStyles: ReadingStyleMetadata[];
  cloneCreationCreditCost: number;
  walletBalance: number;
  isAdmin?: boolean;
  isAuthenticated: boolean;
}

export interface VoiceEstimateResult {
  success: boolean;
  voiceId: string;
  voiceName: string;
  category: VoiceCategory;
  isFree: boolean;
  creditCost: number;
  charCount: number;
  unitCount: number;
  walletBalance: number;
  sufficientCredits: boolean;
  missingCredits: number;
  isAdmin?: boolean;
  basicLangSupported: boolean;
  basicLangUnsupportedReason?: string;
  error?: string;
}

export interface VoiceSynthesisResult {
  success: boolean;
  voiceId: string;
  voiceName: string;
  category: VoiceCategory;
  readingStyle: ProfessionalReadingStyleId;
  engineUsed: string;
  creditsCharged: number;
  remainingCredits?: number;
  mimeType: string;
  audioBase64: string;
  fromLocalCache?: boolean;
  honestNoFreeTts?: boolean;
  error?: string;
  code?: string;
}

export const FALLBACK_READING_STYLES: ReadingStyleMetadata[] = [
  { id: 'education', nameFr: 'Éducation', descriptionFr: 'Diction pédagogique, articulée et structurée.', icon: '🎓', tempoFactor: 0.94, pitchSemitones: 0, sentencePauseMs: 420, bassGainDb: 0.5, trebleGainDb: 2.0 },
  { id: 'journalism', nameFr: 'Journalisme', descriptionFr: 'Rythme incisif, factuel et dynamique.', icon: '📰', tempoFactor: 1.04, pitchSemitones: 0.2, sentencePauseMs: 280, bassGainDb: 1.0, trebleGainDb: 2.5 },
  { id: 'narration', nameFr: 'Narration', descriptionFr: 'Voix fluide, immersive et chaleureuse.', icon: '📖', tempoFactor: 0.96, pitchSemitones: -0.3, sentencePauseMs: 380, bassGainDb: 2.0, trebleGainDb: 1.0 },
  { id: 'documentary', nameFr: 'Documentaire', descriptionFr: 'Timbre posé, profond et captivant.', icon: '🎬', tempoFactor: 0.92, pitchSemitones: -0.8, sentencePauseMs: 460, bassGainDb: 3.2, trebleGainDb: 1.2 },
  { id: 'audiobook', nameFr: 'Livre audio', descriptionFr: 'Cadence confortable sur longue durée.', icon: '🎧', tempoFactor: 0.95, pitchSemitones: -0.2, sentencePauseMs: 400, bassGainDb: 1.8, trebleGainDb: 1.5 },
  { id: 'conference', nameFr: 'Conférence', descriptionFr: 'Projection vocale assurée et convaincante.', icon: '🎙️', tempoFactor: 1.0, pitchSemitones: 0.1, sentencePauseMs: 350, bassGainDb: 2.2, trebleGainDb: 2.2 },
  { id: 'professional_presentation', nameFr: 'Présentation professionnelle', descriptionFr: 'Ton exécutif, synthétique et persuasif.', icon: '💼', tempoFactor: 1.02, pitchSemitones: 0, sentencePauseMs: 320, bassGainDb: 1.5, trebleGainDb: 2.0 },
  { id: 'academic', nameFr: 'Lecture académique', descriptionFr: 'Précision terminologique et débit mesuré.', icon: '🏛️', tempoFactor: 0.91, pitchSemitones: -0.4, sentencePauseMs: 450, bassGainDb: 1.2, trebleGainDb: 1.8 },
  { id: 'news', nameFr: 'Actualités', descriptionFr: 'Présentation directe façon bulletin d’information.', icon: '📺', tempoFactor: 1.06, pitchSemitones: 0.3, sentencePauseMs: 250, bassGainDb: 1.0, trebleGainDb: 2.8 },
  { id: 'institutional', nameFr: 'Communication institutionnelle', descriptionFr: 'Solennité, clarté officielle et diction protocolaire.', icon: '⚖️', tempoFactor: 0.93, pitchSemitones: -0.6, sentencePauseMs: 440, bassGainDb: 2.5, trebleGainDb: 1.5 },
];

const FREE_LANGS = [
  'fr', 'en', 'es', 'pt', 'de', 'it', 'ar', 'zh', 'ru', 'nl', 'tr', 'ja', 'ko', 'pl', 'hi', 'he',
  'sw', 'ha', 'yo', 'ak', 'wo', 'ee', 'fon', 'am', 'rw', 'rn', 'om', 'ti', 'mg', 'af',
];

export const FALLBACK_BASIC_VOICES: VoiceCatalogEntry[] = [
  {
    id: 'basic-male-1',
    name: 'Henri — Grave & posée',
    language: 'Multilingue (Français Paris)',
    langCode: 'multi',
    supportedLangCodes: FREE_LANGS,
    accent: 'Français Parisien (Baryton)',
    region: 'internal',
    regionLabelFr: 'Voix gratuites',
    gender: 'male',
    readingStyle: 'documentary',
    supportedStyles: ['narration', 'education', 'audiobook', 'documentary'],
    category: 'basic',
    ttsEngine: 'simplify-internal-baritone-m1',
    provider: 'internal_free',
    license: 'Simplify Internal Free Engine',
    isAvailable: true,
    creditCostPer1kChars: 0,
    flatCreditCost: 0,
    audioQuality: 'Studio 24 kHz',
    audioFormat: 'mp3',
    previewText: 'Bonjour, je suis Henri. Une voix masculine grave et posée pour une écoute sereine.',
    canPreview: true,
    descriptionFr: 'Timbre masculin baryton grave, calme et posé pour une écoute reposante.',
    badgeLabelFr: 'Gratuit • 0 crédit',
    avatarPath: '/assets/voices/v31.jpg',
    acousticProfile: { pitchSemitones: -6.8, formantRatio: 0.82, tempoFactor: 0.93, bassBoostDb: 4.8, trebleGainDb: -0.6, ttsLocale: 'fr-FR', clientPitch: 0.78, clientRate: 0.93 },
  },
  {
    id: 'basic-male-2',
    name: 'Lucas — Dynamique & claire',
    language: 'Multilingue (International)',
    langCode: 'multi',
    supportedLangCodes: FREE_LANGS,
    accent: 'International articulé (Ténor)',
    region: 'internal',
    regionLabelFr: 'Voix gratuites',
    gender: 'male',
    readingStyle: 'journalism',
    supportedStyles: ['professional_presentation', 'journalism', 'education', 'news'],
    category: 'basic',
    ttsEngine: 'simplify-internal-tenor-m2',
    provider: 'internal_free',
    license: 'Simplify Internal Free Engine',
    isAvailable: true,
    creditCostPer1kChars: 0,
    flatCreditCost: 0,
    audioQuality: 'Studio 24 kHz',
    audioFormat: 'mp3',
    previewText: 'Bonjour, je suis Lucas. Une voix masculine dynamique et directe pour lire vos documents.',
    canPreview: true,
    descriptionFr: 'Voix masculine ténor énergique, articulée et directe pour la lecture rapide.',
    badgeLabelFr: 'Gratuit • 0 crédit',
    avatarPath: '/assets/voices/v41.jpg',
    acousticProfile: { pitchSemitones: -4.2, formantRatio: 0.89, tempoFactor: 1.07, bassBoostDb: 2.0, trebleGainDb: 3.0, ttsLocale: 'fr-CA', clientPitch: 0.91, clientRate: 1.07 },
  },
  {
    id: 'basic-male-3',
    name: 'Ousmane — Chaleureuse africaine',
    language: 'Multilingue (Accent Ouest-Africain)',
    langCode: 'multi',
    supportedLangCodes: FREE_LANGS,
    accent: 'Afrique de l’Ouest (Chaleureux)',
    region: 'internal',
    regionLabelFr: 'Voix gratuites',
    gender: 'male',
    readingStyle: 'narration',
    supportedStyles: ['audiobook', 'narration', 'documentary', 'conference'],
    category: 'basic',
    ttsEngine: 'simplify-internal-westafrica-m3',
    provider: 'internal_free',
    license: 'Simplify Internal Free Engine',
    isAvailable: true,
    creditCostPer1kChars: 0,
    flatCreditCost: 0,
    audioQuality: 'Studio 24 kHz',
    audioFormat: 'mp3',
    previewText: 'Bonjour, je suis Ousmane. Une voix masculine chaleureuse au phrasé ouest-africain naturel.',
    canPreview: true,
    descriptionFr: 'Timbre masculin chaleureux et rythmé inspiré des conteurs d’Afrique de l’Ouest.',
    badgeLabelFr: 'Gratuit • 0 crédit',
    avatarPath: '/assets/voices/v01.jpg',
    acousticProfile: { pitchSemitones: -5.4, formantRatio: 0.85, tempoFactor: 0.95, bassBoostDb: 3.8, trebleGainDb: 0.8, ttsLocale: 'fr-FR', clientPitch: 0.85, clientRate: 0.95 },
  },
  {
    id: 'basic-female-1',
    name: 'Claire — Claire & naturelle',
    language: 'Multilingue (Français Standard)',
    langCode: 'multi',
    supportedLangCodes: FREE_LANGS,
    accent: 'Français standard (Mezzo)',
    region: 'internal',
    regionLabelFr: 'Voix gratuites',
    gender: 'female',
    readingStyle: 'education',
    supportedStyles: ['education', 'narration', 'professional_presentation'],
    category: 'basic',
    ttsEngine: 'simplify-internal-mezzo-f1',
    provider: 'internal_free',
    license: 'Simplify Internal Free Engine',
    isAvailable: true,
    creditCostPer1kChars: 0,
    flatCreditCost: 0,
    audioQuality: 'Studio 24 kHz',
    audioFormat: 'mp3',
    previewText: 'Bonjour, je suis Claire. Une voix féminine claire, fluide et agréable pour tous vos textes.',
    canPreview: true,
    descriptionFr: 'Voix féminine équilibrée, très lisible et naturelle pour tous vos documents.',
    badgeLabelFr: 'Gratuit • 0 crédit',
    avatarPath: '/assets/voices/v36.jpg',
    acousticProfile: { pitchSemitones: 0.8, formantRatio: 1.03, tempoFactor: 1.0, bassBoostDb: -0.4, trebleGainDb: 2.5, ttsLocale: 'fr-FR', clientPitch: 1.06, clientRate: 1.0 },
  },
  {
    id: 'basic-female-2',
    name: 'Binta — Douce & expressive',
    language: 'Multilingue (Accent Africain)',
    langCode: 'multi',
    supportedLangCodes: FREE_LANGS,
    accent: 'Afrique de l’Ouest (Alto doux)',
    region: 'internal',
    regionLabelFr: 'Voix gratuites',
    gender: 'female',
    readingStyle: 'audiobook',
    supportedStyles: ['audiobook', 'narration', 'education'],
    category: 'basic',
    ttsEngine: 'simplify-internal-alto-f2',
    provider: 'internal_free',
    license: 'Simplify Internal Free Engine',
    isAvailable: true,
    creditCostPer1kChars: 0,
    flatCreditCost: 0,
    audioQuality: 'Studio 24 kHz',
    audioFormat: 'mp3',
    previewText: 'Bonjour, je suis Binta. Une voix féminine douce et expressive pour vos livres et récits.',
    canPreview: true,
    descriptionFr: 'Timbre féminin alto chaleureux et mélodieux, idéal pour les récits et Flybooks.',
    badgeLabelFr: 'Gratuit • 0 crédit',
    avatarPath: '/assets/voices/v06.jpg',
    acousticProfile: { pitchSemitones: -1.4, formantRatio: 0.96, tempoFactor: 0.94, bassBoostDb: 2.4, trebleGainDb: 1.2, ttsLocale: 'fr-FR', clientPitch: 0.95, clientRate: 0.94 },
  },
];

const ALL_PRO_STYLE_IDS: ProfessionalReadingStyleId[] = [
  'education',
  'journalism',
  'narration',
  'documentary',
  'audiobook',
  'conference',
  'professional_presentation',
  'academic',
  'news',
  'institutional',
];

export const FALLBACK_PRO_VOICES: VoiceCatalogEntry[] = [
  {
    id: 'pro-us-male-marcus',
    name: 'Marcus (US Studio)',
    language: 'Anglais américain',
    langCode: 'en',
    supportedLangCodes: ['en', 'fr', 'es'],
    accent: 'Américain (General American)',
    region: 'americas',
    regionLabelFr: 'Voix américaines',
    gender: 'male',
    readingStyle: 'conference',
    supportedStyles: ALL_PRO_STYLE_IDS,
    category: 'professional',
    ttsEngine: 'simplify-neural-pro-us-m1',
    provider: 'simplify_neural_pro',
    license: 'Commercial Pro TTS',
    isAvailable: true,
    creditCostPer1kChars: 2,
    flatCreditCost: 0,
    audioQuality: 'Studio HD 44.1 kHz',
    audioFormat: 'mp3',
    previewText: 'Welcome to Simplify Professional Voice Studio. Clear, natural American narration for your documents and books.',
    canPreview: true,
    descriptionFr: 'Baryton américain chaleureux et charismatique pour conférences, livres audio et présentations.',
    badgeLabelFr: 'Premium • 2 crédits / 1k car.',
    acousticProfile: { pitchSemitones: -1.8, tempoFactor: 0.98, bassBoostDb: 3.5, trebleGainDb: 2.0, clientPitch: 0.9, clientRate: 0.98 },
  },
  {
    id: 'pro-us-female-elena',
    name: 'Elena (US Broadcast)',
    language: 'Anglais américain',
    langCode: 'en',
    supportedLangCodes: ['en', 'fr', 'es'],
    accent: 'Américain (Broadcast Standard)',
    region: 'americas',
    regionLabelFr: 'Voix américaines',
    gender: 'female',
    readingStyle: 'journalism',
    supportedStyles: ALL_PRO_STYLE_IDS,
    category: 'professional',
    ttsEngine: 'simplify-neural-pro-us-f1',
    provider: 'simplify_neural_pro',
    license: 'Commercial Pro TTS',
    isAvailable: true,
    creditCostPer1kChars: 2,
    flatCreditCost: 0,
    audioQuality: 'Studio HD 44.1 kHz',
    audioFormat: 'mp3',
    previewText: 'Hello, I am Elena. I deliver crisp, articulate American English narration for reports and executive briefings.',
    canPreview: true,
    descriptionFr: 'Voix féminine américaine cristalline, idéale pour le journalisme, l’éducation et la communication.',
    badgeLabelFr: 'Premium • 2 crédits / 1k car.',
    acousticProfile: { pitchSemitones: 0.8, tempoFactor: 1.01, bassBoostDb: 1.0, trebleGainDb: 2.8, clientPitch: 1.06, clientRate: 1.01 },
  },
  {
    id: 'pro-us-male-david',
    name: 'David (US Documentary)',
    language: 'Anglais américain',
    langCode: 'en',
    supportedLangCodes: ['en'],
    accent: 'Américain (Deep Narrator)',
    region: 'americas',
    regionLabelFr: 'Voix américaines',
    gender: 'male',
    readingStyle: 'documentary',
    supportedStyles: ALL_PRO_STYLE_IDS,
    category: 'professional',
    ttsEngine: 'simplify-neural-pro-us-m2',
    provider: 'simplify_neural_pro',
    license: 'Commercial Pro TTS',
    isAvailable: true,
    creditCostPer1kChars: 2,
    flatCreditCost: 0,
    audioQuality: 'Studio HD 44.1 kHz',
    audioFormat: 'mp3',
    previewText: 'Across every chapter and document, deep documentary narration brings authority and clarity to your message.',
    canPreview: true,
    descriptionFr: 'Timbre grave et cinématographique conçu pour les documentaires et livres audio longs.',
    badgeLabelFr: 'Premium • 2 crédits / 1k car.',
    acousticProfile: { pitchSemitones: -2.8, tempoFactor: 0.92, bassBoostDb: 4.5, trebleGainDb: 1.5, clientPitch: 0.83, clientRate: 0.92 },
  },
  {
    id: 'pro-us-female-claire',
    name: 'Claire (US Audiobook)',
    language: 'Anglais américain',
    langCode: 'en',
    supportedLangCodes: ['en', 'fr'],
    accent: 'Américain (Warm Literary)',
    region: 'americas',
    regionLabelFr: 'Voix américaines',
    gender: 'female',
    readingStyle: 'audiobook',
    supportedStyles: ALL_PRO_STYLE_IDS,
    category: 'professional',
    ttsEngine: 'simplify-neural-pro-us-f2',
    provider: 'simplify_neural_pro',
    license: 'Commercial Pro TTS',
    isAvailable: true,
    creditCostPer1kChars: 2,
    flatCreditCost: 0,
    audioQuality: 'Studio HD 44.1 kHz',
    audioFormat: 'mp3',
    previewText: 'Reading a full book becomes an effortless, immersive experience with expressive audiobook pacing.',
    canPreview: true,
    descriptionFr: 'Voix américaine douce et nuancée, taillée pour la lecture continue dans Simplify Flybook.',
    badgeLabelFr: 'Premium • 2 crédits / 1k car.',
    acousticProfile: { pitchSemitones: 1.4, tempoFactor: 0.95, bassBoostDb: 1.2, trebleGainDb: 2.4, clientPitch: 1.1, clientRate: 0.95 },
  },
  {
    id: 'pro-eu-fr-male-henri',
    name: 'Henri (Français Paris & Europe)',
    language: 'Français',
    langCode: 'fr',
    supportedLangCodes: ['fr', 'en', 'es', 'de', 'it', 'pt'],
    accent: 'Français standard (Europe)',
    region: 'europe',
    regionLabelFr: 'Voix européennes',
    gender: 'male',
    readingStyle: 'institutional',
    supportedStyles: ALL_PRO_STYLE_IDS,
    category: 'professional',
    ttsEngine: 'simplify-neural-pro-eu-fr-m1',
    provider: 'simplify_neural_pro',
    license: 'Commercial Pro TTS',
    isAvailable: true,
    creditCostPer1kChars: 2,
    flatCreditCost: 0,
    audioQuality: 'Studio HD 44.1 kHz',
    audioFormat: 'mp3',
    previewText: 'Bienvenue dans la bibliothèque vocale professionnelle de Simplify. Une diction française précise, élégante et naturelle.',
    canPreview: true,
    descriptionFr: 'Voix masculine française institutionnelle, posée et d’une grande clarté éditoriale.',
    badgeLabelFr: 'Premium • 2 crédits / 1k car.',
    acousticProfile: { pitchSemitones: -1.6, tempoFactor: 0.97, bassBoostDb: 3.2, trebleGainDb: 2.0, clientPitch: 0.9, clientRate: 0.97 },
  },
  {
    id: 'pro-eu-fr-female-camille',
    name: 'Camille (Français Littéraire)',
    language: 'Français',
    langCode: 'fr',
    supportedLangCodes: ['fr', 'en', 'es', 'it'],
    accent: 'Français standard (Europe)',
    region: 'europe',
    regionLabelFr: 'Voix européennes',
    gender: 'female',
    readingStyle: 'audiobook',
    supportedStyles: ALL_PRO_STYLE_IDS,
    category: 'professional',
    ttsEngine: 'simplify-neural-pro-eu-fr-f1',
    provider: 'simplify_neural_pro',
    license: 'Commercial Pro TTS',
    isAvailable: true,
    creditCostPer1kChars: 2,
    flatCreditCost: 0,
    audioQuality: 'Studio HD 44.1 kHz',
    audioFormat: 'mp3',
    previewText: 'Bonjour, je suis Camille. J’accompagne la lecture de vos ouvrages, cours et documents traduits avec fluidité.',
    canPreview: true,
    descriptionFr: 'Voix féminine française chaleureuse et expressive pour livres numériques, cours et récits.',
    badgeLabelFr: 'Premium • 2 crédits / 1k car.',
    acousticProfile: { pitchSemitones: 1.1, tempoFactor: 0.96, bassBoostDb: 1.4, trebleGainDb: 2.5, clientPitch: 1.08, clientRate: 0.96 },
  },
  {
    id: 'pro-eu-fr-intl-male-laurent',
    name: 'Laurent (Français International)',
    language: 'Français',
    langCode: 'fr',
    supportedLangCodes: ['fr', 'en'],
    accent: 'Français international neutre',
    region: 'europe',
    regionLabelFr: 'Voix européennes',
    gender: 'male',
    readingStyle: 'journalism',
    supportedStyles: ALL_PRO_STYLE_IDS,
    category: 'professional',
    ttsEngine: 'simplify-neural-pro-eu-fr-m2',
    provider: 'simplify_neural_pro',
    license: 'Commercial Pro TTS',
    isAvailable: true,
    creditCostPer1kChars: 2,
    flatCreditCost: 0,
    audioQuality: 'Studio HD 44.1 kHz',
    audioFormat: 'mp3',
    previewText: 'Voici votre synthèse documentaire en français international, conçue pour une compréhension immédiate partout dans le monde.',
    canPreview: true,
    descriptionFr: 'Français international articulé et dynamique pour médias, conférences et rapports.',
    badgeLabelFr: 'Premium • 2 crédits / 1k car.',
    acousticProfile: { pitchSemitones: -0.8, tempoFactor: 1.02, bassBoostDb: 2.2, trebleGainDb: 2.4, clientPitch: 0.95, clientRate: 1.02 },
  },
  {
    id: 'pro-eu-uk-male-arthur',
    name: 'Arthur (British UK)',
    language: 'Anglais britannique',
    langCode: 'en',
    supportedLangCodes: ['en', 'fr'],
    accent: 'Britannique (Received Pronunciation)',
    region: 'europe',
    regionLabelFr: 'Voix européennes',
    gender: 'male',
    readingStyle: 'academic',
    supportedStyles: ALL_PRO_STYLE_IDS,
    category: 'professional',
    ttsEngine: 'simplify-neural-pro-eu-uk-m1',
    provider: 'simplify_neural_pro',
    license: 'Commercial Pro TTS',
    isAvailable: true,
    creditCostPer1kChars: 2,
    flatCreditCost: 0,
    audioQuality: 'Studio HD 44.1 kHz',
    audioFormat: 'mp3',
    previewText: 'Good day. I provide refined British English narration suited for academic publications, literature and documentaries.',
    canPreview: true,
    descriptionFr: 'Accent britannique classique (RP), parfait pour la lecture académique et les documentaires.',
    badgeLabelFr: 'Premium • 2 crédits / 1k car.',
    acousticProfile: { pitchSemitones: -1.4, tempoFactor: 0.95, bassBoostDb: 2.8, trebleGainDb: 2.2, clientPitch: 0.92, clientRate: 0.95 },
  },
  {
    id: 'pro-eu-es-female-sofia',
    name: 'Sofía (Espagnol Europe)',
    language: 'Espagnol',
    langCode: 'es',
    supportedLangCodes: ['es', 'fr', 'en', 'pt'],
    accent: 'Espagnol (Castillan)',
    region: 'europe',
    regionLabelFr: 'Voix européennes',
    gender: 'female',
    readingStyle: 'narration',
    supportedStyles: ALL_PRO_STYLE_IDS,
    category: 'professional',
    ttsEngine: 'simplify-neural-pro-eu-es-f1',
    provider: 'simplify_neural_pro',
    license: 'Commercial Pro TTS',
    isAvailable: true,
    creditCostPer1kChars: 2,
    flatCreditCost: 0,
    audioQuality: 'Studio HD 44.1 kHz',
    audioFormat: 'mp3',
    previewText: 'Hola, soy Sofía. Una voz profesional clara y expresiva para tus documentos y libros en español.',
    canPreview: true,
    descriptionFr: 'Voix féminine espagnole naturelle et expressive pour traductions et ouvrages.',
    badgeLabelFr: 'Premium • 2 crédits / 1k car.',
    acousticProfile: { pitchSemitones: 1.0, tempoFactor: 0.98, bassBoostDb: 1.2, trebleGainDb: 2.5, clientPitch: 1.07, clientRate: 0.98 },
  },
  {
    id: 'pro-eu-de-male-lukas',
    name: 'Lukas (Allemand Standard)',
    language: 'Allemand',
    langCode: 'de',
    supportedLangCodes: ['de', 'en', 'fr'],
    accent: 'Allemand (Hochdeutsch)',
    region: 'europe',
    regionLabelFr: 'Voix européennes',
    gender: 'male',
    readingStyle: 'professional_presentation',
    supportedStyles: ALL_PRO_STYLE_IDS,
    category: 'professional',
    ttsEngine: 'simplify-neural-pro-eu-de-m1',
    provider: 'simplify_neural_pro',
    license: 'Commercial Pro TTS',
    isAvailable: true,
    creditCostPer1kChars: 2,
    flatCreditCost: 0,
    audioQuality: 'Studio HD 44.1 kHz',
    audioFormat: 'mp3',
    previewText: 'Guten Tag. Ich lese Ihre technischen und geschäftlichen Dokumente mit höchster Präzision vor.',
    canPreview: true,
    descriptionFr: 'Voix masculine allemande précise et posée pour rapports techniques et institutionnels.',
    badgeLabelFr: 'Premium • 2 crédits / 1k car.',
    acousticProfile: { pitchSemitones: -1.5, tempoFactor: 0.97, bassBoostDb: 2.8, trebleGainDb: 2.0, clientPitch: 0.91, clientRate: 0.97 },
  },
  {
    id: 'pro-eu-pt-female-ines',
    name: 'Inês (Portugais)',
    language: 'Portugais',
    langCode: 'pt',
    supportedLangCodes: ['pt', 'es', 'fr', 'en'],
    accent: 'Portugais international',
    region: 'europe',
    regionLabelFr: 'Voix européennes',
    gender: 'female',
    readingStyle: 'education',
    supportedStyles: ALL_PRO_STYLE_IDS,
    category: 'professional',
    ttsEngine: 'simplify-neural-pro-eu-pt-f1',
    provider: 'simplify_neural_pro',
    license: 'Commercial Pro TTS',
    isAvailable: true,
    creditCostPer1kChars: 2,
    flatCreditCost: 0,
    audioQuality: 'Studio HD 44.1 kHz',
    audioFormat: 'mp3',
    previewText: 'Olá, sou a Inês. Leitura fluida e natural em português para todos os seus documentos e livros.',
    canPreview: true,
    descriptionFr: 'Voix féminine lusophone fluide et pédagogique.',
    badgeLabelFr: 'Premium • 2 crédits / 1k car.',
    acousticProfile: { pitchSemitones: 1.2, tempoFactor: 0.97, bassBoostDb: 1.0, trebleGainDb: 2.4, clientPitch: 1.08, clientRate: 0.97 },
  },
  {
    id: 'pro-af-fr-male-koffi',
    name: 'Koffi (Français Afrique de l’Ouest)',
    language: 'Français',
    langCode: 'fr',
    supportedLangCodes: ['fr', 'en'],
    accent: 'Africain francophone (Afrique de l’Ouest)',
    region: 'africa',
    regionLabelFr: 'Voix africaines',
    gender: 'male',
    readingStyle: 'institutional',
    supportedStyles: ALL_PRO_STYLE_IDS,
    category: 'professional',
    ttsEngine: 'simplify-neural-pro-af-fr-m1',
    provider: 'simplify_neural_pro',
    license: 'Commercial Pro TTS',
    isAvailable: true,
    creditCostPer1kChars: 2,
    flatCreditCost: 0,
    audioQuality: 'Studio HD 44.1 kHz',
    audioFormat: 'mp3',
    previewText: 'Bonjour et bienvenue. Je suis Koffi, voix professionnelle francophone au timbre chaleureux et authentique.',
    canPreview: true,
    descriptionFr: 'Timbre masculin francophone ouest-africain posé, chaleureux et solennel.',
    badgeLabelFr: 'Premium • 2 crédits / 1k car.',
    acousticProfile: { pitchSemitones: -2.1, tempoFactor: 0.94, bassBoostDb: 4.0, trebleGainDb: 1.6, clientPitch: 0.86, clientRate: 0.94 },
  },
  {
    id: 'pro-af-fr-female-aminata',
    name: 'Aminata (Français Afrique)',
    language: 'Français',
    langCode: 'fr',
    supportedLangCodes: ['fr', 'en'],
    accent: 'Africain francophone',
    region: 'africa',
    regionLabelFr: 'Voix africaines',
    gender: 'female',
    readingStyle: 'education',
    supportedStyles: ALL_PRO_STYLE_IDS,
    category: 'professional',
    ttsEngine: 'simplify-neural-pro-af-fr-f1',
    provider: 'simplify_neural_pro',
    license: 'Commercial Pro TTS',
    isAvailable: true,
    creditCostPer1kChars: 2,
    flatCreditCost: 0,
    audioQuality: 'Studio HD 44.1 kHz',
    audioFormat: 'mp3',
    previewText: 'Bonjour, je suis Aminata. Une voix claire, pédagogique et expressive pour vos livres et documents en français.',
    canPreview: true,
    descriptionFr: 'Voix féminine africaine francophone lumineuse, idéale pour l’éducation, les contes et les rapports.',
    badgeLabelFr: 'Premium • 2 crédits / 1k car.',
    acousticProfile: { pitchSemitones: 0.7, tempoFactor: 0.96, bassBoostDb: 1.8, trebleGainDb: 2.4, clientPitch: 1.05, clientRate: 0.96 },
  },
  {
    id: 'pro-af-en-male-chinedu',
    name: 'Chinedu (Anglais Afrique / Nigeria)',
    language: 'Anglais',
    langCode: 'en',
    supportedLangCodes: ['en', 'fr'],
    accent: 'Africain anglophone (Afrique de l’Ouest / Nigeria)',
    region: 'africa',
    regionLabelFr: 'Voix africaines',
    gender: 'male',
    readingStyle: 'conference',
    supportedStyles: ALL_PRO_STYLE_IDS,
    category: 'professional',
    ttsEngine: 'simplify-neural-pro-af-en-m1',
    provider: 'simplify_neural_pro',
    license: 'Commercial Pro TTS',
    isAvailable: true,
    creditCostPer1kChars: 2,
    flatCreditCost: 0,
    audioQuality: 'Studio HD 44.1 kHz',
    audioFormat: 'mp3',
    previewText: 'Hello and welcome. I am Chinedu, delivering clear and authoritative West African English narration.',
    canPreview: true,
    descriptionFr: 'Voix masculine anglophone ouest-africaine articulée et puissante pour conférences et livres.',
    badgeLabelFr: 'Premium • 2 crédits / 1k car.',
    acousticProfile: { pitchSemitones: -1.9, tempoFactor: 0.96, bassBoostDb: 3.8, trebleGainDb: 1.8, clientPitch: 0.88, clientRate: 0.96 },
  },
  {
    id: 'pro-af-en-female-zainab',
    name: 'Zainab (Anglais Afrique)',
    language: 'Anglais',
    langCode: 'en',
    supportedLangCodes: ['en', 'fr'],
    accent: 'Africain anglophone',
    region: 'africa',
    regionLabelFr: 'Voix africaines',
    gender: 'female',
    readingStyle: 'journalism',
    supportedStyles: ALL_PRO_STYLE_IDS,
    category: 'professional',
    ttsEngine: 'simplify-neural-pro-af-en-f1',
    provider: 'simplify_neural_pro',
    license: 'Commercial Pro TTS',
    isAvailable: true,
    creditCostPer1kChars: 2,
    flatCreditCost: 0,
    audioQuality: 'Studio HD 44.1 kHz',
    audioFormat: 'mp3',
    previewText: 'Good day, I am Zainab. Professional African English voiceover for journalism, education and digital publishing.',
    canPreview: true,
    descriptionFr: 'Voix féminine anglophone africaine élégante et fluide.',
    badgeLabelFr: 'Premium • 2 crédits / 1k car.',
    acousticProfile: { pitchSemitones: 0.9, tempoFactor: 0.98, bassBoostDb: 1.5, trebleGainDb: 2.5, clientPitch: 1.06, clientRate: 0.98 },
  },
  {
    id: 'pro-af-ha-male-musa',
    name: 'Musa (Haoussa / Hausa)',
    language: 'Haoussa (Hausa)',
    langCode: 'ha',
    supportedLangCodes: ['ha', 'en', 'fr'],
    accent: 'Haoussa authentique (Afrique de l’Ouest)',
    region: 'africa',
    regionLabelFr: 'Voix africaines',
    gender: 'male',
    readingStyle: 'narration',
    supportedStyles: ALL_PRO_STYLE_IDS,
    category: 'professional',
    ttsEngine: 'simplify-neural-pro-af-ha-m1',
    provider: 'simplify_neural_pro',
    license: 'Commercial Pro TTS',
    isAvailable: true,
    creditCostPer1kChars: 2,
    flatCreditCost: 0,
    audioQuality: 'Studio HD 44.1 kHz',
    audioFormat: 'mp3',
    previewText: 'Barka da zuwa kuma sannu. Wannan takardar tana ɗauke da muhimman bayanai.',
    canPreview: true,
    descriptionFr: 'Voix masculine professionnelle dédiée à la lecture en Haoussa (Hausa) avec respect des consonnes glottalisées (ɓ, ɗ, ƙ, ƴ).',
    badgeLabelFr: 'Premium • 2 crédits / 1k car.',
    acousticProfile: { pitchSemitones: -1.7, tempoFactor: 0.94, bassBoostDb: 3.5, trebleGainDb: 1.8, clientPitch: 0.89, clientRate: 0.94 },
  },
  {
    id: 'pro-af-ha-female-amina',
    name: 'Amina (Haoussa / Hausa)',
    language: 'Haoussa (Hausa)',
    langCode: 'ha',
    supportedLangCodes: ['ha', 'en', 'fr'],
    accent: 'Haoussa authentique (Afrique de l’Ouest)',
    region: 'africa',
    regionLabelFr: 'Voix africaines',
    gender: 'female',
    readingStyle: 'education',
    supportedStyles: ALL_PRO_STYLE_IDS,
    category: 'professional',
    ttsEngine: 'simplify-neural-pro-af-ha-f1',
    provider: 'simplify_neural_pro',
    license: 'Commercial Pro TTS',
    isAvailable: true,
    creditCostPer1kChars: 2,
    flatCreditCost: 0,
    audioQuality: 'Studio HD 44.1 kHz',
    audioFormat: 'mp3',
    previewText: 'Sannu, na gode sosai. Muna karanta wannan littafin tare cikin harshen Hausa.',
    canPreview: true,
    descriptionFr: 'Voix féminine professionnelle dédiée au Haoussa (Hausa) pour l’éducation, les livres et les documents traduits.',
    badgeLabelFr: 'Premium • 2 crédits / 1k car.',
    acousticProfile: { pitchSemitones: 0.9, tempoFactor: 0.95, bassBoostDb: 1.4, trebleGainDb: 2.3, clientPitch: 1.06, clientRate: 0.95 },
  },
  {
    id: 'pro-af-yo-male-adebayo',
    name: 'Adebayo (Yoruba / Yorùbá)',
    language: 'Yoruba (Yorùbá)',
    langCode: 'yo',
    supportedLangCodes: ['yo', 'en', 'fr'],
    accent: 'Yorùbá authentique (Afrique de l’Ouest)',
    region: 'africa',
    regionLabelFr: 'Voix africaines',
    gender: 'male',
    readingStyle: 'narration',
    supportedStyles: ALL_PRO_STYLE_IDS,
    category: 'professional',
    ttsEngine: 'simplify-neural-pro-af-yo-m1',
    provider: 'simplify_neural_pro',
    license: 'Commercial Pro TTS',
    isAvailable: true,
    creditCostPer1kChars: 2,
    flatCreditCost: 0,
    audioQuality: 'Studio HD 44.1 kHz',
    audioFormat: 'mp3',
    previewText: 'Ẹ kú àbọ̀, ẹ sì kú ìkànsí. Àkọsílẹ̀ yìí ní àwọn ìròyìn pàtàkì nínú.',
    canPreview: true,
    descriptionFr: 'Voix masculine professionnelle dédiée au Yorùbá avec articulation tonale (ẹ, ọ, ṣ et tons haut/moyen/bas).',
    badgeLabelFr: 'Premium • 2 crédits / 1k car.',
    acousticProfile: { pitchSemitones: -1.5, tempoFactor: 0.93, bassBoostDb: 3.4, trebleGainDb: 2.0, clientPitch: 0.9, clientRate: 0.93 },
  },
  {
    id: 'pro-af-yo-female-folake',
    name: 'Folake (Yoruba / Yorùbá)',
    language: 'Yoruba (Yorùbá)',
    langCode: 'yo',
    supportedLangCodes: ['yo', 'en', 'fr'],
    accent: 'Yorùbá authentique (Afrique de l’Ouest)',
    region: 'africa',
    regionLabelFr: 'Voix africaines',
    gender: 'female',
    readingStyle: 'education',
    supportedStyles: ALL_PRO_STYLE_IDS,
    category: 'professional',
    ttsEngine: 'simplify-neural-pro-af-yo-f1',
    provider: 'simplify_neural_pro',
    license: 'Commercial Pro TTS',
    isAvailable: true,
    creditCostPer1kChars: 2,
    flatCreditCost: 0,
    audioQuality: 'Studio HD 44.1 kHz',
    audioFormat: 'mp3',
    previewText: 'Ẹ n lẹ́, ẹ ṣé púpọ̀. Ẹ̀kọ́ ni kọ́kọ́rọ́ ìdàgbàsókè fún gbogbo ènìyàn.',
    canPreview: true,
    descriptionFr: 'Voix féminine professionnelle dédiée au Yorùbá pour la lecture pédagogique et littéraire.',
    badgeLabelFr: 'Premium • 2 crédits / 1k car.',
    acousticProfile: { pitchSemitones: 1.0, tempoFactor: 0.94, bassBoostDb: 1.5, trebleGainDb: 2.4, clientPitch: 1.07, clientRate: 0.94 },
  },
  {
    id: 'pro-af-ak-male-kwame',
    name: 'Kwame (Twi / Akan — Ghana)',
    language: 'Twi / Akan (Ghana)',
    langCode: 'ak',
    supportedLangCodes: ['ak', 'en', 'fr'],
    accent: 'Asante Twi authentique (Ghana)',
    region: 'africa',
    regionLabelFr: 'Voix africaines',
    gender: 'male',
    readingStyle: 'narration',
    supportedStyles: ALL_PRO_STYLE_IDS,
    category: 'professional',
    ttsEngine: 'simplify-neural-pro-af-ak-m1',
    provider: 'simplify_neural_pro',
    license: 'Commercial Pro TTS',
    isAvailable: true,
    creditCostPer1kChars: 2,
    flatCreditCost: 0,
    audioQuality: 'Studio HD 44.1 kHz',
    audioFormat: 'mp3',
    previewText: 'Akwaaba! Wo ho te sɛn? Asomdwoe ne nyansa ho hia yɛn nyinaa.',
    canPreview: true,
    descriptionFr: 'Voix masculine ghanéenne native en Twi / Akan, claire et chaleureuse pour livres, cours et documents.',
    badgeLabelFr: 'Premium • 2 crédits / 1k car.',
    acousticProfile: { pitchSemitones: -0.9, tempoFactor: 0.97, bassBoostDb: 2.2, trebleGainDb: 1.8, clientPitch: 0.94, clientRate: 0.97 },
  },
  {
    id: 'pro-af-ak-female-abena',
    name: 'Abena (Twi / Akan — Ghana)',
    language: 'Twi / Akan (Ghana)',
    langCode: 'ak',
    supportedLangCodes: ['ak', 'en', 'fr'],
    accent: 'Asante Twi authentique (Ghana)',
    region: 'africa',
    regionLabelFr: 'Voix africaines',
    gender: 'female',
    readingStyle: 'education',
    supportedStyles: ALL_PRO_STYLE_IDS,
    category: 'professional',
    ttsEngine: 'simplify-neural-pro-af-ak-f1',
    provider: 'simplify_neural_pro',
    license: 'Commercial Pro TTS',
    isAvailable: true,
    creditCostPer1kChars: 2,
    flatCreditCost: 0,
    audioQuality: 'Studio HD 44.1 kHz',
    audioFormat: 'mp3',
    previewText: 'Maakye! Nimdeɛ ne nhomasua yɛ ade titiriw wɔ yɛn asetena mu.',
    canPreview: true,
    descriptionFr: 'Voix féminine ghanéenne dédiée au Twi / Akan pour l’éducation, les histoires et les présentations.',
    badgeLabelFr: 'Premium • 2 crédits / 1k car.',
    acousticProfile: { pitchSemitones: 0.9, tempoFactor: 0.96, bassBoostDb: 1.4, trebleGainDb: 2.2, clientPitch: 1.06, clientRate: 0.96 },
  },
  {
    id: 'pro-af-wo-male-moussa',
    name: 'Moussa (Wolof — Sénégal)',
    language: 'Wolof (Sénégal)',
    langCode: 'wo',
    supportedLangCodes: ['wo', 'fr', 'en'],
    accent: 'Wolof authentique (Sénégal)',
    region: 'africa',
    regionLabelFr: 'Voix africaines',
    gender: 'male',
    readingStyle: 'narration',
    supportedStyles: ALL_PRO_STYLE_IDS,
    category: 'professional',
    ttsEngine: 'simplify-neural-pro-af-wo-m1',
    provider: 'simplify_neural_pro',
    license: 'Commercial Pro TTS',
    isAvailable: true,
    creditCostPer1kChars: 2,
    flatCreditCost: 0,
    audioQuality: 'Studio HD 44.1 kHz',
    audioFormat: 'mp3',
    previewText: 'Salaamaleekum, nanga def? Jàmm ak xam-xam lu am solo la.',
    canPreview: true,
    descriptionFr: 'Voix masculine sénégalaise native en Wolof pour une diction posée et expressive.',
    badgeLabelFr: 'Premium • 2 crédits / 1k car.',
    acousticProfile: { pitchSemitones: -1.0, tempoFactor: 0.96, bassBoostDb: 2.3, trebleGainDb: 1.7, clientPitch: 0.93, clientRate: 0.96 },
  },
  {
    id: 'pro-af-ee-male-kodjo',
    name: 'Kodjo (Éwé — Togo & Ghana)',
    language: 'Éwé (Eʋegbe)',
    langCode: 'ee',
    supportedLangCodes: ['ee', 'fr', 'en'],
    accent: 'Eʋegbe authentique (Togo / Ghana)',
    region: 'africa',
    regionLabelFr: 'Voix africaines',
    gender: 'male',
    readingStyle: 'education',
    supportedStyles: ALL_PRO_STYLE_IDS,
    category: 'professional',
    ttsEngine: 'simplify-neural-pro-af-ee-m1',
    provider: 'simplify_neural_pro',
    license: 'Commercial Pro TTS',
    isAvailable: true,
    creditCostPer1kChars: 2,
    flatCreditCost: 0,
    audioQuality: 'Studio HD 44.1 kHz',
    audioFormat: 'mp3',
    previewText: 'Woezɔ! Ŋutifafa kple nunya le vevie na míaƒe agbe.',
    canPreview: true,
    descriptionFr: 'Voix masculine dédiée à l’Éwé (Eʋegbe) avec articulation tonale soignée.',
    badgeLabelFr: 'Premium • 2 crédits / 1k car.',
    acousticProfile: { pitchSemitones: -0.8, tempoFactor: 0.96, bassBoostDb: 2.0, trebleGainDb: 1.8, clientPitch: 0.94, clientRate: 0.96 },
  },
  {
    id: 'pro-af-fon-female-sena',
    name: 'Sèna (Fon — Bénin)',
    language: 'Fon (Fɔngbe)',
    langCode: 'fon',
    supportedLangCodes: ['fon', 'fr', 'en'],
    accent: 'Fɔngbe authentique (Bénin)',
    region: 'africa',
    regionLabelFr: 'Voix africaines',
    gender: 'female',
    readingStyle: 'narration',
    supportedStyles: ALL_PRO_STYLE_IDS,
    category: 'professional',
    ttsEngine: 'simplify-neural-pro-af-fon-f1',
    provider: 'simplify_neural_pro',
    license: 'Commercial Pro TTS',
    isAvailable: true,
    creditCostPer1kChars: 2,
    flatCreditCost: 0,
    audioQuality: 'Studio HD 44.1 kHz',
    audioFormat: 'mp3',
    previewText: 'Kwabɔ! Fífá kpo nùnywɛ kpo ɖò taji nú gbɛ̀ mǐtɔn.',
    canPreview: true,
    descriptionFr: 'Voix féminine béninoise dédiée au Fon (Fɔngbe) pour la lecture naturelle et culturelle.',
    badgeLabelFr: 'Premium • 2 crédits / 1k car.',
    acousticProfile: { pitchSemitones: 0.9, tempoFactor: 0.96, bassBoostDb: 1.5, trebleGainDb: 2.1, clientPitch: 1.06, clientRate: 0.96 },
  },
  {
    id: 'pro-af-am-male-dawit',
    name: 'Dawit (Amharique — Éthiopie)',
    language: 'Amharique (አማርኛ)',
    langCode: 'am',
    supportedLangCodes: ['am', 'en', 'fr'],
    accent: 'Amharique standard (Addis-Abeba)',
    region: 'africa',
    regionLabelFr: 'Voix africaines',
    gender: 'male',
    readingStyle: 'documentary',
    supportedStyles: ALL_PRO_STYLE_IDS,
    category: 'professional',
    ttsEngine: 'simplify-neural-pro-af-am-m1',
    provider: 'simplify_neural_pro',
    license: 'Commercial Pro TTS',
    isAvailable: true,
    creditCostPer1kChars: 2,
    flatCreditCost: 0,
    audioQuality: 'Studio HD 44.1 kHz',
    audioFormat: 'mp3',
    previewText: 'ሰላም እንዴት ነህ? እውቀት እና ሰላም ለሁላችንም አስፈላጊ ናቸው።',
    canPreview: true,
    descriptionFr: 'Voix masculine éthiopienne native en Amharique pour documents, livres et conférences.',
    badgeLabelFr: 'Premium • 2 crédits / 1k car.',
    acousticProfile: { pitchSemitones: -1.0, tempoFactor: 0.96, bassBoostDb: 2.4, trebleGainDb: 1.8, clientPitch: 0.93, clientRate: 0.96 },
  },
  {
    id: 'pro-af-rw-male-jeanpaul',
    name: 'Jean-Paul (Kinyarwanda — Rwanda)',
    language: 'Kinyarwanda',
    langCode: 'rw',
    supportedLangCodes: ['rw', 'fr', 'en'],
    accent: 'Kinyarwanda authentique (Kigali)',
    region: 'africa',
    regionLabelFr: 'Voix africaines',
    gender: 'male',
    readingStyle: 'conference',
    supportedStyles: ALL_PRO_STYLE_IDS,
    category: 'professional',
    ttsEngine: 'simplify-neural-pro-af-rw-m1',
    provider: 'simplify_neural_pro',
    license: 'Commercial Pro TTS',
    isAvailable: true,
    creditCostPer1kChars: 2,
    flatCreditCost: 0,
    audioQuality: 'Studio HD 44.1 kHz',
    audioFormat: 'mp3',
    previewText: 'Muraho neza! Amahoro n’ubwenge ni ingenzi cyane mu buzima bwacu.',
    canPreview: true,
    descriptionFr: 'Voix masculine rwandaise native en Kinyarwanda, nette et fluide.',
    badgeLabelFr: 'Premium • 2 crédits / 1k car.',
    acousticProfile: { pitchSemitones: -0.8, tempoFactor: 0.97, bassBoostDb: 2.0, trebleGainDb: 1.9, clientPitch: 0.95, clientRate: 0.97 },
  },
  {
    id: 'pro-af-rn-female-aline',
    name: 'Aline (Kirundi — Burundi)',
    language: 'Kirundi',
    langCode: 'rn',
    supportedLangCodes: ['rn', 'fr', 'en'],
    accent: 'Kirundi authentique (Burundi)',
    region: 'africa',
    regionLabelFr: 'Voix africaines',
    gender: 'female',
    readingStyle: 'education',
    supportedStyles: ALL_PRO_STYLE_IDS,
    category: 'professional',
    ttsEngine: 'simplify-neural-pro-af-rn-f1',
    provider: 'simplify_neural_pro',
    license: 'Commercial Pro TTS',
    isAvailable: true,
    creditCostPer1kChars: 2,
    flatCreditCost: 0,
    audioQuality: 'Studio HD 44.1 kHz',
    audioFormat: 'mp3',
    previewText: 'Bwakeye neza! Amahoro n’ubumenyi birahambaye mu muryango wacu.',
    canPreview: true,
    descriptionFr: 'Voix féminine burundaise dédiée au Kirundi pour la narration et l’enseignement.',
    badgeLabelFr: 'Premium • 2 crédits / 1k car.',
    acousticProfile: { pitchSemitones: 0.9, tempoFactor: 0.96, bassBoostDb: 1.5, trebleGainDb: 2.0, clientPitch: 1.05, clientRate: 0.96 },
  },
  {
    id: 'pro-af-om-male-bekele',
    name: 'Bekele (Oromo — Éthiopie)',
    language: 'Oromo (Afaan Oromoo)',
    langCode: 'om',
    supportedLangCodes: ['om', 'en', 'fr'],
    accent: 'Afaan Oromoo authentique',
    region: 'africa',
    regionLabelFr: 'Voix africaines',
    gender: 'male',
    readingStyle: 'narration',
    supportedStyles: ALL_PRO_STYLE_IDS,
    category: 'professional',
    ttsEngine: 'simplify-neural-pro-af-om-m1',
    provider: 'simplify_neural_pro',
    license: 'Commercial Pro TTS',
    isAvailable: true,
    creditCostPer1kChars: 2,
    flatCreditCost: 0,
    audioQuality: 'Studio HD 44.1 kHz',
    audioFormat: 'mp3',
    previewText: 'Akkam jirtu! Nagaa fi ogummaan maatii keenyaaf baay’ee barbaachisaa dha.',
    canPreview: true,
    descriptionFr: 'Voix masculine native en Oromo (Afaan Oromoo) au phrasé naturel et rythmé.',
    badgeLabelFr: 'Premium • 2 crédits / 1k car.',
    acousticProfile: { pitchSemitones: -0.9, tempoFactor: 0.97, bassBoostDb: 2.1, trebleGainDb: 1.8, clientPitch: 0.94, clientRate: 0.97 },
  },
  {
    id: 'pro-af-ti-female-meron',
    name: 'Meron (Tigrigna — Érythrée)',
    language: 'Tigrigna (ትግርኛ)',
    langCode: 'ti',
    supportedLangCodes: ['ti', 'en', 'fr'],
    accent: 'Tigrigna authentique',
    region: 'africa',
    regionLabelFr: 'Voix africaines',
    gender: 'female',
    readingStyle: 'audiobook',
    supportedStyles: ALL_PRO_STYLE_IDS,
    category: 'professional',
    ttsEngine: 'simplify-neural-pro-af-ti-f1',
    provider: 'simplify_neural_pro',
    license: 'Commercial Pro TTS',
    isAvailable: true,
    creditCostPer1kChars: 2,
    flatCreditCost: 0,
    audioQuality: 'Studio HD 44.1 kHz',
    audioFormat: 'mp3',
    previewText: 'ሰላም ከመይ ኣለኻ? ሰላምን ጥበብን ንስድራቤትና ኣገዳሲ እዩ።',
    canPreview: true,
    descriptionFr: 'Voix féminine native en Tigrigna pour livres audio et contenus éducatifs.',
    badgeLabelFr: 'Premium • 2 crédits / 1k car.',
    acousticProfile: { pitchSemitones: 0.8, tempoFactor: 0.96, bassBoostDb: 1.5, trebleGainDb: 2.1, clientPitch: 1.05, clientRate: 0.96 },
  },
  {
    id: 'pro-af-mg-male-hery',
    name: 'Hery (Malgache — Madagascar)',
    language: 'Malgache (Malagasy)',
    langCode: 'mg',
    supportedLangCodes: ['mg', 'fr', 'en'],
    accent: 'Malagasy authentique (Madagascar)',
    region: 'africa',
    regionLabelFr: 'Voix africaines',
    gender: 'male',
    readingStyle: 'narration',
    supportedStyles: ALL_PRO_STYLE_IDS,
    category: 'professional',
    ttsEngine: 'simplify-neural-pro-af-mg-m1',
    provider: 'simplify_neural_pro',
    license: 'Commercial Pro TTS',
    isAvailable: true,
    creditCostPer1kChars: 2,
    flatCreditCost: 0,
    audioQuality: 'Studio HD 44.1 kHz',
    audioFormat: 'mp3',
    previewText: 'Salama tompoko! Zava-dehibe ny fiadanana sy ny fahendrena.',
    canPreview: true,
    descriptionFr: 'Voix masculine malgache chaleureuse et posée pour documents et livres audio.',
    badgeLabelFr: 'Premium • 2 crédits / 1k car.',
    acousticProfile: { pitchSemitones: -0.9, tempoFactor: 0.96, bassBoostDb: 2.2, trebleGainDb: 1.8, clientPitch: 0.94, clientRate: 0.96 },
  },
  {
    id: 'pro-af-af-male-pieter',
    name: 'Pieter (Afrikaans — Afrique du Sud)',
    language: 'Afrikaans',
    langCode: 'af',
    supportedLangCodes: ['af', 'en', 'fr'],
    accent: 'Afrikaans standard (Afrique du Sud)',
    region: 'africa',
    regionLabelFr: 'Voix africaines',
    gender: 'male',
    readingStyle: 'news',
    supportedStyles: ALL_PRO_STYLE_IDS,
    category: 'professional',
    ttsEngine: 'simplify-neural-pro-af-af-m1',
    provider: 'simplify_neural_pro',
    license: 'Commercial Pro TTS',
    isAvailable: true,
    creditCostPer1kChars: 2,
    flatCreditCost: 0,
    audioQuality: 'Studio HD 44.1 kHz',
    audioFormat: 'mp3',
    previewText: 'Hallo my vriend! Vrede en wysheid is baie belangrik vir ons familie.',
    canPreview: true,
    descriptionFr: 'Voix masculine sud-africaine native en Afrikaans, claire et professionnelle.',
    badgeLabelFr: 'Premium • 2 crédits / 1k car.',
    acousticProfile: { pitchSemitones: -1.0, tempoFactor: 0.97, bassBoostDb: 2.1, trebleGainDb: 1.9, clientPitch: 0.93, clientRate: 0.97 },
  },
  {
    id: 'pro-ar-male-tariq',
    name: 'Tariq (Arabe Standard Moderne)',
    language: 'Arabe',
    langCode: 'ar',
    supportedLangCodes: ['ar', 'fr', 'en'],
    accent: 'Arabe standard moderne (Fusha)',
    region: 'arab_world',
    regionLabelFr: 'Voix arabes',
    gender: 'male',
    readingStyle: 'news',
    supportedStyles: ALL_PRO_STYLE_IDS,
    category: 'professional',
    ttsEngine: 'simplify-neural-pro-ar-m1',
    provider: 'simplify_neural_pro',
    license: 'Commercial Pro TTS',
    isAvailable: true,
    creditCostPer1kChars: 2,
    flatCreditCost: 0,
    audioQuality: 'Studio HD 44.1 kHz',
    audioFormat: 'mp3',
    previewText: 'مرحباً وأهلاً وسهلاً بكم في نظام القراءة الصوتية الاحترافية متعددة اللغات.',
    canPreview: true,
    descriptionFr: 'Voix masculine arabe standard moderne (Fusha) solennelle, idéale pour les actualités, rapports et ouvrages.',
    badgeLabelFr: 'Premium • 2 crédits / 1k car.',
    acousticProfile: { pitchSemitones: -1.8, tempoFactor: 0.96, bassBoostDb: 3.6, trebleGainDb: 1.9, clientPitch: 0.88, clientRate: 0.96 },
  },
  {
    id: 'pro-ar-female-layla',
    name: 'Layla (Arabe Standard & Littéraire)',
    language: 'Arabe',
    langCode: 'ar',
    supportedLangCodes: ['ar', 'fr', 'en'],
    accent: 'Arabe standard moderne (Fusha)',
    region: 'arab_world',
    regionLabelFr: 'Voix arabes',
    gender: 'female',
    readingStyle: 'narration',
    supportedStyles: ALL_PRO_STYLE_IDS,
    category: 'professional',
    ttsEngine: 'simplify-neural-pro-ar-f1',
    provider: 'simplify_neural_pro',
    license: 'Commercial Pro TTS',
    isAvailable: true,
    creditCostPer1kChars: 2,
    flatCreditCost: 0,
    audioQuality: 'Studio HD 44.1 kHz',
    audioFormat: 'mp3',
    previewText: 'أهلاً بكم. صوت واضح وطبيعي لقراءة الكتب الرقمية والوثائق المترجمة بدقة عالية.',
    canPreview: true,
    descriptionFr: 'Voix féminine arabe fluide et mélodieuse pour livres numériques, cours et présentations.',
    badgeLabelFr: 'Premium • 2 crédits / 1k car.',
    acousticProfile: { pitchSemitones: 1.0, tempoFactor: 0.96, bassBoostDb: 1.2, trebleGainDb: 2.5, clientPitch: 1.07, clientRate: 0.96 },
  },
];

const SELECTED_VOICE_STORAGE_KEY = 'simplify_active_voice_selection_v1';

export interface PersistedVoicePreference {
  voiceId: string;
  readingStyle: ProfessionalReadingStyleId;
}

export function getSavedVoicePreference(): PersistedVoicePreference {
  try {
    const raw = localStorage.getItem(SELECTED_VOICE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.voiceId === 'string') {
        return {
          voiceId: parsed.voiceId,
          readingStyle: parsed.readingStyle || 'narration',
        };
      }
    }
  } catch {
    // Ignore
  }
  return {
    voiceId: 'basic-female-1',
    readingStyle: 'narration',
  };
}

export function saveVoicePreference(
  prefOrVoiceId: PersistedVoicePreference | string,
  readingStyle?: ProfessionalReadingStyleId
): void {
  try {
    const pref: PersistedVoicePreference =
      typeof prefOrVoiceId === 'string'
        ? { voiceId: prefOrVoiceId, readingStyle: readingStyle || 'narration' }
        : prefOrVoiceId;
    localStorage.setItem(SELECTED_VOICE_STORAGE_KEY, JSON.stringify(pref));
  } catch {
    // Ignore
  }
}

async function buildOptionalAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  try {
    const currentUser = auth?.currentUser;
    if (currentUser) {
      const token = await currentUser.getIdToken();
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    }
  } catch {
    // Ignore
  }
  return headers;
}

export async function fetchVoiceLibraryCatalog(): Promise<VoiceCatalogSnapshot> {
  try {
    const headers = await buildOptionalAuthHeaders();
    const resp = await fetch('/api/voices/catalog', { headers });
    if (resp.ok) {
      const data = await resp.json();
      if (data?.success) {
        const proList =
          Array.isArray(data.professionalVoices) && data.professionalVoices.length > 0
            ? data.professionalVoices
            : FALLBACK_PRO_VOICES;
        return {
          basicVoices: Array.isArray(data.basicVoices) && data.basicVoices.length > 0 ? data.basicVoices : FALLBACK_BASIC_VOICES,
          professionalVoices: proList,
          proVoices: proList,
          clonedVoices: Array.isArray(data.clonedVoices) ? data.clonedVoices : [],
          readingStyles: Array.isArray(data.readingStyles) && data.readingStyles.length > 0 ? data.readingStyles : FALLBACK_READING_STYLES,
          cloneCreationCreditCost: Number(data.cloneCreationCreditCost ?? 15),
          walletBalance: Number(data.walletBalance ?? 0),
          isAdmin: Boolean(data.isAdmin),
          isAuthenticated: Boolean(data.isAuthenticated),
        };
      }
    }
  } catch {
    // Fallback below
  }

  return {
    basicVoices: FALLBACK_BASIC_VOICES,
    professionalVoices: FALLBACK_PRO_VOICES,
    proVoices: FALLBACK_PRO_VOICES,
    clonedVoices: [],
    readingStyles: FALLBACK_READING_STYLES,
    cloneCreationCreditCost: 15,
    walletBalance: 0,
    isAdmin: false,
    isAuthenticated: false,
  };
}

export const fetchVoiceCatalog = fetchVoiceLibraryCatalog;

export async function estimateVoiceSynthesisCost(params: {
  voiceId: string;
  text: string;
  langCode: string;
  isPreview?: boolean;
}): Promise<VoiceEstimateResult> {
  const headers = await buildOptionalAuthHeaders();
  const resp = await fetch('/api/voices/estimate', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const data = await resp.json();
  return data;
}

// ============================================================================
// INDEXEDDB AUDIO SEGMENT CACHE FOR LONG DOCUMENTS & FLYBOOKS
// Prevents re-generating or re-billing already completed segments on resume!
// ============================================================================

const IDB_NAME = 'simplify_voice_segments_db_v1';
const IDB_STORE = 'audio_segments';

function openAudioSegmentDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: 'cacheKey' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function computeSegmentCacheKey(params: {
  voiceId: string;
  readingStyle: string;
  langCode: string;
  speed: number;
  text: string;
  compactAudio?: boolean;
}): string {
  const clean = params.text.trim();
  let hash = 2166136261;
  for (let i = 0; i < clean.length; i++) {
    hash ^= clean.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `${params.voiceId}:${params.readingStyle}:${params.langCode}:${params.speed.toFixed(2)}:${params.compactAudio ? 'c' : 'h'}:${clean.length}:${(hash >>> 0).toString(16)}`;
}

export async function getCachedAudioSegment(cacheKey: string): Promise<{
  audioBase64: string;
  mimeType: string;
  voiceId: string;
  readingStyle: ProfessionalReadingStyleId;
} | null> {
  const db = await openAudioSegmentDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const getReq = store.get(cacheKey);
      getReq.onsuccess = () => resolve(getReq.result || null);
      getReq.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function setCachedAudioSegment(
  cacheKey: string,
  payload: {
    audioBase64: string;
    mimeType: string;
    voiceId: string;
    readingStyle: ProfessionalReadingStyleId;
  }
): Promise<void> {
  const db = await openAudioSegmentDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put({
        cacheKey,
        ...payload,
        savedAt: Date.now(),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function synthesizeWithVoice(params: {
  voiceId: string;
  text: string;
  langCode: string;
  readingStyle?: ProfessionalReadingStyleId;
  speed?: number;
  isPreview?: boolean;
  compactAudio?: boolean;
  userConfirmedPaid?: boolean;
  idempotencyKey?: string;
  useSegmentCache?: boolean;
  documentId?: string;
  segmentIndex?: number;
  signal?: AbortSignal;
}): Promise<VoiceSynthesisResult> {
  const speed = Number(params.speed || 1.0);
  const style = params.readingStyle || 'narration';
  const compactAudio = Boolean(params.compactAudio);
  const cacheKey = computeSegmentCacheKey({
    voiceId: params.voiceId,
    readingStyle: style,
    langCode: params.langCode,
    speed,
    text: params.text,
    compactAudio,
  });

  if (params.useSegmentCache !== false && !params.isPreview) {
    const cached = await getCachedAudioSegment(cacheKey);
    if (cached && cached.audioBase64) {
      return {
        success: true,
        voiceId: params.voiceId,
        voiceName: params.voiceId,
        category: params.voiceId.startsWith('basic-')
          ? 'basic'
          : params.voiceId.startsWith('cloned-')
            ? 'cloned'
            : 'professional',
        readingStyle: cached.readingStyle,
        engineUsed: 'indexeddb-cached-segment',
        creditsCharged: 0,
        mimeType: cached.mimeType || 'audio/mpeg',
        audioBase64: cached.audioBase64,
        fromLocalCache: true,
      };
    }
  }

  const headers = await buildOptionalAuthHeaders();
  const { signal, ...bodyParams } = params;
  const resp = await fetch('/api/voices/synthesize', {
    method: 'POST',
    headers,
    signal,
    body: JSON.stringify({
      ...bodyParams,
      readingStyle: style,
      speed,
      compactAudio,
      idempotencyKey: params.idempotencyKey || `seg_${cacheKey}`,
    }),
  });

  const data = await resp.json();
  if (resp.ok && data?.success && data.audioBase64) {
    if (params.useSegmentCache !== false && !params.isPreview) {
      await setCachedAudioSegment(cacheKey, {
        audioBase64: data.audioBase64,
        mimeType: data.mimeType || 'audio/mpeg',
        voiceId: params.voiceId,
        readingStyle: data.readingStyle || style,
      });
    }
    return data;
  }

  return {
    success: false,
    voiceId: params.voiceId,
    voiceName: params.voiceId,
    category: 'basic',
    readingStyle: style,
    engineUsed: 'none',
    creditsCharged: 0,
    mimeType: 'audio/mpeg',
    audioBase64: '',
    honestNoFreeTts:
      data?.code === 'VOICE_BASIC_LANG_UNSUPPORTED' || Boolean(data?.honestNoFreeTts),
    error: data?.error || 'Impossible de générer l’audio avec cette voix.',
    code: data?.code,
  };
}

export async function createClonedVoiceProfile(params: {
  name: string;
  langCode: string;
  accent: string;
  gender: VoiceGender;
  readingStyle: ProfessionalReadingStyleId;
  consentConfirmed: boolean;
  consentText: string;
  sampleDurationSec: number;
  sampleMimeType: string;
  sampleAudioBase64: string;
  userConfirmedPaid: boolean;
}): Promise<{
  success: boolean;
  clonedVoice?: VoiceCatalogEntry;
  creditsCharged?: number;
  remainingCredits?: number;
  error?: string;
  code?: string;
}> {
  const headers = await buildOptionalAuthHeaders();
  const resp = await fetch('/api/voices/clone/create', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  return await resp.json();
}

export async function deleteClonedVoiceProfile(voiceId: string): Promise<{
  success: boolean;
  deletedVoiceId?: string;
  message?: string;
  error?: string;
}> {
  const headers = await buildOptionalAuthHeaders();
  const resp = await fetch(`/api/voices/clone/${encodeURIComponent(voiceId)}`, {
    method: 'DELETE',
    headers,
  });
  return await resp.json();
}

export function base64ToBlobUrl(base64: string, mimeType = 'audio/mpeg'): string {
  const byteCharacters = atob(base64);
  const byteNumbers = new Array(byteCharacters.length);
  for (let i = 0; i < byteCharacters.length; i++) {
    byteNumbers[i] = byteCharacters.charCodeAt(i);
  }
  const byteArray = new Uint8Array(byteNumbers);
  const blob = new Blob([byteArray], { type: mimeType });
  return URL.createObjectURL(blob);
}

const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

/**
 * Creates and synchronously unlocks an HTMLAudioElement inside a user click/tap handler
 * so subsequent async TTS playback after fetch/await never gets blocked by browser autoplay policies.
 */
export function createUnlockedAudioElement(): HTMLAudioElement | null {
  if (typeof Audio === 'undefined') return null;
  try {
    const audio = new Audio(SILENT_WAV_DATA_URI);
    audio.preload = 'auto';
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.then === 'function') {
      playPromise
        .then(() => {
          try {
            audio.pause();
            audio.currentTime = 0;
          } catch {}
        })
        .catch(() => {
          // Non-fatal in headless/strict environments
        });
    }
    return audio;
  } catch {
    return null;
  }
}

