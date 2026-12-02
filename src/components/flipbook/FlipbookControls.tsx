import React, { useRef } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, ZoomIn, ZoomOut, Maximize, Minimize, X, AlignJustify } from 'lucide-react';

import { List, Share2, Download, Printer, Volume2, Square } from 'lucide-react';

interface FlipbookControlsProps {
  onPrevPage: () => void;
  onNextPage: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onToggleFullscreen: () => void;
  onClose: () => void;
  isFullscreen: boolean;
  currentPage: number;
  totalPages: number;
  autoFit: boolean;
  onToggleTOC: () => void;
  onShare: () => void;
  onDownload: () => void;
  onPrint: () => void;
  onDownloadHtml: () => void;
  onToggleAudio?: () => void;
  isAudioPlaying?: boolean;
  readingSpeed?: number;
  onCycleReadingSpeed?: () => void;
  onOpenVoiceSelector?: () => void;
  onOpenBasicVoices?: () => void;
  onOpenProVoices?: () => void;
  onOpenCloneVoice?: () => void;
  activeVoiceCategory?: 'basic' | 'professional' | 'cloned';
  activeVoiceLabel?: string;
  bookmarkedPage?: number | null;
  onToggleBookmark?: () => void;
  onJumpToBookmark?: () => void;
  isHighlightMode?: boolean;
  onToggleHighlightMode?: () => void;
  showCreateCta?: boolean;
  onCreateCta?: () => void;
  likesCount?: number;
  dislikesCount?: number;
  userReaction?: 'like' | 'dislike' | null;
  isReacting?: boolean;
  onReact?: (reaction: 'like' | 'dislike') => void;
}

export const FlipbookControls: React.FC<FlipbookControlsProps> = ({
  onPrevPage, 
  onNextPage, 
  onZoomIn, 
  onZoomOut, 
  onToggleFullscreen, 
  onClose, 
  isFullscreen, 
  currentPage, 
  totalPages,
  onToggleTOC,
  onShare,
  onDownload,
  onPrint,
  onDownloadHtml,
  onToggleAudio,
  isAudioPlaying,
  readingSpeed = 1,
  onCycleReadingSpeed,
  onOpenVoiceSelector,
  onOpenBasicVoices,
  onOpenProVoices,
  onOpenCloneVoice,
  activeVoiceCategory,
  activeVoiceLabel,
  bookmarkedPage = null,
  onToggleBookmark,
  onJumpToBookmark,
  isHighlightMode = false,
  onToggleHighlightMode,
  showCreateCta,
  onCreateCta,
  likesCount = 0,
  dislikesCount = 0,
  userReaction = null,
  isReacting = false,
  onReact
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const isCurrentBookmarked = bookmarkedPage !== null && bookmarkedPage === currentPage;

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (containerRef.current) {
      const delta = Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      containerRef.current.scrollLeft += delta;
    }
  };

  return (
    <div 
      ref={containerRef}
      dir="ltr"
      onWheel={handleWheel}
      className="flipbook-slim-dock relative max-w-[98vw] sm:max-w-[96vw] overflow-x-auto scrollbar-none bg-[#f0f6ff]/95 backdrop-blur-md border border-blue-200/80 px-1.5 py-0.5 rounded-lg flex items-center gap-0.5 sm:gap-1 shadow-md z-50 select-none"
    >
      <div className="flex items-center justify-center px-1.5 min-w-[48px] border-r border-blue-200 shrink-0">
        <span className="text-black text-[10px] font-bold tracking-wider font-mono whitespace-nowrap">
          {currentPage} / {totalPages}
        </span>
      </div>
      
      <div className="flex items-center gap-0.5 px-0.5 shrink-0">
        <button 
          onClick={onPrevPage} 
          className="btn-compact h-6 w-6 sm:h-[22px] sm:w-[22px] flex items-center justify-center text-black bg-white hover:bg-black hover:text-white border border-black rounded-xs transition-colors cursor-pointer active:scale-95 shadow-xs"
          title="Page précédente"
        >
          <ChevronLeft size={13} />
        </button>
        <button 
          onClick={onNextPage} 
          className="btn-compact h-6 w-6 sm:h-[22px] sm:w-[22px] flex items-center justify-center text-black bg-white hover:bg-black hover:text-white border border-black rounded-xs transition-colors cursor-pointer active:scale-95 shadow-xs"
          title="Page suivante"
        >
          <ChevronRight size={13} />
        </button>
      </div>

      <div className="w-px h-3.5 bg-blue-200 mx-0.5 shrink-0"></div>
      
      <div className="flex items-center gap-0.5 px-0.5 shrink-0">
        {onToggleAudio && (
          <button 
            onClick={onToggleAudio} 
            className={`btn-compact h-6 w-6 sm:h-[22px] sm:w-[22px] flex items-center justify-center rounded-xs transition-colors cursor-pointer active:scale-95 border border-black shadow-xs shrink-0 ${isAudioPlaying ? 'text-white bg-black' : 'text-black bg-white hover:bg-black hover:text-white'}`}
            title={isAudioPlaying ? "Arrêter la lecture audio" : "Écouter en audio"}
          >
            {isAudioPlaying ? <Square size={11} fill="currentColor" /> : <Volume2 size={12} />}
          </button>
        )}
        {(onOpenBasicVoices || onOpenVoiceSelector) && (
          <button
            type="button"
            onClick={onOpenBasicVoices || onOpenVoiceSelector}
            className={`btn-compact h-6 sm:h-[22px] px-1.5 flex items-center justify-center gap-0.5 rounded-xs transition-colors cursor-pointer active:scale-95 border text-[10px] font-extrabold shadow-xs shrink-0 whitespace-nowrap ${
              !activeVoiceCategory || activeVoiceCategory === 'basic'
                ? 'border-emerald-600 bg-emerald-50 text-emerald-950 hover:bg-emerald-600 hover:text-white'
                : 'border-slate-400 bg-white text-slate-800 hover:bg-slate-800 hover:text-white'
            }`}
            title={
              activeVoiceLabel
                ? `Voix basiques gratuites (Active : ${activeVoiceLabel})`
                : 'Voir les 5 voix basiques gratuites (0 crédit)'
            }
          >
            <span>🆓</span>
            <span>Basiques (5)</span>
          </button>
        )}
        {(onOpenProVoices || onOpenVoiceSelector) && (
          <button
            type="button"
            onClick={onOpenProVoices || onOpenVoiceSelector}
            className={`btn-compact h-6 sm:h-[22px] px-1.5 flex items-center justify-center gap-0.5 rounded-xs transition-colors cursor-pointer active:scale-95 border text-[10px] font-extrabold shadow-xs shrink-0 whitespace-nowrap ${
              activeVoiceCategory === 'professional'
                ? 'border-indigo-700 bg-indigo-600 text-white'
                : 'border-indigo-600 bg-indigo-50 text-indigo-950 hover:bg-indigo-600 hover:text-white'
            }`}
            title="Voir les voix professionnelles multilingues (Haoussa, Yoruba, FR, EN, AR...)"
          >
            <span>💎</span>
            <span>Pro</span>
          </button>
        )}
        {onOpenCloneVoice && (
          <button
            type="button"
            onClick={onOpenCloneVoice}
            className={`btn-compact h-6 sm:h-[22px] px-1.5 flex items-center justify-center gap-0.5 rounded-xs transition-colors cursor-pointer active:scale-95 border text-[10px] font-extrabold shadow-xs shrink-0 whitespace-nowrap ${
              activeVoiceCategory === 'cloned'
                ? 'border-purple-700 bg-purple-600 text-white'
                : 'border-purple-600 bg-purple-50 text-purple-950 hover:bg-purple-600 hover:text-white'
            }`}
            title="Cloner ma propre voix directement"
          >
            <span>🎙️</span>
            <span>Cloner</span>
          </button>
        )}
        {onCycleReadingSpeed && (
          <button
            type="button"
            onClick={onCycleReadingSpeed}
            className="btn-compact h-6 sm:h-[22px] px-1 flex items-center justify-center gap-0.5 rounded-xs transition-colors cursor-pointer active:scale-95 border border-black bg-white text-black hover:bg-black hover:text-white text-[10px] font-extrabold font-mono shadow-xs shrink-0"
            title="Changer la vitesse de lecture (0.75x à 2x)"
          >
            <span>⚡</span>
            <span>{readingSpeed}x</span>
          </button>
        )}
        {onToggleBookmark && (
          <button
            type="button"
            onClick={onToggleBookmark}
            aria-pressed={isCurrentBookmarked}
            className={`btn-compact h-6 sm:h-[22px] px-1 flex items-center justify-center gap-0.5 rounded-xs transition-colors cursor-pointer active:scale-95 border shadow-xs text-[10px] font-bold shrink-0 ${
              isCurrentBookmarked
                ? 'bg-amber-500 text-white border-amber-600'
                : 'bg-white text-black border-black hover:bg-amber-50'
            }`}
            title={isCurrentBookmarked ? "Retirer le marque-page de cette page" : "Marquer cette page (reprendre plus tard)"}
          >
            <span className="text-[11px] leading-none">🔖</span>
          </button>
        )}
        {bookmarkedPage !== null && !isCurrentBookmarked && onJumpToBookmark && (
          <button
            type="button"
            onClick={onJumpToBookmark}
            className="btn-compact h-6 sm:h-[22px] px-1.5 flex items-center justify-center gap-0.5 rounded-xs transition-colors cursor-pointer active:scale-95 border border-amber-500 bg-amber-50 text-amber-900 hover:bg-amber-100 text-[10px] font-extrabold shadow-xs shrink-0 whitespace-nowrap"
            title={`Aller à la page marquée (${bookmarkedPage})`}
          >
            <span>📌</span>
            <span>p.{bookmarkedPage}</span>
          </button>
        )}
        {onToggleHighlightMode && (
          <button
            type="button"
            onClick={onToggleHighlightMode}
            aria-pressed={isHighlightMode}
            className={`btn-compact h-6 w-6 sm:h-[22px] sm:w-[22px] flex items-center justify-center rounded-xs transition-colors cursor-pointer active:scale-95 border shadow-xs text-[11px] shrink-0 ${
              isHighlightMode
                ? 'bg-yellow-400 text-slate-950 border-yellow-600'
                : 'bg-white text-black border-black hover:bg-yellow-50'
            }`}
            title={isHighlightMode ? "Désactiver le surligneur" : "Activer le surligneur de texte"}
          >
            <span>🖍️</span>
          </button>
        )}
        <button 
          onClick={onToggleTOC} 
          className="btn-compact h-6 w-6 sm:h-[22px] sm:w-[22px] flex items-center justify-center text-black bg-white hover:bg-black hover:text-white border border-black rounded-xs transition-colors cursor-pointer active:scale-95 shadow-xs shrink-0"
          title="Sommaire"
        >
          <List size={12} />
        </button>
      </div>

      {onReact && (
        <>
          <div className="w-px h-3.5 bg-blue-200 mx-0.5 shrink-0"></div>
          <div className="flex items-center gap-0.5 px-0.5 shrink-0">
            <button
              type="button"
              disabled={isReacting}
              onClick={() => onReact('like')}
              aria-pressed={userReaction === 'like'}
              className={`btn-compact h-6 sm:h-[22px] px-1.5 flex items-center justify-center gap-0.5 rounded-xs transition-colors cursor-pointer active:scale-95 border shadow-xs text-[10px] font-bold shrink-0 ${
                userReaction === 'like'
                  ? 'bg-emerald-600 text-white border-emerald-700'
                  : 'bg-white text-black border-black hover:bg-emerald-50'
              }`}
              title="J'aime ce document"
            >
              <span className="text-[11px] leading-none">👍</span>
              <span className="font-mono">{likesCount}</span>
            </button>
            <button
              type="button"
              disabled={isReacting}
              onClick={() => onReact('dislike')}
              aria-pressed={userReaction === 'dislike'}
              className={`btn-compact h-6 sm:h-[22px] px-1.5 flex items-center justify-center gap-0.5 rounded-xs transition-colors cursor-pointer active:scale-95 border shadow-xs text-[10px] font-bold shrink-0 ${
                userReaction === 'dislike'
                  ? 'bg-rose-600 text-white border-rose-700'
                  : 'bg-white text-black border-black hover:bg-rose-50'
              }`}
              title="Je n'aime pas ce document"
            >
              <span className="text-[11px] leading-none">👎</span>
              <span className="font-mono">{dislikesCount}</span>
            </button>
          </div>
        </>
      )}

      <div className="w-px h-3.5 bg-blue-200 mx-0.5 shrink-0"></div>
      <div className="flex items-center gap-0.5 px-0.5 shrink-0">
        <button 
          onClick={onZoomOut} 
          className="btn-compact h-6 w-6 sm:h-[22px] sm:w-[22px] flex items-center justify-center text-black bg-white hover:bg-black hover:text-white border border-black rounded-xs transition-colors cursor-pointer active:scale-95 shadow-xs"
          title="Dézoomer"
        >
          <ZoomOut size={12} />
        </button>
        <button 
          onClick={onZoomIn} 
          className="btn-compact h-6 w-6 sm:h-[22px] sm:w-[22px] flex items-center justify-center text-black bg-white hover:bg-black hover:text-white border border-black rounded-xs transition-colors cursor-pointer active:scale-95 shadow-xs"
          title="Zoomer"
        >
          <ZoomIn size={12} />
        </button>
      </div>

      <div className="w-px h-3.5 bg-blue-200 mx-0.5 shrink-0"></div>
      
      <div className="flex items-center gap-0.5 px-0.5 shrink-0">
        <button 
          onClick={onToggleFullscreen} 
          className="btn-compact h-6 w-6 sm:h-[22px] sm:w-[22px] flex items-center justify-center text-black bg-white hover:bg-black hover:text-white border border-black rounded-xs transition-colors cursor-pointer active:scale-95 shadow-xs"
          title={isFullscreen ? "Quitter le plein écran" : "Plein écran"}
        >
          {isFullscreen ? <Minimize size={12} /> : <Maximize size={12} />}
        </button>
      </div>

      <div className="w-px h-3.5 bg-blue-200 mx-0.5 shrink-0"></div>

      <div className="flex items-center gap-0.5 px-0.5 shrink-0">
        <button 
          onClick={onDownloadHtml} 
          className="btn-compact h-6 w-6 sm:h-[22px] sm:w-[22px] flex items-center justify-center text-black bg-white hover:bg-black hover:text-white border border-black rounded-xs transition-colors cursor-pointer active:scale-95 shadow-xs"
          title="Ouvrir ou exporter le Flipbook (Navigateurs, WPS Office...)"
        >
          <BookOpen size={12} />
        </button>
        <button 
          onClick={onPrint} 
          className="btn-compact h-6 w-6 sm:h-[22px] sm:w-[22px] flex items-center justify-center text-black bg-white hover:bg-black hover:text-white border border-black rounded-xs transition-colors cursor-pointer active:scale-95 shadow-xs"
          title="Imprimer"
        >
          <Printer size={12} />
        </button>
        <button 
          onClick={onDownload} 
          className="btn-compact h-6 w-6 sm:h-[22px] sm:w-[22px] flex items-center justify-center text-black bg-white hover:bg-black hover:text-white border border-black rounded-xs transition-colors cursor-pointer active:scale-95 shadow-xs"
          title="Télécharger le PDF"
        >
          <Download size={12} />
        </button>
        <button 
          onClick={onShare} 
          className="btn-compact h-6 w-6 sm:h-[22px] sm:w-[22px] flex items-center justify-center text-black bg-white hover:bg-black hover:text-white border border-black rounded-xs transition-colors cursor-pointer active:scale-95 shadow-xs"
          title="Partager le lien (Applications installées, WhatsApp, Email...)"
        >
          <Share2 size={12} />
        </button>
      </div>
      <div className="w-px h-3.5 bg-blue-200 mx-0.5 shrink-0"></div>
      <div className="flex items-center pl-0.5 pr-0.5 gap-0.5 shrink-0">
        <button 
          onClick={onClose} 
          className="btn-compact h-6 w-6 sm:h-[22px] sm:w-[22px] flex items-center justify-center text-black bg-white hover:bg-black hover:text-white border border-black rounded-xs transition-colors cursor-pointer active:scale-95 shadow-xs"
          title="Fermer le Flipbook"
        >
          <X size={13} />
        </button>
        
        {showCreateCta && (
          <button 
            onClick={onCreateCta}
            className="btn-compact h-6 sm:h-[22px] px-2 text-[10px] font-bold bg-white text-black hover:bg-black hover:text-white border border-black rounded-xs cursor-pointer shadow-xs flex items-center gap-1"
          >
            <span>Créer</span>
          </button>
        )}
      </div>
    </div>
  );
};
