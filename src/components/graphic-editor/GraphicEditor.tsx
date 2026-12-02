import { handleMonetizationError } from '../../utils/errorHandler';
import React, { useState, useRef, useEffect } from 'react';
import { SmartDocument, DocumentElement } from '../../types';
import GraphicElement from './GraphicElement';
import GraphicProperties from './GraphicProperties';
import {
  ZoomIn, ZoomOut, Loader2, Download, Maximize, Undo, Redo, Sparkles,
  Grid, Palette, FileDown, Check, ChevronDown, RefreshCw,
  Edit3, Type, Square, X, Image as ImageIcon, BookOpen
} from 'lucide-react';
import { FlipbookViewer } from '../flipbook/FlipbookViewer';
import { showErrorToast } from '../ErrorToast';
import { safeHtml2Canvas, safeSavePdf, safeDownloadBlob } from '../../utils/pdfSanitizer';
import { requestExportAuthorization } from '../../utils/exportEngine';

interface GraphicEditorProps {
  leftControls?: React.ReactNode;
  rightControls?: React.ReactNode;
  document: SmartDocument;
  onChangeDocument: (doc: SmartDocument) => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
}

export default function GraphicEditor({
  document,
  onChangeDocument,
  isFullscreen,
  onToggleFullscreen,
  leftControls,
  rightControls,
}: GraphicEditorProps) {
  const [zoom, setZoom] = useState(0.65);
  const [history, setHistory] = useState<DocumentElement[][]>([document.elements || []]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [showGrid, setShowGrid] = useState(false);
  const [showFlipbook, setShowFlipbook] = useState(false);

  // Dedicated Text Modifier Modal state
  const [editingTextElement, setEditingTextElement] = useState<DocumentElement | null>(null);
  const [modalTextValue, setModalTextValue] = useState('');
  const [modalFontSize, setModalFontSize] = useState(16);
  const [modalTextColor, setModalTextColor] = useState('#000000');
  const imageUploadRef = useRef<HTMLInputElement>(null);

  const canvasRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const width = document.styleSettings?.visualWidth || 1080;
  const height = document.styleSettings?.visualHeight || 1080;
  const background = document.styleSettings?.visualBackgroundColor || '#ffffff';

  const [activePageIndex, setActivePageIndex] = useState<number>(0);

  let pagesList: any[] = [];
  try {
     const parsed = JSON.parse(document.content || "[]");
     if (Array.isArray(parsed)) {
       pagesList = parsed.map(p => {
         if (typeof p === 'object' && p !== null) {
           return {
             ...p,
             bgUrl: p.bgUrl || p.imageUrl || p.background || background,
             width: p.width || width,
             height: p.height || height,
           };
         }
         if (typeof p === 'string') {
           if (p.startsWith('data:image') || p.startsWith('http') || p.startsWith('/') || p.startsWith('blob:')) {
             return { bgUrl: p, width, height };
           }
           try {
             const inner = JSON.parse(p);
             if (typeof inner === 'object' && inner !== null) {
               return {
                 ...inner,
                 bgUrl: inner.bgUrl || inner.imageUrl || inner.background || background,
                 width: inner.width || width,
                 height: inner.height || height,
               };
             }
           } catch {
             return { bgUrl: background, width, height };
           }
         }
         return { bgUrl: background, width, height };
       });
     }
  } catch (e) {
     pagesList = [];
  }
  
  if (pagesList.length === 0) {
      pagesList = [{ bgUrl: background, width: width, height: height }];
  }

  const handleFitToScreen = () => {
    if (containerRef.current) {
      const firstPage = pagesList[0] || { width, height };
      const pW = firstPage.width || width;
      const pH = firstPage.height || height;
      const containerWidth = containerRef.current.clientWidth - 48;
      const containerHeight = containerRef.current.clientHeight - 48;
      if (containerWidth > 0 && containerHeight > 0) {
        const scaleW = containerWidth / pW;
        const scaleH = containerHeight / pH;
        const autoZoom = Math.min(scaleW, scaleH, 0.95);
        setZoom(Math.max(0.15, Math.round(autoZoom * 100) / 100));
      }
    }
  };

  // Responsive default zoom on load
  useEffect(() => {
    const timer = setTimeout(() => {
      handleFitToScreen();
    }, 120);
    return () => clearTimeout(timer);
  }, [width, height, document.id]);

  const commitChanges = (newElements: DocumentElement[]) => {
    const newHistory = history.slice(0, historyIndex + 1);
    newHistory.push(newElements);
    setHistory(newHistory);
    setHistoryIndex(newHistory.length - 1);
    onChangeDocument({ ...document, elements: newElements });
  };

  const handleUndo = () => {
    if (historyIndex > 0) {
      const newIndex = historyIndex - 1;
      setHistoryIndex(newIndex);
      onChangeDocument({
        ...document,
        elements: history[newIndex],
      });
      setSelectedId(null);
    }
  };

  const handleRedo = () => {
    if (historyIndex < history.length - 1) {
      const newIndex = historyIndex + 1;
      setHistoryIndex(newIndex);
      onChangeDocument({
        ...document,
        elements: history[newIndex],
      });
      setSelectedId(null);
    }
  };

  // Handle adding a new element
  const handleAddElement = (elPartial: Partial<DocumentElement>) => {
    const newEl: DocumentElement = {
      id: 'el_' + Math.random().toString(36).substr(2, 9),
      type: 'text',
      content: '',
      pageIndex: elPartial.pageIndex !== undefined ? elPartial.pageIndex : activePageIndex,
      x: 60,
      y: 60,
      width: 200,
      height: 100,
      zIndex: (document.elements?.length || 0) + 1,
      ...elPartial,
    } as DocumentElement;

    commitChanges([...(document.elements || []), newEl]);
    setSelectedId(newEl.id);
  };

  // Handle updating an element
  const handleUpdateElement = (id: string, changes: Partial<DocumentElement>) => {
    const newElements = (document.elements || []).map((el) =>
      el.id === id ? { ...el, ...changes } : el
    );
    commitChanges(newElements);
  };

  // Duplicate an element
  const handleDuplicateElement = (el: DocumentElement) => {
    const newEl: DocumentElement = {
      ...el,
      id: 'el_' + Math.random().toString(36).substr(2, 9),
      x: el.x + 30,
      y: el.y + 30,
      zIndex: (document.elements?.length || 0) + 1,
    };
    commitChanges([...(document.elements || []), newEl]);
    setSelectedId(newEl.id);
  };

  // Open the dedicated text modifier
  const handleOpenModifier = (el: DocumentElement) => {
    if (el.type === 'text') {
      setSelectedId(el.id);
      setEditingTextElement(el);
      setModalTextValue(el.content || '');
      setModalFontSize(el.fontSize || 16);
      setModalTextColor(el.color || '#000000');
    }
  };

  // Save changes from the text modifier modal
  const handleSaveModalText = () => {
    if (editingTextElement) {
      handleUpdateElement(editingTextElement.id, {
        content: modalTextValue,
        fontSize: modalFontSize,
        color: modalTextColor,
      });
      setEditingTextElement(null);
    }
  };

  // Quick element additions (replaces the vertical sidebar)
  const handleQuickAddText = () => {
    handleAddElement({
      type: 'text',
      content: 'Nouveau texte',
      fontSize: 18,
      fontFamily: 'Inter, sans-serif',
      color: '#0f172a',
      textAlign: 'left',
      width: 200,
      height: 36,
      x: 60,
      y: 80,
    });
  };

  const handleQuickAddShape = () => {
    handleAddElement({
      type: 'shape',
      backgroundColor: '#3b82f6',
      width: 140,
      height: 90,
      borderRadius: 8,
      x: 60,
      y: 80,
    });
  };

  const handleQuickAddImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const dataUrl = event.target?.result as string;
      if (dataUrl) {
        handleAddElement({
          type: 'image',
          content: dataUrl,
          width: 240,
          height: 180,
          borderRadius: 4,
          x: 60,
          y: 80,
        });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // Change background color or gradient
  const handleChangeBackground = (bg: string) => {
    onChangeDocument({
      ...document,
      styleSettings: {
        ...document.styleSettings,
        visualBackgroundColor: bg,
      },
    });
  };

  // Change canvas dimensions
  const handleChangeCanvasSize = (newWidth: number, newHeight: number, formatName?: string) => {
    onChangeDocument({
      ...document,
      styleSettings: {
        ...document.styleSettings,
        visualWidth: newWidth,
        visualHeight: newHeight,
        visualFormat: formatName || 'custom',
      },
    });
  };

  // Handle keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
        commitChanges((document.elements || []).filter((el) => el.id !== selectedId));
        setSelectedId(null);
      }

      if ((e.ctrlKey || e.metaKey) && e.key === 'd' && selectedId) {
        e.preventDefault();
        const el = document.elements?.find((e) => e.id === selectedId);
        if (el) {
          handleDuplicateElement(el);
        }
      }

      if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedId, document, historyIndex]);

  // Export single element
  const handleExportElement = async () => {
    if (!selectedId || !canvasRef.current || isExporting) return;
    setIsExporting(true);

    try {
      const auth = await requestExportAuthorization(document.id, 'png');
      if (!auth.success) {
        handleMonetizationError(auth);
        return;
      }

      const oldZoom = zoom;
      setZoom(1);
      const selectedElId = selectedId;
      setSelectedId(null);

      await new Promise((r) => setTimeout(r, 100));

      try {
        const el = document.elements?.find((e) => e.id === selectedElId);
        if (!el || !canvasRef.current) return;

        const canvas = await safeHtml2Canvas(canvasRef.current, {
          scale: 2,
          useCORS: true,
          backgroundColor: 'rgba(0,0,0,0)',
        });

        const croppedCanvas = window.document.createElement('canvas');
        const scale = 2;
        croppedCanvas.width = el.width * scale;
        croppedCanvas.height = el.height * scale;
        const ctx = croppedCanvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(
            canvas,
            el.x * scale,
            el.y * scale,
            el.width * scale,
            el.height * scale,
            0,
            0,
            el.width * scale,
            el.height * scale
          );
          const link = window.document.createElement('a');
          link.download = `element-${selectedElId}.png`;
          link.target = '_blank';
          link.href = croppedCanvas.toDataURL('image/png');
          link.click();
        }
      } catch (err) {
        console.error('Error exporting element:', err);
        showErrorToast("Erreur lors de l'export de l'élément.");
      } finally {
        setSelectedId(selectedElId);
        setZoom(oldZoom);
      }
    } catch (e) {
      console.error(e);
      showErrorToast("Erreur d'autorisation d'export.");
    } finally {
      setIsExporting(false);

    }
  };

  // Full Canvas Export (PNG, PDF, JPG)
  const handleExport = async (format: 'png' | 'pdf' | 'jpg') => {
    if (!canvasRef.current || isExporting) return;
    setIsExporting(true);

    try {
      const auth = await requestExportAuthorization(document.id, format);
      if (!auth.success) {
        handleMonetizationError(auth);
        return;
      }

      const oldZoom = zoom;
      setZoom(1);
      setSelectedId(null);
      setShowExportMenu(false);

      await new Promise((r) => setTimeout(r, 100));

      try {
        if (format === 'pdf') {
          const { jsPDF } = await import('jspdf');
          
          let pdf: any = null;
          const pageNodes = Array.from(canvasRef.current.children) as HTMLElement[];
          
          for (let i = 0; i < pageNodes.length; i++) {
            const pageNode = pageNodes[i];
            const pageCanvas = await safeHtml2Canvas(pageNode, {
              scale: 2,
              useCORS: true,
              backgroundColor: null,
            });
            
            const pageWidth = pagesList[i]?.width || width;
            const pageHeight = pagesList[i]?.height || height;
            
            if (!pdf) {
              pdf = new jsPDF({
                orientation: pageWidth > pageHeight ? 'landscape' : 'portrait',
                unit: 'px',
                format: [pageWidth, pageHeight],
              });
            } else {
              pdf.addPage([pageWidth, pageHeight], pageWidth > pageHeight ? 'landscape' : 'portrait');
            }
            
            const imgData = pageCanvas.toDataURL('image/jpeg', 0.95);
            pdf.addImage(imgData, 'JPEG', 0, 0, pageWidth, pageHeight);
          }
          
          if (pdf) {
            safeSavePdf(pdf, `${document.title || 'document'}.pdf`);
          }
        } else {
          // For PNG/JPG, just capture the first page or the whole container
          const isGrad = background.startsWith('linear-gradient') || background.startsWith('radial-gradient');
          const canvas = await safeHtml2Canvas(canvasRef.current, {
            scale: 2,
            useCORS: true,
            backgroundColor: background === 'transparent' ? null : (isGrad ? null : background),
          });
          const dataUrl = canvas.toDataURL(format === 'png' ? 'image/png' : 'image/jpeg', 0.92);
          safeDownloadBlob(dataUrl, `${document.title || 'visuel'}.${format}`);
        }
      } catch (e) {
        console.error('Export error:', e);
        showErrorToast("Erreur lors de l'exportation. Veuillez réessayer.");
      } finally {
        setZoom(oldZoom);
      }
    } catch (err) {
      console.error(err);
      showErrorToast("Erreur d'autorisation d'export.");
    } finally {
      setIsExporting(false);

    }
  };

  const selectedElement = selectedId ? document.elements?.find((e) => e.id === selectedId) : null;

  return (
    <div className="flex w-full h-full bg-slate-100 dark:bg-slate-950 overflow-hidden relative select-none">
      {/* Main Workspace - Full Width without Vertical Sidebar */}
      <div className="flex-1 flex flex-col relative overflow-hidden h-full">
        {/* Top Header / Toolbar */}
        <div className="h-14 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center px-4 justify-between z-20 shrink-0 shadow-sm">
          {/* Left: Controls, Title & Quick Insert Elements */}
          <div className="flex items-center space-x-2 sm:space-x-3 overflow-hidden">
            {leftControls}
            <div className="font-bold text-slate-800 dark:text-slate-100 truncate max-w-[120px] sm:max-w-[200px] text-sm">
              {document.title || 'Nouveau Visuel'}
            </div>

            <div className="h-5 w-px bg-slate-200 dark:bg-slate-700 mx-1 hidden sm:block" />

            {/* Quick Add Elements Toolbar */}
            <div className="flex items-center space-x-1 border border-slate-200 dark:border-slate-700 rounded-lg p-0.5 bg-slate-50 dark:bg-slate-800 shrink-0">
              <button
                type="button"
                onClick={handleQuickAddText}
                className="flex items-center space-x-1 px-2 py-1 rounded text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                title="Ajouter un bloc de texte"
              >
                <Type size={14} className="text-blue-600" />
                <span className="hidden md:inline">Texte</span>
              </button>
              <button
                type="button"
                onClick={() => imageUploadRef.current?.click()}
                className="flex items-center space-x-1 px-2 py-1 rounded text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                title="Importer une image"
              >
                <ImageIcon size={14} className="text-indigo-600" />
                <span className="hidden md:inline">Image</span>
              </button>
              <button
                type="button"
                onClick={handleQuickAddShape}
                className="flex items-center space-x-1 px-2 py-1 rounded text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                title="Ajouter une forme"
              >
                <Square size={14} className="text-emerald-600" />
                <span className="hidden md:inline">Forme</span>
              </button>
              <input
                ref={imageUploadRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleQuickAddImage}
              />
            </div>

            <div className="h-5 w-px bg-slate-200 dark:bg-slate-700 mx-1 hidden sm:block" />

            {/* Undo / Redo */}
            <div className="flex items-center space-x-0.5 border border-slate-200 dark:border-slate-700 rounded-lg p-0.5 bg-slate-50 dark:bg-slate-800">
              <button
                onClick={handleUndo}
                disabled={historyIndex <= 0}
                className="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 rounded text-slate-600 dark:text-slate-300 disabled:opacity-30 transition-colors"
                title="Annuler (Ctrl+Z)"
              >
                <Undo size={14} />
              </button>
              <button
                onClick={handleRedo}
                disabled={historyIndex >= history.length - 1}
                className="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 rounded text-slate-600 dark:text-slate-300 disabled:opacity-30 transition-colors"
                title="Rétablir (Ctrl+Shift+Z)"
              >
                <Redo size={14} />
              </button>
            </div>

            {/* Grid toggle */}
            <button
              onClick={() => setShowGrid(!showGrid)}
              className={`p-1.5 rounded-lg border text-xs hidden md:flex items-center space-x-1 transition-colors ${
                showGrid
                  ? 'bg-blue-50 dark:bg-blue-900/30 border-blue-400 text-blue-600 dark:text-blue-400 font-semibold'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-100'
              }`}
              title="Afficher/Masquer la grille de repères"
            >
              <Grid size={14} />
              <span>Grille</span>
            </button>
          </div>

          {/* Right: Zoom & Export */}
          <div className="flex items-center space-x-2 shrink-0">
            {/* Zoom Controls */}
            <div className="flex items-center space-x-1 border border-slate-200 dark:border-slate-700 rounded-lg p-0.5 bg-slate-50 dark:bg-slate-800">
              <button
                onClick={() => setZoom((z) => Math.max(0.15, Math.round((z - 0.1) * 10) / 10))}
                className="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 rounded text-slate-600 dark:text-slate-300"
                title="Zoom arrière"
              >
                <ZoomOut size={14} />
              </button>
              <span className="text-[11px] font-bold font-mono w-10 text-center text-slate-700 dark:text-slate-300">
                {Math.round(zoom * 100)}%
              </span>
              <button
                onClick={() => setZoom((z) => Math.min(3, Math.round((z + 0.1) * 10) / 10))}
                className="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 rounded text-slate-600 dark:text-slate-300"
                title="Zoom avant"
              >
                <ZoomIn size={14} />
              </button>
              <button
                onClick={handleFitToScreen}
                className="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 rounded text-slate-600 dark:text-slate-300 border-l border-slate-200 dark:border-slate-700"
                title="Ajuster la vue pour voir le document en entier"
              >
                <Maximize size={13} />
              </button>
            </div>

            {/* Flipbook Mode Button */}
            <button
              type="button"
              onClick={() => setShowFlipbook(true)}
              className="flex items-center space-x-1.5 px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800 rounded-lg text-xs font-bold transition-colors border border-indigo-200 shadow-xs cursor-pointer"
              title="Ouvrir le lecteur Flipbook interactif"
            >
              <BookOpen size={14} />
              <span className="hidden sm:inline">Flipbook</span>
            </button>

            {/* Export Dropdown */}
            <div className="relative">
              <button
                onClick={() => setShowExportMenu(!showExportMenu)}
                disabled={isExporting}
                className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold flex items-center space-x-1.5 shadow-sm transition-all"
              >
                {isExporting ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                <span>{isExporting ? "Export..." : "Télécharger"}</span>
                <ChevronDown size={12} />
              </button>

              {showExportMenu && (
                <div className="absolute right-0 top-full mt-1.5 w-48 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl py-1.5 z-50 text-xs font-medium animate-in fade-in zoom-in duration-150">
                  <button
                    onClick={() => handleExport('png')}
                    className="w-full px-3.5 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 flex items-center justify-between"
                  >
                    <span>Image Haute Définition (.PNG)</span>
                  </button>
                  <button
                    onClick={() => handleExport('jpg')}
                    className="w-full px-3.5 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 flex items-center justify-between"
                  >
                    <span>Image Standard (.JPG)</span>
                  </button>
                  <button
                    onClick={() => handleExport('pdf')}
                    className="w-full px-3.5 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 flex items-center justify-between"
                  >
                    <span>Document Imprimable (.PDF)</span>
                  </button>
                </div>
              )}
            </div>

            {/* Fullscreen */}
            <button
              onClick={onToggleFullscreen}
              className="p-2 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-600 dark:text-slate-300"
              title="Mode Plein Écran"
            >
              <Maximize size={15} />
            </button>

            {rightControls}
          </div>
        </div>

        {/* Dynamic Contextual Properties Bar (When Element is selected) */}
        {selectedElement && (
          <GraphicProperties
            element={selectedElement}
            onChange={handleUpdateElement}
            onExportElement={handleExportElement}
            onDuplicateElement={handleDuplicateElement}
            onDeleteElement={(id) => {
              commitChanges((document.elements || []).filter((el) => el.id !== id));
              setSelectedId(null);
            }}
            onOpenModifier={handleOpenModifier}
          />
        )}

        {/* Canvas Stage Workspace */}
        <div
          ref={containerRef}
          className="flex-1 overflow-auto bg-slate-200/70 dark:bg-slate-950 p-4 sm:p-8 flex flex-col items-center justify-start relative cursor-default"
          onClick={() => {
            setSelectedId(null);
            setShowExportMenu(false);
          }}
        >
          {/* Main Visual Canvas */}
          <div className="flex flex-col items-center gap-10 py-6 my-auto min-h-full shrink-0" ref={canvasRef}>
            {pagesList.map((page, index) => {
              const pageWidth = page.width || width;
              const pageHeight = page.height || height;
              const bg = page.bgUrl || background;
              
              const isImageBg = Boolean(bg && (bg.startsWith('url(') || bg.startsWith('data:image') || bg.startsWith('http://') || bg.startsWith('https://') || bg.startsWith('/') || bg.startsWith('blob:')));
              const bgStyle = isImageBg 
                ? { backgroundImage: bg.startsWith('url(') ? bg : `url("${bg}")`, backgroundSize: '100% 100%', backgroundPosition: 'center', backgroundRepeat: 'no-repeat', backgroundColor: '#ffffff' }
                : ((bg && (bg.startsWith('linear-gradient') || bg.startsWith('radial-gradient'))) ? { backgroundImage: bg } : { backgroundColor: bg || '#ffffff' });

              const isActive = activePageIndex === index;

              return (
              <div key={index} className="flex flex-col items-center">
                {/* Page Indicator & Dimensions Header */}
                {pagesList.length > 1 && (
                  <div 
                    className="flex items-center justify-between w-full mb-2 px-1 text-xs select-none transition-colors"
                    style={{ width: pageWidth * zoom }}
                  >
                    <button
                      type="button"
                      onClick={() => setActivePageIndex(index)}
                      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold transition-all ${
                        isActive 
                          ? 'bg-blue-600 text-white shadow-sm' 
                          : 'bg-slate-300 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-400 dark:hover:bg-slate-700'
                      }`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${isActive ? 'bg-white' : 'bg-slate-400'}`} />
                      Page {index + 1} / {pagesList.length}
                    </button>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                      {Math.round(pageWidth)} x {Math.round(pageHeight)} px
                    </span>
                  </div>
                )}

                <div
                  className={`shadow-2xl relative shrink-0 transition-all ${
                    isActive ? 'ring-2 ring-blue-500/80 ring-offset-4 ring-offset-slate-200 dark:ring-offset-slate-950' : ''
                  }`}
                  style={{
                    width: pageWidth * zoom,
                    height: pageHeight * zoom,
                    transformOrigin: 'center center',
                    overflow: 'hidden',
                    borderRadius: '4px',
                    ...bgStyle,
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setActivePageIndex(index);
                    setSelectedId(null);
                    setShowExportMenu(false);
                  }}
                >
                  {/* Alignment Grid Overlay if enabled */}
                  {showGrid && (
                    <div
                      className="absolute inset-0 pointer-events-none z-10"
                      style={{
                        backgroundImage: 'radial-gradient(circle, #94a3b8 1px, transparent 1px)',
                        backgroundSize: `${20 * zoom}px ${20 * zoom}px`,
                      }}
                    />
                  )}

                  {(document.elements || []).filter(el => (el.pageIndex || 0) === index).map((el) => (
                    <GraphicElement
                      key={el.id}
                      element={el}
                      isSelected={selectedId === el.id}
                      onSelect={(id, e) => {
                        e.stopPropagation();
                        setActivePageIndex(index);
                        setSelectedId(id);
                      }}
                      onChange={handleUpdateElement}
                      onDelete={(id) => {
                        commitChanges((document.elements || []).filter((item) => item.id !== id));
                        setSelectedId(null);
                      }}
                      onDuplicate={handleDuplicateElement}
                      onOpenModifier={handleOpenModifier}
                      zoom={zoom}
                    />
                  ))}
                </div>
              </div>
            )})}
          </div>
        </div>
      </div>

      {/* DEDICATED TEXT MODIFIER MODAL */}
      {editingTextElement && (
        <div 
          className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in select-auto"
          onClick={() => setEditingTextElement(null)}
        >
          <div 
            className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-lg p-5 flex flex-col space-y-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center space-x-2.5">
                <div className="p-2 bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 rounded-xl">
                  <Edit3 size={18} />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 dark:text-slate-100 text-base">Modifier le texte</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Modifiez le contenu du bloc sélectionné</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingTextElement(null)}
                className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-400 hover:text-slate-600 transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            {/* Content Field */}
            <div className="flex flex-col space-y-2">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Texte du bloc :
              </label>
              <textarea
                autoFocus
                rows={4}
                value={modalTextValue}
                onChange={(e) => setModalTextValue(e.target.value)}
                placeholder="Tapez le texte ici..."
                className="w-full p-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:bg-white focus:ring-2 focus:ring-blue-500 focus:outline-none transition-all text-sm font-medium resize-y"
              />
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>{modalTextValue.length} caractères</span>
                <button
                  type="button"
                  onClick={() => setModalTextValue('')}
                  className="hover:text-red-500 transition-colors cursor-pointer"
                >
                  Effacer
                </button>
              </div>
            </div>

            {/* Quick Styling Controls in Modal */}
            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div>
                <label className="text-[11px] font-medium text-slate-500 block mb-1">Taille de police :</label>
                <div className="flex items-center space-x-1.5">
                  <button
                    type="button"
                    onClick={() => setModalFontSize((s) => Math.max(6, s - 2))}
                    className="px-3 py-1 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg font-bold text-xs cursor-pointer"
                  >-</button>
                  <span className="text-xs font-bold px-2 text-slate-800 dark:text-slate-200">{modalFontSize} px</span>
                  <button
                    type="button"
                    onClick={() => setModalFontSize((s) => s + 2)}
                    className="px-3 py-1 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg font-bold text-xs cursor-pointer"
                  >+</button>
                </div>
              </div>

              <div>
                <label className="text-[11px] font-medium text-slate-500 block mb-1">Couleur :</label>
                <div className="flex items-center space-x-2">
                  <input
                    type="color"
                    value={modalTextColor}
                    onChange={(e) => setModalTextColor(e.target.value)}
                    className="w-8 h-8 rounded-lg border-0 cursor-pointer p-0"
                  />
                  <span className="text-xs font-mono font-medium text-slate-700 dark:text-slate-300">{modalTextColor}</span>
                </div>
              </div>
            </div>

            {/* Actions */}
            <div className="flex items-center justify-end space-x-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setEditingTextElement(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold transition-colors cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={handleSaveModalText}
                className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white text-xs font-bold shadow-lg shadow-blue-500/25 flex items-center space-x-1.5 transition-all cursor-pointer"
              >
                <Check size={14} />
                <span>Valider la modification</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {showFlipbook && (
        <div className="fixed inset-0 z-[9999] bg-white flex flex-col">
          <FlipbookViewer
            document={document}
            onClose={() => setShowFlipbook(false)}
          />
        </div>
      )}
    </div>
  );
}
