import { handleMonetizationError } from '../../utils/errorHandler';
import React, { useRef, useState, useEffect, useMemo } from 'react';
import HTMLFlipBook from 'react-pageflip';
import { FlipbookControls } from './FlipbookControls';
import { FlipbookPage } from './FlipbookPage';
import { FlipbookActionModal } from './FlipbookActionModal';
import { SmartDocument } from '../../types';
import { authService } from '../../lib/authService';
import { getDocumentInlineStyles, getPagePadding } from '../../utils';
import { safeHtml2Canvas, safeDownloadBlob } from '../../utils/pdfSanitizer';
import { getCoverPageHtml } from '../CoverRenderer';
import { renderElementsForPDF } from '../../utils/renderElements';
import { requestExportAuthorization } from '../../utils/exportEngine';
import { sanitizeRichHtml } from '../../lib/sanitizeHtml';
import {
  cleanTextForTts,
  detectDocumentPrimaryLatinLanguage,
  detectPageReadingLanguage,
  extractPageTextForTts,
  extractStructuredPageBlocksForTts,
  extractStructuredSpeechBlocksFromHtml,
  StructuredSpeechBlock,
} from '../../utils/ttsSanitizer';
import { setActiveSpeechRate, speakTextSegment, stopSpeechSynthesis } from '../../utils/translationSpeechService';
import { showErrorToast } from '../ErrorToast';
import { VoiceSelectorModal } from '../voice/VoiceSelectorModal';
import { VoiceCloningModal } from '../voice/VoiceCloningModal';
import {
  fetchVoiceCatalog,
  synthesizeWithVoice,
  base64ToBlobUrl,
  createUnlockedAudioElement,
  getSavedVoicePreference,
  saveVoicePreference,
  type VoiceDefinition,
  type ReadingStyleId,
  type VoiceCategory,
  type VoiceSynthesisResult,
} from '../../services/voiceLibraryClient';

interface FlipbookViewerProps {
  document: SmartDocument;
  onClose: () => void;
  onExportHTML?: () => void;
}

export const FlipbookViewer: React.FC<FlipbookViewerProps> = ({ document: doc, onClose, onExportHTML }) => {
  const bookRef = useRef<any>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const resizeObserverRef = useRef<ResizeObserver | null>(null);
  
  const [currentPage, setCurrentPage] = useState(0);
  const [isClosed, setIsClosed] = useState(true);
  const [windowWidth, setWindowWidth] = useState(typeof window !== 'undefined' ? window.innerWidth : 1024);
  const isDoubleView = windowWidth >= 640;
  const [isFullscreen, setIsFullscreen] = useState(false);
  
  const [dimensions, setDimensions] = useState({ width: 450, height: 600 });
  const [zoom, setZoom] = useState(1);
  const [autoFit, setAutoFit] = useState(true);
  const [showTOC, setShowTOC] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const pdfExportCancelledRef = useRef(false);
  const [modalState, setModalState] = useState<{ isOpen: boolean; mode: 'share' | 'open-flipbook'; shareUrl?: string }>({
    isOpen: false,
    mode: 'share'
  });

  const [isAudioPlaying, setIsAudioPlaying] = useState(false);
  const isPlayingRef = useRef(false);
  const audioAdvanceTimeout = useRef<NodeJS.Timeout | null>(null);
  const audioRunIdRef = useRef(0);
  const stageRef = useRef<HTMLDivElement>(null);
  const activeHtmlAudioRef = useRef<HTMLAudioElement | null>(null);
  const activeHtmlAudioUrlRef = useRef<string | null>(null);
  const highlightIntervalRef = useRef<number | null>(null);
  const pagePrefetchMapRef = useRef<Map<string, Promise<VoiceSynthesisResult>>>(new Map());
  const predecodedFlipbookAudioRef = useRef<Map<string, { url: string; audio: HTMLAudioElement }>>(new Map());

  // Common Multilingual Voice Library & Cloning State for Simplify Flybook
  const initialVoicePref = getSavedVoicePreference();
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>(initialVoicePref.voiceId);
  const [selectedReadingStyle, setSelectedReadingStyle] = useState<ReadingStyleId>(
    initialVoicePref.readingStyle
  );
  const [selectedVoiceMeta, setSelectedVoiceMeta] = useState<VoiceDefinition | null>(null);
  const [showVoiceSelectorModal, setShowVoiceSelectorModal] = useState<boolean>(false);
  const [voiceModalInitialTab, setVoiceModalInitialTab] = useState<VoiceCategory>('basic');
  const [showVoiceCloningModal, setShowVoiceCloningModal] = useState<boolean>(false);
  const unlockedAudioRef = useRef<HTMLAudioElement | null>(null);
  const userConfirmedPaidVoiceRef = useRef<boolean>(false);
  const selectedVoiceIdRef = useRef<string>(initialVoicePref.voiceId);
  const selectedReadingStyleRef = useRef<ReadingStyleId>(initialVoicePref.readingStyle);
  useEffect(() => {
    selectedVoiceIdRef.current = selectedVoiceId;
  }, [selectedVoiceId]);
  useEffect(() => {
    selectedReadingStyleRef.current = selectedReadingStyle;
  }, [selectedReadingStyle]);
  useEffect(() => {
    fetchVoiceCatalog()
      .then((cat) => {
        const all = [...cat.basicVoices, ...cat.proVoices, ...cat.clonedVoices];
        const found = all.find((v) => v.id === selectedVoiceId) || cat.basicVoices[0] || null;
        if (found) setSelectedVoiceMeta(found);
      })
      .catch(() => {});
  }, []);

  const SPEED_STEPS = [0.75, 1, 1.25, 1.5, 2];
  const [readingSpeed, setReadingSpeed] = useState<number>(() => {
    try {
      const saved = parseFloat(localStorage.getItem('simplify_flipbook_speed') || '1');
      return SPEED_STEPS.includes(saved) ? saved : 1;
    } catch {
      return 1;
    }
  });
  const readingSpeedRef = useRef<number>(readingSpeed);
  useEffect(() => {
    readingSpeedRef.current = readingSpeed;
    setActiveSpeechRate(readingSpeed);
    try {
      localStorage.setItem('simplify_flipbook_speed', String(readingSpeed));
    } catch {}
  }, [readingSpeed]);

  const bookmarkStorageKey = `simplify_flipbook_bookmark_${doc.id || doc.title || 'doc'}`;
  const highlightsStorageKey = `simplify_flipbook_highlights_${doc.id || doc.title || 'doc'}`;

  const [bookmarkedPage, setBookmarkedPage] = useState<number | null>(() => {
    try {
      const raw = localStorage.getItem(bookmarkStorageKey);
      const parsed = raw ? parseInt(raw, 10) : NaN;
      return Number.isFinite(parsed) && parsed >= 1 ? parsed : null;
    } catch {
      return null;
    }
  });
  const [isHighlightMode, setIsHighlightMode] = useState(false);
  const isHighlightModeRef = useRef(false);
  useEffect(() => {
    isHighlightModeRef.current = isHighlightMode;
  }, [isHighlightMode]);

  const [readerBannerMsg, setReaderBannerMsg] = useState<string | null>(null);
  const readerBannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showReaderNotice = (msg: string) => {
    setReaderBannerMsg(msg);
    if (readerBannerTimerRef.current) clearTimeout(readerBannerTimerRef.current);
    readerBannerTimerRef.current = setTimeout(() => setReaderBannerMsg(null), 2600);
  };

  // Compute ONE locked primary Latin language for the whole document so Flipbook never mixes FR/EN voices
  const docPrimaryLatinLang = useMemo(
    () => detectDocumentPrimaryLatinLanguage(doc),
    [doc.id, doc.title, doc.content]
  );

  const [likesCount, setLikesCount] = useState(0);
  const [dislikesCount, setDislikesCount] = useState(0);
  const [userReaction, setUserReaction] = useState<'like' | 'dislike' | null>(null);
  const [isReacting, setIsReacting] = useState(false);

  const getOrCreateVoterKey = (): string => {
    try {
      const storageKey = 'simplify_flipbook_voter_key';
      let existing = localStorage.getItem(storageKey);
      if (existing && /^[a-zA-Z0-9_-]{8,128}$/.test(existing)) return existing;
      existing = `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
      localStorage.setItem(storageKey, existing);
      return existing;
    } catch {
      return `v_session_${Date.now().toString(36)}`;
    }
  };

  const resolveActiveFlipbookId = (): string | null => {
    try {
      const params = new URLSearchParams(window.location.search);
      const fid = params.get('flipbookId');
      return fid && /^[a-zA-Z0-9_-]{8,64}$/.test(fid) ? fid : null;
    } catch {
      return null;
    }
  };

  useEffect(() => {
    let cancelled = false;
    const targetId = resolveActiveFlipbookId() || doc.id;
    if (!targetId) return;
    const voterKey = getOrCreateVoterKey();
    fetch(`/api/flipbooks/reactions/${encodeURIComponent(targetId)}?voterKey=${encodeURIComponent(voterKey)}`)
      .then((r) => r.json())
      .then((data) => {
        if (cancelled || !data?.success) return;
        setLikesCount(Number(data.likes || 0));
        setDislikesCount(Number(data.dislikes || 0));
        setUserReaction(data.userReaction === 'like' || data.userReaction === 'dislike' ? data.userReaction : null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [doc.id]);

  const handleReaction = async (clicked: 'like' | 'dislike') => {
    if (isReacting) return;
    const nextReaction: 'like' | 'dislike' | 'none' = userReaction === clicked ? 'none' : clicked;
    const prevLikes = likesCount;
    const prevDislikes = dislikesCount;
    const prevReaction = userReaction;

    // Optimistic UI feedback
    let optLikes = prevLikes;
    let optDislikes = prevDislikes;
    if (prevReaction === 'like') optLikes = Math.max(0, optLikes - 1);
    if (prevReaction === 'dislike') optDislikes = Math.max(0, optDislikes - 1);
    if (nextReaction === 'like') optLikes += 1;
    if (nextReaction === 'dislike') optDislikes += 1;

    setLikesCount(optLikes);
    setDislikesCount(optDislikes);
    setUserReaction(nextReaction === 'none' ? null : nextReaction);
    setIsReacting(true);

    try {
      const flipbookId = resolveActiveFlipbookId();
      const voterKey = getOrCreateVoterKey();
      const resp = await fetch('/api/flipbooks/reactions/vote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          documentId: doc.id,
          flipbookId: flipbookId || undefined,
          reaction: nextReaction,
          voterKey,
        }),
      });
      const data = await resp.json();
      if (resp.ok && data?.success) {
        const finalLikes = Number(data.likes || 0);
        const finalDislikes = Number(data.dislikes || 0);
        setLikesCount(finalLikes);
        setDislikesCount(finalDislikes);
        setUserReaction(data.userReaction === 'like' || data.userReaction === 'dislike' ? data.userReaction : null);
        window.dispatchEvent(
          new CustomEvent('flipbook-reactions-updated', {
            detail: { documentId: data.documentId || doc.id, likes: finalLikes, dislikes: finalDislikes },
          })
        );
      } else {
        setLikesCount(prevLikes);
        setDislikesCount(prevDislikes);
        setUserReaction(prevReaction);
        showErrorToast(data?.error || 'Impossible d’enregistrer votre avis.');
      }
    } catch {
      setLikesCount(prevLikes);
      setDislikesCount(prevDislikes);
      setUserReaction(prevReaction);
      showErrorToast('Erreur réseau lors de l’enregistrement de votre avis.');
    } finally {
      setIsReacting(false);
    }
  };

  // Strictly block click-to-flip inside page-flip (only actual swipe/drag on a visible page flips)
  const disableClickFlipOnInstance = () => {
    try {
      const pf = bookRef.current?.pageFlip?.();
      if (pf && typeof pf.userStop === 'function' && !(pf.userStop as any).__clickBlocked) {
        // Override userStop so simple taps/clicks (!isUserMove) never turn pages,
        // while drag-swipes (isUserMove === true) and programmatic flipNext/flipPrev/flip work normally.
        const swipeOnlyUserStop = function (this: any, _pos: any, isSwipe = false) {
          if (this.isUserTouch) {
            this.isUserTouch = false;
            if (!isSwipe && this.isUserMove && this.flipController) {
              this.flipController.stopMove();
            }
          }
        };
        (swipeOnlyUserStop as any).__clickBlocked = true;
        pf.userStop = swipeOnlyUserStop;
      }
    } catch {}
  };

  useEffect(() => {
    const t1 = setTimeout(disableClickFlipOnInstance, 60);
    const t2 = setTimeout(disableClickFlipOnInstance, 350);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [dimensions.width, dimensions.height, doc.id, doc.content?.length]);

  // Block touches/clicks starting in empty space around the page so waking the screen or tapping outside never opens/flips pages
  useEffect(() => {
    const stageEl = stageRef.current;
    if (!stageEl) return;

    const isPointInsideVisiblePage = (clientX: number, clientY: number): boolean => {
      const visiblePages = stageEl.querySelectorAll('.stf__item');
      for (let i = 0; i < visiblePages.length; i++) {
        const el = visiblePages[i] as HTMLElement;
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
          continue;
        }
        const rect = el.getBoundingClientRect();
        if (
          rect.width > 10 &&
          rect.height > 10 &&
          clientX >= rect.left &&
          clientX <= rect.right &&
          clientY >= rect.top &&
          clientY <= rect.bottom
        ) {
          return true;
        }
      }
      return false;
    };

    const guardPointerStart = (ev: MouseEvent | TouchEvent) => {
      const target = ev.target as HTMLElement | null;
      if (target && target.closest('button, a, input, select, textarea')) return;
      // When Passage Highlighter mode is active, allow text selection without triggering page flip drag
      if (isHighlightModeRef.current) {
        ev.stopPropagation();
        return;
      }
      let cx = 0;
      let cy = 0;
      if ('touches' in ev && ev.touches.length > 0) {
        cx = ev.touches[0].clientX;
        cy = ev.touches[0].clientY;
      } else if ('clientX' in ev) {
        cx = ev.clientX;
        cy = ev.clientY;
      } else {
        return;
      }
      if (!isPointInsideVisiblePage(cx, cy)) {
        ev.stopPropagation();
      }
    };

    stageEl.addEventListener('mousedown', guardPointerStart, true);
    stageEl.addEventListener('touchstart', guardPointerStart, true);
    return () => {
      stageEl.removeEventListener('mousedown', guardPointerStart, true);
      stageEl.removeEventListener('touchstart', guardPointerStart, true);
    };
  }, []);

  // Load & apply persisted passage highlights on visible pages
  const loadSavedHighlights = (): Record<string, string[]> => {
    try {
      const raw = localStorage.getItem(highlightsStorageKey);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  };

  const saveHighlightsMap = (map: Record<string, string[]>) => {
    try {
      localStorage.setItem(highlightsStorageKey, JSON.stringify(map));
    } catch {}
  };

  const applySavedHighlightsOnDom = () => {
    const map = loadSavedHighlights();
    Object.keys(map).forEach((pageKey) => {
      const snippets = map[pageKey];
      if (!Array.isArray(snippets) || snippets.length === 0) return;
      const el = document.getElementById(pageKey);
      if (!el) return;
      snippets.forEach((snippet) => {
        if (!snippet || snippet.length < 2) return;
        const alreadyMarked = Array.from(el.querySelectorAll('mark.reader-user-highlight')).some(
          (m) => (m.textContent || '').trim() === snippet
        );
        if (alreadyMarked) return;
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        let node: Node | null;
        while ((node = walker.nextNode())) {
          if (node.parentElement?.closest('mark.reader-user-highlight')) continue;
          const val = node.nodeValue || '';
          const idx = val.indexOf(snippet);
          if (idx !== -1) {
            try {
              const range = document.createRange();
              range.setStart(node, idx);
              range.setEnd(node, idx + snippet.length);
              const mark = document.createElement('mark');
              mark.className = 'reader-user-highlight';
              mark.style.backgroundColor = 'rgba(250, 204, 21, 0.55)';
              mark.style.color = 'inherit';
              mark.style.borderRadius = '3px';
              mark.style.padding = '0 2px';
              mark.style.cursor = 'pointer';
              mark.title = 'Cliquer en mode surligneur pour retirer';
              range.surroundContents(mark);
              break;
            } catch {}
          }
        }
      });
    });
  };

  useEffect(() => {
    const timer = setTimeout(applySavedHighlightsOnDom, 150);
    return () => clearTimeout(timer);
  }, [currentPage, doc.id, dimensions.width]);

  // Handle highlighting selected text or removing an existing highlight when highlighter mode is active
  useEffect(() => {
    const stageEl = stageRef.current;
    if (!stageEl || !isHighlightMode) return;

    const handleHighlightSelection = () => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) return;
      const selectedText = sel.toString().trim();
      if (selectedText.length < 2) return;

      const range = sel.getRangeAt(0);
      const ancestorEl =
        range.commonAncestorContainer.nodeType === 1
          ? (range.commonAncestorContainer as HTMLElement)
          : range.commonAncestorContainer.parentElement;
      const pageContentEl = ancestorEl?.closest('.document-page-content') as HTMLElement | null;
      if (!pageContentEl || !pageContentEl.id) return;

      try {
        const mark = document.createElement('mark');
        mark.className = 'reader-user-highlight';
        mark.style.backgroundColor = 'rgba(250, 204, 21, 0.55)';
        mark.style.color = 'inherit';
        mark.style.borderRadius = '3px';
        mark.style.padding = '0 2px';
        mark.style.cursor = 'pointer';
        mark.title = 'Cliquer en mode surligneur pour retirer';
        const frag = range.extractContents();
        mark.appendChild(frag);
        range.insertNode(mark);
        sel.removeAllRanges();

        const map = loadSavedHighlights();
        const list = Array.isArray(map[pageContentEl.id]) ? map[pageContentEl.id] : [];
        if (!list.includes(selectedText)) {
          map[pageContentEl.id] = [...list, selectedText].slice(-40);
          saveHighlightsMap(map);
        }
        showReaderNotice('🖍️ Passage marqué avec succès');
      } catch {
        sel.removeAllRanges();
      }
    };

    const handleUnmarkClick = (ev: MouseEvent) => {
      const target = ev.target as HTMLElement | null;
      const mark = target?.closest('mark.reader-user-highlight') as HTMLElement | null;
      if (!mark) return;
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed) return;
      const pageContentEl = mark.closest('.document-page-content') as HTMLElement | null;
      const txt = (mark.textContent || '').trim();
      const parent = mark.parentNode;
      if (parent) {
        while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
        parent.removeChild(mark);
        parent.normalize();
      }
      if (pageContentEl?.id && txt) {
        const map = loadSavedHighlights();
        if (Array.isArray(map[pageContentEl.id])) {
          map[pageContentEl.id] = map[pageContentEl.id].filter((s) => s !== txt);
          saveHighlightsMap(map);
        }
      }
      showReaderNotice('Marquage retiré');
    };

    stageEl.addEventListener('mouseup', handleHighlightSelection);
    stageEl.addEventListener('touchend', handleHighlightSelection);
    stageEl.addEventListener('click', handleUnmarkClick);
    return () => {
      stageEl.removeEventListener('mouseup', handleHighlightSelection);
      stageEl.removeEventListener('touchend', handleHighlightSelection);
      stageEl.removeEventListener('click', handleUnmarkClick);
    };
  }, [isHighlightMode, highlightsStorageKey]);

  const handleToggleBookmark = () => {
    const displayPage = currentPage + 1;
    if (bookmarkedPage === displayPage) {
      setBookmarkedPage(null);
      try { localStorage.removeItem(bookmarkStorageKey); } catch {}
      showReaderNotice(`Marque-page retiré (page ${displayPage})`);
    } else {
      setBookmarkedPage(displayPage);
      try { localStorage.setItem(bookmarkStorageKey, String(displayPage)); } catch {}
      showReaderNotice(`🔖 Page ${displayPage} marquée pour reprendre plus tard`);
    }
  };

  const jumpDirectlyToPage = (targetIdx: number) => {
    const pf = bookRef.current?.pageFlip?.();
    const clamped = Math.max(0, Math.min(parsedPages.length - 1, targetIdx));
    if (pf) {
      if (typeof pf.turnToPage === 'function') {
        pf.turnToPage(clamped);
      } else if (typeof pf.flip === 'function') {
        pf.flip(clamped);
      }
    }
    const actualIdx =
      pf && typeof pf.getCurrentPageIndex === 'function'
        ? pf.getCurrentPageIndex()
        : clamped;
    setCurrentPage(actualIdx);
    setIsClosed(actualIdx === 0 || actualIdx >= parsedPages.length - 1);
  };

  const handleJumpToBookmark = () => {
    if (bookmarkedPage === null) return;
    const targetIdx = Math.max(0, Math.min(parsedPages.length - 1, bookmarkedPage - 1));
    jumpDirectlyToPage(targetIdx);
    showReaderNotice(`📌 Reprise directe à la page ${bookmarkedPage}`);
  };

  const handleCycleReadingSpeed = () => {
    const curIdx = SPEED_STEPS.indexOf(readingSpeed);
    const nextSpeed = SPEED_STEPS[(curIdx + 1) % SPEED_STEPS.length];
    setReadingSpeed(nextSpeed);
    showReaderNotice(`⚡ Vitesse de lecture : ${nextSpeed}x`);
  };

  const handleToggleHighlightMode = () => {
    setIsHighlightMode((prev) => {
      const next = !prev;
      showReaderNotice(
        next
          ? '🖍️ Surligneur activé : sélectionnez un texte pour le marquer'
          : 'Surligneur désactivé'
      );
      return next;
    });
  };

  const clearHighlight = () => {
    if ((window as any).CSS && (CSS as any).highlights) {
      (CSS as any).highlights.delete('tts-word');
      (CSS as any).highlights.delete('tts-sentence');
    }
    clearFallbackMark();
  };

  const clearHighlightTimer = () => {
    if (highlightIntervalRef.current !== null) {
      window.clearInterval(highlightIntervalRef.current);
      highlightIntervalRef.current = null;
    }
  };

  const clearPredecodedFlipbookAudio = () => {
    for (const entry of predecodedFlipbookAudioRef.current.values()) {
      try {
        entry.audio.pause();
        entry.audio.src = '';
        URL.revokeObjectURL(entry.url);
      } catch {}
    }
    predecodedFlipbookAudioRef.current.clear();
  };

  const stopHtmlAudioElement = () => {
    clearHighlightTimer();
    if (activeHtmlAudioRef.current) {
      try {
        activeHtmlAudioRef.current.onended = null;
        activeHtmlAudioRef.current.onerror = null;
        activeHtmlAudioRef.current.ontimeupdate = null;
        activeHtmlAudioRef.current.pause();
      } catch {}
      activeHtmlAudioRef.current = null;
    }
    if (activeHtmlAudioUrlRef.current) {
      URL.revokeObjectURL(activeHtmlAudioUrlRef.current);
      activeHtmlAudioUrlRef.current = null;
    }
  };

  const cancelSpeaking = () => {
    audioRunIdRef.current++;
    clearHighlightTimer();
    clearHighlight();
    stopHtmlAudioElement();
    stopSpeechSynthesis();
  };

  const stopAudio = () => {
    setIsAudioPlaying(false);
    isPlayingRef.current = false;
    if (audioAdvanceTimeout.current) {
      clearTimeout(audioAdvanceTimeout.current);
      audioAdvanceTimeout.current = null;
    }
    pagePrefetchMapRef.current.clear();
    clearPredecodedFlipbookAudio();
    cancelSpeaking();
  };

  const getPageText = (pageIndex: number): { text: string; blocks: StructuredSpeechBlock[]; activeEls: any[] } => {
    let text = '';
    const blocks: StructuredSpeechBlock[] = [];
    const activeEls: any[] = [];
    const extract = (idx: number) => {
        const pageContentEl = document.getElementById(`flipbook-page-content-${idx}`);
        let pageBlocks: StructuredSpeechBlock[] = [];
        if (pageContentEl) {
            pageBlocks = extractStructuredSpeechBlocksFromHtml(pageContentEl);
        }
        if (pageBlocks.length === 0) {
            pageBlocks = extractStructuredPageBlocksForTts(doc, idx);
        }

        const pageCleanText = pageBlocks
          .map((b) => (/[.!?؟]$/.test(b.text) ? b.text : `${b.text}.`))
          .join(' ')
          .trim();

        if (pageCleanText) {
            const startOff = text.length + (text ? 2 : 0);
            let localCursor = startOff;
            pageBlocks.forEach((b) => {
              blocks.push({ ...b, startOffset: localCursor });
              localCursor += b.text.length + 2;
            });
            text += (text ? '. ' : '') + pageCleanText;
            // Always record elementId so highlightWord re-resolves the live visible DOM element even after StPageFlip re-renders/flips!
            activeEls.push({
              el: pageContentEl,
              elementId: `flipbook-page-content-${idx}`,
              rawIdx: idx,
              startOffset: startOff,
              length: pageCleanText.length,
            });
        }
    };
    
    // Convert Flipbook relative page index to raw document index
    const hasCover = Boolean(doc.coverImage);
    const rawIdx1 = hasCover ? pageIndex - 1 : pageIndex;
    
    if (rawIdx1 >= 0) {
        extract(rawIdx1);
    } else if (hasCover && pageIndex === 0) {
        const coverTitle = cleanTextForTts(doc.title || '');
        const coverSub = cleanTextForTts(doc.coverSubtitle || '');
        if (coverTitle) blocks.push({ role: 'title', text: coverTitle, startOffset: 0 });
        if (coverSub) blocks.push({ role: 'subtitle', text: coverSub, startOffset: coverTitle.length + 2 });
        text = [coverTitle, coverSub].filter(Boolean).join('. ');
    }
    
    if (isDoubleView && pageIndex > 0) {
        const rawIdx2 = hasCover ? pageIndex : pageIndex + 1;
        extract(rawIdx2);
    }
    
    return { text: text.trim() ? text : '', blocks, activeEls };
  };

  const highlightWord = (
    activeEls: any[],
    charIndex: number,
    charLength?: number,
    spokenText?: string,
    wordText?: string
  ) => {
    if (!activeEls || activeEls.length === 0) return;

    let targetElInfo = activeEls.find(
      (info) => charIndex >= info.startOffset && charIndex < info.startOffset + info.length
    );
    if (!targetElInfo) {
      targetElInfo = activeEls[activeEls.length - 1] || activeEls[0];
    }
    // Always re-resolve live DOM node by ID so StPageFlip / React re-renders after auto-flip NEVER break highlighting!
    const liveEl: HTMLElement | null =
      (targetElInfo?.elementId ? document.getElementById(targetElInfo.elementId) : null) ||
      (targetElInfo?.el && targetElInfo.el.isConnected ? targetElInfo.el : null);
    if (!liveEl) return;
    targetElInfo.el = liveEl;

    // Collect all visible text nodes inside the active page element
    const textEntries: { node: Text; start: number; end: number; text: string }[] = [];
    let fullDomText = '';
    const walker = document.createTreeWalker(liveEl, NodeFilter.SHOW_TEXT);
    let currentNode: Node | null;
    while ((currentNode = walker.nextNode())) {
      const parentEl = currentNode.parentElement;
      if (parentEl && parentEl.closest('script, style, noscript')) continue;
      const val = currentNode.nodeValue || '';
      if (!val) continue;
      const start = fullDomText.length;
      fullDomText += val;
      textEntries.push({ node: currentNode as Text, start, end: fullDomText.length, text: val });
    }
    if (!fullDomText || textEntries.length === 0) return;

    const spokenLen = Math.max(1, targetElInfo.length || spokenText?.length || 1);
    const localSpokenIdx = Math.max(0, charIndex - targetElInfo.startOffset);
    const approxDomIdx = Math.min(
      fullDomText.length - 1,
      Math.max(0, Math.floor((localSpokenIdx / spokenLen) * fullDomText.length))
    );

    // Derive target word text from callback or spokenText slice
    let cleanWord = (wordText || '').trim();
    if (!cleanWord && spokenText) {
      const slice = spokenText.slice(charIndex, charIndex + (charLength || 32));
      const m = slice.match(/^[\p{L}\p{M}\p{N}'’_-]+/u);
      if (m) cleanWord = m[0];
    }
    cleanWord = cleanWord.replace(/^[^\p{L}\p{M}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, '');

    let matchStart = -1;
    let matchEnd = -1;

    if (cleanWord.length >= 1) {
      const escaped = cleanWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'giu');
      let bestDist = Infinity;
      let m: RegExpExecArray | null;
      while ((m = regex.exec(fullDomText)) !== null) {
        const idx = m.index;
        const dist = Math.abs(idx - approxDomIdx);
        if (dist < bestDist) {
          bestDist = dist;
          matchStart = idx;
          matchEnd = idx + m[0].length;
        }
      }
      // If nearest match is too far away from approximate playback position (> 40% of page), fall back to positional word
      if (bestDist > Math.max(180, fullDomText.length * 0.45)) {
        matchStart = -1;
      }
    }

    if (matchStart < 0) {
      // Fallback: highlight the word at approxDomIdx
      let s = approxDomIdx;
      while (s > 0 && /[\p{L}\p{N}'’_-]/u.test(fullDomText[s - 1])) s--;
      let e = s;
      while (e < fullDomText.length && /[\p{L}\p{N}'’_-]/u.test(fullDomText[e])) e++;
      if (e <= s) {
        const nextWord = fullDomText.slice(approxDomIdx).match(/[\p{L}\p{N}'’_-]+/u);
        if (nextWord && typeof nextWord.index === 'number') {
          s = approxDomIdx + nextWord.index;
          e = s + nextWord[0].length;
        } else {
          return;
        }
      }
      matchStart = s;
      matchEnd = e;
    }

    // Compute enclosing sentence range for clear sentence-level reading highlight
    let sentStart = matchStart;
    while (sentStart > 0 && !/[.!?\n]/.test(fullDomText[sentStart - 1])) {
      sentStart--;
    }
    while (sentStart < matchStart && /\s/.test(fullDomText[sentStart])) {
      sentStart++;
    }
    let sentEnd = matchEnd;
    while (sentEnd < fullDomText.length && !/[.!?\n]/.test(fullDomText[sentEnd])) {
      sentEnd++;
    }
    if (sentEnd < fullDomText.length && /[.!?]/.test(fullDomText[sentEnd])) {
      sentEnd++;
    }

    const resolveDomPos = (offset: number): { node: Text; offset: number } | null => {
      for (let i = 0; i < textEntries.length; i++) {
        const entry = textEntries[i];
        if (offset >= entry.start && offset <= entry.end) {
          return { node: entry.node, offset: Math.min(entry.node.length, Math.max(0, offset - entry.start)) };
        }
      }
      const last = textEntries[textEntries.length - 1];
      return last ? { node: last.node, offset: last.node.length } : null;
    };

    const wordStartPos = resolveDomPos(matchStart);
    const wordEndPos = resolveDomPos(matchEnd);
    if (!wordStartPos || !wordEndPos) return;

    try {
      const wordRange = new Range();
      wordRange.setStart(wordStartPos.node, wordStartPos.offset);
      wordRange.setEnd(wordEndPos.node, wordEndPos.offset);

      if ((window as any).CSS && (CSS as any).highlights) {
        clearFallbackMark();
        const sentStartPos = resolveDomPos(sentStart);
        const sentEndPos = resolveDomPos(sentEnd);
        if (sentStartPos && sentEndPos) {
          try {
            const sentRange = new Range();
            sentRange.setStart(sentStartPos.node, sentStartPos.offset);
            sentRange.setEnd(sentEndPos.node, sentEndPos.offset);
            (CSS as any).highlights.set('tts-sentence', new (window as any).Highlight(sentRange));
          } catch {}
        }
        (CSS as any).highlights.set('tts-word', new (window as any).Highlight(wordRange));
      } else if (wordStartPos.node === wordEndPos.node) {
        clearFallbackMark();
        const text = wordStartPos.node.nodeValue || '';
        const before = text.substring(0, wordStartPos.offset);
        const matchText = text.substring(wordStartPos.offset, wordEndPos.offset);
        const after = text.substring(wordEndPos.offset);

        const mark = document.createElement('mark');
        mark.className = 'tts-active-word';
        mark.textContent = matchText;

        const parent = wordStartPos.node.parentNode;
        if (parent) {
          if (before) parent.insertBefore(document.createTextNode(before), wordStartPos.node);
          parent.insertBefore(mark, wordStartPos.node);
          if (after) parent.insertBefore(document.createTextNode(after), wordStartPos.node);
          parent.removeChild(wordStartPos.node);
          (window as any)._ttsFallbackMark = mark;
        }
      }
    } catch {}
  };

  const clearFallbackMark = () => {
      const mark = (window as any)._ttsFallbackMark;
      if (mark && mark.parentNode) {
          const parent = mark.parentNode;
          const docFrag = document.createDocumentFragment();
          while (mark.firstChild) {
              docFrag.appendChild(mark.firstChild);
          }
          parent.replaceChild(docFrag, mark);
          parent.normalize();
          (window as any)._ttsFallbackMark = null;
      }
  };

  const AFRICAN_NATIVE_TTS_LANGS = new Set([
    'ha', 'yo', 'ak', 'wo', 'ee', 'fon', 'am', 'rw', 'rn', 'om', 'ti', 'mg', 'af',
  ]);
  const BROWSER_FALLBACK_EURO_LANGS = new Set(['fr', 'en', 'es', 'pt', 'de', 'it']);

  const splitPageTextIntoSpeechChunks = (
    fullText: string,
    blocks: StructuredSpeechBlock[],
    maxChars: number
  ): Array<{ text: string; startOffset: number; endOffset: number }> => {
    const cleanFull = fullText.trim();
    if (!cleanFull) return [];
    if (cleanFull.length <= maxChars) {
      return [{ text: cleanFull, startOffset: 0, endOffset: cleanFull.length }];
    }

    // Build ordered natural units from structured blocks or sentence splits
    const rawUnits: string[] = [];
    if (blocks.length > 0) {
      for (const b of blocks) {
        const cleanedBlock = cleanTextForTts(b.text || '');
        if (cleanedBlock) rawUnits.push(cleanedBlock);
      }
    }
    if (rawUnits.length === 0) {
      rawUnits.push(...cleanFull.split(/\n+/).map((s) => s.trim()).filter(Boolean));
    }

    // Sub-split any overly long unit on sentence/clause boundaries
    const sentenceUnits: string[] = [];
    for (const unit of rawUnits) {
      if (unit.length <= maxChars) {
        sentenceUnits.push(unit);
        continue;
      }
      const sentences = unit
        .split(/(?<=[.!?؟。…;:])\s+/)
        .map((s) => s.trim())
        .filter(Boolean);
      for (const sent of sentences) {
        if (sent.length <= maxChars) {
          sentenceUnits.push(sent);
        } else {
          // Split long run-on sentence on commas or word boundaries
          let remaining = sent;
          while (remaining.length > maxChars) {
            let cut = remaining.lastIndexOf(', ', maxChars);
            if (cut < Math.floor(maxChars * 0.45)) {
              cut = remaining.lastIndexOf(' ', maxChars);
            }
            if (cut < Math.floor(maxChars * 0.3)) {
              cut = maxChars;
            }
            sentenceUnits.push(remaining.slice(0, cut).trim());
            remaining = remaining.slice(cut).trim();
          }
          if (remaining) sentenceUnits.push(remaining);
        }
      }
    }

    // Group adjacent short units into comfortable chunks <= maxChars
    const groupedTexts: string[] = [];
    let buffer = '';
    for (const piece of sentenceUnits) {
      if (!piece) continue;
      if (!buffer) {
        buffer = piece;
      } else if (buffer.length + 1 + piece.length <= maxChars) {
        buffer = `${buffer} ${piece}`;
      } else {
        groupedTexts.push(buffer);
        buffer = piece;
      }
    }
    if (buffer) groupedTexts.push(buffer);

    // Map each chunk back to approximate character offsets inside cleanFull for smooth highlighting
    const chunks: Array<{ text: string; startOffset: number; endOffset: number }> = [];
    let cursor = 0;
    for (const chunkText of groupedTexts) {
      const probe = chunkText.slice(0, Math.min(24, chunkText.length));
      const foundIdx = cleanFull.indexOf(probe, cursor);
      const startOffset = foundIdx >= 0 ? foundIdx : Math.min(cursor, cleanFull.length);
      const endOffset = Math.min(cleanFull.length, startOffset + chunkText.length);
      chunks.push({ text: chunkText, startOffset, endOffset });
      cursor = endOffset;
    }

    return chunks.length > 0
      ? chunks
      : [{ text: cleanFull, startOffset: 0, endOffset: cleanFull.length }];
  };

  const resolveCleanTextForPageIndex = (
    pageIndex: number
  ): { text: string; blocks: StructuredSpeechBlock[]; activeEls: any[]; langCode: string } => {
    let { text, blocks, activeEls } = getPageText(pageIndex);
    if (!text || !text.trim()) {
      const hasCover = Boolean(doc.coverImage);
      const rawIdx = hasCover ? pageIndex - 1 : pageIndex;
      const fallback = rawIdx >= 0 ? extractPageTextForTts(doc, rawIdx) : '';
      text = fallback || ('Page ' + (pageIndex + 1));
    }
    text = cleanTextForTts(text);
    const langCode = detectPageReadingLanguage(text, docPrimaryLatinLang || 'fr');
    return { text, blocks, activeEls, langCode };
  };

  const buildFlipbookChunkCacheKey = (
    pageIndex: number,
    chunkIndex: number,
    chunkText: string,
    langCode: string,
    activeVoiceId: string,
    activeStyle: ReadingStyleId
  ) => `${pageIndex}:${chunkIndex}:${activeVoiceId}:${activeStyle}:${langCode}:${readingSpeedRef.current.toFixed(2)}:${chunkText.length}`;

  const getOrPrefetchFlipbookChunkAudio = (
    pageIndex: number,
    chunkIndex: number,
    chunkText: string,
    langCode: string,
    activeVoiceId: string,
    activeStyle: ReadingStyleId,
    predecodeBlob = false
  ): Promise<VoiceSynthesisResult> => {
    const speed = readingSpeedRef.current;
    const cacheKey = buildFlipbookChunkCacheKey(pageIndex, chunkIndex, chunkText, langCode, activeVoiceId, activeStyle);
    const existing = pagePrefetchMapRef.current.get(cacheKey);
    if (existing) return existing;

    const req = synthesizeWithVoice({
      voiceId: activeVoiceId,
      text: chunkText,
      langCode,
      readingStyle: activeStyle,
      speed,
      userConfirmedPaid: !activeVoiceId.startsWith('basic-') && userConfirmedPaidVoiceRef.current,
      documentId: doc.id || doc.title || 'flipbook',
      segmentIndex: pageIndex * 100 + chunkIndex,
    }).then((result) => {
      if (!result.success || !result.audioBase64) {
        pagePrefetchMapRef.current.delete(cacheKey);
      } else if (predecodeBlob && !predecodedFlipbookAudioRef.current.has(cacheKey)) {
        try {
          const url = base64ToBlobUrl(result.audioBase64, result.mimeType || 'audio/mpeg');
          const preAudio = new Audio();
          preAudio.preload = 'auto';
          preAudio.src = url;
          preAudio.load();
          predecodedFlipbookAudioRef.current.set(cacheKey, { url, audio: preAudio });
          if (predecodedFlipbookAudioRef.current.size > 6) {
            const oldestKey = predecodedFlipbookAudioRef.current.keys().next().value;
            if (oldestKey) {
              const old = predecodedFlipbookAudioRef.current.get(oldestKey);
              predecodedFlipbookAudioRef.current.delete(oldestKey);
              if (old) {
                try { URL.revokeObjectURL(old.url); } catch {}
              }
            }
          }
        } catch {}
      }
      return result;
    }).catch((err) => {
      pagePrefetchMapRef.current.delete(cacheKey);
      throw err;
    });

    pagePrefetchMapRef.current.set(cacheKey, req);
    if (pagePrefetchMapRef.current.size > 16) {
      const oldestKey = pagePrefetchMapRef.current.keys().next().value;
      if (oldestKey) pagePrefetchMapRef.current.delete(oldestKey);
    }
    return req;
  };

  const speakCurrentPage = (expectedPageIndex?: number) => {
    if (!bookRef.current || !isPlayingRef.current) return;
    const pageFlip = bookRef.current.pageFlip();
    if (!pageFlip) return;

    const runId = ++audioRunIdRef.current;
    const totalPages = pageFlip.getPageCount();
    const currentIndex =
      typeof expectedPageIndex === 'number' && expectedPageIndex >= 0 && expectedPageIndex < totalPages
        ? expectedPageIndex
        : pageFlip.getCurrentPageIndex();
    const { text, blocks, activeEls, langCode } = resolveCleanTextForPageIndex(currentIndex);

    if (!text) {
      stopAudio();
      return;
    }

    const advanceToNextPageOrStop = () => {
      if (runId !== audioRunIdRef.current || !isPlayingRef.current) return;
      clearHighlightTimer();
      clearHighlight();
      const pageCount = pageFlip.getPageCount();
      const step = (isDoubleView && currentIndex > 0) ? 2 : 1;
      const nextIdx = currentIndex + step;

      try {
        localStorage.setItem(bookmarkStorageKey, String(currentIndex + 1));
      } catch {}

      if (nextIdx < pageCount) {
        pageFlip.flip(nextIdx);
        if (audioAdvanceTimeout.current) clearTimeout(audioAdvanceTimeout.current);
        // Wait 500ms so the 450ms StPageFlip animation & React onPage update settle completely
        // BEFORE starting Page nextIdx audio + word-by-word highlighting (next page chunk 0 is already pre-decoded!).
        audioAdvanceTimeout.current = setTimeout(() => {
          if (isPlayingRef.current && runId === audioRunIdRef.current) {
            speakCurrentPage(nextIdx);
          }
        }, 500);
      } else {
        stopAudio();
      }
    };

    const activeVoiceId = selectedVoiceIdRef.current || 'basic-female-1';
    const activeStyle = selectedReadingStyleRef.current || 'audiobook';
    const basePageLang = (langCode || docPrimaryLatinLang || 'fr').toLowerCase().trim().split(/[-_]/)[0] || 'fr';
    const isNativeAfricanDoc = AFRICAN_NATIVE_TTS_LANGS.has(basePageLang);
    const maxChunkChars = isNativeAfricanDoc ? 260 : 380;
    const chunks = splitPageTextIntoSpeechChunks(text, blocks, maxChunkChars);
    const canPrefetch = activeVoiceId.startsWith('basic-') || userConfirmedPaidVoiceRef.current;
    const prefetchLookahead = isNativeAfricanDoc ? 2 : 3;

    const scheduleChunkPrefetch = (fromChunkIdx: number) => {
      if (!canPrefetch) return;
      const tasks: Array<() => Promise<unknown>> = [];
      for (let offset = 1; offset <= prefetchLookahead; offset += 1) {
        const nextChunkIdx = fromChunkIdx + offset;
        if (nextChunkIdx < chunks.length) {
          tasks.push(() =>
            getOrPrefetchFlipbookChunkAudio(
              currentIndex,
              nextChunkIdx,
              chunks[nextChunkIdx].text,
              basePageLang,
              activeVoiceId,
              activeStyle,
              true
            )
          );
        }
      }
      // When approaching the end of the page, prefetch & pre-decode the first chunk of the next page seamlessly
      if (fromChunkIdx >= chunks.length - 2) {
        const step = (isDoubleView && currentIndex > 0) ? 2 : 1;
        const nextPageIdx = currentIndex + step;
        if (nextPageIdx < totalPages) {
          const nextResolved = resolveCleanTextForPageIndex(nextPageIdx);
          if (nextResolved.text) {
            const nextLang = (nextResolved.langCode || basePageLang).toLowerCase().split(/[-_]/)[0] || 'fr';
            const nextMaxChars = AFRICAN_NATIVE_TTS_LANGS.has(nextLang) ? 260 : 380;
            const nextChunks = splitPageTextIntoSpeechChunks(
              nextResolved.text,
              nextResolved.blocks,
              nextMaxChars
            );
            if (nextChunks[0]) {
              tasks.push(() =>
                getOrPrefetchFlipbookChunkAudio(
                  nextPageIdx,
                  0,
                  nextChunks[0].text,
                  nextLang,
                  activeVoiceId,
                  activeStyle,
                  true
                )
              );
            }
          }
        }
      }

      if (isNativeAfricanDoc) {
        // Chain sequentially for ONNX African TTS so N+1 is ready BEFORE N+2 enters the serial queue
        void (async () => {
          for (const t of tasks) {
            if (runId !== audioRunIdRef.current || !isPlayingRef.current) break;
            try { await t(); } catch {}
          }
        })();
      } else {
        for (const t of tasks) {
          void t().catch(() => {});
        }
      }
    };

    void (async () => {
      for (let chunkIdx = 0; chunkIdx < chunks.length; chunkIdx += 1) {
        if (runId !== audioRunIdRef.current || !isPlayingRef.current) return;
        const chunk = chunks[chunkIdx];

        const currentReq = getOrPrefetchFlipbookChunkAudio(
          currentIndex,
          chunkIdx,
          chunk.text,
          basePageLang,
          activeVoiceId,
          activeStyle,
          false
        );
        // Only start parallel lookahead before chunk 0 resolves if we already entered via auto-advance
        if (chunkIdx > 0 || typeof expectedPageIndex === 'number') {
          scheduleChunkPrefetch(chunkIdx);
        }

        try {
          let res = await currentReq;
          if (runId !== audioRunIdRef.current || !isPlayingRef.current) return;

          if (
            (!res.success || !res.audioBase64) &&
            !res.honestNoFreeTts &&
            res.code !== 'VOICE_BASIC_LANG_UNSUPPORTED' &&
            res.code !== 'INSUFFICIENT_CREDITS' &&
            res.code !== 'CONFIRMATION_REQUIRED'
          ) {
            await new Promise((r) => setTimeout(r, 250));
            if (runId !== audioRunIdRef.current || !isPlayingRef.current) return;
            res = await synthesizeWithVoice({
              voiceId: activeVoiceId,
              text: chunk.text,
              langCode: basePageLang,
              readingStyle: activeStyle,
              speed: readingSpeedRef.current,
              useSegmentCache: false,
              userConfirmedPaid: !activeVoiceId.startsWith('basic-') && userConfirmedPaidVoiceRef.current,
              documentId: doc.id || doc.title || 'flipbook',
              segmentIndex: currentIndex * 100 + chunkIdx,
            });
            if (runId !== audioRunIdRef.current || !isPlayingRef.current) return;
          }

          if (res.success && res.audioBase64) {
            const preUnlocked = chunkIdx === 0 ? unlockedAudioRef.current : null;
            if (chunkIdx === 0) unlockedAudioRef.current = null;
            stopHtmlAudioElement();

            const cacheKey = buildFlipbookChunkCacheKey(
              currentIndex,
              chunkIdx,
              chunk.text,
              basePageLang,
              activeVoiceId,
              activeStyle
            );
            const predecoded = predecodedFlipbookAudioRef.current.get(cacheKey);
            if (predecoded) {
              predecodedFlipbookAudioRef.current.delete(cacheKey);
            }

            const url = predecoded ? predecoded.url : base64ToBlobUrl(res.audioBase64, res.mimeType || 'audio/mpeg');
            activeHtmlAudioUrlRef.current = url;
            const audio = preUnlocked || (predecoded ? predecoded.audio : new Audio());
            if (audio !== predecoded?.audio) {
              audio.preload = 'auto';
              audio.src = url;
            }
            activeHtmlAudioRef.current = audio;

            // Start prefetching upcoming chunks now that current audio is ready to play
            scheduleChunkPrefetch(chunkIdx);

            // Build character-weighted word list for crisp word-by-word highlight progression across ALL scripts (incl. African ɛ, ɔ, ɖ, ẹ, ọ, ṣ)
            const chunkWords: Array<{ offset: number; length: number; word: string; weightEnd: number }> = [];
            const wordMatchRe = /[\p{L}\p{M}\p{N}'’-]+/gu;
            let wm: RegExpExecArray | null;
            let totalWeight = 0;
            while ((wm = wordMatchRe.exec(chunk.text)) !== null) {
              totalWeight += Math.max(2, wm[0].length + 1);
              chunkWords.push({
                offset: chunk.startOffset + wm.index,
                length: wm[0].length,
                word: wm[0],
                weightEnd: totalWeight,
              });
            }

            const playedOk = await new Promise<boolean>((resolve) => {
              let settled = false;
              let lastWordIdx = -1;
              const startedAtMs = performance.now();
              const estimatedDurationSec = Math.max(
                0.8,
                chunk.text.length / (14.5 * Math.max(0.65, readingSpeedRef.current))
              );

              const syncHighlightAtCurrentTime = () => {
                if (runId !== audioRunIdRef.current || !isPlayingRef.current || settled) return;
                const dur =
                  audio.duration && Number.isFinite(audio.duration) && audio.duration > 0.1
                    ? audio.duration
                    : estimatedDurationSec;
                const elapsed = audio.currentTime > 0 ? audio.currentTime : (performance.now() - startedAtMs) / 1000;
                const progressRatio = Math.min(0.999, Math.max(0, elapsed / dur));

                if (chunkWords.length > 0 && totalWeight > 0) {
                  const targetWeight = progressRatio * totalWeight;
                  let wi = chunkWords.length - 1;
                  for (let k = 0; k < chunkWords.length; k++) {
                    if (targetWeight <= chunkWords[k].weightEnd) {
                      wi = k;
                      break;
                    }
                  }
                  if (wi !== lastWordIdx) {
                    lastWordIdx = wi;
                    const entry = chunkWords[wi];
                    highlightWord(activeEls, entry.offset, entry.length, text, entry.word);
                  }
                } else {
                  const approxCharIdx = chunk.startOffset + Math.floor(progressRatio * chunk.text.length);
                  highlightWord(activeEls, approxCharIdx, 18, text);
                }
              };

              const finish = (ok: boolean) => {
                if (settled) return;
                settled = true;
                stopHtmlAudioElement();
                resolve(ok);
              };

              audio.ontimeupdate = syncHighlightAtCurrentTime;
              audio.onended = () => finish(true);
              audio.onerror = () => finish(false);

              audio
                .play()
                .then(() => {
                  if (settled || runId !== audioRunIdRef.current || !isPlayingRef.current) return;
                  if (chunkWords.length > 0) {
                    lastWordIdx = 0;
                    highlightWord(activeEls, chunkWords[0].offset, chunkWords[0].length, text, chunkWords[0].word);
                  }
                  clearHighlightTimer();
                  highlightIntervalRef.current = window.setInterval(syncHighlightAtCurrentTime, 85);
                })
                .catch(() => finish(false));
            });

            if (runId !== audioRunIdRef.current || !isPlayingRef.current) return;
            if (!playedOk) {
              stopAudio();
              return;
            }
            continue;
          }

          if (res.code === 'CONFIRMATION_REQUIRED') {
            stopAudio();
            showReaderNotice(
              res.error || 'Confirmation requise : ouvrez « 💎 Pro » pour confirmer l’utilisation des crédits ou choisissez une voix basique gratuite.'
            );
            setVoiceModalInitialTab('professional');
            setShowVoiceSelectorModal(true);
            return;
          }

          if (
            res.honestNoFreeTts ||
            res.code === 'VOICE_BASIC_LANG_UNSUPPORTED' ||
            res.code === 'INSUFFICIENT_CREDITS' ||
            res.error
          ) {
            stopAudio();
            showReaderNotice(
              res.error || 'Voix indisponible pour cette langue. Cliquez sur « 💎 Pro » pour choisir une voix compatible.'
            );
            return;
          }
        } catch {
          // Only allow offline browser SpeechSynthesis fallback for standard European languages
          if (!BROWSER_FALLBACK_EURO_LANGS.has(basePageLang)) {
            stopAudio();
            showReaderNotice(
              `La lecture vocale (${basePageLang.toUpperCase()}) est momentanément occupée. Veuillez relancer la lecture.`
            );
            return;
          }

          const browserOk = await new Promise<boolean>((resolve) => {
            const started = speakTextSegment({
              text: chunk.text,
              langCode: basePageLang,
              preferredLatinLang: basePageLang,
              skipForeignScripts: false,
              voiceGender: activeVoiceId.includes('female') ? 'female' : 'male',
              rate: readingSpeedRef.current,
              pitch: 1.0,
              onBoundary: (charIndex, charLength, wordText) => {
                if (runId !== audioRunIdRef.current || !isPlayingRef.current) return;
                highlightWord(activeEls, chunk.startOffset + charIndex, charLength, text, wordText);
              },
              onEnd: () => resolve(true),
              onError: () => resolve(false),
            });
            if (!started) resolve(false);
          });

          if (runId !== audioRunIdRef.current || !isPlayingRef.current) return;
          if (!browserOk) {
            stopAudio();
            return;
          }
        }
      }

      advanceToNextPageOrStop();
    })();
  };

  const handleToggleAudio = () => {
    if (isAudioPlaying) {
      stopAudio();
    } else {
      // Synchronously unlock audio element inside user click gesture before async synthesis fetch
      unlockedAudioRef.current = createUnlockedAudioElement();
      setIsAudioPlaying(true);
      isPlayingRef.current = true;
      if (window.speechSynthesis && window.speechSynthesis.paused) {
        try { window.speechSynthesis.resume(); } catch {}
      }
      speakCurrentPage();
    }
  };

  useEffect(() => {
    return () => {
        cancelSpeaking();
    };
  }, []);

  // Parse pages from the active document
  const parsedPages = useMemo(() => {
    let pages: string[] = [];
    try {
      if (typeof doc.content === "string" && doc.content.trim().startsWith("[")) {
        const parsed = JSON.parse(doc.content);
        if (Array.isArray(parsed) && parsed.length > 0) {
          pages = parsed.map(p => typeof p === "string" ? p : JSON.stringify(p));
        }
      }
    } catch (e) {
      console.warn("Failed to parse document content as paginated array", e);
    }
    if (pages.length === 0) {
      pages = [doc.content];
    }
    
    // Check if we need to synthesize a cover
    if (doc.coverImage && pages.length > 0 && !pages[0].includes("data-cover")) {
       const coverMarkup = getCoverPageHtml(doc);
       const coverHtml = `<div data-cover="true" style="width:100%; height:100%;">${coverMarkup}</div>`;
       pages = [coverHtml, ...pages];
    }
    
    // Ensure even number of pages so back cover is rendered properly
    if (pages.length % 2 !== 0 && pages.length > 1) {
      pages.push("<div style=\"display:flex; height:100%; justify-content:center; align-items:center; color:#94a3b8;\">Fin du document</div>");
    }

    return pages;
  }, [doc.content, doc.coverImage, doc.title]);

  // Extract TOC (Sommaire) from PDF bookmarks, heading elements, and HTML headings
  const tocItems = useMemo(() => {
    const items: { level: number; title: string; page: number }[] = [];
    const hasCoverOffset = !!doc.coverImage && parsedPages.length > 0 && parsedPages[0].includes("data-cover");

    // 1. Imported or created PDF Bookmarks
    if (Array.isArray(doc.bookmarks) && doc.bookmarks.length > 0) {
      doc.bookmarks.forEach((bm) => {
        if (bm.title) {
          const flipPage = hasCoverOffset ? bm.pageIndex + 1 : bm.pageIndex;
          items.push({
            level: bm.level || 1,
            title: bm.title,
            page: Math.max(0, Math.min(parsedPages.length - 1, flipPage)),
          });
        }
      });
    }

    // 2. Canvas heading elements
    if (items.length === 0 && Array.isArray(doc.elements)) {
      doc.elements.forEach((el) => {
        if (el.type === 'text' && (el.headingLevel || (el.fontSize || 12) >= 16)) {
          const clean = (el.content || '').replace(/<[^>]*>/g, '').trim();
          if (clean.length >= 3 && clean.length <= 90 && !el.isTocEntry) {
            const pIdx = el.pageIndex ?? 0;
            const flipPage = hasCoverOffset ? pIdx + 1 : pIdx;
            items.push({
              level: el.headingLevel || ((el.fontSize || 16) >= 20 ? 1 : 2),
              title: clean,
              page: Math.max(0, Math.min(parsedPages.length - 1, flipPage)),
            });
          }
        }
      });
    }

    // 3. HTML headings fallback
    const headingRegex = /<(h[12])\b[^>]*>([\s\S]*?)<\/\1>/gi;
    parsedPages.forEach((pageContent, idx) => {
      if (idx === 0 || typeof pageContent !== 'string' || !/<h[12]\b/i.test(pageContent)) return;
      let match: RegExpExecArray | null;
      headingRegex.lastIndex = 0;
      while ((match = headingRegex.exec(pageContent)) !== null) {
        const tag = match[1].toLowerCase();
        const text = match[2].replace(/<[^>]+>/g, '').replace(/&nbsp;/gi, ' ').trim();
        if (text && text.length > 2 && text.length < 70) {
          const lastItem = items[items.length - 1];
          if (!lastItem || lastItem.title !== text) {
            items.push({ level: tag === 'h1' ? 1 : 2, title: text, page: idx });
          }
        }
      }
    });
    return items.filter((item, index, self) =>
      index === 0 || item.title !== self[index - 1].title
    );
  }, [parsedPages, doc.bookmarks, doc.elements, doc.coverImage]);


  const handleShare = async () => {
    try {
      const { authService } = await import('../../lib/authService');
      const token = await authService.getFreshToken();
      if (!token) {
        handleMonetizationError("Veuillez vous connecter pour partager ce flipbook.");
        return;
      }

      const payload = {
        id: doc.id,
        title: doc.title,
        content: doc.content,
        coverImage: doc.coverImage,
        elements: doc.elements
      };

      const response = await fetch('/api/flipbooks/share', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      let result: any = {};
      const rawText = await response.text();
      try {
        result = JSON.parse(rawText);
      } catch {
        result = { success: false, error: rawText || `Erreur serveur (${response.status})` };
      }
      
      if (result.success && result.id) {
        const url = new URL(window.location.origin + window.location.pathname);
        url.searchParams.set("flipbook", "true");
        url.searchParams.set("flipbookId", result.id);
        
        // If Web Share API is available, try it directly
        if (navigator.share) {
          try {
            await navigator.share({
              title: doc.title || "Document interactif",
              text: `Découvrez et lisez le document interactif : ${doc.title || "Document"}`,
              url: url.toString()
            });
            return;
          } catch (e: any) {
            if (e?.name === 'AbortError') return;
          }
        }
        
        setModalState({ isOpen: true, mode: 'share', shareUrl: url.toString() });
      } else {
        handleMonetizationError(result);
      }
    } catch (err) {
      console.error("Short link generation failed", err);
      handleMonetizationError("Erreur de connexion lors du partage du flipbook.");
    }
  };

  const handleOpenFlipbookModal = () => {
    setModalState({ isOpen: true, mode: 'open-flipbook' });
  };

  const generatePdfBlob = async (): Promise<Blob> => {
    const { jsPDF } = await import('jspdf');
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'px',
      format: [800, 1131]
    });

    const tempContainer = document.createElement('div');
    tempContainer.style.width = '800px';
    tempContainer.style.position = 'fixed';
    tempContainer.style.top = '0';
    tempContainer.style.left = '0';
    tempContainer.style.zIndex = '-99999';
    tempContainer.style.background = 'white';
    tempContainer.style.pointerEvents = 'none';
    tempContainer.style.overflow = 'hidden';
    document.body.appendChild(tempContainer);
    
    try {
      for (let idx = 0; idx < parsedPages.length; idx++) {
        if (pdfExportCancelledRef.current) {
          throw new DOMException('Export annulé', 'AbortError');
        }
        const pageContent = parsedPages[idx];
        const pageDiv = document.createElement('div');
        pageDiv.style.width = '800px';
        pageDiv.style.height = '1122px';
        pageDiv.style.position = 'relative';
        pageDiv.style.overflow = 'hidden';
        pageDiv.style.background = 'white';
        pageDiv.style.boxSizing = 'border-box';
        
        const isActualCover =
          (idx === 0 || idx === parsedPages.length - 1) &&
          (pageContent.includes('data-cover') ||
            pageContent.includes('cover-page-wrapper') ||
            pageContent.includes('light-cover') ||
            pageContent.includes('Fin du document'));
        const actualIdx = doc.coverImage ? idx - 1 : idx;

        const pageBg =
          actualIdx >= 0 && doc.pageBackgrounds && doc.pageBackgrounds[actualIdx]
            ? doc.pageBackgrounds[actualIdx]
            : doc.styleSettings?.isVisualMode
              ? doc.styleSettings?.visualBackgroundImage
              : undefined;

        if (pageBg) {
          const isBgImg =
            pageBg.startsWith('data:') ||
            pageBg.startsWith('http') ||
            pageBg.startsWith('blob:') ||
            pageBg.startsWith('/');
          if (isBgImg) {
            const bgImg = document.createElement('img');
            bgImg.src = pageBg;
            bgImg.style.position = 'absolute';
            bgImg.style.inset = '0';
            bgImg.style.width = '100%';
            bgImg.style.height = '100%';
            bgImg.style.objectFit = 'contain';
            bgImg.style.pointerEvents = 'none';
            bgImg.style.zIndex = '0';
            pageDiv.appendChild(bgImg);
          } else {
            pageDiv.style.background = pageBg;
          }
        }

        // Render custom overlay elements and signatures
        const elementsHtml = renderElementsForPDF(doc.elements, actualIdx);
        const pageSigs = (doc.signatures || []).filter(s => s.pageIndex === actualIdx);
        const sigsHtml = pageSigs.map(sig => {
          const rotation = sig.rotation || 0;
          return `<div class="signature-stamp" style="position: absolute; left: ${sig.x}%; top: ${sig.y}%; width: ${sig.width}px; height: ${sig.height}px; z-index: 20; display: flex; flex-direction: column; align-items: center; justify-content: center; pointer-events: none;">
            <img src="${sig.image}" style="max-width:100%; max-height:100%; width: auto; height: auto; object-fit: contain; transform: rotate(${rotation}deg);" />
            ${sig.ownerName ? `<div style="margin-top: -2px; font-family: 'Caveat', cursive; font-size: ${sig.ownerNameFontSize || 24}px; font-weight: ${sig.ownerNameFontWeight || 700}; color: #1e3a8a; text-align: center; line-height: 1;">${sig.ownerName}</div>` : ''}
          </div>`;
        }).join("");

        if (isActualCover) {
          pageDiv.style.display = 'flex';
          pageDiv.style.flexDirection = 'column';
          pageDiv.style.alignItems = 'center';
          pageDiv.style.justifyContent = 'center';
          const coverInner = document.createElement('div');
          coverInner.style.width = '100%';
          coverInner.style.height = '100%';
          coverInner.style.position = 'relative';
          coverInner.style.zIndex = '1';
          coverInner.innerHTML = sanitizeRichHtml(pageContent);
          pageDiv.appendChild(coverInner);
          if (elementsHtml || sigsHtml) {
            const overlayDiv = document.createElement('div');
            overlayDiv.style.position = 'absolute';
            overlayDiv.style.inset = '0';
            overlayDiv.style.pointerEvents = 'none';
            overlayDiv.style.zIndex = '30';
            overlayDiv.innerHTML = sanitizeRichHtml(`${elementsHtml}${sigsHtml}`);
            pageDiv.appendChild(overlayDiv);
          }
        } else {
          const rawPad = doc.styleSettings ? getPagePadding(doc.styleSettings, false) : {
            paddingLeft: '42px', paddingRight: '42px', paddingTop: '32px', paddingBottom: '64px'
          };
          pageDiv.style.paddingTop = rawPad.paddingTop;
          pageDiv.style.paddingBottom = rawPad.paddingBottom;
          pageDiv.style.paddingLeft = rawPad.paddingLeft;
          pageDiv.style.paddingRight = rawPad.paddingRight;
          
          const contentDiv = document.createElement('div');
          contentDiv.className = 'document-page-content text-slate-800';
          contentDiv.style.width = '100%';
          contentDiv.style.height = '100%';
          contentDiv.style.overflow = 'hidden';
          contentDiv.style.wordBreak = 'break-word';
          contentDiv.style.boxSizing = 'border-box';
          contentDiv.style.textAlign = doc.styleSettings?.alignment || 'justify';
          contentDiv.style.position = 'relative';
          contentDiv.style.zIndex = '1';
          contentDiv.style.backgroundColor = 'transparent';
          
          // Apply document inline styles so PDF matches the UI precisely
          if (doc.styleSettings) {
             const inlineStyles = getDocumentInlineStyles(doc.styleSettings);
             Object.assign(contentDiv.style, inlineStyles);
          }

          contentDiv.innerHTML = sanitizeRichHtml(pageContent);
          pageDiv.appendChild(contentDiv);

          const footerDiv = document.createElement('div');
          footerDiv.style.position = 'absolute';
          footerDiv.style.bottom = '16px';
          footerDiv.style.left = '0';
          footerDiv.style.right = '0';
          footerDiv.style.textAlign = 'center';
          footerDiv.style.color = '#94a3b8';
          footerDiv.style.fontFamily = 'monospace';
          footerDiv.style.fontSize = '13px';
          footerDiv.style.zIndex = '2';
          footerDiv.innerText = `- ${idx + 1} -`;
          pageDiv.appendChild(footerDiv);

          if (elementsHtml || sigsHtml) {
            const overlayDiv = document.createElement('div');
            overlayDiv.style.position = 'absolute';
            overlayDiv.style.inset = '0';
            overlayDiv.style.pointerEvents = 'none';
            overlayDiv.style.zIndex = '30';
            overlayDiv.innerHTML = sanitizeRichHtml(`${elementsHtml}${sigsHtml}`);
            pageDiv.appendChild(overlayDiv);
          }
        }

        tempContainer.appendChild(pageDiv);

        // Render page with color sanitization against oklab/oklch
        const canvas = await safeHtml2Canvas(pageDiv, {
          scale: 2,
          useCORS: true,
          logging: false,
          backgroundColor: '#ffffff',
          width: 800,
          height: 1122
        });

        const imgData = canvas.toDataURL('image/jpeg', 0.98);
        if (idx > 0) {
          pdf.addPage([800, 1122], 'portrait');
        }
        pdf.addImage(imgData, 'JPEG', 0, 0, 800, 1122, undefined, 'FAST');

        // Free memory immediately
        canvas.width = 0;
        canvas.height = 0;
        tempContainer.removeChild(pageDiv);
      }

      try {
        const { embedLinksAndBookmarksIntoPdfBytes } = await import('../../utils/pdfLinkManager');
        const arrayBuf = pdf.output('arraybuffer');
        if (arrayBuf) {
          const enrichedBytes = await embedLinksAndBookmarksIntoPdfBytes(new Uint8Array(arrayBuf), doc);
          return new Blob([enrichedBytes], { type: 'application/pdf' });
        }
      } catch (linkErr) {
        console.warn("Flipbook PDF link embedding fallback:", linkErr);
      }

      return pdf.output('blob');
    } finally {
      if (document.body.contains(tempContainer)) {
        document.body.removeChild(tempContainer);
      }
    }
  };

  const isCurrentUserAdmin = (): boolean => {
    const cached = authService.getCachedUser();
    return cached?.role === 'admin';
  };

  const handleDownload = async () => {
    if (isDownloading) return;
    pdfExportCancelledRef.current = false;
    setIsDownloading(true);
    try {
      const auth = await requestExportAuthorization(doc.id, 'pdf');
      if (!auth.success && !isCurrentUserAdmin()) {
        handleMonetizationError(auth);
        return;
      }
      if (pdfExportCancelledRef.current) return;
      const blob = await generatePdfBlob();
      if (pdfExportCancelledRef.current) return;
      const safeTitle = (doc.title || 'flipbook').replace(/[<>:"/\\|?*]+/g, '_').trim() || 'flipbook';
      safeDownloadBlob(blob, `${safeTitle}.pdf`);
    } catch (e: any) {
      if (e?.name === 'AbortError' || pdfExportCancelledRef.current) {
        showReaderNotice('Téléchargement annulé');
        return;
      }
      console.error("Erreur lors du téléchargement:", e);
      showErrorToast("Une erreur est survenue lors du téléchargement du PDF.");
    } finally {
      setIsDownloading(false);
    }
  };

  const handlePrint = async () => {
    if (isDownloading) return;
    setIsDownloading(true);
    try {
      const auth = await requestExportAuthorization(doc.id, 'pdf');
      if (!auth.success && !isCurrentUserAdmin()) {
        handleMonetizationError(auth);
        return;
      }
      const blob = await generatePdfBlob();
      const url = URL.createObjectURL(blob);
      const iframe = document.createElement('iframe');
      iframe.style.display = 'none';
      iframe.src = url;
      document.body.appendChild(iframe);
      iframe.onload = () => {
        iframe.contentWindow?.print();
        setTimeout(() => { document.body.removeChild(iframe); URL.revokeObjectURL(url); }, 15000);
      };
    } catch (e) {
      console.error("Erreur lors de l'impression:", e);
      showErrorToast("Une erreur est survenue lors de la préparation de l'impression.");
    } finally {
      setIsDownloading(false);
    }
  };

  const onPage = (e: any) => {
    setCurrentPage(e.data);
    setIsClosed(e.data === 0 || e.data >= parsedPages.length - 1);
  };

  const handlePrev = () => bookRef.current?.pageFlip()?.flipPrev();
  const handleNext = () => bookRef.current?.pageFlip()?.flipNext();
  
  const handleZoomIn = () => setZoom(prev => Math.min(prev + 0.25, 2.5));
  const handleZoomOut = () => setZoom(prev => Math.max(prev - 0.25, 0.5));
  
  const toggleFullscreen = () => {
    if (!window.document.fullscreenElement) {
      containerRef.current?.requestFullscreen();
    } else {
      window.document.exitFullscreen();
    }
  };

  useEffect(() => {
    const handleResize = () => setWindowWidth(window.innerWidth);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const getTranslateX = () => {
    if (!isDoubleView) return '0';
    if (currentPage === 0) return '-25%';
    if (currentPage >= parsedPages.length - 1) return '25%';
    return '0';
  };

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!window.document.fullscreenElement);
    };
    window.document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => window.document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, []);

  // ResizeObserver to calculate mathematical page dimensions based on container space (debounced to prevent full DOM remounts)
  useEffect(() => {
    if (!containerRef.current) return;
    let resizeTimer: ReturnType<typeof setTimeout> | null = null;

    const computeDimensions = (width: number, height: number) => {
      // Reserve only the ultra-slim bottom toolbar (flush at the bottom edge) so desktop pages fill almost the entire screen
      const isMobile = width < 640;
      const paddingY = isMobile ? 46 : 36;
      const paddingX = isMobile ? 8 : 12;

      const availableWidth = Math.max(240, width - paddingX);
      const availableHeight = Math.max(300, height - paddingY);

      const docW = (doc.styleSettings?.isVisualMode && doc.styleSettings.visualWidth) ? doc.styleSettings.visualWidth : 800;
      const docH = (doc.styleSettings?.isVisualMode && doc.styleSettings.visualHeight) ? doc.styleSettings.visualHeight : 1122;
      const targetRatio = docW / docH;

      let pageHeight = availableHeight;
      let pageWidth = pageHeight * targetRatio;

      const totalRequiredWidth = isMobile ? pageWidth : pageWidth * 2;

      if (totalRequiredWidth > availableWidth) {
        pageWidth = isMobile ? availableWidth : availableWidth / 2;
        pageHeight = pageWidth / targetRatio;
      }

      const nextW = Math.max(280, Math.floor(pageWidth));
      const nextH = Math.max(392, Math.floor(pageHeight));

      setDimensions(prev => {
        if (Math.abs(prev.width - nextW) < 4 && Math.abs(prev.height - nextH) < 8) {
          return prev;
        }
        return { width: nextW, height: nextH };
      });
    };

    const initialRect = containerRef.current.getBoundingClientRect();
    if (initialRect.width > 0 && initialRect.height > 0) {
      computeDimensions(initialRect.width, initialRect.height);
    }

    resizeObserverRef.current = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const { width, height } = entry.contentRect;
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        computeDimensions(width, height);
      }, 120);
    });

    resizeObserverRef.current.observe(containerRef.current);

    return () => {
      if (resizeTimer) clearTimeout(resizeTimer);
      if (resizeObserverRef.current) {
        resizeObserverRef.current.disconnect();
      }
    };
  }, []);

  return (
    <div 
      ref={containerRef}
      dir="ltr"
      className="fixed inset-0 z-[9999] bg-slate-900 flex flex-col items-center justify-between overflow-hidden font-sans"
    >
      <div className="flex-1 min-h-0 w-full flex items-center justify-center overflow-hidden px-1 pt-0.5 pb-0">
        <div 
          ref={stageRef}
          className={`relative flex items-center justify-center transition-transform duration-300 ease-out ${isHighlightMode ? 'select-text' : ''}`}
          style={{
            transform: `scale(${zoom}) translateX(${getTranslateX()})`,
            transition: 'transform 0.5s ease-out',
            userSelect: isHighlightMode ? 'text' : undefined,
          }}
        >
          {/* @ts-expect-error - react-pageflip types don't match its implementation perfectly */}
          <HTMLFlipBook 
            key={`flipbook-${dimensions.width}-${dimensions.height}`}
            width={dimensions.width} 
            height={dimensions.height} 
            size="fixed"
            minWidth={200}
            maxWidth={2200}
            minHeight={280}
            maxHeight={2600}
            maxShadowOpacity={0.3}
            showCover={true}
            mobileScrollSupport={true}
            swipeDistance={35}
            flippingTime={450}
            useMouseEvents={true}
            disableFlipByClick={false}
            showPageCorners={false}
            onInit={disableClickFlipOnInstance}
            onFlip={onPage}
            className="shadow-2xl"
            ref={bookRef}
          >
            {parsedPages.map((content, idx) => {
              const rawIdx = doc.coverImage ? idx - 1 : idx;
              const bg = (rawIdx >= 0 && doc.pageBackgrounds && doc.pageBackgrounds[rawIdx])
                ? doc.pageBackgrounds[rawIdx]
                : (doc.styleSettings?.isVisualMode ? doc.styleSettings?.visualBackgroundImage : undefined);

              const docW = (doc.styleSettings?.isVisualMode && doc.styleSettings.visualWidth) ? doc.styleSettings.visualWidth : 800;
              const docH = (doc.styleSettings?.isVisualMode && doc.styleSettings.visualHeight) ? doc.styleSettings.visualHeight : 1122;
              const isNearActive = isDownloading || Math.abs(idx - currentPage) <= 4 || idx === 0 || idx === parsedPages.length - 1;
              const hasCoverOffset = !!doc.coverImage && parsedPages.length > 0 && parsedPages[0].includes("data-cover");

              return (
                <FlipbookPage 
                  key={idx} 
                  content={content} 
                  pageNumber={idx + 1} 
                  pageIndex={rawIdx}
                  isCover={idx === 0 || idx === parsedPages.length - 1}
                  styleSettings={doc.styleSettings}
                  elements={doc.elements}
                  signatures={doc.signatures}
                  autoFit={autoFit}
                  pageScale={dimensions.width > 0 ? dimensions.width / docW : 1}
                  scaleX={dimensions.width > 0 ? dimensions.width / docW : 1}
                  scaleY={dimensions.height > 0 ? dimensions.height / docH : 1}
                  pageBackground={bg}
                  isNearActive={isNearActive}
                  onInternalLinkClick={(targetRawPageIndex) => {
                    const targetFlipIndex = hasCoverOffset ? targetRawPageIndex + 1 : targetRawPageIndex;
                    jumpDirectlyToPage(targetFlipIndex);
                  }}
                />
              );
            })}
          </HTMLFlipBook>
        </div>
      </div>
      {isDownloading && (
        <div className="absolute inset-0 z-[10000] flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="relative bg-white rounded-2xl shadow-2xl p-8 flex flex-col items-center max-w-xs w-full">
            <button
              type="button"
              onClick={() => {
                pdfExportCancelledRef.current = true;
                setIsDownloading(false);
              }}
              className="btn-compact absolute top-3 right-3 h-7 w-7 rounded-full bg-slate-100 hover:bg-rose-100 text-slate-600 hover:text-rose-700 border border-slate-200 flex items-center justify-center text-xs font-bold cursor-pointer"
              title="Annuler le téléchargement"
              aria-label="Annuler le téléchargement"
            >
              ✖
            </button>
            <div className="w-10 h-10 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mb-4"></div>
            <p className="text-slate-800 font-bold text-lg">Préparation du PDF...</p>
            <p className="text-slate-500 text-sm mt-2 text-center">Veuillez patienter quelques instants.</p>
          </div>
        </div>
      )}

      {showTOC && (
        <div className="absolute inset-0 z-[10000] flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4 sm:p-8" onClick={() => setShowTOC(false)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[80vh] flex flex-col overflow-hidden" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between p-4 border-b border-slate-100">
              <h2 className="text-xl font-bold text-slate-800">Sommaire</h2>
              <button onClick={() => setShowTOC(false)} className="p-2 text-slate-400 hover:text-slate-600 rounded-lg transition-colors">
                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
              </button>
            </div>
            <div className="p-4 overflow-y-auto flex-1">
              {tocItems.length > 0 ? (
                <div className="space-y-3">
                  {tocItems.map((item, i) => (
                    <div 
                      key={i} 
                      className="flex items-baseline cursor-pointer group"
                      onClick={() => {
                        jumpDirectlyToPage(item.page);
                        setShowTOC(false);
                      }}
                    >
                      <span className={`text-sm ${item.level === 1 ? 'font-bold text-slate-800' : item.level === 2 ? 'font-medium text-slate-600 pl-4' : 'text-slate-500 pl-8'} group-hover:text-blue-600 transition-colors`}>
                        {item.title}
                      </span>
                      <div className="flex-1 border-b border-dotted border-slate-300 mx-2 relative -top-1 opacity-50 group-hover:border-blue-300"></div>
                      <span className="text-xs font-mono text-slate-400 group-hover:text-blue-500">
                        {item.page + 1}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-slate-500 text-center py-8">Aucun titre trouvé dans le document.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {readerBannerMsg && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 z-[10010] px-4 py-2 rounded-full bg-slate-950/95 border border-slate-700 text-white text-xs font-bold shadow-xl pointer-events-none">
          {readerBannerMsg}
        </div>
      )}

      <div className="shrink-0 w-full flex items-center justify-center pt-0.5 pb-0.5 sm:pt-0.5 sm:pb-0.5 px-1 z-50">
        <FlipbookControls 
          onPrevPage={handlePrev}
          onNextPage={handleNext}
          onZoomIn={handleZoomIn}
          onZoomOut={handleZoomOut}
          onToggleFullscreen={toggleFullscreen}
          onClose={onClose}
          isFullscreen={isFullscreen}
          currentPage={currentPage + 1}
          totalPages={parsedPages.length}
          autoFit={autoFit}
          onToggleTOC={() => setShowTOC(!showTOC)}
          onShare={handleShare}
          onDownload={handleDownload}
          onDownloadHtml={handleOpenFlipbookModal}
          onPrint={handlePrint}
          onToggleAudio={handleToggleAudio}
          isAudioPlaying={isAudioPlaying}
          readingSpeed={readingSpeed}
          onCycleReadingSpeed={handleCycleReadingSpeed}
          onOpenVoiceSelector={() => {
            setVoiceModalInitialTab('basic');
            setShowVoiceSelectorModal(true);
          }}
          onOpenBasicVoices={() => {
            setVoiceModalInitialTab('basic');
            setShowVoiceSelectorModal(true);
          }}
          onOpenProVoices={() => {
            setVoiceModalInitialTab('professional');
            setShowVoiceSelectorModal(true);
          }}
          onOpenCloneVoice={() => setShowVoiceCloningModal(true)}
          activeVoiceCategory={selectedVoiceMeta?.category || 'basic'}
          activeVoiceLabel={
            selectedVoiceMeta ? selectedVoiceMeta.name.split('—')[0].trim() : 'Voix'
          }
          bookmarkedPage={bookmarkedPage}
          onToggleBookmark={handleToggleBookmark}
          onJumpToBookmark={handleJumpToBookmark}
          isHighlightMode={isHighlightMode}
          onToggleHighlightMode={handleToggleHighlightMode}
          showCreateCta={true}
          onCreateCta={() => window.location.href = "/"}
          likesCount={likesCount}
          dislikesCount={dislikesCount}
          userReaction={userReaction}
          isReacting={isReacting}
          onReact={handleReaction}
        />
      </div>

      <FlipbookActionModal
        isOpen={modalState.isOpen}
        onClose={() => setModalState(prev => ({ ...prev, isOpen: false }))}
        mode={modalState.mode}
        document={doc}
        parsedPages={parsedPages}
        shareUrl={modalState.shareUrl}
        selectedVoiceId={selectedVoiceId}
        selectedReadingStyle={selectedReadingStyle}
        readingSpeed={readingSpeed}
      />

      {/* Common Multilingual Voice Selector Modal for Simplify Flybook */}
      <VoiceSelectorModal
        isOpen={showVoiceSelectorModal}
        onClose={() => setShowVoiceSelectorModal(false)}
        initialTab={voiceModalInitialTab}
        selectedVoiceId={selectedVoiceId}
        selectedReadingStyle={selectedReadingStyle}
        activeLangCode={resolveCleanTextForPageIndex(currentPage).langCode || docPrimaryLatinLang || 'fr'}
        textLengthToSynthesize={getPageText(currentPage).text.length || 600}
        contextLabel={`Simplify Flybook — Page ${currentPage + 1}/${parsedPages.length}`}
        onOpenCloningModal={() => {
          setShowVoiceSelectorModal(false);
          setShowVoiceCloningModal(true);
        }}
        onSelectVoice={(voice, style) => {
          userConfirmedPaidVoiceRef.current = voice.category !== 'basic';
          selectedVoiceIdRef.current = voice.id;
          selectedReadingStyleRef.current = style;
          pagePrefetchMapRef.current.clear();
          setSelectedVoiceId(voice.id);
          setSelectedReadingStyle(style);
          setSelectedVoiceMeta(voice);
          saveVoicePreference(voice.id, style);
          showReaderNotice(
            `🎙️ Voix « ${voice.name.split('—')[0].trim()} » activée (${
              voice.category === 'basic' ? 'Gratuit • 0 crédit' : 'Crédits Simplify'
            })`
          );
          if (isAudioPlaying || isPlayingRef.current) {
            stopAudio();
            unlockedAudioRef.current = createUnlockedAudioElement();
            setTimeout(() => {
              setIsAudioPlaying(true);
              isPlayingRef.current = true;
              speakCurrentPage();
            }, 60);
          }
        }}
      />

      {/* Personal Voice Cloning Modal ("Cloner ma voix") inside Simplify Flybook */}
      <VoiceCloningModal
        isOpen={showVoiceCloningModal}
        onClose={() => setShowVoiceCloningModal(false)}
        defaultLangCode={resolveCleanTextForPageIndex(currentPage).langCode || docPrimaryLatinLang || 'fr'}
        onVoiceCloned={(newVoice) => {
          userConfirmedPaidVoiceRef.current = true;
          selectedVoiceIdRef.current = newVoice.id;
          pagePrefetchMapRef.current.clear();
          setSelectedVoiceId(newVoice.id);
          setSelectedVoiceMeta(newVoice);
          saveVoicePreference(newVoice.id, selectedReadingStyleRef.current);
          showReaderNotice(`🎙️ Votre voix clonée « ${newVoice.name} » est prête et activée !`);
          if (isAudioPlaying || isPlayingRef.current) {
            stopAudio();
            unlockedAudioRef.current = createUnlockedAudioElement();
            setTimeout(() => {
              setIsAudioPlaying(true);
              isPlayingRef.current = true;
              speakCurrentPage();
            }, 60);
          }
        }}
      />
    </div>
  );
};
