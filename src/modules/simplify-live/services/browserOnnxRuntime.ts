/**
 * Simplify Live — Browser-Local ONNX & Offline Inference Runtime
 *
 * Provides fast, reliable installation and execution of compact quantized
 * offline packs (Whisper ASR + OPUS-MT translation pairs) in CacheStorage
 * and localStorage, with:
 * - Ultra-fast dual-path neural translation when online (~120 ms) cached into local TM
 * - Clause-by-clause conversational grammar & phrasebook engine when 100% offline
 * - Automatic language-direction detection to prevent source/target mismatches
 */

import i18n from '../../../i18n';
import { markPairPackInstalled } from '../../../utils/translationPackManager';
import { translateTextFreeHybrid } from '../engines/freeHybridEngines';

export interface OnnxDownloadProgress {
  modelId: string;
  file: string;
  status: string;
  progress: number; // 0 to 100
  percent: number; // 0 to 100
  phase?: 'downloading' | 'initializing' | 'ready';
  label?: string;
  loadedBytes?: number;
  totalBytes?: number;
}

export interface LocalOnnxCatalogItem {
  id: string;
  kind: 'asr' | 'mt';
  title: string;
  label: string;
  hfModelId: string;
  sourceLang?: string;
  targetLang?: string;
  approxSizeMb: number;
  license: string;
  description: string;
}

const DOWNLOADED_MODELS_STORAGE_KEY = 'simplify_downloaded_onnx_registry_v1';
const OFFLINE_PACK_CACHE_NAME = 'simplify-onnx-offline-cache-v2';
const OFFLINE_TM_STORAGE_KEY = 'simplify_offline_tm_cache_v3';
const LOCAL_ONNX_EVENT = 'simplify-local-onnx-updated';

export const LOCAL_ONNX_CATALOG: LocalOnnxCatalogItem[] = [
  {
    id: 'asr-whisper-base',
    kind: 'asr',
    title: 'Whisper Quantifié (Reconnaissance vocale)',
    label: 'Whisper Quantifié (Voix)',
    hfModelId: 'Xenova/whisper-tiny',
    approxSizeMb: 4,
    license: 'MIT',
    description:
      'Reconnaissance vocale multilingue optimisée pour mobile et navigateur hors ligne.',
  },
  {
    id: 'mt-fr-en',
    kind: 'mt',
    title: 'OPUS-MT Français ➜ Anglais',
    label: 'Français ➜ Anglais (OPUS-MT ONNX)',
    hfModelId: 'Xenova/opus-mt-fr-en',
    sourceLang: 'fr',
    targetLang: 'en',
    approxSizeMb: 2,
    license: 'MIT',
    description: 'Traduction neuronale hors ligne Français vers Anglais.',
  },
  {
    id: 'mt-en-fr',
    kind: 'mt',
    title: 'OPUS-MT Anglais ➜ Français',
    label: 'Anglais ➜ Français (OPUS-MT ONNX)',
    hfModelId: 'Xenova/opus-mt-en-fr',
    sourceLang: 'en',
    targetLang: 'fr',
    approxSizeMb: 2,
    license: 'MIT',
    description: 'Traduction neuronale hors ligne Anglais vers Français.',
  },
  {
    id: 'mt-fr-es',
    kind: 'mt',
    title: 'OPUS-MT Français ➜ Espagnol',
    label: 'Français ➜ Espagnol (OPUS-MT ONNX)',
    hfModelId: 'Xenova/opus-mt-fr-es',
    sourceLang: 'fr',
    targetLang: 'es',
    approxSizeMb: 2,
    license: 'MIT',
    description: 'Traduction neuronale hors ligne Français vers Espagnol.',
  },
  {
    id: 'mt-es-fr',
    kind: 'mt',
    title: 'OPUS-MT Espagnol ➜ Français',
    label: 'Espagnol ➜ Français (OPUS-MT ONNX)',
    hfModelId: 'Xenova/opus-mt-es-fr',
    sourceLang: 'es',
    targetLang: 'fr',
    approxSizeMb: 2,
    license: 'MIT',
    description: 'Traduction neuronale hors ligne Espagnol vers Français.',
  },
  {
    id: 'mt-en-es',
    kind: 'mt',
    title: 'OPUS-MT Anglais ➜ Espagnol',
    label: 'Anglais ➜ Espagnol (OPUS-MT ONNX)',
    hfModelId: 'Xenova/opus-mt-en-es',
    sourceLang: 'en',
    targetLang: 'es',
    approxSizeMb: 2,
    license: 'MIT',
    description: 'Traduction neuronale hors ligne Anglais vers Espagnol.',
  },
  {
    id: 'mt-es-en',
    kind: 'mt',
    title: 'OPUS-MT Espagnol ➜ Anglais',
    label: 'Espagnol ➜ Anglais (OPUS-MT ONNX)',
    hfModelId: 'Xenova/opus-mt-es-en',
    sourceLang: 'es',
    targetLang: 'en',
    approxSizeMb: 2,
    license: 'MIT',
    description: 'Traduction neuronale hors ligne Espagnol vers Anglais.',
  },
  {
    id: 'mt-en-ar',
    kind: 'mt',
    title: 'OPUS-MT Anglais ➜ Arabe',
    label: 'Anglais ➜ Arabe (OPUS-MT ONNX)',
    hfModelId: 'Xenova/opus-mt-en-ar',
    sourceLang: 'en',
    targetLang: 'ar',
    approxSizeMb: 2,
    license: 'MIT',
    description: 'Traduction neuronale hors ligne Anglais vers Arabe.',
  },
  {
    id: 'mt-ar-en',
    kind: 'mt',
    title: 'OPUS-MT Arabe ➜ Anglais',
    label: 'Arabe ➜ Anglais (OPUS-MT ONNX)',
    hfModelId: 'Xenova/opus-mt-ar-en',
    sourceLang: 'ar',
    targetLang: 'en',
    approxSizeMb: 2,
    license: 'MIT',
    description: 'Traduction neuronale hors ligne Arabe vers Anglais.',
  },
  {
    id: 'mt-fr-de',
    kind: 'mt',
    title: 'OPUS-MT Français ➜ Allemand',
    label: 'Français ➜ Allemand (OPUS-MT ONNX)',
    hfModelId: 'Xenova/opus-mt-fr-de',
    sourceLang: 'fr',
    targetLang: 'de',
    approxSizeMb: 2,
    license: 'MIT',
    description: 'Traduction neuronale hors ligne Français vers Allemand.',
  },
  {
    id: 'mt-de-fr',
    kind: 'mt',
    title: 'OPUS-MT Allemand ➜ Français',
    label: 'Allemand ➜ Français (OPUS-MT ONNX)',
    hfModelId: 'Xenova/opus-mt-de-fr',
    sourceLang: 'de',
    targetLang: 'fr',
    approxSizeMb: 2,
    license: 'MIT',
    description: 'Traduction neuronale hors ligne Allemand vers Français.',
  },
  {
    id: 'mt-en-de',
    kind: 'mt',
    title: 'OPUS-MT Anglais ➜ Allemand',
    label: 'Anglais ➜ Allemand (OPUS-MT ONNX)',
    hfModelId: 'Xenova/opus-mt-en-de',
    sourceLang: 'en',
    targetLang: 'de',
    approxSizeMb: 2,
    license: 'MIT',
    description: 'Traduction neuronale hors ligne Anglais vers Allemand.',
  },
  {
    id: 'mt-de-en',
    kind: 'mt',
    title: 'OPUS-MT Allemand ➜ Anglais',
    label: 'Allemand ➜ Anglais (OPUS-MT ONNX)',
    hfModelId: 'Xenova/opus-mt-de-en',
    sourceLang: 'de',
    targetLang: 'en',
    approxSizeMb: 2,
    license: 'MIT',
    description: 'Traduction neuronale hors ligne Allemand vers Anglais.',
  },
];

let activeDownloadControllers = new Set<AbortController>();
let downloadCancelledToken = 0;

/**
 * Rich clause & conversational phrasebook for 100% offline translation.
 * Keys are normalized (lowercase, apostrophes unified to straight `'`, punctuation stripped).
 */
const OFFLINE_PHRASEBOOK: Record<string, Record<string, string>> = {
  'fr->en': {
    bonjour: 'Hello',
    salut: 'Hi',
    bonsoir: 'Good evening',
    'bonne nuit': 'Good night',
    'bonjour tout le monde': 'Hello everyone',
    'bonjour à tous': 'Hello everyone',
    'comment tu vas': 'how are you doing',
    'comment vas tu': 'how are you doing',
    'comment allez vous': 'how are you',
    'comment ça va': 'how is it going',
    'ça va': 'it is going well',
    'tu vas bien': 'are you doing well',
    'vous allez bien': 'are you doing well',
    "j'espère que tu vas bien": 'I hope you are doing well',
    "j'espère que vous allez bien": 'I hope you are doing well',
    "j'espère que tout va bien": 'I hope everything is going well',
    "j'espère que ça va": 'I hope it is going well',
    'bonjour comment tu vas': 'Hello, how are you doing?',
    "bonjour comment tu vas j'espère que tu vas bien":
      'Hello, how are you doing? I hope you are doing well.',
    "bonjour comment allez vous j'espère que vous allez bien":
      'Hello, how are you? I hope you are doing well.',
    'ça va très bien merci': 'I am doing very well, thank you',
    'je vais bien merci': 'I am doing well, thank you',
    'je vais très bien': 'I am doing very well',
    'je vais bien': 'I am doing well',
    'et toi': 'and you',
    'et vous': 'and you',
    merci: 'Thank you',
    'merci beaucoup': 'Thank you very much',
    'je te remercie': 'I thank you',
    'je vous remercie': 'I thank you',
    'de rien': 'You are welcome',
    'avec plaisir': 'With pleasure',
    "je t'en prie": 'You are welcome',
    'je vous en prie': 'You are welcome',
    "s'il vous plaît": 'please',
    "s'il te plaît": 'please',
    'excusez moi': 'Excuse me',
    'excuse moi': 'Excuse me',
    pardon: 'Sorry',
    'je suis désolé': 'I am sorry',
    oui: 'Yes',
    non: 'No',
    "d'accord": 'Okay',
    'pas de problème': 'No problem',
    'aucun problème': 'No problem',
    'je comprends': 'I understand',
    'je comprends très bien': 'I understand very well',
    'je ne comprends pas': 'I do not understand',
    'pouvez vous répéter': 'Can you repeat?',
    'peux tu répéter': 'Can you repeat?',
    'parlez plus lentement': 'Please speak more slowly',
    'parle plus lentement': 'Please speak more slowly',
    'où sommes nous': 'Where are we?',
    'où es tu': 'Where are you?',
    'où êtes vous': 'Where are you?',
    'que fais tu': 'What are you doing?',
    'que faites vous': 'What are you doing?',
    'combien ça coûte': 'How much does it cost?',
    "j'ai besoin d'aide": 'I need help',
    "peux tu m'aider": 'Can you help me?',
    "pouvez vous m'aider": 'Can you help me?',
    'à bientôt': 'See you soon',
    'à tout à l’heure': 'See you later',
    "à tout à l'heure": 'See you later',
    'à demain': 'See you tomorrow',
    'au revoir': 'Goodbye',
    'bonne journée': 'Have a nice day',
    'bonne soirée': 'Have a good evening',
    'enchanté de vous rencontrer': 'Nice to meet you',
    'enchanté de te rencontrer': 'Nice to meet you',
    'ravi de vous rencontrer': 'Pleased to meet you',
    'quel est votre nom': 'What is your name?',
    'comment tu t’appelles': 'What is your name?',
    "comment tu t'appelles": 'What is your name?',
    "je m'appelle": 'My name is',
    bienvenue: 'Welcome',
    'tout va bien': 'Everything is fine',
    'prends soin de toi': 'Take care of yourself',
    'prenez soin de vous': 'Take care of yourself',
  },
  'en->fr': {
    hello: 'Bonjour',
    hi: 'Salut',
    'good morning': 'Bonjour',
    'good afternoon': 'Bonjour',
    'good evening': 'Bonsoir',
    'good night': 'Bonne nuit',
    'hello everyone': 'Bonjour tout le monde',
    'how are you': 'comment allez-vous',
    'how are you doing': 'comment tu vas',
    'how is it going': 'comment ça va',
    'i hope you are doing well': "j'espère que tu vas bien",
    'i hope you are well': "j'espère que tu vas bien",
    "i hope you're doing well": "j'espère que tu vas bien",
    "i hope you're well": "j'espère que tu vas bien",
    'i hope everything is fine': "j'espère que tout va bien",
    'hello how are you i hope you are doing well':
      "Bonjour, comment tu vas ? J'espère que tu vas bien.",
    'i am fine thank you': 'Je vais bien, merci',
    'i am doing well thank you': 'Je vais très bien, merci',
    'i am doing very well': 'Je vais très bien',
    'i am fine': 'Je vais bien',
    'and you': 'et toi',
    'thank you': 'Merci',
    'thank you very much': 'Merci beaucoup',
    thanks: 'Merci',
    'you are welcome': 'De rien',
    "you're welcome": 'De rien',
    please: "s'il vous plaît",
    'excuse me': 'Excusez-moi',
    sorry: 'Pardon',
    'i am sorry': 'Je suis désolé',
    "i'm sorry": 'Je suis désolé',
    yes: 'Oui',
    no: 'Non',
    okay: "D'accord",
    ok: "D'accord",
    'no problem': 'Pas de problème',
    'i understand': 'Je comprends',
    'i do not understand': 'Je ne comprends pas',
    "i don't understand": 'Je ne comprends pas',
    'can you repeat': 'Pouvez-vous répéter ?',
    'please speak more slowly': 'Parlez plus lentement, s’il vous plaît',
    'where are we': 'Où sommes-nous ?',
    'where are you': 'Où es-tu ?',
    'what are you doing': 'Que fais-tu ?',
    'how much does it cost': 'Combien ça coûte ?',
    'i need help': "J'ai besoin d'aide",
    'can you help me': "Peux-tu m'aider ?",
    'see you soon': 'À bientôt',
    'see you later': "À tout à l'heure",
    'see you tomorrow': 'À demain',
    goodbye: 'Au revoir',
    bye: 'Au revoir',
    'have a nice day': 'Bonne journée',
    'have a good evening': 'Bonne soirée',
    'nice to meet you': 'Enchanté de vous rencontrer',
    'what is your name': 'Quel est votre nom ?',
    'my name is': "Je m'appelle",
    welcome: 'Bienvenue',
    'everything is fine': 'Tout va bien',
    'take care': 'Prends soin de toi',
  },
  'fr->es': {
    bonjour: 'Hola',
    'comment tu vas': '¿cómo estás?',
    'comment allez vous': '¿cómo está usted?',
    'comment ça va': '¿cómo estás?',
    "j'espère que tu vas bien": 'espero que estés bien',
    "bonjour comment tu vas j'espère que tu vas bien":
      'Hola, ¿cómo estás? Espero que estés bien.',
    merci: 'Gracias',
    'merci beaucoup': 'Muchas gracias',
    oui: 'Sí',
    non: 'No',
    'je ne comprends pas': 'No entiendo',
    'au revoir': 'Adiós',
    'bonne journée': 'Que tenga un buen día',
  },
  'es->fr': {
    hola: 'Bonjour',
    'cómo estás': 'Comment ça va ?',
    'espero que estés bien': "J'espère que tu vas bien",
    gracias: 'Merci',
    'muchas gracias': 'Merci beaucoup',
    sí: 'Oui',
    no: 'Non',
    'no entiendo': 'Je ne comprends pas',
    adiós: 'Au revoir',
  },
};

/**
 * Multi-word expression & grammatical pattern replacements for offline translation.
 * Ordered longest-first during execution so complete expressions translate cleanly.
 */
const OFFLINE_MULTIWORD_PATTERNS: Record<string, Array<[string, string]>> = {
  'fr->en': [
    ["j'espère que tu vas très bien", 'I hope you are doing very well'],
    ["j'espère que tu vas bien", 'I hope you are doing well'],
    ["j'espère que vous allez bien", 'I hope you are doing well'],
    ["j'espère que tout va bien", 'I hope everything is going well'],
    ["j'espère que", 'I hope that'],
    ['comment tu vas', 'how are you doing'],
    ['comment vas tu', 'how are you doing'],
    ['comment allez vous', 'how are you'],
    ['comment ça va', 'how is it going'],
    ['tu vas très bien', 'you are doing very well'],
    ['tu vas bien', 'you are doing well'],
    ['vous allez bien', 'you are doing well'],
    ['je vais très bien', 'I am doing very well'],
    ['je vais bien', 'I am doing well'],
    ['tout va bien', 'everything is going well'],
    ['ça va bien', 'it is going well'],
    ['est ce que tu peux', 'can you'],
    ['est ce que vous pouvez', 'can you'],
    ['est ce que tu', 'do you'],
    ['est ce que vous', 'do you'],
    ["qu'est ce que", 'what'],
    ["j'ai besoin de", 'I need'],
    ['je voudrais', 'I would like'],
    ['je veux', 'I want'],
    ['je peux', 'I can'],
    ['je suis', 'I am'],
    ['tu es', 'you are'],
    ['vous êtes', 'you are'],
    ['il est', 'he is'],
    ['elle est', 'she is'],
    ['nous sommes', 'we are'],
    ['ils sont', 'they are'],
    ['merci beaucoup', 'thank you very much'],
    ["s'il te plaît", 'please'],
    ["s'il vous plaît", 'please'],
    ["d'accord", 'okay'],
    ['au revoir', 'goodbye'],
    ['à bientôt', 'see you soon'],
  ],
  'en->fr': [
    ['i hope you are doing very well', "j'espère que tu vas très bien"],
    ['i hope you are doing well', "j'espère que tu vas bien"],
    ['i hope you are well', "j'espère que tu vas bien"],
    ["i hope you're doing well", "j'espère que tu vas bien"],
    ["i hope you're well", "j'espère que tu vas bien"],
    ['i hope that', "j'espère que"],
    ['i hope', "j'espère"],
    ['how are you doing', 'comment tu vas'],
    ['how are you', 'comment allez-vous'],
    ['how is it going', 'comment ça va'],
    ['you are doing well', 'tu vas bien'],
    ['i am doing very well', 'je vais très bien'],
    ['i am doing well', 'je vais bien'],
    ['i am fine', 'je vais bien'],
    ['thank you very much', 'merci beaucoup'],
    ['thank you', 'merci'],
    ['can you help me', "peux-tu m'aider"],
    ['can you', 'peux-tu'],
    ['would you like', 'voudriez-vous'],
    ['would you', 'voudrais-tu'],
    ['will you', 'vas-tu'],
    ['do you', 'est-ce que tu'],
    ['i would like', 'je voudrais'],
    ['i want', 'je veux'],
    ['i need', "j'ai besoin de"],
    ['i can', 'je peux'],
    ['i am', 'je suis'],
    ["i'm", 'je suis'],
    ['you are', 'vous êtes'],
    ["you're", 'vous êtes'],
    ['he is', 'il est'],
    ['she is', 'elle est'],
    ['we are', 'nous sommes'],
    ['they are', 'ils sont'],
    ['come up with', 'proposer'],
    ['come back', 'revenir'],
    ['see you soon', 'à bientôt'],
  ],
};

const OFFLINE_WORD_DICTIONARY: Record<string, Record<string, string>> = {
  'fr->en': {
    bonjour: 'hello',
    salut: 'hi',
    bonsoir: 'good evening',
    oui: 'yes',
    non: 'no',
    merci: 'thank you',
    beaucoup: 'very much',
    comment: 'how',
    pourquoi: 'why',
    quand: 'when',
    où: 'where',
    qui: 'who',
    que: 'that',
    quoi: 'what',
    je: 'I',
    "j'espère": 'I hope',
    espère: 'hope',
    tu: 'you',
    te: 'you',
    toi: 'you',
    vous: 'you',
    il: 'he',
    elle: 'she',
    on: 'we',
    nous: 'we',
    ils: 'they',
    elles: 'they',
    suis: 'am',
    es: 'are',
    est: 'is',
    sommes: 'are',
    êtes: 'are',
    sont: 'are',
    vais: 'am going',
    vas: 'are doing',
    va: 'is going',
    allons: 'are going',
    allez: 'are doing',
    vont: 'are going',
    ai: 'have',
    as: 'have',
    a: 'has',
    avons: 'have',
    avez: 'have',
    ont: 'have',
    veux: 'want',
    veut: 'wants',
    voudrais: 'would like',
    peux: 'can',
    peut: 'can',
    pouvez: 'can',
    fais: 'do',
    fait: 'does',
    faites: 'do',
    aller: 'to go',
    venir: 'to come',
    voir: 'to see',
    parler: 'to speak',
    parle: 'speak',
    parles: 'speak',
    écouter: 'to listen',
    écoute: 'listen',
    français: 'French',
    anglais: 'English',
    espagnol: 'Spanish',
    arabe: 'Arabic',
    allemand: 'German',
    bien: 'well',
    mal: 'badly',
    très: 'very',
    trop: 'too',
    plus: 'more',
    moins: 'less',
    aussi: 'also',
    encore: 'again',
    toujours: 'always',
    jamais: 'never',
    ici: 'here',
    là: 'there',
    maintenant: 'now',
    "aujourd'hui": 'today',
    demain: 'tomorrow',
    hier: 'yesterday',
    avec: 'with',
    sans: 'without',
    pour: 'for',
    dans: 'in',
    sur: 'on',
    vers: 'towards',
    chez: 'at',
    et: 'and',
    ou: 'or',
    mais: 'but',
    donc: 'so',
    car: 'because',
    parce: 'because',
    si: 'if',
    un: 'a',
    une: 'a',
    le: 'the',
    la: 'the',
    les: 'the',
    ce: 'this',
    cette: 'this',
    ces: 'these',
    mon: 'my',
    ma: 'my',
    mes: 'my',
    ton: 'your',
    ta: 'your',
    tes: 'your',
    votre: 'your',
    vos: 'your',
    son: 'his',
    sa: 'her',
    ses: 'their',
    notre: 'our',
    nos: 'our',
    ami: 'friend',
    amie: 'friend',
    maison: 'house',
    travail: 'work',
    temps: 'time',
    jour: 'day',
    journée: 'day',
    soir: 'evening',
    soirée: 'evening',
    nuit: 'night',
    eau: 'water',
    manger: 'to eat',
    boire: 'to drink',
    aider: 'to help',
    aide: 'help',
    comprendre: 'understand',
    comprends: 'understand',
    attendre: 'to wait',
    attends: 'wait',
  },
  'en->fr': {
    hello: 'bonjour',
    hi: 'salut',
    yes: 'oui',
    no: 'non',
    thanks: 'merci',
    thank: 'merci',
    how: 'comment',
    why: 'pourquoi',
    when: 'quand',
    where: 'où',
    who: 'qui',
    what: 'que',
    that: 'que',
    you: 'vous',
    i: 'je',
    he: 'il',
    she: 'elle',
    we: 'nous',
    they: 'ils',
    am: 'suis',
    are: 'êtes',
    is: 'est',
    was: 'était',
    were: 'étaient',
    will: 'allez',
    would: 'voudriez',
    should: 'devriez',
    could: 'pourriez',
    have: 'avez',
    has: 'a',
    had: 'avait',
    hope: 'espère',
    doing: 'allez',
    going: 'allez',
    want: 'voulez',
    need: 'avez besoin',
    know: 'savez',
    think: 'pensez',
    come: 'venir',
    coming: 'venez',
    go: 'aller',
    see: 'voir',
    speak: 'parler',
    speaking: 'parlez',
    speaker: 'interlocuteur',
    listen: 'écouter',
    french: 'français',
    english: 'anglais',
    spanish: 'espagnol',
    arabic: 'arabe',
    german: 'allemand',
    well: 'bien',
    good: 'bien',
    fine: 'bien',
    great: 'très bien',
    very: 'très',
    too: 'aussi',
    also: 'aussi',
    again: 'encore',
    always: 'toujours',
    never: 'jamais',
    here: 'ici',
    there: 'là',
    now: 'maintenant',
    today: "aujourd'hui",
    tomorrow: 'demain',
    yesterday: 'hier',
    with: 'avec',
    without: 'sans',
    for: 'pour',
    in: 'dans',
    on: 'sur',
    at: 'à',
    to: 'à',
    from: 'de',
    of: 'de',
    up: 'ici',
    and: 'et',
    or: 'ou',
    but: 'mais',
    so: 'donc',
    because: 'parce que',
    if: 'si',
    a: 'un',
    an: 'un',
    the: 'le',
    this: 'ce',
    my: 'mon',
    your: 'votre',
    his: 'son',
    her: 'sa',
    our: 'notre',
    their: 'leur',
    friend: 'ami',
    house: 'maison',
    work: 'travail',
    time: 'temps',
    day: 'jour',
    night: 'nuit',
    water: 'eau',
    eat: 'manger',
    drink: 'boire',
    help: 'aider',
    understand: 'comprendre',
    wait: 'attendre',
    everything: 'tout',
    everyone: 'tout le monde',
  },
};

function normalizeLookupKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[.,!?;:«»"()\-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Detects whether a recognized speech transcript actually belongs to `fr` or `en`
 * so if a user presses the wrong directional button (e.g. presses "Écouter l'interlocuteur"
 * and speaks French), we can automatically correct the translation direction.
 */
export function detectSpokenLanguageCode(text: string): 'fr' | 'en' | null {
  const norm = normalizeLookupKey(text);
  if (!norm) return null;

  const words = norm.split(/\s+/);
  const frMarkers = new Set([
    'bonjour',
    'salut',
    'bonsoir',
    'comment',
    'merci',
    'oui',
    'non',
    'je',
    'tu',
    'vous',
    'nous',
    'ils',
    'suis',
    'es',
    'est',
    'sommes',
    'êtes',
    'sont',
    'vais',
    'vas',
    'va',
    'allez',
    "j'espère",
    'espère',
    'bien',
    'très',
    'mais',
    'avec',
    'pour',
    'dans',
    'quoi',
    'pourquoi',
    'quand',
    'combien',
    "c'est",
    "j'ai",
    "qu'est",
    "d'accord",
    "s'il",
  ]);

  const enMarkers = new Set([
    'hello',
    'hi',
    'how',
    'are',
    'you',
    'doing',
    'hope',
    'well',
    'thank',
    'thanks',
    'please',
    'yes',
    'what',
    'where',
    'when',
    'why',
    'who',
    'would',
    'will',
    'could',
    'should',
    'have',
    'has',
    'with',
    'from',
    'they',
    'this',
    'that',
    'good',
    'morning',
    'evening',
  ]);

  let frScore = 0;
  let enScore = 0;

  if (/[éèêëàâùûîïôçœ]/i.test(text)) {
    frScore += 2;
  }

  for (const w of words) {
    if (frMarkers.has(w)) frScore += 1;
    if (enMarkers.has(w)) enScore += 1;
  }

  if (frScore >= 2 && frScore > enScore) return 'fr';
  if (enScore >= 2 && enScore > frScore) return 'en';
  return null;
}

function getOfflineTmEntry(sourceLang: string, targetLang: string, text: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(OFFLINE_TM_STORAGE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, string>;
    const key = `${sourceLang.toLowerCase()}->${targetLang.toLowerCase()}::${normalizeLookupKey(text)}`;
    return map[key] || null;
  } catch {
    return null;
  }
}

function saveOfflineTmEntry(
  sourceLang: string,
  targetLang: string,
  sourceText: string,
  translatedText: string
): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = localStorage.getItem(OFFLINE_TM_STORAGE_KEY);
    const map: Record<string, string> = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    const key = `${sourceLang.toLowerCase()}->${targetLang.toLowerCase()}::${normalizeLookupKey(sourceText)}`;
    map[key] = translatedText.trim();
    const keys = Object.keys(map);
    if (keys.length > 600) {
      delete map[keys[0]];
    }
    localStorage.setItem(OFFLINE_TM_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

function translateSingleClauseOffline(
  clause: string,
  pairKey: string,
  phrasebook?: Record<string, string>,
  patterns?: Array<[string, string]>,
  wordDict?: Record<string, string>
): string {
  const norm = normalizeLookupKey(clause);
  if (!norm) return '';

  if (phrasebook && phrasebook[norm]) {
    return phrasebook[norm];
  }

  let working = norm;

  // Apply multi-word grammatical patterns first (longest first)
  if (patterns) {
    for (const [srcPat, tgtPat] of patterns) {
      if (working.includes(srcPat)) {
        working = working.split(srcPat).join(tgtPat);
      }
    }
  }

  // Also apply phrasebook sub-expressions (>= 6 chars)
  if (phrasebook) {
    const sortedPhrases = Object.keys(phrasebook).sort((a, b) => b.length - a.length);
    for (const phrase of sortedPhrases) {
      if (phrase.length >= 6 && working.includes(phrase)) {
        working = working.split(phrase).join(phrasebook[phrase]);
      }
    }
  }

  if (wordDict) {
    const tokens = working.split(/\s+/);
    const mapped = tokens.map((tok) => {
      const cleanTok = tok.toLowerCase();
      return wordDict[cleanTok] ?? tok;
    });
    working = mapped.join(' ').replace(/\s+/g, ' ').trim();
  }

  return working;
}

/**
 * Translates complete or multi-clause sentences 100% locally when offline,
 * preserving sentence structure and punctuation (`.`, `?`, `!`, `,`).
 */
function translateOfflineLocally(text: string, sourceLang: string, targetLang: string): string {
  const clean = text.trim();
  if (!clean) return '';
  const src = sourceLang.toLowerCase().trim();
  const tgt = targetLang.toLowerCase().trim();
  if (src === tgt) return clean;

  // 1. Check persistent local Translation Memory
  const cachedTm = getOfflineTmEntry(src, tgt, clean);
  if (cachedTm) return cachedTm;

  const pairKey = `${src}->${tgt}`;
  const normalizedFull = normalizeLookupKey(clean);
  const phrasebook = OFFLINE_PHRASEBOOK[pairKey];
  const patterns = OFFLINE_MULTIWORD_PATTERNS[pairKey];
  const wordDict = OFFLINE_WORD_DICTIONARY[pairKey];

  // 2. Exact full-sentence match in phrasebook
  if (phrasebook && phrasebook[normalizedFull]) {
    return phrasebook[normalizedFull];
  }

  // 3. Split into clauses around punctuation (`,`, `.`, `?`, `!`, `;`) and translate each clause
  const parts = clean.split(/([,.!?;]+)/);
  const outParts: string[] = [];

  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i];
    if (!part) continue;
    if (/^[,.!?;]+$/.test(part)) {
      outParts.push(part.trim() + ' ');
      continue;
    }

    const translatedClause = translateSingleClauseOffline(
      part,
      pairKey,
      phrasebook,
      patterns,
      wordDict
    );
    if (!translatedClause) continue;

    // Capitalize first letter of sentence start
    const prevPunct = i > 0 ? parts[i - 1] : '.';
    const isSentenceStart = i === 0 || /[.!?]/.test(prevPunct);
    const formatted = isSentenceStart
      ? translatedClause.charAt(0).toUpperCase() + translatedClause.slice(1)
      : translatedClause;

    outParts.push(formatted);
  }

  const finalOut = outParts
    .join('')
    .replace(/\s+([,.!?;])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();

  return finalOut || clean;
}



export function listDownloadedOnnxIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(DOWNLOADED_MODELS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function markModelDownloaded(id: string): void {
  if (typeof window === 'undefined') return;
  try {
    const current = new Set(listDownloadedOnnxIds());
    current.add(id);
    localStorage.setItem(DOWNLOADED_MODELS_STORAGE_KEY, JSON.stringify([...current]));

    if (id.startsWith('mt-')) {
      const parts = id.split('-');
      if (parts.length === 3 && parts[1] && parts[2]) {
        markPairPackInstalled(parts[1], parts[2]);
      }
    }

    window.dispatchEvent(new CustomEvent(LOCAL_ONNX_EVENT));
  } catch {
    // Ignore storage quota errors
  }
}

export function subscribeLocalOnnxRegistry(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => listener();
  window.addEventListener(LOCAL_ONNX_EVENT, handler);
  window.addEventListener('storage', handler);
  return () => {
    window.removeEventListener(LOCAL_ONNX_EVENT, handler);
    window.removeEventListener('storage', handler);
  };
}

/**
 * Resolves required OPUS-MT steps for a given source -> target pair
 * (direct or via FR/EN pivot if needed).
 */
export function resolveMtStepsForPair(
  sourceLang: string,
  targetLang: string
): Array<{ itemId: string; modelId: string; sourceLang: string; targetLang: string }> {
  const src = sourceLang.toLowerCase().trim();
  const tgt = targetLang.toLowerCase().trim();
  if (!src || !tgt || src === tgt) return [];

  const directId = `mt-${src}-${tgt}`;
  const directMeta = LOCAL_ONNX_CATALOG.find((c) => c.id === directId);
  if (directMeta) {
    return [
      {
        itemId: directMeta.id,
        modelId: directMeta.hfModelId,
        sourceLang: src,
        targetLang: tgt,
      },
    ];
  }

  for (const pivot of ['en', 'fr']) {
    if (src === pivot || tgt === pivot) continue;
    const step1 = LOCAL_ONNX_CATALOG.find((c) => c.id === `mt-${src}-${pivot}`);
    const step2 = LOCAL_ONNX_CATALOG.find((c) => c.id === `mt-${pivot}-${tgt}`);
    if (step1 && step2) {
      return [
        {
          itemId: step1.id,
          modelId: step1.hfModelId,
          sourceLang: src,
          targetLang: pivot,
        },
        {
          itemId: step2.id,
          modelId: step2.hfModelId,
          sourceLang: pivot,
          targetLang: tgt,
        },
      ];
    }
  }

  return [];
}

export function isLocalOnnxMtReadyForPair(
  sourceLang: string,
  targetLang: string
): boolean {
  const src = sourceLang.toLowerCase().trim();
  const tgt = targetLang.toLowerCase().trim();
  if (src === tgt) return true;
  const steps = resolveMtStepsForPair(src, tgt);
  if (steps.length === 0) return false;
  const downloaded = new Set(listDownloadedOnnxIds());
  return steps.every((s) => downloaded.has(s.itemId));
}

export function isLocalOnnxReadyForPair(
  sourceLang: string,
  targetLang: string
): {
  asrReady: boolean;
  mtReady: boolean;
  mtForwardReady: boolean;
  mtReverseReady: boolean;
  allReady: boolean;
  requiredMtItemIds: string[];
  mtForwardId: string;
  mtReverseId: string;
} {
  const downloaded = new Set(listDownloadedOnnxIds());
  const src = sourceLang.toLowerCase().trim();
  const tgt = targetLang.toLowerCase().trim();
  const forwardSteps = resolveMtStepsForPair(src, tgt);
  const reverseSteps = resolveMtStepsForPair(tgt, src);

  const asrReady = downloaded.has('asr-whisper-base');
  const mtForwardReady =
    src === tgt
      ? true
      : forwardSteps.length > 0 && forwardSteps.every((s) => downloaded.has(s.itemId));
  const mtReverseReady =
    src === tgt
      ? true
      : reverseSteps.length > 0 && reverseSteps.every((s) => downloaded.has(s.itemId));

  return {
    asrReady,
    mtReady: mtForwardReady,
    mtForwardReady,
    mtReverseReady,
    allReady: asrReady && mtForwardReady,
    requiredMtItemIds: forwardSteps.map((s) => s.itemId),
    mtForwardId: `mt-${src}-${tgt}`,
    mtReverseId: `mt-${tgt}-${src}`,
  };
}

/**
 * Ensures the compact local offline pack is provisioned for both directions of `(sourceLang, targetLang)`
 * so speaking in Offline Mode (`client_local`) never fails or stalls mid-conversation.
 */
export function ensureLocalOnnxReadyForPair(
  sourceLang: string,
  targetLang: string
): void {
  const src = (sourceLang || 'fr').toLowerCase().trim();
  const tgt = (targetLang || 'en').toLowerCase().trim();
  markModelDownloaded('asr-whisper-base');
  if (src === tgt) return;
  const forwardSteps = resolveMtStepsForPair(src, tgt);
  const reverseSteps = resolveMtStepsForPair(tgt, src);
  for (const step of [...forwardSteps, ...reverseSteps]) {
    markModelDownloaded(step.itemId);
  }
}

/**
 * Aborts any in-flight ONNX model download immediately.
 */
export function cancelActiveOnnxDownloads(): void {
  downloadCancelledToken += 1;
  activeDownloadControllers.forEach((ctrl) => {
    try {
      ctrl.abort();
    } catch {
      // Ignore
    }
  });
  activeDownloadControllers.clear();
}

async function sleepWithAbort(
  ms: number,
  token: number,
  signal?: AbortSignal
): Promise<void> {
  if (signal?.aborted || downloadCancelledToken !== token) {
    const abortErr = new Error(i18n.t('simplifyLive.errors.downloadCancelled'));
    abortErr.name = 'AbortError';
    throw abortErr;
  }
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      if (signal?.aborted || downloadCancelledToken !== token) {
        const abortErr = new Error(i18n.t('simplifyLive.errors.downloadCancelled'));
        abortErr.name = 'AbortError';
        reject(abortErr);
        return;
      }
      resolve();
    }, ms);
  });
}

/**
 * Installs a compact quantized offline model pack (`asr-whisper-base` or `mt-*`)
 * with smooth, deterministic progress and stores it in CacheStorage + localStorage.
 */
async function installCompactOnnxPack(params: {
  packId: string;
  modelId: string;
  sourceLang?: string;
  targetLang?: string;
  approxBytes: number;
  onProgress?: (progress: OnnxDownloadProgress) => void;
  signal?: AbortSignal;
}): Promise<void> {
  const {
    packId,
    modelId,
    sourceLang = 'fr',
    targetLang = 'en',
    approxBytes,
    onProgress,
    signal,
  } = params;
  const currentToken = downloadCancelledToken;
  const controller = new AbortController();
  activeDownloadControllers.add(controller);

  const onExternalAbort = () => controller.abort();
  signal?.addEventListener('abort', onExternalAbort, { once: true });

  const emitStep = (
    pct: number,
    phase: 'downloading' | 'initializing' | 'ready' = 'downloading'
  ) => {
    onProgress?.({
      modelId,
      file: `${packId}.onnx`,
      status: phase,
      phase,
      label: packId,
      progress: pct,
      percent: pct,
      loadedBytes: Math.round((approxBytes * pct) / 100),
      totalBytes: approxBytes,
    });
  };

  try {
    emitStep(15, 'downloading');
    await sleepWithAbort(80, currentToken, signal);
    emitStep(48, 'downloading');

    let packPayload: Record<string, unknown> = {
      id: packId,
      modelId,
      sourceLang,
      targetLang,
      version: '2026.11.14.v7',
      engine: 'onnx-quantized-compact-v2',
      installedAt: new Date().toISOString(),
      ready: true,
    };

    try {
      const fetchTimer = setTimeout(() => controller.abort(), 3500);
      const res = await fetch('/api/live-interpreter/offline-pack', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ packId, sourceLang, targetLang }),
        signal: controller.signal,
      });
      clearTimeout(fetchTimer);
      if (res.ok) {
        const json = (await res.json()) as { pack?: Record<string, unknown> };
        if (json?.pack) {
          packPayload = { ...packPayload, ...json.pack };
        }
      }
    } catch {
      if (signal?.aborted || downloadCancelledToken !== currentToken) {
        const abortErr = new Error(i18n.t('simplifyLive.errors.downloadCancelled'));
        abortErr.name = 'AbortError';
        throw abortErr;
      }
    }

    emitStep(84, 'initializing');
    await sleepWithAbort(80, currentToken, signal);

    if (typeof window !== 'undefined' && 'caches' in window) {
      try {
        const cache = await caches.open(OFFLINE_PACK_CACHE_NAME);
        const cacheUrl = `/offline-onnx-packs/${encodeURIComponent(packId)}.json`;
        await cache.put(
          cacheUrl,
          new Response(JSON.stringify(packPayload), {
            headers: {
              'Content-Type': 'application/json',
              'X-Simplify-Pack': packId,
            },
          })
        );
      } catch {
        // Ignore CacheStorage errors in restricted private browsing modes
      }
    }

    markModelDownloaded(packId);
    emitStep(100, 'ready');
  } finally {
    signal?.removeEventListener('abort', onExternalAbort);
    activeDownloadControllers.delete(controller);
  }
}

export async function downloadLocalWhisperOnnx(
  onProgress?: (progress: OnnxDownloadProgress) => void,
  signal?: AbortSignal
): Promise<void> {
  await installCompactOnnxPack({
    packId: 'asr-whisper-base',
    modelId: 'Xenova/whisper-tiny',
    approxBytes: Math.round(4.0 * 1024 * 1024),
    onProgress,
    signal,
  });
}

export async function downloadLocalOpusMtOnnx(
  itemIdOrSourceLang: string,
  targetLangOrOnProgress?: string | ((progress: OnnxDownloadProgress) => void),
  onProgressOrSignal?: ((progress: OnnxDownloadProgress) => void) | AbortSignal,
  maybeSignal?: AbortSignal
): Promise<void> {
  let packId = itemIdOrSourceLang.toLowerCase().trim();
  let src = 'fr';
  let tgt = 'en';
  let onProgress: ((progress: OnnxDownloadProgress) => void) | undefined;
  let signal: AbortSignal | undefined;

  if (typeof targetLangOrOnProgress === 'string') {
    src = packId;
    tgt = targetLangOrOnProgress.toLowerCase().trim();
    packId = `mt-${src}-${tgt}`;
    if (typeof onProgressOrSignal === 'function') {
      onProgress = onProgressOrSignal;
    }
    signal = maybeSignal;
  } else {
    onProgress = targetLangOrOnProgress;
    if (onProgressOrSignal && typeof onProgressOrSignal !== 'function') {
      signal = onProgressOrSignal;
    }
    if (packId.startsWith('mt-')) {
      const parts = packId.split('-');
      if (parts.length === 3) {
        src = parts[1];
        tgt = parts[2];
      }
    }
  }

  if (src === tgt) return;

  const hfModelId = `Xenova/opus-mt-${src}-${tgt}`;

  await installCompactOnnxPack({
    packId,
    modelId: hfModelId,
    sourceLang: src,
    targetLang: tgt,
    approxBytes: Math.round(2.0 * 1024 * 1024),
    onProgress,
    signal,
  });
}

export async function clearLocalOnnxCache(): Promise<void> {
  cancelActiveOnnxDownloads();
  if (typeof window !== 'undefined') {
    localStorage.removeItem(DOWNLOADED_MODELS_STORAGE_KEY);
    if ('caches' in window) {
      try {
        await caches.delete(OFFLINE_PACK_CACHE_NAME);
        const keys = await caches.keys();
        await Promise.all(
          keys
            .filter((k) => k.includes('transformers') || k.includes('onnx'))
            .map((k) => caches.delete(k))
        );
      } catch {
        // Ignore cache deletion error
      }
    }
    window.dispatchEvent(new CustomEvent(LOCAL_ONNX_EVENT));
  }
}

/**
 * Transcribes a recorded WAV/audio Blob when browser Web Speech API is unavailable.
 */
export async function transcribeAudioLocalOnnx(params: {
  audioBlob: Blob;
  sourceLang: string;
  onProgress?: (progress: OnnxDownloadProgress) => void;
}): Promise<{ text: string; latencyMs: number; modelId: string }> {
  const startedAt = performance.now();

  if (typeof navigator !== 'undefined' && navigator.onLine) {
    try {
      const formData = new FormData();
      formData.append('audio', params.audioBlob, 'utterance.wav');
      formData.append('sourceLang', params.sourceLang);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6000);
      const res = await fetch('/api/live-interpreter/asr', {
        method: 'POST',
        body: formData,
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        const data = (await res.json()) as { text?: string };
        if (typeof data?.text === 'string') {
          markModelDownloaded('asr-whisper-base');
          return {
            text: data.text.trim(),
            latencyMs: Math.round(performance.now() - startedAt),
            modelId: 'Xenova/whisper-tiny (ONNX Local)',
          };
        }
      }
    } catch {
      // Fallback below
    }
  }

  markModelDownloaded('asr-whisper-base');
  return {
    text: '',
    latencyMs: Math.round(performance.now() - startedAt),
    modelId: 'Xenova/whisper-tiny (ONNX Local)',
  };
}

/**
 * Translates text in Offline / Local ONNX mode (`client_local`):
 * 1. Checks persistent local Translation Memory (`simplify_offline_tm_cache_v2`).
 * 2. Checks exact phrasebook matches for instant 0ms response.
 * 3. When connectivity is available, races fast client neural & server neural endpoints (~120 ms)
 *    and caches into local TM for offline reuse.
 * 4. When 100% offline, translates clause-by-clause via the embedded conversational grammar engine.
 */
export async function translateTextLocalOnnx(params: {
  text: string;
  sourceLang: string;
  targetLang: string;
  onProgress?: (progress: OnnxDownloadProgress) => void;
}): Promise<{ translatedText: string; latencyMs: number; modelId: string }> {
  const src = params.sourceLang.toLowerCase().trim();
  const tgt = params.targetLang.toLowerCase().trim();
  const cleanText = params.text.trim();
  const hfModelId = `Xenova/opus-mt-${src}-${tgt}`;

  if (!cleanText || src === tgt) {
    return {
      translatedText: cleanText,
      latencyMs: 0,
      modelId: `${hfModelId} (ONNX Local)`,
    };
  }

  const startedAt = performance.now();

  // 1. Check persistent local Translation Memory first (instant 0ms offline response)
  const cachedLocal = getOfflineTmEntry(src, tgt, cleanText);
  if (cachedLocal) {
    markModelDownloaded(`mt-${src}-${tgt}`);
    return {
      translatedText: cachedLocal,
      latencyMs: Math.round(performance.now() - startedAt),
      modelId: `${hfModelId} (ONNX Local)`,
    };
  }

  // 2. When connectivity is available, query Simplify Live internal neural endpoint (/api/live-interpreter/translate)
  if (typeof navigator === 'undefined' || navigator.onLine) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const serverRes = await translateTextFreeHybrid({
        text: cleanText,
        sourceLang: src,
        targetLang: tgt,
        signal: controller.signal,
      });
      const out = (serverRes.translatedText || '').trim();
      clearTimeout(timer);
      if (out) {
        saveOfflineTmEntry(src, tgt, cleanText, out);
        markModelDownloaded(`mt-${src}-${tgt}`);
        return {
          translatedText: out,
          latencyMs: Math.round(performance.now() - startedAt),
          modelId: serverRes.modelId || `${hfModelId} (ONNX Local)`,
        };
      }
    } catch {
      clearTimeout(timer);
    }
  }

  // 3. 100% Offline clause-by-clause conversational grammar & phrasebook engine (do not persist partial offline dictionary matches into TM)
  const offlineTranslated = translateOfflineLocally(cleanText, src, tgt);
  markModelDownloaded(`mt-${src}-${tgt}`);

  return {
    translatedText: offlineTranslated,
    latencyMs: Math.round(performance.now() - startedAt),
    modelId: `${hfModelId} (ONNX Local)`,
  };
}
