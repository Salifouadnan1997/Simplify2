import { parseVoiceCommands } from "./voiceCommandParser";
import { executeVoiceActions } from "./voiceExecutor";

declare global {
  interface Window {
    SpeechRecognition: any;
    webkitSpeechRecognition: any;
  }
}

const removeOverlap = (accumulated: string, incoming: string): string => {
  const stripPunctuation = (str: string) => str.replace(/[.,;!?]/g, "");
  const accWords = stripPunctuation(accumulated).trim().toLowerCase().split(/\s+/);
  const incWords = stripPunctuation(incoming).trim().toLowerCase().split(/\s+/);

  
  if (accWords.length === 0 || incWords.length === 0 || accumulated.trim() === "" || incoming.trim() === "") {
    return incoming;
  }
  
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
    const originalIncWords = incoming.trim().split(/\s+/);
    return originalIncWords.slice(maxOverlap).join(' ');
  }
  
  return incoming;
};

class VoiceService {
  private recognition: any = null;
  private isListening: boolean = false;
  private activePageIndex: number = 0;
  private currentLang: string = "fr-FR";
  private lastProcessedIndex: number = -1;
  private processedFinalIndices: Set<number> = new Set();
  private interimFlushTimer: NodeJS.Timeout | null = null;
  private processingQueue: Promise<void> = Promise.resolve();
  private recentFinalTranscripts: { text: string; time: number }[] = [];
  private accumulatedSessionText: string = "";
  private engineState: "IDLE" | "STARTING" | "LISTENING" | "STOPPING" = "IDLE";

  private isDuplicateTranscript(transcript: string): boolean {
    const norm = transcript.toLowerCase().replace(/\s+/g, " ").trim();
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
            
        fastFallback = fastFallback.replace(/\b(\w+)\s+\1\b/gi, "$1");
        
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
        this.accumulatedSessionText = "";
        console.log(`[VOICE START] session #${this.sessionCount} active, state=LISTENING`);
        if (this.onStateChangeCallback) {
          this.onStateChangeCallback(true);
        }
      };

      this.recognition.onresult = (event: any) => {
        
        
        console.log("[VOICE RESULT INDEX]", event.resultIndex);
        
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          if (!result) continue;

          const rawTranscript = result[0]?.transcript || "";
          const isFinal = result.isFinal;

          if (isFinal) {
            console.log("[VOICE RESULT FINAL] index:", i);
            if (this.onInterimCallback) {
              this.onInterimCallback("");
            }
            if (!this.processedFinalIndices.has(i)) {
              this.processedFinalIndices.add(i);
              this.lastProcessedIndex = i;

              if (rawTranscript && rawTranscript.trim()) {
                let transcript = rawTranscript.trim();
                const recentText = this.accumulatedSessionText.slice(-300);
                transcript = removeOverlap(recentText, transcript);

                if (transcript.trim()) {
                  this.accumulatedSessionText += (this.accumulatedSessionText ? " " : "") + transcript;
                  this.processFinalText(transcript);
                }
              }
            } else {
              console.log("[VOICE RESULT FINAL ALREADY PROCESSED] index:", i);
            }
          } else {
            console.log("[VOICE INTERIM TEXT] index:", i, "text:", rawTranscript);
            if (this.onInterimCallback) {
              this.onInterimCallback(rawTranscript);
            }
            if (/(?:\b|\s|^)(?:symbol|symbole|symboles|symbo|simbol|simbole)s?(?:\b|\s|$)/i.test(rawTranscript.trim())) { 
               window.dispatchEvent(new CustomEvent("voice-punctuation"));
            }
            
            
            if (this.interimFlushTimer) clearTimeout(this.interimFlushTimer);
            if (rawTranscript && rawTranscript.trim()) {
                this.interimFlushTimer = setTimeout(() => {
                    if (this.isListening && this.engineState === "LISTENING") {
                        console.log("[VOICE] Forcing finalization due to silence, text:", rawTranscript);
                        if (!this.processedFinalIndices.has(i)) {
                            // Don't mark as processed, let the real isFinal do it?
                            // No, if we flush it, we SHOULD let real isFinal handle the duplication with removeOverlap.
                            // Actually, in voiceService, accumulatedSessionText handles overlap.
                            let transcript = rawTranscript.trim();
                            const recentText = this.accumulatedSessionText.slice(-300);
                            transcript = removeOverlap(recentText, transcript);

                            if (transcript.trim()) {
                                this.accumulatedSessionText += (this.accumulatedSessionText ? " " : "") + transcript;
                                this.processFinalText(transcript);
                            }
                            if (this.onInterimCallback) this.onInterimCallback("");
                        }
                    }
                }, 1000);
            }

            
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
        if (this.interimFlushTimer) clearTimeout(this.interimFlushTimer);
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
  private utteranceQueue: string[] = [];
  public currentVolume: number = 1.0;
  public currentRate: number = 1.0;

  public setRate(rate: number) {
      this.currentRate = rate;
      if (this.speakState === 'playing' && this.currentUtterance) {
          const text = this.currentUtterance.text;
          this.utteranceQueue.unshift(text);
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
        // Re-apply volume for next utterance to be safe, cancel current to restart it.
        const text = this.currentUtterance.text;
        this.utteranceQueue.unshift(text);
        window.speechSynthesis.cancel();
        // It will automatically trigger onerror/onend which we handle.
        // But cancel() is synchronous, so we immediately restart here.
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
              this.utteranceQueue.unshift(this.currentUtterance.text);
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
    
    const temp = document.createElement("div");
    
    // Remplacement spécifique pour une meilleure intonation
    // Titres: Point pour une pause marquée
    // Paragraphes: Point pour une pause normale
    // Listes: Virgule pour une courte pause entre les éléments
    let processedText = text
        .replace(/<\/(h[1-6])>/gi, '. ')
        .replace(/<\/(div|p)>/gi, '. ')
        .replace(/<\/(li)>/gi, ', ')
        .replace(/<br[^>]*>/gi, '. ');
        
    temp.innerHTML = processedText;
    let cleanText = temp.textContent || temp.innerText || "";
    
    // Nettoyage des espaces
    cleanText = cleanText.replace(/\s+/g, ' ').trim();
    if (!cleanText) return;

    // Découpage en phrases pour permettre des pauses naturelles et éviter les bugs de limite de texte (chunking)
    const chunks = cleanText.match(/[^.,;!?\n]+[.,;!?\n]*/g) || [cleanText];
    this.utteranceQueue = chunks.map(s => s.trim()).filter(s => s.length > 0);
    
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
      
      const textChunk = this.utteranceQueue.shift();
      if (!textChunk) return;
      
      const utterance = new SpeechSynthesisUtterance(textChunk);
      utterance.onstart = () => {
          if (this.onChunkSpeakCallback) this.onChunkSpeakCallback(textChunk);
      };
      this.currentUtterance = utterance;
      
      const targetLang = this.currentLang || "fr-FR";
      utterance.lang = targetLang;
      utterance.volume = this.currentVolume;
      
      // Paramètres pour une voix chaleureuse, posée et très intelligible
      utterance.rate = 0.85 * this.currentRate; // Débit ajustable par l'utilisateur
      utterance.pitch = 0.95; // Tonalité légèrement adoucie pour plus de chaleur
      
      const voices = window.speechSynthesis.getVoices();
      if (voices && voices.length > 0) {
          // Codes pays pour l'Afrique de l'Ouest francophone + Afrique Centrale
          const westAfricanLocales = ['sn', 'ci', 'ml', 'bj', 'tg', 'bf', 'gn', 'ne', 'cm', 'cd'];
          const femaleNames = ['hortense', 'audrey', 'aurelie', 'aurélie', 'alice', 'margot', 'amelie', 'amélie', 'marie', 'virginie', 'chantal', 'julie', 'roxane', 'roxanne', 'béatrice', 'beatrice', 'marguerite', 'female', 'femme'];
          
          // Recherche 1: Voix Afrique de l'Ouest ET explicitement Féminine
          let matchingVoice = voices.find(v => {
              const lang = v.lang.toLowerCase();
              const name = v.name.toLowerCase();
              return lang.startsWith('fr') && 
                     westAfricanLocales.some(loc => lang.includes(loc)) &&
                     femaleNames.some(f => name.includes(f));
          });
          
          // Recherche 2: N'importe quelle voix d'Afrique de l'Ouest (souvent il n'y en a qu'une et elle est féminine par défaut)
          if (!matchingVoice) {
              matchingVoice = voices.find(v => {
                  const lang = v.lang.toLowerCase();
                  return lang.startsWith('fr') && westAfricanLocales.some(loc => lang.includes(loc));
              });
          }
          
          // Recherche 3: Si pas de voix africaine, on force une voix FÉMININE française très naturelle
          if (!matchingVoice) {
              const frVoices = voices.filter(v => v.lang.toLowerCase().startsWith('fr'));
              
              // On cherche spécifiquement un prénom féminin
              matchingVoice = frVoices.find(v => {
                  const name = v.name.toLowerCase();
                  return femaleNames.some(f => name.includes(f));
              });
              
              // Sinon on prend "Google" ou "Premium" (qui sont souvent des voix féminines par défaut sur Android/Windows) 
              // en excluant explicitement les prénoms masculins connus
              if (!matchingVoice) {
                  matchingVoice = frVoices.find(v => {
                      const name = v.name.toLowerCase();
                      const isMale = ['thomas', 'paul', 'nicolas', 'bernard', 'jacques', 'male', 'homme'].some(m => name.includes(m));
                      if (isMale) return false;
                      
                      return name.includes("premium") || name.includes("natural") || name.includes("google");
                  }) || frVoices[0];
              }
          }
          if (matchingVoice) utterance.voice = matchingVoice;
      }
      
      utterance.onend = (e) => {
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
