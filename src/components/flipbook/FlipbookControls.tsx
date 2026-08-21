import React from 'react';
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
  showCreateCta?: boolean;
  onCreateCta?: () => void;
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
  showCreateCta,
  onCreateCta
}) => {
  return (
    <div className="absolute bottom-6 left-1/2 -translate-x-1/2 w-[95%] max-w-max overflow-x-auto hide-scrollbar bg-slate-900/90 backdrop-blur-md border border-slate-700/50 p-2 rounded-2xl flex items-center space-x-1 sm:space-x-2 shadow-2xl z-50">
      <div className="flex items-center justify-center px-4 min-w-[80px] border-r border-slate-700/50">
        <span className="text-slate-300 text-xs font-bold tracking-widest font-mono">
          {currentPage} / {totalPages}
        </span>
      </div>
      
      <div className="flex items-center space-x-1 px-2">
        <button 
          onClick={onPrevPage} 
          className="p-2 text-slate-300 hover:text-white hover:bg-slate-700 rounded-xl transition-colors cursor-pointer active:scale-95"
          title="Page précédente"
        >
          <ChevronLeft size={20} />
        </button>
        <button 
          onClick={onNextPage} 
          className="p-2 text-slate-300 hover:text-white hover:bg-slate-700 rounded-xl transition-colors cursor-pointer active:scale-95"
          title="Page suivante"
        >
          <ChevronRight size={20} />
        </button>
      </div>

      <div className="w-px h-6 bg-slate-700/50 mx-1"></div>
      
      <div className="flex items-center space-x-1 px-2">
        {onToggleAudio && (
          <button 
            onClick={onToggleAudio} 
            className={`p-2 rounded-xl transition-colors cursor-pointer active:scale-95 ${isAudioPlaying ? 'text-blue-400 bg-slate-800' : 'text-slate-300 hover:text-white hover:bg-slate-700'}`}
            title={isAudioPlaying ? "Arrêter la lecture audio" : "Écouter en audio"}
          >
            {isAudioPlaying ? <Square size={18} fill="currentColor" /> : <Volume2 size={18} />}
          </button>
        )}
        <button 
          onClick={onToggleTOC} 
          className="p-2 text-slate-300 hover:text-white hover:bg-slate-700 rounded-xl transition-colors cursor-pointer active:scale-95"
          title="Sommaire"
        >
          <List size={18} />
        </button>
      </div>
      <div className="w-px h-6 bg-slate-700/50 mx-1"></div>
      <div className="flex items-center space-x-1 px-2">
        <button 
          onClick={onZoomOut} 
          className="p-2 text-slate-300 hover:text-white hover:bg-slate-700 rounded-xl transition-colors cursor-pointer active:scale-95"
          title="Dézoomer"
        >
          <ZoomOut size={18} />
        </button>
        <button 
          onClick={onZoomIn} 
          className="p-2 text-slate-300 hover:text-white hover:bg-slate-700 rounded-xl transition-colors cursor-pointer active:scale-95"
          title="Zoomer"
        >
          <ZoomIn size={18} />
        </button>
      </div>

      <div className="w-px h-6 bg-slate-700/50 mx-1"></div>
      
      <div className="flex items-center space-x-1 px-2">
        <button 
          onClick={onToggleFullscreen} 
          className="p-2 text-slate-300 hover:text-white hover:bg-slate-700 rounded-xl transition-colors cursor-pointer active:scale-95"
          title={isFullscreen ? "Quitter le plein écran" : "Plein écran"}
        >
          {isFullscreen ? <Minimize size={18} /> : <Maximize size={18} />}
        </button>
      </div>

      <div className="w-px h-6 bg-slate-700/50 mx-1"></div>

      <div className="flex items-center space-x-1 px-2">
        <button 
          onClick={onDownloadHtml} 
          className="p-2 text-slate-300 hover:text-white hover:bg-slate-700 rounded-xl transition-colors cursor-pointer active:scale-95"
          title="Ouvrir ou exporter le Flipbook (Navigateurs, WPS Office...)"
        >
          <BookOpen size={18} />
        </button>
        <button 
          onClick={onPrint} 
          className="p-2 text-slate-300 hover:text-white hover:bg-slate-700 rounded-xl transition-colors cursor-pointer active:scale-95"
          title="Imprimer"
        >
          <Printer size={18} />
        </button>
        <button 
          onClick={onDownload} 
          className="p-2 text-slate-300 hover:text-white hover:bg-slate-700 rounded-xl transition-colors cursor-pointer active:scale-95"
          title="Télécharger le PDF"
        >
          <Download size={18} />
        </button>
        <button 
          onClick={onShare} 
          className="p-2 text-slate-300 hover:text-white hover:bg-slate-700 rounded-xl transition-colors cursor-pointer active:scale-95"
          title="Partager le lien (Applications installées, WhatsApp, Email...)"
        >
          <Share2 size={18} />
        </button>
      </div>
      <div className="w-px h-6 bg-slate-700/50 mx-1"></div>
      <div className="flex items-center pl-2 pr-1 space-x-2">
        <button 
          onClick={onClose} 
          className="p-2 text-slate-300 hover:text-white hover:bg-slate-700 rounded-xl transition-colors cursor-pointer active:scale-95"
          title="Fermer le Flipbook"
        >
          <X size={20} />
        </button>
        
        {showCreateCta && (
          <button 
            onClick={onCreateCta}
            className="flex bg-blue-600 hover:bg-blue-700 text-white font-bold py-1.5 px-3 sm:px-4 rounded-xl shadow-lg transition-transform hover:scale-105 items-center gap-1.5 sm:gap-2 text-xs sm:text-sm border border-blue-500/50 cursor-pointer active:scale-95 whitespace-nowrap"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-3 h-3 sm:w-4 sm:h-4"><path d="M5 12h14"/><path d="M12 5v14"/></svg>
            <span className="hidden min-[400px]:inline">Créer ton flipbook</span>
            <span className="inline min-[400px]:hidden">Créer</span>
          </button>
        )}
      </div>
    </div>
  );
};
