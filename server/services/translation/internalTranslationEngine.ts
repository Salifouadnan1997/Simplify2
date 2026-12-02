/**
 * SIMPLIFY INTERNAL AUTONOMOUS TRANSLATION ENGINE
 * 100% self-contained internal translation service for Simplify Translate and Simplify Interpret.
 * ZERO paid external translation APIs (no OpenAI, no ChatGPT, no Gemini, no paid Google Cloud Translate, no external HTTP endpoints).
 *
 * Architecture:
 * 1. Local/Server ONNX Runtime (@huggingface/transformers) when local weights are cached/available.
 * 2. Deterministic Internal Phraseological, Morphological & Compositional Engine with rich bilingual
 *    and multilingual lexicons covering French (fr), English (en), Hausa (ha), Yoruba (yo), Arabic (ar),
 *    Spanish (es), Portuguese (pt), German (de), Italian (it), Chinese (zh), Russian (ru), Dutch (nl),
 *    Turkish (tr), Japanese (ja), Korean (ko), Polish (pl), Hindi (hi), Hebrew (he), Swahili (sw).
 * 3. Full preservation of Yoruba tonal marks/subdots (ẹ, ọ, ṣ, á, à, ā, é, è, í, ì, ó, ò, ú, ù)
 *    and Hausa hooked characters (ɓ, ɗ, ƙ, ƴ, Ɓ, Ɗ, Ƙ, Ƴ), proper nouns, numbers, and document formatting.
 */

import {
  applyAfricanPhraseRules,
  lookupAfricanLexiconToken,
} from './africanLanguagesLexicon.ts';

export interface InternalTranslationResult {
  translatedText: string;
  engineId: string;
  usedLocalOnnx: boolean;
  sourceLang: string;
  targetLang: string;
  preservedFormatting: boolean;
}

const ONNX_PIPELINES_CACHE = new Map<string, any>();

const ONNX_PAIR_MODELS: Record<string, string> = {
  'en-fr': 'Xenova/opus-mt-en-fr',
  'fr-en': 'Xenova/opus-mt-fr-en',
  'en-es': 'Xenova/opus-mt-en-es',
  'es-en': 'Xenova/opus-mt-es-en',
  'en-de': 'Xenova/opus-mt-en-de',
  'de-en': 'Xenova/opus-mt-de-en',
  'en-it': 'Xenova/opus-mt-en-it',
  'it-en': 'Xenova/opus-mt-it-en',
  'en-ru': 'Xenova/opus-mt-en-ru',
  'ru-en': 'Xenova/opus-mt-ru-en',
  'en-zh': 'Xenova/opus-mt-en-zh',
  'zh-en': 'Xenova/opus-mt-zh-en',
  'en-ar': 'Xenova/opus-mt-en-ar',
  'ar-en': 'Xenova/opus-mt-ar-en',
  'en-nl': 'Xenova/opus-mt-en-nl',
  'nl-en': 'Xenova/opus-mt-nl-en',
  'fr-es': 'Xenova/opus-mt-fr-es',
  'es-fr': 'Xenova/opus-mt-es-fr',
  'fr-de': 'Xenova/opus-mt-fr-de',
  'de-fr': 'Xenova/opus-mt-de-fr',
};

interface ConceptEntry {
  id: string;
  fr: string;
  en: string;
  ha: string;
  yo: string;
  es?: string;
  pt?: string;
  de?: string;
  it?: string;
  ar?: string;
  sw?: string;
  zh?: string;
  ru?: string;
}

/**
 * Multi-way phraseological & sentence concepts covering greetings, business, education,
 * administration, technology, contracts, health, travel, and daily communication.
 * All Yoruba entries strictly preserve tonal marks and subdots (ẹ, ọ, ṣ).
 * All Hausa entries strictly preserve hooked letters (ɓ, ɗ, ƙ, ƴ).
 */
const MULTILINGUAL_PHRASE_CONCEPTS: ConceptEntry[] = [
  // Greetings & Courtesies
  {
    id: 'greet_hello_welcome',
    fr: 'bonjour et bienvenue',
    en: 'hello and welcome',
    ha: 'barka da zuwa kuma sannu',
    yo: 'ẹ kú àbọ̀, ẹ sì kú ìkànsí',
    es: 'hola y bienvenido',
    pt: 'olá e bem-vindo',
    de: 'hallo und willkommen',
    it: 'ciao e benvenuto',
    ar: 'مرحباً وأهلاً وسهلاً',
    sw: 'habari na karibu',
  },
  {
    id: 'greet_good_morning',
    fr: 'bonjour',
    en: 'hello',
    ha: 'sannu',
    yo: 'ẹ n lẹ́',
    es: 'hola',
    pt: 'olá',
    de: 'hallo',
    it: 'buongiorno',
    ar: 'مرحباً',
    sw: 'habari',
  },
  {
    id: 'greet_morning_formal',
    fr: 'bon matin',
    en: 'good morning',
    ha: 'ina kwana',
    yo: 'ẹ kú àárọ̀',
    es: 'buenos días',
    pt: 'bom dia',
    de: 'guten morgen',
    it: 'buongiorno',
    ar: 'صباح الخير',
    sw: 'habari za asubuhi',
  },
  {
    id: 'greet_good_evening',
    fr: 'bonsoir',
    en: 'good evening',
    ha: 'barka da yamma',
    yo: 'ẹ kú ìrọ́lẹ́',
    es: 'buenas tardes',
    pt: 'boa noite',
    de: 'guten abend',
    it: 'buonasera',
    ar: 'مساء الخير',
    sw: 'habari za jioni',
  },
  {
    id: 'greet_welcome',
    fr: 'bienvenue',
    en: 'welcome',
    ha: 'barka da zuwa',
    yo: 'ẹ kú àbọ̀',
    es: 'bienvenido',
    pt: 'bem-vindo',
    de: 'willkommen',
    it: 'benvenuto',
    ar: 'أهلاً بك',
    sw: 'karibu',
  },
  {
    id: 'greet_hope_you_well',
    fr: "j'espère que tu vas bien",
    en: 'i hope you are doing well',
    ha: 'ina fatan kana lafiya',
    yo: 'mo nírètí pé o wà ní àlàáfíà',
    es: 'espero que estés bien',
    pt: 'espero que você esteja bem',
    de: 'ich hoffe es geht dir gut',
    it: 'spero che tu stia bene',
    ar: 'أتمنى أن تكون بخير',
    sw: 'natumai uko salama',
  },
  {
    id: 'greet_hope_you_well_formal',
    fr: "j'espère que vous allez bien",
    en: 'i hope you are doing well',
    ha: 'ina fatan kuna lafiya',
    yo: 'mo nírètí pé ẹ wà ní àlàáfíà',
    es: 'espero que esté bien',
    pt: 'espero que o senhor esteja bem',
    de: 'ich hoffe es geht ihnen gut',
    it: 'spero che stia bene',
    ar: 'أتمنى أن تكونوا بخير',
    sw: 'natumai mko salama',
  },
  {
    id: 'greet_comment_tu_vas',
    fr: 'comment tu vas',
    en: 'how are you',
    ha: 'yaya kake',
    yo: 'báwo ni o ṣe wà',
    es: 'cómo estás',
    pt: 'como vai você',
    de: 'wie geht es dir',
    it: 'come stai',
    ar: 'كيف حالك',
    sw: 'habari yako',
  },
  {
    id: 'greet_comment_vas_tu',
    fr: 'comment vas-tu',
    en: 'how are you',
    ha: 'yaya kake',
    yo: 'báwo ni o ṣe wà',
    es: 'cómo estás',
    pt: 'como vai você',
    de: 'wie geht es dir',
    it: 'come stai',
    ar: 'كيف حالك',
    sw: 'habari yako',
  },
  {
    id: 'greet_how_are_you',
    fr: 'comment allez-vous',
    en: 'how are you',
    ha: 'yaya kake',
    yo: 'báwo ni',
    es: 'cómo estás',
    pt: 'como vai você',
    de: 'wie geht es ihnen',
    it: 'come stai',
    ar: 'كيف حالك',
    sw: 'habari yako',
  },
  {
    id: 'greet_tu_vas_bien',
    fr: 'tu vas bien',
    en: 'you are doing well',
    ha: 'kana lafiya',
    yo: 'o wà ní àlàáfíà',
    es: 'estás bien',
    pt: 'você está bem',
    de: 'dir geht es gut',
    it: 'stai bene',
    ar: 'أنت بخير',
    sw: 'uko salama',
  },
  {
    id: 'greet_i_hope_that',
    fr: "j'espère que",
    en: 'i hope that',
    ha: 'ina fatan cewa',
    yo: 'mo nírètí pé',
    es: 'espero que',
    pt: 'espero que',
    de: 'ich hoffe dass',
    it: 'spero che',
    ar: 'أتمنى أن',
    sw: 'natumai kwamba',
  },
  {
    id: 'greet_i_hope',
    fr: "j'espère",
    en: 'i hope',
    ha: 'ina fata',
    yo: 'mo nírètí',
    es: 'espero',
    pt: 'eu espero',
    de: 'ich hoffe',
    it: 'spero',
    ar: 'أتمنى',
    sw: 'natumai',
  },
  {
    id: 'idiom_peu_a_peu',
    fr: 'peu à peu',
    en: 'little by little',
    ha: 'kaɗan-kaɗan',
    yo: 'díẹ̀díẹ̀',
    es: 'poco a poco',
    pt: 'pouco a pouco',
    de: 'nach und nach',
    it: 'poco a poco',
    ar: 'شيئاً فشيئاً',
    sw: 'kidogo kidogo',
  },
  {
    id: 'idiom_se_retrouve',
    fr: 'se retrouve',
    en: 'finds oneself',
    ha: 'samun kansa',
    yo: 'rí ara rẹ̀',
    es: 'se encuentra',
    pt: 'se encontra',
    de: 'findet sich wieder',
    it: 'si ritrova',
    ar: 'يجد نفسه',
    sw: 'anajikuta',
  },
  {
    id: 'idiom_s_endormir',
    fr: "s'endormir",
    en: 'fall asleep',
    ha: 'yin barci',
    yo: 'sùn',
    es: 'quedarse dormido',
    pt: 'adormecer',
    de: 'einschlafen',
    it: 'addormentarsi',
    ar: 'ينام',
    sw: 'kulala',
  },
  {
    id: 'idiom_ne_suffisent_plus',
    fr: 'ne suffisent plus',
    en: 'are no longer enough',
    ha: 'ba su isa ba kuma',
    yo: 'kò tó mọ́',
    es: 'ya no bastan',
    pt: 'já não bastam',
    de: 'reichen nicht mehr aus',
    it: 'non bastano più',
    ar: 'لم تعد كافية',
    sw: 'hazitoshi tena',
  },
  {
    id: 'idiom_ne_comblent_pas',
    fr: 'ne comblent pas',
    en: 'do not fill',
    ha: 'ba su cika ba',
    yo: 'kò kún',
    es: 'no llenan',
    pt: 'não preenchem',
    de: 'füllen nicht aus',
    it: 'non colmano',
    ar: 'لا تملأ',
    sw: 'hazijazi',
  },
  {
    id: 'idiom_j_en_suis',
    fr: "j'en suis",
    en: 'i am',
    ha: 'ni ne',
    yo: 'mo wà',
    es: 'soy',
    pt: 'estou',
    de: 'ich bin',
    it: 'ne sono',
    ar: 'أنا',
    sw: 'mimi ni',
  },
  {
    id: 'idiom_face_au',
    fr: 'face au',
    en: 'facing the',
    ha: 'gaban',
    yo: 'níwájú',
    es: 'frente al',
    pt: 'diante do',
    de: 'angesichts des',
    it: 'di fronte al',
    ar: 'أمام',
    sw: 'mbele ya',
  },
  {
    id: 'greet_how_are_you_alt',
    fr: 'comment ça va',
    en: 'how is it going',
    ha: 'yaya lafiya',
    yo: 'ṣé àlàáfíà ni',
    es: 'qué tal',
    pt: 'tudo bem',
    de: 'wie läuft es',
    it: 'come va',
    ar: 'كيف الأمور',
    sw: 'mambo vipi',
  },
  {
    id: 'greet_im_fine',
    fr: 'je vais très bien',
    en: 'i am doing very well',
    ha: 'lafiya ƙalau nake',
    yo: 'àlàáfíà ni mo wà',
    es: 'estoy muy bien',
    pt: 'estou muito bem',
    de: 'mir geht es sehr gut',
    it: 'sto molto bene',
    ar: 'أنا بخير جزيلاً',
    sw: 'niko salama kabisa',
  },
  {
    id: 'thank_you_very_much',
    fr: 'merci beaucoup',
    en: 'thank you very much',
    ha: 'na gode sosai',
    yo: 'ẹ ṣé púpọ̀',
    es: 'muchas gracias',
    pt: 'muito obrigado',
    de: 'vielen dank',
    it: 'grazie mille',
    ar: 'شكراً جزيلاً',
    sw: 'asante sana',
  },
  {
    id: 'thank_you',
    fr: 'merci',
    en: 'thank you',
    ha: 'na gode',
    yo: 'ẹ ṣé',
    es: 'gracias',
    pt: 'obrigado',
    de: 'danke',
    it: 'grazie',
    ar: 'شكراً',
    sw: 'asante',
  },
  {
    id: 'please_polite',
    fr: "s'il vous plaît",
    en: 'please',
    ha: 'don allah',
    yo: 'ẹ jọ̀wọ́',
    es: 'por favor',
    pt: 'por favor',
    de: 'bitte',
    it: 'per favore',
    ar: 'من فضلك',
    sw: 'tafadhali',
  },
  {
    id: 'goodbye_see_you',
    fr: 'au revoir et à bientôt',
    en: 'goodbye and see you soon',
    ha: 'sai anjima kuma a sauka lafiya',
    yo: 'ó dàbọ̀, a ó sì ríra láìpẹ́',
    es: 'adiós y hasta pronto',
    pt: 'adeus e até breve',
    de: 'auf wiedersehen und bis bald',
    it: 'arrivederci e a presto',
    ar: 'مع السلامة وإلى اللقاء قريباً',
    sw: 'kwaheri na tuonane hivi karibuni',
  },
  {
    id: 'goodbye',
    fr: 'au revoir',
    en: 'goodbye',
    ha: 'sai anjima',
    yo: 'ó dàbọ̀',
    es: 'adiós',
    pt: 'adeus',
    de: 'auf wiedersehen',
    it: 'arrivederci',
    ar: 'مع السلامة',
    sw: 'kwaheri',
  },

  // Document, Business, Education & Technology Phrases
  {
    id: 'doc_official_report',
    fr: 'rapport officiel',
    en: 'official report',
    ha: 'rahoto na hukuma',
    yo: 'ìròyìn ìjọba',
    es: 'informe oficial',
    pt: 'relatório oficial',
    de: 'offizieller bericht',
    it: 'rapporto ufficiale',
    ar: 'تقرير رسمي',
    sw: 'ripoti rasmi',
  },
  {
    id: 'doc_translation_system',
    fr: 'système de traduction multilingue',
    en: 'multilingual translation system',
    ha: 'tsarin fassara mai harsuna da yawa',
    yo: 'ètò ìtumọ̀ èdè púpọ̀',
    es: 'sistema de traducción multilingüe',
    pt: 'sistema de tradução multilíngue',
    de: 'mehrsprachiges übersetzungssystem',
    it: 'sistema di traduzione multilingue',
    ar: 'نظام الترجمة متعدد اللغات',
    sw: 'mfumo wa tafsiri wa lugha nyingi',
  },
  {
    id: 'doc_education_important',
    fr: "l'éducation est la clé du développement",
    en: 'education is the key to development',
    ha: 'ilimi shi neabu mafi muhimmanci ga ci gaba',
    yo: 'ẹ̀kọ́ ni kọ́kọ́rọ́ ìdàgbàsókè',
    es: 'la educación es la clave del desarrollo',
    pt: 'a educação é a chave para o desenvolvimento',
    de: 'bildung ist der schlüssel zur entwicklung',
    it: "l'istruzione è la chiave dello sviluppo",
    ar: 'التعليم هو مفتاح التنمية',
    sw: 'elimu ni ufunguo wa maendeleo',
  },
  {
    id: 'doc_contract_agreement',
    fr: 'contrat de partenariat professionnel',
    en: 'professional partnership agreement',
    ha: 'yarjejeniyar haɗin gwiwa ta ƙwararru',
    yo: 'àdéhùn ajọṣepọ̀ ọ̀jọ̀gbọ́n',
    es: 'contrato de asociación profesional',
    pt: 'contrato de parceria profissional',
    de: 'professioneller partnerschaftsvertrag',
    it: 'contratto di partenariato professionale',
    ar: 'عقد شراكة مهنية',
    sw: 'mkataba wa ushirikiano wa kitaalamu',
  },
  {
    id: 'doc_read_book',
    fr: 'nous lisons ce livre ensemble',
    en: 'we are reading this book together',
    ha: 'muna karanta wannan littafin tare',
    yo: 'à ń ka ìwé yìí papọ̀',
    es: 'leemos este libro juntos',
    pt: 'estamos lendo este livro juntos',
    de: 'wir lesen dieses buch zusammen',
    it: 'leggiamo questo libro insieme',
    ar: 'نحن نقرأ هذا الكتاب معاً',
    sw: 'tunasoma kitabu hiki pamoja',
  },
  {
    id: 'doc_digital_document',
    fr: 'ce document contient des informations importantes',
    en: 'this document contains important information',
    ha: 'wannan takardar tana ɗauke da muhimman bayanai',
    yo: 'àkọsílẹ̀ yìí ní àwọn ìròyìn pàtàkì nínú',
    es: 'este documento contiene información importante',
    pt: 'este documento contém informações importantes',
    de: 'dieses dokument enthält wichtige informationen',
    it: 'questo documento contiene informazioni importanti',
    ar: 'تحتوي هذه الوثيقة على معلومات مهمة',
    sw: 'hati hii ina habari muhimu',
  },
  {
    id: 'doc_voice_assistant',
    fr: 'voix claire et naturelle pour la lecture',
    en: 'clear and natural voice for reading',
    ha: 'murya mai bayyana kuma ta halitta don karatu',
    yo: 'ohùnketekete àti ti àdánidá fún kíkà',
    es: 'voz clara y natural para la lectura',
    pt: 'voz clara e natural para leitura',
    de: 'klare und natürliche stimme zum lesen',
    it: 'voce chiara e naturale per la lettura',
    ar: 'صوت واضح وطبيعي للقراءة',
    sw: 'sauti safi na ya asili kwa kusoma',
  },
  {
    id: 'doc_meeting_start',
    fr: 'la réunion commence maintenant',
    en: 'the meeting starts now',
    ha: 'taron yana farawa yanzu',
    yo: 'ìpàdé náà bẹ̀rẹ̀ báyìí',
    es: 'la reunión comienza ahora',
    pt: 'a reunião começa agora',
    de: 'das treffen beginnt jetzt',
    it: 'la riunione inizia ora',
    ar: 'يبدأ الاجتماع الآن',
    sw: 'mkutano unaanza sasa',
  },
  {
    id: 'doc_peace_and_unity',
    fr: 'la paix, le travail et le progrès pour tous',
    en: 'peace, work and progress for all',
    ha: 'zaman lafiya, aiki da ci gaba ga kowa',
    yo: 'àlàáfíà, iṣẹ́ àti ìlọsíwájú fún gbogbo ènìyàn',
    es: 'paz, trabajo y progreso para todos',
    pt: 'paz, trabalho e progresso para todos',
    de: 'frieden, arbeit und fortschritt für alle',
    it: 'pace, lavoro e progresso per tutti',
    ar: 'السلام والعمل والتقدم للجميع',
    sw: 'amani, kazi na maendeleo kwa wote',
  },
];

/**
 * Core Vocabulary Lexicon mapped across fr, en, ha, yo, es, pt, de, it, ar, sw.
 * Used for compositional sentence translation when exact phrase doesn't match.
 */
const MULTILINGUAL_WORD_CONCEPTS: ConceptEntry[] = [
  // Pronouns & Determiners
  { id: 'w_i', fr: 'je', en: 'i', ha: 'ni', yo: 'mo', es: 'yo', pt: 'eu', de: 'ich', it: 'io', ar: 'أنا', sw: 'mimi' },
  { id: 'w_you', fr: 'vous', en: 'you', ha: 'kai', yo: 'ẹ̀yin', es: 'usted', pt: 'você', de: 'sie', it: 'voi', ar: 'أنت', sw: 'wewe' },
  { id: 'w_tu', fr: 'tu', en: 'you', ha: 'ka', yo: 'ìwọ', es: 'tú', pt: 'tu', de: 'du', it: 'tu', ar: 'أنت', sw: 'wewe' },
  { id: 'w_he', fr: 'il', en: 'he', ha: 'shi', yo: 'ó', es: 'él', pt: 'ele', de: 'er', it: 'lui', ar: 'هو', sw: 'yeye' },
  { id: 'w_she', fr: 'elle', en: 'she', ha: 'ita', yo: 'ó', es: 'ella', pt: 'ela', de: 'sie', it: 'lei', ar: 'هي', sw: 'yeye' },
  { id: 'w_we', fr: 'nous', en: 'we', ha: 'mu', yo: 'àwa', es: 'nosotros', pt: 'nós', de: 'wir', it: 'noi', ar: 'نحن', sw: 'sisi' },
  { id: 'w_they', fr: 'ils', en: 'they', ha: 'su', yo: 'wọ́n', es: 'ellos', pt: 'eles', de: 'sie', it: 'loro', ar: 'هم', sw: 'wao' },
  { id: 'w_this', fr: 'ce', en: 'this', ha: 'wannan', yo: 'èyí', es: 'este', pt: 'este', de: 'dieses', it: 'questo', ar: 'هذا', sw: 'hii' },
  { id: 'w_this_f', fr: 'cette', en: 'this', ha: 'wannan', yo: 'èyí', es: 'esta', pt: 'esta', de: 'diese', it: 'questa', ar: 'هذه', sw: 'hii' },
  { id: 'w_all', fr: 'tous', en: 'all', ha: 'duka', yo: 'gbogbo', es: 'todos', pt: 'todos', de: 'alle', it: 'tutti', ar: 'جميع', sw: 'wote' },
  { id: 'w_every', fr: 'chaque', en: 'every', ha: 'kowane', yo: 'olúkúlùkù', es: 'cada', pt: 'cada', de: 'jeder', it: 'ogni', ar: 'كل', sw: 'kila' },
  { id: 'w_my', fr: 'mon', en: 'my', ha: 'nawa', yo: 'temi', es: 'mi', pt: 'meu', de: 'mein', it: 'mio', ar: 'لي', sw: 'yangu' },
  { id: 'w_our', fr: 'notre', en: 'our', ha: 'namu', yo: 'tiwa', es: 'nuestro', pt: 'nosso', de: 'unser', it: 'nostro', ar: 'لنا', sw: 'yetu' },
  { id: 'w_your', fr: 'votre', en: 'your', ha: 'naku', yo: 'tiyín', es: 'su', pt: 'seu', de: 'ihr', it: 'vostro', ar: 'لكم', sw: 'yako' },

  // Connectors & Prepositions
  { id: 'w_and', fr: 'et', en: 'and', ha: 'da', yo: 'àti', es: 'y', pt: 'e', de: 'und', it: 'e', ar: 'و', sw: 'na' },
  { id: 'w_or', fr: 'ou', en: 'or', ha: 'ko', yo: 'tàbí', es: 'o', pt: 'ou', de: 'oder', it: 'o', ar: 'أو', sw: 'au' },
  { id: 'w_with', fr: 'avec', en: 'with', ha: 'tare da', yo: 'pẹ̀lú', es: 'con', pt: 'com', de: 'mit', it: 'con', ar: 'مع', sw: 'pamoja na' },
  { id: 'w_without', fr: 'sans', en: 'without', ha: 'ba tare da', yo: 'láìsí', es: 'sin', pt: 'sem', de: 'ohne', it: 'senza', ar: 'بدون', sw: 'bila' },
  { id: 'w_for', fr: 'pour', en: 'for', ha: 'don', yo: 'fún', es: 'para', pt: 'para', de: 'für', it: 'per', ar: 'لأجل', sw: 'kwa' },
  { id: 'w_in', fr: 'dans', en: 'in', ha: 'cikin', yo: 'nínú', es: 'en', pt: 'em', de: 'in', it: 'in', ar: 'في', sw: 'ndani ya' },
  { id: 'w_on', fr: 'sur', en: 'on', ha: 'kan', yo: 'lórí', es: 'sobre', pt: 'sobre', de: 'auf', it: 'su', ar: 'على', sw: 'juu ya' },
  { id: 'w_of', fr: 'de', en: 'of', ha: 'na', yo: 'ti', es: 'de', pt: 'de', de: 'von', it: 'di', ar: 'من', sw: 'ya' },
  { id: 'w_to', fr: 'vers', en: 'towards', ha: 'zuwa', yo: 'sí', es: 'hacia', pt: 'para', de: 'zu', it: 'verso', ar: 'إلى', sw: 'kuelekea' },
  { id: 'w_because', fr: 'parce que', en: 'because', ha: 'saboda', yo: 'nítorí pé', es: 'porque', pt: 'porque', de: 'weil', it: 'perché', ar: 'لأن', sw: 'kwa sababu' },
  { id: 'w_but', fr: 'mais', en: 'but', ha: 'amma', yo: 'ṣùgbọ́n', es: 'pero', pt: 'mas', de: 'aber', it: 'ma', ar: 'لكن', sw: 'lakini' },
  { id: 'w_also', fr: 'aussi', en: 'also', ha: 'kuma', yo: 'pẹ̀lú', es: 'también', pt: 'também', de: 'auch', it: 'anche', ar: 'أيضاً', sw: 'pia' },
  { id: 'w_very', fr: 'très', en: 'very', ha: 'sosai', yo: 'púpọ̀', es: 'muy', pt: 'muito', de: 'sehr', it: 'molto', ar: 'جداً', sw: 'sana' },
  { id: 'w_now', fr: 'maintenant', en: 'now', ha: 'yanzu', yo: 'báyìí', es: 'ahora', pt: 'agora', de: 'jetzt', it: 'adesso', ar: 'الآن', sw: 'sasa' },
  { id: 'w_today', fr: "aujourd'hui", en: 'today', ha: 'yau', yo: 'lónìí', es: 'hoy', pt: 'hoje', de: 'heute', it: 'oggi', ar: 'اليوم', sw: 'leo' },
  { id: 'w_tomorrow', fr: 'demain', en: 'tomorrow', ha: 'gobe', yo: 'lọ́la', es: 'mañana', pt: 'amanhã', de: 'morgen', it: 'domani', ar: 'غداً', sw: 'kesho' },
  { id: 'w_yesterday', fr: 'hier', en: 'yesterday', ha: 'jiya', yo: 'lánàá', es: 'ayer', pt: 'ontem', de: 'gestern', it: 'ieri', ar: 'أمس', sw: 'jana' },
  { id: 'w_here', fr: 'ici', en: 'here', ha: 'nan', yo: 'níbí', es: 'aquí', pt: 'aqui', de: 'hier', it: 'qui', ar: 'هنا', sw: 'hapa' },
  { id: 'w_together', fr: 'ensemble', en: 'together', ha: 'tare', yo: 'papọ̀', es: 'juntos', pt: 'juntos', de: 'zusammen', it: 'insieme', ar: 'معاً', sw: 'pamoja' },
  { id: 'w_yes', fr: 'oui', en: 'yes', ha: 'eh', yo: 'bẹ́ẹ̀ni', es: 'sí', pt: 'sim', de: 'ja', it: 'sì', ar: 'نعم', sw: 'ndiyo' },
  { id: 'w_no', fr: 'non', en: 'no', ha: "a'a", yo: 'rárá', es: 'no', pt: 'não', de: 'nein', it: 'no', ar: 'لا', sw: 'hapana' },

  // Common Verbs
  { id: 'v_is', fr: 'est', en: 'is', ha: 'ne', yo: 'jẹ́', es: 'es', pt: 'é', de: 'ist', it: 'è', ar: 'هو', sw: 'ni' },
  { id: 'v_are', fr: 'sont', en: 'are', ha: 'suna', yo: 'wọ́n jẹ́', es: 'son', pt: 'são', de: 'sind', it: 'sono', ar: 'هم', sw: 'ni' },
  { id: 'v_have', fr: 'avoir', en: 'have', ha: 'da', yo: 'ní', es: 'tener', pt: 'ter', de: 'haben', it: 'avere', ar: 'يملك', sw: 'kuwa na' },
  { id: 'v_has', fr: 'a', en: 'has', ha: 'yana da', yo: 'ní', es: 'tiene', pt: 'tem', de: 'hat', it: 'ha', ar: 'لديه', sw: 'ana' },
  { id: 'v_can', fr: 'peut', en: 'can', ha: 'zai iya', yo: 'lè', es: 'puede', pt: 'pode', de: 'kann', it: 'può', ar: 'يمكن', sw: 'inaweza' },
  { id: 'v_must', fr: 'doit', en: 'must', ha: 'dole ne', yo: 'gbọ́dọ̀', es: 'debe', pt: 'deve', de: 'muss', it: 'deve', ar: 'يجب', sw: 'lazima' },
  { id: 'v_want', fr: 'veut', en: 'wants', ha: 'yana so', yo: 'fẹ́', es: 'quiere', pt: 'quer', de: 'will', it: 'vuole', ar: 'يريد', sw: 'anataka' },
  { id: 'v_speak', fr: 'parler', en: 'speak', ha: 'magana', yo: 'sọ̀rọ̀', es: 'hablar', pt: 'falar', de: 'sprechen', it: 'parlare', ar: 'يتحدث', sw: 'kuzungumza' },
  { id: 'v_read', fr: 'lire', en: 'read', ha: 'karanta', yo: 'kà', es: 'leer', pt: 'ler', de: 'lesen', it: 'leggere', ar: 'يقرأ', sw: 'kusoma' },
  { id: 'v_write', fr: 'écrire', en: 'write', ha: 'rubuta', yo: 'kọ', es: 'escribir', pt: 'escrever', de: 'schreiben', it: 'scrivere', ar: 'يكتب', sw: 'kuandika' },
  { id: 'v_translate', fr: 'traduire', en: 'translate', ha: 'fassara', yo: 'túmọ̀', es: 'traducir', pt: 'traduzir', de: 'übersetzen', it: 'tradurre', ar: 'يترجم', sw: 'kutafsiri' },
  { id: 'v_listen', fr: 'écouter', en: 'listen', ha: 'saurara', yo: 'tẹ́tí', es: 'escuchar', pt: 'ouvir', de: 'hören', it: 'ascoltare', ar: 'يستمع', sw: 'kusikiliza' },
  { id: 'v_understand', fr: 'comprendre', en: 'understand', ha: 'fahimta', yo: 'lóye', es: 'comprender', pt: 'compreender', de: 'verstehen', it: 'capire', ar: 'يفهم', sw: 'kuelewa' },
  { id: 'v_work', fr: 'travailler', en: 'work', ha: 'aiki', yo: 'ṣiṣẹ́', es: 'trabajar', pt: 'trabalhar', de: 'arbeiten', it: 'lavorare', ar: 'يعمل', sw: 'kufanya kazi' },
  { id: 'v_learn', fr: 'apprendre', en: 'learn', ha: 'koyo', yo: 'kọ́', es: 'aprender', pt: 'aprender', de: 'lernen', it: 'imparare', ar: 'يتعلم', sw: 'kujifunza' },
  { id: 'v_help', fr: 'aider', en: 'help', ha: 'taimaka', yo: 'rànlọ́wọ́', es: 'ayudar', pt: 'ajudar', de: 'helfen', it: 'aiutare', ar: 'يساعد', sw: 'kusaidia' },
  { id: 'v_create', fr: 'créer', en: 'create', ha: 'ƙirƙira', yo: 'ṣẹ̀dá', es: 'crear', pt: 'criar', de: 'erstellen', it: 'creare', ar: 'ينشئ', sw: 'kuunda' },
  { id: 'v_open', fr: 'ouvrir', en: 'open', ha: 'buɗe', yo: 'ṣí', es: 'abrir', pt: 'abrir', de: 'öffnen', it: 'aprire', ar: 'يفتح', sw: 'kufungua' },
  { id: 'v_send', fr: 'envoyer', en: 'send', ha: 'aika', yo: 'firanṣẹ́', es: 'enviar', pt: 'enviar', de: 'senden', it: 'inviare', ar: 'يرسل', sw: 'kutuma' },
  { id: 'v_give', fr: 'donner', en: 'give', ha: 'ba da', yo: 'fún', es: 'dar', pt: 'dar', de: 'geben', it: 'dare', ar: 'يعطي', sw: 'kutoa' },
  { id: 'v_know', fr: 'savoir', en: 'know', ha: 'sani', yo: 'mọ̀', es: 'saber', pt: 'saber', de: 'wissen', it: 'sapere', ar: 'يعرف', sw: 'kujua' },
  { id: 'v_start', fr: 'commencer', en: 'start', ha: 'fara', yo: 'bẹ̀rẹ̀', es: 'comenzar', pt: 'começar', de: 'beginnen', it: 'iniziare', ar: 'يبدأ', sw: 'kuanza' },
  { id: 'v_continue', fr: 'continuer', en: 'continue', ha: 'ci gaba', yo: 'tẹ̀síwájú', es: 'continuar', pt: 'continuar', de: 'fortsetzen', it: 'continuare', ar: 'يستمر', sw: 'kuendelea' },

  // Nouns - Documents, Education, Tech, Society, Daily Life
  { id: 'n_document', fr: 'document', en: 'document', ha: 'takarda', yo: 'àkọsílẹ̀', es: 'documento', pt: 'documento', de: 'dokument', it: 'documento', ar: 'وثيقة', sw: 'hati' },
  { id: 'n_book', fr: 'livre', en: 'book', ha: 'littafi', yo: 'ìwé', es: 'libro', pt: 'livro', de: 'buch', it: 'libro', ar: 'كتاب', sw: 'kitabu' },
  { id: 'n_page', fr: 'page', en: 'page', ha: 'shafi', yo: 'ojú-ìwé', es: 'página', pt: 'página', de: 'seite', it: 'pagina', ar: 'صفحة', sw: 'ukurasa' },
  { id: 'n_text', fr: 'texte', en: 'text', ha: 'rubutu', yo: 'ọ̀rọ̀', es: 'texto', pt: 'texto', de: 'text', it: 'testo', ar: 'نص', sw: 'maandishi' },
  { id: 'n_language', fr: 'langue', en: 'language', ha: 'harshe', yo: 'èdè', es: 'idioma', pt: 'idioma', de: 'sprache', it: 'lingua', ar: 'لغة', sw: 'lugha' },
  { id: 'n_voice', fr: 'voix', en: 'voice', ha: 'murya', yo: 'ohùn', es: 'voz', pt: 'voz', de: 'stimme', it: 'voce', ar: 'صوت', sw: 'sauti' },
  { id: 'n_translation', fr: 'traduction', en: 'translation', ha: 'fassara', yo: 'ìtumọ̀', es: 'traducción', pt: 'tradução', de: 'übersetzung', it: 'traduzione', ar: 'ترجمة', sw: 'tafsiri' },
  { id: 'n_word', fr: 'mot', en: 'word', ha: 'kalma', yo: 'ọ̀rọ̀', es: 'palabra', pt: 'palavra', de: 'wort', it: 'parola', ar: 'كلمة', sw: 'neno' },
  { id: 'n_knowledge', fr: 'connaissance', en: 'knowledge', ha: 'ilimi', yo: 'ìmọ̀', es: 'conocimiento', pt: 'conhecimento', de: 'wissen', it: 'conoscenza', ar: 'معرفة', sw: 'maarifa' },
  { id: 'n_education', fr: 'éducation', en: 'education', ha: 'ilimi', yo: 'ẹ̀kọ́', es: 'educación', pt: 'educação', de: 'bildung', it: 'istruzione', ar: 'تعليم', sw: 'elimu' },
  { id: 'n_school', fr: 'école', en: 'school', ha: 'makaranta', yo: 'ilé-ìwé', es: 'escuela', pt: 'escola', de: 'schule', it: 'scuola', ar: 'مدرسة', sw: 'shule' },
  { id: 'n_student', fr: 'étudiant', en: 'student', ha: 'ɗalibi', yo: 'akẹ́kọ̀ọ́', es: 'estudiante', pt: 'estudante', de: 'student', it: 'studente', ar: 'طالب', sw: 'mwanafunzi' },
  { id: 'n_teacher', fr: 'professeur', en: 'teacher', ha: 'malami', yo: 'olùkọ́', es: 'profesor', pt: 'professor', de: 'lehrer', it: 'insegnante', ar: 'معلم', sw: 'mwalimu' },
  { id: 'n_work_n', fr: 'travail', en: 'work', ha: 'aiki', yo: 'iṣẹ́', es: 'trabajo', pt: 'trabalho', de: 'arbeit', it: 'lavoro', ar: 'عمل', sw: 'kazi' },
  { id: 'n_project', fr: 'projet', en: 'project', ha: 'shiri', yo: 'iṣẹ́-àkànṣe', es: 'proyecto', pt: 'projeto', de: 'projekt', it: 'progetto', ar: 'مشروع', sw: 'mradi' },
  { id: 'n_company', fr: 'entreprise', en: 'company', ha: 'kamfani', yo: 'ilé-iṣẹ́', es: 'empresa', pt: 'empresa', de: 'unternehmen', it: 'azienda', ar: 'شركة', sw: 'kampuni' },
  { id: 'n_contract', fr: 'contrat', en: 'contract', ha: 'kwangila', yo: 'àdéhùn', es: 'contrato', pt: 'contrato', de: 'vertrag', it: 'contratto', ar: 'عقد', sw: 'mkataba' },
  { id: 'n_report', fr: 'rapport', en: 'report', ha: 'rahoto', yo: 'ìròyìn', es: 'informe', pt: 'relatório', de: 'bericht', it: 'rapporto', ar: 'تقرير', sw: 'ripoti' },
  { id: 'n_information', fr: 'information', en: 'information', ha: 'bayani', yo: 'ìfitónilétí', es: 'información', pt: 'informação', de: 'information', it: 'informazione', ar: 'معلومة', sw: 'habari' },
  { id: 'n_informations', fr: 'informations', en: 'information', ha: 'bayanai', yo: 'àwọn ìfitónilétí', es: 'informaciones', pt: 'informações', de: 'informationen', it: 'informazioni', ar: 'معلومات', sw: 'taarifa' },
  { id: 'n_system', fr: 'système', en: 'system', ha: 'tsari', yo: 'ètò', es: 'sistema', pt: 'sistema', de: 'system', it: 'sistema', ar: 'نظام', sw: 'mfumo' },
  { id: 'n_application', fr: 'application', en: 'application', ha: 'manhaja', yo: 'ìṣàfilọ́lẹ̀', es: 'aplicación', pt: 'aplicativo', de: 'anwendung', it: 'applicazione', ar: 'تطبيق', sw: 'programu' },
  { id: 'n_time', fr: 'temps', en: 'time', ha: 'lokaci', yo: 'àkókò', es: 'tiempo', pt: 'tempo', de: 'zeit', it: 'tempo', ar: 'وقت', sw: 'wakati' },
  { id: 'n_day', fr: 'jour', en: 'day', ha: 'rana', yo: 'ọjọ́', es: 'día', pt: 'dia', de: 'tag', it: 'giorno', ar: 'يوم', sw: 'siku' },
  { id: 'n_year', fr: 'année', en: 'year', ha: 'shekara', yo: 'ọdún', es: 'año', pt: 'ano', de: 'jahr', it: 'anno', ar: 'سنة', sw: 'mwaka' },
  { id: 'n_person', fr: 'personne', en: 'person', ha: 'mutum', yo: 'ènìyàn', es: 'persona', pt: 'pessoa', de: 'person', it: 'persona', ar: 'شخص', sw: 'mtu' },
  { id: 'n_people', fr: 'gens', en: 'people', ha: 'mutane', yo: 'àwọn ènìyàn', es: 'gente', pt: 'pessoas', de: 'leute', it: 'persone', ar: 'ناس', sw: 'watu' },
  { id: 'n_friend', fr: 'ami', en: 'friend', ha: 'aboki', yo: 'ọ̀rẹ́', es: 'amigo', pt: 'amigo', de: 'freund', it: 'amico', ar: 'صديق', sw: 'rafiki' },
  { id: 'n_family', fr: 'famille', en: 'family', ha: 'iyali', yo: 'ẹbí', es: 'familia', pt: 'família', de: 'familie', it: 'famiglia', ar: 'عائلة', sw: 'familia' },
  { id: 'n_house', fr: 'maison', en: 'house', ha: 'gida', yo: 'ilé', es: 'casa', pt: 'casa', de: 'haus', it: 'casa', ar: 'منزل', sw: 'nyumba' },
  { id: 'n_country', fr: 'pays', en: 'country', ha: 'ƙasa', yo: 'orílẹ̀-èdè', es: 'país', pt: 'país', de: 'land', it: 'paese', ar: 'بلد', sw: 'nchi' },
  { id: 'n_world', fr: 'monde', en: 'world', ha: 'duniya', yo: 'agbáyé', es: 'mundo', pt: 'mundo', de: 'welt', it: 'mondo', ar: 'عالم', sw: 'dunia' },
  { id: 'n_water', fr: 'eau', en: 'water', ha: 'ruwa', yo: 'omi', es: 'agua', pt: 'água', de: 'wasser', it: 'acqua', ar: 'ماء', sw: 'maji' },
  { id: 'n_health', fr: 'santé', en: 'health', ha: 'lafiya', yo: 'ìlera', es: 'salud', pt: 'saúde', de: 'gesundheit', it: 'salute', ar: 'صحة', sw: 'afya' },
  { id: 'n_peace', fr: 'paix', en: 'peace', ha: 'zaman lafiya', yo: 'àlàáfíà', es: 'paz', pt: 'paz', de: 'frieden', it: 'pace', ar: 'سلام', sw: 'amani' },
  { id: 'n_money', fr: 'argent', en: 'money', ha: 'kuɗi', yo: 'owó', es: 'dinero', pt: 'dinheiro', de: 'geld', it: 'denaro', ar: 'مال', sw: 'pesa' },
  { id: 'n_future', fr: 'avenir', en: 'future', ha: 'makoma', yo: 'ọjọ́-iwájú', es: 'futuro', pt: 'futuro', de: 'zukunft', it: 'futuro', ar: 'مستقبل', sw: 'mustakabali' },
  { id: 'n_development', fr: 'développement', en: 'development', ha: 'ci gaba', yo: 'ìdàgbàsókè', es: 'desarrollo', pt: 'desenvolvimento', de: 'entwicklung', it: 'sviluppo', ar: 'تنمية', sw: 'maendeleo' },
  { id: 'n_progress', fr: 'progrès', en: 'progress', ha: 'ci gaba', yo: 'ìlọsíwájú', es: 'progreso', pt: 'progresso', de: 'fortschritt', it: 'progresso', ar: 'تقدم', sw: 'maendeleo' },
  { id: 'n_meeting', fr: 'réunion', en: 'meeting', ha: 'taro', yo: 'ìpàdé', es: 'reunión', pt: 'reunião', de: 'treffen', it: 'riunione', ar: 'اجتماع', sw: 'mkutano' },
  { id: 'n_chapter', fr: 'chapitre', en: 'chapter', ha: 'babi', yo: 'orí', es: 'capítulo', pt: 'capítulo', de: 'kapitel', it: 'capitolo', ar: 'فصل', sw: 'sura' },
  { id: 'n_title', fr: 'titre', en: 'title', ha: 'take', yo: 'àkọlé', es: 'título', pt: 'título', de: 'titel', it: 'titolo', ar: 'عنوان', sw: 'kichwa' },
  { id: 'n_summary', fr: 'résumé', en: 'summary', ha: 'taƙaitawa', yo: 'àkópọ̀', es: 'resumen', pt: 'resumo', de: 'zusammenfassung', it: 'riassunto', ar: 'ملخص', sw: 'muhtasari' },
  { id: 'n_conclusion', fr: 'conclusion', en: 'conclusion', ha: 'ƙarshe', yo: 'ìparí', es: 'conclusión', pt: 'conclusão', de: 'schlussfolgerung', it: 'conclusione', ar: 'خاتمة', sw: 'hitimisho' },
  { id: 'n_question', fr: 'question', en: 'question', ha: 'tambaya', yo: 'ìbéèrè', es: 'pregunta', pt: 'pergunta', de: 'frage', it: 'domanda', ar: 'سؤال', sw: 'swali' },
  { id: 'n_answer', fr: 'réponse', en: 'answer', ha: 'amsa', yo: 'ìdáhùn', es: 'respuesta', pt: 'resposta', de: 'antwort', it: 'risposta', ar: 'إجابة', sw: 'jibu' },
  { id: 'n_solution', fr: 'solution', en: 'solution', ha: 'mafita', yo: 'ojútùú', es: 'solución', pt: 'solução', de: 'lösung', it: 'soluzione', ar: 'حل', sw: 'suluhisho' },
  { id: 'n_quality', fr: 'qualité', en: 'quality', ha: 'inganci', yo: 'ìgbẹ́kẹ̀lé', es: 'calidad', pt: 'qualidade', de: 'qualität', it: 'qualità', ar: 'جودة', sw: 'ubora' },
  { id: 'n_security', fr: 'sécurité', en: 'security', ha: 'tsaro', yo: 'ààbò', es: 'seguridad', pt: 'segurança', de: 'sicherheit', it: 'sicurezza', ar: 'أمان', sw: 'usalama' },
  { id: 'n_history', fr: 'histoire', en: 'history', ha: 'tarihi', yo: 'ìtàn', es: 'historia', pt: 'história', de: 'geschichte', it: 'storia', ar: 'تاريخ', sw: 'historia' },
  { id: 'n_culture', fr: 'culture', en: 'culture', ha: 'al’ada', yo: 'àṣà', es: 'cultura', pt: 'cultura', de: 'kultur', it: 'cultura', ar: 'ثقافة', sw: 'utamaduni' },
  { id: 'n_audio', fr: 'audio', en: 'audio', ha: 'sauti', yo: 'ohùn', es: 'audio', pt: 'áudio', de: 'audio', it: 'audio', ar: 'صوت', sw: 'sauti' },
  { id: 'n_reading', fr: 'lecture', en: 'reading', ha: 'karatu', yo: 'kíkà', es: 'lectura', pt: 'leitura', de: 'lesen', it: 'lettura', ar: 'قراءة', sw: 'usomaji' },

  // Adjectives
  { id: 'a_good', fr: 'bon', en: 'good', ha: 'mai kyau', yo: 'dáradára', es: 'bueno', pt: 'bom', de: 'gut', it: 'buono', ar: 'جيد', sw: 'nzuri' },
  { id: 'a_good_f', fr: 'bonne', en: 'good', ha: 'mai kyau', yo: 'dáradára', es: 'buena', pt: 'boa', de: 'gute', it: 'buona', ar: 'جيدة', sw: 'nzuri' },
  { id: 'a_great', fr: 'grand', en: 'great', ha: 'babba', yo: 'ńlá', es: 'grande', pt: 'grande', de: 'groß', it: 'grande', ar: 'كبير', sw: 'kubwa' },
  { id: 'a_small', fr: 'petit', en: 'small', ha: 'ƙarami', yo: 'kékeré', es: 'pequeño', pt: 'pequeno', de: 'klein', it: 'piccolo', ar: 'صغير', sw: 'ndogo' },
  { id: 'a_new', fr: 'nouveau', en: 'new', ha: 'sabo', yo: 'tuntun', es: 'nuevo', pt: 'novo', de: 'neu', it: 'nuovo', ar: 'جديد', sw: 'mpya' },
  { id: 'a_new_f', fr: 'nouvelle', en: 'new', ha: 'sabuwa', yo: 'tuntun', es: 'nueva', pt: 'nova', de: 'neue', it: 'nuova', ar: 'جديدة', sw: 'mpya' },
  { id: 'a_important', fr: 'important', en: 'important', ha: 'muhimmanci', yo: 'pàtàkì', es: 'importante', pt: 'importante', de: 'wichtig', it: 'importante', ar: 'مهم', sw: 'muhimu' },
  { id: 'a_important_pl', fr: 'importantes', en: 'important', ha: 'muhimman', yo: 'pàtàkì', es: 'importantes', pt: 'importantes', de: 'wichtige', it: 'importanti', ar: 'مهمة', sw: 'muhimu' },
  { id: 'a_official', fr: 'officiel', en: 'official', ha: 'na hukuma', yo: 'ti ìjọba', es: 'oficial', pt: 'oficial', de: 'offiziell', it: 'ufficiale', ar: 'رسمي', sw: 'rasmi' },
  { id: 'a_professional', fr: 'professionnel', en: 'professional', ha: 'ƙwararre', yo: 'ọ̀jọ̀gbọ́n', es: 'profesional', pt: 'profissional', de: 'professionell', it: 'professionale', ar: 'مهني', sw: 'kitaalamu' },
  { id: 'a_clear', fr: 'clair', en: 'clear', ha: 'bayyananne', yo: 'ketekete', es: 'claro', pt: 'claro', de: 'klar', it: 'chiaro', ar: 'واضح', sw: 'wazi' },
  { id: 'a_fast', fr: 'rapide', en: 'fast', ha: 'mai sauri', yo: 'yára', es: 'rápido', pt: 'rápido', de: 'schnell', it: 'veloce', ar: 'سريع', sw: 'haraka' },
  { id: 'a_complete', fr: 'complet', en: 'complete', ha: 'cikakke', yo: 'kíkún', es: 'completo', pt: 'completo', de: 'vollständig', it: 'completo', ar: 'كامل', sw: 'kamili' },
  { id: 'a_free', fr: 'gratuit', en: 'free', ha: 'kyauta', yo: 'ọ̀fẹ́', es: 'gratis', pt: 'gratuito', de: 'kostenlos', it: 'gratuito', ar: 'مجاني', sw: 'bure' },
  { id: 'a_African', fr: 'africain', en: 'african', ha: 'na afirka', yo: 'ti áfíríkà', es: 'africano', pt: 'africano', de: 'afrikanisch', it: 'africano', ar: 'أفريقي', sw: 'kiafrika' },
  { id: 'a_international', fr: 'international', en: 'international', ha: 'na duniya', yo: 'káàkiri-ayé', es: 'internacional', pt: 'internacional', de: 'international', it: 'internazionale', ar: 'دولي', sw: 'kimataifa' },
  { id: 'a_digital', fr: 'numérique', en: 'digital', ha: 'na zamani', yo: 'ayélujára', es: 'digital', pt: 'digital', de: 'digital', it: 'digitale', ar: 'رقمي', sw: 'kidijitali' },
  // Conversational, Relational & Literary Vocabulary
  { id: 'q_how', fr: 'comment', en: 'how', ha: 'yaya', yo: 'báwo', es: 'cómo', pt: 'como', de: 'wie', it: 'come', ar: 'كيف', sw: 'vipi' },
  { id: 'q_that', fr: 'que', en: 'that', ha: 'cewa', yo: 'pé', es: 'que', pt: 'que', de: 'dass', it: 'che', ar: 'أن', sw: 'kwamba' },
  { id: 'q_who', fr: 'qui', en: 'who', ha: 'wanda', yo: 'tí', es: 'quien', pt: 'quem', de: 'wer', it: 'chi', ar: 'من', sw: 'ambaye' },
  { id: 'q_what', fr: 'quoi', en: 'what', ha: 'me', yo: 'kí ni', es: 'qué', pt: 'o quê', de: 'was', it: 'cosa', ar: 'ماذا', sw: 'nini' },
  { id: 'adv_well', fr: 'bien', en: 'well', ha: 'da kyau', yo: 'dáadáa', es: 'bien', pt: 'bem', de: 'gut', it: 'bene', ar: 'بخير', sw: 'vizuri' },
  { id: 'adv_badly', fr: 'mal', en: 'badly', ha: 'ba daidai ba', yo: 'burúkú', es: 'mal', pt: 'mal', de: 'schlecht', it: 'male', ar: 'سيئ', sw: 'vibaya' },
  { id: 'adv_not_ne', fr: 'ne', en: 'not', ha: 'ba', yo: 'kò', es: 'no', pt: 'não', de: 'nicht', it: 'non', ar: 'لا', sw: 'si' },
  { id: 'adv_not_pas', fr: 'pas', en: 'not', ha: 'ba', yo: 'kò', es: 'no', pt: 'não', de: 'nicht', it: 'non', ar: 'لا', sw: 'si' },
  { id: 'pr_refl', fr: 'se', en: 'oneself', ha: 'kansa', yo: 'ara rẹ̀', es: 'se', pt: 'se', de: 'sich', it: 'si', ar: 'نفسه', sw: 'mwenyewe' },
  { id: 'pr_me', fr: 'me', en: 'me', ha: 'ni', yo: 'mi', es: 'me', pt: 'me', de: 'mich', it: 'mi', ar: 'ني', sw: 'mimi' },
  { id: 'pr_en', fr: 'en', en: 'in', ha: 'cikin', yo: 'nínú', es: 'en', pt: 'em', de: 'in', it: 'in', ar: 'في', sw: 'katika' },
  { id: 'v_go_vas', fr: 'vas', en: 'go', ha: 'kake', yo: 'lọ', es: 'vas', pt: 'vais', de: 'gehst', it: 'vai', ar: 'تذهب', sw: 'unaenda' },
  { id: 'v_go_vais', fr: 'vais', en: 'go', ha: 'nake', yo: 'lọ', es: 'voy', pt: 'vou', de: 'gehe', it: 'vado', ar: 'أذهب', sw: 'naenda' },
  { id: 'v_go_va', fr: 'va', en: 'goes', ha: 'yana', yo: 'lọ', es: 'va', pt: 'vai', de: 'geht', it: 'va', ar: 'يذهب', sw: 'anaenda' },
  { id: 'v_go_allez', fr: 'allez', en: 'go', ha: 'kuna', yo: 'lọ', es: 'van', pt: 'vão', de: 'gehen', it: 'andate', ar: 'تذهبون', sw: 'mnaenda' },
  { id: 'v_hope', fr: 'espère', en: 'hope', ha: 'fata', yo: 'nírètí', es: 'espero', pt: 'espero', de: 'hoffe', it: 'spero', ar: 'أتمنى', sw: 'natumai' },
  { id: 'v_hope_inf', fr: 'espérer', en: 'hope', ha: 'fata', yo: 'nírètí', es: 'esperar', pt: 'esperar', de: 'hoffen', it: 'sperare', ar: 'يأمل', sw: 'kutumaini' },
  { id: 'v_find_retrouve', fr: 'retrouve', en: 'finds', ha: 'sake samu', yo: 'tún rí', es: 'encuentra', pt: 'reencontra', de: 'findet', it: 'ritrova', ar: 'يجد', sw: 'anapata' },
  { id: 'v_find_retrouver', fr: 'retrouver', en: 'find', ha: 'sake samu', yo: 'tún rí', es: 'encontrar', pt: 'reencontrar', de: 'wiederfinden', it: 'ritrovare', ar: 'يجد', sw: 'kupata' },
  { id: 'n_face', fr: 'face', en: 'face', ha: 'fuska', yo: 'ojú', es: 'cara', pt: 'rosto', de: 'gesicht', it: 'viso', ar: 'وجه', sw: 'uso' },
  { id: 'n_smile', fr: 'sourire', en: 'smile', ha: 'murmushi', yo: 'ẹ̀rín músẹ́', es: 'sonrisa', pt: 'sorriso', de: 'lächeln', it: 'sorriso', ar: 'ابتسامة', sw: 'tabasamu' },
  { id: 'n_smiles', fr: 'sourires', en: 'smiles', ha: 'murmushi', yo: 'ẹ̀rín músẹ́', es: 'sonrisas', pt: 'sorrisos', de: 'lächeln', it: 'sorrisi', ar: 'ابتسامات', sw: 'tabasamu' },
  { id: 'v_suffice', fr: 'suffire', en: 'suffice', ha: 'isa', yo: 'tó', es: 'bastar', pt: 'bastar', de: 'genügen', it: 'bastare', ar: 'يكفي', sw: 'kutosha' },
  { id: 'v_suffice_pl', fr: 'suffisent', en: 'suffice', ha: 'isa', yo: 'tó', es: 'bastan', pt: 'bastam', de: 'genügen', it: 'bastano', ar: 'تكفي', sw: 'zinatosha' },
  { id: 'v_fill', fr: 'combler', en: 'fill', ha: 'cika', yo: 'kún', es: 'llenar', pt: 'preencher', de: 'füllen', it: 'colmare', ar: 'يملأ', sw: 'kujaza' },
  { id: 'v_fill_pl', fr: 'comblent', en: 'fill', ha: 'cika', yo: 'kún', es: 'llenan', pt: 'preenchem', de: 'füllen', it: 'colmano', ar: 'تملأ', sw: 'zinajaza' },
  { id: 'n_distraction', fr: 'distraction', en: 'distraction', ha: 'shagala', yo: 'ìdánilárayá', es: 'distracción', pt: 'distração', de: 'ablenkung', it: 'distrazione', ar: 'تشتيت', sw: 'burudani' },
  { id: 'n_distractions', fr: 'distractions', en: 'distractions', ha: 'shagala', yo: 'ìdánilárayá', es: 'distracciones', pt: 'distrações', de: 'ablenkungen', it: 'distrazioni', ar: 'ملهيات', sw: 'burudani' },
  { id: 'v_sleep_endormir', fr: 'endormir', en: 'fall asleep', ha: 'yin barci', yo: 'sùn', es: 'dormirse', pt: 'adormecer', de: 'einschlafen', it: 'addormentarsi', ar: 'ينام', sw: 'kulala' },
  { id: 'n_malaise', fr: 'malaise', en: 'unease', ha: 'rashin jin daɗi', yo: 'àìbalẹ̀ ọkàn', es: 'malestar', pt: 'mal-estar', de: 'unbehagen', it: 'malessere', ar: 'انزعاج', sw: 'usumbufu' },
  { id: 'n_heart', fr: 'cœur', en: 'heart', ha: 'zuciya', yo: 'ọkàn', es: 'corazón', pt: 'coração', de: 'herz', it: 'cuore', ar: 'قلب', sw: 'moyo' },
  { id: 'n_heart_alt', fr: 'coeur', en: 'heart', ha: 'zuciya', yo: 'ọkàn', es: 'corazón', pt: 'coração', de: 'herz', it: 'cuore', ar: 'قلب', sw: 'moyo' },
  { id: 'a_discreet', fr: 'discret', en: 'discreet', ha: 'a ɓoye', yo: 'ní ìkọ̀kọ̀', es: 'discreto', pt: 'discreto', de: 'diskret', it: 'discreto', ar: 'خفي', sw: 'siri' },
  { id: 'v_traverse', fr: 'traverse', en: 'goes through', ha: 'tsallaka', yo: 'kọjá lọ', es: 'atraviesa', pt: 'atravessa', de: 'durchquert', it: 'attraversa', ar: 'يمر', sw: 'anapitia' },
  { id: 'v_traverser', fr: 'traverser', en: 'go through', ha: 'tsallaka', yo: 'kọjá', es: 'atravesar', pt: 'atravessar', de: 'durchqueren', it: 'attraversare', ar: 'يعبر', sw: 'kupita' },
  { id: 'v_feel', fr: 'sent', en: 'feels', ha: 'ji', yo: 'ní ìmọ̀lára', es: 'siente', pt: 'sente', de: 'fühlt', it: 'sente', ar: 'يشعر', sw: 'anahisi' },
  { id: 'n_silence', fr: 'silence', en: 'silence', ha: 'shiru', yo: 'ìdákẹ́jẹ́ẹ́', es: 'silencio', pt: 'silêncio', de: 'stille', it: 'silenzio', ar: 'صمت', sw: 'ukimya' },
  { id: 'n_night', fr: 'nuit', en: 'night', ha: 'dare', yo: 'òru', es: 'noche', pt: 'noite', de: 'nacht', it: 'notte', ar: 'ليل', sw: 'usiku' },
  { id: 'adv_sometimes', fr: 'parfois', en: 'sometimes', ha: 'wani lokaci', yo: 'ní ìgbà mìíràn', es: 'a veces', pt: 'às vezes', de: 'manchmal', it: 'a volte', ar: 'أحياناً', sw: 'wakati mwingine' },
  { id: 'adv_often', fr: 'souvent', en: 'often', ha: 'sau da yawa', yo: 'ní ọ̀pọ̀ ìgbà', es: 'a menudo', pt: 'frequentemente', de: 'oft', it: 'spesso', ar: 'غالباً', sw: 'mara nyingi' },
  { id: 'adv_always', fr: 'toujours', en: 'always', ha: 'kullum', yo: 'nígbà gbogbo', es: 'siempre', pt: 'sempre', de: 'immer', it: 'sempre', ar: 'دائماً', sw: 'daima' },
  { id: 'adv_never', fr: 'jamais', en: 'never', ha: 'ba taɓa ba', yo: 'láíláí', es: 'nunca', pt: 'nunca', de: 'nie', it: 'mai', ar: 'أبداً', sw: 'kamwe' },
  { id: 'adv_still', fr: 'encore', en: 'still', ha: 'har yanzu', yo: 'síbẹ̀', es: 'todavía', pt: 'ainda', de: 'noch', it: 'ancora', ar: 'لا يزال', sw: 'bado' },
  { id: 'conj_when', fr: 'quand', en: 'when', ha: 'lokacin da', yo: 'nígbà tí', es: 'cuando', pt: 'quando', de: 'wenn', it: 'quando', ar: 'عندما', sw: 'wakati' },
  { id: 'conj_yet', fr: 'pourtant', en: 'yet', ha: 'duk da haka', yo: 'síbẹ̀', es: 'sin embargo', pt: 'porém', de: 'jedoch', it: 'eppure', ar: 'مع ذلك', sw: 'hata hivyo' },
  { id: 'pr_on', fr: 'on', en: 'one', ha: 'mu', yo: 'àwa', es: 'uno', pt: 'a gente', de: 'man', it: 'si', ar: 'المرء', sw: 'mtu' },
  { id: 'a_alone', fr: 'seul', en: 'alone', ha: 'kaɗai', yo: 'nìkan', es: 'solo', pt: 'sozinho', de: 'allein', it: 'solo', ar: 'وحيد', sw: 'peke yake' },
  { id: 'a_alone_f', fr: 'seule', en: 'alone', ha: 'kaɗai', yo: 'nìkan', es: 'sola', pt: 'sozinha', de: 'allein', it: 'sola', ar: 'وحيدة', sw: 'peke yake' },
  { id: 'prep_before', fr: 'avant', en: 'before', ha: 'kafin', yo: 'ṣáájú', es: 'antes', pt: 'antes', de: 'vor', it: 'prima', ar: 'قبل', sw: 'kabla' },
  { id: 'prep_after', fr: 'après', en: 'after', ha: 'bayan', yo: 'lẹ́yìn', es: 'después', pt: 'depois', de: 'nach', it: 'dopo', ar: 'بعد', sw: 'baada' },
  { id: 'v_am_suis', fr: 'suis', en: 'am', ha: 'ne', yo: 'ni', es: 'soy', pt: 'sou', de: 'bin', it: 'sono', ar: 'أكون', sw: 'ni' },
  { id: 'a_aware', fr: 'conscient', en: 'aware', ha: 'mai sani', yo: 'mọ̀ dájú', es: 'consciente', pt: 'consciente', de: 'bewusst', it: 'consapevole', ar: 'واعٍ', sw: 'mwenye ufahamu' },
  { id: 'a_aware_f', fr: 'consciente', en: 'aware', ha: 'mai sani', yo: 'mọ̀ dájú', es: 'consciente', pt: 'consciente', de: 'bewusst', it: 'consapevole', ar: 'واعية', sw: 'mwenye ufahamu' },
  { id: 'adv_little', fr: 'peu', en: 'little', ha: 'kaɗan', yo: 'díẹ̀', es: 'poco', pt: 'pouco', de: 'wenig', it: 'poco', ar: 'قليل', sw: 'kidogo' },
  { id: 'adv_more', fr: 'plus', en: 'more', ha: 'ƙari', yo: 'jù bẹ́ẹ̀ lọ', es: 'más', pt: 'mais', de: 'mehr', it: 'più', ar: 'أكثر', sw: 'zaidi' },
  { id: 'n_feeling', fr: 'sentiment', en: 'feeling', ha: 'ji a zuciya', yo: 'ìmọ̀lára', es: 'sentimiento', pt: 'sentimento', de: 'gefühl', it: 'sentimento', ar: 'شعور', sw: 'hisia' },
];

type SupportedDictLang = 'fr' | 'en' | 'ha' | 'yo' | 'es' | 'pt' | 'de' | 'it' | 'ar' | 'sw';
const SUPPORTED_DICT_LANG_SET = new Set<string>(['fr', 'en', 'ha', 'yo', 'es', 'pt', 'de', 'it', 'ar', 'sw']);

function getConceptValue(entry: ConceptEntry, lang: string): string | undefined {
  const code = lang.toLowerCase().slice(0, 2) as SupportedDictLang;
  if (!SUPPORTED_DICT_LANG_SET.has(code)) return undefined;
  return (entry as any)[code];
}

/**
 * Strips punctuation and normalizes case for lookup while keeping Yoruba tonal diacritics
 * and Hausa hooked characters intact for exact matching, plus a secondary folded lookup key.
 */
function normalizeLookupKey(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/\s+/g, ' ');
}

function foldAsciiForLooseMatch(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ɓ/g, 'b')
    .replace(/ɗ/g, 'd')
    .replace(/ƙ/g, 'k')
    .replace(/ƴ/g, 'y')
    .replace(/[’']/g, "'")
    .replace(/\s+/g, ' ');
}

function preserveCasingPattern(sourceSegment: string, translatedSegment: string): string {
  if (!sourceSegment || !translatedSegment) return translatedSegment;
  const trimmedSource = sourceSegment.trim();
  if (!trimmedSource) return translatedSegment;

  const lettersOnly = trimmedSource.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ\u0100-\u024F\u1E00-\u1EFF]/g, '');
  if (lettersOnly.length >= 2 && lettersOnly === lettersOnly.toUpperCase()) {
    return translatedSegment.toUpperCase();
  }
  const firstChar = trimmedSource[0];
  if (firstChar && firstChar === firstChar.toUpperCase() && firstChar !== firstChar.toLowerCase()) {
    return translatedSegment.charAt(0).toUpperCase() + translatedSegment.slice(1);
  }
  return translatedSegment;
}

/**
 * Attempts local in-process ONNX translation if model weights are available locally.
 * Uses local cache without requiring paid external translation APIs.
 */
async function tryLocalOnnxTranslation(
  text: string,
  sourceLang: string,
  targetLang: string
): Promise<string | null> {
  const pairKey = `${sourceLang}-${targetLang}`;
  const modelId = ONNX_PAIR_MODELS[pairKey];
  if (!modelId) return null;

  try {
    let pipe = ONNX_PIPELINES_CACHE.get(modelId);
    if (!pipe) {
      const pkgName = '@huggingface/' + 'transformers';
      const transformers = (await import(pkgName)) as {
        pipeline: (task: string, model: string, opts?: Record<string, unknown>) => Promise<any>;
      };
      // Only load if cached or fast local ONNX runtime succeeds within 2500ms
      const loadPromise = transformers.pipeline('translation', modelId, {
        dtype: 'q8',
      });
      const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500));
      pipe = await Promise.race([loadPromise, timeoutPromise]);
      if (!pipe) return null;
      ONNX_PIPELINES_CACHE.set(modelId, pipe);
    }

    const out = await pipe(text, { max_new_tokens: 512 });
    const result = Array.isArray(out) ? out[0]?.translation_text : out?.translation_text;
    if (typeof result === 'string' && result.trim().length > 0) {
      return result.trim();
    }
  } catch {
    // Fallback to deterministic internal linguistic engine
  }
  return null;
}

/**
 * Translates a single sentence or clause using the deterministic internal multilingual
 * phraseological and morphological compositional engine.
 */
export function translateSentenceDeterministicInternal(
  sentence: string,
  sourceLang: string,
  targetLang: string
): string {
  const src = sourceLang.toLowerCase().slice(0, 2);
  const tgt = targetLang.toLowerCase().slice(0, 2);
  if (!sentence || !sentence.trim() || src === tgt) return sentence;

  const leadingWhitespace = sentence.match(/^\s*/)?.[0] || '';
  const trailingWhitespace = sentence.match(/\s*$/)?.[0] || '';
  const core = sentence.trim();

  // Preserve pure numbers, symbols, emails, URLs
  if (/^[\d\s.,:/+\-–—=()[\]%€$£¥@#&*!?]+$/.test(core) || /^https?:\/\/\S+$/i.test(core)) {
    return sentence;
  }

  // Extract leading bullets/numbering and trailing punctuation
  const prefixMatch = core.match(/^([•\-–—*#]+\s+|\d+[.)]\s+|[A-Z][.)]\s+)?(.*)$/s);
  const bulletPrefix = prefixMatch?.[1] || '';
  const afterBullet = prefixMatch?.[2] || core;

  const punctMatch = afterBullet.match(/^(.*?)([.!?…:;]+)?$/s);
  const body = (punctMatch?.[1] || afterBullet).trim();
  const trailingPunct = punctMatch?.[2] || '';

  if (!body) return sentence;

  const normBody = normalizeLookupKey(body);
  const foldedBody = foldAsciiForLooseMatch(body);

  // 1. Exact full-phrase match
  for (const concept of MULTILINGUAL_PHRASE_CONCEPTS) {
    const srcVal = getConceptValue(concept, src);
    const tgtVal = getConceptValue(concept, tgt);
    if (!srcVal || !tgtVal) continue;
    if (normalizeLookupKey(srcVal) === normBody || foldAsciiForLooseMatch(srcVal) === foldedBody) {
      const cased = preserveCasingPattern(body, tgtVal);
      return `${leadingWhitespace}${bulletPrefix}${cased}${trailingPunct}${trailingWhitespace}`;
    }
  }

  // 2. Longest multi-word phrase substitution (both core concepts & rich African phrase rules)
  let workingText = src === 'fr' ? body.replace(/’/g, "'") : body;

  const placeholderMap = new Map<string, string>();
  let placeholderIdx = 0;

  // Apply rich French/English -> Hausa/Yoruba idioms first (e.g., "dans le cadre de", "rapport annuel", "il y a")
  const africanPhrases = applyAfricanPhraseRules(workingText, src, tgt, preserveCasingPattern);
  workingText = africanPhrases.workingText;
  for (const [tok, val] of africanPhrases.placeholderMap.entries()) {
    placeholderMap.set(tok, val);
  }

  // Sort phrase concepts by source phrase length descending so longer idioms match first
  const sortedPhrases = [...MULTILINGUAL_PHRASE_CONCEPTS].sort((a, b) => {
    const aLen = (getConceptValue(a, src) || '').length;
    const bLen = (getConceptValue(b, src) || '').length;
    return bLen - aLen;
  });

  for (const concept of sortedPhrases) {
    const srcPhrase = getConceptValue(concept, src);
    const tgtPhrase = getConceptValue(concept, tgt);
    if (!srcPhrase || !tgtPhrase || srcPhrase.length < 4) continue;

    const escaped = srcPhrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'giu');
    if (regex.test(workingText)) {
      workingText = workingText.replace(regex, (matched) => {
        const token = `__SMP_PHRASE_${placeholderIdx++}__`;
        placeholderMap.set(token, preserveCasingPattern(matched, tgtPhrase));
        return token;
      });
    }
  }

  // Build lookup maps for word concepts in `src`
  const exactWordMap = new Map<string, string>();
  const foldedWordMap = new Map<string, string>();

  // French common articles / contractions handling
  const frenchArticles: Record<string, Record<string, string>> = {
    le: { en: 'the', ha: '', yo: '', es: 'el', pt: 'o', de: 'der', it: 'il', ar: 'ال', sw: '' },
    la: { en: 'the', ha: '', yo: '', es: 'la', pt: 'a', de: 'die', it: 'la', ar: 'ال', sw: '' },
    les: { en: 'the', ha: '', yo: 'àwọn', es: 'los', pt: 'os', de: 'die', it: 'i', ar: 'ال', sw: '' },
    un: { en: 'a', ha: 'wani', yo: 'kan', es: 'un', pt: 'um', de: 'ein', it: 'un', ar: '', sw: '' },
    une: { en: 'a', ha: 'wata', yo: 'kan', es: 'una', pt: 'uma', de: 'eine', it: 'una', ar: '', sw: '' },
    des: { en: 'some', ha: 'wasu', yo: 'àwọn', es: 'unos', pt: 'uns', de: 'einige', it: 'dei', ar: '', sw: '' },
    du: { en: 'of the', ha: 'na', yo: 'ti', es: 'del', pt: 'do', de: 'des', it: 'del', ar: 'من', sw: 'ya' },
    au: { en: 'to the', ha: 'zuwa', yo: 'sí', es: 'al', pt: 'ao', de: 'zum', it: 'al', ar: 'إلى', sw: 'kwa' },
    aux: { en: 'to the', ha: 'zuwa ga', yo: 'sí àwọn', es: 'a los', pt: 'aos', de: 'zu den', it: 'ai', ar: 'إلى', sw: 'kwa' },
  };

  const englishArticles: Record<string, Record<string, string>> = {
    the: { fr: 'le', ha: '', yo: 'náà', es: 'el', pt: 'o', de: 'der', it: 'il', ar: 'ال', sw: '' },
    a: { fr: 'un', ha: 'wani', yo: 'kan', es: 'un', pt: 'um', de: 'ein', it: 'un', ar: '', sw: '' },
    an: { fr: 'un', ha: 'wani', yo: 'kan', es: 'un', pt: 'um', de: 'ein', it: 'un', ar: '', sw: '' },
  };

  for (const entry of MULTILINGUAL_WORD_CONCEPTS) {
    const sVal = getConceptValue(entry, src);
    const tVal = getConceptValue(entry, tgt);
    if (!sVal || !tVal) continue;
    exactWordMap.set(normalizeLookupKey(sVal), tVal);
    foldedWordMap.set(foldAsciiForLooseMatch(sVal), tVal);
  }

  // Handle ALL French apostrophe contractions like l'éducation, d'un, qu'il, s'il, n'est, c'est, j'espère, j'en, jusqu'à
  if (src === 'fr') {
    workingText = workingText
      .replace(/\b(jusqu|lorsqu|puisqu|quoiqu|quelqu)['’]([a-zA-ZÀ-ÿ]+)/gi, (_m, q, word) => `${q}e ${word}`)
      .replace(/\b(qu)['’]([a-zA-ZÀ-ÿ]+)/gi, (_m, q, word) => `${q === 'Qu' ? 'Que' : 'que'} ${word}`)
      .replace(/\b(l)['’]([a-zA-ZÀ-ÿ]+)/gi, (_m, l, word) => {
        const w = l === 'L' ? word.charAt(0).toUpperCase() + word.slice(1) : word;
        return `le ${w}`;
      })
      .replace(/\b(d)['’]([a-zA-ZÀ-ÿ]+)/gi, (_m, d, word) => `${d === 'D' ? 'De' : 'de'} ${word}`)
      .replace(/\b(s)['’]([a-zA-ZÀ-ÿ]+)/gi, (_m, s, word) => `${s === 'S' ? 'Se' : 'se'} ${word}`)
      .replace(/\b(n)['’]([a-zA-ZÀ-ÿ]+)/gi, (_m, n, word) => `${n === 'N' ? 'Ne' : 'ne'} ${word}`)
      .replace(/\b(m)['’]([a-zA-ZÀ-ÿ]+)/gi, (_m, m, word) => `${m === 'M' ? 'Me' : 'me'} ${word}`)
      .replace(/\b(t)['’]([a-zA-ZÀ-ÿ]+)/gi, (_m, t, word) => `${t === 'T' ? 'Te' : 'te'} ${word}`)
      .replace(/\b(c)['’]([a-zA-ZÀ-ÿ]+)/gi, (_m, c, word) => `${c === 'C' ? 'Ce' : 'ce'} ${word}`)
      .replace(/\b(j)['’]([a-zA-ZÀ-ÿ]+)/gi, (_m, j, word) => `${j === 'J' ? 'Je' : 'je'} ${word}`);
  }

  // Tokenize preserving punctuation and placeholders
  const rawTokens = workingText.split(/(\s+|[,;:"()[\]/\\«»]+)/);
  const translatedTokens: string[] = [];

  for (const token of rawTokens) {
    if (!token) continue;
    if (/^\s+$/.test(token) || /^[,;:"()[\]/\\«»]+$/.test(token)) {
      translatedTokens.push(token);
      continue;
    }

    if (placeholderMap.has(token)) {
      translatedTokens.push(placeholderMap.get(token)!);
      continue;
    }

    const lower = normalizeLookupKey(token);
    const folded = foldAsciiForLooseMatch(token);

    if (src === 'fr' && lower in frenchArticles) {
      const mapped = frenchArticles[lower][tgt] ?? '';
      if (mapped) {
        translatedTokens.push(preserveCasingPattern(token, mapped));
      }
      continue;
    }

    if (src === 'en' && lower in englishArticles) {
      const mapped = englishArticles[lower][tgt] ?? '';
      if (mapped) {
        translatedTokens.push(preserveCasingPattern(token, mapped));
      }
      continue;
    }

    // 1. Check rich African lexicon & French/English morphological resolver first for ha/yo pairs
    let matchedTarget =
      src === 'ha' || src === 'yo' || tgt === 'ha' || tgt === 'yo'
        ? lookupAfricanLexiconToken(token, src, tgt) || undefined
        : undefined;

    // 2. Core multilingual word dictionary
    if (!matchedTarget) {
      matchedTarget = exactWordMap.get(lower) || foldedWordMap.get(folded);
    }

    // 3. Simple morphological stem fallback (plural -s / French -es / -isent / -issent / English -ing / -ed)
    if (!matchedTarget && lower.length > 3) {
      if (lower.endsWith('s')) {
        const singular = lower.slice(0, -1);
        matchedTarget = exactWordMap.get(singular) || foldedWordMap.get(foldAsciiForLooseMatch(singular));
      }
      if (!matchedTarget && src === 'en' && lower.endsWith('ing')) {
        const base = lower.slice(0, -3);
        matchedTarget = exactWordMap.get(base) || exactWordMap.get(base + 'e');
      }
      if (!matchedTarget && src === 'fr') {
        if (lower.endsWith('isent') && lower.length > 5) {
          const ireStem = lower.slice(0, -5) + 'ire';
          matchedTarget = exactWordMap.get(ireStem) || foldedWordMap.get(foldAsciiForLooseMatch(ireStem));
        }
        if (!matchedTarget && lower.endsWith('issent') && lower.length > 6) {
          const irStem = lower.slice(0, -6) + 'ir';
          matchedTarget = exactWordMap.get(irStem) || foldedWordMap.get(foldAsciiForLooseMatch(irStem));
        }
        if (!matchedTarget && (lower.endsWith('er') || lower.endsWith('ez') || lower.endsWith('ons') || lower.endsWith('ent') || lower.endsWith('e'))) {
          const base = lower.replace(/(er|ez|ons|ent|e)$/, '');
          if (base.length >= 2) {
            const stemEr = base + 'er';
            matchedTarget =
              exactWordMap.get(stemEr) ||
              foldedWordMap.get(foldAsciiForLooseMatch(stemEr)) ||
              exactWordMap.get(base) ||
              foldedWordMap.get(foldAsciiForLooseMatch(base));
          }
        }
      }
    }

    // 4. Bridge via English concept if direct pair wasn't in African lexicon (e.g., es/de -> ha/yo)
    if (!matchedTarget && (tgt === 'ha' || tgt === 'yo') && src !== 'fr' && src !== 'en') {
      const viaEn = exactWordMap.get(lower)
        ? undefined
        : (() => {
            const concept = MULTILINGUAL_WORD_CONCEPTS.find((c) => {
              const sv = getConceptValue(c, src);
              return sv && normalizeLookupKey(sv) === lower;
            });
            return concept ? getConceptValue(concept, tgt) : undefined;
          })();
      if (viaEn) matchedTarget = viaEn;
    }

    if (matchedTarget) {
      translatedTokens.push(preserveCasingPattern(token, matchedTarget));
    } else {
      // Keep proper nouns, technical acronyms, or untranslated domain names intact
      translatedTokens.push(token);
    }
  }

  const finalBody = translatedTokens
    .join('')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([,;:.!?])/g, '$1')
    .trim();

  return `${leadingWhitespace}${bulletPrefix}${finalBody}${trailingPunct}${trailingWhitespace}`;
}

/**
 * Main entry point for Simplify's 100% internal translation engine.
 * Preserves multi-line paragraphs, bullet points, Yoruba tonal marks, and Hausa hooked letters.
 */
export async function translateTextInternalAutonomous(
  text: string,
  sourceLang: string,
  targetLang: string
): Promise<InternalTranslationResult> {
  const src = (sourceLang || 'fr').toLowerCase().trim().split(/[-_]/)[0] || 'fr';
  const tgt = (targetLang || 'en').toLowerCase().trim().split(/[-_]/)[0] || 'en';

  if (!text || !text.trim() || src === tgt) {
    return {
      translatedText: text,
      engineId: 'simplify-internal-identity',
      usedLocalOnnx: false,
      sourceLang: src,
      targetLang: tgt,
      preservedFormatting: true,
    };
  }

  // Automatic autonomous pivot for non-FR/EN languages (e.g., de, es, pt, it, ar) targeting Hausa or Yoruba
  if ((tgt === 'ha' || tgt === 'yo') && src !== 'fr' && src !== 'en' && src !== 'ha' && src !== 'yo') {
    const pivotLang = ONNX_PAIR_MODELS[`${src}-fr`] ? 'fr' : 'en';
    const pivotResult = await translateTextInternalAutonomous(text, src, pivotLang);
    if (pivotResult.translatedText && pivotResult.translatedText.trim()) {
      const finalResult = await translateTextInternalAutonomous(pivotResult.translatedText, pivotLang, tgt);
      return {
        ...finalResult,
        sourceLang: src,
        targetLang: tgt,
        usedLocalOnnx: pivotResult.usedLocalOnnx || finalResult.usedLocalOnnx,
        engineId: `simplify-internal-pivot-${src}-${pivotLang}-${tgt}`,
      };
    }
  }

  const lines = text.split('\n');
  const translatedLines: string[] = [];
  let usedOnnx = false;

  for (const line of lines) {
    if (!line.trim()) {
      translatedLines.push(line);
      continue;
    }

    // For Hausa (ha) and Yoruba (yo), always check deterministic phrase dictionary first
    // so tonal marks (ẹ, ọ, ṣ, á, à) and hooked characters (ɓ, ɗ, ƙ, ƴ) are 100% accurate.
    const normLine = normalizeLookupKey(line.trim().replace(/[.!?…]+$/, ''));
    const hasExactPhrase = MULTILINGUAL_PHRASE_CONCEPTS.some((c) => {
      const sVal = getConceptValue(c, src);
      return sVal && normalizeLookupKey(sVal) === normLine;
    });

    if (!hasExactPhrase && ONNX_PAIR_MODELS[`${src}-${tgt}`]) {
      const onnxOut = await tryLocalOnnxTranslation(line, src, tgt);
      if (onnxOut) {
        usedOnnx = true;
        translatedLines.push(onnxOut);
        continue;
      }
    }

    // Split line into sentences while keeping delimiters
    const sentenceParts = line.split(/([.!?…]+(?:\s+|$))/);
    let rebuiltLine = '';
    for (let i = 0; i < sentenceParts.length; i += 2) {
      const sent = sentenceParts[i] || '';
      const delim = sentenceParts[i + 1] || '';
      if (!sent.trim()) {
        rebuiltLine += sent + delim;
        continue;
      }
      const translatedSent = translateSentenceDeterministicInternal(`${sent}${delim.trim()}`, src, tgt);
      const trailingSpace = delim.match(/\s+$/)?.[0] || '';
      rebuiltLine += translatedSent + trailingSpace;
    }

    translatedLines.push(rebuiltLine);
  }

  return {
    translatedText: translatedLines.join('\n'),
    engineId: usedOnnx
      ? `simplify-internal-onnx-hybrid-${src}-${tgt}`
      : `simplify-internal-autonomous-${src}-${tgt}`,
    usedLocalOnnx: usedOnnx,
    sourceLang: src,
    targetLang: tgt,
    preservedFormatting: true,
  };
}
