import { parseVoiceCommands } from "./voiceCommandParser";
import { executeVoiceActions } from "./voiceExecutor";
import { cleanTextForTts } from "../utils/ttsSanitizer";

declare global {
  interface Window {
    SpeechRecognition: any;
    webkitSpeechRecognition: any;
  }
}

const normalizeWordForCompare = (w: string): string =>
  w
    .toLowerCase()
    .replace(/['’`]/g, "'")
    .replace(/[.,;!?:"«»()[\]{}]/g, "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();

const deduplicateRepeatedPhrases = (text: string): string => {
  if (!text || !text.trim()) return text;
  const words = text.trim().split(/\s+/);
  if (words.length < 2) return text;

  // Collapse consecutive repeated n-grams (from 8 words down to 1 word)
  let cleaned = [...words];
  for (let ngramLen = Math.min(8, Math.floor(cleaned.length / 2)); ngramLen >= 1; ngramLen--) {
    let i = 0;
    const nextPass: string[] = [];
    while (i < cleaned.length) {
      if (i + 2 * ngramLen <= cleaned.length) {
        let isRepeat = true;
        for (let k = 0; k < ngramLen; k++) {
          if (normalizeWordForCompare(cleaned[i + k]) !== normalizeWordForCompare(cleaned[i + ngramLen + k])) {
            isRepeat = false;
            break;
          }
        }
        if (isRepeat) {
          // Skip the first occurrence so if the second occurrence continues the sentence, it flows naturally
          i += ngramLen;
          continue;
        }
      }
      nextPass.push(cleaned[i]);
      i++;
    }
    cleaned = nextPass;
  }
  return cleaned.join(" ");
};

const removeOverlap = (accumulated: string, incoming: string): string => {
  if (!accumulated || !accumulated.trim() || !incoming || !incoming.trim()) {
    return deduplicateRepeatedPhrases(incoming);
  }

  const cleanIncoming = deduplicateRepeatedPhrases(incoming);
  const accRawWords = accumulated.trim().split(/\s+/);
  const incRawWords = cleanIncoming.trim().split(/\s+/);
  const accWords = accRawWords.map(normalizeWordForCompare).filter(Boolean);
  const incWords = incRawWords.map(normalizeWordForCompare).filter(Boolean);

  if (accWords.length === 0 || incWords.length === 0) {
    return cleanIncoming;
  }

  // 1. Exact suffix-of-accumulated to prefix-of-incoming overlap
  let maxOverlap = 0;
  const maxPossibleOverlap = Math.min(accWords.length, incWords.length);

  for (let len = 1; len <= maxPossibleOverlap; len++) {
    let match = true;
    for (let i = 0; i < len; i++) {
      const accWord = accWords[accWords.length - len + i];
      const incWord = incWords[i];
      if (accWord !== incWord) {
        match = false;
        break;
      }
    }
    if (match) {
      maxOverlap = len;
    }
  }

  if (maxOverlap > 0) {
    return incRawWords.slice(maxOverlap).join(" ");
  }

  // 2. Check if incoming is completely contained at the end of accumulated
  const normAcc = accWords.join(" ");
  const normInc = incWords.join(" ");
  if (normAcc.endsWith(normInc)) {
    return "";
  }

  return cleanIncoming;
};

class VoiceService {
  private recognition: any = null;
  private isListening: boolean = false;
  private activePageIndex: number = 0;
  private currentLang: string = "fr-FR";
  private lastProcessedIndex: number = -1;
  private processedFinalIndices: Set<number> = new Set();
  private pendingInterimText: string = "";
  private processingQueue: Promise<void> = Promise.resolve();
  private recentFinalTranscripts: { text: string; time: number }[] = [];
  private accumulatedSessionText: string = "";
  private engineState: "IDLE" | "STARTING" | "LISTENING" | "STOPPING" = "IDLE";

  private isDuplicateTranscript(transcript: string): boolean {
    const norm = transcript
      .split(/\s+/)
      .map(normalizeWordForCompare)
      .filter(Boolean)
      .join(" ");
    if (!norm) return true;

    const now = Date.now();
    // Keep transcripts from the last 10 seconds
    this.recentFinalTranscripts = this.recentFinalTranscripts.filter(
      (item) => now - item.time < 10000
    );

    for (const item of this.recentFinalTranscripts) {
      if (item.text === norm) {
        return true;
      }
    }

    this.recentFinalTranscripts.push({ text: norm, time: now });
    return false;
  }
  private sessionCount: number = 0;
  private restartTimer: any = null;
  private onErrorCallback: ((msg: string) => void) | null = null;
  private onStateChangeCallback: ((isListening: boolean) => void) | null = null;
  private onInterimCallback?: ((text: string) => void) | null = null;

  constructor() {
    this.initRecognition();
  }

  private processFinalText(transcript: string) {
    if (!transcript) return;
    this.processingQueue = this.processingQueue.then(async () => {
      try {
        console.log("[VOICE FINAL TEXT BEFORE CORRECTION]", transcript);
        let fastFallback = transcript
            .replace(/\b(il|elle|on|qui|ça|ce|c')\s+et\b/gi, (match, p1) => p1 + " est")
            .replace(/\bc'et\b/gi, "c'est")
            .replace(/\b(tu)\s+et\b/gi, "tu es")
            .replace(/\b(il|elle|on|qui|ça|ce)\s+à\b/gi, (match, p1) => p1 + " a")
            .replace(/\bsa\s+(va|marche|dépend|sert|fait|tourne)\b/gi, "ça $1")
            .replace(/\bsa\s+(y\s+est)\b/gi, "ça $1")
            .replace(/\bces\s+(bien|vrai|faux|bon|mal|pas|super|génial|top)\b/gi, "c'est $1")
            .replace(/\bc'est\s+([a-zà-âçéèêëîïôûùüÿñæœ]+)s\b/gi, (match) => match)
            .replace(/\b(ils|elles)\s+son\b/gi, (match, p1) => p1 + " sont")
            .replace(/\b(ou\s+est|ou\s+sont|ou\s+allez|ou\s+vas)\b/gi, (match) => match.replace("ou", "où"));
            
        fastFallback = deduplicateRepeatedPhrases(fastFallback);
        
        console.log("[VOICE FINAL TEXT EXECUTING]", fastFallback);
        const actions = parseVoiceCommands(fastFallback, this.currentLang);
        executeVoiceActions(actions, this.activePageIndex);
      } catch (err) {
        console.error("[VOICE EXECUTION ERROR]", err);
      }
    });
  }

  private initRecognition() {
    const SpeechRecognitionAPI =
      window.SpeechRecognition || window.webkitSpeechRecognition;

    if (!SpeechRecognitionAPI) {
      return;
    }

    try {
      this.recognition = new SpeechRecognitionAPI();
      this.recognition.continuous = true;
      this.recognition.interimResults = true;
      this.recognition.maxAlternatives = 1;
      console.log("[VOICE INSTANCE CREATED]");

      this.recognition.onstart = () => {
        this.engineState = "LISTENING";
        this.sessionCount++;
        this.lastProcessedIndex = -1;
        this.processedFinalIndices.clear();
        this.pendingInterimText = "";
        // Keep accumulatedSessionText across automatic session restarts so overlaps are always stripped
        console.log(`[VOICE START] session #${this.sessionCount} active, state=LISTENING`);
        if (this.onStateChangeCallback) {
          this.onStateChangeCallback(true);
        }
      };

      this.recognition.onresult = (event: any) => {
        let latestInterim = "";

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          if (!result) continue;

          const rawTranscript = result[0]?.transcript || "";
          const isFinal = result.isFinal;

          if (isFinal) {
            this.pendingInterimText = "";
            if (this.onInterimCallback) {
              this.onInterimCallback("");
            }
            if (!this.processedFinalIndices.has(i)) {
              this.processedFinalIndices.add(i);
              this.lastProcessedIndex = i;

              if (rawTranscript && rawTranscript.trim()) {
                let transcript = rawTranscript.trim();
                const recentText = this.accumulatedSessionText.slice(-400);
                transcript = removeOverlap(recentText, transcript);

                if (transcript.trim() && !this.isDuplicateTranscript(transcript)) {
                  this.accumulatedSessionText = (
                    (this.accumulatedSessionText ? this.accumulatedSessionText + " " : "") + transcript
                  ).slice(-1200);
                  this.processFinalText(transcript);
                }
              }
            }
          } else {
            latestInterim += rawTranscript;
          }
        }

        if (latestInterim.trim()) {
          this.pendingInterimText = latestInterim.trim();
          if (this.onInterimCallback) {
            this.onInterimCallback(latestInterim);
          }
        }
      };

      this.recognition.onerror = (event: any) => {
        const err = event.error;
        console.warn("[VOICE ERROR]", err);

        if (err === "not-allowed" || err === "service-not-allowed") {
          console.log("[VOICE ERROR] permission denied");
          this.isListening = false;
          this.engineState = "IDLE";
          if (this.onErrorCallback) {
            this.onErrorCallback(
              "L'accès au microphone est refusé. Autorisez le microphone dans les paramètres du navigateur."
            );
          }
          if (this.onStateChangeCallback) {
            this.onStateChangeCallback(false);
          }
        } else if (err === "audio-capture") {
          this.isListening = false;
          this.engineState = "IDLE";
          if (this.onErrorCallback) {
            this.onErrorCallback("Aucun microphone disponible ou accessible.");
          }
          if (this.onStateChangeCallback) {
            this.onStateChangeCallback(false);
          }
        } else if (err === "network") {
          if (this.onErrorCallback) {
            this.onErrorCallback(
              "Le service de reconnaissance vocale rencontre un problème réseau."
            );
          }
          if (this.isListening) {
            this.scheduleRestart(1000);
          }
        } else if (err === "no-speech" || err === "aborted") {
          console.log(`[VOICE ERROR] ${err} event received`);
          if (this.isListening) {
            this.scheduleRestart(150);
          }
        } else {
          if (this.isListening) {
            this.scheduleRestart(400);
          }
        }
      };

      this.recognition.onend = () => {
        console.log("[VOICE END] fired, isListening:", this.isListening, "engineState:", this.engineState);
        // If the browser closed the session while an unfinalized interim transcript remained, flush it once cleanly
        if (this.pendingInterimText.trim()) {
          const leftover = this.pendingInterimText.trim();
          this.pendingInterimText = "";
          if (this.onInterimCallback) {
            this.onInterimCallback("");
          }
          const recentText = this.accumulatedSessionText.slice(-400);
          const cleaned = removeOverlap(recentText, leftover);
          if (cleaned.trim() && !this.isDuplicateTranscript(cleaned)) {
            this.accumulatedSessionText = (
              (this.accumulatedSessionText ? this.accumulatedSessionText + " " : "") + cleaned
            ).slice(-1200);
            this.processFinalText(cleaned);
          }
        }

        this.engineState = "IDLE";
        this.lastProcessedIndex = -1;
        this.processedFinalIndices.clear();

        if (this.isListening) {
          console.log("[VOICE RESTART] scheduling restart...");
          this.scheduleRestart(150);
        } else {
          if (this.onStateChangeCallback) {
            this.onStateChangeCallback(false);
          }
        }
      };
    } catch (e) {
      console.warn("[VOICE INSTANCE CREATION FAILED]", e);
    }
  }

  private scheduleRestart(delayMs = 150) {
    if (!this.isListening) return;
    if (this.restartTimer) clearTimeout(this.restartTimer);

    this.restartTimer = setTimeout(() => {
      if (this.isListening && this.recognition) {
        if (this.engineState === "IDLE") {
          try {
            this.engineState = "STARTING";
            this.lastProcessedIndex = -1;
            this.processedFinalIndices.clear();
            this.recognition.lang = this.currentLang;
            console.log("[VOICE START] restart invoking recognition.start()");
            this.recognition.start();
          } catch (e: any) {
            console.warn("[VOICE ERROR] restart exception:", e?.message || e);
            this.engineState = "IDLE";
            if (this.isListening) {
              this.scheduleRestart(300);
            }
          }
        } else {
          console.log(`[VOICE RESTART] deferred because engineState is ${this.engineState}`);
        }
      }
    }, delayMs);
  }

  public isSupported(): boolean {
    return !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  }

  public getIsListening(): boolean {
    return this.isListening;
  }

  public setPageContext(pageIndex: number, langCode: string) {
    this.activePageIndex = pageIndex;

    const code = langCode.slice(0, 2).toLowerCase();
    const langMap: Record<string, string> = {
      fr: "fr-FR",
      en: "en-US",
      es: "es-ES",
      pt: "pt-BR",
      de: "de-DE",
      it: "it-IT",
      nl: "nl-NL",
      ru: "ru-RU",
      ar: "ar-SA",
      zh: "zh-CN",
    };

    this.currentLang = langMap[code] || "fr-FR";
    if (this.recognition) {
      this.recognition.lang = this.currentLang;
    }
  }

  public setListeners(
    onStateChange: (isListening: boolean) => void,
    onError: (msg: string) => void,
    onInterim?: (text: string) => void
  ) {
    this.onStateChangeCallback = onStateChange;
    this.onErrorCallback = onError;
    this.onInterimCallback = onInterim;
  }

  public async start(): Promise<boolean> {
    console.log("[VOICE START] requested by user");

    if (!this.isSupported()) {
      if (this.onErrorCallback) {
        this.onErrorCallback(
          "La saisie vocale n'est pas disponible sur ce navigateur."
        );
      }
      return false;
    }

    if (
      typeof window !== "undefined" &&
      window.isSecureContext === false &&
      window.location.hostname !== "localhost" &&
      window.location.hostname !== "127.0.0.1"
    ) {
      if (this.onErrorCallback) {
        this.onErrorCallback(
          "La saisie vocale nécessite une connexion sécurisée (HTTPS)."
        );
      }
      return false;
    }

    if (!this.recognition) {
      this.initRecognition();
    }

    this.isListening = true;
    this.accumulatedSessionText = "";
    this.recentFinalTranscripts = [];
    if (this.onStateChangeCallback) {
      this.onStateChangeCallback(true);
    }

    if (this.engineState === "LISTENING" || this.engineState === "STARTING") {
      return true;
    }

    try {
      this.engineState = "STARTING";
      this.lastProcessedIndex = -1;
      this.processedFinalIndices.clear();
      this.recognition.lang = this.currentLang;
      this.recognition.start();
      console.log("[VOICE START] recognition.start() invoked successfully");
      return true;
    } catch (e: any) {
      console.warn("[VOICE ERROR] start caught exception:", e?.message || e);
      if (e?.name === "InvalidStateError") {
        this.engineState = "LISTENING";
        return true;
      }
      this.engineState = "IDLE";
      this.isListening = false;
      if (this.onStateChangeCallback) {
        this.onStateChangeCallback(false);
      }
      return false;
    }
  }

  public stop() {
    console.log("[VOICE STOP] requested by user");
    this.isListening = false;
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    if (this.recognition) {
      this.engineState = "STOPPING";
      try {
        this.pendingInterimText = "";
        this.recognition.stop();
      } catch (_) {}
    }
    if (this.onStateChangeCallback) {
      this.onStateChangeCallback(false);
    }
  }

  public async toggle(): Promise<boolean> {
    if (this.isListening) {
      this.stop();
      return false;
    } else {
      return await this.start();
    }
  }


  // --- Text To Speech (TTS) ---
  public speakState: 'idle' | 'playing' | 'paused' = 'idle';
  private onSpeakStateChangeCallback?: (state: 'idle' | 'playing' | 'paused') => void;
  private onChunkSpeakCallback?: (chunk: string) => void;

  public setChunkListener(onChunk: (chunk: string) => void) {
      this.onChunkSpeakCallback = onChunk;
  }
  private currentUtterance: SpeechSynthesisUtterance | null = null;
  private utteranceQueue: { text: string; lang: string }[] = [];
  public currentVolume: number = 1.0;
  public currentRate: number = 1.0;

  public setRate(rate: number) {
      this.currentRate = rate;
      if (this.speakState === 'playing' && this.currentUtterance) {
          const text = this.currentUtterance.text;
          const lang = this.currentUtterance.lang;
          this.utteranceQueue.unshift({ text, lang });
          this.currentUtterance = null;
          window.speechSynthesis.cancel();
          setTimeout(() => {
              if (this.speakState === 'playing') {
                  this.playNextUtterance();
              }
          }, 50);
      }
  }

  public setSpeakListener(onStateChange: (state: 'idle' | 'playing' | 'paused') => void) {
    this.onSpeakStateChangeCallback = onStateChange;
  }
  
  public setVolume(volume: number) {
    this.currentVolume = Math.max(0, Math.min(1, volume));
    if (this.speakState === 'playing' && this.currentUtterance) {
        const text = this.currentUtterance.text;
        const lang = this.currentUtterance.lang;
        this.utteranceQueue.unshift({ text, lang });
        window.speechSynthesis.cancel();
        this.playNextUtterance();
    }
  }

  private setSpeakState(state: 'idle' | 'playing' | 'paused') {
      this.speakState = state;
      if (this.onSpeakStateChangeCallback) this.onSpeakStateChangeCallback(state);
  }

  public stopSpeaking() {
    this.utteranceQueue = [];
    if (typeof window !== "undefined" && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    this.currentUtterance = null;
    this.setSpeakState('idle');
  }
  
  public pauseSpeaking() {
      if (typeof window !== "undefined" && window.speechSynthesis) {
          if (this.currentUtterance && this.speakState === 'playing') {
              this.utteranceQueue.unshift({ text: this.currentUtterance.text, lang: this.currentUtterance.lang });
          }
          this.setSpeakState('paused'); // Set state before cancel so onerror ignores it
          window.speechSynthesis.cancel();
          this.currentUtterance = null;
      }
  }
  
  public resumeSpeaking() {
      if (typeof window !== "undefined" && window.speechSynthesis) {
          this.setSpeakState('playing');
          if (this.utteranceQueue.length > 0) {
              this.playNextUtterance();
          }
      }
  }

  public speak(text: string) {
    if (typeof window === "undefined" || !window.speechSynthesis) return;
    this.stopSpeaking();
    
    // Sanitize text completely: strip HTML, bullet characters, repeated dots
    const cleanText = cleanTextForTts(text);
    if (!cleanText || !cleanText.replace(/[,;.\s]/g, '').trim()) return;

    const defaultLang = this.currentLang || "fr-FR";
    const ARABIC_REGEX = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

    // Polyglot sentence & phrase segmentation
    const rawClauses = cleanText.split(/([.,;!?\n]+)/);
    const validChunks: { text: string; lang: string }[] = [];

    let accumulated = "";
    for (let i = 0; i < rawClauses.length; i++) {
      accumulated += rawClauses[i];
      if (i % 2 === 1 || i === rawClauses.length - 1) {
        const trimmed = accumulated.trim();
        accumulated = "";
        if (!trimmed) continue;

        const hasArabic = ARABIC_REGEX.test(trimmed);
        const hasLatin = /[a-zA-Z\u00C0-\u017F]/.test(trimmed);

        if (hasArabic && hasLatin) {
          // Mixed sentence: split into Arabic and Latin sub-chunks so each is read with its native voice!
          const subTokens = trimmed.split(/([\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF\s\d.,;!?()«»"'\-]+)/);
          let curLang = "";
          let curSub = "";
          for (const token of subTokens) {
            if (!token) continue;
            const tokenIsArabic = ARABIC_REGEX.test(token);
            const tLang = tokenIsArabic ? "ar-SA" : defaultLang;
            if (curLang === tLang) {
              curSub += token;
            } else {
              if (curSub.trim()) validChunks.push({ text: curSub.trim(), lang: curLang });
              curSub = token;
              curLang = tLang;
            }
          }
          if (curSub.trim()) validChunks.push({ text: curSub.trim(), lang: curLang });
        } else if (hasArabic) {
          validChunks.push({ text: trimmed, lang: "ar-SA" });
        } else {
          let detected = defaultLang;
          // Verify if chunk is French: accents or common French grammar
          const isFrench = /[àâäéèêëîïôöùûüÿçœæ]/i.test(trimmed) || 
            /\b(le|la|les|un|une|des|dans|sur|pour|avec|sont|est|nous|vous|cette|ce|ces|règle|sens|verset|exemple|retenir|alors|ainsi|comme|donc|qui|que|quoi|dont|où)\b/i.test(trimmed);

          if (!isFrench) {
            // Distinctive English words
            if (/\b(the|with|from|which|shall|agreement|party|between|herein|whereby|whereas)\b/i.test(trimmed)) {
              detected = "en-US";
            // Unambiguous Spanish characters or distinctive vocabulary (excluding words shared with French like 'la', 'el', 'para')
            } else if (/[¿¡]|\b(español|gracias|por favor|buenos días|buenas tardes|señor|señora|contrato|entonces|usted)\b/i.test(trimmed)) {
              detected = "es-ES";
            }
          }
          validChunks.push({ text: trimmed, lang: detected });
        }
      }
    }

    // Filter out chunks containing only punctuation or whitespace
    this.utteranceQueue = validChunks.filter(c => {
      const letters = c.text.replace(/[^a-zA-Z0-9\u00C0-\u017F\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/g, '');
      return letters.length > 0;
    });
    
    if (this.utteranceQueue.length > 0) {
        this.setSpeakState('playing');
        this.playNextUtterance();
    }
  }

  private playNextUtterance() {
      if (this.utteranceQueue.length === 0) {
          this.setSpeakState('idle');
          return;
      }
      
      const item = this.utteranceQueue.shift();
      if (!item) return;
      const { text: textChunk, lang: chunkLang } = item;
      
      const utterance = new SpeechSynthesisUtterance(textChunk);
      utterance.onstart = () => {
          if (this.onChunkSpeakCallback) this.onChunkSpeakCallback(textChunk);
      };
      this.currentUtterance = utterance;
      
      utterance.lang = chunkLang || this.currentLang || "fr-FR";
      utterance.volume = this.currentVolume;
      utterance.rate = 0.88 * this.currentRate;
      utterance.pitch = 0.96;
      
      const voices = window.speechSynthesis.getVoices();
      if (voices && voices.length > 0) {
          let matchingVoice: SpeechSynthesisVoice | undefined;

          if (chunkLang.startsWith("ar")) {
            matchingVoice = voices.find(v => v.lang.toLowerCase().startsWith("ar"));
          } else if (chunkLang.startsWith("en")) {
            matchingVoice = voices.find(v => v.lang.toLowerCase().startsWith("en"));
          } else if (chunkLang.startsWith("es")) {
            matchingVoice = voices.find(v => v.lang.toLowerCase().startsWith("es"));
          } else {
            // African French or high quality French voice
            const westAfricanLocales = ['sn', 'ci', 'ml', 'bj', 'tg', 'bf', 'gn', 'ne', 'cm', 'cd'];
            const femaleNames = ['hortense', 'audrey', 'aurelie', 'aurélie', 'alice', 'margot', 'amelie', 'amélie', 'marie', 'virginie', 'chantal', 'julie', 'roxane', 'roxanne', 'béatrice', 'beatrice', 'marguerite', 'female', 'femme'];
            
            matchingVoice = voices.find(v => {
                const lang = v.lang.toLowerCase();
                const name = v.name.toLowerCase();
                return lang.startsWith('fr') && 
                       westAfricanLocales.some(loc => lang.includes(loc)) &&
                       femaleNames.some(f => name.includes(f));
            });
            
            if (!matchingVoice) {
                matchingVoice = voices.find(v => {
                    const lang = v.lang.toLowerCase();
                    return lang.startsWith('fr') && westAfricanLocales.some(loc => lang.includes(loc));
                });
            }
            
            if (!matchingVoice) {
                const frVoices = voices.filter(v => v.lang.toLowerCase().startsWith('fr'));
                matchingVoice = frVoices.find(v => femaleNames.some(f => v.name.toLowerCase().includes(f)));
                if (!matchingVoice) {
                    matchingVoice = frVoices.find(v => {
                        const name = v.name.toLowerCase();
                        const isMale = ['thomas', 'paul', 'nicolas', 'bernard', 'jacques', 'male', 'homme'].some(m => name.includes(m));
                        if (isMale) return false;
                        return name.includes("premium") || name.includes("natural") || name.includes("google");
                    }) || frVoices[0];
                }
            }
          }

          if (matchingVoice) utterance.voice = matchingVoice;
      }
      
      utterance.onend = () => {
          if (this.currentUtterance === utterance && this.speakState === 'playing') {
              this.playNextUtterance();
          }
      };
      
      utterance.onerror = (e) => {
          console.warn("[VOICE TTS ERROR]", e);
          if (this.currentUtterance === utterance && this.speakState === 'playing' && e.error !== 'canceled') {
              this.playNextUtterance();
          }
      };
      
      window.speechSynthesis.speak(utterance);
  }

  public getSpeakState(): 'idle' | 'playing' | 'paused' {
    return this.speakState;
  }
}

export const voiceService = new VoiceService();
