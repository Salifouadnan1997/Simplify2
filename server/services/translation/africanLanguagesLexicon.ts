/**
 * SIMPLIFY AUTONOMOUS AFRICAN LANGUAGES LEXICON & MORPHOLOGICAL RESOLVER (HAUSA & YORUBA)
 * 100% internal bilingual/trilingual engine for French (fr) & English (en) <-> Hausa (ha) & Yoruba (yo).
 * Preserves authentic Hausa hooked letters (ɓ, ɗ, ƙ, ƴ) and Yoruba subdots/tonal diacritics (ẹ, ọ, ṣ, á, à, é, è, etc.).
 * Zero external paid translation APIs.
 */

export interface AfricanPhraseRule {
  fr: string[];
  en: string[];
  ha: string;
  yo: string;
}

export interface AfricanWordTuple {
  fr: string[];
  en: string[];
  ha: string;
  yo: string;
}

/**
 * Multi-word phrases & idioms sorted longest-first during matching so full grammatical
 * constructions translate naturally before single-word lookup.
 */
export const AFRICAN_PHRASE_RULES: AfricanPhraseRule[] = [
  { fr: ['dans le cadre de', 'dans le cadre du', 'dans le cadre des'], en: ['as part of', 'within the framework of'], ha: 'a cikin tsarin', yo: 'lábẹ́ ètò' },
  { fr: ['en ce qui concerne', 'quant à', 'à propos de'], en: ['regarding', 'concerning', 'about'], ha: 'dangane da', yo: 'nípa' },
  { fr: ['par conséquent', 'en conséquence', 'c’est pourquoi', "c'est pourquoi"], en: ['therefore', 'consequently', 'that is why'], ha: 'saboda haka', yo: 'nítorí náà' },
  { fr: ['de plus', 'en outre', 'par ailleurs'], en: ['moreover', 'furthermore', 'in addition'], ha: 'bayan haka', yo: 'ní àfikún' },
  { fr: ['par contre', 'en revanche', 'cependant', 'toutefois', 'néanmoins'], en: ['however', 'on the other hand', 'nevertheless'], ha: 'duk da haka', yo: 'síbẹ̀síbẹ̀' },
  { fr: ['en effet', 'en fait', 'en réalité'], en: ['indeed', 'in fact', 'actually'], ha: 'hakika', yo: 'lótìítọ́' },
  { fr: ['par exemple', 'à titre d’exemple', "à titre d'exemple"], en: ['for example', 'for instance'], ha: 'misali', yo: 'fún àpẹẹrẹ' },
  { fr: ['afin de', 'dans le but de', 'pour que'], en: ['in order to', 'so that'], ha: 'domin', yo: 'láti lè' },
  { fr: ['grâce à', 'à cause de', 'en raison de'], en: ['thanks to', 'because of', 'due to'], ha: 'saboda', yo: 'nítorí' },
  { fr: ['mise en place', 'mise en œuvre', 'mise en oeuvre'], en: ['implementation', 'setting up'], ha: 'aiwatarwa', yo: 'ìmúṣẹ' },
  { fr: ['prise en charge', 'prise en compte'], en: ['support', 'taking into account'], ha: 'kulawa', yo: 'ìtọ́jú' },
  { fr: ['développement durable'], en: ['sustainable development'], ha: 'ci gaba mai ɗorewa', yo: 'ìdàgbàsókè alágbéró' },
  { fr: ['rapport annuel'], en: ['annual report'], ha: 'rahoto na shekara-shekara', yo: 'ìròyìn ọdọọdún' },
  { fr: ['intelligence artificielle'], en: ['artificial intelligence'], ha: 'basirar wucin gadi', yo: 'ọgbọ́n àtọwọ́dá' },
  { fr: ['ressources humaines'], en: ['human resources'], ha: 'ma’aikata', yo: 'àwọn òṣìṣẹ́' },
  { fr: ['chiffre d’affaires', "chiffre d'affaires"], en: ['turnover', 'revenue'], ha: 'jimillar kuɗin shiga', yo: 'àpapọ̀ owó tí ó wọlé' },
  { fr: ['base de données'], en: ['database'], ha: 'rumbun bayanai', yo: 'ibùdó ìfipamọ́ ìsọfúnni' },
  { fr: ['pièce jointe', 'pièces jointes'], en: ['attachment', 'attached file'], ha: 'takardar da aka haɗa', yo: 'àkọsílẹ̀ àfikún' },
  { fr: ['compte rendu', 'procès-verbal'], en: ['minutes', 'summary report'], ha: 'taƙaitaccen rahoton taro', yo: 'àkọsílẹ̀ ìpàdé' },
  { fr: ['service client', 'service clientèle'], en: ['customer service'], ha: 'hidimar abokan ciniki', yo: 'iṣẹ́ ìtọ́jú oníbàárà' },
  { fr: ['mode d’emploi', "mode d'emploi"], en: ['user manual', 'instructions'], ha: 'jagorar amfani', yo: 'ìtọ́sọ́nà ìlò' },
  { fr: ['droit d’auteur', "droit d'auteur"], en: ['copyright'], ha: 'haƙƙin mallaka', yo: 'ẹ̀tọ́ oníwèé' },
  { fr: ['conditions générales'], en: ['terms and conditions'], ha: 'ƙa’idojin amfani', yo: 'àwọn òfin àti ìlànà' },
  { fr: ['politique de confidentialité'], en: ['privacy policy'], ha: 'tsarin sirri', yo: 'ìlànà àṣírí' },
  { fr: ['sécurité informatique', 'cybersécurité'], en: ['cybersecurity'], ha: 'tsaron yanar gizo', yo: 'ààbò ẹ̀rọ ayélujára' },
  { fr: ['il y a', 'il existe'], en: ['there is', 'there are'], ha: 'akwai', yo: 'ó wà' },
  { fr: ["il n'y a pas", 'il n’y a pas'], en: ['there is no', 'there are no'], ha: 'babu', yo: 'kò sí' },
  { fr: ["il s'agit de", 'il s’agit de'], en: ['it is about', 'this concerns'], ha: 'wannan yana magana kan', yo: 'ó jẹ́ nípa' },
  { fr: ['il faut', 'il est nécessaire de'], en: ['it is necessary to', 'one must'], ha: 'dole ne a', yo: 'ó ṣe dandan láti' },
  { fr: ["c'est", 'c’est', 'cela est'], en: ['it is', 'that is'], ha: 'shi ne', yo: 'ó jẹ́' },
  { fr: ["ce n'est pas", 'ce n’est pas'], en: ['it is not', 'that is not'], ha: 'ba haka ba ne', yo: 'kì í ṣe bẹ́ẹ̀' },
  { fr: ["c'est-à-dire", 'c’est-à-dire'], en: ['that is to say', 'meaning'], ha: 'wato', yo: 'ìyẹn ni pé' },
  { fr: ['tout le monde', 'tous les gens'], en: ['everyone', 'everybody'], ha: 'kowa', yo: 'gbogbo ènìyàn' },
  { fr: ['tous les jours', 'chaque jour'], en: ['every day', 'daily'], ha: 'kowace rana', yo: 'lojoojúmọ́' },
  { fr: ['la plupart des', 'la majorité des'], en: ['most of the', 'the majority of'], ha: 'mafi yawan', yo: 'ọ̀pọ̀lọpọ̀' },
  { fr: ['beaucoup de', 'énormément de', 'de nombreux', 'de nombreuses'], en: ['a lot of', 'many', 'numerous'], ha: 'da yawa', yo: 'ọ̀pọ̀lọpọ̀' },
  { fr: ['un peu de', 'quelques'], en: ['a little', 'some', 'a few'], ha: 'kaɗan', yo: 'díẹ̀' },
  { fr: ['à partir de', 'dès'], en: ['from', 'starting from'], ha: 'daga', yo: 'láti' },
  { fr: ["jusqu'à", 'jusqu’à', 'jusque'], en: ['until', 'up to'], ha: 'har zuwa', yo: 'títí di' },
  { fr: ['au cours de', 'pendant', 'durant'], en: ['during', 'throughout'], ha: 'a lokacin', yo: 'ní àkókò' },
  { fr: ['au niveau de', 'sur le plan de'], en: ['at the level of', 'in terms of'], ha: 'a matakin', yo: 'ní ìpele' },
  { fr: ['par rapport à', 'vis-à-vis de'], en: ['compared to', 'with respect to'], ha: 'dangane da', yo: 'ní ìfiwéra pẹ̀lú' },
  { fr: ['en cours', 'actuellement'], en: ['in progress', 'currently', 'ongoing'], ha: 'a halin yanzu', yo: 'lọ́wọ́lọ́wọ́' },
  { fr: ['en général', 'généralement'], en: ['in general', 'generally'], ha: 'gaba ɗaya', yo: 'ní gbogbogbòò' },
  { fr: ['en particulier', 'notamment', 'surtout'], en: ['especially', 'in particular'], ha: 'musamman', yo: 'ní pàtàkì' },
  { fr: ['bien sûr', 'évidemment', 'certainement'], en: ['of course', 'certainly'], ha: 'tabbas', yo: 'dájúdájú' },
  { fr: ["d'accord", 'd’accord', 'entendu'], en: ['okay', 'agreed'], ha: 'to, na yarda', yo: 'ó dára' },
  { fr: ['je vous remercie', 'nous vous remercions'], en: ['i thank you', 'we thank you'], ha: 'muna gode muku', yo: 'a dúpẹ́ lọ́wọ́ yín' },
  { fr: ['je vous prie', 'veuillez agréer'], en: ['please accept', 'kindly'], ha: 'don allah ku karɓi', yo: 'ẹ jọ̀wọ́ ẹ gbà' },
  { fr: ['salutations distinguées', 'cordialement', 'bien à vous'], en: ['best regards', 'sincerely yours'], ha: 'tare da gaisuwa ta musamman', yo: 'pẹ̀lú ìkíni tòun tọ̀wọ̀' },
  { fr: ['bonjour à tous', 'bonjour tout le monde'], en: ['hello everyone'], ha: 'sannu kowa', yo: 'ẹ kú ọjọ́ gbogbo ènìyàn' },
  { fr: ['bonne journée'], en: ['have a good day'], ha: 'a wuni lafiya', yo: 'ẹ ní ọjọ́ rere' },
  { fr: ['bonne nuit'], en: ['good night'], ha: 'a kwana lafiya', yo: 'ó dàárọ̀' },
  { fr: ['bon appétit'], en: ['enjoy your meal'], ha: 'a ci abinci lafiya', yo: 'ẹ jẹun dáadáa' },
  { fr: ['bon voyage'], en: ['have a safe trip'], ha: 'a sauka lafiya', yo: 'ẹ rìn ìrìn-àjò àlàáfíà' },
  { fr: ['félicitations'], en: ['congratulations'], ha: 'muna taya ku murna', yo: 'ẹ kú oríire' },
  { fr: ['bon courage', 'bonne chance'], en: ['good luck'], ha: 'allah ya ba da sa’a', yo: 'oríire o' },
  { fr: ['je suis', 'je m’appelle', "je m'appelle"], en: ['i am', 'my name is'], ha: 'ni ne', yo: 'èmi ni' },
  { fr: ['nous sommes'], en: ['we are'], ha: 'mu ne', yo: 'àwa ni' },
  { fr: ['vous êtes'], en: ['you are'], ha: 'ku ne', yo: 'ẹ̀yin ni' },
  { fr: ['ils sont', 'elles sont'], en: ['they are'], ha: 'su ne', yo: 'wọ́n jẹ́' },
  { fr: ['ce qui', 'ce que', 'ce dont'], en: ['what', 'which'], ha: 'abin da', yo: 'ohun tí' },
  { fr: ['avec plaisir'], en: ['with pleasure', 'you are welcome'], ha: 'ba komai, da farin ciki', yo: 'pẹ̀lú ayọ̀' },
  { fr: ['excusez-moi', 'pardon', 'je suis désolé'], en: ['excuse me', 'sorry', 'i am sorry'], ha: 'yi haƙuri', yo: 'ẹ má bínú' },
  { fr: ['pas de problème'], en: ['no problem'], ha: 'babu matsala', yo: 'kò sí wàhálà' },
  { fr: ['plusieurs fois'], en: ['several times'], ha: 'sau da yawa', yo: 'ní ọ̀pọ̀ ìgbà' },
  { fr: ['la première fois'], en: ['the first time'], ha: 'karo na farko', yo: 'ìgbà àkọ́kọ́' },
  { fr: ['en même temps'], en: ['at the same time'], ha: 'a lokaci guda', yo: 'ní àkókò kan náà' },
  { fr: ['à travers'], en: ['through', 'across'], ha: 'ta hanyar', yo: 'nípasẹ̀' },
  { fr: ['dès que possible'], en: ['as soon as possible'], ha: 'da wuri-wuri', yo: 'ní kété bí ó bá ṣeéṣe' },
  { fr: ['tout à fait'], en: ['completely', 'absolutely'], ha: 'gaba ɗaya', yo: 'pátápátá' },
  { fr: ["j'espère que tu vas bien", 'j’espère que tu vas bien', "j'espère que vous allez bien", 'j’espère que vous allez bien'], en: ['i hope you are doing well'], ha: 'ina fatan kana lafiya', yo: 'mo nírètí pé o wà ní àlàáfíà' },
  { fr: ['comment tu vas', 'comment vas-tu', 'comment allez-vous'], en: ['how are you'], ha: 'yaya kake', yo: 'báwo ni o ṣe wà' },
  { fr: ['tu vas bien', 'vous allez bien'], en: ['you are doing well', 'are you doing well'], ha: 'kana lafiya', yo: 'o wà ní àlàáfíà' },
  { fr: ["j'espère que", 'j’espère que'], en: ['i hope that'], ha: 'ina fatan cewa', yo: 'mo nírètí pé' },
  { fr: ["j'espère", 'j’espère'], en: ['i hope'], ha: 'ina fata', yo: 'mo nírètí' },
  { fr: ["j'en ai", 'j’en ai'], en: ['i have some', 'i have'], ha: 'ina da shi', yo: 'mo ní i' },
  { fr: ["j'en suis", 'j’en suis'], en: ['i am'], ha: 'ni ne', yo: 'mo wà' },
  { fr: ["j'en", 'j’en'], en: ['i of it', 'i'], ha: 'ni daga ciki', yo: 'mo nínú rẹ̀' },
  { fr: ['faire face à', 'faire face'], en: ['to face', 'face'], ha: 'fuskantar', yo: 'dojú kọ' },
  { fr: ['face à'], en: ['facing', 'in the face of'], ha: 'gaban', yo: 'níwájú' },
  { fr: ["s'endormir", 's’endormir'], en: ['to fall asleep', 'fall asleep'], ha: 'yin barci', yo: 'sùn' },
  { fr: ['se retrouver', 'se retrouve'], en: ['find oneself', 'end up'], ha: 'samun kansa', yo: 'rí ara rẹ̀' },
  { fr: ['ne suffit pas', 'ne suffisent pas', 'ne suffit plus', 'ne suffisent plus'], en: ['is not enough', 'are not enough', 'no longer enough'], ha: 'ba ya isa ba', yo: 'kò tó mọ́' },
  { fr: ['face au', 'face à la', 'face aux', 'face à'], en: ['facing', 'in the face of'], ha: 'gaban', yo: 'níwájú' },
  { fr: ['peu à peu'], en: ['little by little', 'gradually'], ha: 'kaɗan-kaɗan', yo: 'díẹ̀díẹ̀' },
  { fr: ['au fond'], en: ['deep down', 'at heart'], ha: 'a zuciya', yo: 'nínú ọkàn' },
  { fr: ['en silence'], en: ['in silence', 'silently'], ha: 'cikin shiru', yo: 'ní ìdákẹ́jẹ́ẹ́' },
];

/**
 * Comprehensive French & English -> Hausa (ha) & Yoruba (yo) Word & Inflected Form Lexicon.
 */
export const AFRICAN_WORD_TUPLES: AfricanWordTuple[] = [
  // Pronouns, Subject Markers, Determiners, Possessives
  { fr: ['je', 'moi', "j'"], en: ['i', 'me'], ha: 'ni', yo: 'mo' },
  { fr: ['tu', 'toi', 'te', "t'"], en: ['you'], ha: 'ka', yo: 'ìwọ' },
  { fr: ['il', 'lui'], en: ['he', 'him', 'it'], ha: 'shi', yo: 'ó' },
  { fr: ['elle'], en: ['she', 'her'], ha: 'ita', yo: 'ó' },
  { fr: ['nous', 'on'], en: ['we', 'us'], ha: 'mu', yo: 'àwa' },
  { fr: ['vous'], en: ['you'], ha: 'ku', yo: 'ẹ̀yin' },
  { fr: ['ils', 'elles', 'eux'], en: ['they', 'them'], ha: 'su', yo: 'wọ́n' },
  { fr: ['se', 'soi', "s'"], en: ['oneself', 'itself'], ha: 'kansa', yo: 'ara rẹ̀' },
  { fr: ['me', "m'"], en: ['me', 'myself'], ha: 'ni', yo: 'mi' },
  { fr: ['mon', 'ma', 'mes'], en: ['my'], ha: 'nawa', yo: 'tèmi' },
  { fr: ['ton', 'ta', 'tes'], en: ['your'], ha: 'naka', yo: 'tìrẹ' },
  { fr: ['son', 'sa', 'ses'], en: ['his', 'her', 'its'], ha: 'nasa', yo: 'tìrẹ̀' },
  { fr: ['notre', 'nos'], en: ['our'], ha: 'namu', yo: 'tiwa' },
  { fr: ['votre', 'vos'], en: ['your'], ha: 'naku', yo: 'tiyín' },
  { fr: ['leur', 'leurs'], en: ['their'], ha: 'nasu', yo: 'tiwọn' },
  { fr: ['ce', 'cet', 'cette', 'cela', 'ça'], en: ['this', 'that'], ha: 'wannan', yo: 'èyí' },
  { fr: ['ces', 'ceux', 'celles', 'ceux-ci', 'celles-ci'], en: ['these', 'those'], ha: 'waɗannan', yo: 'àwọn wọ̀nyí' },
  { fr: ['tout', 'toute', 'tous', 'toutes'], en: ['all', 'every', 'everything'], ha: 'duka', yo: 'gbogbo' },
  { fr: ['chaque', 'chacun', 'chacune'], en: ['each', 'every', 'everyone'], ha: 'kowane', yo: 'olúkúlùkù' },
  { fr: ['plusieurs', 'nombreux', 'nombreuses'], en: ['several', 'many', 'numerous'], ha: 'da yawa', yo: 'ọ̀pọ̀lọpọ̀' },
  { fr: ['quelque', 'quelques', 'certain', 'certains', 'certaines'], en: ['some', 'certain'], ha: 'wasu', yo: 'àwọn kan' },
  { fr: ['aucun', 'aucune', 'nul', 'nulle', 'personne', 'rien'], en: ['none', 'no', 'nothing', 'nobody'], ha: 'babu', yo: 'kò sí' },
  { fr: ['même', 'mêmes'], en: ['same', 'even'], ha: 'ɗaya', yo: 'kan náà' },
  { fr: ['autre', 'autres'], en: ['other', 'another', 'others'], ha: 'wani daban', yo: 'òmíràn' },
  { fr: ['quel', 'quelle', 'quels', 'quelles', 'lequel', 'laquelle'], en: ['which', 'what'], ha: 'wane', yo: 'èwo' },
  { fr: ['qui', 'que', 'quoi', 'dont', 'où'], en: ['who', 'that', 'which', 'what', 'where'], ha: 'wanda', yo: 'tí' },

  // Prepositions, Conjunctions & Discourse Markers
  { fr: ['et'], en: ['and'], ha: 'da', yo: 'àti' },
  { fr: ['ou', 'soit'], en: ['or', 'either'], ha: 'ko', yo: 'tàbí' },
  { fr: ['mais'], en: ['but'], ha: 'amma', yo: 'ṣùgbọ́n' },
  { fr: ['donc', 'alors', 'ainsi'], en: ['so', 'thus', 'then'], ha: 'don haka', yo: 'nítorí náà' },
  { fr: ['car', 'parce', 'puisque', 'comme'], en: ['because', 'since', 'as'], ha: 'saboda', yo: 'nítorí' },
  { fr: ['si'], en: ['if', 'whether'], ha: 'idan', yo: 'tí ó bá' },
  { fr: ['quand', 'lorsque', 'lorsqu’', "lorsqu'"], en: ['when'], ha: 'lokacin da', yo: 'nígbà tí' },
  { fr: ['dans', 'en', 'dedans'], en: ['in', 'into', 'inside', 'within'], ha: 'cikin', yo: 'nínú' },
  { fr: ['sur', 'dessus'], en: ['on', 'upon', 'about', 'over'], ha: 'kan', yo: 'lórí' },
  { fr: ['sous', 'dessous'], en: ['under', 'below'], ha: 'ƙarƙashin', yo: 'lábẹ́' },
  { fr: ['avec'], en: ['with'], ha: 'tare da', yo: 'pẹ̀lú' },
  { fr: ['sans'], en: ['without'], ha: 'ba tare da', yo: 'láìsí' },
  { fr: ['pour', 'afin'], en: ['for', 'to'], ha: 'don', yo: 'fún' },
  { fr: ['par'], en: ['by', 'through', 'per'], ha: 'ta hanyar', yo: 'nípasẹ̀' },
  { fr: ['de', 'du', 'des', "d'", 'd’'], en: ['of', 'from'], ha: 'na', yo: 'ti' },
  { fr: ['à', 'au', 'aux', 'vers', 'envers'], en: ['to', 'at', 'towards'], ha: 'zuwa', yo: 'sí' },
  { fr: ['depuis'], en: ['since', 'from'], ha: 'tun', yo: 'láti ìgbà' },
  { fr: ['pendant', 'durant'], en: ['during'], ha: 'yayin da', yo: 'ní àkókò' },
  { fr: ['avant'], en: ['before'], ha: 'kafin', yo: 'ṣáájú' },
  { fr: ['après'], en: ['after'], ha: 'bayan', yo: 'lẹ́yìn' },
  { fr: ['entre', 'parmi'], en: ['between', 'among'], ha: 'tsakanin', yo: 'láàárín' },
  { fr: ['contre'], en: ['against'], ha: 'gaɓa da', yo: 'lòdì sí' },
  { fr: ['chez'], en: ['at', 'among'], ha: 'a wurin', yo: 'lọ́dọ̀' },
  { fr: ['selon', 'suivant'], en: ['according to'], ha: 'bisa ga', yo: 'gẹ́gẹ́ bí' },
  { fr: ['malgré'], en: ['despite'], ha: 'duk da', yo: 'láìka' },
  { fr: ['devant'], en: ['in front of'], ha: 'a gaban', yo: 'níwájú' },
  { fr: ['derrière'], en: ['behind'], ha: 'a bayan', yo: 'lẹ́yìn' },
  { fr: ['près', 'proche'], en: ['near', 'close'], ha: 'kusa da', yo: 'nítòsí' },
  { fr: ['loin'], en: ['far'], ha: 'nisa', yo: 'jìnnà' },

  // Adverbs & Time
  { fr: ['très', 'fort', 'extrêmement', 'hautement'], en: ['very', 'highly', 'extremely'], ha: 'sosai', yo: 'púpọ̀' },
  { fr: ['bien', 'mieux', 'correctement'], en: ['well', 'better', 'properly'], ha: 'da kyau', yo: 'dáadáa' },
  { fr: ['mal', 'pire'], en: ['badly', 'worse'], ha: 'ba daidai ba', yo: 'burúkú' },
  { fr: ['aussi', 'également', 'de même'], en: ['also', 'too', 'likewise'], ha: 'kuma', yo: 'pẹ̀lú' },
  { fr: ['encore', 'toujours'], en: ['still', 'again', 'always'], ha: 'har yanzu', yo: 'síbẹ̀' },
  { fr: ['jamais'], en: ['never'], ha: 'ba taɓa ba', yo: 'láé' },
  { fr: ['souvent', 'fréquemment'], en: ['often', 'frequently'], ha: 'sau da yawa', yo: 'nígbàkúgbà' },
  { fr: ['parfois', 'quelquefois'], en: ['sometimes'], ha: 'wani lokaci', yo: 'nígbà míràn' },
  { fr: ['déjà'], en: ['already'], ha: 'tuni', yo: 'tẹ́lẹ̀' },
  { fr: ['bientôt', 'prochainement'], en: ['soon'], ha: 'nan ba da jimawa ba', yo: 'láìpẹ́' },
  { fr: ['tôt', 'rapidement', 'vite'], en: ['early', 'quickly', 'fast'], ha: 'da wuri', yo: 'kíákíá' },
  { fr: ['tard', 'lentement'], en: ['late', 'slowly'], ha: 'a makare', yo: 'ní pẹ̀lẹ́pẹ̀lẹ́' },
  { fr: ['maintenant', 'désormais'], en: ['now', 'henceforth'], ha: 'yanzu', yo: 'báyìí' },
  { fr: ["aujourd'hui", 'aujourd’hui'], en: ['today'], ha: 'yau', yo: 'lónìí' },
  { fr: ['demain'], en: ['tomorrow'], ha: 'gobe', yo: 'lọ́la' },
  { fr: ['hier'], en: ['yesterday'], ha: 'jiya', yo: 'lánàá' },
  { fr: ['ici'], en: ['here'], ha: 'nan', yo: 'níbí' },
  { fr: ['là', 'là-bas'], en: ['there'], ha: 'can', yo: 'níbẹ̀' },
  { fr: ['partout'], en: ['everywhere'], ha: 'ko ina', yo: 'níbikíbi' },
  { fr: ['ensemble'], en: ['together'], ha: 'tare', yo: 'papọ̀' },
  { fr: ['seulement', 'uniquement'], en: ['only', 'solely'], ha: 'kawai', yo: 'nìkan' },
  { fr: ['plus', 'davantage'], en: ['more'], ha: 'ƙari', yo: 'jù bẹ́ẹ̀ lọ' },
  { fr: ['moins'], en: ['less'], ha: 'ƙasa da', yo: 'dín' },
  { fr: ['beaucoup'], en: ['much', 'many'], ha: 'da yawa', yo: 'ọ̀pọ̀lọpọ̀' },
  { fr: ['peu'], en: ['little', 'few'], ha: 'kaɗan', yo: 'díẹ̀' },
  { fr: ['trop'], en: ['too much', 'too'], ha: 'da yawa fiye da kima', yo: 'jù' },
  { fr: ['assez', 'suffisamment'], en: ['enough', 'sufficiently'], ha: 'isa', yo: 'tó' },
  { fr: ['vraiment', 'véritablement', 'réellement'], en: ['really', 'truly'], ha: 'gaskiya', yo: 'lótìítọ́' },
  { fr: ['notamment', 'spécialement', 'particulièrement'], en: ['especially', 'specifically'], ha: 'musamman', yo: 'ní pàtàkì' },
  { fr: ['complètement', 'entièrement', 'totalement'], en: ['completely', 'totally', 'fully'], ha: 'gaba ɗaya', yo: 'pátápátá' },
  { fr: ['directement'], en: ['directly'], ha: 'kai tsaye', yo: 'tààrà' },
  { fr: ['automatiquement'], en: ['automatically'], ha: 'ta atomatik', yo: 'láfọwọ́ṣe' },
  { fr: ['facilement'], en: ['easily'], ha: 'cikin sauƙi', yo: 'ní ìrọ̀rùn' },
  { fr: ['clairement'], en: ['clearly'], ha: 'a sarari', yo: 'ní kedere' },
  { fr: ['immédiatement'], en: ['immediately'], ha: 'nan take', yo: 'lẹ́sẹ̀kẹsẹ̀' },
  { fr: ['progressivement'], en: ['gradually'], ha: 'a hankali', yo: 'ní kẹ̀rẹ̀kẹ̀rẹ̀' },
  { fr: ['officiellement'], en: ['officially'], ha: 'a hukumance', yo: 'ní ìjọba' },
  { fr: ['gratuitement'], en: ['free of charge'], ha: 'kyauta', yo: 'lọ́fẹ̀ẹ́' },
  { fr: ['oui'], en: ['yes'], ha: 'eh', yo: 'bẹ́ẹ̀ni' },
  { fr: ['non', 'ne', 'pas', 'point'], en: ['no', 'not'], ha: 'ba', yo: 'kò' },
  { fr: ['comment'], en: ['how'], ha: 'yaya', yo: 'báwo' },
  { fr: ['pourquoi'], en: ['why'], ha: 'me ya sa', yo: 'kí ló dé' },
  { fr: ['combien'], en: ['how much', 'how many'], ha: 'nawa', yo: 'mélòó' },

  // Verbs & Common Conjugations
  { fr: ['être', 'suis', 'es', 'est', 'sommes', 'êtes', 'sont', 'était', 'étaient', 'sera', 'seront', 'soit', 'été'], en: ['be', 'am', 'is', 'are', 'was', 'were', 'been'], ha: 'ne', yo: 'jẹ́' },
  { fr: ['avoir', 'ai', 'as', 'a', 'avons', 'avez', 'ont', 'avait', 'avaient', 'aura', 'auront', 'eu'], en: ['have', 'has', 'had'], ha: 'yana da', yo: 'ní' },
  { fr: ['faire', 'fais', 'fait', 'faisons', 'faites', 'font', 'faisait', 'fera', 'feront'], en: ['do', 'does', 'did', 'make', 'makes', 'made'], ha: 'yi', yo: 'ṣe' },
  { fr: ['aller', 'vais', 'vas', 'va', 'allons', 'allez', 'vont', 'allait', 'ira'], en: ['go', 'goes', 'went', 'going'], ha: 'tafi', yo: 'lọ' },
  { fr: ['venir', 'viens', 'vient', 'venons', 'venez', 'viennent', 'venu'], en: ['come', 'comes', 'came'], ha: 'zo', yo: 'wá' },
  { fr: ['pouvoir', 'peux', 'peut', 'pouvons', 'pouvez', 'peuvent', 'pourra', 'pourront', 'pu'], en: ['can', 'could', 'may', 'might'], ha: 'iya', yo: 'lè' },
  { fr: ['devoir', 'dois', 'doit', 'devons', 'devez', 'doivent', 'devra', 'dû'], en: ['must', 'should', 'need'], ha: 'dole ne', yo: 'gbọ́dọ̀' },
  { fr: ['vouloir', 'veux', 'veut', 'voulons', 'voulez', 'veulent', 'voudrait', 'voulu'], en: ['want', 'wants', 'wanted', 'wish'], ha: 'so', yo: 'fẹ́' },
  { fr: ['savoir', 'sais', 'sait', 'savons', 'savez', 'savent', 'su'], en: ['know', 'knows', 'knew'], ha: 'sani', yo: 'mọ̀' },
  { fr: ['connaître', 'connais', 'connaît', 'connaissons', 'connaissez', 'connaissent', 'connu'], en: ['know', 'recognize'], ha: 'sani', yo: 'mọ̀' },
  { fr: ['voir', 'vois', 'voit', 'voyons', 'voyez', 'voient', 'vu', 'verra'], en: ['see', 'sees', 'saw', 'seen'], ha: 'gani', yo: 'rí' },
  { fr: ['regarder', 'regarde', 'regardons', 'regardez', 'regardent', 'regardé'], en: ['watch', 'look'], ha: 'kalla', yo: 'wò' },
  { fr: ['dire', 'dis', 'dit', 'disons', 'dites', 'disent'], en: ['say', 'says', 'said', 'tell'], ha: 'faɗa', yo: 'sọ' },
  { fr: ['parler', 'parle', 'parlons', 'parlez', 'parlent', 'parlé'], en: ['speak', 'speaks', 'talk'], ha: 'yi magana', yo: 'sọ̀rọ̀' },
  { fr: ['donner', 'donne', 'donnons', 'donnez', 'donnent', 'donné'], en: ['give', 'gives', 'gave', 'given'], ha: 'ba da', yo: 'fún' },
  { fr: ['prendre', 'prends', 'prend', 'prenons', 'prenez', 'prennent', 'pris'], en: ['take', 'takes', 'took', 'taken'], ha: 'ɗauka', yo: 'gbà' },
  { fr: ['mettre', 'mets', 'met', 'mettons', 'mettez', 'mettent', 'mis'], en: ['put', 'puts', 'place', 'set'], ha: 'sanya', yo: 'fi sí' },
  { fr: ['utiliser', 'utilise', 'utilisons', 'utilisez', 'utilisent', 'utilisé', 'utilisée', 'utilisés'], en: ['use', 'uses', 'used', 'using'], ha: 'yi amfani da', yo: 'lo' },
  { fr: ['permettre', 'permets', 'permet', 'permettons', 'permettez', 'permettent', 'permis'], en: ['allow', 'allows', 'enable', 'enables'], ha: 'ba da dama', yo: 'fàyè gbà' },
  { fr: ['contenir', 'contient', 'contiennent', 'contenu', 'contenue'], en: ['contain', 'contains', 'contained', 'include'], ha: 'ƙunshi', yo: 'ní nínú' },
  { fr: ['inclure', 'inclut', 'incluent', 'inclus', 'incluse'], en: ['include', 'includes', 'included'], ha: 'haɗa da', yo: 'pẹ̀lú' },
  { fr: ['traduire', 'traduis', 'traduit', 'traduisons', 'traduisez', 'traduisent', 'traduite', 'traduits'], en: ['translate', 'translates', 'translated'], ha: 'fassara', yo: 'túmọ̀' },
  { fr: ['lire', 'lis', 'lit', 'lisons', 'lisez', 'lisent', 'lu'], en: ['read', 'reads', 'reading'], ha: 'karanta', yo: 'kà' },
  { fr: ['écrire', 'écris', 'écrit', 'écrivons', 'écrivez', 'écrivent', 'écrite', 'écrits'], en: ['write', 'writes', 'wrote', 'written'], ha: 'rubuta', yo: 'kọ' },
  { fr: ['écouter', 'écoute', 'écoutons', 'écoutez', 'écoutent', 'écouté'], en: ['listen', 'listens', 'listened'], ha: 'saurara', yo: 'tẹ́tí' },
  { fr: ['entendre', 'entend', 'entendent', 'entendu'], en: ['hear', 'hears', 'heard'], ha: 'ji', yo: 'gbọ́' },
  { fr: ['comprendre', 'comprends', 'comprend', 'comprenons', 'comprenez', 'comprennent', 'compris'], en: ['understand', 'understands', 'understood'], ha: 'fahimta', yo: 'lóye' },
  { fr: ['expliquer', 'explique', 'expliquons', 'expliquez', 'expliquent', 'expliqué'], en: ['explain', 'explains', 'explained'], ha: 'bayyana', yo: 'ṣàlàyé' },
  { fr: ['présenter', 'présente', 'présentons', 'présentez', 'présentent', 'présenté'], en: ['present', 'presents', 'introduce'], ha: 'gabatar da', yo: 'ṣàfihàn' },
  { fr: ['analyser', 'analyse', 'analysons', 'analysez', 'analysent', 'analysé'], en: ['analyze', 'analyzes', 'analyzed'], ha: 'yi nazari', yo: 'ṣàyẹ̀wò' },
  { fr: ['gérer', 'gère', 'gérons', 'gérez', 'gèrent', 'géré'], en: ['manage', 'manages', 'managed'], ha: 'sarrafa', yo: 'ṣàkóso' },
  { fr: ['créer', 'crée', 'créons', 'créez', 'créent', 'créé', 'créée'], en: ['create', 'creates', 'created'], ha: 'ƙirƙira', yo: 'ṣẹ̀dá' },
  { fr: ['développer', 'développe', 'développons', 'développez', 'développent', 'développé'], en: ['develop', 'develops', 'developed'], ha: 'haɓaka', yo: 'mú dàgbà' },
  { fr: ['améliorer', 'améliore', 'améliorons', 'améliorez', 'améliorent', 'amélioré'], en: ['improve', 'improves', 'improved'], ha: 'inganta', yo: 'mú sunwọ̀n sí i' },
  { fr: ['assurer', 'assure', 'assurons', 'assurez', 'assurent', 'assuré'], en: ['ensure', 'ensures', 'assure'], ha: 'tabbatar da', yo: 'rí i dájú' },
  { fr: ['garantir', 'garantit', 'garantissent', 'garanti'], en: ['guarantee', 'guarantees'], ha: 'tabbatar', yo: 'ṣe ìdánilójú' },
  { fr: ['proposer', 'propose', 'proposons', 'proposez', 'proposent', 'proposé'], en: ['propose', 'proposes', 'offer'], ha: 'bayar da shawara', yo: 'dábàá' },
  { fr: ['recevoir', 'reçois', 'reçoit', 'recevons', 'recevez', 'reçoivent', 'reçu'], en: ['receive', 'receives', 'received'], ha: 'karɓa', yo: 'gbà' },
  { fr: ['envoyer', 'envoie', 'envoyons', 'envoyez', 'envoient', 'envoyé'], en: ['send', 'sends', 'sent'], ha: 'aika', yo: 'firanṣẹ́' },
  { fr: ['trouver', 'trouve', 'trouvons', 'trouvez', 'trouvent', 'trouvé'], en: ['find', 'finds', 'found'], ha: 'samo', yo: 'wá rí' },
  { fr: ['chercher', 'cherche', 'cherchons', 'cherchez', 'cherchent', 'cherché'], en: ['search', 'seek', 'look for'], ha: 'nema', yo: 'wá' },
  { fr: ['suivre', 'suis', 'suit', 'suivons', 'suivez', 'suivent', 'suivi'], en: ['follow', 'follows', 'followed'], ha: 'bi', yo: 'tẹ̀lé' },
  { fr: ['continuer', 'continue', 'continuons', 'continuez', 'continuent', 'continué'], en: ['continue', 'continues'], ha: 'ci gaba', yo: 'tẹ̀síwájú' },
  { fr: ['commencer', 'commence', 'commençons', 'commencez', 'commencent', 'commencé'], en: ['start', 'begin', 'begins'], ha: 'fara', yo: 'bẹ̀rẹ̀' },
  { fr: ['terminer', 'termine', 'terminons', 'terminez', 'terminent', 'terminé', 'finir', 'finit'], en: ['finish', 'end', 'complete'], ha: 'kammala', yo: 'parí' },
  { fr: ['respecter', 'respecte', 'respectons', 'respectez', 'respectent', 'respecté'], en: ['respect', 'respects'], ha: 'girmama', yo: 'bọ̀wọ̀ fún' },
  { fr: ['protéger', 'protège', 'protégeons', 'protégez', 'protègent', 'protégé'], en: ['protect', 'protects'], ha: 'kare', yo: 'dáàbò bo' },
  { fr: ['soutenir', 'soutient', 'soutiennent', 'soutenu'], en: ['support', 'supports'], ha: 'tallafawa', yo: 'ṣètìlẹ́yìn' },
  { fr: ['aider', 'aide', 'aidons', 'aidez', 'aident', 'aidé'], en: ['help', 'helps', 'assist'], ha: 'taimaka', yo: 'ràn lọ́wọ́' },
  { fr: ['travailler', 'travaille', 'travaillons', 'travaillez', 'travaillent', 'travaillé'], en: ['work', 'works', 'worked'], ha: 'yi aiki', yo: 'ṣiṣẹ́' },
  { fr: ['apprendre', 'apprend', 'apprenons', 'apprenez', 'apprennent', 'appris'], en: ['learn', 'learns', 'learned'], ha: 'koyo', yo: 'kọ́' },
  { fr: ['enseigner', 'enseigne', 'enseignons', 'enseignez', 'enseignent', 'enseigné'], en: ['teach', 'teaches', 'taught'], ha: 'koyar', yo: 'kọ́ni' },
  { fr: ['étudier', 'étudie', 'étudions', 'étudiez', 'étudient', 'étudié'], en: ['study', 'studies', 'studied'], ha: 'yi karatu', yo: 'kẹ́kọ̀ọ́' },
  { fr: ['organiser', 'organise', 'organisons', 'organisez', 'organisent', 'organisé'], en: ['organize', 'organizes'], ha: 'shirya', yo: 'ṣètò' },
  { fr: ['réaliser', 'réalise', 'réalisons', 'réalisez', 'réalisent', 'réalisé'], en: ['achieve', 'realize', 'perform'], ha: 'aiwatar', yo: 'ṣàṣeyọrí' },
  { fr: ['publier', 'publie', 'publions', 'publiez', 'publient', 'publié'], en: ['publish', 'publishes'], ha: 'wallafa', yo: 'tẹ̀ jáde' },
  { fr: ['télécharger', 'télécharge', 'téléchargé'], en: ['download', 'downloads'], ha: 'sauke', yo: 'gbà sílẹ̀' },
  { fr: ['enregistrer', 'enregistre', 'enregistré'], en: ['save', 'record', 'register'], ha: 'adana', yo: 'fipamọ́' },
  { fr: ['partager', 'partage', 'partagé'], en: ['share', 'shares'], ha: 'raba', yo: 'pín' },
  { fr: ['signer', 'signe', 'signé'], en: ['sign', 'signed'], ha: 'sa hannu', yo: 'fọwọ́ sí' },
  { fr: ['valider', 'valide', 'validé'], en: ['validate', 'approve'], ha: 'tabbatar', yo: 'fọwọ́ sí' },
  { fr: ['vérifier', 'vérifie', 'vérifié'], en: ['verify', 'check'], ha: 'duba', yo: 'ṣàyẹ̀wò' },
  { fr: ['contrôler', 'contrôle', 'contrôlé'], en: ['control', 'inspect'], ha: 'sarrafa', yo: 'ṣàkóso' },
  { fr: ['évaluer', 'évalue', 'évalué'], en: ['evaluate', 'assess'], ha: 'auna', yo: 'gbéléwọ̀n' },
  { fr: ['mesurer', 'mesure', 'mesuré'], en: ['measure', 'measures'], ha: 'auna', yo: 'wọ̀n' },
  { fr: ['produire', 'produit', 'produisent'], en: ['produce', 'produces'], ha: 'samar', yo: 'ṣẹ̀dá' },
  { fr: ['construire', 'construit', 'construisent'], en: ['build', 'construct'], ha: 'gina', yo: 'kọ́' },
  { fr: ['choisir', 'choisis', 'choisit', 'choisissons', 'choisissez', 'choisissent', 'choisi'], en: ['choose', 'select', 'pick'], ha: 'zaɓa', yo: 'yàn' },
  { fr: ['décider', 'décide', 'décidé'], en: ['decide', 'decides'], ha: 'yanke shawara', yo: 'pinnu' },
  { fr: ['accepter', 'accepte', 'accepté'], en: ['accept', 'accepts'], ha: 'karɓa', yo: 'gbà' },
  { fr: ['refuser', 'refuse', 'refusé'], en: ['refuse', 'reject'], ha: 'ƙi', yo: 'kọ̀' },
  { fr: ['changer', 'change', 'changé'], en: ['change', 'changes'], ha: 'canza', yo: 'yí padà' },
  { fr: ['modifier', 'modifie', 'modifié'], en: ['modify', 'edit'], ha: 'gyara', yo: 'ṣàtúnṣe' },
  { fr: ['ajouter', 'ajoute', 'ajouté'], en: ['add', 'adds'], ha: 'ƙara', yo: 'fi kún' },
  { fr: ['supprimer', 'supprime', 'supprimé'], en: ['delete', 'remove'], ha: 'share', yo: 'parẹ́' },
  { fr: ['augmenter', 'augmente', 'augmenté'], en: ['increase', 'grow'], ha: 'ƙara', yo: 'pọ̀ sí i' },
  { fr: ['réduire', 'réduit', 'réduisent'], en: ['reduce', 'decrease'], ha: 'rage', yo: 'dín kù' },
  { fr: ['maintenir', 'maintient', 'maintenu'], en: ['maintain', 'keep'], ha: 'kiyaye', yo: 'tọ́jú' },
  { fr: ['vivre', 'vis', 'vit', 'vivons', 'vivez', 'vivent', 'vécu'], en: ['live', 'lives'], ha: 'rayu', yo: 'gbé' },
  { fr: ['habiter', 'habite', 'habité'], en: ['inhabit', 'reside'], ha: 'zauna', yo: 'gbé' },
  { fr: ['manger', 'mange', 'mangé'], en: ['eat', 'eats'], ha: 'ci', yo: 'jẹ' },
  { fr: ['boire', 'bois', 'boit', 'bu'], en: ['drink', 'drinks'], ha: 'sha', yo: 'mu' },
  { fr: ['payer', 'paie', 'paye', 'payé'], en: ['pay', 'pays'], ha: 'biya', yo: 'sanwó' },
  { fr: ['acheter', 'achète', 'acheté'], en: ['buy', 'purchase'], ha: 'saya', yo: 'rà' },
  { fr: ['vendre', 'vend', 'vendu'], en: ['sell', 'sells'], ha: 'sayar', yo: 'tà' },
  { fr: ['ouvrir', 'ouvre', 'ouvrent', 'ouvert'], en: ['open', 'opens'], ha: 'buɗe', yo: 'ṣí' },
  { fr: ['fermer', 'ferme', 'fermé'], en: ['close', 'closes'], ha: 'rufe', yo: 'tì' },
  { fr: ['participer', 'participe', 'participé'], en: ['participate', 'join'], ha: 'shiga', yo: 'kópa' },
  { fr: ['contribuer', 'contribue', 'contribué'], en: ['contribute'], ha: 'ba da gudummawa', yo: 'ṣe ìrànlọ́wọ́' },
  { fr: ['indiquer', 'indique', 'indiqué'], en: ['indicate', 'show'], ha: 'nuna', yo: 'fihàn' },
  { fr: ['afficher', 'affiche', 'affiché'], en: ['display', 'show'], ha: 'nuna', yo: 'ṣàfihàn' },
  { fr: ['préciser', 'précise', 'précisé'], en: ['specify', 'clarify'], ha: 'bayyana dalla-dalla', yo: 'tọ́ka sí' },
  { fr: ['mentionner', 'mentionne', 'mentionné'], en: ['mention'], ha: 'ambata', yo: 'mẹ́nu bà' },
  { fr: ['demander', 'demande', 'demandé'], en: ['ask', 'request'], ha: 'tambaya', yo: 'béèrè' },
  { fr: ['répondre', 'répond', 'répondu'], en: ['answer', 'reply', 'respond'], ha: 'amsa', yo: 'dáhùn' },
  { fr: ['offrir', 'offre', 'offert'], en: ['offer', 'provide'], ha: 'bayar', yo: 'fúnni' },
  { fr: ['obtenir', 'obtient', 'obtenu'], en: ['obtain', 'get'], ha: 'samu', yo: 'gbà' },
  { fr: ['perdre', 'perd', 'perdu'], en: ['lose', 'lost'], ha: 'rasa', yo: 'pàdánù' },
  { fr: ['gagner', 'gagne', 'gagné'], en: ['win', 'earn'], ha: 'ci nasara', yo: 'borí' },
  { fr: ['réussir', 'réussit', 'réussi'], en: ['succeed', 'pass'], ha: 'yi nasara', yo: 'ṣàṣeyọrí' },
  { fr: ['attendre', 'attend', 'attendu'], en: ['wait', 'expect'], ha: 'jira', yo: 'dúró dè' },
  { fr: ['espérer', 'espère', 'espéré'], en: ['hope'], ha: 'fata', yo: 'nírètí' },
  { fr: ['penser', 'pense', 'pensé'], en: ['think'], ha: 'tunani', yo: 'rò' },
  { fr: ['croire', 'crois', 'croit', 'cru'], en: ['believe'], ha: 'yi imani', yo: 'gbàgbọ́' },
  { fr: ['exister', 'existe', 'existent'], en: ['exist'], ha: 'wanzu', yo: 'wà' },
  { fr: ['représenter', 'représente', 'représenté'], en: ['represent'], ha: 'wakilta', yo: 'ṣojú fún' },
  { fr: ['définir', 'définit', 'défini'], en: ['define'], ha: 'bayyana ma’ana', yo: 'túmọ̀' },
  { fr: ['résoudre', 'résout', 'résolu'], en: ['solve', 'resolve'], ha: 'warware', yo: 'yanjú' },
  { fr: ['préparer', 'prépare', 'préparé'], en: ['prepare'], ha: 'shirya', yo: 'múra sílẹ̀' },
  { fr: ['planifier', 'planifie', 'planifié'], en: ['plan'], ha: 'tsara', yo: 'gbèrò' },
  { fr: ['exécuter', 'exécute', 'exécuté'], en: ['execute', 'run'], ha: 'aiwatar', yo: 'mú ṣẹ' },
  { fr: ['arriver', 'arrive', 'arrivé'], en: ['arrive', 'happen'], ha: 'iso', yo: 'dé' },
  { fr: ['partir', 'pars', 'part', 'parti'], en: ['leave', 'depart'], ha: 'tafi', yo: 'lọ' },
  { fr: ['entrer', 'entre', 'entré'], en: ['enter'], ha: 'shiga', yo: 'wọlé' },
  { fr: ['sortir', 'sors', 'sort', 'sorti'], en: ['exit', 'go out'], ha: 'fita', yo: 'jáde' },
  { fr: ['devenir', 'devient', 'devenu'], en: ['become'], ha: 'zama', yo: 'di' },
  { fr: ['rester', 'reste', 'resté'], en: ['stay', 'remain'], ha: 'zauna', yo: 'dúró' },
  { fr: ['passer', 'passe', 'passé'], en: ['pass', 'spend'], ha: 'wuce', yo: 'kọjá' },
  { fr: ['porter', 'porte', 'porté'], en: ['carry', 'wear'], ha: 'ɗauka', yo: 'gbé' },
  { fr: ['apporter', 'apporte', 'apporté'], en: ['bring'], ha: 'kawo', yo: 'mú wá' },
  { fr: ['soigner', 'soigne', 'soigné'], en: ['treat', 'heal', 'care'], ha: 'kula da lafiya', yo: 'tọ́jú' },

  // Business, Management, Administration & Documents
  { fr: ['document', 'documents', 'dossier', 'dossiers', 'fichier', 'fichiers'], en: ['document', 'documents', 'file', 'files', 'folder'], ha: 'takarda', yo: 'àkọsílẹ̀' },
  { fr: ['rapport', 'rapports', 'bilan', 'compte'], en: ['report', 'reports', 'statement'], ha: 'rahoto', yo: 'ìròyìn' },
  { fr: ['gestion', 'administration', 'management'], en: ['management', 'administration'], ha: 'gudanarwa', yo: 'ìṣàkóso' },
  { fr: ['stratégie', 'stratégies'], en: ['strategy', 'strategies'], ha: 'dabara', yo: 'ọgbọ́n ètò' },
  { fr: ['entreprise', 'entreprises', 'société', 'sociétés', 'compagnie', 'firme'], en: ['company', 'companies', 'business', 'enterprise', 'firm'], ha: 'kamfani', yo: 'ilé-iṣẹ́' },
  { fr: ['organisation', 'organisations', 'institution', 'agence'], en: ['organization', 'institution', 'agency'], ha: 'ƙungiya', yo: 'àjọ' },
  { fr: ['équipe', 'équipes', 'personnel', 'employé', 'employés', 'staff'], en: ['team', 'teams', 'staff', 'employee', 'employees'], ha: 'tawaga', yo: 'ẹgbẹ́ òṣìṣẹ́' },
  { fr: ['directeur', 'directrice', 'responsable', 'chef', 'dirigeant', 'président'], en: ['director', 'manager', 'leader', 'president', 'chief'], ha: 'shugaba', yo: 'olùdarí' },
  { fr: ['client', 'clients', 'clientèle', 'usager', 'utilisateur', 'utilisateurs'], en: ['client', 'clients', 'customer', 'customers', 'user', 'users'], ha: 'abokin ciniki', yo: 'oníbàárà' },
  { fr: ['partenaire', 'partenaires', 'partenariat'], en: ['partner', 'partners', 'partnership'], ha: 'abokin haɗin gwiwa', yo: 'alábàáṣepọ̀' },
  { fr: ['marché', 'marchés', 'commerce'], en: ['market', 'markets', 'trade'], ha: 'kasuwa', yo: 'ọjà' },
  { fr: ['économie', 'économique', 'économiques'], en: ['economy', 'economic', 'economics'], ha: 'tattalin arziki', yo: 'ọrọ̀ ajé' },
  { fr: ['finance', 'finances', 'financier', 'financière', 'financiers', 'budget'], en: ['finance', 'financial', 'budget'], ha: 'kuɗi', yo: 'ìṣúná owó' },
  { fr: ['argent', 'monnaie', 'devise', 'somme', 'montant'], en: ['money', 'currency', 'amount'], ha: 'kuɗi', yo: 'owó' },
  { fr: ['prix', 'coût', 'coûts', 'tarif', 'frais'], en: ['price', 'cost', 'costs', 'fee'], ha: 'farashi', yo: 'iye owó' },
  { fr: ['profit', 'bénéfice', 'bénéfices', 'revenu', 'revenus', 'gain'], en: ['profit', 'income', 'revenue', 'gain'], ha: 'riba', yo: 'èrè' },
  { fr: ['perte', 'pertes', 'déficit'], en: ['loss', 'losses', 'deficit'], ha: 'asara', yo: 'àdánù' },
  { fr: ['investissement', 'investissements'], en: ['investment', 'investments'], ha: 'zuba jari', yo: 'ìdókòwò' },
  { fr: ['croissance', 'expansion'], en: ['growth', 'expansion'], ha: 'bunƙasa', yo: 'ìdàgbàsókè' },
  { fr: ['développement', 'progrès', 'évolution', 'avancement'], en: ['development', 'progress', 'evolution'], ha: 'ci gaba', yo: 'ìdàgbàsókè' },
  { fr: ['performance', 'efficacité', 'rendement'], en: ['performance', 'efficiency'], ha: 'ƙwarewa', yo: 'ìṣẹ̀ṣe tó gbéṣẹ́' },
  { fr: ['objectif', 'objectifs', 'but', 'buts', 'cible'], en: ['objective', 'objectives', 'goal', 'goals', 'target'], ha: 'manufa', yo: 'àfojúsùn' },
  { fr: ['résultat', 'résultats', 'issue'], en: ['result', 'results', 'outcome'], ha: 'sakamako', yo: 'èsì' },
  { fr: ['réunion', 'réunions', 'conférence', 'séance', 'assemblée'], en: ['meeting', 'meetings', 'conference', 'session'], ha: 'taro', yo: 'ìpàdé' },
  { fr: ['décision', 'décisions', 'choix'], en: ['decision', 'decisions', 'choice'], ha: 'shawara', yo: 'ìpinnu' },
  { fr: ['plan', 'plans', 'programme', 'programmes', 'planification'], en: ['plan', 'plans', 'program', 'schedule'], ha: 'shiri', yo: 'ètò' },
  { fr: ['projet', 'projets'], en: ['project', 'projects'], ha: 'shiri', yo: 'iṣẹ́-àkànṣe' },
  { fr: ['activité', 'activités', 'tâche', 'tâches', 'opération', 'opérations'], en: ['activity', 'activities', 'task', 'tasks', 'operation'], ha: 'aiki', yo: 'iṣẹ́' },
  { fr: ['travail', 'travaux', 'emploi', 'métier', 'profession'], en: ['work', 'job', 'employment', 'profession'], ha: 'aiki', yo: 'iṣẹ́' },
  { fr: ['service', 'services', 'prestation', 'prestations'], en: ['service', 'services'], ha: 'hidima', yo: 'iṣẹ́ ìtọ́jú' },
  { fr: ['produit', 'produits', 'article', 'articles', 'bien', 'biens'], en: ['product', 'products', 'item', 'goods'], ha: 'samfur', yo: 'ọjà' },
  { fr: ['qualité', 'excellence', 'valeur'], en: ['quality', 'excellence', 'value'], ha: 'inganci', yo: 'ìgbẹ́kẹ̀lé' },
  { fr: ['sécurité', 'protection', 'sûreté'], en: ['security', 'safety', 'protection'], ha: 'tsaro', yo: 'ààbò' },
  { fr: ['risque', 'risques', 'danger', 'problème', 'problèmes', 'difficulté'], en: ['risk', 'risks', 'danger', 'problem', 'problems', 'issue'], ha: 'matsala', yo: 'ìṣòro' },
  { fr: ['solution', 'solutions', 'réponse', 'réponses'], en: ['solution', 'solutions', 'answer', 'answers'], ha: 'mafita', yo: 'ojútùú' },
  { fr: ['question', 'questions', 'demande', 'demandes'], en: ['question', 'questions', 'request'], ha: 'tambaya', yo: 'ìbéèrè' },
  { fr: ['innovation', 'nouveauté'], en: ['innovation'], ha: 'ƙirƙira sabon abu', yo: 'ìmọ̀ tuntun' },
  { fr: ['contrat', 'contrats', 'accord', 'accords', 'convention'], en: ['contract', 'contracts', 'agreement'], ha: 'kwangila', yo: 'àdéhùn' },
  { fr: ['loi', 'lois', 'règle', 'règles', 'règlement', 'norme', 'normes'], en: ['law', 'laws', 'rule', 'rules', 'regulation', 'standard'], ha: 'doka', yo: 'òfin' },
  { fr: ['droit', 'droits', 'justice'], en: ['right', 'rights', 'justice'], ha: 'haƙƙi', yo: 'ẹ̀tọ́' },
  { fr: ['devoir', 'devoirs', 'obligation', 'responsabilité'], en: ['duty', 'obligation', 'responsibility'], ha: 'nauyi', yo: 'ojúṣe' },
  { fr: ['gouvernement', 'état', 'ministère', 'autorité', 'autorités'], en: ['government', 'state', 'ministry', 'authority'], ha: 'gwamnati', yo: 'ìjọba' },
  { fr: ['citoyen', 'citoyens', 'citoyenne', 'membre', 'membres'], en: ['citizen', 'citizens', 'member', 'members'], ha: 'ɗan ƙasa', yo: 'ọmọ ìlú' },
  { fr: ['liberté', 'indépendance'], en: ['freedom', 'liberty', 'independence'], ha: '’yanci', yo: 'òmìnira' },
  { fr: ['paix', 'calme', 'stabilité'], en: ['peace', 'calm', 'stability'], ha: 'zaman lafiya', yo: 'àlàáfíà' },
  { fr: ['unité', 'solidarité', 'coopération', 'collaboration'], en: ['unity', 'solidarity', 'cooperation'], ha: 'haɗin kai', yo: 'ìṣọ̀kan' },
  { fr: ['signature', 'sceau'], en: ['signature', 'seal'], ha: 'sa hannu', yo: 'ìbuwọ́lù' },
  { fr: ['certificat', 'attestation', 'diplôme', 'titre'], en: ['certificate', 'diploma', 'title'], ha: 'takardar shaida', yo: 'ìwé ẹ̀rí' },
  { fr: ['chapitre', 'section', 'partie', 'paragraphe', 'ligne'], en: ['chapter', 'section', 'part', 'paragraph', 'line'], ha: 'babi', yo: 'orí' },
  { fr: ['page', 'pages', 'feuille'], en: ['page', 'pages', 'sheet'], ha: 'shafi', yo: 'ojú-ìwé' },
  { fr: ['livre', 'livres', 'ouvrage', 'manuel'], en: ['book', 'books', 'manual'], ha: 'littafi', yo: 'ìwé' },
  { fr: ['texte', 'textes', 'contenu', 'message', 'discours'], en: ['text', 'texts', 'content', 'message'], ha: 'rubutu', yo: 'ọ̀rọ̀' },
  { fr: ['mot', 'mots', 'terme', 'termes', 'expression'], en: ['word', 'words', 'term', 'phrase'], ha: 'kalma', yo: 'ọ̀rọ̀' },
  { fr: ['langue', 'langues', 'langage'], en: ['language', 'languages'], ha: 'harshe', yo: 'èdè' },
  { fr: ['traduction', 'traductions', 'interprétation'], en: ['translation', 'translations', 'interpretation'], ha: 'fassara', yo: 'ìtumọ̀' },
  { fr: ['voix', 'ton', 'son'], en: ['voice', 'tone', 'sound'], ha: 'murya', yo: 'ohùn' },
  { fr: ['audio', 'enregistrement'], en: ['audio', 'recording'], ha: 'sauti', yo: 'ohùn' },
  { fr: ['lecture'], en: ['reading'], ha: 'karatu', yo: 'kíkà' },
  { fr: ['écriture'], en: ['writing'], ha: 'rubutu', yo: 'kíkọ' },
  { fr: ['information', 'informations', 'renseignement', 'donnée', 'données'], en: ['information', 'data', 'details'], ha: 'bayani', yo: 'ìfitónilétí' },
  { fr: ['système', 'systèmes', 'plateforme', 'outil', 'outils'], en: ['system', 'systems', 'platform', 'tool', 'tools'], ha: 'tsari', yo: 'ètò' },
  { fr: ['application', 'applications', 'logiciel', 'programme'], en: ['application', 'app', 'software'], ha: 'manhaja', yo: 'ìṣàfilọ́lẹ̀' },
  { fr: ['technologie', 'technologies', 'numérique', 'informatique', 'internet', 'réseau'], en: ['technology', 'digital', 'internet', 'network'], ha: 'fasaha', yo: 'ìmọ̀ ẹ̀rọ' },
  { fr: ['résumé', 'synthèse'], en: ['summary', 'abstract'], ha: 'taƙaitawa', yo: 'àkópọ̀' },
  { fr: ['introduction', 'préface', 'début'], en: ['introduction', 'preface', 'beginning'], ha: 'gabatarwa', yo: 'ìfáàrà' },
  { fr: ['conclusion', 'fin'], en: ['conclusion', 'end'], ha: 'ƙarshe', yo: 'ìparí' },
  { fr: ['sommaire', 'table'], en: ['table of contents', 'summary'], ha: 'jerin abubuwan ciki', yo: 'àtẹ àkóónú' },
  { fr: ['exemple', 'exemples', 'modèle', 'modèles'], en: ['example', 'examples', 'model'], ha: 'misali', yo: 'àpẹẹrẹ' },
  { fr: ['méthode', 'méthodes', 'méthodologie', 'procédure', 'processus', 'étape', 'étapes'], en: ['method', 'methodology', 'procedure', 'process', 'step', 'steps'], ha: 'hanya', yo: 'ọ̀nà' },
  { fr: ['analyse', 'analyses', 'étude', 'études', 'recherche', 'recherches', 'examen'], en: ['analysis', 'study', 'research', 'examination'], ha: 'nazari', yo: 'ìwádìí' },

  // Education, Health, Society & Geography
  { fr: ['éducation', 'enseignement', 'formation', 'apprentissage'], en: ['education', 'training', 'learning'], ha: 'ilimi', yo: 'ẹ̀kọ́' },
  { fr: ['connaissance', 'connaissances', 'savoir', 'science', 'sciences'], en: ['knowledge', 'science', 'sciences'], ha: 'ilimi', yo: 'ìmọ̀' },
  { fr: ['école', 'écoles', 'collège', 'lycée'], en: ['school', 'schools'], ha: 'makaranta', yo: 'ilé-ìwé' },
  { fr: ['université', 'faculté', 'institut'], en: ['university', 'college', 'institute'], ha: 'jami’a', yo: 'fásitì' },
  { fr: ['étudiant', 'étudiants', 'élève', 'élèves', 'apprenant'], en: ['student', 'students', 'pupil'], ha: 'ɗalibi', yo: 'akẹ́kọ̀ọ́' },
  { fr: ['professeur', 'enseignant', 'enseignants', 'maître', 'formateur'], en: ['teacher', 'teachers', 'professor', 'instructor'], ha: 'malami', yo: 'olùkọ́' },
  { fr: ['santé', 'hygiène'], en: ['health', 'hygiene'], ha: 'lafiya', yo: 'ìlera' },
  { fr: ['médecine', 'traitement', 'soin', 'soins', 'médicament'], en: ['medicine', 'treatment', 'care'], ha: 'magani', yo: 'ìtọ́jú' },
  { fr: ['hôpital', 'clinique', 'centre'], en: ['hospital', 'clinic', 'center'], ha: 'asibiti', yo: 'ilé-ìwòsàn' },
  { fr: ['médecin', 'docteur', 'infirmier'], en: ['doctor', 'physician', 'nurse'], ha: 'likita', yo: 'dókítà' },
  { fr: ['maladie', 'maladies'], en: ['disease', 'illness'], ha: 'cuta', yo: 'àìsàn' },
  { fr: ['vie', 'existence'], en: ['life', 'existence'], ha: 'rayuwa', yo: 'ìgbésí ayé' },
  { fr: ['mort', 'décès'], en: ['death'], ha: 'mutuwa', yo: 'ikú' },
  { fr: ['personne', 'personnes', 'individu', 'gens', 'humain', 'humains'], en: ['person', 'people', 'individual', 'human'], ha: 'mutum', yo: 'ènìyàn' },
  { fr: ['homme', 'hommes', 'monsieur'], en: ['man', 'men', 'mister'], ha: 'namiji', yo: 'ọkùnrin' },
  { fr: ['femme', 'femmes', 'madame'], en: ['woman', 'women', 'madam'], ha: 'mace', yo: 'obìnrin' },
  { fr: ['enfant', 'enfants', 'jeune', 'jeunes', 'jeunesse'], en: ['child', 'children', 'youth'], ha: 'yaro', yo: 'ọmọ' },
  { fr: ['famille', 'familles', 'foyer'], en: ['family', 'families', 'household'], ha: 'iyali', yo: 'ẹbí' },
  { fr: ['père', 'papa'], en: ['father', 'dad'], ha: 'uba', yo: 'bàbá' },
  { fr: ['mère', 'maman'], en: ['mother', 'mom'], ha: 'uwa', yo: 'ìyá' },
  { fr: ['frère', 'frères'], en: ['brother', 'brothers'], ha: 'ɗan’uwa', yo: 'arakùnrin' },
  { fr: ['sœur', 'soeur', 'sœurs'], en: ['sister', 'sisters'], ha: '’yar’uwa', yo: 'arabìnrin' },
  { fr: ['ami', 'amis', 'amie', 'camarade'], en: ['friend', 'friends'], ha: 'aboki', yo: 'ọ̀rẹ́' },
  { fr: ['peuple', 'population', 'communauté', 'société'], en: ['people', 'population', 'community'], ha: 'al’umma', yo: 'àwùjọ' },
  { fr: ['maison', 'bâtiment', 'logement'], en: ['house', 'home', 'building'], ha: 'gida', yo: 'ilé' },
  { fr: ['ville', 'cité', 'capitale'], en: ['city', 'town', 'capital'], ha: 'birni', yo: 'ìlú' },
  { fr: ['village', 'campagne'], en: ['village'], ha: 'ƙauye', yo: 'abúlé' },
  { fr: ['pays', 'nation', 'patrie'], en: ['country', 'nation'], ha: 'ƙasa', yo: 'orílẹ̀-èdè' },
  { fr: ['continent', 'région', 'zone', 'territoire'], en: ['continent', 'region', 'area', 'territory'], ha: 'yanki', yo: 'agbègbè' },
  { fr: ['afrique'], en: ['africa'], ha: 'Afirka', yo: 'Áfíríkà' },
  { fr: ['europe'], en: ['europe'], ha: 'Turai', yo: 'Yúróòpù' },
  { fr: ['monde', 'terre', 'planète', 'environnement', 'nature'], en: ['world', 'earth', 'planet', 'environment', 'nature'], ha: 'duniya', yo: 'agbáyé' },
  { fr: ['eau', 'pluie', 'fleuve', 'rivière'], en: ['water', 'rain', 'river'], ha: 'ruwa', yo: 'omi' },
  { fr: ['nourriture', 'aliment', 'alimentation', 'repas', 'pain'], en: ['food', 'meal', 'bread'], ha: 'abinci', yo: 'oúnjẹ' },
  { fr: ['route', 'chemin', 'rue', 'voyage', 'transport'], en: ['road', 'way', 'street', 'trip', 'transport'], ha: 'hanya', yo: 'ọ̀nà' },
  { fr: ['histoire', 'passé'], en: ['history', 'past'], ha: 'tarihi', yo: 'ìtàn' },
  { fr: ['culture', 'tradition', 'coutume'], en: ['culture', 'tradition', 'custom'], ha: 'al’ada', yo: 'àṣà' },
  { fr: ['religion', 'foi'], en: ['religion', 'faith'], ha: 'addini', yo: 'ẹ̀sìn' },
  { fr: ['dieu', 'seigneur'], en: ['god', 'lord'], ha: 'Allah', yo: 'Ọlọ́run' },

  // Time & Calendar
  { fr: ['temps', 'durée', 'période', 'moment', 'époque'], en: ['time', 'duration', 'period', 'moment'], ha: 'lokaci', yo: 'àkókò' },
  { fr: ['jour', 'jours', 'journée'], en: ['day', 'days'], ha: 'rana', yo: 'ọjọ́' },
  { fr: ['nuit', 'nuits'], en: ['night', 'nights'], ha: 'dare', yo: 'òru' },
  { fr: ['matin', 'matinée'], en: ['morning'], ha: 'safe', yo: 'àárọ̀' },
  { fr: ['soir', 'soirée'], en: ['evening'], ha: 'yamma', yo: 'ìrọ́lẹ́' },
  { fr: ['semaine', 'semaines'], en: ['week', 'weeks'], ha: 'mako', yo: 'ọ̀sẹ̀' },
  { fr: ['mois'], en: ['month', 'months'], ha: 'wata', yo: 'oṣù' },
  { fr: ['année', 'années', 'an', 'ans'], en: ['year', 'years'], ha: 'shekara', yo: 'ọdún' },
  { fr: ['heure', 'heures'], en: ['hour', 'hours'], ha: 'awa', yo: 'wákàtí' },
  { fr: ['minute', 'minutes'], en: ['minute', 'minutes'], ha: 'minti', yo: 'ìṣẹ́jú' },
  { fr: ['avenir', 'futur'], en: ['future'], ha: 'makoma', yo: 'ọjọ́-iwájú' },
  { fr: ['présent', 'actualité'], en: ['present', 'current'], ha: 'yanzu', yo: 'àkókò yìí' },

  // Adjectives & Qualifiers
  { fr: ['bon', 'bonne', 'bons', 'bonnes', 'excellent', 'excellente', 'meilleur', 'meilleure'], en: ['good', 'excellent', 'best', 'better', 'nice'], ha: 'mai kyau', yo: 'dáradára' },
  { fr: ['mauvais', 'mauvaise', 'mauvaises'], en: ['bad', 'poor', 'wrong'], ha: 'mara kyau', yo: 'buburu' },
  { fr: ['grand', 'grande', 'grands', 'grandes', 'gros', 'grosse', 'vaste', 'immense'], en: ['big', 'great', 'large', 'huge'], ha: 'babba', yo: 'ńlá' },
  { fr: ['petit', 'petite', 'petits', 'petites', 'faible'], en: ['small', 'little', 'short'], ha: 'ƙarami', yo: 'kékeré' },
  { fr: ['nouveau', 'nouvelle', 'nouveaux', 'nouvelles', 'récent', 'récente', 'moderne'], en: ['new', 'recent', 'modern'], ha: 'sabo', yo: 'tuntun' },
  { fr: ['ancien', 'ancienne', 'anciens', 'vieux', 'vieille', 'passé'], en: ['old', 'ancient', 'former'], ha: 'tsoho', yo: 'àtijọ́' },
  { fr: ['important', 'importante', 'importants', 'importantes', 'essentiel', 'essentielle', 'majeur', 'majeure', 'capital', 'crucial'], en: ['important', 'essential', 'major', 'crucial', 'key'], ha: 'mai muhimmanci', yo: 'pàtàkì' },
  { fr: ['nécessaire', 'indispensable', 'obligatoire'], en: ['necessary', 'required', 'mandatory'], ha: 'wajibi', yo: 'ṣe pàtàkì' },
  { fr: ['utile', 'utiles', 'bénéfique', 'efficace', 'performant'], en: ['useful', 'helpful', 'effective', 'efficient'], ha: 'mai amfani', yo: 'wúlò' },
  { fr: ['facile', 'faciles', 'simple', 'simples', 'aisé'], en: ['easy', 'simple'], ha: 'mai sauƙi', yo: 'rọrùn' },
  { fr: ['difficile', 'difficiles', 'complexe', 'complexes', 'dur', 'dure'], en: ['difficult', 'hard', 'complex'], ha: 'mai wahala', yo: 'ṣòro' },
  { fr: ['rapide', 'rapides'], en: ['fast', 'quick', 'rapid'], ha: 'mai sauri', yo: 'yára' },
  { fr: ['lent', 'lente'], en: ['slow'], ha: 'mai jinkiri', yo: 'lọ́ra' },
  { fr: ['clair', 'claire', 'clairs', 'précis', 'précise', 'exact', 'exacte'], en: ['clear', 'precise', 'accurate'], ha: 'bayyananne', yo: 'kedere' },
  { fr: ['complet', 'complète', 'complets', 'entier', 'entière', 'total', 'totale', 'intégral'], en: ['complete', 'full', 'total', 'entire'], ha: 'cikakke', yo: 'kíkún' },
  { fr: ['général', 'générale', 'généraux', 'global', 'globale', 'commun', 'commune'], en: ['general', 'global', 'common'], ha: 'gaba ɗaya', yo: 'gbogbogbòò' },
  { fr: ['particulier', 'particulière', 'spécial', 'spéciale', 'spécifique'], en: ['special', 'specific', 'particular'], ha: 'na musamman', yo: 'pàtàkì' },
  { fr: ['public', 'publique', 'publics', 'officiel', 'officielle'], en: ['public', 'official'], ha: 'na hukuma', yo: 'ti ìjọba' },
  { fr: ['privé', 'privée', 'personnel', 'personnelle'], en: ['private', 'personal'], ha: 'na sirri', yo: 'ti ara ẹni' },
  { fr: ['professionnel', 'professionnelle', 'professionnels'], en: ['professional'], ha: 'ƙwararre', yo: 'ọ̀jọ̀gbọ́n' },
  { fr: ['gratuit', 'gratuite', 'gratuits'], en: ['free'], ha: 'kyauta', yo: 'ọ̀fẹ́' },
  { fr: ['cher', 'chère', 'payant', 'payante'], en: ['expensive', 'paid'], ha: 'mai tsada', yo: 'olówó iyebíye' },
  { fr: ['fort', 'forte', 'puissant', 'puissante', 'solide'], en: ['strong', 'powerful', 'solid'], ha: 'mai ƙarfi', yo: 'alágbára' },
  { fr: ['riche'], en: ['rich', 'wealthy'], ha: 'mai arziki', yo: 'ọlọ́rọ̀' },
  { fr: ['pauvre'], en: ['poor'], ha: 'talaka', yo: 'tálákà' },
  { fr: ['heureux', 'heureuse', 'content', 'contente', 'joyeux'], en: ['happy', 'glad', 'joyful'], ha: 'mai farin ciki', yo: 'aláyọ̀' },
  { fr: ['triste'], en: ['sad'], ha: 'mai baƙin ciki', yo: 'bànújẹ́' },
  { fr: ['libre', 'libres'], en: ['free', 'open'], ha: '’yantacce', yo: 'òmìnira' },
  { fr: ['sûr', 'sûre', 'certain', 'certaine', 'fiable', 'sécurisé'], en: ['safe', 'sure', 'certain', 'reliable', 'secure'], ha: 'amintacce', yo: 'dájú' },
  { fr: ['vrai', 'vraie', 'véritable', 'réel', 'réelle'], en: ['true', 'real'], ha: 'gaskiya', yo: 'òótọ́' },
  { fr: ['faux', 'fausse'], en: ['false', 'wrong'], ha: 'ƙarya', yo: 'irọ́' },
  { fr: ['possible', 'possibles'], en: ['possible'], ha: 'mai yiwuwa', yo: 'ṣeéṣe' },
  { fr: ['impossible'], en: ['impossible'], ha: 'ba zai yiwu ba', yo: 'kò ṣeéṣe' },
  { fr: ['premier', 'première', 'premiers', 'initial', 'initiale'], en: ['first', 'initial'], ha: 'na farko', yo: 'àkọ́kọ́' },
  { fr: ['dernier', 'dernière', 'final', 'finale'], en: ['last', 'final'], ha: 'na ƙarshe', yo: 'ìkẹyìn' },
  { fr: ['prochain', 'prochaine', 'suivant', 'suivante'], en: ['next', 'following'], ha: 'na gaba', yo: 'tó kàn' },
  { fr: ['précédent', 'précédente'], en: ['previous'], ha: 'na baya', yo: 'tẹ́lẹ̀' },
  { fr: ['principal', 'principale', 'principaux', 'central', 'centrale'], en: ['main', 'primary', 'central'], ha: 'babba', yo: 'pàtàkì jùlọ' },
  { fr: ['annuel', 'annuelle', 'annuels', 'annuelles'], en: ['annual', 'yearly'], ha: 'na shekara-shekara', yo: 'ọdọọdún' },
  { fr: ['mensuel', 'mensuelle'], en: ['monthly'], ha: 'na kowane wata', yo: 'oṣooṣù' },
  { fr: ['quotidien', 'quotidienne', 'journalière'], en: ['daily'], ha: 'na yau da kullum', yo: 'ojoojúmọ́' },
  { fr: ['durable', 'durables', 'permanent', 'permanente'], en: ['sustainable', 'durable', 'permanent'], ha: 'mai ɗorewa', yo: 'alágbéró' },
  { fr: ['mondial', 'mondiale', 'international', 'internationale'], en: ['global', 'worldwide', 'international'], ha: 'na duniya', yo: 'káàkiri ayé' },
  { fr: ['national', 'nationale', 'nationaux'], en: ['national'], ha: 'na ƙasa', yo: 'ti orílẹ̀-èdè' },
  { fr: ['local', 'locale', 'locaux'], en: ['local'], ha: 'na gida', yo: 'ti agbègbè' },
  { fr: ['africain', 'africaine', 'africains'], en: ['african'], ha: 'na Afirka', yo: 'ti Áfíríkà' },
  { fr: ['multilingue', 'multilingues'], en: ['multilingual'], ha: 'mai harsuna da yawa', yo: 'olópò èdè' },
  { fr: ['autonome', 'autonomes', 'indépendant', 'indépendante'], en: ['autonomous', 'independent'], ha: 'mai cin gashin kansa', yo: 'adánidá' },
  { fr: ['haut', 'haute', 'élevé', 'élevée'], en: ['high', 'tall'], ha: 'sama', yo: 'gíga' },
  { fr: ['bas', 'basse'], en: ['low'], ha: 'ƙasa', yo: 'kéré' },
  { fr: ['long', 'longue', 'longs'], en: ['long'], ha: 'tsayi', yo: 'gígùn' },
  { fr: ['court', 'courte'], en: ['short'], ha: 'gajere', yo: 'kúrú' },
  { fr: ['seul', 'seule', 'unique'], en: ['alone', 'single', 'unique'], ha: 'kaɗai', yo: 'nìkan' },
  { fr: ['disponible', 'disponibles', 'prêt', 'prête'], en: ['available', 'ready'], ha: 'akwai', yo: 'wà ní ààyè' },
  { fr: ['confiant', 'confidentiel', 'confidentielle', 'sécuritaire'], en: ['confidential', 'trusted'], ha: 'na sirri', yo: 'àṣírí' },
  { fr: ['naturel', 'naturelle', 'naturels'], en: ['natural'], ha: 'na halitta', yo: 'àdánidá' },
  { fr: ['social', 'sociale', 'sociaux', 'sociales'], en: ['social'], ha: 'na zamantakewa', yo: 'ti àwùjọ' },
  { fr: ['priorité', 'priorités', 'prioritaire'], en: ['priority', 'priorities'], ha: 'fifikin abu', yo: 'ohun pàtàkì àkọ́kọ́' },
  { fr: ['facture', 'factures'], en: ['invoice', 'bill', 'invoices'], ha: 'takardar kuɗi', yo: 'ìwé ìsanwó' },
  { fr: ['veuillez', 'merci de'], en: ['please', 'kindly'], ha: 'don Allah ku', yo: 'jọ̀wọ́ ẹ' },
  { fr: ['cordialement', 'salutations'], en: ['regards', 'sincerely', 'greetings'], ha: 'tare da gaisuwa', yo: 'pẹ̀lú ìkíni' },
  { fr: ['monsieur', 'madame'], en: ['sir', 'madam', 'mr', 'mrs'], ha: 'malam', yo: 'ọ̀gbẹ́ni' },
  { fr: ['direction', 'directions'], en: ['management', 'leadership', 'direction'], ha: 'shugabanci', yo: 'ìdarí' },
  { fr: ['équipement', 'équipements', 'matériel', 'matériels'], en: ['equipment', 'hardware', 'material'], ha: 'kayan aiki', yo: 'ohun èlò iṣẹ́' },
  { fr: ['personnel', 'personnels', 'employé', 'employés', 'salarié', 'salariés'], en: ['staff', 'personnel', 'employee', 'employees'], ha: 'ma’aikata', yo: 'òṣìṣẹ́' },
  { fr: ['salaire', 'salaires', 'rémunération', 'paie'], en: ['salary', 'salaries', 'wage', 'pay'], ha: 'albashi', yo: 'owó oṣù' },
  { fr: ['paiement', 'paiements', 'règlement'], en: ['payment', 'payments'], ha: 'biyan kuɗi', yo: 'ìsanwó' },
  { fr: ['budget', 'budgets'], en: ['budget', 'budgets'], ha: 'kasafin kuɗi', yo: 'ìṣúná owó' },
  { fr: ['dépense', 'dépenses', 'coût', 'coûts'], en: ['expense', 'expenses', 'cost', 'costs'], ha: 'kashe kuɗi', yo: 'ìnáwó' },
  { fr: ['recette', 'recettes', 'revenu', 'revenus', 'bénéfice', 'bénéfices', 'profit'], en: ['revenue', 'income', 'profit', 'earnings'], ha: 'riɓa', yo: 'èrè' },
  { fr: ['perte', 'pertes', 'déficit'], en: ['loss', 'losses', 'deficit'], ha: 'asara', yo: 'àdánù' },
  { fr: ['fournisseur', 'fournisseurs'], en: ['supplier', 'suppliers', 'vendor'], ha: 'mai kawo kaya', yo: 'olùpèsè' },
  { fr: ['livraison', 'livraisons', 'expédition'], en: ['delivery', 'shipping'], ha: 'isar da kaya', yo: 'ìfijiṣẹ́' },
  { fr: ['commande', 'commandes'], en: ['order', 'orders'], ha: 'oda', yo: 'àṣẹ rírà' },
  { fr: ['réception', 'accueil'], en: ['reception', 'receipt'], ha: 'karɓa', yo: 'ìtẹ́wọ́gbà' },
  { fr: ['statistique', 'statistiques', 'pourcentage'], en: ['statistic', 'statistics', 'percentage'], ha: 'ƙididdiga', yo: 'ìṣirò' },
  { fr: ['augmentation', 'hausse', 'croissance'], en: ['increase', 'growth', 'rise'], ha: 'ƙaruwa', yo: 'ìbísí' },
  { fr: ['diminution', 'baisse', 'réduction'], en: ['decrease', 'reduction', 'drop'], ha: 'raguwa', yo: 'ìdínkù' },
  { fr: ['moyenne', 'moyen', 'moyens'], en: ['average', 'mean', 'means'], ha: 'matsakaici', yo: 'ààrin' },
  { fr: ['total', 'totale', 'totaux', 'ensemble'], en: ['total', 'overall'], ha: 'jimla', yo: 'àpapọ̀' },
  { fr: ['partiel', 'partielle', 'partiels'], en: ['partial'], ha: 'rabin', yo: 'apá kan' },
  { fr: ['provisoire', 'temporaire'], en: ['provisional', 'temporary'], ha: 'na wucin gadi', yo: 'fún ìgbà díẹ̀' },
  { fr: ['définitif', 'définitive', 'définitivement'], en: ['final', 'definitive', 'permanently'], ha: 'na dindindin', yo: 'pátápátá' },
  { fr: ['urgent', 'urgente', 'urgents', 'immédiat', 'immédiate'], en: ['urgent', 'immediate'], ha: 'na gaggawa', yo: 'kánjúkánjú' },
  { fr: ['régulier', 'régulière', 'régulièrement'], en: ['regular', 'regularly'], ha: 'akalla', yo: 'déédéé' },
  { fr: ['hebdomadaire'], en: ['weekly'], ha: 'na mako-mako', yo: 'ọ̀sọ̀ọ̀sẹ̀' },
  { fr: ['annexe', 'annexes', 'pièce'], en: ['appendix', 'attachment', 'annex'], ha: 'ƙarin bayani', yo: 'àfikún' },
  { fr: ['signature', 'signatures'], en: ['signature', 'signatures'], ha: 'sa hannu', yo: 'ìfọwọ́sowọ́pọ̀' },
  { fr: ['mention', 'remarque', 'observation', 'observations'], en: ['note', 'remark', 'observation'], ha: 'lura', yo: 'àkíyèsí' },
  { fr: ['autorisation', 'permission', 'accord'], en: ['authorization', 'permission', 'approval'], ha: 'izini', yo: 'àṣẹ' },
  { fr: ['interdiction', 'refus'], en: ['prohibition', 'refusal'], ha: 'hani', yo: 'ìkọ̀sílẹ̀' },
  { fr: ['conformité', 'conforme'], en: ['compliance', 'compliant'], ha: 'bin ƙa’ida', yo: 'ìbámu pẹ̀lú òfin' },
  { fr: ['suivi', 'contrôle', 'inspection'], en: ['monitoring', 'follow-up', 'inspection'], ha: 'bibiya', yo: 'àbójútó' },
  { fr: ['évaluation', 'bilan', 'audit'], en: ['evaluation', 'assessment', 'audit'], ha: 'kimantawa', yo: 'àgbéyẹ̀wò' },
  { fr: ['amélioration', 'améliorations'], en: ['improvement', 'improvements'], ha: 'ingantawa', yo: 'ìlọsíwájú' },

  // Numbers & Determiners
  { fr: ['zéro'], en: ['zero'], ha: 'sifili', yo: 'odo' },
  { fr: ['un', 'une'], en: ['one', 'a', 'an'], ha: 'ɗaya', yo: 'kan' },
  { fr: ['deux'], en: ['two'], ha: 'biyu', yo: 'méjì' },
  { fr: ['trois'], en: ['three'], ha: 'uku', yo: 'mẹ́ta' },
  { fr: ['quatre'], en: ['four'], ha: 'huɗu', yo: 'mẹ́rin' },
  { fr: ['cinq'], en: ['five'], ha: 'biyar', yo: 'márùn-ún' },
  { fr: ['six'], en: ['six'], ha: 'shida', yo: 'mẹ́fà' },
  { fr: ['sept'], en: ['seven'], ha: 'bakwai', yo: 'méje' },
  { fr: ['huit'], en: ['eight'], ha: 'takwas', yo: 'mẹ́jọ' },
  { fr: ['neuf'], en: ['nine'], ha: 'tara', yo: 'mẹ́sàn-án' },
  { fr: ['dix'], en: ['ten'], ha: 'goma', yo: 'mẹ́wàá' },
  { fr: ['vingt'], en: ['twenty'], ha: 'ashirin', yo: 'ogún' },
  { fr: ['cent'], en: ['hundred'], ha: 'ɗari', yo: 'ọgọ́rùn-ún' },
  { fr: ['mille'], en: ['thousand'], ha: 'dubu', yo: 'ẹgbẹ̀rún' },
  { fr: ['million'], en: ['million'], ha: 'miliyan', yo: 'mílíọ̀nù' },

  // Narrative, Emotions, Daily Feelings & Literary Vocabulary
  { fr: ['retrouver', 'retrouve', 'retrouves', 'retrouvons', 'retrouvez', 'retrouvent', 'retrouvé', 'retrouvée'], en: ['find again', 'meet again', 'rediscover'], ha: 'sake samu', yo: 'tún rí' },
  { fr: ['face', 'visage', 'figure'], en: ['face'], ha: 'fuska', yo: 'ojú' },
  { fr: ['sourire', 'sourires', 'souris', 'sourit', 'sourient', 'souri'], en: ['smile', 'smiles', 'smiling'], ha: 'murmushi', yo: 'ẹ̀rín músẹ́' },
  { fr: ['suffire', 'suffis', 'suffit', 'suffisons', 'suffisez', 'suffisent', 'suffisant', 'suffisante'], en: ['suffice', 'be enough', 'are enough'], ha: 'isa', yo: 'tó' },
  { fr: ['combler', 'comble', 'combles', 'comblons', 'comblez', 'comblent', 'comblé', 'comblée'], en: ['fill', 'fulfill', 'satisfy'], ha: 'cika', yo: 'kún' },
  { fr: ['distraction', 'distractions', 'divertissement', 'divertissements'], en: ['distraction', 'distractions', 'entertainment'], ha: 'shagala', yo: 'ìdánilárayá' },
  { fr: ['endormir', 'endors', 'endort', 'endormons', 'endormez', 'endorment', 'endormi', 'endormie', 'dormir', 'dors', 'dort', 'dorment'], en: ['sleep', 'fall asleep'], ha: 'barci', yo: 'sùn' },
  { fr: ['malaise', 'malaises', 'gêne', 'trouble'], en: ['discomfort', 'unease', 'malaise'], ha: 'rashin jin daɗi', yo: 'àìbalẹ̀ ọkàn' },
  { fr: ['cœur', 'coeur', 'cœurs', 'coeurs', 'âme'], en: ['heart', 'hearts', 'soul'], ha: 'zuciya', yo: 'ọkàn' },
  { fr: ['discret', 'discrète', 'discrets', 'discrètes', 'discrètement'], en: ['discreet', 'quiet', 'subtle'], ha: 'a ɓoye', yo: 'ní ìkọ̀kọ̀' },
  { fr: ['traverser', 'traverse', 'traverses', 'traversons', 'traversez', 'traversent', 'traversé', 'traversée'], en: ['cross', 'go through', 'experience'], ha: 'tsallaka', yo: 'kọjá lọ' },
  { fr: ['sentir', 'sens', 'sent', 'sentons', 'sentez', 'sentent', 'ressentir', 'ressens', 'ressent', 'ressentent', 'ressenti'], en: ['feel', 'feels', 'felt', 'sense'], ha: 'ji', yo: 'ní ìmọ̀lára' },
  { fr: ['vide', 'vides'], en: ['empty', 'emptiness', 'void'], ha: 'fanko', yo: 'òfo' },
  { fr: ['plein', 'pleine', 'pleins', 'pleines'], en: ['full'], ha: 'cike', yo: 'kíkún' },
  { fr: ['silence', 'silencieux', 'silencieuse'], en: ['silence', 'silent', 'quiet'], ha: 'shiru', yo: 'ìdákẹ́jẹ́ẹ́' },
  { fr: ['bruit', 'bruits'], en: ['noise', 'sound'], ha: 'hayaniya', yo: 'ariwo' },
  { fr: ['solitude', 'isolement'], en: ['loneliness', 'solitude'], ha: 'kaɗaici', yo: 'ìdánìkanwà' },
  { fr: ['pensée', 'pensées', 'esprit'], en: ['thought', 'thoughts', 'mind'], ha: 'tunani', yo: 'èrò' },
  { fr: ['sentiment', 'sentiments', 'émotion', 'émotions'], en: ['feeling', 'feelings', 'emotion', 'emotions'], ha: 'ji a zuciya', yo: 'ìmọ̀lára' },
  { fr: ['tristesse', 'chagrin', 'peine', 'douleur'], en: ['sadness', 'sorrow', 'pain'], ha: 'baƙin ciki', yo: 'ìbànújẹ́' },
  { fr: ['joie', 'bonheur', 'plaisir'], en: ['joy', 'happiness', 'pleasure'], ha: 'farin ciki', yo: 'ayọ̀' },
  { fr: ['espoir', 'espérance'], en: ['hope'], ha: 'fata', yo: 'ìrètí' },
  { fr: ['peur', 'crainte', 'angoisse'], en: ['fear', 'anxiety'], ha: 'tsoro', yo: 'ẹ̀rù' },
  { fr: ['doute', 'doutes', 'douter'], en: ['doubt', 'doubts'], ha: 'shakka', yo: 'iyèméjì' },
  { fr: ['sommeil'], en: ['sleep'], ha: 'barci', yo: 'oorun' },
  { fr: ['rêve', 'rêves', 'rêver'], en: ['dream', 'dreams'], ha: 'mafarki', yo: 'àlá' },
  { fr: ['œil', 'oeil', 'yeux'], en: ['eye', 'eyes'], ha: 'ido', yo: 'ojú' },
  { fr: ['regard', 'regards'], en: ['gaze', 'look'], ha: 'kallo', yo: 'ìwòran' },
  { fr: ['larme', 'larmes'], en: ['tear', 'tears'], ha: 'hawaye', yo: 'omijé' },
  { fr: ['souvenir', 'souvenirs', 'mémoire'], en: ['memory', 'memories'], ha: 'tunawa', yo: 'ìrántí' },
  { fr: ['profond', 'profonde', 'profonds', 'profondément'], en: ['deep', 'deeply'], ha: 'mai zurfi', yo: 'jìnlẹ̀' },
  { fr: ['lourd', 'lourde', 'lourds'], en: ['heavy'], ha: 'mai nauyi', yo: 'wúwo' },
  { fr: ['léger', 'légère', 'légers'], en: ['light'], ha: 'mara nauyi', yo: 'fúyẹ́' },
  { fr: ['calme', 'tranquille', 'paisible', 'apaisé'], en: ['calm', 'peaceful', 'quiet'], ha: 'kwanciyar hankali', yo: 'ìbàlẹ̀ ọkàn' },
  { fr: ['doux', 'douce', 'doucement'], en: ['soft', 'gentle', 'sweet'], ha: 'mai laushi', yo: 'dídùn' },
  { fr: ['fatigue', 'fatigué', 'fatiguée', 'épuisé', 'épuisée'], en: ['tired', 'fatigue', 'exhausted'], ha: 'gajiya', yo: 'àárẹ̀' },
  { fr: ['lumière', 'clarté'], en: ['light'], ha: 'haske', yo: 'ìmọ́lẹ̀' },
  { fr: ['ombre', 'obscurité', 'noir'], en: ['shadow', 'darkness', 'dark'], ha: 'duhu', yo: 'òkùnkùn' },
  { fr: ['force', 'courage'], en: ['strength', 'courage'], ha: 'ƙarfi', yo: 'agbára' },
  { fr: ['cacher', 'cache', 'caches', 'cachent', 'caché', 'cachée'], en: ['hide', 'hides', 'hidden'], ha: 'ɓoye', yo: 'fi pamọ́' },
  { fr: ['garder', 'garde', 'gardes', 'gardent', 'gardé'], en: ['keep', 'keeps', 'kept'], ha: 'riƙe', yo: 'tọ́jú' },
  { fr: ['laisser', 'laisse', 'laisses', 'laissent', 'laissé'], en: ['leave', 'let', 'allow'], ha: 'bari', yo: 'fi sílẹ̀' },
  { fr: ['sembler', 'semble', 'semblent', 'paraître', 'paraît', 'paraissent'], en: ['seem', 'seems', 'appear'], ha: 'kama da', yo: 'dà bí' },
  { fr: ['pleurer', 'pleure', 'pleurent', 'pleuré'], en: ['cry', 'weep'], ha: 'kuka', yo: 'sunkún' },
  { fr: ['souffrir', 'souffre', 'souffrent', 'souffert'], en: ['suffer', 'suffers'], ha: 'sha wahala', yo: 'jìyà' },
  { fr: ['guérir', 'guérit', 'guérissent', 'guéri'], en: ['heal', 'recover'], ha: 'warkewa', yo: 'wòsàn' },
  { fr: ['briser', 'brise', 'brisent', 'brisé'], en: ['break', 'broken'], ha: 'karya', yo: 'fọ́' },
  { fr: ['peser', 'pèse', 'pèsent', 'pesé'], en: ['weigh', 'weighs'], ha: 'yi nauyi', yo: 'wúwo' },
  { fr: ['parfois', 'quelquefois'], en: ['sometimes'], ha: 'wani lokaci', yo: 'ní ìgbà mìíràn' },
  { fr: ['souvent', 'fréquemment'], en: ['often', 'frequently'], ha: 'sau da yawa', yo: 'ní ọ̀pọ̀ ìgbà' },
  { fr: ['toujours'], en: ['always'], ha: 'kullum', yo: 'nígbà gbogbo' },
  { fr: ['jamais'], en: ['never', 'ever'], ha: 'ba taɓa ba', yo: 'láíláí' },
  { fr: ['encore', 'toujours'], en: ['still', 'again', 'yet'], ha: 'har yanzu', yo: 'síbẹ̀' },
  { fr: ['déjà'], en: ['already'], ha: 'tuni', yo: 'tẹ́lẹ̀' },
  { fr: ['presque'], en: ['almost', 'nearly'], ha: 'kusan', yo: 'fẹ́rẹ̀' },
  { fr: ['seulement', 'uniquement'], en: ['only', 'just'], ha: 'kawai', yo: 'nìkan' },
  { fr: ['vraiment', 'véritablement'], en: ['really', 'truly'], ha: 'da gaske', yo: 'lótìítọ́' },
  { fr: ['tellement', 'si'], en: ['so', 'so much'], ha: 'sosai', yo: 'tó bẹ́ẹ̀' },
  { fr: ['beaucoup', 'énormément'], en: ['a lot', 'much', 'many'], ha: 'da yawa', yo: 'púpọ̀' },
  { fr: ['trop'], en: ['too much', 'too'], ha: 'da yawa', yo: 'jù' },
  { fr: ['peu'], en: ['little', 'few'], ha: 'kaɗan', yo: 'díẹ̀' },
  { fr: ['plus'], en: ['more'], ha: 'ƙari', yo: 'jù bẹ́ẹ̀ lọ' },
  { fr: ['moins'], en: ['less'], ha: 'ƙasa da', yo: 'dín' },
  { fr: ['bien'], en: ['well', 'good'], ha: 'da kyau', yo: 'dáadáa' },
  { fr: ['mal'], en: ['badly', 'bad'], ha: 'ba daidai ba', yo: 'burúkú' },
  { fr: ['mieux'], en: ['better'], ha: 'mafi kyau', yo: 'dára jù' },
  { fr: ['rien'], en: ['nothing'], ha: 'babu komai', yo: 'ohunkóhun' },
  { fr: ['pourtant', 'malgré', 'cependant'], en: ['yet', 'despite', 'however'], ha: 'duk da haka', yo: 'síbẹ̀' },
  { fr: ['quand', 'lorsque', 'alors'], en: ['when', 'then'], ha: 'lokacin da', yo: 'nígbà tí' },
  { fr: ['avant'], en: ['before'], ha: 'kafin', yo: 'ṣáájú' },
  { fr: ['après'], en: ['after'], ha: 'bayan', yo: 'lẹ́yìn' },
  { fr: ['devant'], en: ['in front of'], ha: 'gaba', yo: 'níwájú' },
  { fr: ['derrière'], en: ['behind'], ha: 'baya', yo: 'lẹ́yìn' },
  { fr: ['autour'], en: ['around'], ha: 'kewaye', yo: 'yíká' },
  { fr: ['loin'], en: ['far'], ha: 'nesa', yo: 'jìnnà' },
  { fr: ['près'], en: ['near', 'close'], ha: 'kusa', yo: 'ní tòsí' },
  { fr: ['que', 'qui', 'quoi', 'dont'], en: ['that', 'which', 'who', 'what'], ha: 'wanda', yo: 'tí' },
  { fr: ['en'], en: ['in', 'of it'], ha: 'a cikin', yo: 'nínú' },
  { fr: ['y'], en: ['there'], ha: 'can', yo: 'níbẹ̀' },
  { fr: ['conscient', 'consciente', 'conscients', 'conscientes'], en: ['aware', 'conscious'], ha: 'mai sani', yo: 'mọ̀ dájú' },
  { fr: ['conscience'], en: ['awareness', 'consciousness'], ha: 'hankali', yo: 'ìmọ̀-ọkàn' },
  { fr: ['sentiment', 'sentiments'], en: ['feeling', 'feelings'], ha: 'ji a zuciya', yo: 'ìmọ̀lára' },
  { fr: ['émotion', 'émotions'], en: ['emotion', 'emotions'], ha: 'motsin rai', yo: 'ìmọ̀lára ọkàn' },
  { fr: ['moment', 'moments'], en: ['moment', 'moments'], ha: 'lokaci', yo: 'àkókò' },
  { fr: ['instant', 'instants'], en: ['instant', 'moment'], ha: 'ɗan lokaci', yo: 'ìṣẹ́jú-àáyá' },
];

// Build fast O(1) lookup maps lazily
let initialized = false;
const FR_TO_HA = new Map<string, string>();
const FR_TO_YO = new Map<string, string>();
const EN_TO_HA = new Map<string, string>();
const EN_TO_YO = new Map<string, string>();
const HA_TO_FR = new Map<string, string>();
const HA_TO_EN = new Map<string, string>();
const YO_TO_FR = new Map<string, string>();
const YO_TO_EN = new Map<string, string>();

const FOLDED_FR_TO_HA = new Map<string, string>();
const FOLDED_FR_TO_YO = new Map<string, string>();
const FOLDED_HA_TO_FR = new Map<string, string>();
const FOLDED_YO_TO_FR = new Map<string, string>();

export function foldAfricanDiacritics(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ɓ/g, 'b')
    .replace(/ɗ/g, 'd')
    .replace(/ƙ/g, 'k')
    .replace(/ƴ/g, 'y')
    .replace(/[’']/g, "'");
}

function ensureMapsInitialized() {
  if (initialized) return;
  initialized = true;

  for (const tuple of AFRICAN_WORD_TUPLES) {
    const primaryFr = tuple.fr[0];
    const primaryEn = tuple.en[0];

    for (const f of tuple.fr) {
      const k = f.toLowerCase().trim();
      if (!FR_TO_HA.has(k)) FR_TO_HA.set(k, tuple.ha);
      if (!FR_TO_YO.has(k)) FR_TO_YO.set(k, tuple.yo);
      const fk = foldAfricanDiacritics(k);
      if (!FOLDED_FR_TO_HA.has(fk)) FOLDED_FR_TO_HA.set(fk, tuple.ha);
      if (!FOLDED_FR_TO_YO.has(fk)) FOLDED_FR_TO_YO.set(fk, tuple.yo);
    }

    for (const e of tuple.en) {
      const k = e.toLowerCase().trim();
      if (!EN_TO_HA.has(k)) EN_TO_HA.set(k, tuple.ha);
      if (!EN_TO_YO.has(k)) EN_TO_YO.set(k, tuple.yo);
    }

    const haKey = tuple.ha.toLowerCase().trim();
    if (!HA_TO_FR.has(haKey)) HA_TO_FR.set(haKey, primaryFr);
    if (!HA_TO_EN.has(haKey)) HA_TO_EN.set(haKey, primaryEn);
    const haFolded = foldAfricanDiacritics(haKey);
    if (!FOLDED_HA_TO_FR.has(haFolded)) FOLDED_HA_TO_FR.set(haFolded, primaryFr);

    const yoKey = tuple.yo.toLowerCase().trim();
    if (!YO_TO_FR.has(yoKey)) YO_TO_FR.set(yoKey, primaryFr);
    if (!YO_TO_EN.has(yoKey)) YO_TO_EN.set(yoKey, primaryEn);
    const yoFolded = foldAfricanDiacritics(yoKey);
    if (!FOLDED_YO_TO_FR.has(yoFolded)) FOLDED_YO_TO_FR.set(yoFolded, primaryFr);
  }
}

/**
 * Applies multi-word phraseological rules before single-token lookup so
 * expressions like "dans le cadre de", "rapport annuel", "il y a" translate idiomatically.
 */
export function applyAfricanPhraseRules(
  text: string,
  src: string,
  tgt: string,
  preserveCaseFn: (orig: string, translated: string) => string
): { workingText: string; placeholderMap: Map<string, string> } {
  const placeholderMap = new Map<string, string>();
  if (!text || (src !== 'fr' && src !== 'en') || (tgt !== 'ha' && tgt !== 'yo')) {
    return { workingText: text, placeholderMap };
  }

  const expandedRules: { pattern: string; target: string }[] = [];
  for (const rule of AFRICAN_PHRASE_RULES) {
    const sources = src === 'fr' ? rule.fr : rule.en;
    const targetText = tgt === 'ha' ? rule.ha : rule.yo;
    for (const phrase of sources) {
      expandedRules.push({ pattern: phrase, target: targetText });
    }
  }
  expandedRules.sort((a, b) => b.pattern.length - a.pattern.length);

  let working = text;
  let idx = 0;

  for (const item of expandedRules) {
    const escaped = item.pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'giu');
    if (regex.test(working)) {
      working = working.replace(regex, (matched) => {
        const token = `__AFR_PHRASE_${idx++}__`;
        placeholderMap.set(token, preserveCaseFn(matched, item.target));
        return token;
      });
    }
  }

  return { workingText: working, placeholderMap };
}

/**
 * Generates candidate base stems for inflected French or English words so
 * unseen plurals, feminines, conjugated verbs, and adverbs resolve cleanly.
 */
function buildCandidateStems(word: string, src: string): string[] {
  const lower = word.toLowerCase().trim();
  const candidates: string[] = [lower];

  if (src === 'fr') {
    if (lower.endsWith('aux') && lower.length > 4) {
      candidates.push(lower.slice(0, -3) + 'al');
    }
    if (lower.endsWith('elles') && lower.length > 6) {
      candidates.push(lower.slice(0, -3)); // annuelles -> annuel
    }
    if (lower.endsWith('elle') && lower.length > 5) {
      candidates.push(lower.slice(0, -2)); // annuelle -> annuel
    }
    if (lower.endsWith('es') && lower.length > 4) {
      candidates.push(lower.slice(0, -1));
      candidates.push(lower.slice(0, -2));
    }
    if (lower.endsWith('s') || lower.endsWith('x')) {
      candidates.push(lower.slice(0, -1));
    }
    if (lower.endsWith('e') && lower.length > 4) {
      candidates.push(lower.slice(0, -1));
      candidates.push(lower.slice(0, -1) + 'er');
    }
    // French verb conjugations -> -er / -ir / -re / -ire infinitives
    if (lower.endsWith('isent') && lower.length > 5) {
      candidates.push(lower.slice(0, -5) + 'ire'); // suffisent -> suffire
    }
    if (lower.endsWith('issent') && lower.length > 6) {
      candidates.push(lower.slice(0, -6) + 'ir'); // finissent -> finir
    }
    if (lower.endsWith('aissent') && lower.length > 7) {
      candidates.push(lower.slice(0, -7) + 'aître');
    }
    if (lower.endsWith('oivent') && lower.length > 6) {
      candidates.push(lower.slice(0, -6) + 'evoir');
    }
    const verbEndings = [
      'aient', 'eront', 'erait', 'erions', 'eriez', 'assent',
      'ons', 'ez', 'ent', 'ais', 'ait', 'era', 'erai', 'eras', 'ant',
      'ées', 'ée', 'és', 'é', 'iront', 'ira', 'issent', 'issons', 'issez', 'it', 'is', 'ie', 'i'
    ];
    for (const end of verbEndings) {
      if (lower.endsWith(end) && lower.length - end.length >= 2) {
        const stem = lower.slice(0, -end.length);
        candidates.push(stem + 'er');
        candidates.push(stem + 'ir');
        candidates.push(stem + 'ire');
        candidates.push(stem + 're');
        candidates.push(stem + 'e');
        candidates.push(stem);
      }
    }
    // Adverbs ending in -ement / -ment -> base adjective
    if (lower.endsWith('ement') && lower.length > 6) {
      const adj = lower.slice(0, -5);
      candidates.push(adj, adj + 'e');
    } else if (lower.endsWith('ment') && lower.length > 5) {
      const adj = lower.slice(0, -4);
      candidates.push(adj, adj.endsWith('e') ? adj.slice(0, -1) : adj + 'e');
    }
  } else if (src === 'en') {
    if (lower.endsWith('ies') && lower.length > 4) candidates.push(lower.slice(0, -3) + 'y');
    if (lower.endsWith('es') && lower.length > 3) candidates.push(lower.slice(0, -2));
    if (lower.endsWith('s') && lower.length > 3) candidates.push(lower.slice(0, -1));
    if (lower.endsWith('ing') && lower.length > 5) {
      const base = lower.slice(0, -3);
      candidates.push(base, base + 'e');
    }
    if (lower.endsWith('ed') && lower.length > 4) {
      const base = lower.slice(0, -2);
      candidates.push(base, base + 'e');
    }
    if (lower.endsWith('ly') && lower.length > 4) {
      candidates.push(lower.slice(0, -2));
    }
  }

  return Array.from(new Set(candidates));
}

/**
 * Resolves a single token between French/English and Hausa/Yoruba.
 * Returns null if the token is a proper noun, number, or domain term outside the lexicon.
 */
export function lookupAfricanLexiconToken(
  token: string,
  src: string,
  tgt: string
): string | null {
  ensureMapsInitialized();
  const s = src.toLowerCase().slice(0, 2);
  const t = tgt.toLowerCase().slice(0, 2);
  const clean = token.toLowerCase().trim();
  if (!clean) return null;

  // Handle hyphenated compounds like "nord-est" or "sous-titre"
  if (clean.includes('-') && !clean.startsWith('__')) {
    const parts = token.split('-');
    if (parts.length > 1 && parts.length <= 4) {
      const resolvedParts = parts.map((p) => lookupAfricanLexiconToken(p, s, t) || p);
      const changed = resolvedParts.some((rp, idx) => rp.toLowerCase() !== parts[idx].toLowerCase());
      if (changed) {
        return resolvedParts.join(' ');
      }
    }
  }

  const candidates = buildCandidateStems(clean, s);

  if (s === 'fr' && (t === 'ha' || t === 'yo')) {
    const exactMap = t === 'ha' ? FR_TO_HA : FR_TO_YO;
    const foldedMap = t === 'ha' ? FOLDED_FR_TO_HA : FOLDED_FR_TO_YO;
    for (const c of candidates) {
      const hit = exactMap.get(c) || foldedMap.get(foldAfricanDiacritics(c));
      if (hit) return hit;
    }
  } else if (s === 'en' && (t === 'ha' || t === 'yo')) {
    const map = t === 'ha' ? EN_TO_HA : EN_TO_YO;
    for (const c of candidates) {
      const hit = map.get(c);
      if (hit) return hit;
    }
  } else if ((s === 'ha' || s === 'yo') && (t === 'fr' || t === 'en')) {
    if (s === 'ha') {
      const exactMap = t === 'fr' ? HA_TO_FR : HA_TO_EN;
      const hit = exactMap.get(clean) || (t === 'fr' ? FOLDED_HA_TO_FR.get(foldAfricanDiacritics(clean)) : undefined);
      if (hit) return hit;
    } else {
      const exactMap = t === 'fr' ? YO_TO_FR : YO_TO_EN;
      const hit = exactMap.get(clean) || (t === 'fr' ? FOLDED_YO_TO_FR.get(foldAfricanDiacritics(clean)) : undefined);
      if (hit) return hit;
    }
  }

  return null;
}

/**
 * Checks whether a token is a known French word that should never remain untranslated
 * inside Hausa/Yoruba output.
 */
export function isKnownFrenchToken(token: string): boolean {
  ensureMapsInitialized();
  const clean = token.toLowerCase().trim();
  if (!clean) return false;
  const candidates = buildCandidateStems(clean, 'fr');
  return candidates.some(
    (c) => FR_TO_HA.has(c) || FOLDED_FR_TO_HA.has(foldAfricanDiacritics(c))
  );
}
