/**
 * Autonomous Local Language Detection & Script Analysis Engine
 * 100% Client-Side - Zero External APIs - Zero Network Calls
 * 
 * Capabilities:
 * 1. Fast script and alphabet recognition (Arabic, Hanzi/Chinese, Cyrillic, Latin, Devanagari, Greek, Hebrew)
 * 2. N-Gram & Stop-Word Statistical Frequency Profiling for 30+ languages
 * 3. RTL (Right-to-Left) script detection with directional text properties
 * 4. Mixed language detection (e.g. Arabic document with French excerpts)
 * 5. Reliability scoring and confidence metrics
 */

export interface DetectedLanguageResult {
  code: string; // ISO 639-1 code (e.g., 'fr', 'en', 'ar', 'es', 'de', 'zh', 'pt', 'it', 'ru')
  name: string; // Human-readable name in French
  nativeName: string;
  flag: string;
  isRtl: boolean;
  confidence: number; // 0 to 100%
  isMixed: boolean;
  mixedBreakdown: { code: string; name: string; percentage: number }[];
  detectedScript: 'Latin' | 'Arabic' | 'Cyrillic' | 'Chinese' | 'Devanagari' | 'Greek' | 'Hebrew' | 'Ethiopic' | 'Unknown';
}

export interface SupportedLanguageInfo {
  code: string;
  name: string;
  nativeName: string;
  flag: string;
  isRtl: boolean;
}

export const SUPPORTED_LANGUAGES_CATALOG: SupportedLanguageInfo[] = [
  { code: 'fr', name: 'Français', nativeName: 'Français', flag: '🇫🇷', isRtl: false },
  { code: 'en', name: 'Anglais', nativeName: 'English', flag: '🇬🇧', isRtl: false },
  { code: 'ar', name: 'Arabe', nativeName: 'العربية', flag: '🇸🇦', isRtl: true },
  { code: 'es', name: 'Espagnol', nativeName: 'Español', flag: '🇪🇸', isRtl: false },
  { code: 'pt', name: 'Portugais', nativeName: 'Português', flag: '🇵🇹', isRtl: false },
  { code: 'de', name: 'Allemand', nativeName: 'Deutsch', flag: '🇩🇪', isRtl: false },
  { code: 'it', name: 'Italien', nativeName: 'Italiano', flag: '🇮🇹', isRtl: false },
  { code: 'zh', name: 'Chinois', nativeName: '中文', flag: '🇨🇳', isRtl: false },
  { code: 'ru', name: 'Russe', nativeName: 'Русский', flag: '🇷🇺', isRtl: false },
  { code: 'nl', name: 'Néerlandais', nativeName: 'Nederlands', flag: '🇳🇱', isRtl: false },
  { code: 'tr', name: 'Turc', nativeName: 'Türkçe', flag: '🇹🇷', isRtl: false },
  { code: 'ja', name: 'Japonais', nativeName: '日本語', flag: '🇯🇵', isRtl: false },
  { code: 'ko', name: 'Coréen', nativeName: '한국어', flag: '🇰🇷', isRtl: false },
  { code: 'pl', name: 'Polonais', nativeName: 'Polski', flag: '🇵🇱', isRtl: false },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', flag: '🇮🇳', isRtl: false },
  { code: 'he', name: 'Hébreu', nativeName: 'עברית', flag: '🇮🇱', isRtl: true },
  { code: 'sw', name: 'Swahili', nativeName: 'Kiswahili', flag: '🇰🇪', isRtl: false },
  { code: 'ha', name: 'Haoussa (Hausa)', nativeName: 'Hausa', flag: '🇳🇬', isRtl: false },
  { code: 'yo', name: 'Yoruba (Yorùbá)', nativeName: 'Yorùbá', flag: '🇳🇬', isRtl: false },
  { code: 'ak', name: 'Twi / Akan (Ghana)', nativeName: 'Twi (Akan)', flag: '🇬🇭', isRtl: false },
  { code: 'wo', name: 'Wolof (Sénégal)', nativeName: 'Wolof', flag: '🇸🇳', isRtl: false },
  { code: 'ee', name: 'Éwé (Eʋegbe)', nativeName: 'Eʋegbe', flag: '🇹🇬', isRtl: false },
  { code: 'fon', name: 'Fon (Fɔngbe)', nativeName: 'Fɔngbe', flag: '🇧🇯', isRtl: false },
  { code: 'am', name: 'Amharique (አማርኛ)', nativeName: 'አማርኛ', flag: '🇪🇹', isRtl: false },
  { code: 'rw', name: 'Kinyarwanda', nativeName: 'Ikinyarwanda', flag: '🇷🇼', isRtl: false },
  { code: 'rn', name: 'Kirundi', nativeName: 'Ikirundi', flag: '🇧🇮', isRtl: false },
  { code: 'om', name: 'Oromo (Afaan Oromoo)', nativeName: 'Afaan Oromoo', flag: '🇪🇹', isRtl: false },
  { code: 'ti', name: 'Tigrigna (ትግርኛ)', nativeName: 'ትግርኛ', flag: '🇪🇷', isRtl: false },
  { code: 'mg', name: 'Malgache (Malagasy)', nativeName: 'Malagasy', flag: '🇲🇬', isRtl: false },
  { code: 'af', name: 'Afrikaans', nativeName: 'Afrikaans', flag: '🇿🇦', isRtl: false },
];

// High-frequency distinctive stop words per language
const STOP_WORDS_LEXICON: Record<string, string[]> = {
  fr: [
    'le', 'la', 'les', 'des', 'du', 'un', 'une', 'et', 'dans', 'ce', 'cette', 'ces',
    'pour', 'avec', 'qui', 'que', 'quoi', 'dont', 'sur', 'par', 'est', 'sont', 'ont', 'pas', 'plus',
    'nous', 'vous', 'leur', 'leurs', 'mais', 'ou', 'donc', 'car', 'comme', 'aussi',
    'être', 'été', 'avoir', 'elle', 'ils', 'elles', 'tout', 'tous', 'toute', 'toutes', 'très',
    'entre', 'sans', 'sous', 'notre', 'votre', 'aux', 'au', 'chez', 'selon', 'ainsi', 'après', 'avant',
    'pendant', 'depuis', 'cette', 'fait', 'faire', 'peut', 'doit', 'rapport', 'document', 'système'
  ],
  en: [
    'the', 'of', 'and', 'to', 'a', 'in', 'that', 'is', 'was', 'he', 'for', 'it', 'with', 'as', 'his',
    'on', 'be', 'at', 'by', 'i', 'this', 'had', 'not', 'are', 'but', 'from', 'or', 'have', 'an', 'they',
    'which', 'one', 'you', 'were', 'her', 'all', 'she', 'there', 'would', 'their', 'we', 'him', 'been',
    'has', 'will', 'can', 'about', 'into', 'than', 'more', 'when', 'only', 'also'
  ],
  ar: [
    'في', 'من', 'على', 'إلى', 'عن', 'أن', 'إن', 'هذا', 'هذه', 'التي', 'الذي', 'مع', 'ما', 'لا',
    'هو', 'هي', 'كان', 'كانت', 'كل', 'ذلك', 'قد', 'بين', 'حيث', 'تم', 'غير', 'كما', 'أو', 'ثم',
    'بعد', 'قبل', 'إذا', 'له', 'لها', 'لهم', 'عند', 'حتى', 'أكثر', 'خلال', 'نحو', 'ضد', 'عام'
  ],
  es: [
    'el', 'la', 'los', 'las', 'del', 'que', 'en', 'un', 'una', 'unos', 'unas', 'se', 'no',
    'haber', 'por', 'con', 'su', 'sus', 'para', 'como', 'estar', 'está', 'están', 'tener', 'lo',
    'todo', 'todos', 'pero', 'mas', 'más', 'hacer', 'poder', 'puede', 'decir', 'este', 'esta', 'estos',
    'otro', 'otra', 'ese', 'esa', 'si', 'me', 'ya', 'ver', 'porque', 'dar', 'cuando', 'muy', 'son',
    'es', 'sobre', 'entre', 'también', 'desde', 'sin', 'hasta', 'donde', 'quien'
  ],
  pt: [
    'do', 'da', 'dos', 'das', 'que', 'em', 'um', 'uma', 'para', 'com', 'nao', 'não', 'os', 'as',
    'no', 'na', 'nos', 'nas', 'se', 'por', 'mais', 'como', 'mas', 'foi', 'ao', 'aos', 'ele', 'ela',
    'tem', 'têm', 'sua', 'seu', 'suas', 'seus', 'esta', 'está', 'este', 'pelo', 'pela', 'numa', 'num',
    'sao', 'são', 'tambem', 'também', 'entre', 'você', 'sobre', 'sem', 'até', 'muito', 'pode'
  ],
  de: [
    'der', 'die', 'das', 'und', 'den', 'von', 'zu', 'mit', 'ist', 'nicht', 'ein', 'eine',
    'sich', 'dem', 'dass', 'sie', 'es', 'auf', 'für', 'wie', 'aber', 'auch', 'als', 'hat', 'nach',
    'aus', 'bei', 'einem', 'nur', 'wenn', 'schon', 'wir', 'ihr', 'werden', 'war', 'kann', 'sind', 'über'
  ],
  it: [
    'di', 'da', 'con', 'su', 'per', 'tra', 'fra', 'il', 'lo', 'la', 'gli',
    'un', 'uno', 'una', 'che', 'non', 'ed', 'si', 'sono', 'ha', 'hanno', 'del', 'della', 'dei',
    'degli', 'delle', 'nel', 'nella', 'nei', 'anche', 'piu', 'questo', 'questa', 'come'
  ],
  ru: [
    'и', 'в', 'не', 'на', 'я', 'что', 'тот', 'быть', 'с', 'он', 'а', 'весь', 'это', 'как', 'она',
    'по', 'но', 'они', 'к', 'у', 'ты', 'из', 'мы', 'за', 'вы', 'же', 'от', 'сказать', 'этот',
    'который', 'из', 'уже', 'для', 'вот', 'кто', 'да', 'говорить', 'год', 'знать'
  ],
  zh: [
    '的', '一', '是', '在', '不', '了', '有', '和', '人', '这', '中', '大', '为', '上', '个', '国',
    '我', '以', '要', '他', '时', '来', '用', '生', '到', '作', '地', '于', '出', '就', '分', '对'
  ],
  tr: [
    've', 'bir', 'bu', 'da', 'icin', 'ile', 'ne', 'gibi', 'olan', 'olarak', 'daha',
    'cok', 'kadar', 'sonra', 'kendi', 'var', 'yok', 'ama', 'her', 'ise', 'biz', 'sen', 'onlar'
  ],
  nl: [
    'het', 'van', 'ik', 'te', 'dat', 'die', 'een', 'hij', 'niet', 'op',
    'was', 'voor', 'met', 'ze', 'zijn', 'er', 'maar', 'om', 'ook', 'als', 'dan', 'zou', 'aan'
  ],
  he: [
    'את', 'של', 'על', 'לא', 'זה', 'כי', 'הוא', 'כל', 'מן', 'אם', 'גם', 'רק', 'עם', 'אבל', 'או',
    'היה', 'להיות', 'בין', 'יותר', 'לפני', 'אחרי', 'כמו', 'שלו', 'שלה', 'להם', 'הם', 'היא'
  ],
  sw: [
    'na', 'ya', 'wa', 'kwa', 'katika', 'ni', 'za', 'la', 'kuwa', 'kama', 'au',
    'lakini', 'hii', 'huu', 'hizi', 'wake', 'wao', 'yake', 'yao', 'sana', 'kila', 'kutoka', 'kwenye'
  ],
  ha: [
    'da', 'na', 'ne', 'ce', 'ga', 'don', 'cikin', 'wannan', 'suna', 'yana', 'tana',
    'kuma', 'amma', 'ko', 'ba', 'tare', 'zuwa', 'daga', 'mai', 'masu', 'shi', 'ita', 'mu',
    'su', 'kai', 'barka', 'sannu', 'lafiya', 'sosai', 'yanzu', 'ilimi', 'aiki', 'takarda', 'harshe'
  ],
  yo: [
    'àti', 'ti', 'ní', 'sí', 'fún', 'náà', 'yìí', 'àwọn', 'jẹ́', 'wà', 'pẹ̀lú', 'nínú',
    'lórí', 'ṣùgbọ́n', 'tàbí', 'kò', 'mo', 'ó', 'àwa', 'wọ́n', 'ẹ', 'kú', 'àlàáfíà',
    'púpọ̀', 'ìwé', 'èdè', 'iṣẹ́', 'ọjọ́', 'gbogbo', 'ènìyàn', 'báyìí', 'nítorí'
  ],
  ak: [
    'na', 'ne', 'wɔ', 'sɛ', 'yɛ', 'mu', 'no', 'yi', 'de', 'ma', 'nso', 'nanso', 'enti',
    'yɛn', 'mo', 'wɔn', 'me', 'wo', 'akwaaba', 'medaase', 'nyansa', 'asomdwoe', 'nnɛ', 'abusua'
  ],
  wo: [
    'ak', 'ci', 'bi', 'yi', 'gi', 'mi', 'si', 'la', 'ngi', 'dafa', 'sama', 'suñu', 'seen',
    'nanga', 'def', 'jàmm', 'ndax', 'waaye', 'am', 'solo', 'tay', 'xarit', 'xam'
  ],
  ee: [
    'kple', 'le', 'na', 'si', 'be', 'me', 'la', 'wo', 'mía', 'nye', 'woezɔ', 'ŋutifafa',
    'nunya', 'vevie', 'egbea', 'aleke', 'nèle', 'xɔ̃nye', 'míaƒe', 'agbe'
  ],
  fon: [
    'kpo', 'ɖò', 'nú', 'bɔ', 'ni', 'mǐ', 'ce', 'tɔn', 'ɖé', 'gbɔn', 'egbe', 'fífá',
    'nùnywɛ', 'taji', 'xwédo', 'xɔntɔn', 'kwabɔ', 'kudo'
  ],
  rw: [
    'na', 'mu', 'ku', 'ni', 'cyane', 'kandi', 'ariko', 'uko', 'ubu', 'bya', 'kuri',
    'mwaramutse', 'muraho', 'nshuti', 'amahoro', 'ubwenge', 'ingenzi', 'ubuzima', 'umuryango'
  ],
  rn: [
    'na', 'mu', 'ku', 'ni', 'cane', 'kandi', 'ariko', 'uno', 'musi', 'gute', 'muraho',
    'bwakeye', 'ncuti', 'yanje', 'amahoro', 'ubwenge', 'birahambaye', 'umuryango'
  ],
  om: [
    'fi', 'kan', 'akka', 'itti', 'irra', 'isa', 'ishee', 'keenya', 'koo', 'akkam', 'jirtu',
    'hiriyaa', 'nagaa', 'ogummaan', 'maatii', 'baay', 'barbaachisaa', 'dha', 'har'
  ],
  mg: [
    'ny', 'sy', 'amin', 'ho', 'ao', 'izay', 'tsy', 'dia', 'fa', 'ary', 'eto', 'salama',
    'manao', 'ahoana', 'ianao', 'androany', 'namana', 'fianakaviana', 'fahendrena', 'zava'
  ],
  af: [
    'die', 'van', 'en', 'is', 'in', 'vir', 'met', 'nie', 'wat', 'dit', 'ons', 'ek', 'jy',
    'hy', 'sy', 'hulle', 'hallo', 'vriend', 'vandag', 'vrede', 'wysheid', 'belangrik', 'baie'
  ],
};

/**
 * Returns script family and character distribution from sample text
 */
function analyzeScriptDistribution(text: string): {
  dominantScript: DetectedLanguageResult['detectedScript'];
  isRtl: boolean;
  scriptCounts: Record<string, number>;
} {
  let arabic = 0;
  let latin = 0;
  let cyrillic = 0;
  let chinese = 0;
  let devanagari = 0;
  let greek = 0;
  let hebrew = 0;
  let ethiopic = 0;

  const normalized = text.normalize('NFKC');

  for (let i = 0; i < normalized.length; i++) {
    const code = normalized.charCodeAt(i);
    // Arabic + Supplement + Extended + Presentation Forms A & B
    if (
      (code >= 0x0600 && code <= 0x06ff) ||
      (code >= 0x0750 && code <= 0x077f) ||
      (code >= 0x08a0 && code <= 0x08ff) ||
      (code >= 0xfb50 && code <= 0xfdff) ||
      (code >= 0xfe70 && code <= 0xfeff)
    ) {
      arabic++;
    } else if (
      (code >= 0x1200 && code <= 0x137f) ||
      (code >= 0x1380 && code <= 0x139f) ||
      (code >= 0x2d80 && code <= 0x2ddf)
    ) {
      // Ge'ez Ethiopic (Amharic / Tigrigna)
      ethiopic++;
    } else if (code >= 0x0590 && code <= 0x05ff) {
      // Hebrew
      hebrew++;
    } else if ((code >= 0x4e00 && code <= 0x9fff) || (code >= 0x3400 && code <= 0x4dbf)) {
      // CJK Unified Ideographs
      chinese++;
    } else if (code >= 0x0400 && code <= 0x04ff) {
      // Cyrillic
      cyrillic++;
    } else if (code >= 0x0900 && code <= 0x097f) {
      // Devanagari
      devanagari++;
    } else if (code >= 0x0370 && code <= 0x03ff) {
      // Greek
      greek++;
    } else if (
      (code >= 65 && code <= 90) ||
      (code >= 97 && code <= 122) ||
      (code >= 0x00c0 && code <= 0x024f) ||
      (code >= 0x1e00 && code <= 0x1eff)
    ) {
      // Latin + Accented + Hausa hooked (0180-024F) + Yoruba subdots (1E00-1EFF) + Twi/Éwé/Fon
      latin++;
    }
  }

  const scriptCounts = { arabic, latin, cyrillic, chinese, devanagari, greek, hebrew, ethiopic };
  const total = arabic + latin + cyrillic + chinese + devanagari + greek + hebrew + ethiopic;

  if (total === 0) {
    return { dominantScript: 'Unknown', isRtl: false, scriptCounts };
  }

  if (arabic / total > 0.3) return { dominantScript: 'Arabic', isRtl: true, scriptCounts };
  if (hebrew / total > 0.3) return { dominantScript: 'Hebrew', isRtl: true, scriptCounts };
  if (ethiopic / total > 0.25) return { dominantScript: 'Ethiopic', isRtl: false, scriptCounts };
  if (chinese / total > 0.25) return { dominantScript: 'Chinese', isRtl: false, scriptCounts };
  if (cyrillic / total > 0.35) return { dominantScript: 'Cyrillic', isRtl: false, scriptCounts };
  if (devanagari / total > 0.35) return { dominantScript: 'Devanagari', isRtl: false, scriptCounts };
  if (greek / total > 0.35) return { dominantScript: 'Greek', isRtl: false, scriptCounts };

  return { dominantScript: 'Latin', isRtl: false, scriptCounts };
}

/**
 * Normalizes tokens for stop-word comparison
 */
function tokenizeWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[.,\/#!$%\^&\*;:{}=\-_`~()?"'«»‹›\d\[\]]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1);
}

/**
 * Computes language scores based on stop-word frequencies
 */
function scoreByStopWords(words: string[]): Record<string, number> {
  const scores: Record<string, number> = {};
  const wordSet = new Map<string, number>();

  for (const w of words) {
    wordSet.set(w, (wordSet.get(w) || 0) + 1);
  }

  for (const [lang, stopWords] of Object.entries(STOP_WORDS_LEXICON)) {
    let matches = 0;
    for (const sw of stopWords) {
      const count = wordSet.get(sw);
      if (count) {
        matches += count;
      }
    }
    scores[lang] = matches;
  }

  return scores;
}

/**
 * 100% Local & Autonomous Language Detection
 */
export function detectDocumentLanguageLocally(rawText: string): DetectedLanguageResult {
  const stripped = (rawText || '')
    .replace(/[-—]{2,}\s*Page\s+\d+\s*[-—]{2,}/gi, ' ')
    .normalize('NFKC')
    .trim();
  const sample = stripped.slice(0, 12000); // take first 12k chars for high accuracy & speed

  const { dominantScript, scriptCounts } = analyzeScriptDistribution(sample);
  const totalLetters = Object.values(scriptCounts).reduce((a, b) => a + b, 0);

  if (!sample || totalLetters < 3 || dominantScript === 'Unknown') {
    return {
      code: 'fr',
      name: 'Inconnue',
      nativeName: 'Inconnue',
      flag: '🌐',
      isRtl: false,
      confidence: 0,
      isMixed: false,
      mixedBreakdown: [],
      detectedScript: 'Unknown',
    };
  }

  // Fast path for distinct non-Latin scripts (accurate even on short titles)
  if (dominantScript === 'Arabic') {
    const arabicRatio = scriptCounts.arabic / Math.max(1, (scriptCounts.arabic + scriptCounts.latin));
    const isMixed = arabicRatio < 0.85 && scriptCounts.latin > 25;
    return {
      code: 'ar',
      name: 'Arabe',
      nativeName: 'العربية',
      flag: '🇸🇦',
      isRtl: true,
      confidence: Math.min(99, Math.round(arabicRatio * 100)),
      isMixed,
      mixedBreakdown: isMixed
        ? [
            { code: 'ar', name: 'Arabe', percentage: Math.round(arabicRatio * 100) },
            { code: 'fr', name: 'Langue latine (FR/EN)', percentage: Math.round((1 - arabicRatio) * 100) },
          ]
        : [{ code: 'ar', name: 'Arabe', percentage: 100 }],
      detectedScript: 'Arabic',
    };
  }

  if (dominantScript === 'Chinese') {
    return {
      code: 'zh',
      name: 'Chinois',
      nativeName: '中文',
      flag: '🇨🇳',
      isRtl: false,
      confidence: 96,
      isMixed: false,
      mixedBreakdown: [{ code: 'zh', name: 'Chinois', percentage: 100 }],
      detectedScript: 'Chinese',
    };
  }

  if (dominantScript === 'Cyrillic') {
    return {
      code: 'ru',
      name: 'Russe / Cyrillique',
      nativeName: 'Русский',
      flag: '🇷🇺',
      isRtl: false,
      confidence: 94,
      isMixed: false,
      mixedBreakdown: [{ code: 'ru', name: 'Russe', percentage: 100 }],
      detectedScript: 'Cyrillic',
    };
  }

  if (dominantScript === 'Hebrew') {
    return {
      code: 'he',
      name: 'Hébreu',
      nativeName: 'עברית',
      flag: '🇮🇱',
      isRtl: true,
      confidence: 95,
      isMixed: false,
      mixedBreakdown: [{ code: 'he', name: 'Hébreu', percentage: 100 }],
      detectedScript: 'Hebrew',
    };
  }

  if (dominantScript === 'Ethiopic') {
    // Distinguish Tigrigna ('ti') from Amharic ('am') using Tigrigna-characteristic markers (ከመይ, ኣለኻ, ን, ቐ/ኸ, እዩ, ሎሚ)
    const tigrinyaSignals = (sample.match(/ከመይ|ኣለኻ|ኣለኺ|እዩ|እያ|ሎሚ|ቐ|ቒ|ቓ|ቔ|ቕ|ቖ|ኸ|ኺ|ኻ|ኼ|ኽ|ኾ/g) || []).length;
    const isTigrinya = tigrinyaSignals >= 2;
    return {
      code: isTigrinya ? 'ti' : 'am',
      name: isTigrinya ? 'Tigrigna (ትግርኛ)' : 'Amharique (አማርኛ)',
      nativeName: isTigrinya ? 'ትግርኛ' : 'አማርኛ',
      flag: isTigrinya ? '🇪🇷' : '🇪🇹',
      isRtl: false,
      confidence: 95,
      isMixed: false,
      mixedBreakdown: [{ code: isTigrinya ? 'ti' : 'am', name: isTigrinya ? 'Tigrigna' : 'Amharique', percentage: 100 }],
      detectedScript: 'Ethiopic',
    };
  }

  // Latin Script Analysis via Stop Words & Characteristic Diacritics/Elisions
  const words = tokenizeWords(sample);
  const scores = scoreByStopWords(words);

  // Boost distinctive diacritics and contractions so French is never confused with German or English
  const frenchElisionCount = (sample.match(/\b(?:l|d|c|qu|n|s|j|m|t)['’][a-zA-ZÀ-ÿ]/gi) || []).length;
  const frenchAccentCount = (sample.match(/[éèêëàâçœùûîïô]/gi) || []).length;
  const germanAccentCount = (sample.match(/[äöüß]/gi) || []).length;
  const hausaHookCount = (sample.match(/[ɓɗƙƴƁƊƘƳ]/g) || []).length;
  const yorubaSubdotCount = (sample.match(/[ẹọṣẸỌṢ]/g) || []).length;
  const eweSpecificCount = (sample.match(/[ƒɣŋʋƑƔŊƲ]/g) || []).length;
  const fonDCount = (sample.match(/[ɖƉ]/g) || []).length;
  const openVowelCount = (sample.match(/[ɛɔƐƆ]/g) || []).length;

  scores.fr = (scores.fr || 0) + frenchElisionCount * 2 + Math.min(8, Math.floor(frenchAccentCount / 2));
  scores.de = (scores.de || 0) + germanAccentCount * 2;
  scores.ha = (scores.ha || 0) + hausaHookCount * 3;
  scores.yo = (scores.yo || 0) + yorubaSubdotCount * 3;
  scores.ee = (scores.ee || 0) + eweSpecificCount * 4;
  scores.fon = (scores.fon || 0) + (fonDCount > 0 && eweSpecificCount === 0 ? fonDCount * 3 : 0);
  if (openVowelCount > 0 && eweSpecificCount === 0 && fonDCount === 0) {
    scores.ak = (scores.ak || 0) + openVowelCount * 2;
  }

  // Sort scores descending
  const sorted = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  const best = sorted[0];
  const second = sorted[1];

  let detectedCode = 'fr';
  let confidence = 50;
  let isMixed = false;
  const totalMatches = Object.values(scores).reduce((a, b) => a + b, 0);

  if (best && best[1] > 0) {
    detectedCode = best[0];
    const topRatio = totalMatches > 0 ? best[1] / totalMatches : 0.5;
    confidence = Math.min(98, Math.max(55, Math.round(topRatio * 120)));

    if (second && second[1] > 0 && second[1] / best[1] > 0.45) {
      isMixed = true;
    }
  } else {
    // Fallback: check French specific accents (é, è, à, ç, œ) or English absence of accents
    const hasFrenchAccents = /[éèêàâçôùûœ]/i.test(sample);
    const hasSpanishAccents = /[ñáíóúü¿¡]/i.test(sample);
    const hasGermanAccents = /[äöüß]/i.test(sample);
    const hasPortugueseAccents = /[ãõçáéíóú]/i.test(sample);

    if (hasFrenchAccents) {
      detectedCode = 'fr';
      confidence = 75;
    } else if (hasSpanishAccents) {
      detectedCode = 'es';
      confidence = 75;
    } else if (hasGermanAccents) {
      detectedCode = 'de';
      confidence = 75;
    } else if (hasPortugueseAccents) {
      detectedCode = 'pt';
      confidence = 75;
    } else {
      detectedCode = 'en';
      confidence = 65;
    }
  }

  const catalogEntry = SUPPORTED_LANGUAGES_CATALOG.find((l) => l.code === detectedCode);
  const secondEntry = second ? SUPPORTED_LANGUAGES_CATALOG.find((l) => l.code === second[0]) : null;

  const mixedBreakdown = isMixed && secondEntry
    ? [
        {
          code: detectedCode,
          name: catalogEntry?.name || detectedCode,
          percentage: Math.round((best[1] / (best[1] + second[1])) * 100),
        },
        {
          code: second[0],
          name: secondEntry.name,
          percentage: Math.round((second[1] / (best[1] + second[1])) * 100),
        },
      ]
    : [
        {
          code: detectedCode,
          name: catalogEntry?.name || detectedCode,
          percentage: 100,
        },
      ];

  return {
    code: detectedCode,
    name: catalogEntry?.name || 'Inconnue',
    nativeName: catalogEntry?.nativeName || 'Inconnue',
    flag: catalogEntry?.flag || '🌐',
    isRtl: Boolean(catalogEntry?.isRtl),
    confidence,
    isMixed,
    mixedBreakdown,
    detectedScript: dominantScript,
  };
}

/**
 * Checks if a language code has right-to-left orientation
 */
export function isRtlLanguageCode(code: string): boolean {
  const normalized = (code || '').toLowerCase().trim();
  return normalized === 'ar' || normalized === 'he' || normalized === 'fa' || normalized === 'ur';
}

/**
 * Checks if the text itself is predominantly written in an RTL script (Arabic/Hebrew).
 */
export function hasDominantRtlScript(text: string): boolean {
  if (!text || !text.trim()) return false;
  const sample = text.replace(/[-—]{2,}\s*Page\s+\d+\s*[-—]{2,}/gi, ' ').slice(0, 4000);
  return analyzeScriptDistribution(sample).isRtl;
}
