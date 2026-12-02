import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  type ProfessionalReadingStyleId,
  type ReadingStyleMetadata,
  type VoiceCatalogEntry,
  type VoiceCategory,
  type VoiceEstimateResult,
  FALLBACK_BASIC_VOICES,
  FALLBACK_PRO_VOICES,
  FALLBACK_READING_STYLES,
  base64ToBlobUrl,
  createUnlockedAudioElement,
  estimateVoiceSynthesisCost,
  fetchVoiceLibraryCatalog,
  saveVoicePreference,
  synthesizeWithVoice,
} from '../../services/voiceLibraryClient';


interface VoiceSelectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: VoiceCategory;
  initialRegionFilter?: string;
  initialLangFilter?: string;
  activeVoiceId?: string;
  selectedVoiceId?: string;
  activeReadingStyle?: ProfessionalReadingStyleId;
  selectedReadingStyle?: ProfessionalReadingStyleId;
  targetLangCode?: string;
  activeLangCode?: string;
  sampleTextForEstimate?: string;
  textLengthToSynthesize?: number;
  contextLabel?: string;
  onSelectVoiceAndStyle?: (params: {
    voice: VoiceCatalogEntry;
    readingStyle: ProfessionalReadingStyleId;
    userConfirmedPaid: boolean;
    estimatedCredits: number;
  }) => void;
  onSelectVoice?: (voice: VoiceCatalogEntry, style: ProfessionalReadingStyleId) => void;
  onOpenCloneModal?: () => void;
  onOpenCloningModal?: () => void;
}

const STYLE_LABELS_FR: Record<string, string> = {
  education: 'Éducation',
  journalism: 'Journalisme',
  narration: 'Narration',
  documentary: 'Documentaire',
  audiobook: 'Livre audio',
  conference: 'Conférence',
  professional_presentation: 'Présentation',
  academic: 'Académique',
  news: 'Actualités',
  institutional: 'Institutionnel',
};

const LANG_PREVIEW_TEXTS: Record<string, string> = {
  fr: 'Bonjour, bienvenue dans la bibliothèque vocale Simplify.',
  en: 'Hello, welcome to Simplify Voice Studio.',
  es: 'Hola, bienvenido a la biblioteca de voces de Simplify.',
  pt: 'Olá, bem-vindo à biblioteca de vozes do Simplify.',
  de: 'Guten Tag, willkommen in der Simplify-Stimmbibliothek.',
  it: 'Buongiorno, benvenuto nella libreria vocale di Simplify.',
  ar: 'مرحباً بك في مكتبة أصوات سيمبليفاي الاحترافية.',
  sw: 'Habari, karibu kwenye maktaba ya sauti ya Simplify.',
  ha: 'Sannu, ina fatan kana lafiya. Wannan ita ce muryar Simplify.',
  yo: 'Ẹ n lẹ́, báwo ni o ṣe wà? Mo nírètí pé o wà ní àlàáfíà.',
  ak: 'Akwaaba! Wo ho te sɛn? Asomdwoe ne nyansa ho hia yɛn nyinaa.',
  wo: 'Salaamaleekum, nanga def? Jàmm ak xam-xam lu am solo la.',
  ee: 'Woezɔ! Ŋutifafa kple nunya le vevie na míaƒe agbe.',
  fon: 'Kwabɔ! Fífá kpo nùnywɛ kpo ɖò taji nú gbɛ̀ mǐtɔn.',
  am: 'ሰላም እንዴት ነህ? እውቀት እና ሰላም ለሁላችንም አስፈላጊ ናቸው።',
  rw: 'Muraho neza! Amahoro n’ubwenge ni ingenzi cyane.',
  rn: 'Bwakeye neza! Amahoro n’ubumenyi birahambaye.',
  om: 'Akkam jirtu! Nagaa fi ogummaan baay’ee barbaachisaa dha.',
  ti: 'ሰላም ከመይ ኣለኻ? ሰላምን ፍልጠትን ኣገዳሲ እዩ።',
  mg: 'Manao ahoana tompoko! Zava-dehibe ny fahalalana sy ny fandriampahalemana.',
  af: 'Goeiedag, welkom by Simplify se professionele stembiblioteek.',
};

function resolveVoicePortrait(voice: VoiceCatalogEntry): string {
  if (voice.avatarPath && voice.avatarPath.trim()) {
    return voice.avatarPath;
  }
  // Deterministic unique fallback across the 50 portraits by voice id hash
  let hash = 0;
  for (let i = 0; i < voice.id.length; i += 1) {
    hash = (hash * 31 + voice.id.charCodeAt(i)) % 50;
  }
  const maleIndices = [1, 2, 3, 4, 5, 11, 12, 13, 14, 15, 21, 22, 23, 24, 25, 31, 32, 33, 34, 35, 41, 42, 43, 44, 45];
  const femaleIndices = [6, 7, 8, 9, 10, 16, 17, 18, 19, 20, 26, 27, 28, 29, 30, 36, 37, 38, 39, 40, 46, 47, 48, 49, 50];
  const pool = voice.gender === 'female' ? femaleIndices : maleIndices;
  const chosen = pool[Math.abs(hash) % pool.length];
  return `/assets/voices/v${String(chosen).padStart(2, '0')}.jpg`;
}

const STYLE_ICONS: Record<string, string> = {
  education: '🎓',
  journalism: '📰',
  narration: '📖',
  documentary: '🎬',
  audiobook: '🎧',
  conference: '🎙️',
  professional_presentation: '💼',
  academic: '🏛️',
  news: '📺',
  institutional: '⚖️',
};

const VOICE_COUNTRY_FLAGS: Record<string, string> = {
  // 5 Basic Free Voices
  'basic-male-1': '🇫🇷',
  'basic-male-2': '🇨🇦',
  'basic-male-3': '🇸🇳',
  'basic-female-1': '🇫🇷',
  'basic-female-2': '🇨🇮',
  // 18 African Voices
  'pro-af-fon-male-segla': '🇧🇯',
  'pro-af-fon-female-yabo': '🇧🇯',
  'pro-af-fr-benin-male-koffi': '🇧🇯',
  'pro-af-wo-male-mamadou': '🇸🇳',
  'pro-af-wo-female-fatou': '🇸🇳',
  'pro-af-yo-male-adebayo': '🇳🇬',
  'pro-af-yo-female-folake': '🇳🇬',
  'pro-af-ha-male-musa': '🇳🇬',
  'pro-af-ha-female-amina': '🇳🇪',
  'pro-af-ak-male-kwame': '🇬🇭',
  'pro-af-ak-female-abena': '🇬🇭',
  'pro-af-ee-male-kodjo': '🇹🇬',
  'pro-af-ee-female-afi': '🇹🇬',
  'pro-af-en-ng-male-chinedu': '🇳🇬',
  'pro-af-en-ng-female-ngozi': '🇳🇬',
  'pro-af-en-za-female-lerato': '🇿🇦',
  'pro-af-sw-male-juma': '🇰🇪',
  'pro-af-am-female-selam': '🇪🇹',
  // 10 Arab & Maghreb Voices
  'pro-ar-ma-male-youssef': '🇲🇦',
  'pro-ar-ma-female-salma': '🇲🇦',
  'pro-ar-eg-male-karim': '🇪🇬',
  'pro-ar-eg-female-nadia': '🇪🇬',
  'pro-ar-lb-male-rami': '🇱🇧',
  'pro-ar-female-layla': '🇱🇧',
  'pro-ar-male-tariq': '🇸🇦',
  'pro-ar-sa-female-reem': '🇯🇴',
  'pro-ar-tn-male-hedi': '🇹🇳',
  'pro-ar-tn-female-amira': '🇩🇿',
  // 8 European Voices
  'pro-eu-uk-male-oliver': '🇬🇧',
  'pro-eu-uk-female-charlotte': '🇬🇧',
  'pro-eu-es-male-mateo': '🇪🇸',
  'pro-eu-es-female-sofia': '🇪🇸',
  'pro-eu-de-male-lukas': '🇩🇪',
  'pro-eu-fr-be-female-camille': '🇧🇪',
  'pro-eu-it-male-lorenzo': '🇮🇹',
  'pro-eu-fr-ch-female-elena': '🇨🇭',
  // 9 Americas & International Voices
  'pro-ca-fr-male-antoine': '🇨🇦',
  'pro-ca-fr-female-sylvie': '🇨🇦',
  'pro-us-female-hannah': '🇺🇸',
  'pro-mx-es-male-carlos': '🇲🇽',
  'pro-co-es-female-valentina': '🇨🇴',
  'pro-br-pt-male-rafael': '🇧🇷',
  'pro-br-pt-female-beatriz': '🇧🇷',
  'pro-in-en-male-arjun': '🇮🇳',
  'pro-jp-female-yuki': '🇯🇵',
};

const LANG_CODE_FALLBACK_FLAGS: Record<string, string> = {
  fr: '🇫🇷',
  en: '🇬🇧',
  es: '🇪🇸',
  pt: '🇧🇷',
  de: '🇩🇪',
  it: '🇮🇹',
  ar: '🇲🇦',
  fon: '🇧🇯',
  ak: '🇬🇭',
  yo: '🇳🇬',
  ha: '🇳🇬',
  wo: '🇸🇳',
  ee: '🇹🇬',
  sw: '🇰🇪',
  am: '🇪🇹',
  rw: '🇷🇼',
  rn: '🇧🇮',
  om: '🇪🇹',
  ti: '🇪🇷',
  mg: '🇲🇬',
  af: '🇿🇦',
  hi: '🇮🇳',
  ja: '🇯🇵',
  zh: '🇨🇳',
  ru: '🇷🇺',
};

function resolveVoiceCountryFlag(voice: VoiceCatalogEntry): string {
  const direct = VOICE_COUNTRY_FLAGS[voice.id];
  if (direct) return direct;
  const text = `${voice.name} ${voice.accent} ${voice.language}`.toLowerCase();
  if (text.includes('bénin') || text.includes('benin') || text.includes('cotonou') || text.includes('abomey')) return '🇧🇯';
  if (text.includes('ghana') || text.includes('twi') || text.includes('akan') || text.includes('accra')) return '🇬🇭';
  if (text.includes('sénégal') || text.includes('senegal') || text.includes('dakar') || text.includes('wolof')) return '🇸🇳';
  if (text.includes('nigeria') || text.includes('nigérian') || text.includes('lagos')) return '🇳🇬';
  if (text.includes('niger') || text.includes('niamey')) return '🇳🇪';
  if (text.includes('togo') || text.includes('lomé') || text.includes('éwé')) return '🇹🇬';
  if (text.includes('afrique du sud') || text.includes('afrikaans') || text.includes('johannesburg')) return '🇿🇦';
  if (text.includes('kenya') || text.includes('nairobi') || text.includes('swahili')) return '🇰🇪';
  if (text.includes('éthiop') || text.includes('ethiop') || text.includes('amharique')) return '🇪🇹';
  if (text.includes('maroc') || text.includes('casablanca')) return '🇲🇦';
  if (text.includes('égypt') || text.includes('egypt') || text.includes('caire')) return '🇪🇬';
  if (text.includes('liban') || text.includes('beyrouth')) return '🇱🇧';
  if (text.includes('riyad') || text.includes('golfe')) return '🇸🇦';
  if (text.includes('jordanie') || text.includes('amman')) return '🇯🇴';
  if (text.includes('tunis')) return '🇹🇳';
  if (text.includes('alger') || text.includes('algér')) return '🇩🇿';
  if (text.includes('québec') || text.includes('quebec') || text.includes('canada') || text.includes('montréal')) return '🇨🇦';
  if (text.includes('américain') || text.includes('new york') || text.includes('usa')) return '🇺🇸';
  if (text.includes('britannique') || text.includes('londres') || text.includes('oxford')) return '🇬🇧';
  if (text.includes('belge') || text.includes('bruxelles')) return '🇧🇪';
  if (text.includes('suisse') || text.includes('genève')) return '🇨🇭';
  if (text.includes('mexic') || text.includes('méxico')) return '🇲🇽';
  if (text.includes('colomb') || text.includes('bogotá')) return '🇨🇴';
  if (text.includes('brésil') || text.includes('brazil')) return '🇧🇷';
  if (text.includes('espagne') || text.includes('madrid')) return '🇪🇸';
  if (text.includes('allemand') || text.includes('berlin')) return '🇩🇪';
  if (text.includes('italien') || text.includes('milan')) return '🇮🇹';
  if (text.includes('inde') || text.includes('indien') || text.includes('hindi')) return '🇮🇳';
  if (text.includes('japon') || text.includes('tokyo')) return '🇯🇵';
  const baseLang = (voice.langCode || 'fr').toLowerCase().split(/[-_]/)[0];
  return LANG_CODE_FALLBACK_FLAGS[baseLang] || '🌍';
}

function formatShortVoiceTitle(voice: VoiceCatalogEntry): string {
  // Keep complete, clean voice name without broken parentheses or truncation
  const raw = (voice.name || '').trim();
  if (!raw) return 'Voix';
  // For basic voices like "Henri — Grave & posée", display clean persona name "Henri"
  if (voice.category === 'basic' && raw.includes('—') && !raw.includes('(')) {
    return raw.split('—')[0].trim();
  }
  return raw;
}

function getVoiceStyleLabel(
  voice: VoiceCatalogEntry,
  styles: ReadingStyleMetadata[]
): string {
  const found = styles.find((s) => s.id === voice.readingStyle);
  if (found) return found.nameFr;
  return STYLE_LABELS_FR[voice.readingStyle] || 'Narration';
}

function getVoiceStyleIcon(
  voice: VoiceCatalogEntry,
  styles: ReadingStyleMetadata[]
): string {
  const found = styles.find((s) => s.id === voice.readingStyle);
  if (found?.icon) return found.icon;
  return STYLE_ICONS[voice.readingStyle] || '📖';
}

export const VoiceSelectorModal: React.FC<VoiceSelectorModalProps> = ({
  isOpen,
  onClose,
  initialTab,
  initialRegionFilter,
  initialLangFilter,
  activeVoiceId,
  selectedVoiceId: propSelectedVoiceId,
  activeReadingStyle,
  selectedReadingStyle: propSelectedReadingStyle,
  targetLangCode: propTargetLangCode,
  activeLangCode,
  sampleTextForEstimate,
  textLengthToSynthesize,
  contextLabel = 'Simplify',
  onSelectVoiceAndStyle,
  onSelectVoice,
  onOpenCloneModal,
  onOpenCloningModal,
}) => {
  const effectiveActiveVoiceId = activeVoiceId || propSelectedVoiceId || 'basic-female-1';
  const effectiveActiveStyle = activeReadingStyle || propSelectedReadingStyle || 'narration';
  const targetLangCode = (propTargetLangCode || activeLangCode || 'fr').toLowerCase().trim().split(/[-_]/)[0] || 'fr';
  const effectiveSampleText =
    sampleTextForEstimate ||
    (textLengthToSynthesize && textLengthToSynthesize > 0
      ? 'A'.repeat(Math.min(25000, textLengthToSynthesize))
      : '');

  const [basicVoices, setBasicVoices] = useState<VoiceCatalogEntry[]>(FALLBACK_BASIC_VOICES);
  const [proVoices, setProVoices] = useState<VoiceCatalogEntry[]>(FALLBACK_PRO_VOICES);
  const [clonedVoices, setClonedVoices] = useState<VoiceCatalogEntry[]>([]);
  const [readingStyles, setReadingStyles] =
    useState<ReadingStyleMetadata[]>(FALLBACK_READING_STYLES);
  const [walletBalance, setWalletBalance] = useState<number>(0);
  const [isAdminUser, setIsAdminUser] = useState<boolean>(false);
  const [isLoadingCatalog, setIsLoadingCatalog] = useState<boolean>(false);

  const [selectedTab, setSelectedTab] = useState<VoiceCategory>(initialTab || 'basic');
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>(effectiveActiveVoiceId);
  const [selectedStyle, setSelectedStyle] =
    useState<ProfessionalReadingStyleId>(effectiveActiveStyle);

  // Voice Detail Popup state (opens when user taps a voice row)
  const [detailVoice, setDetailVoice] = useState<VoiceCatalogEntry | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  // Compact Search & Filter
  const [searchQuery, setSearchQuery] = useState('');
  const [langFilter, setLangFilter] = useState<string>(initialLangFilter || 'all');
  const [regionFilter, setRegionFilter] = useState<string>(initialRegionFilter || 'all');

  // Cost estimation & Audio preview
  const [estimate, setEstimate] = useState<VoiceEstimateResult | null>(null);
  const [isEstimating, setIsEstimating] = useState(false);
  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const previewRequestIdRef = useRef<number>(0);
  const previewBlobUrlRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    setSearchQuery('');
    setRegionFilter(initialRegionFilter || 'all');
    setLangFilter(initialLangFilter || 'all');
    setPreviewError(null);
    setDetailVoice(null);

    if (initialTab) {
      setSelectedTab(initialTab);
    }

    setIsLoadingCatalog(true);
    fetchVoiceLibraryCatalog()
      .then((snap) => {
        setBasicVoices(snap.basicVoices);
        const proList =
          snap.professionalVoices.length > 0 ? snap.professionalVoices : FALLBACK_PRO_VOICES;
        setProVoices(proList);
        setClonedVoices(snap.clonedVoices);
        setReadingStyles(snap.readingStyles);
        setWalletBalance(snap.walletBalance);
        setIsAdminUser(Boolean(snap.isAdmin || snap.walletBalance >= 999000));

        const all = [...snap.basicVoices, ...proList, ...snap.clonedVoices];
        const currentFound = all.find((v) => v.id === effectiveActiveVoiceId);

        if (initialTab) {
          setSelectedTab(initialTab);
          if (initialTab === 'basic') {
            setSelectedVoiceId(
              currentFound?.category === 'basic'
                ? currentFound.id
                : snap.basicVoices[0]?.id || 'basic-female-1'
            );
          } else if (initialTab === 'professional') {
            if (currentFound?.category === 'professional') {
              setSelectedVoiceId(currentFound.id);
            } else {
              const langNorm = (initialLangFilter || targetLangCode || 'fr').toLowerCase().trim().split(/[-_]/)[0] || 'fr';
              const match =
                proList.find(
                  (v) => v.langCode === langNorm || v.supportedLangCodes.includes(langNorm)
                ) || proList[0];
              if (match) setSelectedVoiceId(match.id);
            }
          } else if (initialTab === 'cloned' && snap.clonedVoices[0]) {
            setSelectedVoiceId(snap.clonedVoices[0].id);
          }
        } else if (currentFound) {
          setSelectedTab(currentFound.category);
          setSelectedVoiceId(currentFound.id);
        }
      })
      .finally(() => setIsLoadingCatalog(false));
  }, [isOpen, effectiveActiveVoiceId, initialTab, initialRegionFilter, initialLangFilter, targetLangCode]);

  const allVoices = useMemo(
    () => [...basicVoices, ...proVoices, ...clonedVoices],
    [basicVoices, proVoices, clonedVoices]
  );

  const inspectedVoice = useMemo(
    () => detailVoice || allVoices.find((v) => v.id === selectedVoiceId) || basicVoices[0],
    [detailVoice, allVoices, selectedVoiceId, basicVoices]
  );

  useEffect(() => {
    if (!isOpen || !inspectedVoice) return;
    let cancelled = false;
    setIsEstimating(true);
    estimateVoiceSynthesisCost({
      voiceId: inspectedVoice.id,
      text: effectiveSampleText || inspectedVoice.previewText,
      langCode: targetLangCode || 'fr',
      isPreview: false,
    })
      .then((res) => {
        if (!cancelled && res) {
          setEstimate(res);
          if (typeof res.walletBalance === 'number') {
            setWalletBalance(res.walletBalance);
          }
          if (res.isAdmin || (typeof res.walletBalance === 'number' && res.walletBalance >= 999000)) {
            setIsAdminUser(true);
          }
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setIsEstimating(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, inspectedVoice, effectiveSampleText, targetLangCode]);

  useEffect(() => {
    return () => {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
      }
    };
  }, []);

  const filteredVoices = useMemo(() => {
    const sourceList =
      selectedTab === 'basic'
        ? basicVoices
        : selectedTab === 'professional'
          ? proVoices
          : clonedVoices;

    return sourceList.filter((v) => {
      if (regionFilter !== 'all' && v.region !== regionFilter) return false;
      if (
        langFilter !== 'all' &&
        v.langCode !== 'multi' &&
        v.langCode !== langFilter &&
        !v.supportedLangCodes.includes(langFilter)
      ) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const styleLbl = getVoiceStyleLabel(v, readingStyles).toLowerCase();
        const hay = `${v.name} ${v.language} ${v.accent} ${styleLbl}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [selectedTab, basicVoices, proVoices, clonedVoices, regionFilter, langFilter, searchQuery, readingStyles]);

  if (!isOpen) return null;

  const stopPreviewAudio = () => {
    previewRequestIdRef.current += 1;
    if (previewAudioRef.current) {
      try {
        previewAudioRef.current.onended = null;
        previewAudioRef.current.onerror = null;
        previewAudioRef.current.pause();
        previewAudioRef.current.currentTime = 0;
      } catch {}
    }
    if (previewBlobUrlRef.current) {
      try {
        URL.revokeObjectURL(previewBlobUrlRef.current);
      } catch {}
      previewBlobUrlRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }
    setPreviewingId(null);
  };

  const handlePreviewVoice = async (voice: VoiceCatalogEntry, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();

    if (previewingId === voice.id) {
      stopPreviewAudio();
      return;
    }

    stopPreviewAudio();
    const requestId = ++previewRequestIdRef.current;

    setPreviewError(null);
    setPreviewingId(voice.id);

    const unlockedAudio = createUnlockedAudioElement();
    if (unlockedAudio) {
      previewAudioRef.current = unlockedAudio;
    }

    const effectiveLang = voice.langCode === 'multi' ? targetLangCode || 'fr' : voice.langCode;
    const previewTextToRead =
      voice.langCode === 'multi' && LANG_PREVIEW_TEXTS[effectiveLang]
        ? LANG_PREVIEW_TEXTS[effectiveLang]
        : voice.previewText;

    try {
      const res = await synthesizeWithVoice({
        voiceId: voice.id,
        text: previewTextToRead,
        langCode: effectiveLang,
        readingStyle: selectedStyle,
        isPreview: true,
      });

      // Ignore stale response if user tapped another voice or closed modal while fetching!
      if (requestId !== previewRequestIdRef.current) {
        return;
      }

      if (!res.success || !res.audioBase64) {
        setPreviewError(res.error || 'Préécoute temporairement indisponible.');
        setPreviewingId(null);
        return;
      }

      const blobUrl = base64ToBlobUrl(res.audioBase64, res.mimeType);
      previewBlobUrlRef.current = blobUrl;
      const audio = unlockedAudio || new Audio();
      previewAudioRef.current = audio;
      audio.src = blobUrl;
      audio.onended = () => {
        if (requestId !== previewRequestIdRef.current) return;
        setPreviewingId(null);
        if (previewBlobUrlRef.current === blobUrl) {
          previewBlobUrlRef.current = null;
        }
        URL.revokeObjectURL(blobUrl);
      };
      audio.onerror = () => {
        if (requestId !== previewRequestIdRef.current) return;
        setPreviewingId(null);
        if (previewBlobUrlRef.current === blobUrl) {
          previewBlobUrlRef.current = null;
        }
        URL.revokeObjectURL(blobUrl);
      };
      await audio.play();
    } catch {
      if (requestId !== previewRequestIdRef.current) return;
      setPreviewError('Impossible de lancer la préécoute audio.');
      setPreviewingId(null);
    }
  };

  const handleApplyVoice = (voice: VoiceCatalogEntry, styleToApply: ProfessionalReadingStyleId) => {
    stopPreviewAudio();
    saveVoicePreference({
      voiceId: voice.id,
      readingStyle: styleToApply,
    });
    const isPaid = voice.category === 'professional' || voice.category === 'cloned';
    const estCost = isPaid ? estimate?.creditCost ?? voice.creditCostPer1kChars : 0;
    onSelectVoiceAndStyle?.({
      voice,
      readingStyle: styleToApply,
      userConfirmedPaid: isPaid,
      estimatedCredits: estCost,
    });
    onSelectVoice?.(voice, styleToApply);
    setDetailVoice(null);
    onClose();
  };

  const handleOpenVoiceDetails = (voice: VoiceCatalogEntry) => {
    setSelectedVoiceId(voice.id);
    setSelectedStyle(voice.readingStyle || 'narration');
    setPreviewError(null);
    setDetailVoice(voice);
  };

  const openClone = () => {
    stopPreviewAudio();
    onClose();
    if (onOpenCloneModal) onOpenCloneModal();
    else if (onOpenCloningModal) onOpenCloningModal();
  };

  const hasActiveFilter = Boolean(searchQuery.trim() || langFilter !== 'all' || regionFilter !== 'all');

  const renderPortrait = (voice: VoiceCatalogEntry, sizeClass = 'w-11 h-11 rounded-full') => {
    const src = resolveVoicePortrait(voice);
    const failed = failedImages[voice.id];
    const initials = formatShortVoiceTitle(voice)
      .split(' ')
      .slice(0, 2)
      .map((s) => s[0])
      .join('')
      .toUpperCase();

    if (failed) {
      return (
        <div
          className={`${sizeClass} bg-slate-200 text-slate-700 font-semibold text-sm flex items-center justify-center shrink-0`}
        >
          {initials}
        </div>
      );
    }

    return (
      <img
        src={src}
        alt={formatShortVoiceTitle(voice)}
        referrerPolicy="no-referrer"
        onError={() => setFailedImages((prev) => ({ ...prev, [voice.id]: true }))}
        className={`${sizeClass} object-cover object-top shrink-0 bg-slate-100 ring-1 ring-slate-200`}
      />
    );
  };

  // Detail modal computed pricing
  const detailIsPaid =
    !isAdminUser &&
    (detailVoice?.category === 'professional' || detailVoice?.category === 'cloned');
  const detailRequiredCredits = detailIsPaid
    ? estimate?.creditCost ?? detailVoice?.creditCostPer1kChars ?? 2
    : 0;
  const detailInsufficientCredits = !isAdminUser && detailIsPaid && walletBalance < detailRequiredCredits;

  return (
    <div className="fixed inset-0 z-[115] w-screen h-[100dvh] bg-white flex flex-col overflow-hidden">
      {/* Compact Full-Screen Header */}
      <header className="bg-slate-900 text-white px-4 h-14 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="text-lg shrink-0" aria-hidden="true">🎧</span>
          <h2 className="text-base font-semibold tracking-tight truncate">
            Voix · {contextLabel}
          </h2>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <span className="text-xs font-medium text-emerald-300 tabular-nums whitespace-nowrap">
            {isAdminUser ? '👑 Admin · Illimité' : `💳 ${walletBalance} cr.`}
          </span>
          <button
            type="button"
            onClick={() => {
              stopPreviewAudio();
              onClose();
            }}
            aria-label="Fermer"
            className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center text-slate-200 hover:text-white text-lg font-semibold cursor-pointer"
          >
            ✕
          </button>
        </div>
      </header>

      {/* Clean Segmented Tabs + Single-Row Search/Filter */}
      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 shrink-0 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => {
                setSelectedTab('basic');
                setRegionFilter('all');
                setLangFilter('all');
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                selectedTab === 'basic'
                  ? 'bg-white text-emerald-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              🆓 Gratuites ({basicVoices.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedTab('professional');
                setRegionFilter('all');
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                selectedTab === 'professional'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              💎 Pro ({proVoices.length})
            </button>
            <button
              type="button"
              onClick={() => setSelectedTab('cloned')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                selectedTab === 'cloned'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              🎙️ Clonées ({clonedVoices.length})
            </button>
          </div>

          {(onOpenCloneModal || onOpenCloningModal) && (
            <button
              type="button"
              onClick={openClone}
              className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              ➕ Cloner
            </button>
          )}
        </div>

        {/* Minimal Search + Language filter (only when Pro tab or searching) */}
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Rechercher une voix, langue ou style..."
            className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-slate-400"
          />
          {selectedTab === 'professional' && (
            <select
              value={langFilter}
              onChange={(e) => setLangFilter(e.target.value)}
              aria-label="Filtrer par langue"
              className="px-2.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-medium text-slate-700 shrink-0"
            >
              <option value="all">Toutes langues</option>
              <option value="fr">🇫🇷 Français</option>
              <option value="en">🇬🇧 Anglais</option>
              <option value="ha">🇳🇬 Haoussa</option>
              <option value="yo">🇳🇬 Yoruba</option>
              <option value="ak">🇬🇭 Twi (Akan)</option>
              <option value="wo">🇸🇳 Wolof</option>
              <option value="ee">🇹🇬 Éwé</option>
              <option value="fon">🇧🇯 Fon</option>
              <option value="am">🇪🇹 Amharique</option>
              <option value="rw">🇷🇼 Kinyarwanda</option>
              <option value="rn">🇧🇮 Kirundi</option>
              <option value="om">🇪🇹 Oromo</option>
              <option value="ti">🇪🇷 Tigrigna</option>
              <option value="mg">🇲🇬 Malgache</option>
              <option value="af">🇿🇦 Afrikaans</option>
              <option value="sw">🇰🇪 Swahili</option>
              <option value="ar">🇸🇦 Arabe</option>
              <option value="es">🇪🇸 Espagnol</option>
              <option value="de">🇩🇪 Allemand</option>
              <option value="pt">🇵🇹 Portugais</option>
              <option value="it">🇮🇹 Italien</option>
            </select>
          )}
        </div>

        {hasActiveFilter && (
          <div className="flex items-center justify-between text-xs text-slate-600 pt-0.5">
            <span>{filteredVoices.length} voix trouvée(s)</span>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setLangFilter('all');
                setRegionFilter('all');
              }}
              className="text-indigo-700 font-semibold hover:underline cursor-pointer"
            >
              Réinitialiser
            </button>
          </div>
        )}
      </div>

      {/* Main Full-Screen Single-Line Voice List */}
      <div className="flex-1 min-h-0 overflow-y-auto bg-white">
        <div className="max-w-4xl mx-auto">
          {previewError && (
            <div className="mx-4 mt-3 px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs font-medium text-amber-900 flex items-center justify-between gap-2">
              <span>⚠️ {previewError}</span>
              <button
                type="button"
                onClick={() => setPreviewError(null)}
                className="text-amber-700 font-bold px-1 cursor-pointer"
              >
                ✕
              </button>
            </div>
          )}

          {isLoadingCatalog ? (
            <div className="py-16 text-center text-sm text-slate-500">
              Chargement des voix...
            </div>
          ) : selectedTab === 'cloned' && clonedVoices.length === 0 ? (
            <div className="py-16 px-6 text-center space-y-3">
              <p className="text-sm font-semibold text-slate-800">
                Aucune voix clonée enregistrée
              </p>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Enregistrez votre voix pour lire vos documents et livres avec votre propre timbre.
              </p>
              {(onOpenCloneModal || onOpenCloningModal) && (
                <button
                  type="button"
                  onClick={openClone}
                  className="px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold cursor-pointer"
                >
                  🎙️ Cloner ma voix
                </button>
              )}
            </div>
          ) : filteredVoices.length === 0 ? (
            <div className="py-16 px-6 text-center space-y-3">
              <p className="text-sm font-medium text-slate-700">
                Aucune voix ne correspond à ce filtre.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setLangFilter('all');
                  setRegionFilter('all');
                }}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold cursor-pointer"
              >
                Afficher toutes les voix
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {filteredVoices.map((voice) => {
                const isSelected = voice.id === selectedVoiceId;
                const isPlaying = previewingId === voice.id;
                const title = formatShortVoiceTitle(voice);
                const countryFlag = resolveVoiceCountryFlag(voice);
                const voiceType = getVoiceStyleLabel(voice, readingStyles);
                const styleIcon = getVoiceStyleIcon(voice, readingStyles);

                return (
                  <li key={voice.id}>
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => handleOpenVoiceDetails(voice)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleOpenVoiceDetails(voice);
                        }
                      }}
                      className={`w-full px-4 py-3 min-h-[68px] flex items-center gap-3 transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-emerald-50/70 hover:bg-emerald-50'
                          : 'hover:bg-slate-50 active:bg-slate-100'
                      }`}
                    >
                      {/* Real photorealistic human portrait */}
                      {renderPortrait(voice, 'w-11 h-11 rounded-full')}

                      {/* Full Name + Country Flag + Voice Type (zero ellipsis / zero truncation) */}
                      <div className="flex-1 min-w-0 flex flex-col gap-1">
                        <div className="flex items-start gap-1.5">
                          <span
                            className="text-base leading-snug shrink-0"
                            aria-hidden="true"
                          >
                            {countryFlag}
                          </span>
                          <span className="text-sm font-semibold text-slate-900 whitespace-normal break-words leading-snug">
                            {title}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-medium text-slate-600 whitespace-normal break-words leading-snug">
                            {styleIcon} {voiceType}
                          </span>
                        </div>
                      </div>

                      {/* Quick Preview Button + Selection/Details Indicator */}
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => handlePreviewVoice(voice, e)}
                          aria-label={`Écouter ${title}`}
                          className={`min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-sm transition-colors cursor-pointer ${
                            isPlaying
                              ? 'bg-slate-900 text-white'
                              : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                          }`}
                        >
                          {isPlaying ? '⏹' : '▶'}
                        </button>
                        <span
                          className={`w-6 text-center text-sm font-semibold ${
                            isSelected ? 'text-emerald-600' : 'text-slate-400'
                          }`}
                          aria-hidden="true"
                        >
                          {isSelected ? '✓' : '›'}
                        </span>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {/* Dedicated Voice Details Popup (opens on row click) */}
      {detailVoice && (
        <div
          className="fixed inset-0 z-[125] bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setDetailVoice(null)}
        >
          <div
            className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[88dvh]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Mobile grab bar */}
            <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto mt-2.5 sm:hidden" />

            <div className="p-5 overflow-y-auto space-y-5">
              {/* Portrait + Identity */}
              <div className="flex items-center gap-4">
                {renderPortrait(detailVoice, 'w-20 h-20 rounded-2xl')}
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-lg font-bold text-slate-900 leading-snug whitespace-normal break-words">
                      <span className="mr-1.5" aria-hidden="true">{resolveVoiceCountryFlag(detailVoice)}</span>
                      {detailVoice.name}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setDetailVoice(null)}
                      aria-label="Fermer les détails"
                      className="min-w-[36px] min-h-[36px] -mt-1 -mr-1 rounded-full hover:bg-slate-100 text-slate-500 flex items-center justify-center font-bold cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    {detailVoice.language} · {detailVoice.accent}
                  </p>
                  <p className="text-xs font-semibold mt-1 text-emerald-700">
                    {detailVoice.category === 'basic'
                      ? 'Gratuit · 0 crédit · FR, EN, HA, YO + 15 langues'
                      : isAdminUser
                        ? `👑 Accès Admin · 0 crédit · ${detailVoice.audioQuality}`
                        : `${detailRequiredCredits} crédit(s) · ${detailVoice.audioQuality}`}
                  </p>
                </div>
              </div>

              {/* Clean Description */}
              <p className="text-sm text-slate-600 leading-relaxed">
                {detailVoice.descriptionFr}
              </p>

              {/* Metadata Summary (unboxed, clean dividers) */}
              <div className="grid grid-cols-2 gap-3 py-3 border-y border-slate-100 text-xs">
                <div>
                  <span className="text-slate-400 block">Type principal</span>
                  <span className="font-semibold text-slate-800">
                    {getVoiceStyleLabel(detailVoice, readingStyles)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Qualité audio</span>
                  <span className="font-semibold text-slate-800">
                    {detailVoice.audioQuality}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Catégorie</span>
                  <span className="font-semibold text-slate-800">
                    {detailVoice.category === 'basic'
                      ? 'Voix basique gratuite'
                      : detailVoice.category === 'professional'
                        ? 'Voix professionnelle'
                        : 'Voix clonée'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block">Coût estimé</span>
                  <span className="font-semibold text-slate-800 tabular-nums">
                    {isEstimating
                      ? 'Calcul...'
                      : detailVoice.category === 'basic' || isAdminUser
                        ? isAdminUser
                          ? '0 crédit (Admin)'
                          : '0 crédit'
                        : `${detailRequiredCredits} crédit(s)`}
                  </span>
                </div>
              </div>

              {/* Reading Style Selector inside Details Modal */}
              <div className="space-y-2">
                <label className="text-xs font-semibold text-slate-700 block">
                  Style de lecture
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {readingStyles
                    .filter(
                      (s) =>
                        detailVoice.supportedStyles.length === 0 ||
                        detailVoice.supportedStyles.includes(s.id)
                    )
                    .map((style) => {
                      const active = selectedStyle === style.id;
                      return (
                        <button
                          key={style.id}
                          type="button"
                          onClick={() => setSelectedStyle(style.id)}
                          className={`px-3 py-2 rounded-xl text-xs font-medium text-left truncate transition-colors cursor-pointer ${
                            active
                              ? 'bg-slate-900 text-white'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          {style.icon} {style.nameFr}
                        </button>
                      );
                    })}
                </div>
              </div>

              {detailInsufficientCredits && (
                <div className="px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                  ⚠️ Crédits insuffisants ({walletBalance} disponibles, {detailRequiredCredits} requis).
                  Vous pouvez utiliser une voix gratuite dans l’onglet « Gratuites ».
                </div>
              )}
            </div>

            {/* Detail Modal Actions */}
            <div className="p-4 border-t border-slate-100 bg-slate-50 flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => handlePreviewVoice(detailVoice)}
                className="flex-1 min-h-[46px] px-4 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 text-sm font-semibold cursor-pointer"
              >
                {previewingId === detailVoice.id ? '⏹ Arrêter' : '🔊 Préécouter'}
              </button>
              <button
                type="button"
                disabled={detailInsufficientCredits}
                onClick={() => handleApplyVoice(detailVoice, selectedStyle)}
                className={`flex-1 min-h-[46px] px-4 rounded-xl text-sm font-semibold transition-colors ${
                  detailInsufficientCredits
                    ? 'bg-slate-300 text-slate-500 cursor-not-allowed'
                    : 'bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer'
                }`}
              >
                ✅ Choisir cette voix
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
