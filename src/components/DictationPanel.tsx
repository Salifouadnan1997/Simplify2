import { showErrorToast } from './ErrorToast';
import React, { useState, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Mic, MicOff, AlertCircle, Sparkles, RefreshCw, CheckCircle2 } from "lucide-react";

// Helper to normalize words and remove any word-level overlap or repeated n-grams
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

  const normAcc = accWords.join(" ");
  const normInc = incWords.join(" ");
  if (normAcc.endsWith(normInc)) {
    return "";
  }

  return cleanIncoming;
};

// Formatting French dictation commands
const formatDictationText = (text: string): string => {
  let formatted = text;

  // Paragraphe = saut d'une ligne + décalement de barre
  formatted = formatted.replace(
    /\b(?:nouveau\s+paragraphe|un\s+nouveau\s+paragraphe|saut\s+de\s+paragraphe|passer\s+au\s+paragraphe|aller\s+au\s+paragraphe|paragraphe)\b/gi,
    "\n\u00A0\u00A0\u00A0\u00A0"
  );

  // À la ligne / Nouvelle ligne
  formatted = formatted.replace(
    /\b(?:à\s+la\s+ligne|a\s+la\s+ligne|aller\s+à\s+la\s+ligne|aller\s+a\s+la\s+ligne|passer\s+à\s+la\s+ligne|passer\s+a\s+la\s+ligne|retour\s+à\s+la\s+ligne|retour\s+a\s+la\s+ligne|nouvelle\s+ligne|une\s+nouvelle\s+ligne)\b/gi,
    "\n"
  );

  // Parenthèses = ( et )
  formatted = formatted.replace(/\b(?:ouvrir\s+(?:la\s+)?paranthèse|ouvrir\s+(?:la\s+)?parenthèse|paranthèse\s+ouvrante|parenthèse\s+ouvrante|paranthèse|paranthèses|parenthèse|parenthèses)\b/gi, "(");
  formatted = formatted.replace(/\b(?:fermer\s+(?:la\s+)?paranthèses?|fermer\s+(?:la\s+)?parenthèses?|paranthèse\s+fermante|parenthèse\s+fermante)\b/gi, ")");

  // Guillemet / Guiémé = «  et  »
  formatted = formatted.replace(/\b(?:ouvrir\s+(?:les\s+)?guiémés?|ouvrir\s+(?:les\s+)?guiemes?|ouvrir\s+(?:les\s+)?guillemets?|guiémé|guieme)\b/gi, "« ");
  formatted = formatted.replace(/\b(?:fermer\s+(?:les\s+)?guiémés?|fermer\s+(?:les\s+)?guiemes?|fermer\s+(?:les\s+)?guillemets?|fermer\s+guiémé|fermer\s+guieme)\b/gi, " »");

  // Clean up space around newlines
  formatted = formatted.replace(/[ \t]*\n[ \t]*/g, "\n");
  
  return formatted;
};

interface DictationPanelProps {
  documentContent: string;
  onInsertText: (text: string) => void;
  onInterimTranscriptChange?: (text: string) => void;
}

export default function DictationPanel({ 
  documentContent, 
  onInsertText, 
  onInterimTranscriptChange 
}: DictationPanelProps) {
  const { t, i18n } = useTranslation();
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [interimTranscript, setInterimTranscript] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [language, setLanguage] = useState("fr-FR");
  const [guidanceSentence, setGuidanceSentence] = useState("");
  const [activeSentenceIndex, setActiveSentenceIndex] = useState(0);
  const [mode, setMode] = useState<"continuous" | "sentence">("continuous");
  const [useSimulation, setUseSimulation] = useState(false);
  const [customSimulatedText, setCustomSimulatedText] = useState("");

  const transcriptRef = useRef("");
  const onInsertTextRef = useRef(onInsertText);
  const onInterimTranscriptChangeRef = useRef(onInterimTranscriptChange);
  const simulationIntervalRef = useRef<any>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const isBackendRecordingRef = useRef(false);
  const sentences = [
    t("dictationPanel.testSentence1"),
    t("dictationPanel.testSentence2"),
    t("dictationPanel.testSentence3"),
  ];
  
  useEffect(() => {
    onInsertTextRef.current = onInsertText;
    onInterimTranscriptChangeRef.current = onInterimTranscriptChange;
  }, [onInsertText, onInterimTranscriptChange]);

  
  // State machine for Speech Recognition
  type SpeechState = 'IDLE' | 'STARTING' | 'LISTENING' | 'STOPPING';
  const speechStateRef = useRef<SpeechState>('IDLE');
  const recognitionRef = useRef<any>(null);
  const silenceTimerRef = useRef<any>(null);
  const interimFlushTimerRef = useRef<any>(null);
  const shouldBeListeningRef = useRef(false);
  const restartTimeoutRef = useRef<any>(null);

  const startBackendRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      isBackendRecordingRef.current = true;
      setIsListening(true);
      setError(null);
      
      const audioChunks: BlobPart[] = [];
      
      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunks.push(event.data);
        }
      };

      mediaRecorder.onstop = async () => {
        setIsListening(false);
        const audioBlob = new Blob(audioChunks, { type: 'audio/webm' });
        
        // Indicate loading
        if (onInterimTranscriptChangeRef.current) {
          onInterimTranscriptChangeRef.current(i18n.t("dictationPanel.transcribingServer"));
        }
        
        try {
          const reader = new FileReader();
          reader.readAsDataURL(audioBlob);
          reader.onloadend = async () => {
            const base64Audio = reader.result as string;
            const res = await fetch("/api/gemini/transcribe", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ audioData: base64Audio, mimeType: "audio/webm" })
            });
            const data = await res.json();
            if (data.text) {
              if (/^(?:symbol|symbole|symboles)s?$/i.test(data.text.trim())) {
                window.dispatchEvent(new CustomEvent("voice-punctuation"));
              } else {
                const formattedText = formatDictationText(data.text.trim());
                onInsertTextRef.current(formattedText + " ");
              }
            }
            if (onInterimTranscriptChangeRef.current) {
              onInterimTranscriptChangeRef.current("");
            }
          };
        } catch (e) {
          console.error(e);
          setError(i18n.t("dictationPanel.serverTranscribeError"));
          if (onInterimTranscriptChangeRef.current) {
            onInterimTranscriptChangeRef.current("");
          }
        }
      };

      mediaRecorder.start();
      
      if (onInterimTranscriptChangeRef.current) {
        onInterimTranscriptChangeRef.current(i18n.t("dictationPanel.recordingClickToStop"));
      }

    } catch (e: any) {
      if (e?.name === "NotAllowedError" || e?.name === "PermissionDeniedError") {
        setError(i18n.t("dictationPanel.micDenied"));
      } else {
        setError(i18n.t("dictationPanel.noMicAvailable"));
      }
    }
  };

  const stopBackendRecording = () => {
    if (mediaRecorderRef.current && isBackendRecordingRef.current) {
      mediaRecorderRef.current.stop();
      isBackendRecordingRef.current = false;
      
      // Stop all tracks to release microphone
      mediaRecorderRef.current.stream.getTracks().forEach(track => track.stop());
    }
  };
  
  const clearTimers = () => {
    if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
    if (restartTimeoutRef.current) clearTimeout(restartTimeoutRef.current);
  };

  const startRecognition = async () => {
    if (useSimulation) return;

    if (
      typeof window !== "undefined" &&
      window.isSecureContext === false &&
      window.location.hostname !== "localhost" &&
      window.location.hostname !== "127.0.0.1"
    ) {
      const msg = i18n.t("dictationPanel.httpsRequired");
      setError(msg); showErrorToast(msg);
      return;
    }

    shouldBeListeningRef.current = true;

    if (!recognitionRef.current) {
       startBackendRecording();
       return;
    }

    if ((speechStateRef.current as string) === "LISTENING" || (speechStateRef.current as string) === "STARTING") return;
    
    speechStateRef.current = 'STARTING';
    try {
      recognitionRef.current.start();
    } catch (e) {
      console.warn("Error starting recognition:", e);
      if ((speechStateRef.current as string) !== "LISTENING") {
         speechStateRef.current = 'IDLE';
         scheduleRestart(500);
      }
    }
  };

  const stopRecognition = () => {
    shouldBeListeningRef.current = false;
    clearTimers();
    if (!recognitionRef.current) return;
    
    if ((speechStateRef.current as string) === "LISTENING" || (speechStateRef.current as string) === "STARTING") {
      speechStateRef.current = 'STOPPING';
      try {
        recognitionRef.current.stop();
      } catch (e) {}
    } else {
      speechStateRef.current = 'IDLE';
      setIsListening(false);
    }
  };

  const scheduleRestart = (delay: number = 500) => {
    if (!shouldBeListeningRef.current) return;
    clearTimers();
    restartTimeoutRef.current = setTimeout(() => {
      if (shouldBeListeningRef.current && speechStateRef.current === 'IDLE') {
        startRecognition();
      }
    }, delay);
  };

  const resetSilenceTimer = () => {
    if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
    silenceTimerRef.current = setTimeout(() => {
      if (shouldBeListeningRef.current && speechStateRef.current === 'LISTENING') {
        console.log("Silence détecté, redémarrage du microphone...");
        speechStateRef.current = 'STOPPING';
        try { recognitionRef.current.stop(); } catch (e) {}
      }
    }, 8000);
  };

  useEffect(() => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    
    if (SpeechRecognition) {
      const recognition = new SpeechRecognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = language;

      const processedFinalIndices = new Set<number>();
      let pendingInterim = "";

      recognition.onstart = () => {
        speechStateRef.current = 'LISTENING';
        processedFinalIndices.clear();
        pendingInterim = "";
        setIsListening(true);
        setError(null); 
        showErrorToast(null);
        resetSilenceTimer();
      };

      recognition.onerror = (event: any) => {
        console.error("Speech Recognition Error", event.error);
        const err = event.error;
        if (err === "not-allowed") {
          const msg = i18n.t("dictationPanel.micDenied");
          setError(msg); showErrorToast(msg);
          stopRecognition();
        } else if (err === "service-not-allowed") {
          const msg = i18n.t("dictationPanel.serviceNotAllowed");
          setError(msg); showErrorToast(msg);
          stopRecognition();
        } else if (err === "audio-capture") {
          const msg = i18n.t("dictationPanel.noMicAvailable");
          setError(msg); showErrorToast(msg);
          stopRecognition();
        } else if (err === "no-speech") {
          console.log("no-speech detected. Auto-restarting...");
          speechStateRef.current = 'IDLE';
          scheduleRestart(500);
        } else if (err === "network") {
          console.log("Network error. Auto-restarting in 2s...");
          const msg = i18n.t("dictationPanel.networkError");
          setError(msg); showErrorToast(msg);
          speechStateRef.current = 'IDLE';
          scheduleRestart(2000);
        } else if (err === "aborted") {
          // Do not show error on abort
        } else {
          console.warn(`Speech Error: ${err}`);
          speechStateRef.current = 'IDLE';
          scheduleRestart(1000);
        }
      };

      recognition.onend = () => {
        if (pendingInterim.trim()) {
          const formattedText = formatDictationText(pendingInterim.trim());
          pendingInterim = "";
          let cleanedNewText = formattedText;
          if (transcriptRef.current) {
            const recentText = transcriptRef.current.slice(-400);
            cleanedNewText = removeOverlap(recentText, formattedText);
          } else {
            cleanedNewText = deduplicateRepeatedPhrases(formattedText);
          }
          if (cleanedNewText.trim() || cleanedNewText === "\n") {
            const suffix = cleanedNewText.endsWith("\n") ? "" : " ";
            const connector = (transcriptRef.current && !transcriptRef.current.endsWith(" ") && !transcriptRef.current.endsWith("\n")) ? " " : "";
            const updated = transcriptRef.current + connector + cleanedNewText + suffix;
            setTranscript(updated);
            transcriptRef.current = updated;
            onInsertTextRef.current(cleanedNewText + suffix);
          }
          setInterimTranscript("");
          if (onInterimTranscriptChangeRef.current) onInterimTranscriptChangeRef.current("");
        }

        speechStateRef.current = 'IDLE';
        processedFinalIndices.clear();
        if (shouldBeListeningRef.current) {
           scheduleRestart(150);
        } else {
           setIsListening(false);
           clearTimers();
        }
      };

      recognition.onresult = (event: any) => {
        resetSilenceTimer();
        let interim = "";
        for (let i = event.resultIndex; i < event.results.length; ++i) {
          if (event.results[i].isFinal) {
            pendingInterim = "";
            if (processedFinalIndices.has(i)) continue;
            processedFinalIndices.add(i);

            const chunk = event.results[i][0].transcript.trim();
            if (chunk) {
              if (/^(?:symbol|symbole|symboles)s?$/i.test(chunk)) {
                window.dispatchEvent(new CustomEvent("voice-punctuation"));
                continue;
              }
              const formattedText = formatDictationText(chunk);
              let cleanedNewText = formattedText;
              
              // Apply removeOverlap to prevent duplicated phrases from Web Speech API
              if (transcriptRef.current) {
                const recentText = transcriptRef.current.slice(-400);
                cleanedNewText = removeOverlap(recentText, formattedText);
              } else {
                cleanedNewText = deduplicateRepeatedPhrases(formattedText);
              }
              if (cleanedNewText.trim() || cleanedNewText === "\n") {
                const suffix = cleanedNewText.endsWith("\n") ? "" : " ";
                const connector = (transcriptRef.current && !transcriptRef.current.endsWith(" ") && !transcriptRef.current.endsWith("\n")) ? " " : "";
                const updated = transcriptRef.current + connector + cleanedNewText + suffix;
                setTranscript(updated);
                transcriptRef.current = updated;
                onInsertTextRef.current(cleanedNewText + suffix);
              }
            }
          } else {
            interim += event.results[i][0].transcript;
          }
        }
        pendingInterim = interim.trim();
        setInterimTranscript(interim);
        if (onInterimTranscriptChangeRef.current) onInterimTranscriptChangeRef.current(interim);
      };

      recognitionRef.current = recognition;
    } else {
      const msg = i18n.t("dictationPanel.webSpeechFallback");
      setError(msg); showErrorToast(msg);
    }

    return () => {
      clearTimers();
      if (simulationIntervalRef.current) {
        clearInterval(simulationIntervalRef.current);
      }
      if (recognitionRef.current) {
        shouldBeListeningRef.current = false;
        speechStateRef.current = 'STOPPING';
        try { recognitionRef.current.abort(); } catch (e) {}
      }
      if (mediaRecorderRef.current && isBackendRecordingRef.current) {
        mediaRecorderRef.current.stop();
        mediaRecorderRef.current.stream.getTracks().forEach(t => t.stop());
      }
    };
  }, [language]);


  const toggleListening = () => {
    if (useSimulation) {
      if (isListening) {
        if (simulationIntervalRef.current) {
          clearInterval(simulationIntervalRef.current);
          simulationIntervalRef.current = null;
        }
        setIsListening(false);
        setInterimTranscript("");
        if (onInterimTranscriptChangeRef.current) onInterimTranscriptChangeRef.current("");
      } else {
        setTranscript("");
        transcriptRef.current = "";
        setInterimTranscript("");
        if (onInterimTranscriptChangeRef.current) onInterimTranscriptChangeRef.current("");
        simulateSpeechTranscription();
      }
      return;
    }

    if (recognitionRef.current) {
      if (isListening) {
        stopRecognition();
        setInterimTranscript("");
        if (onInterimTranscriptChangeRef.current) onInterimTranscriptChangeRef.current("");
      } else {
        setTranscript("");
        transcriptRef.current = "";
        setInterimTranscript("");
        if (onInterimTranscriptChangeRef.current) onInterimTranscriptChangeRef.current("");
        startRecognition();
      }
    } else {
      if (isListening || isBackendRecordingRef.current) {
        stopBackendRecording();
      } else {
        setTranscript("");
        transcriptRef.current = "";
        setInterimTranscript("");
        if (onInterimTranscriptChangeRef.current) onInterimTranscriptChangeRef.current("");
        startBackendRecording();
      }
    }
  };


  // High fidelity Speech Dictation simulator when Mic is blocked by iframe constraints
  const simulateSpeechTranscription = () => {
    if (simulationIntervalRef.current) {
      clearInterval(simulationIntervalRef.current);
    }
    setIsListening(true);
    setError(null); showErrorToast(null);
    
    const sampleSentences = [
      t("dictationPanel.demoSentence1"),
      t("dictationPanel.demoSentence2"),
      t("dictationPanel.demoSentence3"),
      t("dictationPanel.demoSentence4"),
      t("dictationPanel.demoSentence5"),
    ];

    let currentSample = "";
    if (customSimulatedText.trim()) {
      currentSample = customSimulatedText.trim();
    } else if (mode === "sentence" && sentences[activeSentenceIndex]) {
      currentSample = sentences[activeSentenceIndex];
    } else {
      currentSample = sampleSentences[Math.floor(Math.random() * sampleSentences.length)];
    }

    let index = 0;
    const interval = setInterval(() => {
      if (!simulationIntervalRef.current) {
        clearInterval(interval);
        return;
      }
      const words = currentSample.split(" ");
      if (index < words.length) {
        const nextWord = words[index];
        setInterimTranscript((prev) => {
          const updated = prev + (prev ? " " : "") + nextWord;
          if (onInterimTranscriptChangeRef.current) {
            onInterimTranscriptChangeRef.current(updated);
          }
          return updated;
        });
        index++;
      } else {
        clearInterval(interval);
        simulationIntervalRef.current = null;
        
        const currentTranscript = transcriptRef.current;
        if (/^(?:symbol|symbole|symboles)s?$/i.test(currentSample.trim())) {
          window.dispatchEvent(new CustomEvent("voice-punctuation"));
          setInterimTranscript("");
          if (onInterimTranscriptChangeRef.current) {
            onInterimTranscriptChangeRef.current("");
          }
          setIsListening(false);
          return;
        }
        const formattedText = formatDictationText(currentSample);
        let cleanedNewText = formattedText;
        
        // Always run removeOverlap to handle simulation stutters
        cleanedNewText = formattedText;

        if (cleanedNewText.trim() || cleanedNewText === "\n") {
          const suffix = cleanedNewText.endsWith("\n") ? "" : " ";
          const connector = (currentTranscript && !currentTranscript.endsWith(" ") && !currentTranscript.endsWith("\n")) ? " " : "";
          const updated = currentTranscript + connector + cleanedNewText + suffix;
          
          setTranscript(updated);
          transcriptRef.current = updated;
          onInsertTextRef.current(cleanedNewText + suffix);
        }

        setInterimTranscript("");
        if (onInterimTranscriptChangeRef.current) {
          onInterimTranscriptChangeRef.current("");
        }
        setIsListening(false);
        if (mode === "sentence" && activeSentenceIndex < sentences.length - 1) {
          setActiveSentenceIndex((prev) => prev + 1);
        }
      }
    }, 450);

    simulationIntervalRef.current = interval;
  };

  const resetDictation = () => {
    setTranscript("");
    transcriptRef.current = "";
    setInterimTranscript("");
    if (onInterimTranscriptChangeRef.current) {
      onInterimTranscriptChangeRef.current("");
    }
  };

  return (
    <div className="space-y-6">
      {/* Introduction text */}
      <div>
        <h3 className="text-lg font-semibold text-slate-900 flex items-center">
          <Mic className="mr-2 text-blue-600" size={20} />
          {t("dictationPanel.title")}
        </h3>
        <p className="text-xs text-slate-500 mt-1">
          {t("dictationPanel.subtitle")}
        </p>
      </div>

      {/* Language Selector */}
      <div className="flex flex-col space-y-2 bg-slate-50 border border-slate-200 p-3 rounded-sm">
        <label className="text-[10px] font-bold text-slate-600 uppercase tracking-wider">
          {t("dictationPanel.dictationLangLabel")}
        </label>
        <select
          value={language}
          onChange={(e) => setLanguage(e.target.value)}
          disabled={isListening}
          className="w-full text-xs p-1.5 border border-slate-300 rounded-sm bg-white text-slate-800 disabled:opacity-50"
        >
          <option value="fr-FR">Français (France)</option>
          <option value="en-US">English (United States)</option>
          <option value="en-GB">English (United Kingdom)</option>
          <option value="es-ES">Español (España)</option>
          <option value="de-DE">Deutsch (Deutschland)</option>
          <option value="it-IT">Italiano (Italia)</option>
        </select>
      </div>

      {/* Mode de saisie toggle: Réel (Microphone) vs Simulation */}
      <div className="flex flex-col space-y-3 bg-slate-50 border border-slate-200 p-3 rounded-sm">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold text-slate-600 uppercase tracking-wider">
            {t("dictationPanel.sourceLabel")}
          </span>
          <div className="flex items-center space-x-1">
            <button
              onClick={() => {
                setUseSimulation(false);
                setError(null); showErrorToast(null);
                shouldBeListeningRef.current = false;
                if (isListening && simulationIntervalRef.current) {
                  clearInterval(simulationIntervalRef.current);
                  simulationIntervalRef.current = null;
                  setIsListening(false);
                }
              }}
              className={`px-2.5 py-1 text-[9px] font-bold uppercase tracking-wider rounded-sm transition-all border ${
                !useSimulation
                  ? "bg-blue-600 border-blue-700 text-white"
                  : "bg-white border-slate-200 text-slate-500 hover:text-slate-800"
              }`}
            >
              {t("dictationPanel.realMicBtn")}
            </button>
            <button
              onClick={() => {
                setUseSimulation(true);
                setError(null); showErrorToast(null);
                shouldBeListeningRef.current = false;
                if (isListening) {
                  stopBackendRecording();
                }
              }}
              className={`px-2.5 py-1 text-[9px] font-bold uppercase tracking-wider rounded-sm transition-all border ${
                useSimulation
                  ? "bg-blue-600 border-blue-700 text-white"
                  : "bg-white border-slate-200 text-slate-500 hover:text-slate-800"
              }`}
            >
              {t("dictationPanel.demoModeBtn")}
            </button>
          </div>
        </div>

        {useSimulation && (
          <div className="border-t border-slate-200 pt-3 space-y-2">
            <label className="block text-[10px] font-bold text-slate-600 uppercase tracking-wider">
              {t("dictationPanel.customPhraseLabel")}
            </label>
            <input
              type="text"
              value={customSimulatedText}
              onChange={(e) => setCustomSimulatedText(e.target.value)}
              placeholder={t("dictationPanel.customPhrasePlaceholder")}
              className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded-sm focus:outline-none focus:border-blue-500 bg-white text-slate-800"
            />
            <p className="text-[9px] text-slate-400 italic">
              {t("dictationPanel.customPhraseHint")}
            </p>
          </div>
        )}
      </div>

      {/* Dictation Mode Selector */}
      <div className="grid grid-cols-2 gap-2 bg-slate-100 p-1 rounded-sm">
        <button
          onClick={() => setMode("continuous")}
          className={`py-1.5 text-xs font-bold uppercase tracking-wider rounded-sm transition-all ${
            mode === "continuous"
              ? "bg-white text-slate-800 shadow-sm"
              : "text-slate-600 hover:text-slate-800"
          }`}
        >
          {t("dictationPanel.freeDictationTab")}
        </button>
        <button
          onClick={() => setMode("sentence")}
          className={`py-1.5 text-xs font-bold uppercase tracking-wider rounded-sm transition-all ${
            mode === "sentence"
              ? "bg-white text-slate-800 shadow-sm"
              : "text-slate-600 hover:text-slate-800"
          }`}
        >
          {t("dictationPanel.assistedInputTab")}
        </button>
      </div>

      {/* Synchronized Reading Mode UI */}
      {mode === "sentence" && (
        <div className="border border-blue-200 bg-blue-50/50 p-4 rounded-sm space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-blue-800 uppercase tracking-wider flex items-center">
              <Sparkles className="mr-1" size={12} /> {t("dictationPanel.syncReadingLabel")}
            </span>
            <span className="text-[10px] font-mono text-blue-700 font-bold uppercase">
              {t("dictationPanel.sentenceCounter", {
                current: sentences.length > 0 ? activeSentenceIndex + 1 : 0,
                total: sentences.length,
              })}
            </span>
          </div>

          {sentences.length > 0 ? (
            <div className="space-y-3">
              <p className="text-xs font-medium text-slate-800 italic border-l-4 border-blue-500 pl-3 py-2 bg-white rounded-sm shadow-sm">
                "{sentences[activeSentenceIndex]}"
              </p>
              <div className="flex items-center space-x-2">
                <button
                  onClick={() => setActiveSentenceIndex((prev) => Math.max(0, prev - 1))}
                  className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider bg-white border border-slate-300 text-slate-700 rounded-sm hover:bg-slate-50"
                  disabled={activeSentenceIndex === 0}
                >
                  {t("dictationPanel.prevBtn")}
                </button>
                <button
                  onClick={() => setActiveSentenceIndex((prev) => Math.min(sentences.length - 1, prev + 1))}
                  className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider bg-white border border-slate-300 text-slate-700 rounded-sm hover:bg-slate-50"
                  disabled={activeSentenceIndex === sentences.length - 1}
                >
                  {t("dictationPanel.nextBtn")}
                </button>
                <span className="text-[9px] text-slate-400 font-medium">
                  {t("dictationPanel.readAloudHint")}
                </span>
              </div>
            </div>
          ) : (
            <p className="text-[10px] text-slate-400 italic">
              {t("dictationPanel.noTextHint")}
            </p>
          )}
        </div>
      )}

      {/* Main Microphone Button Controls */}
      <div className="flex flex-col items-center justify-center py-6 border border-slate-200 rounded-sm bg-slate-50 space-y-4">
        {/* Visual Audio Wave */}
        {isListening && (
          <div className="flex items-end justify-center space-x-1 h-8 mb-2">
            {[...Array(7)].map((_, i) => (
              <div
                key={i}
                className="w-1.5 bg-red-500 rounded-full animate-bounce"
                style={{
                  height: `${Math.random() * 80 + 20}%`,
                  animationDuration: `${Math.random() * 0.5 + 0.5}s`,
                  animationDelay: `${Math.random() * 0.2}s`
                }}
              />
            ))}
          </div>
        )}

        <button
          onClick={toggleListening}
          className={`relative p-6 rounded-sm transition-all duration-300 shadow-md border ${
            isListening
              ? "bg-red-500 hover:bg-red-600 text-white border-red-600 ring-4 ring-red-100 scale-105"
              : "bg-blue-600 hover:bg-blue-700 text-white border-blue-700 hover:shadow-lg"
          }`}
        >
          {isListening ? <MicOff size={28} /> : <Mic size={28} />}
          {isListening && (
            <span className="absolute inset-0 rounded-sm bg-red-400 animate-ping opacity-25"></span>
          )}
        </button>

        <div className="text-center space-y-1">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-800 block">
            {isListening
              ? (useSimulation ? t("dictationPanel.generatingDemo") : t("dictationPanel.listeningActive"))
              : t("dictationPanel.micDisabled")}
          </span>
          <span className="text-[9px] text-slate-400 block px-4 uppercase tracking-wider">
            {isListening
              ? (useSimulation ? t("dictationPanel.demoInsertingHint") : t("dictationPanel.liveInsertHint"))
              : (useSimulation ? t("dictationPanel.clickToGenDemo") : t("dictationPanel.clickToDictate"))}
          </span>
        </div>
      </div>

      {/* Error Warnings */}
      {error && (
        <div className="flex flex-col p-3 bg-red-50 border border-red-200 text-red-800 rounded-sm text-xs space-y-2 text-left mt-2 shadow-sm">
          <div className="flex items-start space-x-2">
            <AlertCircle className="shrink-0 mt-0.5 text-red-600" size={16} />
            <span className="font-medium whitespace-pre-wrap">{error}</span>
          </div>
          {!useSimulation && (
            <button
              onClick={() => {
                setUseSimulation(true);
                setError(null); showErrorToast(null);
              }}
              className="self-start px-2 py-1 bg-amber-600 hover:bg-amber-700 text-white font-bold uppercase tracking-wider rounded-sm text-[9px] transition-all border-b border-amber-800"
            >
              {t("dictationPanel.switchToDemoBtn")}
            </button>
          )}
        </div>
      )}

      {/* Professional Formatting Tips */}
      <div className="bg-slate-50 border border-slate-200 rounded-sm p-3 text-[10px] text-slate-500 space-y-1.5">
        <span className="font-bold uppercase tracking-wider text-slate-700">{t("dictationPanel.voiceCommandsTitle")}</span>
        <ul className="list-disc list-inside space-y-1 pl-1">
          <li><code className="font-mono bg-slate-200 px-1 rounded-sm">"parenthèse"</code> / <code className="font-mono bg-slate-200 px-1 rounded-sm">"paranthèse"</code> → <strong className="text-slate-800">(</strong></li>
          <li><code className="font-mono bg-slate-200 px-1 rounded-sm">"fermer parenthèses"</code> → <strong className="text-slate-800">)</strong></li>
          <li><code className="font-mono bg-slate-200 px-1 rounded-sm">"guiémé"</code> / <code className="font-mono bg-slate-200 px-1 rounded-sm">"guillemet"</code> → <strong className="text-slate-800">«</strong></li>
          <li><code className="font-mono bg-slate-200 px-1 rounded-sm">"fermer guiémé"</code> → <strong className="text-slate-800">»</strong></li>
          <li><code className="font-mono bg-slate-200 px-1 rounded-sm">"à la ligne"</code> / <code className="font-mono bg-slate-200 px-1 rounded-sm">"nouvelle ligne"</code> → {t("dictationPanel.cmdNewLineResult")}</li>
          <li><code className="font-mono bg-slate-200 px-1 rounded-sm">"paragraphe"</code> → {t("dictationPanel.cmdParagraphResult")}</li>
        </ul>
      </div>
    </div>
  );
}
