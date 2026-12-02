import React, { useRef, useState, useEffect, useMemo, useCallback } from "react";
import { authService } from "../lib/authService";
import { checkQuota, incrementUsage } from "../lib/quotaService";
import { ExportMenu, ExportFormat } from "./ExportMenu";
import { compressImage } from "../utils";
import { DndContext, useDraggable, useSensor, useSensors, PointerSensor, MouseSensor, TouchSensor, DragEndEvent, DragMoveEvent } from '@dnd-kit/core';
import { saveAs } from 'file-saver';
import JSZip from 'jszip';
import { jsPDF } from 'jspdf';
import { safeHtml2Canvas, getSafeHtml2CanvasOptions, safeSavePdf, safeDownloadBlob } from "../utils/pdfSanitizer";
import { getOptimalExportScale, cleanupCanvas, requestExportAuthorization, getStandardWatermarkHtml, buildEnhancedDocx } from "../utils/exportEngine";
import { compressBlobSilently } from "../utils/documentCompressionEngine";
import { SmartDocument, DocumentSignature, DocumentElement, DocumentStyleSettings } from "../types";
import { getSvgPathFromPoints } from "../utils/shapeEditor";
import { renderElementsForPDF } from "../utils/renderElements";
import { DOCUMENT_THEMES, getAnimationClass, getDocumentInlineStyles, getDocumentInlineStylesCssString, getPagePadding, paginateHtml, getFontSizePixels, getLineHeightValue, getFontCssStack, cleanAndEnforceHtmlStyles, cleanPastedHtml, GLOBAL_DOCUMENT_TYPOGRAPHY_CSS } from "../utils";
import { playPageTurnSound } from "../utils/soundUtils";
import { Trash2, SpellCheck, Wand2, BookOpen, Loader2,
  Crop, FileDown, Download, Printer, X, Eye, PlusCircle, Sparkles, FileText, Move, Copy, Minus, Plus, Undo, Redo, Upload, RotateCw, ChevronLeft, ChevronRight, ChevronDown, Bold, Italic, Underline, AlignLeft, AlignCenter, AlignRight, List, ListOrdered, Eraser , Magnet, Maximize, Target, Strikethrough, AlignJustify, Indent, Outdent, Link, Unlink, Highlighter, Subscript, Superscript, Check, AlertCircle, Maximize2, Minimize2, Edit2, Edit3, Mic, Play, Pause, Volume2, Square, Sigma, Layers, Image as ImageIcon, FileText as WordIcon, Sheet as ExcelIcon, ScanLine, FolderArchive,
  MousePointer, Type, PenTool, Table, Award, Lock, Unlock } from "lucide-react";
import { useTranslation } from "react-i18next";
import { voiceService } from "../lib/voiceService";
import { showErrorToast } from "./ErrorToast";
import { handleMonetizationError } from "../utils/errorHandler";
import { ensureEditorFocus } from "../lib/voiceExecutor";
import CoverRenderer, { getCoverPageHtml } from "./CoverRenderer";
import { NEW_COVER_PRESETS } from "./coverThemes";
import { TABLE_TEMPLATES } from "./tableTemplates";
import { ExportCardModal, ExportModalOptions } from "./ExportCardModal";
import { extractContentFromFile } from "../utils/contentExtractor";
import { cleanTextForTts, extractPageTextForTts } from "../utils/ttsSanitizer";
import { prepareStandaloneFlipbookWithAudio } from "../utils/standaloneFlipbookBuilder";
import { createShareableDownloadLink } from "../utils/shareDownloadLink";
import { ShareDownloadLinkModal } from "./ShareDownloadLinkModal";
import { buildXlsxBuffer } from "../lib/excelWorkbook";
import { sanitizeRichHtml, sanitizeSvgMarkup, escapeHtmlText } from "../lib/sanitizeHtml";

const CanvaProPanel = React.lazy(() => import("./CanvaProPanel"));
const FlipbookViewer = React.lazy(() => import("./flipbook/FlipbookViewer").then(m => ({ default: m.FlipbookViewer })));
const AiTableModal = React.lazy(() => import("./AiTableModal"));
const ManualTableEditorModal = React.lazy(() => import("./ManualTableEditorModal"));
import { ImageCropModal } from "./ImageCropModal";
import { reconstructScannedPageWithOcr, buildStructuredWordHtmlFromElements, detectRegionsFromPageDataUrl, detectElementAtPointOnBackground } from "../utils/pdfReconstructionEngine";
import { importMultiplePdfsAsDocument } from "../utils/pdfVisualExtractor";
import { generateReferenceCvPdfFile, generateReferenceInternalLinksPdfFile } from "../utils/pdfPrototypeSamples";
import { PdfRecognitionReportModal } from "./PdfRecognitionReportModal";
import { LinkEditorModal, BookmarksAndTocModal } from "./LinkAndBookmarkModal";
import {
  ensureDocumentPageIds,
  syncInternalLinksAndBookmarks,
  generateInteractiveTocElements,
  createInteractiveTestLinkDocument
} from "../utils/pdfLinkManager";
import { DocumentLink, DocumentBookmark } from "../types";


import {
  colStrToIdx,
  idxToColStr,
  parseCellNumericValue,
  evaluateCell,
  evaluateTableCellDisplay,
  buildTotalOrAverageRow,
  exportTableToCSV,
  validateTableCell,
  CellValidationResult
} from "../utils/tableUtils";

export {
  colStrToIdx,
  idxToColStr,
  parseCellNumericValue,
  evaluateCell,
  evaluateTableCellDisplay,
  buildTotalOrAverageRow,
  exportTableToCSV,
  validateTableCell,
  renderElementsForPDF
};
export type { CellValidationResult };

interface SmoothContentEditableProps {
  forceUpdateToken?: string;
  id?: string;
  html: string;
  readOnly?: boolean;
  suspendSyncRef?: React.MutableRefObject<boolean>;
  onChange: (e: { target: { value: string; isPaste?: boolean } }) => void;
  onFocus?: () => void;
  onBlur?: () => void;
  className?: string;
  style?: React.CSSProperties;
}

const SmoothContentEditable = React.forwardRef<HTMLDivElement, SmoothContentEditableProps>(
  ({ id, html, readOnly = false, suspendSyncRef, onChange, onFocus, onBlur, className, style, forceUpdateToken }, outerRef) => {
    const internalRef = useRef<HTMLDivElement | null>(null);
    const divRef = (outerRef as React.RefObject<HTMLDivElement>) || internalRef;
    const isUserEditingRef = useRef<boolean>(false);

    const prevForceUpdateToken = useRef(forceUpdateToken);
    
    useEffect(() => {
      const el = divRef.current;
      if (!el) return;

      // Never overwrite live DOM while a template drag/resize/rotate gesture is active
      if (suspendSyncRef?.current) return;

      const isFocused = document.activeElement === el;
      const isForceUpdate = forceUpdateToken !== prevForceUpdateToken.current;
      prevForceUpdateToken.current = forceUpdateToken;

      // When a forced repagination/sync happens, reset the editing flag and sync innerHTML
      const safeHtml = sanitizeRichHtml(html);
      if (isForceUpdate) {
        isUserEditingRef.current = false;
        if (el.innerHTML !== safeHtml) {
          el.innerHTML = safeHtml;
        }
        return;
      }

      // Sync HTML from prop if element is NOT focused or user is NOT actively typing inside it
      if (!isFocused || !isUserEditingRef.current) {
        if (el.innerHTML !== safeHtml) {
          el.innerHTML = safeHtml;
        }
      }
    }, [html, forceUpdateToken, suspendSyncRef]);

    const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === "Enter" && !e.shiftKey) {
        // Enforce default paragraph separator to 'p' on Enter key so it creates a distinct <p> block
        try {
          document.execCommand('defaultParagraphSeparator', false, 'p');
        } catch (err) {
          console.warn("[SmoothContentEditable] execCommand defaultParagraphSeparator failed:", err);
        }
      }
    };

    const handleInput = (e: React.FormEvent<HTMLDivElement>) => {
      isUserEditingRef.current = true;
      const val = e.currentTarget.innerHTML;
      onChange({ target: { value: val } });
    };

    const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
      e.preventDefault();
      isUserEditingRef.current = true;

      const rawHtml = e.clipboardData.getData("text/html");
      const rawText = e.clipboardData.getData("text/plain");

      const cleanContent = cleanPastedHtml(rawHtml, rawText);

      if (cleanContent) {
        let inserted = false;
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0) {
          try {
            const range = sel.getRangeAt(0);
            range.deleteContents(); // Delete any highlighted/selected text first

            const tempDiv = document.createElement("div");
            tempDiv.innerHTML = sanitizeRichHtml(cleanContent);

            const frag = document.createDocumentFragment();
            let lastNode: Node | null = null;
            while (tempDiv.firstChild) {
              lastNode = frag.appendChild(tempDiv.firstChild);
            }

            range.insertNode(frag);

            // Move cursor directly after the inserted content
            if (lastNode) {
              range.setStartAfter(lastNode);
              range.setEndAfter(lastNode);
              sel.removeAllRanges();
              sel.addRange(range);
            }
            inserted = true;
          } catch (err) {
            console.warn("[Paste] Range API paste failed, falling back to execCommand", err);
          }
        }

        if (!inserted) {
          try {
            document.execCommand("insertHTML", false, cleanContent);
          } catch (err) {
            try {
              document.execCommand("insertText", false, rawText);
            } catch (err2) {
              const el = divRef.current;
              if (el) {
                el.innerHTML += cleanContent;
              }
            }
          }
        }
      }

      const el = divRef.current;
      if (el) {
        onChange({ target: { value: el.innerHTML, isPaste: true } });
      }
    };

    const handleFocus = () => {
      try {
        document.execCommand('defaultParagraphSeparator', false, 'p');
      } catch (err) {}
      isUserEditingRef.current = true;
      if (onFocus) onFocus();
    };

    const handleBlur = () => {
      isUserEditingRef.current = false;
      if (onBlur) onBlur();
    };

    return (
      <div
        ref={divRef}
        id={id}
        contentEditable={!readOnly}
        suppressContentEditableWarning
        onKeyDown={handleKeyDown}
        onInput={handleInput}
        onPaste={handlePaste}
        onFocus={handleFocus}
        onBlur={handleBlur}
        className={className}
        style={style}
      />
    );
  }
);

SmoothContentEditable.displayName = "SmoothContentEditable";

/**
 * O(N) ultra-fast fingerprint for pageBackgrounds array (avoids 30MB JSON.stringify on every keystroke/click)
 */
const pageBgFingerprintCache = new WeakMap<string[], string>();
function getPageBgFingerprint(bgs?: string[]): string {
  if (!bgs || bgs.length === 0) return "0";
  const cached = pageBgFingerprintCache.get(bgs);
  if (cached !== undefined) return cached;
  let fp = `${bgs.length}:`;
  for (let i = 0; i < bgs.length; i++) {
    const b = bgs[i];
    if (!b) {
      fp += "0|";
    } else {
      fp += `${b.length}_${b.slice(0, 24)}_${b.slice(-16)}|`;
    }
  }
  pageBgFingerprintCache.set(bgs, fp);
  return fp;
}

const elementsFingerprintCache = new WeakMap<DocumentElement[], string>();
function getElementsFingerprint(els?: DocumentElement[]): string {
  if (!els || els.length === 0) return "0";
  const cached = elementsFingerprintCache.get(els);
  if (cached !== undefined) return cached;
  let fp = `${els.length}:`;
  for (let i = 0; i < els.length; i++) {
    const el = els[i];
    if (!el) continue;
    const cLen = el.content ? el.content.length : 0;
    const cSample = el.content ? el.content.slice(0, 12) : "";
    fp += `${el.id}_${el.pageIndex ?? 0}_${Math.round((el.x || 0) * 10)}_${Math.round((el.y || 0) * 10)}_${Math.round(el.width || 0)}_${Math.round(el.height || 0)}_${el.fontSize || 0}_${el.color || ""}_${el.backgroundColor || ""}_${el.rotation || 0}_${cLen}_${cSample}|`;
  }
  elementsFingerprintCache.set(els, fp);
  return fp;
}

interface PageThumbnailProps {
  idx: number;
  isActive: boolean;
  pageBg?: string;
  onSelectPage: (idx: number) => void;
}

const MemoizedPageThumbnailItem = React.memo(({ idx, isActive, pageBg, onSelectPage }: PageThumbnailProps) => {
  const thumbRef = useRef<HTMLDivElement>(null);
  const [isVisible, setIsVisible] = useState(idx < 10);

  useEffect(() => {
    const el = thumbRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setIsVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setIsVisible(entry.isIntersecting);
        }
      },
      { rootMargin: "220px 0px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const isBgImg = !!pageBg && (pageBg.startsWith('data:') || pageBg.startsWith('http') || pageBg.startsWith('blob:'));

  return (
    <div
      ref={thumbRef}
      style={{ contentVisibility: "auto", containIntrinsicSize: "48px 76px" }}
      className="flex flex-col items-center group cursor-pointer select-none active:scale-95 transition-transform"
      onClick={() => onSelectPage(idx)}
      title={`Page ${idx + 1}`}
    >
      <div
        className={`w-11 sm:w-12 h-16 rounded-md transition-colors relative overflow-hidden bg-white shadow-2xs flex items-center justify-center ${
          isActive
            ? 'border-2 border-blue-600 ring-2 ring-blue-500/30 shadow-md scale-102'
            : 'border border-slate-300 dark:border-slate-700 hover:border-blue-400'
        }`}
        style={{
          backgroundColor: isBgImg ? '#ffffff' : (pageBg || '#ffffff')
        }}
      >
        {isBgImg && (isVisible || isActive) ? (
          <img
            src={pageBg}
            alt={`Page ${idx + 1}`}
            className="w-full h-full object-contain pointer-events-none"
            loading="lazy"
            decoding="async"
          />
        ) : (
          <div className="w-full h-full p-1 flex flex-col justify-start space-y-0.5 opacity-40 overflow-hidden pointer-events-none">
            <div className="h-0.5 bg-slate-300 rounded w-3/4" />
            <div className="h-0.5 bg-slate-200 rounded w-full" />
            <div className="h-0.5 bg-slate-200 rounded w-5/6" />
            <div className="h-0.5 bg-slate-200 rounded w-2/3" />
          </div>
        )}
        {isActive && (
          <span className="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-blue-600 shadow-xs" />
        )}
      </div>
      <span className={`text-[9px] font-bold mt-0.5 ${isActive ? 'text-blue-600 dark:text-blue-400 font-extrabold' : 'text-slate-500 dark:text-slate-400'}`}>
        {idx + 1}
      </span>
    </div>
  );
});
MemoizedPageThumbnailItem.displayName = "MemoizedPageThumbnailItem";

const COVER_PRESETS = [
  {
    id: "template-riche",
    name: "Devenez Riche (Livre Or)",
    class: "bg-[#0a1128] text-amber-400",
    previewGradient: "from-[#0a1128] to-blue-950",
    imageUrl: "template-riche",
  },
  {
    id: "template-foi",
    name: "Le Monde de la Foi",
    class: "bg-black text-white",
    previewGradient: "from-slate-900 to-black",
    imageUrl: "template-foi",
  },
  {
    id: "template-law",
    name: "Esprit & Lumière",
    class: "bg-orange-950 text-white",
    previewGradient: "from-orange-900 to-amber-900",
    imageUrl: "template-law",
  },
  {
    id: "template-effective",
    name: "L'Investisseur",
    class: "bg-slate-50 text-slate-900 light-cover",
    previewGradient: "from-slate-100 to-slate-200",
    imageUrl: "template-effective",
  },
  {
    id: "template-beginner",
    name: "Guide Débutant",
    class: "bg-white text-teal-800 light-cover",
    previewGradient: "from-white to-teal-50",
    imageUrl: "template-beginner",
  },
  {
    id: "template-designing",
    name: "Design Premium",
    class: "bg-zinc-900 text-amber-500",
    previewGradient: "from-zinc-800 to-black",
    imageUrl: "template-designing",
  },
];

const ALL_COVER_PRESETS = [...COVER_PRESETS, ...NEW_COVER_PRESETS];


interface DocumentEditorProps {
  onRequestUpgrade?: () => void;
  document: SmartDocument;
  saveStatus?: "saved" | "saving" | "error";
  lastSavedTime?: Date | null;
  onChangeContent: (content: string) => void;
  onChangeTitle: (title: string) => void;
  onChangeCoverImage?: (coverImage: string) => void;
  onChangeDocument?: (document: SmartDocument) => void;
  onUpdateSignatures: (signatures: DocumentSignature[]) => void;
  onUpdateContentAndSignatures?: (content: string, signatures: DocumentSignature[]) => void;
  activeSignatureId: string | null;
  onActivePageChange?: (index: number) => void;
  onClearActiveSignature?: () => void;
  leftToolbarControls?: React.ReactNode;
  rightToolbarControls?: React.ReactNode;
  onUpdateStyle?: (settings: DocumentStyleSettings) => void;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  selectedElementIds?: string[];
  onSelectElements?: (ids: string[]) => void;
  onOpenAdministrativeBinder?: () => void;
  onOpenPdfImport?: () => void;
  onOpenSimplifySign?: () => void;
  onSendToMailMerge?: (doc: SmartDocument) => void;
}


// --- SMART ISOLATED CADRAGE CONTROLS LAYOUT (MOVE ✢ & ROTATE ↻) ---
function getIsolatedCadrageControlsLayout(
  box: { x: number; y: number; width: number; height: number },
  pageW: number,
  pageH: number,
  currentZoom: number
) {
  const safeZoom = Math.max(0.26, Math.min(1.5, currentZoom || 1));
  const invZoom = 1 / safeZoom;

  // True on-screen physical dimensions: 44x44px button, 21px icon, 24px clear isolation gap from Cadrage border
  const btnSize = Math.round(44 * invZoom);
  const iconSize = Math.round(21 * invZoom);
  const gap = Math.round(24 * invZoom);
  const edgePad = Math.round(8 * invZoom);
  const needed = gap + btnSize;

  const spaceLeft = box.x - edgePad;
  const spaceRight = pageW - (box.x + box.width) - edgePad;
  const spaceTop = box.y - edgePad;
  const spaceBottom = pageH - (box.y + box.height) - edgePad;

  const clampPageX = (x: number) => Math.max(edgePad, Math.min(Math.max(edgePad, pageW - edgePad - btnSize), x));
  const clampPageY = (y: number) => Math.max(edgePad, Math.min(Math.max(edgePad, pageH - edgePad - btnSize), y));

  const canLeft = spaceLeft >= needed;
  const canRight = spaceRight >= needed;
  const canTop = spaceTop >= needed;
  const canBottom = spaceBottom >= needed;

  const centerX = box.x + box.width / 2 - btnSize / 2;
  const centerY = box.y + box.height / 2 - btnSize / 2;

  let movePageX = 0;
  let movePageY = 0;
  let rotatePageX = 0;
  let rotatePageY = 0;

  if (canLeft || canRight) {
    // Choose the horizontal side with the best open clearance for Move (✢)
    const preferLeft = canLeft && (!canRight || (spaceLeft >= needed * 1.45 && spaceLeft >= spaceRight * 0.7));
    if (preferLeft) {
      movePageX = clampPageX(box.x - gap - btnSize);
    } else {
      movePageX = clampPageX(box.x + box.width + gap);
    }
    movePageY = clampPageY(centerY);

    // Place Rotate (↻) isolated on Bottom if open, or Top if near the bottom of the visual, or stacked on the open side
    if (canBottom) {
      rotatePageX = clampPageX(centerX);
      rotatePageY = clampPageY(box.y + box.height + gap);
    } else if (canTop) {
      rotatePageX = clampPageX(centerX);
      rotatePageY = clampPageY(box.y - gap - btnSize);
    } else {
      // Both Top and Bottom are tight (e.g., tall vertical column): stack Move & Rotate vertically on the open side
      const stackGap = Math.round(8 * invZoom);
      movePageY = clampPageY(centerY - btnSize / 2 - stackGap / 2);
      rotatePageX = movePageX;
      rotatePageY = clampPageY(centerY + btnSize / 2 + stackGap / 2);
    }
  } else {
    // Neither Left nor Right has full space (e.g., wide banner/header/footer): place Move (✢) & Rotate (↻) side-by-side on Bottom or Top
    const sideGap = Math.round(12 * invZoom);
    movePageX = clampPageX(box.x + box.width / 2 - btnSize - sideGap / 2);
    rotatePageX = clampPageX(box.x + box.width / 2 + sideGap / 2);

    if (canBottom || spaceBottom >= spaceTop) {
      const targetY = clampPageY(box.y + box.height + gap);
      movePageY = targetY;
      rotatePageY = targetY;
    } else {
      const targetY = clampPageY(box.y - gap - btnSize);
      movePageY = targetY;
      rotatePageY = targetY;
    }
  }

  return {
    invZoom,
    btnSize,
    iconSize,
    gap,
    borderPx: Math.max(1.5, Math.round(2 * invZoom)),
    radiusPx: Math.round(13 * invZoom),
    handleScale: Math.min(2.1, Math.max(1, 0.78 / safeZoom)),
    movePos: {
      left: Math.round(movePageX - box.x),
      top: Math.round(movePageY - box.y),
    },
    rotatePos: {
      left: Math.round(rotatePageX - box.x),
      top: Math.round(rotatePageY - box.y),
    },
  };
}

// --- DND-KIT WRAPPERS ---
function DraggableElementNode({
  el,
  zoom,
  pageW = 800,
  pageH = 1132,
  showResizeHandles = true,
  onStartRotate,
  onStartDrag,
  isSelected,
  isExporting,
  isPreviewMode,
  editorMode,
  children,
  onSelectClick,
  onSelectPointerDown,
  onDoubleClick,
  isEditingText,
}: any) {
  const { t } = useTranslation();
  const dragDisabled = el.isLocked;

  const { attributes, listeners, setNodeRef, transform } = useDraggable({
    disabled: true,
    id: `element-${el.id}`,
    data: { type: 'element', element: el }
  });

  const isShape = el.type === "shape";
  const isSvgShape = isShape && (!!el.content || (el.pathPoints && el.pathPoints.length > 0));
  const isLegacyCardText = el.type === "text" && (
    el.id?.startsWith("el_pdf_") ||
    el.id?.startsWith("el_txt_") ||
    el.borderColor === "#cbd5e1" ||
    el.borderColor === "#e2e8f0" ||
    el.backgroundColor === "#ffffff" ||
    el.backgroundColor === "white" ||
    el.backgroundColor === "rgb(255, 255, 255)"
  );

  const tl = isLegacyCardText ? 0 : (el.borderRadiusTopLeft !== undefined ? el.borderRadiusTopLeft : (el.borderRadius || 0));
  const tr = isLegacyCardText ? 0 : (el.borderRadiusTopRight !== undefined ? el.borderRadiusTopRight : (el.borderRadius || 0));
  const br = isLegacyCardText ? 0 : (el.borderRadiusBottomRight !== undefined ? el.borderRadiusBottomRight : (el.borderRadius || 0));
  const bl = isLegacyCardText ? 0 : (el.borderRadiusBottomLeft !== undefined ? el.borderRadiusBottomLeft : (el.borderRadius || 0));
  const hasAnyRadius = tl > 0 || tr > 0 || br > 0 || bl > 0;
  const borderRadiusValue = hasAnyRadius ? `${tl}px ${tr}px ${br}px ${bl}px` : '0px';

  const hasCustomBorder = !isSvgShape && !isLegacyCardText && el.borderWidth !== undefined && el.borderWidth > 0 && el.borderColor && el.borderColor !== 'transparent';

  const safeW = Math.max(20, parseFloat(String(el.width)) || 200);
  const safeH = Math.max(18, parseFloat(String(el.height)) || (el.type === "image" ? 200 : 28));

  const hasLink = Boolean(el.linkData || el.link);
  const isHollowFrame = el.elementKind === "frame";
  const effectiveBg = el.isLinkHotspot
    ? ((isExporting || isPreviewMode) ? 'transparent' : 'rgba(37, 99, 235, 0.06)')
    : (isSvgShape || isLegacyCardText || isHollowFrame ? 'transparent' : (el.backgroundColor || 'transparent'));

  const style: React.CSSProperties = {
    position: 'absolute',
    left: `${el.x}%`,
    top: `${el.y}%`,
    width: `${safeW}px`,
    minHeight: `${safeH}px`,
    height: el.type === "text" ? 'auto' : `${safeH}px`,
    overflow: 'visible',
    zIndex: isSelected
      ? Math.max(500, (el.zIndex || 30) + 100)
      : isHollowFrame
        ? 26
        : Math.max(28, el.zIndex || 28),
    transform: transform 
      ? `translate3d(${transform.x / zoom}px, ${transform.y / zoom}px, 0) rotate(${el.rotation || 0}deg)`
      : `rotate(${el.rotation || 0}deg)`,
    pointerEvents: (isExporting || isPreviewMode)
      ? (hasLink ? 'auto' : 'none')
      : isHollowFrame
        ? 'none'
        : 'auto',
    touchAction: 'none',
    backgroundColor: undefined,
    background: effectiveBg,
    borderColor: el.isLinkHotspot && !isExporting && !isPreviewMode
      ? 'rgba(37, 99, 235, 0.45)'
      : (hasCustomBorder ? el.borderColor : 'transparent'),
    borderWidth: el.isLinkHotspot && !isExporting && !isPreviewMode
      ? '1.5px'
      : (hasCustomBorder ? `${el.borderWidth}px` : '0px'),
    borderStyle: el.isLinkHotspot && !isExporting && !isPreviewMode
      ? 'dashed'
      : (hasCustomBorder ? 'solid' : 'none'),
    borderTopLeftRadius: `${tl}px`,
    borderTopRightRadius: `${tr}px`,
    borderBottomRightRadius: `${br}px`,
    borderBottomLeftRadius: `${bl}px`,
    borderRadius: borderRadiusValue,
    opacity: el.opacity !== undefined ? el.opacity / 100 : undefined,
  };

  const borderClasses = (isExporting || isPreviewMode)
    ? ""
    : isSelected
      ? "outline outline-1.5 outline-blue-500 z-30 ring-2 ring-blue-400/25"
      : hasLink
        ? "z-20 cursor-pointer hover:outline hover:outline-1.5 hover:outline-blue-500/70"
        : "z-20 cursor-pointer hover:outline hover:outline-1 hover:outline-blue-300/40";

  const elBoxInPage = {
    x: ((Number(el.x) || 0) / 100) * (pageW || 800),
    y: ((Number(el.y) || 0) / 100) * (pageH || 1132),
    width: safeW,
    height: safeH,
  };
  const ctrlLayout = getIsolatedCadrageControlsLayout(elBoxInPage, pageW || 800, pageH || 1132, zoom || 1);

  return (
    <div
      ref={setNodeRef}
      id={`canvas-element-${el.id}`}
      data-block-id={el.id}
      className={`absolute group transition-shadow duration-150 ${borderClasses} ${hasLink && (isExporting || isPreviewMode) ? 'cursor-pointer hover:opacity-90' : ''}`}
      style={style}
      onClick={(e) => {
        if ((isExporting || isPreviewMode) && hasLink) {
          e.stopPropagation();
          if (typeof (el as any).__onFollowLink === 'function') {
            (el as any).__onFollowLink(el);
          } else if (el.link) {
            const a = document.createElement('a');
            a.href = el.link;
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
          }
        } else if (onSelectClick) {
          onSelectClick(e);
        }
      }}
      onPointerDown={(e) => {
        const tag = (e.target as HTMLElement).tagName;
        if (tag === 'TEXTAREA' || tag === 'INPUT') {
           if (onSelectPointerDown) onSelectPointerDown(e);
           return;
        }
        if (onSelectPointerDown) onSelectPointerDown(e);
      }}
      onDoubleClick={(e) => {
        if (onDoubleClick) {
          onDoubleClick(e);
        }
      }}
    >
      {children}

      {/* Visual lock badge when a locked element is selected */}
      {isSelected && !isExporting && !isPreviewMode && el.isLocked && (
        <div
          data-dnd-overlay="true"
          className="absolute -top-6 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-amber-100 border border-amber-400 text-amber-900 text-[10px] font-extrabold shadow-sm whitespace-nowrap z-[85] pointer-events-none select-none"
        >
          🔒 Verrouillé
        </div>
      )}

      {/* Isolated, large, smartly positioned Move (✢) & Rotate (↻) Companion Buttons around the Cadrage */}
      {isSelected && !isExporting && !isPreviewMode && !el.isLocked && !isEditingText && (
        <>
          <div
            data-dnd-overlay="true"
            style={{
              touchAction: "none",
              left: `${ctrlLayout.movePos.left}px`,
              top: `${ctrlLayout.movePos.top}px`,
              width: `${ctrlLayout.btnSize}px`,
              height: `${ctrlLayout.btnSize}px`,
              borderRadius: `${ctrlLayout.radiusPx}px`,
              borderWidth: `${ctrlLayout.borderPx}px`,
              transform: el.rotation ? `rotate(${-(el.rotation || 0)}deg)` : undefined,
            }}
            className="absolute bg-white border-slate-300 hover:border-blue-600 active:bg-blue-600 text-slate-900 hover:text-blue-600 active:text-white shadow-[0_8px_24px_rgba(15,23,42,0.28)] flex items-center justify-center cursor-grab active:cursor-grabbing z-[85] select-none touch-none transition-colors pointer-events-auto"
            title={t("common.holdDragMoveElement")}
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => {
              e.stopPropagation();
              if (!dragDisabled && onStartDrag) onStartDrag(e);
            }}
          >
            <Move size={ctrlLayout.iconSize} strokeWidth={2.5} />
          </div>

          {showResizeHandles && onStartRotate && (
            <div
              data-dnd-overlay="true"
              style={{
                touchAction: "none",
                left: `${ctrlLayout.rotatePos.left}px`,
                top: `${ctrlLayout.rotatePos.top}px`,
                width: `${ctrlLayout.btnSize}px`,
                height: `${ctrlLayout.btnSize}px`,
                borderRadius: "9999px",
                borderWidth: `${ctrlLayout.borderPx}px`,
                transform: el.rotation ? `rotate(${-(el.rotation || 0)}deg)` : undefined,
              }}
              className="absolute bg-white border-blue-500 hover:border-blue-700 active:bg-blue-600 text-blue-600 hover:text-blue-700 active:text-white shadow-[0_8px_24px_rgba(37,99,235,0.28)] flex items-center justify-center cursor-grab active:cursor-grabbing z-[85] select-none touch-none transition-colors pointer-events-auto"
              title={t("common.holdDragRotateElement")}
              onClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => {
                e.stopPropagation();
                onStartRotate(e);
              }}
            >
              <RotateCw size={ctrlLayout.iconSize} strokeWidth={2.5} />
            </div>
          )}
        </>
      )}

      {/* For hollow rectangular frames (e.g. around "ACTE DE NAISSANCE"): 4 contour hit-strips so interior clicks pass through to the text */}
      {!isExporting && !isPreviewMode && !el.isLocked && isHollowFrame && (
        <>
          {[
            { pos: "top", style: { top: -5, left: -5, right: -5, height: 11 } },
            { pos: "bottom", style: { bottom: -5, left: -5, right: -5, height: 11 } },
            { pos: "left", style: { top: 6, bottom: 6, left: -5, width: 11 } },
            { pos: "right", style: { top: 6, bottom: 6, right: -5, width: 11 } },
          ].map((edge) => (
            <div
              key={edge.pos}
              data-dnd-overlay="true"
              className="absolute z-40 cursor-move pointer-events-auto hover:bg-emerald-500/20 transition-colors"
              style={{ ...edge.style, touchAction: "none" }}
              title="Cadre rectangulaire : Cliquer sur le contour pour sélectionner ou déplacer le cadre"
              onClick={(e) => {
                e.stopPropagation();
                if (onSelectClick) onSelectClick(e);
              }}
              onPointerDown={(e) => {
                e.stopPropagation();
                if (onSelectPointerDown) onSelectPointerDown(e);
                if (!dragDisabled && onStartDrag) onStartDrag(e);
              }}
            />
          ))}
        </>
      )}

      {/* 100% Full-surface move zone: active for non-hollow elements (text & images) when not actively typing */}
      {!isExporting && !isPreviewMode && !el.isLocked && !isEditingText && !isHollowFrame && (
        <div
          data-dnd-overlay="true"
          className="absolute inset-0 z-40 cursor-move"
          style={{
            touchAction: 'none',
            background: 'transparent',
            backgroundColor: 'transparent',
            border: 'none',
            boxShadow: 'none'
          }}
          onClick={(e) => {
            e.stopPropagation();
            if (onSelectClick) onSelectClick(e);
          }}
          onDoubleClick={(e) => {
             e.stopPropagation();
             if (onDoubleClick) onDoubleClick(e);
          }}
          onPointerDown={(e) => {
            e.stopPropagation();
            if (onSelectPointerDown) onSelectPointerDown(e);
            if (!dragDisabled && onStartDrag) onStartDrag(e);
          }}
        />
      )}
    </div>
  );
};

function DraggableSignatureNode({ sig, zoom, isSelected, isExporting, isPreviewMode, editorMode, onSelectClick, onSelectPointerDown, onStartDrag, children }: any) {
  const { setNodeRef, transform } = useDraggable({
    disabled: true,
    id: `signature-${sig.id}`,
    data: { type: 'signature', signature: sig }
  });

  const style: React.CSSProperties = {
    position: 'absolute',
    left: `${sig.x}%`,
    top: `${sig.y}%`,
    width: `${sig.width}px`,
    height: `${sig.height}px`,
    zIndex: isSelected ? 1000 : 900, // Signatures MUST ALWAYS sit on top of all document elements!
    transform: transform
      ? `translate3d(${transform.x / zoom}px, ${transform.y / zoom}px, 0) rotate(${sig.rotation || 0}deg)`
      : `rotate(${sig.rotation || 0}deg)`,
    pointerEvents: (isExporting || isPreviewMode) ? 'none' : 'auto',
    touchAction: 'none'
  };

  const borderClasses = (isExporting || isPreviewMode)
    ? ""
    : isSelected
      ? "outline outline-2 outline-blue-500 ring-4 ring-blue-400/25 shadow-md"
      : "cursor-pointer hover:outline hover:outline-1.5 hover:outline-blue-400/50";

  return (
    <div
      ref={setNodeRef}
      id={`canvas-signature-${sig.id}`}
      data-sig-id={sig.id}
      className={`absolute group transition-shadow duration-150 ${borderClasses}`}
      style={style}
      onClick={(e) => {
        e.stopPropagation();
        if (onSelectClick) onSelectClick(e);
      }}
      onPointerDown={(e) => {
        e.stopPropagation();
        if (onSelectPointerDown) onSelectPointerDown(e);
      }}
    >
      {children}

      {/* 100% Full-surface move zone for signatures: effortlessly drag and reposition */}
      {!isExporting && !isPreviewMode && (
        <div
          data-sig-id={sig.id}
          data-dnd-overlay="true"
          className="absolute inset-0 z-40 cursor-move"
          style={{ touchAction: 'none' }}
          onClick={(e) => {
            e.stopPropagation();
            if (onSelectClick) onSelectClick(e);
          }}
          onPointerDown={(e) => {
            e.stopPropagation();
            if (onSelectPointerDown) onSelectPointerDown(e);
            if (onStartDrag) onStartDrag(e);
          }}
        />
      )}
    </div>
  );
}
// -----------------------

// --- SVG Text & Style Manipulation Helpers ---
const getSvgTexts = (svg: string): string[] => {
  const matches = svg.match(/<text[^>]*>([\s\S]*?)<\/text>/gi);
  if (!matches) return [];
  return matches.map(m => {
    // Check if there is a nested textPath tag
    const textPathMatch = m.match(/<textPath[^>]*>([\s\S]*?)<\/textPath>/i);
    let inner = "";
    if (textPathMatch) {
      inner = textPathMatch[1];
    } else {
      inner = m.replace(/<text[^>]*>/i, "").replace(/<\/text>/i, "");
    }
    return inner.replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();
  });
};

const updateSvgTextAt = (svg: string, index: number, newText: string): string => {
  let count = 0;
  return svg.replace(/<text([^>]*)>([\s\S]*?)<\/text>/gi, (match, attrs, content) => {
    if (count === index) {
      count++;
      // If there is a nested textPath tag, preserve its attributes and replace only the text within
      const textPathMatch = match.match(/<textPath([^>]*)>([\s\S]*?)<\/textPath>/i);
      if (textPathMatch) {
        const textPathAttrs = textPathMatch[1];
        return `<text${attrs}><textPath${textPathAttrs}>${newText}</textPath></text>`;
      } else {
        return `<text${attrs}>${newText}</text>`;
      }
    }
    count++;
    return match;
  });
};

// Helper to extract background color from first <rect> in SVG
const getSvgBgColor = (svg: string): string => {
  if (!svg || typeof svg !== "string") return "#0f172a";
  const rectMatch = svg.match(/<rect[^>]*fill="([^"]+)"[^>]*>/i);
  if (rectMatch && rectMatch[1] && rectMatch[1] !== "none") {
    return rectMatch[1];
  }
  return "#0f172a";
};

// Helper to update fill color of vector shapes (rect, circle, polygon, path, ellipse) with gradient & custom color support
const updateSvgShapeFill = (svg: string, fillColor: string): string => {
  if (!svg || typeof svg !== "string") return svg;
  
  // 1. Gradients support
  if (fillColor && (fillColor.includes('gradient') || fillColor.includes('linear-gradient') || fillColor.includes('radial-gradient'))) {
    const gradId = 'svg_grad_' + Math.random().toString(36).substring(2, 9);
    
    // Extract hex / rgb colors from linear-gradient string
    const colorMatches = fillColor.match(/(#[0-9a-fA-F]{3,8}|rgba?\([^)]+\)|hsla?\([^)]+\))/gi) || [];
    let stopsHtml = "";
    if (colorMatches.length >= 2) {
      const step = 100 / (colorMatches.length - 1);
      stopsHtml = colorMatches.map((col, idx) => {
        const offset = Math.round(idx * step);
        return `<stop offset="${offset}%" stop-color="${col}" />`;
      }).join('');
    } else {
      stopsHtml = `<stop offset="0%" stop-color="#bf953f" /><stop offset="50%" stop-color="#fcf6ba" /><stop offset="100%" stop-color="#b38728" />`;
    }

    const defsBlock = `<defs><linearGradient id="${gradId}" x1="0%" y1="0%" x2="100%" y2="100%">${stopsHtml}</linearGradient></defs>`;
    
    // Strip old defs if any and prepend new defs
    let cleanedSvg = svg.replace(/<defs>[\s\S]*?<\/defs>/gi, '');
    cleanedSvg = cleanedSvg.replace(/<svg([^>]*)>/i, `<svg$1>${defsBlock}`);

    return cleanedSvg.replace(/<(rect|circle|polygon|ellipse|path)([^>]*)>/gi, (match, tag, attrs) => {
      if (attrs.includes('fill="none"') && (tag === 'path' || tag === 'polygon') && attrs.includes('stroke=')) {
        return match;
      }
      if (attrs.includes('fill=')) {
        return `<${tag}${attrs.replace(/fill="[^"]*"/i, `fill="url(#${gradId})"`)}>`;
      } else {
        return `<${tag}${attrs} fill="url(#${gradId})">`;
      }
    });
  }

  // 2. Solid color or transparent
  const finalFill = (!fillColor || fillColor === "transparent" || fillColor === "none") ? "none" : fillColor;
  const cleanedSvg = svg.replace(/<defs>[\s\S]*?<\/defs>/gi, '');

  return cleanedSvg.replace(/<(rect|circle|polygon|ellipse|path)([^>]*)>/gi, (match, tag, attrs) => {
    if (attrs.includes('fill="none"') && (tag === 'path' || tag === 'polygon') && attrs.includes('stroke=') && finalFill === "none") {
      return match;
    }
    if (attrs.includes('fill=')) {
      return `<${tag}${attrs.replace(/fill="[^"]*"/i, `fill="${finalFill}"`)}>`;
    } else {
      return `<${tag}${attrs} fill="${finalFill}">`;
    }
  });
};

// Helper to update stroke color across SVG shape elements
const updateSvgShapeStroke = (svg: string, strokeColor: string): string => {
  if (!svg || typeof svg !== "string") return svg;
  const finalStroke = (!strokeColor || strokeColor === "transparent") ? "none" : strokeColor;
  return svg.replace(/<(rect|circle|polygon|ellipse|path|line|polyline)([^>]*)>/gi, (match, tag, attrs) => {
    let updatedAttrs = attrs;
    if (updatedAttrs.includes('stroke=')) {
      updatedAttrs = updatedAttrs.replace(/stroke="[^"]*"/i, `stroke="${finalStroke}"`);
    } else {
      updatedAttrs = `${updatedAttrs} stroke="${finalStroke}"`;
    }
    if (!updatedAttrs.includes('vector-effect=')) {
      updatedAttrs = `${updatedAttrs} vector-effect="non-scaling-stroke"`;
    }
    return `<${tag}${updatedAttrs}>`;
  });
};

// Helper to update stroke-width across SVG shape elements
const updateSvgShapeStrokeWidth = (svg: string, strokeWidth: number): string => {
  if (!svg || typeof svg !== "string") return svg;
  const safeWidth = Math.max(1, strokeWidth);
  return svg.replace(/<(rect|circle|polygon|ellipse|path|line|polyline)([^>]*)>/gi, (match, tag, attrs) => {
    let updatedAttrs = attrs;
    if (!updatedAttrs.includes('vector-effect=')) {
      updatedAttrs = `${updatedAttrs} vector-effect="non-scaling-stroke"`;
    }
    if (updatedAttrs.includes('stroke-width=')) {
      updatedAttrs = updatedAttrs.replace(/stroke-width="[^"]*"/i, `stroke-width="${safeWidth}"`);
    } else {
      updatedAttrs = `${updatedAttrs} stroke-width="${safeWidth}"`;
    }
    if (updatedAttrs.includes('stroke="none"') || !updatedAttrs.includes('stroke=')) {
      updatedAttrs = updatedAttrs.replace(/stroke="[^"]*"/i, '').trim() + ' stroke="#0f172a"';
    }
    return `<${tag}${updatedAttrs}>`;
  });
};

// Helper to update corner radius on rect tags in SVG
const updateSvgShapeCornerRadius = (svg: string, radius: number): string => {
  if (!svg || typeof svg !== "string") return svg;
  return svg.replace(/<rect([^>]*)>/gi, (match, attrs) => {
    let updatedAttrs = attrs;
    if (updatedAttrs.includes('rx=')) {
      updatedAttrs = updatedAttrs.replace(/rx="[^"]*"/i, `rx="${radius}"`);
    } else {
      updatedAttrs = `${updatedAttrs} rx="${radius}"`;
    }
    if (updatedAttrs.includes('ry=')) {
      updatedAttrs = updatedAttrs.replace(/ry="[^"]*"/i, `ry="${radius}"`);
    } else {
      updatedAttrs = `${updatedAttrs} ry="${radius}"`;
    }
    return `<rect${updatedAttrs}>`;
  });
};

// Helper to update ONLY the outer/first background rect fill in an SVG
const updateSvgBgColor = (svg: string, newBgColor: string): string => {
  if (!svg || typeof svg !== "string") return svg;
  let replaced = false;
  return svg.replace(/<rect([^>]*)>/i, (match, attrs) => {
    if (replaced) return match;
    replaced = true;
    if (attrs.includes('fill=')) {
      return `<rect${attrs.replace(/fill="[^"]*"/i, `fill="${newBgColor}"`)}>`;
    } else {
      return `<rect${attrs} fill="${newBgColor}">`;
    }
  });
};

// Helper to update font family across all <text> tags in SVG
const updateSvgFontFamily = (svg: string, fontFamily: string): string => {
  if (!svg || typeof svg !== "string") return svg;
  return svg.replace(/<text([^>]*)>/gi, (match, attrs) => {
    if (attrs.includes('font-family=')) {
      return `<text${attrs.replace(/font-family="[^"]*"/i, `font-family="${fontFamily}, sans-serif"`)}>`;
    } else {
      return `<text${attrs} font-family="${fontFamily}, sans-serif">`;
    }
  });
};

// Helper to update text fill color across all <text> tags in SVG
const updateSvgTextColor = (svg: string, textColor: string): string => {
  if (!svg || typeof svg !== "string") return svg;
  return svg.replace(/<text([^>]*)>/gi, (match, attrs) => {
    if (attrs.includes('fill=')) {
      return `<text${attrs.replace(/fill="[^"]*"/i, `fill="${textColor}"`)}>`;
    } else {
      return `<text${attrs} fill="${textColor}">`;
    }
  });
};

// Helper to update stroke color across SVG elements
const updateSvgStrokeColor = (svg: string, strokeColor: string): string => {
  if (!svg || typeof svg !== "string") return svg;
  return svg.replace(/stroke="[^"]*"/gi, `stroke="${strokeColor}"`);
};

interface HistoryModalProps {
  versions: any[];
  doc: SmartDocument;
  onClose: () => void;
  onRestoreVersion: (version: any) => void;
}

function HistoryModal({ versions, doc, onClose, onRestoreVersion }: HistoryModalProps) {
  return (
    <div className="fixed inset-0 z-[100] bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg overflow-hidden flex flex-col">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
          <h2 className="text-lg font-bold text-slate-800 flex items-center">
            <RotateCw className="mr-2 text-blue-500" size={20} />
            Historique des versions
          </h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700 bg-white rounded-full p-1 shadow-sm border border-slate-200">
            <X size={18} />
          </button>
        </div>
        <div className="p-6 overflow-y-auto max-h-[60vh]">
          {versions.length === 0 ? (
            <div className="text-center text-slate-500 py-8 text-sm">
              Aucune sauvegarde automatique disponible.
            </div>
          ) : (
            <div className="space-y-4">
              {versions.map((version, idx) => (
                <div key={idx} className="flex items-center justify-between p-4 border border-slate-200 rounded-xl hover:border-blue-300 hover:bg-blue-50/50 transition-colors">
                  <div>
                    <div className="font-bold text-slate-800 text-sm">
                      Version du {new Date(version.timestamp).toLocaleDateString('fr-FR')}
                    </div>
                    <div className="text-xs text-slate-500 mt-1">
                      à {new Date(version.timestamp).toLocaleTimeString('fr-FR')}
                    </div>
                  </div>
                  <button 
                    onClick={() => {
                      if (confirm("Voulez-vous vraiment restaurer cette version ?")) {
                        onRestoreVersion(version);
                        onClose();
                      }
                    }}
                    className="px-4 py-2 bg-white border border-slate-200 rounded-lg text-xs font-bold text-blue-600 shadow-sm hover:bg-blue-50"
                  >
                    Restaurer
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface PageSorterModalProps {
  initialPages: string[];
  onClose: () => void;
  onApply: (items: string[]) => void;
  onRepaginate: () => void;
  t: (key: string) => string;
}

function PageSorterModal({ initialPages, onClose, onApply, onRepaginate, t }: PageSorterModalProps) {
  const [items, setItems] = useState(initialPages);
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);

  const handleDrop = (e: React.DragEvent, dropIdx: number) => {
    if (draggedIdx === null) return;
    const newItems = [...items];
    const [moved] = newItems.splice(draggedIdx, 1);
    newItems.splice(dropIdx, 0, moved);
    setItems(newItems);
    setDraggedIdx(null);
  };

  return (
    <div className="fixed inset-0 bg-black/60 z-[9999] flex items-center justify-center p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-5xl flex flex-col max-h-[90vh]">
        <div className="p-4 border-b flex justify-between items-center">
          <h2 className="font-bold text-xl text-slate-800">Organiser les pages</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600">
            <X />
          </button>
        </div>
        <div className="p-6 flex-1 overflow-y-auto bg-slate-100 flex flex-wrap gap-6 items-start justify-center">
          {items.map((html, i) => (
             <div 
               key={i} 
               draggable 
               onDragStart={() => setDraggedIdx(i)}
               onDragOver={e => e.preventDefault()}
               onDrop={e => handleDrop(e, i)}
               className="relative w-48 h-[270px] bg-white border-2 border-slate-200 rounded-lg shadow-sm cursor-move hover:border-blue-400 transition-colors overflow-hidden group"
             >
                <div className="absolute top-2 left-2 bg-blue-600 text-white rounded-md px-2 py-1 flex items-center justify-center font-bold text-xs z-10 shadow-sm">
                  Page {i + 1}
                </div>
                <div className="absolute inset-0 pointer-events-none p-4" style={{ transform: 'scale(0.19)', transformOrigin: 'top left', width: '800px', height: '1122px' }}>
                  <div dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(html) }} className="whitespace-normal break-words" style={{ wordBreak: 'break-word', whiteSpace: 'pre-wrap', fontFamily: 'Inter', fontSize: '14px' }} />
                </div>
                <div className="absolute inset-0 bg-blue-500/0 group-hover:bg-blue-500/10 transition-colors pointer-events-none" />
             </div>
          ))}
        </div>
        <div className="p-4 border-t flex justify-between bg-white rounded-b-xl">
           <button onClick={() => { onRepaginate(); onClose(); }} className="bg-slate-200 text-slate-700 hover:bg-slate-300 font-bold px-4 py-2 rounded-lg flex items-center space-x-2">
             <Sparkles size={16} /> <span>{t("common.autoDistribution")}</span>
           </button>
           <button onClick={() => { onApply(items); onClose(); }} className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-6 py-2 rounded-lg">
             Appliquer l'ordre
           </button>
        </div>
      </div>
    </div>
  );
}

export default function DocumentEditor({
  document: doc,
  saveStatus = "saved",
  lastSavedTime,
  onChangeContent,
  onChangeTitle,
  onChangeCoverImage,
  onChangeDocument,
  onRequestUpgrade,
  onUpdateSignatures,
  onUpdateContentAndSignatures,
  activeSignatureId,
  onActivePageChange,
  onClearActiveSignature,
  leftToolbarControls,
  rightToolbarControls,
  onUpdateStyle,
  isFullscreen = false,
  onToggleFullscreen,
  selectedElementIds: propSelectedElementIds,
  onSelectElements,
  onOpenAdministrativeBinder,
  onOpenPdfImport,
  onOpenSimplifySign,
  onSendToMailMerge
}: DocumentEditorProps) {
  const [internalSelectedElementIds, setInternalSelectedElementIds] = useState<string[]>([]);
  const selectedElementIds = propSelectedElementIds !== undefined ? propSelectedElementIds : internalSelectedElementIds;
  const setSelectedElementIds = (ids: string[] | ((prev: string[]) => string[])) => {
    const nextIds = typeof ids === 'function' ? ids(selectedElementIds) : ids;
    if (onSelectElements) {
      onSelectElements(nextIds);
    }
    setInternalSelectedElementIds(nextIds);
  };

  // Parse pages from doc.content JSON string array with high-performance memoization
  const pages: string[] = useMemo(() => {
    const sanitizePageEntry = (raw: string): string => {
      if (!raw) return "";
      const trimmed = (raw || "").trim();
      const stripped = trimmed.replace(/<[^>]*>/g, '').trim();
      if (
        stripped === '[""]' ||
        stripped === "['']" ||
        stripped === '["[\\"\\"]"]' ||
        stripped === '""' ||
        stripped === "[]" ||
        stripped === '[" "]' ||
        stripped === "[' ']" ||
        stripped === '[object Object]'
      ) {
        return "";
      }
      if (
        trimmed === '[""]' ||
        trimmed === "['']" ||
        trimmed === '["[\\"\\"]"]' ||
        trimmed === '""' ||
        trimmed === "[]"
      ) {
        return "";
      }
      return raw;
    };

    let parsedPages: string[] = [];
    try {
      const parsed = JSON.parse(doc.content);
      if (Array.isArray(parsed) && parsed.length > 0) {
        parsedPages = parsed.map(p => {
          if (typeof p === "string") return sanitizePageEntry(p);
          if (Array.isArray(p) && p.length === 1 && typeof p[0] === "string") return sanitizePageEntry(p[0]);
          return p ? sanitizePageEntry(JSON.stringify(p)) : "";
        });
      } else {
        parsedPages = [sanitizePageEntry(doc.content || "") || "<p><br/></p>"];
      }
    } catch (e) {
      parsedPages = [sanitizePageEntry(doc.content || "") || "<p><br/></p>"];
    }

    if (parsedPages.length === 0) {
      parsedPages = ["<p><br/></p>"];
    }

    const bgCount = doc.pageBackgrounds?.length || 0;
    const dimCount = doc.pageDimensions?.length || 0;
    const textLayerCount = doc.pageTextLayers?.length || 0;
    const imageLayerCount = doc.pageImageLayers?.length || 0;
    const maxElementPageIndex = (doc.elements || []).reduce((max, el) => Math.max(max, (el.pageIndex !== undefined ? el.pageIndex : 0) + 1), 0);
    const maxSigPageIndex = (doc.signatures || []).reduce((max, sig) => Math.max(max, (sig.pageIndex !== undefined ? sig.pageIndex : 0) + 1), 0);

    const totalKnownPages = Math.max(
      1,
      parsedPages.length,
      bgCount,
      dimCount,
      textLayerCount,
      imageLayerCount,
      maxElementPageIndex,
      maxSigPageIndex
    );

    if (parsedPages.length < totalKnownPages) {
      while (parsedPages.length < totalKnownPages) {
        parsedPages.push("<p><br/></p>");
      }
    }
    return parsedPages;
  }, [
    doc.content,
    doc.pageBackgrounds?.length,
    doc.pageDimensions?.length,
    doc.pageTextLayers?.length,
    doc.pageImageLayers?.length,
    doc.elements?.length,
    doc.signatures?.length
  ]);

  const pagesRef = useRef<string[]>(pages);
  pagesRef.current = pages;
  const isTplGestureActiveRef = useRef<boolean>(false);

  const [userForcedWordMode, setUserForcedWordMode] = useState(false);
  useEffect(() => {
    setUserForcedWordMode(false);
  }, [doc.id]);

  const hasAnyRealPdfBackground = useMemo(() => {
    return (doc.pageBackgrounds || []).some(
      bg => Boolean(bg && bg !== '#ffffff' && (bg.startsWith('data:') || bg.startsWith('http') || bg.startsWith('blob:')))
    );
  }, [doc.pageBackgrounds]);

  const isExplicitVisualFrame = Boolean(
    doc.type === "Visuel" ||
    doc.styleSettings?.isVisualMode === true
  );

  const isEffectiveVisualMode = Boolean(
    isExplicitVisualFrame ||
    (hasAnyRealPdfBackground && !userForcedWordMode)
  );

  const { standardDocW, standardDocH } = useMemo(() => {
    const isVisual = isEffectiveVisualMode;
    const docDimensions = doc.pageDimensions || [];
    
    if (isVisual) {
      const allValidHeights = docDimensions.map(d => Number(d?.height)).filter(h => !isNaN(h) && h > 0);
      const allValidWidths = docDimensions.map(d => Number(d?.width)).filter(w => !isNaN(w) && w > 0);
      const maxH = allValidHeights.length > 0 ? Math.max(...allValidHeights) : 1132;
      const maxW = allValidWidths.length > 0 ? Math.max(...allValidWidths) : 800;
      return {
        standardDocH: Number(doc.styleSettings?.visualHeight) || maxH,
        standardDocW: Number(doc.styleSettings?.visualWidth) || maxW,
      };
    }

    // Standard A4 document (Contracts, Letters, Reports, Invoices)
    // 210mm x 297mm at standard web scale = 800px width x 1132px height
    const hasImportedPdfLayers = (doc.pageBackgrounds && doc.pageBackgrounds.length > 0) || (doc.pageTextLayers && doc.pageTextLayers.length > 0);
    if (hasImportedPdfLayers && docDimensions.length > 0) {
      const firstW = Number(docDimensions[0]?.width);
      const firstH = Number(docDimensions[0]?.height);
        return {
          standardDocW: firstW,
          standardDocH: firstH,
        };
    }

    return {
      standardDocW: 800,
      standardDocH: 1132,
    };
  }, [isEffectiveVisualMode, doc.pageDimensions, doc.styleSettings?.visualHeight, doc.styleSettings?.visualWidth, doc.pageBackgrounds?.length, doc.pageTextLayers?.length]);

  const [isExportCardModalOpen, setIsExportCardModalOpen] = useState(false);
  const [shareDownloadModal, setShareDownloadModal] = useState<{
    downloadUrl: string;
    filename: string;
    sizeBytes: number;
  } | null>(null);
  const [croppingElementId, setCroppingElementId] = useState<string | null>(null);
  const [isOcrRunning, setIsOcrRunning] = useState(false);
  const autoHydratedPagesRef = useRef<Set<string>>(new Set());
  const clipboardElementsRef = useRef<DocumentElement[]>([]);
  const [editingCell, setEditingCell] = useState<{ elementId: string; rowIndex: number; colIndex: number } | null>(null);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const snapLockRef = useRef<{ 
    rotLockTime: number, rotLockDeg: number, 
    moveLockTime: number, moveLockTimeX: number, moveLockTimeY: number, moveLockX: number, moveLockY: number 
  }>({ 
    rotLockTime: 0, rotLockDeg: -1, 
    moveLockTime: 0, moveLockTimeX: 0, moveLockTimeY: 0, moveLockX: -1, moveLockY: -1 
  });
  const [guides, setGuides] = useState<{
    v: boolean;
    h: boolean;
    edges: string[];
    xLines: number[];
    yLines: number[];
    pageIndex: number | null;
  }>({ v: false, h: false, edges: [], xLines: [], yLines: [], pageIndex: null });
  const [isDraggingElement, setIsDraggingElement] = useState(false);
  const [elementDragOffset, setElementDragOffset] = useState({ x: 0, y: 0 });
  const [draggedElementId, setDraggedElementId] = useState<string | null>(null);
  const [showResizeHandles, setShowResizeHandles] = useState<boolean>(true);
  const [isGroupManipulationActive, setIsGroupManipulationActive] = useState<boolean>(false);

  const getPageDimPx = (targetPIdx: number) => {
    const pDim = doc.pageDimensions?.[targetPIdx];
    const customVisualW = Number(doc.styleSettings?.visualWidth);
    const customVisualH = Number(doc.styleSettings?.visualHeight);
    const pageWidth = Number(pDim?.width) || (customVisualW > 0 ? customVisualW : 0) || standardDocW || 800;
    const pageHeight = Number(pDim?.height) || (customVisualH > 0 ? customVisualH : 0) || standardDocH || 1122;
    return { pageWidth, pageHeight };
  };

  const computeMagneticSnap = (
    rawXpx: number,
    rawYpx: number,
    width: number,
    height: number,
    targetPIdx: number,
    excludeIds: Set<string>,
    threshold = 8
  ) => {
    const { pageWidth, pageHeight } = getPageDimPx(targetPIdx);
    const marginPx = 64;

    const xCandidates: Array<{ targetX: number; guideX: number; isCenter?: boolean; edge?: string }> = [
      { targetX: pageWidth / 2 - width / 2, guideX: pageWidth / 2, isCenter: true },
      { targetX: marginPx, guideX: marginPx, edge: 'left' },
      { targetX: pageWidth - marginPx - width, guideX: pageWidth - marginPx, edge: 'right' },
    ];
    const yCandidates: Array<{ targetY: number; guideY: number; isCenter?: boolean; edge?: string }> = [
      { targetY: pageHeight / 2 - height / 2, guideY: pageHeight / 2, isCenter: true },
      { targetY: marginPx, guideY: marginPx, edge: 'top' },
      { targetY: pageHeight - marginPx - height, guideY: pageHeight - marginPx, edge: 'bottom' },
    ];

    // Sibling element-to-element magnetic alignment targets (left/center/right & top/middle/bottom)
    const siblings = (doc.elements || []).filter(
      (sib) => (sib.pageIndex || 0) === targetPIdx && !excludeIds.has(sib.id)
    );
    for (const sib of siblings) {
      const sx = ((sib.x || 0) / 100) * pageWidth;
      const sy = ((sib.y || 0) / 100) * pageHeight;
      const sw = sib.width || 0;
      const sh = sib.height || 0;
      const sCx = sx + sw / 2;
      const sCy = sy + sh / 2;
      const sRight = sx + sw;
      const sBottom = sy + sh;

      // X alignments: left-left, left-right, right-left, right-right, center-center
      xCandidates.push(
        { targetX: sx, guideX: sx },
        { targetX: sRight, guideX: sRight },
        { targetX: sx - width, guideX: sx },
        { targetX: sRight - width, guideX: sRight },
        { targetX: sCx - width / 2, guideX: sCx }
      );
      // Y alignments: top-top, top-bottom, bottom-top, bottom-bottom, middle-middle
      yCandidates.push(
        { targetY: sy, guideY: sy },
        { targetY: sBottom, guideY: sBottom },
        { targetY: sy - height, guideY: sy },
        { targetY: sBottom - height, guideY: sBottom },
        { targetY: sCy - height / 2, guideY: sCy }
      );
    }

    let snappedXpx = rawXpx;
    let bestDx = threshold + 1;
    let bestXMatch: (typeof xCandidates)[number] | null = null;
    for (const cand of xCandidates) {
      const dx = Math.abs(rawXpx - cand.targetX);
      if (dx <= threshold && dx < bestDx) {
        bestDx = dx;
        bestXMatch = cand;
        snappedXpx = cand.targetX;
      }
    }

    let snappedYpx = rawYpx;
    let bestDy = threshold + 1;
    let bestYMatch: (typeof yCandidates)[number] | null = null;
    for (const cand of yCandidates) {
      const dy = Math.abs(rawYpx - cand.targetY);
      if (dy <= threshold && dy < bestDy) {
        bestDy = dy;
        bestYMatch = cand;
        snappedYpx = cand.targetY;
      }
    }

    const edges: string[] = [];
    const xLines: number[] = [];
    const yLines: number[] = [];
    const isCenterV = Boolean(bestXMatch?.isCenter);
    const isCenterH = Boolean(bestYMatch?.isCenter);

    if (bestXMatch) {
      if (bestXMatch.edge) edges.push(bestXMatch.edge);
      else if (!bestXMatch.isCenter) xLines.push(Math.round(bestXMatch.guideX));
    }
    if (bestYMatch) {
      if (bestYMatch.edge) edges.push(bestYMatch.edge);
      else if (!bestYMatch.isCenter) yLines.push(Math.round(bestYMatch.guideY));
    }

    return {
      snappedXpx,
      snappedYpx,
      v: isCenterV,
      h: isCenterH,
      edges,
      xLines,
      yLines,
      pageWidth,
      pageHeight,
    };
  };

    const handleDragStart = (event: any) => {
    if (typeof navigator !== "undefined" && navigator.vibrate) {
      navigator.vibrate(50);
    }
  };

  const handleDragMove = (event: DragMoveEvent) => {
    if (!snapEnabled) {
       setGuides({ v: false, h: false, edges: [], xLines: [], yLines: [], pageIndex: null });
       return;
    }
    const { active, delta } = event;
    const isElement = active.data.current?.type === 'element';
    const isSig = active.data.current?.type === 'signature';
    if (!isElement && !isSig) return;

    const obj = isElement ? active.data.current.element : active.data.current.signature;
    if (isElement && obj?.isLocked) return;

    const targetPIdx = obj?.pageIndex ?? 0;
    const { pageWidth, pageHeight } = getPageDimPx(targetPIdx);
    const rawXpx = ((obj.x || 0) / 100) * pageWidth + delta.x / zoom;
    const rawYpx = ((obj.y || 0) / 100) * pageHeight + delta.y / zoom;
    const width = obj.width || 0;
    const height = obj.height || 0;

    const excludeIds = new Set<string>(isElement ? [obj.id, ...selectedElementIds] : []);
    const snap = computeMagneticSnap(rawXpx, rawYpx, width, height, targetPIdx, excludeIds, 8);

    setGuides(prev => {
      const sig = `${snap.v}|${snap.h}|${snap.edges.join(',')}|${snap.xLines.join(',')}|${snap.yLines.join(',')}|${targetPIdx}`;
      const prevSig = `${prev.v}|${prev.h}|${prev.edges.join(',')}|${prev.xLines.join(',')}|${prev.yLines.join(',')}|${prev.pageIndex}`;
      if (sig === prevSig) return prev;

      if (
        (snap.v && !prev.v) ||
        (snap.h && !prev.h) ||
        snap.edges.length > prev.edges.length ||
        snap.xLines.length > prev.xLines.length ||
        snap.yLines.length > prev.yLines.length
      ) {
        if (navigator.vibrate) navigator.vibrate(15);
      }

      return {
        v: snap.v,
        h: snap.h,
        edges: snap.edges,
        xLines: snap.xLines,
        yLines: snap.yLines,
        pageIndex: targetPIdx,
      };
    });
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setGuides({ v: false, h: false, edges: [], xLines: [], yLines: [], pageIndex: null });
    const { active, delta } = event;
    if (!delta.x && !delta.y) return;
    
    const targetPIdx = (active.data.current?.element?.pageIndex !== undefined) ? active.data.current.element.pageIndex : (active.data.current?.signature?.pageIndex || 0);
    const { pageWidth, pageHeight } = getPageDimPx(targetPIdx);

    if (active.data.current?.type === 'element') {
      const el = active.data.current.element;
      if (el?.isLocked) return;
      
      const isSelectedGroup = selectedElementIds.includes(el.id);
      const baseTargets = isSelectedGroup ? selectedElementIds : [el.id];
      const shouldIncludeGroupSiblings = isGroupManipulationActive || selectedElementIds.length > 1;
      const activeGroupIds = new Set(
        shouldIncludeGroupSiblings
          ? (doc.elements || [])
              .filter(item => baseTargets.includes(item.id) && item.groupId && !item.isLocked)
              .map(item => item.groupId as string)
          : []
      );
      const targets = Array.from(
        new Set([
          ...baseTargets,
          ...(doc.elements || [])
            .filter(item => item.pageIndex === el.pageIndex && item.groupId && activeGroupIds.has(item.groupId) && !item.isLocked)
            .map(item => item.id)
        ])
      );
      const excludeSet = new Set(targets);
      
      const updated = (doc.elements || []).map(e => {
         if (targets.includes(e.id)) {
            if (e.isLocked) return e;
            let targetXpx = (e.x / 100) * pageWidth + (delta.x / zoom);
            let targetYpx = (e.y / 100) * pageHeight + (delta.y / zoom);
            
            if (snapEnabled && targets.length === 1) {
              const snap = computeMagneticSnap(
                targetXpx,
                targetYpx,
                e.width || 0,
                e.height || 0,
                targetPIdx,
                excludeSet,
                8
              );
              targetXpx = snap.snappedXpx;
              targetYpx = snap.snappedYpx;
            }

            let newX = (targetXpx / pageWidth) * 100;
            let newY = (targetYpx / pageHeight) * 100;
            
            // Relaxed limits on drop
            newX = Math.max(-10, Math.min(110, newX));
            newY = Math.max(-10, Math.min(110, newY));
            return { ...e, x: newX, y: newY };
         }
         return e;
      });
      if (onChangeDocument) {
        if (el.id?.startsWith('el_pdf_') && !el.erasedFromBackground && doc.pageBackgrounds?.[el.pageIndex]) {
          const origBox = el.originalBox || {
            x: (el.x / 100) * pageWidth,
            y: (el.y / 100) * pageHeight,
            width: el.width || 100,
            height: el.height || 24
          };
          const updatedWithErasedFlag = updated.map(item =>
            item.id === el.id ? { ...item, erasedFromBackground: true } : item
          );
          eraseRectFromPageBackground(
            el.pageIndex,
            origBox.x,
            origBox.y,
            origBox.width,
            origBox.height,
            pageWidth,
            pageHeight,
            el.parentFrameBox
          ).then((newBgs) => {
            onChangeDocument({
              ...doc,
              elements: updatedWithErasedFlag,
              pageBackgrounds: newBgs || doc.pageBackgrounds
            });
          }).catch(() => {
            onChangeDocument({ ...doc, elements: updatedWithErasedFlag });
          });
        } else {
          onChangeDocument({ ...doc, elements: updated });
        }
      }
    }
    else if (active.data.current?.type === 'signature') {
      const sig = active.data.current.signature;
      
      const deltaXPercent = ((delta.x / zoom) / pageWidth) * 100;
      const deltaYPercent = ((delta.y / zoom) / pageHeight) * 100;
      
      let newX = sig.x + deltaXPercent;
      let newY = sig.y + deltaYPercent;
      

      const widthPercent = ((sig.width || 0) / pageWidth) * 100;
      const heightPercent = ((sig.height || 0) / pageHeight) * 100;
      const maxX = Math.max(0, 100 - widthPercent);
      const maxY = Math.max(0, 100 - heightPercent);
      newX = Math.max(0, Math.min(maxX, newX));
      newY = Math.max(0, Math.min(maxY, newY));
      
      const updated = doc.signatures.map(s => s.id === sig.id ? { ...s, x: newX, y: newY } : s);
      onUpdateSignatures(updated);
    }
  };

  // --- End DND-KIT ---

  const [showVGuide, setShowVGuide] = useState(false);
  const [showHGuide, setShowHGuide] = useState(false);
  const [draggedPageIndex, setDraggedPageIndex] = useState<number | null>(null);

  const [selectedSigId, setSelectedSigId] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const dragOffsetRef = useRef({ x: 0, y: 0 });
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 5,
      },
    })
  );

  const [zoom, setZoom] = useState(() => {
    if (typeof window !== "undefined") {
      const isMobile = window.innerWidth < 768;
      if (isMobile) {
        const avail = Math.max(140, window.innerWidth - 64 - 16);
        return Math.max(0.18, Math.min(1.0, Number(((avail / 850) * 0.93).toFixed(2))));
      }
    }
    return 1;
  });
  const zoomRef = useRef(zoom);
  const isZoomManuallySet = useRef(false);
  useEffect(() => { zoomRef.current = zoom; }, [zoom]);

  const topbarScrollRef = useRef<HTMLDivElement>(null);
  const bottomToolbarScrollRef = useRef<HTMLDivElement>(null);

  const scrollTopbar = (direction: 'left' | 'right') => {
    if (topbarScrollRef.current) {
      topbarScrollRef.current.scrollBy({
        left: direction === 'left' ? -260 : 260,
        behavior: 'smooth'
      });
    }
  };

  const scrollBottomToolbar = (direction: 'left' | 'right') => {
    if (bottomToolbarScrollRef.current) {
      bottomToolbarScrollRef.current.scrollBy({
        left: direction === 'left' ? -260 : 260,
        behavior: 'smooth'
      });
    }
  };

  const handleToolbarWheel = (e: React.WheelEvent<HTMLDivElement>, ref: React.RefObject<HTMLDivElement>) => {
    if (!ref.current) return;
    // Map vertical mouse wheel to horizontal scroll only if there is no horizontal delta
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && e.deltaY !== 0) {
      ref.current.scrollLeft += e.deltaY;
    }
  };

  



useEffect(() => {
    const wrapper = document.getElementById("document-wrapper");
    if (!wrapper) return;
    const handleWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        isZoomManuallySet.current = true; setZoom(z => {
           let delta = e.deltaY * -0.002;
           return Math.min(Math.max(0.1, z + delta), 3);
        });
      }
    };
    wrapper.addEventListener("wheel", handleWheel, { passive: false });
    return () => {
      wrapper.removeEventListener("wheel", handleWheel);
    };
  }, []);

  const [isMobileWidth, setIsMobileWidth] = useState(false);
  const draggedSigPosRef = useRef<{id: string, x: number, y: number} | null>(null);
  const draggedElementPosRef = useRef<{id: string, x: number, y: number} | null>(null);

  const [isExporting, setIsExporting] = useState(false);
  const [editingShapeId, setEditingShapeId] = useState<string | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const abortExportRef = useRef(false);
  const [exportProgress, setExportProgress] = useState<string | null>(null);
  const [isPreviewMode, setIsPreviewMode] = useState(false);
  const [isDraftMode, setIsDraftMode] = useState(false);
  const [isGeneratingCover, setIsGeneratingCover] = useState(false);
  const [showFlipbook, setShowFlipbook] = useState(false);
  const [activePageIndexLocal, setActivePageIndexLocal] = useState<number>(0);
  const currentSafePageIdx = Math.min(Math.max(0, activePageIndexLocal), Math.max(0, pages.length - 1));
  const activePageElements = useMemo(() => {
    return (doc.elements || []).filter(el => (el.pageIndex !== undefined ? el.pageIndex : 0) === currentSafePageIdx);
  }, [doc.elements, currentSafePageIdx]);
  
  useEffect(() => {
    const pageEl = document.getElementById(`document-page-container-${activePageIndexLocal}`);
    if (pageEl) {
       const container = document.querySelector('.document-scroll-container');
       if (container) {
          const pageRect = pageEl.getBoundingClientRect();
          const containerRect = container.getBoundingClientRect();
          if (pageRect.bottom > containerRect.bottom || pageRect.top < containerRect.top) {
             pageEl.scrollIntoView({ behavior: 'auto', block: 'nearest' });
          }
       }
    }
  }, [activePageIndexLocal]);
  const [repaginateToken, setRepaginateToken] = useState<string>("");
  const cursorToRestoreRef = useRef<string | null>(null);
  const [pageToDelete, setPageToDelete] = useState<number | null>(null);
  const [showMinPageWarning, setShowMinPageWarning] = useState(false);
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [showCoverModal, setShowCoverModal] = useState(false);
  const [showTemplateCustomizerModal, setShowTemplateCustomizerModal] = useState(false);
  const [showAiTableModal, setShowAiTableModal] = useState(false);
  const [editingTableElementId, setEditingTableElementId] = useState<string | null>(null);
  const [targetPageIdxForTable, setTargetPageIdxForTable] = useState<number | null>(null);
  const [showBillingHelp, setShowBillingHelp] = useState(false);

  const [selectedPageToSign, setSelectedPageToSign] = useState<number>(0);

  // Keyboard Shortcuts (Ctrl+P)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p' && !e.shiftKey) {
        e.preventDefault();
        setShowPrintModal(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
    setSelectedPageToSign(activePageIndexLocal);
  }, [activePageIndexLocal]);

  // Canvas Stretching & Resizing state for Visual Graphic mode (Canva Pro / Document Model)
  const [isResizingCanvas, setIsResizingCanvas] = useState<{ mode: 'width' | 'height' | 'both' | 'e' | 'w' | 's' | 'n' | 'se' | 'sw' | 'ne' | 'nw', startX: number, startY: number, startW: number, startH: number } | null>(null);

  const handleStartCanvasResize = (e: React.PointerEvent, mode: 'width' | 'height' | 'both' | 'e' | 'w' | 's' | 'n' | 'se' | 'sw' | 'ne' | 'nw') => {
    e.stopPropagation();
    e.preventDefault();
    const currentW = doc.styleSettings?.visualWidth || 1080;
    const currentH = doc.styleSettings?.visualHeight || 1080;
    const startX = e.clientX;
    const startY = e.clientY;
    
    setIsResizingCanvas({
      mode,
      startX,
      startY,
      startW: currentW,
      startH: currentH
    });

    let rafId: number | null = null;
    let pendingW = currentW;
    let pendingH = currentH;

    const handlePointerMove = (eMove: PointerEvent) => {
      const deltaX = (eMove.clientX - startX) / zoom;
      const deltaY = (eMove.clientY - startY) / zoom;
      let newW = currentW;
      let newH = currentH;
      const m = mode;
      if (m === 'e' || m === 'width') {
        newW = Math.max(200, Math.min(4000, Math.round(currentW + deltaX)));
      } else if (m === 'w') {
        newW = Math.max(200, Math.min(4000, Math.round(currentW - deltaX)));
      } else if (m === 's' || m === 'height') {
        newH = Math.max(200, Math.min(4000, Math.round(currentH + deltaY)));
      } else if (m === 'n') {
        newH = Math.max(200, Math.min(4000, Math.round(currentH - deltaY)));
      } else if (m === 'se' || m === 'both') {
        newW = Math.max(200, Math.min(4000, Math.round(currentW + deltaX)));
        newH = Math.max(200, Math.min(4000, Math.round(currentH + deltaY)));
      } else if (m === 'sw') {
        newW = Math.max(200, Math.min(4000, Math.round(currentW - deltaX)));
        newH = Math.max(200, Math.min(4000, Math.round(currentH + deltaY)));
      } else if (m === 'ne') {
        newW = Math.max(200, Math.min(4000, Math.round(currentW + deltaX)));
        newH = Math.max(200, Math.min(4000, Math.round(currentH - deltaY)));
      } else if (m === 'nw') {
        newW = Math.max(200, Math.min(4000, Math.round(currentW - deltaX)));
        newH = Math.max(200, Math.min(4000, Math.round(currentH - deltaY)));
      }
      
      pendingW = newW;
      pendingH = newH;
      
      if (rafId === null) {
        rafId = requestAnimationFrame(() => {
          rafId = null;
          setResizingBadge({ id: 'canvas', w: pendingW, h: pendingH });
        });
      }
    };

    const handlePointerUp = () => {
      setResizingBadge(null);
      setIsResizingCanvas(null);
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (onUpdateStyle) {
        onUpdateStyle({
          ...doc.styleSettings,
          visualWidth: pendingW,
          visualHeight: pendingH,
          visualFormat: 'custom'
        });
      }
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
  };


  // Export event listener for VisualPanel and other modules
  useEffect(() => {
    const handleTriggerExport = (e: any) => {
      if (e.detail && e.detail.format) {
        handleExport(e.detail.format);
      }
    };
    window.addEventListener("trigger-doc-export", handleTriggerExport);
    return () => window.removeEventListener("trigger-doc-export", handleTriggerExport);
  }, [doc, activePageIndexLocal]);

  // Local state for cover page text to prevent rapid database writes and lost focus
  const [coverSubtitle, setCoverSubtitle] = useState("");
  const [coverCompanyName, setCoverCompanyName] = useState("");
  const [coverDate, setCoverDate] = useState("");
  const [coverDocType, setCoverDocType] = useState("");
  const [coverImage, setCoverImage] = useState("");
  const [showFormatPopover, setShowFormatPopover] = useState(false);
  const [activeFormatPresetId, setActiveFormatPresetId] = useState<string>("");
  const [selectedTplLayerInfo, setSelectedTplLayerInfo] = useState<{
    layerId: string;
    uid: string;
    label: string;
    pageIndex: number;
    kind: "text" | "image" | "shape" | "section";
    box: { x: number; y: number; width: number; height: number };
    fontFamily: string;
    fontSize: number;
    fontWeight: string;
    fontStyle: string;
    textDecoration: string;
    textColor: string;
    bgColor: string;
    borderColor: string;
    borderWidth: number;
    borderRadius: number;
    opacity: number;
    rotation: number;
    showCadrageHandles: boolean;
    textContent?: string;
    colors?: { index: number; label: string; color: string }[];
    activeColorIndex?: number;
  } | null>(null);

  const EDITOR_FORMAT_PRESETS = [
    { id: "business-card", label: "Carte de visite pro", w: 1050, h: 600, icon: "🪪", badge: "RECOMMANDÉ", isVis: true },
    { id: "business-card-vertical", label: "Carte de visite verticale", w: 600, h: 1050, icon: "🪪", badge: "", isVis: true },
    { id: "web-banner", label: "Bannière web", w: 1200, h: 500, icon: "🖥️", badge: "POPULAIRE", isVis: true },
    { id: "linkedin-banner", label: "Bannière LinkedIn", w: 1584, h: 396, icon: "💼", badge: "", isVis: true },
    { id: "youtube-banner", label: "Bannière YouTube", w: 2560, h: 1440, icon: "📺", badge: "", isVis: true },
    { id: "promo-banner", label: "Bannière promo", w: 1200, h: 630, icon: "📢", badge: "", isVis: true },
    { id: "social-square", label: "Post carré", w: 1080, h: 1080, icon: "📱", badge: "", isVis: true },
    { id: "flyer-poster", label: "Affiche flyer", w: 800, h: 1200, icon: "🪧", badge: "", isVis: true },
    { id: "short", label: "Short", w: 1080, h: 1920, icon: "⚡", badge: "", isVis: true },
    { id: "story", label: "Story", w: 1080, h: 1920, icon: "🎬", badge: "POPULAIRE", isVis: true },
    { id: "tiktok", label: "TikTok", w: 1080, h: 1920, icon: "🎵", badge: "", isVis: true },
    { id: "a4", label: "A4 Portrait", w: 800, h: 1122, icon: "📄", badge: "DOCUMENT", isVis: false },
    { id: "a4-landscape", label: "A4 Paysage", w: 1122, h: 800, icon: "📐", badge: "", isVis: true },
    { id: "us-letter", label: "Lettre US", w: 816, h: 1056, icon: "📄", badge: "", isVis: false },
    { id: "a5", label: "A5", w: 560, h: 794, icon: "📓", badge: "", isVis: true },
  ];

  const stretchTemplatePagesToDimensions = (rawPages: string[], newW: number, newH: number): string[] => {
    return rawPages.map((htmlStr) => {
      if (!htmlStr || typeof htmlStr !== "string") return htmlStr;
      if (
        htmlStr.includes('data-simplify-template="true"') ||
        htmlStr.includes("data-tpl-layer=") ||
        htmlStr.includes("Fonds perdus") ||
        htmlStr.includes("box-sizing:border-box")
      ) {
        return htmlStr.replace(
          /^(<div[^>]*style="[^"]*?)min-height:\s*\d+px([^"]*")/i,
          `$1height:100%;min-height:${newH}px;flex:1$2`
        );
      }
      return htmlStr;
    });
  };

  const rgbToHexColor = (rgbStr: string, fallback = "#0f172a"): string => {
    if (!rgbStr) return fallback;
    if (rgbStr.startsWith("#")) return rgbStr.slice(0, 7);
    const m = rgbStr.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/i);
    if (!m) return fallback;
    if (m[4] !== undefined && parseFloat(m[4]) === 0) return fallback;
    const r = Math.max(0, Math.min(255, parseInt(m[1], 10))).toString(16).padStart(2, "0");
    const g = Math.max(0, Math.min(255, parseInt(m[2], 10))).toString(16).padStart(2, "0");
    const b = Math.max(0, Math.min(255, parseInt(m[3], 10))).toString(16).padStart(2, "0");
    return `#${r}${g}${b}`;
  };

  const getSelectedTemplateDomNode = (info = selectedTplLayerInfo): HTMLElement | null => {
    if (!info) return null;
    const editorEl = document.getElementById(`document-page-editor-${info.pageIndex}`);
    if (!editorEl) return null;
    if (info.uid) {
      const byUid = editorEl.querySelector(`[data-tpl-uid="${info.uid}"]`) as HTMLElement | null;
      if (byUid) return byUid;
    }
    if (info.layerId) {
      const byLayer = editorEl.querySelector(`[data-tpl-layer="${info.layerId}"]`) as HTMLElement | null;
      if (byLayer) return byLayer;
    }
    return null;
  };

  const computeTemplateElementBox = (targetEl: HTMLElement, pageIndex: number) => {
    const containerEl =
      document.getElementById(`document-page-inner-container-${pageIndex}`) ||
      document.getElementById(`document-page-editor-${pageIndex}`);
    if (!containerEl) {
      return { x: 20, y: 20, width: 200, height: 80 };
    }
    const rot = parseFloat(targetEl.getAttribute("data-tpl-rot") || "0") || 0;
    const prevTransform = targetEl.style.transform;
    if (rot !== 0) {
      const tx = parseFloat(targetEl.getAttribute("data-tpl-x") || "0") || 0;
      const ty = parseFloat(targetEl.getAttribute("data-tpl-y") || "0") || 0;
      targetEl.style.transform = `translate(${Math.round(tx)}px, ${Math.round(ty)}px)`;
    }
    const cRect = containerEl.getBoundingClientRect();
    const tRect = targetEl.getBoundingClientRect();
    if (rot !== 0) {
      targetEl.style.transform = prevTransform;
    }
    const curZoom = zoom || 1;
    return {
      x: Math.round((tRect.left - cRect.left) / curZoom),
      y: Math.round((tRect.top - cRect.top) / curZoom),
      width: Math.max(22, Math.round(tRect.width / curZoom)),
      height: Math.max(18, Math.round(tRect.height / curZoom)),
    };
  };

  /**
   * Automatically splits mixed icon+text nodes (e.g., "📞 +229...", "✉️ email...", "📍 Cotonou...", "📅 DATE...")
   * into independent selectable DOM spans (`data-tpl-atom="icon"` and `data-tpl-atom="text"`),
   * and ensures images/logos are never grouped with text.
   */
  const ensureAtomicTemplateDom = (editorEl: HTMLElement) => {
    const iconRegex = /^(\s*(?:📞|✉️|✉|📍|🌐|🔗|📅|🎙️|🎙|💼|🎓|✔|✓|★|📺|🎵|⚡|✨|▶|•|☎️|📧|🏠|🏢|🎯|🚀|💡)\s*)(.+)$/u;
    const singleIconOnlyRegex = /^\s*(?:📞|✉️|✉|📍|🌐|🔗|📅|🎙️|🎙|💼|🎓|✔|✓|★|📺|🎵|⚡|✨|▶|•|☎️|📧|🏠|🏢|🎯|🚀|💡)\s*$/u;

    const allNodes = Array.from(editorEl.querySelectorAll("div, p, span, li, td, th, h1, h2, h3, h4"));
    for (const el of allNodes) {
      const htmlEl = el as HTMLElement;
      if (htmlEl.getAttribute("data-tpl-atom")) continue;
      if (htmlEl.closest("svg")) continue;

      // Case A: Element has 1 inline child (span/strong) that is an icon, followed by a raw text node
      if (htmlEl.childNodes.length === 2 && htmlEl.children.length === 1) {
        const firstNode = htmlEl.childNodes[0];
        const secondNode = htmlEl.childNodes[1];
        if (
          firstNode.nodeType === Node.ELEMENT_NODE &&
          secondNode.nodeType === Node.TEXT_NODE &&
          singleIconOnlyRegex.test(firstNode.textContent || "") &&
          (secondNode.textContent || "").trim().length > 0
        ) {
          const iconChild = firstNode as HTMLElement;
          iconChild.setAttribute("data-tpl-atom", "icon");
          iconChild.setAttribute("data-tpl-label", "Icône");
          if (!iconChild.style.display) iconChild.style.display = "inline-block";
          if (!iconChild.style.marginRight) iconChild.style.marginRight = "5px";

          const textSpan = document.createElement("span");
          textSpan.setAttribute("data-tpl-atom", "text");
          textSpan.setAttribute("data-tpl-label", "Texte");
          textSpan.style.display = "inline-block";
          textSpan.textContent = (secondNode.textContent || "").trim();
          htmlEl.replaceChild(textSpan, secondNode);
          continue;
        }
      }

      // Case B: Leaf element with a single text node starting with an icon/emoji + text
      if (htmlEl.children.length === 0 && htmlEl.childNodes.length === 1 && htmlEl.childNodes[0].nodeType === Node.TEXT_NODE) {
        const rawText = htmlEl.textContent || "";
        const match = rawText.match(iconRegex);
        if (match && match[1] && match[2] && match[2].trim().length > 0) {
          const iconStr = match[1].trim();
          const restText = match[2].trim();
          htmlEl.textContent = "";

          const iconSpan = document.createElement("span");
          iconSpan.setAttribute("data-tpl-atom", "icon");
          iconSpan.setAttribute("data-tpl-label", `Icône ${iconStr}`);
          iconSpan.style.display = "inline-block";
          iconSpan.style.marginRight = "6px";
          iconSpan.textContent = iconStr;

          const textSpan = document.createElement("span");
          textSpan.setAttribute("data-tpl-atom", "text");
          textSpan.setAttribute("data-tpl-label", restText.slice(0, 24));
          textSpan.style.display = "inline-block";
          textSpan.textContent = restText;

          htmlEl.appendChild(iconSpan);
          htmlEl.appendChild(textSpan);
        }
      }
    }
  };

  /**
   * Resolves the exact atomic element clicked by the user:
   * - Clicking an image/logo selects ONLY the image (never surrounding text).
   * - Clicking an icon selects ONLY the icon (never the text next to it).
   * - Clicking text inside a section selects ONLY that text element (never the whole section).
   * - Clicking the empty background/padding of a section selects the section itself.
   */
  const resolveAtomicTemplateTarget = (
    rawTarget: HTMLElement,
    editorEl: HTMLElement
  ): { targetEl: HTMLElement; subShape?: Element | null } | null => {
    if (!editorEl.contains(rawTarget) || rawTarget === editorEl) return null;

    // Never frame or select elements on blank pages or plain text documents (non-templates)
    const hasTemplateMarker =
      editorEl.querySelector('[data-simplify-template="true"], [data-tpl-layer], [data-tpl-root]') !== null ||
      /min-height\s*:\s*842px|width\s*:\s*794px|width\s*:\s*1122px|data-simplify-template|data-tpl-root/i.test(editorEl.innerHTML);
    if (!hasTemplateMarker) return null;

    ensureAtomicTemplateDom(editorEl);

    // 1. Decorative SVG / Corner Shape / Colored Wave
    const svgShapeEl = rawTarget.closest("path, circle, rect, polygon, polyline, ellipse") as SVGElement | null;
    const svgRootEl = rawTarget.closest("svg") as unknown as HTMLElement | null;
    if (svgRootEl && editorEl.contains(svgRootEl)) {
      if (svgShapeEl && svgShapeEl.hasAttribute("data-tpl-layer")) {
        return { targetEl: svgShapeEl as unknown as HTMLElement, subShape: svgShapeEl };
      }
      return { targetEl: svgRootEl, subShape: svgShapeEl };
    }

    // 2. Image / Photo / Logo / Avatar (NEVER group with text!)
    const imgEl = rawTarget.closest("img") as HTMLElement | null;
    if (imgEl && editorEl.contains(imgEl)) {
      // Check if parent is a pure image frame with ZERO text content
      const parentEl = imgEl.parentElement;
      if (
        parentEl &&
        parentEl !== editorEl &&
        (parentEl.textContent || "").trim().length === 0 &&
        parentEl.querySelectorAll("img").length === 1
      ) {
        return { targetEl: parentEl };
      }
      return { targetEl: imgEl };
    }

    // 3. Explicit Icon Atom or Text Atom
    const atomEl = rawTarget.closest("[data-tpl-atom]") as HTMLElement | null;
    if (atomEl && editorEl.contains(atomEl)) {
      return { targetEl: atomEl };
    }

    // 4. Check if rawTarget itself is a leaf text element, explicit layer, bordered frame, or colored section
    let curr: HTMLElement | null = rawTarget;
    while (curr && curr !== editorEl) {
      const tag = curr.tagName.toLowerCase();
      const directText = Array.from(curr.childNodes)
        .filter((n) => n.nodeType === Node.TEXT_NODE)
        .map((n) => (n.textContent || "").trim())
        .join("");

      const hasChildImages = curr.querySelectorAll("img, svg").length > 0;
      const childBlocks = Array.from(curr.children).filter((c) => {
        const cTag = c.tagName.toLowerCase();
        return ["div", "p", "h1", "h2", "h3", "h4", "table", "ul", "ol", "section"].includes(cTag);
      });

      // If this element has direct text and no child block containers (or is an inline/heading/paragraph tag without images)
      if (
        !hasChildImages &&
        directText.length > 0 &&
        (childBlocks.length === 0 || ["h1", "h2", "h3", "h4", "p", "span", "strong", "em", "li", "td", "th"].includes(tag))
      ) {
        return { targetEl: curr };
      }

      // If the user clicked directly on an explicit [data-tpl-layer] section/container/frame
      if (curr.hasAttribute("data-tpl-layer") && !curr.hasAttribute("data-simplify-template")) {
        return { targetEl: curr };
      }

      // Check if curr is a visible bordered frame, gradient frame, or colored section container (even without explicit data-tpl-layer)
      if (!curr.hasAttribute("data-simplify-template")) {
        const cs = window.getComputedStyle(curr);
        const bw =
          (parseFloat(cs.borderTopWidth) || 0) +
          (parseFloat(cs.borderRightWidth) || 0) +
          (parseFloat(cs.borderBottomWidth) || 0) +
          (parseFloat(cs.borderLeftWidth) || 0);
        const bg = cs.backgroundColor || "";
        const bgImg = cs.backgroundImage || "";
        const hasVisibleBg =
          bg !== "" &&
          bg !== "transparent" &&
          bg !== "rgba(0, 0, 0, 0)" &&
          bg !== "rgb(255, 255, 255)";
        const hasGradientBg = /gradient\(/i.test(bgImg);
        if (bw > 0 || hasVisibleBg || hasGradientBg) {
          return { targetEl: curr };
        }
      }

      curr = curr.parentElement;
    }

    // Check if the user clicked directly on the outer decorative frame/border of the root template wrapper itself
    const rootTplEl = rawTarget.closest('[data-simplify-template="true"], [data-tpl-root]') as HTMLElement | null;
    if (rootTplEl && editorEl.contains(rootTplEl)) {
      const rootCs = window.getComputedStyle(rootTplEl);
      const rootBw =
        (parseFloat(rootCs.borderTopWidth) || 0) +
        (parseFloat(rootCs.borderRightWidth) || 0) +
        (parseFloat(rootCs.borderBottomWidth) || 0) +
        (parseFloat(rootCs.borderLeftWidth) || 0);
      const rootBgImg = rootCs.backgroundImage || "";
      const rootBg = rootCs.backgroundColor || "";
      const hasRootDecor =
        rootBw > 0 ||
        /gradient\(/i.test(rootBgImg) ||
        (rootBg !== "" && rootBg !== "transparent" && rootBg !== "rgba(0, 0, 0, 0)" && rootBg !== "rgb(255, 255, 255)");
      if (hasRootDecor && (rawTarget === rootTplEl || rawTarget.parentElement === rootTplEl)) {
        return { targetEl: rootTplEl };
      }
    }

    const fallbackLayer = rawTarget.closest("[data-tpl-layer]") as HTMLElement | null;
    if (
      fallbackLayer &&
      editorEl.contains(fallbackLayer) &&
      !fallbackLayer.hasAttribute("data-simplify-template")
    ) {
      return { targetEl: fallbackLayer };
    }

    // Clicked in the empty space ("dans le vide") -> return null so Cadrage disappears
    return null;
  };

  const focusTemplateTextForEditing = (targetEl: HTMLElement, pageIndex: number) => {
    const editorEl = document.getElementById(`document-page-editor-${pageIndex}`);
    if (!editorEl) return;
    if (editorEl.contentEditable !== "true") {
      editorEl.contentEditable = "true";
    }
    // Focus the main page contentEditable container directly so SmoothContentEditable tracks focus properly
    if (document.activeElement !== editorEl) {
      editorEl.focus();
    }
    try {
      const range = document.createRange();
      range.selectNodeContents(targetEl);
      range.collapse(false);
      const sel = window.getSelection();
      if (sel) {
        sel.removeAllRanges();
        sel.addRange(range);
      }
    } catch {}
  };

  const extractTemplateElementColors = (
    targetEl: HTMLElement,
    clickedSubShape?: Element | null,
    defaultBg: string = "#10b981",
    kind: "text" | "image" | "shape" | "section" = "shape"
  ): { colors: { index: number; label: string; color: string }[]; activeColorIndex: number } => {
    // 1. Check for SVG gradient stops or SVG sub-shapes (path, circle, rect, polygon, ellipse, line)
    const isSvg = targetEl.tagName.toLowerCase() === "svg";
    const svgStops = Array.from(targetEl.querySelectorAll("stop")) as SVGStopElement[];
    const subShapes = Array.from(
      targetEl.querySelectorAll("path, circle, rect, polygon, ellipse, line")
    ) as SVGElement[];

    if (isSvg || subShapes.length > 0) {
      const colorsList: { index: number; label: string; color: string }[] = [];
      const allShapes = isSvg && subShapes.length === 0 ? [targetEl as unknown as SVGElement] : subShapes;

      if (svgStops.length > 0 && allShapes.some((s) => (s.getAttribute("fill") || "").startsWith("url(") || (s.getAttribute("stroke") || "").startsWith("url("))) {
        svgStops.slice(0, 5).forEach((stop, idx) => {
          const stopCol = rgbToHexColor(stop.getAttribute("stop-color") || stop.style.stopColor || "", "#1353e8");
          colorsList.push({
            index: idx,
            label: `Dégradé SVG ${idx + 1}`,
            color: stopCol,
          });
        });
        return { colors: colorsList, activeColorIndex: 0 };
      }

      if (allShapes.length > 0) {
        allShapes.forEach((shape, idx) => {
          let shapeColor = "";
          const fillAttr = shape.getAttribute("fill");
          if (fillAttr && fillAttr !== "none" && fillAttr !== "transparent" && !fillAttr.startsWith("url(")) {
            shapeColor = rgbToHexColor(fillAttr, "");
          }
          if (!shapeColor) {
            const strokeAttr = shape.getAttribute("stroke");
            if (strokeAttr && strokeAttr !== "none" && strokeAttr !== "transparent" && !strokeAttr.startsWith("url(")) {
              shapeColor = rgbToHexColor(strokeAttr, "");
            }
          }
          if (!shapeColor && shape.style.fill && shape.style.fill !== "none") {
            shapeColor = rgbToHexColor(shape.style.fill, "");
          }
          if (!shapeColor) {
            const comp = window.getComputedStyle(shape as unknown as Element);
            if (comp.fill && comp.fill !== "none") {
              shapeColor = rgbToHexColor(comp.fill, "");
            } else if (comp.stroke && comp.stroke !== "none") {
              shapeColor = rgbToHexColor(comp.stroke, "");
            }
          }
          if (!shapeColor) {
            shapeColor = idx === 0 ? "#1353E8" : idx === 1 ? "#EF4444" : "#F59E0B";
          }
          colorsList.push({
            index: idx,
            label: allShapes.length > 1 ? `Couleur ${idx + 1}` : "Couleur Design",
            color: shapeColor,
          });
        });

        let activeIdx = 0;
        if (clickedSubShape) {
          const found = allShapes.indexOf(clickedSubShape as SVGElement);
          if (found >= 0) activeIdx = found;
        }
        return { colors: colorsList, activeColorIndex: activeIdx };
      }
    }

    // 2. Check HTML CSS gradient background (e.g. linear-gradient / radial-gradient frames & headers)
    const cs = window.getComputedStyle(targetEl);
    const rawBgStyle = targetEl.style.background || targetEl.style.backgroundImage || cs.backgroundImage || "";
    const gradientColorMatches = /gradient\(/i.test(rawBgStyle)
      ? rawBgStyle.match(/#[0-9a-fA-F]{3,8}|rgba?\([^)]+\)/g) || []
      : [];
    const bwTotal =
      (parseFloat(cs.borderTopWidth) || 0) +
      (parseFloat(cs.borderRightWidth) || 0) +
      (parseFloat(cs.borderBottomWidth) || 0) +
      (parseFloat(cs.borderLeftWidth) || 0);
    const visibleBorderHex =
      bwTotal > 0 ? rgbToHexColor(cs.borderTopColor || cs.borderLeftColor || cs.borderColor || "", "") : "";
    const mainBg = rgbToHexColor(cs.backgroundColor, "");

    if (gradientColorMatches.length >= 2) {
      const gradColors: { index: number; label: string; color: string }[] = gradientColorMatches
        .slice(0, 4)
        .map((token, idx) => ({
          index: idx,
          label: `Dégradé ${idx + 1}`,
          color: rgbToHexColor(token, "#1353e8"),
        }));
      if (visibleBorderHex) {
        gradColors.push({
          index: gradColors.length,
          label: "Bordure",
          color: visibleBorderHex,
        });
      }
      return { colors: gradColors, activeColorIndex: 0 };
    }

    // 3. Bordered frame with or without visible background
    if (visibleBorderHex) {
      const frameColors: { index: number; label: string; color: string }[] = [
        { index: 0, label: "Bordure", color: visibleBorderHex },
      ];
      frameColors.push({
        index: 1,
        label: "Fond",
        color: mainBg || "#ffffff",
      });
      return { colors: frameColors, activeColorIndex: 0 };
    }

    // 4. Check for HTML Section or Div with child accents
    const childColorElements = Array.from(
      targetEl.querySelectorAll<HTMLElement>("div, span, [data-tpl-layer]")
    ).filter((child) => {
      if (child === targetEl) return false;
      const childCs = window.getComputedStyle(child);
      const childBg = rgbToHexColor(childCs.backgroundColor, "");
      return childBg && childBg !== "transparent" && childBg !== mainBg && childBg !== "#ffffff" && childBg !== "#00000000";
    });

    if (childColorElements.length > 0 && mainBg) {
      const colorsList: { index: number; label: string; color: string }[] = [
        { index: 0, label: "Couleur 1 (Fond)", color: mainBg },
      ];
      childColorElements.slice(0, 3).forEach((cEl, idx) => {
        colorsList.push({
          index: idx + 1,
          label: `Couleur ${idx + 2}`,
          color: rgbToHexColor(window.getComputedStyle(cEl).backgroundColor, "#2563eb"),
        });
      });
      return { colors: colorsList, activeColorIndex: 0 };
    }

    return {
      colors: [
        {
          index: 0,
          label: kind === "shape" ? "Couleur Design" : "Fond",
          color: defaultBg,
        },
      ],
      activeColorIndex: 0,
    };
  };

  const selectTemplateElementFromClick = (
    targetEl: HTMLElement,
    pageIndex: number,
    clickedSubShape?: Element | null,
    keepEditingMode: boolean = false
  ) => {
    const editorEl = document.getElementById(`document-page-editor-${pageIndex}`);
    if (editorEl) {
      editorEl.querySelectorAll("[data-tpl-active-shape]").forEach((el) => el.removeAttribute("data-tpl-active-shape"));
    }
    if (clickedSubShape && clickedSubShape !== targetEl) {
      clickedSubShape.setAttribute("data-tpl-active-shape", "true");
    }

    let uid = targetEl.getAttribute("data-tpl-uid") || "";
    let domMutated = false;
    if (!uid) {
      uid = `tpl-u-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      targetEl.setAttribute("data-tpl-uid", uid);
      domMutated = true;
    }
    const layerId = targetEl.getAttribute("data-tpl-layer") || uid;
    if (!targetEl.getAttribute("data-tpl-layer")) {
      targetEl.setAttribute("data-tpl-layer", layerId);
      domMutated = true;
    }

    // Commit any new data-tpl-uid/layer attributes using latest pagesRef so SmoothContentEditable stays in sync
    if (domMutated && editorEl) {
      const updatedPages = [...pagesRef.current];
      if (updatedPages[pageIndex] !== editorEl.innerHTML) {
        updatedPages[pageIndex] = editorEl.innerHTML;
        pagesRef.current = updatedPages;
        handleContentChange(updatedPages);
      }
    }

    const tag = targetEl.tagName.toLowerCase();
    const atomType = targetEl.getAttribute("data-tpl-atom");
    const textTrimmed = (targetEl.textContent || "").trim();

    // Image / Logo detection: ONLY true if it's an <img> or a pure image wrapper with zero text
    const hasImg =
      tag === "img" ||
      atomType === "image" ||
      (!!targetEl.querySelector("img") && textTrimmed.length === 0);

    const isSvgTag = ["svg", "path", "rect", "circle", "polygon", "polyline", "ellipse"].includes(tag);
    const isShape =
      isSvgTag ||
      layerId.startsWith("decor-") ||
      layerId === "frame-shape" ||
      layerId === "outer-border" ||
      layerId === "inner-border" ||
      layerId === "outer-frame" ||
      layerId === "inner-frame" ||
      !!clickedSubShape ||
      (!hasImg && textTrimmed.length === 0 && tag === "div");

    // A container is a "section" if it wraps multiple distinct child blocks or is a structural banner/sidebar/pill container
    const childElementCount = targetEl.children.length;
    const isLeafText =
      atomType === "icon" ||
      atomType === "text" ||
      ["h1", "h2", "h3", "h4", "p", "span", "strong", "em", "li", "td", "th"].includes(tag) ||
      (tag === "div" && childElementCount === 0 && textTrimmed.length > 0);

    const isSection =
      !isShape &&
      !hasImg &&
      !isLeafText &&
      (childElementCount > 0 ||
        layerId.includes("sidebar") ||
        layerId.includes("band") ||
        layerId.includes("wave-top") ||
        layerId.includes("pillar") ||
        layerId.includes("arch") ||
        layerId.includes("safe-zone") ||
        layerId.includes("header") ||
        layerId.includes("footer") ||
        layerId.includes("pill"));

    const kind: "text" | "image" | "shape" | "section" = isShape
      ? "shape"
      : hasImg
        ? "image"
        : isSection
          ? "section"
          : "text";

    const defaultLabel =
      atomType === "icon"
        ? `Icône ${textTrimmed.slice(0, 4)}`
        : kind === "shape"
          ? "Design & Forme Décorative"
          : kind === "image"
            ? "Photo / Logo"
            : kind === "section"
              ? "Section & Calque"
              : textTrimmed
                ? `Texte : ${textTrimmed.slice(0, 20)}`
                : "Bloc de Texte";
    const label = targetEl.getAttribute("data-tpl-label") || defaultLabel;

    const cs = window.getComputedStyle(targetEl);
    const cleanFont = (cs.fontFamily || "Inter").split(",")[0].replace(/['"]/g, "").trim() || "Inter";
    const fontSize = Math.round(parseFloat(cs.fontSize) || 14);
    const fontWeight = cs.fontWeight === "bold" || parseInt(cs.fontWeight || "400", 10) >= 700 ? "bold" : "normal";
    const fontStyle = cs.fontStyle === "italic" ? "italic" : "normal";
    const textDecoration = (cs.textDecorationLine || cs.textDecoration || "").includes("underline") ? "underline" : "none";
    const textColor = rgbToHexColor(cs.color, "#0f172a");

    let initialBg = "#ffffff";
    if (kind === "shape") {
      const shapeNode = (clickedSubShape || targetEl.querySelector("path, circle, rect, polygon") || targetEl) as Element;
      const fillAttr = shapeNode.getAttribute("fill") || "";
      if (fillAttr && fillAttr.startsWith("#")) {
        initialBg = fillAttr.slice(0, 7);
      } else {
        initialBg = rgbToHexColor(cs.backgroundColor, "#10b981");
      }
    } else {
      initialBg = rgbToHexColor(cs.backgroundColor, "#f8fafc");
    }

    const colorAnalysis = extractTemplateElementColors(targetEl, clickedSubShape, initialBg, kind);
    const bgColor = colorAnalysis.colors[colorAnalysis.activeColorIndex]?.color || initialBg;

    const borderColor = rgbToHexColor(cs.borderColor, "#cbd5e1");
    const borderWidth = Math.round(parseFloat(cs.borderTopWidth) || 0);
    const borderRadius = Math.round(parseFloat(cs.borderTopLeftRadius) || 0);
    const opacity = Math.round((parseFloat(cs.opacity || "1") || 1) * 100);
    const rotation = parseFloat(targetEl.getAttribute("data-tpl-rot") || "0") || 0;
    const box = computeTemplateElementBox(targetEl, pageIndex);

    const nextShowCadrage = !keepEditingMode;

    // When Cadrage is active, blur contentEditable so mobile touch drags smoothly without keyboard/caret!
    if (nextShowCadrage) {
      if (editorEl && document.activeElement === editorEl) {
        editorEl.blur();
      }
      try {
        window.getSelection()?.removeAllRanges();
      } catch {}
    } else if (kind === "text") {
      focusTemplateTextForEditing(targetEl, pageIndex);
    }

    setSelectedTplLayerInfo({
      layerId,
      uid,
      label,
      pageIndex,
      kind,
      box,
      fontFamily: cleanFont,
      fontSize,
      fontWeight,
      fontStyle,
      textDecoration,
      textColor,
      bgColor,
      borderColor,
      borderWidth,
      borderRadius,
      opacity,
      rotation,
      showCadrageHandles: nextShowCadrage,
      textContent: textTrimmed,
      colors: colorAnalysis.colors,
      activeColorIndex: colorAnalysis.activeColorIndex,
    });
  };

  const applyTplTransformStyle = (targetEl: HTMLElement, x: number, y: number, rot: number) => {
    targetEl.setAttribute("data-tpl-x", String(Math.round(x)));
    targetEl.setAttribute("data-tpl-y", String(Math.round(y)));
    targetEl.setAttribute("data-tpl-rot", String(Math.round(rot)));
    targetEl.style.transformOrigin = "center center";
    const compDisplay = window.getComputedStyle(targetEl).display;
    if (compDisplay === "inline") {
      targetEl.style.display = "inline-block";
    }
    if (!targetEl.style.position || targetEl.style.position === "static") {
      targetEl.style.position = "relative";
    }
    const transformStr = `translate(${Math.round(x)}px, ${Math.round(y)}px)${rot ? ` rotate(${Math.round(rot)}deg)` : ""}`;
    targetEl.style.setProperty("transform", transformStr, "important");
  };

  const replaceGradientColorAtIndex = (rawStyle: string, stopIndex: number, newHex: string): string => {
    let seen = 0;
    return rawStyle.replace(/#[0-9a-fA-F]{3,8}|rgba?\([^)]+\)/g, (match) => {
      const current = seen++;
      return current === stopIndex ? newHex : match;
    });
  };

  const adjustSelectedTemplateColorAtIndex = (colorIndex: number, newHex: string) => {
    if (!selectedTplLayerInfo) return;
    const editorEl = document.getElementById(`document-page-editor-${selectedTplLayerInfo.pageIndex}`);
    if (!editorEl) return;
    const targetEl = getSelectedTemplateDomNode(selectedTplLayerInfo);
    if (!targetEl) return;

    const selectedEntry = selectedTplLayerInfo.colors?.[colorIndex];
    const entryLabel = selectedEntry?.label || "";

    if (entryLabel === "Bordure") {
      targetEl.style.borderColor = newHex;
      if (!targetEl.style.borderStyle || targetEl.style.borderStyle === "none") {
        targetEl.style.borderStyle = "solid";
      }
    } else if (entryLabel === "Fond") {
      targetEl.style.backgroundColor = newHex;
      if (targetEl.style.backgroundImage && /gradient\(/i.test(targetEl.style.backgroundImage)) {
        targetEl.style.backgroundImage = "none";
      }
    } else if (entryLabel.startsWith("Dégradé SVG")) {
      const svgStops = Array.from(targetEl.querySelectorAll("stop")) as SVGStopElement[];
      if (svgStops[colorIndex]) {
        svgStops[colorIndex].setAttribute("stop-color", newHex);
        svgStops[colorIndex].style.stopColor = newHex;
      }
    } else if (entryLabel.startsWith("Dégradé")) {
      const cs = window.getComputedStyle(targetEl);
      const rawBg = targetEl.style.background || targetEl.style.backgroundImage || cs.backgroundImage || "";
      if (/gradient\(/i.test(rawBg)) {
        const nextBg = replaceGradientColorAtIndex(rawBg, colorIndex, newHex);
        targetEl.style.background = nextBg;
      } else {
        targetEl.style.backgroundColor = newHex;
      }
    } else {
      const isSvg = targetEl.tagName.toLowerCase() === "svg";
      const subShapes = Array.from(
        targetEl.querySelectorAll("path, circle, rect, polygon, ellipse, line")
      ) as SVGElement[];

      if (isSvg || subShapes.length > 0) {
        const allShapes = isSvg && subShapes.length === 0 ? [targetEl as unknown as SVGElement] : subShapes;
        if (allShapes[colorIndex]) {
          const shape = allShapes[colorIndex];
          const hasFill = shape.getAttribute("fill") && shape.getAttribute("fill") !== "none";
          const hasStroke = shape.getAttribute("stroke") && shape.getAttribute("stroke") !== "none";
          if (hasFill || !hasStroke) {
            shape.setAttribute("fill", newHex);
            shape.style.fill = newHex;
          }
          if (hasStroke) {
            shape.setAttribute("stroke", newHex);
            shape.style.stroke = newHex;
          }
        } else {
          allShapes.forEach((s) => {
            s.setAttribute("fill", newHex);
            s.style.fill = newHex;
          });
        }
      } else {
        // HTML section or container with child accents
        if (colorIndex === 0) {
          targetEl.style.backgroundColor = newHex;
          targetEl.style.background = newHex;
        } else {
          const childColorElements = Array.from(
            targetEl.querySelectorAll<HTMLElement>("div, span, [data-tpl-layer]")
          ).filter((child) => child !== targetEl);
          if (childColorElements[colorIndex - 1]) {
            childColorElements[colorIndex - 1].style.backgroundColor = newHex;
            childColorElements[colorIndex - 1].style.background = newHex;
          } else {
            targetEl.style.backgroundColor = newHex;
          }
        }
      }
    }

    const updatedPages = [...pagesRef.current];
    updatedPages[selectedTplLayerInfo.pageIndex] = editorEl.innerHTML;
    pagesRef.current = updatedPages;
    handleContentChange(updatedPages);

    setSelectedTplLayerInfo((prev) => {
      if (!prev) return null;
      const nextColors = prev.colors
        ? prev.colors.map((c, i) => (i === colorIndex ? { ...c, color: newHex } : c))
        : [{ index: 0, label: prev.kind === "shape" ? "Couleur Design" : "Fond", color: newHex }];
      return {
        ...prev,
        bgColor: entryLabel === "Bordure" ? prev.bgColor : (colorIndex === (prev.activeColorIndex ?? 0) ? newHex : prev.bgColor),
        borderColor: entryLabel === "Bordure" ? newHex : prev.borderColor,
        colors: nextColors,
        activeColorIndex: colorIndex,
      };
    });
  };

  const applySelectedTemplateMultiColors = (newHexList: string[]) => {
    if (!selectedTplLayerInfo || !selectedTplLayerInfo.colors || selectedTplLayerInfo.colors.length < 2) return;
    const editorEl = document.getElementById(`document-page-editor-${selectedTplLayerInfo.pageIndex}`);
    if (!editorEl) return;
    const targetEl = getSelectedTemplateDomNode(selectedTplLayerInfo);
    if (!targetEl) return;

    const firstLabel = selectedTplLayerInfo.colors[0]?.label || "";
    if (firstLabel.startsWith("Dégradé SVG")) {
      const svgStops = Array.from(targetEl.querySelectorAll("stop")) as SVGStopElement[];
      svgStops.forEach((stop, idx) => {
        const hex = newHexList[idx % newHexList.length];
        if (hex) {
          stop.setAttribute("stop-color", hex);
          stop.style.stopColor = hex;
        }
      });
    } else if (firstLabel.startsWith("Dégradé")) {
      const cs = window.getComputedStyle(targetEl);
      let nextBg = targetEl.style.background || targetEl.style.backgroundImage || cs.backgroundImage || "";
      let idx = 0;
      nextBg = nextBg.replace(/#[0-9a-fA-F]{3,8}|rgba?\([^)]+\)/g, () => {
        const hex = newHexList[idx % newHexList.length] || "#1353e8";
        idx += 1;
        return hex;
      });
      targetEl.style.background = nextBg;
      const borderIdx = selectedTplLayerInfo.colors.findIndex((c) => c.label === "Bordure");
      if (borderIdx >= 0 && newHexList[borderIdx % newHexList.length]) {
        targetEl.style.borderColor = newHexList[borderIdx % newHexList.length];
      }
    } else if (firstLabel === "Bordure") {
      if (newHexList[0]) targetEl.style.borderColor = newHexList[0];
      if (newHexList[1]) targetEl.style.backgroundColor = newHexList[1];
    } else {
      const isSvg = targetEl.tagName.toLowerCase() === "svg";
      const subShapes = Array.from(
        targetEl.querySelectorAll("path, circle, rect, polygon, ellipse, line")
      ) as SVGElement[];

      if (isSvg || subShapes.length > 0) {
        const allShapes = isSvg && subShapes.length === 0 ? [targetEl as unknown as SVGElement] : subShapes;
        allShapes.forEach((shape, idx) => {
          const hex = newHexList[idx % newHexList.length];
          if (!hex) return;
          shape.setAttribute("fill", hex);
          shape.style.fill = hex;
          if (shape.hasAttribute("stroke")) {
            shape.setAttribute("stroke", hex);
          }
        });
      } else {
        const childColorElements = Array.from(
          targetEl.querySelectorAll<HTMLElement>("div, span, [data-tpl-layer]")
        ).filter((child) => child !== targetEl);
        if (newHexList[0]) {
          targetEl.style.backgroundColor = newHexList[0];
          targetEl.style.background = newHexList[0];
        }
        childColorElements.slice(0, 3).forEach((cEl, idx) => {
          const hex = newHexList[(idx + 1) % newHexList.length];
          if (hex) {
            cEl.style.backgroundColor = hex;
            cEl.style.background = hex;
          }
        });
      }
    }

    const updatedPages = [...pagesRef.current];
    updatedPages[selectedTplLayerInfo.pageIndex] = editorEl.innerHTML;
    pagesRef.current = updatedPages;
    handleContentChange(updatedPages);

    setSelectedTplLayerInfo((prev) => {
      if (!prev || !prev.colors) return prev;
      const nextColors = prev.colors.map((c, idx) => ({
        ...c,
        color: newHexList[idx % newHexList.length] || c.color,
      }));
      const activeIdx = prev.activeColorIndex ?? 0;
      return {
        ...prev,
        colors: nextColors,
        bgColor: nextColors[activeIdx]?.color || prev.bgColor,
      };
    });
  };

  const swapSelectedTemplateColors = () => {
    if (!selectedTplLayerInfo || !selectedTplLayerInfo.colors || selectedTplLayerInfo.colors.length < 2) return;
    const currentHexes = selectedTplLayerInfo.colors.map((c) => c.color);
    const rotated = [...currentHexes.slice(1), currentHexes[0]];
    applySelectedTemplateMultiColors(rotated);
  };

  const adjustSelectedTemplateLayerInDom = (action: {
    dx?: number;
    dy?: number;
    dFont?: number;
    setFontSize?: number;
    fontFamily?: string;
    toggleBold?: boolean;
    toggleItalic?: boolean;
    toggleUnderline?: boolean;
    textAlign?: string;
    textColor?: string;
    bgColor?: string;
    borderColor?: string;
    borderWidth?: number;
    borderRadius?: number;
    opacity?: number;
    rotation?: number;
    setTextContent?: string;
    toggleHide?: boolean;
    duplicate?: boolean;
    deleteLayer?: boolean;
    reset?: boolean;
  }) => {
    if (!selectedTplLayerInfo) return;
    const editorEl = document.getElementById(`document-page-editor-${selectedTplLayerInfo.pageIndex}`);
    if (!editorEl) return;
    const targetEl = getSelectedTemplateDomNode(selectedTplLayerInfo);
    if (!targetEl) return;

    if (action.deleteLayer) {
      targetEl.remove();
      const updatedPages = [...pagesRef.current];
      updatedPages[selectedTplLayerInfo.pageIndex] = editorEl.innerHTML;
      pagesRef.current = updatedPages;
      handleContentChange(updatedPages);
      setSelectedTplLayerInfo(null);
      return;
    }

    if (action.duplicate) {
      const clone = targetEl.cloneNode(true) as HTMLElement;
      const newUid = `tpl-u-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      clone.setAttribute("data-tpl-uid", newUid);
      clone.setAttribute("data-tpl-layer", newUid);
      const curX = (parseFloat(targetEl.getAttribute("data-tpl-x") || "0") || 0) + 18;
      const curY = (parseFloat(targetEl.getAttribute("data-tpl-y") || "0") || 0) + 18;
      const curRot = parseFloat(targetEl.getAttribute("data-tpl-rot") || "0") || 0;
      applyTplTransformStyle(clone, curX, curY, curRot);
      targetEl.parentElement?.insertBefore(clone, targetEl.nextSibling);
      const updatedPages = [...pagesRef.current];
      updatedPages[selectedTplLayerInfo.pageIndex] = editorEl.innerHTML;
      pagesRef.current = updatedPages;
      handleContentChange(updatedPages);
      selectTemplateElementFromClick(clone, selectedTplLayerInfo.pageIndex);
      return;
    }

    if (action.reset) {
      targetEl.style.transform = "";
      targetEl.style.fontSize = "";
      targetEl.style.fontFamily = "";
      targetEl.style.fontWeight = "";
      targetEl.style.fontStyle = "";
      targetEl.style.textDecoration = "";
      targetEl.style.color = "";
      targetEl.style.backgroundColor = "";
      targetEl.style.background = "";
      targetEl.style.width = "";
      targetEl.style.height = "";
      targetEl.style.borderRadius = "";
      targetEl.style.borderWidth = "";
      targetEl.style.opacity = "";
      targetEl.style.display = "";
      targetEl.removeAttribute("data-tpl-x");
      targetEl.removeAttribute("data-tpl-y");
      targetEl.removeAttribute("data-tpl-rot");
    } else {
      const curX = parseFloat(targetEl.getAttribute("data-tpl-x") || "0") || 0;
      const curY = parseFloat(targetEl.getAttribute("data-tpl-y") || "0") || 0;
      const curRot =
        action.rotation !== undefined
          ? action.rotation
          : parseFloat(targetEl.getAttribute("data-tpl-rot") || "0") || 0;
      const nextX = curX + (action.dx || 0);
      const nextY = curY + (action.dy || 0);

      if (action.dx !== undefined || action.dy !== undefined || action.rotation !== undefined) {
        applyTplTransformStyle(targetEl, nextX, nextY, curRot);
      }

      if (action.dFont || action.setFontSize !== undefined) {
        const computedSize = parseFloat(window.getComputedStyle(targetEl).fontSize) || selectedTplLayerInfo.fontSize || 14;
        const nextFont =
          action.setFontSize !== undefined
            ? Math.max(8, Math.min(120, action.setFontSize))
            : Math.max(8, Math.min(120, Math.round(computedSize + (action.dFont || 0))));
        targetEl.style.fontSize = `${nextFont}px`;
        targetEl.querySelectorAll("h1, h2, h3, p, span, div, li").forEach((child) => {
          const hChild = child as HTMLElement;
          if (hChild.style.fontSize) {
            const cSize = parseFloat(hChild.style.fontSize) || nextFont;
            const delta = action.setFontSize !== undefined ? nextFont - computedSize : (action.dFont || 0);
            hChild.style.fontSize = `${Math.max(8, Math.round(cSize + delta))}px`;
          }
        });
      }

      if (action.fontFamily) {
        targetEl.style.fontFamily = action.fontFamily;
        targetEl.querySelectorAll("h1, h2, h3, p, span, div, li").forEach((child) => {
          (child as HTMLElement).style.fontFamily = action.fontFamily!;
        });
      }

      if (action.toggleBold) {
        const nextBold = selectedTplLayerInfo.fontWeight === "bold" ? "normal" : "bold";
        targetEl.style.fontWeight = nextBold;
        targetEl.querySelectorAll("h1, h2, h3, p, span, div, li").forEach((child) => {
          (child as HTMLElement).style.fontWeight = nextBold;
        });
      }

      if (action.toggleItalic) {
        const nextItalic = selectedTplLayerInfo.fontStyle === "italic" ? "normal" : "italic";
        targetEl.style.fontStyle = nextItalic;
        targetEl.querySelectorAll("h1, h2, h3, p, span, div, li").forEach((child) => {
          (child as HTMLElement).style.fontStyle = nextItalic;
        });
      }

      if (action.toggleUnderline) {
        const nextUnd = selectedTplLayerInfo.textDecoration === "underline" ? "none" : "underline";
        targetEl.style.textDecoration = nextUnd;
      }

      if (action.textAlign) {
        targetEl.style.textAlign = action.textAlign;
      }

      if (action.textColor) {
        targetEl.style.color = action.textColor;
        targetEl.querySelectorAll("h1, h2, h3, p, span, div, li, strong").forEach((child) => {
          (child as HTMLElement).style.color = action.textColor!;
        });
      }

      if (action.bgColor) {
        if (selectedTplLayerInfo.colors && selectedTplLayerInfo.colors.length > 1) {
          adjustSelectedTemplateColorAtIndex(selectedTplLayerInfo.activeColorIndex ?? 0, action.bgColor);
          return;
        }
        const activeSubShape = editorEl.querySelector("[data-tpl-active-shape='true']");
        if (targetEl.tagName.toLowerCase() === "svg" || activeSubShape) {
          if (activeSubShape) {
            activeSubShape.setAttribute("fill", action.bgColor);
            (activeSubShape as HTMLElement).style.fill = action.bgColor;
          } else {
            targetEl.querySelectorAll("path, circle, rect, polygon").forEach((s) => {
              s.setAttribute("fill", action.bgColor!);
              (s as HTMLElement).style.fill = action.bgColor!;
            });
          }
        } else {
          targetEl.style.background = action.bgColor;
          targetEl.style.backgroundColor = action.bgColor;
        }
      }

      if (action.borderColor !== undefined) {
        targetEl.style.borderColor = action.borderColor;
        if (!targetEl.style.borderStyle || targetEl.style.borderStyle === "none") {
          targetEl.style.borderStyle = "solid";
        }
      }

      if (action.borderWidth !== undefined) {
        targetEl.style.borderWidth = `${Math.max(0, action.borderWidth)}px`;
        targetEl.style.borderStyle = action.borderWidth > 0 ? "solid" : "none";
      }

      if (action.borderRadius !== undefined) {
        targetEl.style.borderRadius = `${Math.max(0, action.borderRadius)}px`;
      }

      if (action.opacity !== undefined) {
        targetEl.style.opacity = String(Math.max(0.05, Math.min(1, action.opacity / 100)));
      }

      if (action.toggleHide) {
        targetEl.style.display = targetEl.style.display === "none" ? "" : "none";
      }

      if (action.setTextContent !== undefined) {
        targetEl.textContent = action.setTextContent;
      }
    }

    const updatedPages = [...pagesRef.current];
    updatedPages[selectedTplLayerInfo.pageIndex] = editorEl.innerHTML;
    pagesRef.current = updatedPages;
    handleContentChange(updatedPages);

    requestAnimationFrame(() => {
      const refreshed = getSelectedTemplateDomNode(selectedTplLayerInfo);
      if (refreshed) {
        const nextBox = computeTemplateElementBox(refreshed, selectedTplLayerInfo.pageIndex);
        setSelectedTplLayerInfo((prev) =>
          prev
            ? {
                ...prev,
                box: nextBox,
                fontFamily: action.fontFamily ?? prev.fontFamily,
                fontSize:
                  action.setFontSize !== undefined
                    ? action.setFontSize
                    : action.dFont
                      ? Math.max(8, prev.fontSize + action.dFont)
                      : prev.fontSize,
                fontWeight: action.toggleBold ? (prev.fontWeight === "bold" ? "normal" : "bold") : prev.fontWeight,
                fontStyle: action.toggleItalic ? (prev.fontStyle === "italic" ? "normal" : "italic") : prev.fontStyle,
                textDecoration: action.toggleUnderline
                  ? prev.textDecoration === "underline"
                    ? "none"
                    : "underline"
                  : prev.textDecoration,
                textColor: action.textColor ?? prev.textColor,
                bgColor: action.bgColor ?? prev.bgColor,
                borderColor: action.borderColor ?? prev.borderColor,
                borderWidth: action.borderWidth ?? prev.borderWidth,
                borderRadius: action.borderRadius ?? prev.borderRadius,
                opacity: action.opacity ?? prev.opacity,
                rotation: action.rotation ?? prev.rotation,
                textContent: action.setTextContent !== undefined ? action.setTextContent : prev.textContent,
              }
            : null
        );
      }
    });
  };

  const startTplLayerDrag = (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    if (!selectedTplLayerInfo) return;
    const layerSnapshot = { ...selectedTplLayerInfo };
    const pageIdx = layerSnapshot.pageIndex;
    const editorEl = document.getElementById(`document-page-editor-${pageIdx}`);
    let targetEl = getSelectedTemplateDomNode(layerSnapshot);
    if (!editorEl || !targetEl) return;

    // Suspend SmoothContentEditable prop->DOM overwrites for the entire drag gesture so React never detaches targetEl
    isTplGestureActiveRef.current = true;

    // Ensure mobile keyboard / selection caret does not interfere with dragging
    if (document.activeElement === editorEl) {
      editorEl.blur();
    }
    const overlaySurfaceEl = e.currentTarget as HTMLElement | null;
    if (overlaySurfaceEl?.setPointerCapture) {
      try {
        overlaySurfaceEl.setPointerCapture(e.pointerId);
      } catch {}
    }

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const startX = parseFloat(targetEl.getAttribute("data-tpl-x") || "0") || 0;
    const startY = parseFloat(targetEl.getAttribute("data-tpl-y") || "0") || 0;
    const startRot = parseFloat(targetEl.getAttribute("data-tpl-rot") || "0") || 0;
    const startBox = computeTemplateElementBox(targetEl, pageIdx);
    const curZoom = zoom || 1;
    let hasMoved = false;
    let lastDx = 0;
    let lastDy = 0;

    const resolveLiveTarget = (): HTMLElement | null => {
      if (targetEl && editorEl.contains(targetEl)) return targetEl;
      const fresh = getSelectedTemplateDomNode(layerSnapshot);
      if (fresh) targetEl = fresh;
      return fresh;
    };

    const onMove = (moveEv: PointerEvent) => {
      moveEv.preventDefault();
      const rawDx = moveEv.clientX - startClientX;
      const rawDy = moveEv.clientY - startClientY;
      if (!hasMoved && Math.hypot(rawDx, rawDy) < 2) return;
      hasMoved = true;

      const dx = rawDx / curZoom;
      const dy = rawDy / curZoom;
      lastDx = dx;
      lastDy = dy;

      const liveTarget = resolveLiveTarget();
      if (liveTarget) {
        applyTplTransformStyle(liveTarget, startX + dx, startY + dy, startRot);
      }
      setSelectedTplLayerInfo((prev) =>
        prev
          ? {
              ...prev,
              box: {
                ...startBox,
                x: Math.round(startBox.x + dx),
                y: Math.round(startBox.y + dy),
              },
            }
          : null
      );
    };

    const onUp = (upEv: PointerEvent) => {
      if (overlaySurfaceEl?.releasePointerCapture) {
        try {
          overlaySurfaceEl.releasePointerCapture(upEv.pointerId);
        } catch {}
      }
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);

      if (hasMoved) {
        // On mobile pointercancel, clientX/clientY may reset to 0 — always preserve last tracked delta
        const isCancel = upEv.type === "pointercancel" || (upEv.clientX === 0 && upEv.clientY === 0);
        const dx = isCancel ? lastDx : (upEv.clientX - startClientX) / curZoom;
        const dy = isCancel ? lastDy : (upEv.clientY - startClientY) / curZoom;
        const liveTarget = resolveLiveTarget();
        if (liveTarget) {
          applyTplTransformStyle(liveTarget, startX + dx, startY + dy, startRot);
        }
        const updatedPages = [...pagesRef.current];
        updatedPages[pageIdx] = editorEl.innerHTML;
        pagesRef.current = updatedPages;
        handleContentChange(updatedPages);
        const finalBox = liveTarget
          ? computeTemplateElementBox(liveTarget, pageIdx)
          : {
              ...startBox,
              x: Math.round(startBox.x + dx),
              y: Math.round(startBox.y + dy),
            };
        setSelectedTplLayerInfo((prev) =>
          prev
            ? {
                ...prev,
                box: finalBox,
              }
            : null
        );
      } else if (!overlaySurfaceEl?.hasAttribute("data-tpl-companion-move")) {
        // Quick tap without dragging: check if the user tapped a more specific element or tapped in empty space ("dans le vide")
        const cadrageRoot = overlaySurfaceEl?.closest('[data-tpl-cadrage-ui="true"]') as HTMLElement | null;
        if (cadrageRoot) cadrageRoot.style.display = "none";
        const elUnderFinger = document.elementFromPoint(upEv.clientX, upEv.clientY) as HTMLElement | null;
        if (cadrageRoot) cadrageRoot.style.display = "";

        if (elUnderFinger && editorEl.contains(elUnderFinger)) {
          const resolved = resolveAtomicTemplateTarget(elUnderFinger, editorEl);
          if (resolved && resolved.targetEl !== targetEl) {
            selectTemplateElementFromClick(resolved.targetEl, pageIdx, resolved.subShape);
          } else if (!resolved) {
            setSelectedTplLayerInfo(null);
          }
        } else {
          setSelectedTplLayerInfo(null);
        }
      }

      // Re-enable prop->DOM sync on the next frame after state commit
      requestAnimationFrame(() => {
        isTplGestureActiveRef.current = false;
      });
    };

    window.addEventListener("pointermove", onMove, { passive: false });
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  const startTplLayerResize = (
    e: React.PointerEvent,
    dir: "nw" | "ne" | "se" | "sw" | "n" | "s" | "e" | "w"
  ) => {
    e.stopPropagation();
    e.preventDefault();
    if (!selectedTplLayerInfo) return;
    const layerSnapshot = { ...selectedTplLayerInfo };
    const pageIdx = layerSnapshot.pageIndex;
    const editorEl = document.getElementById(`document-page-editor-${pageIdx}`);
    let targetEl = getSelectedTemplateDomNode(layerSnapshot);
    if (!editorEl || !targetEl) return;

    isTplGestureActiveRef.current = true;

    const resizeNode = e.currentTarget as HTMLElement | null;
    if (resizeNode?.setPointerCapture) {
      try {
        resizeNode.setPointerCapture(e.pointerId);
      } catch {}
    }

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const startX = parseFloat(targetEl.getAttribute("data-tpl-x") || "0") || 0;
    const startY = parseFloat(targetEl.getAttribute("data-tpl-y") || "0") || 0;
    const startRot = parseFloat(targetEl.getAttribute("data-tpl-rot") || "0") || 0;
    const startBox = computeTemplateElementBox(targetEl, pageIdx);
    const curZoom = zoom || 1;

    const resolveLiveTarget = (): HTMLElement | null => {
      if (targetEl && editorEl.contains(targetEl)) return targetEl;
      const fresh = getSelectedTemplateDomNode(layerSnapshot);
      if (fresh) targetEl = fresh;
      return fresh;
    };

    const onMove = (moveEv: PointerEvent) => {
      moveEv.preventDefault();
      const liveTarget = resolveLiveTarget();
      if (!liveTarget) return;
      const dx = (moveEv.clientX - startClientX) / curZoom;
      const dy = (moveEv.clientY - startClientY) / curZoom;

      let nextW = startBox.width;
      let nextH = startBox.height;
      let offsetX = startX;
      let offsetY = startY;

      if (dir.includes("e")) nextW = Math.max(28, startBox.width + dx);
      if (dir.includes("w")) {
        const dW = Math.min(startBox.width - 28, dx);
        nextW = Math.max(28, startBox.width - dW);
        offsetX = startX + dW;
      }
      if (dir.includes("s")) nextH = Math.max(22, startBox.height + dy);
      if (dir.includes("n")) {
        const dH = Math.min(startBox.height - 22, dy);
        nextH = Math.max(22, startBox.height - dH);
        offsetY = startY + dH;
      }

      liveTarget.style.width = `${Math.round(nextW)}px`;
      liveTarget.style.maxWidth = "none";
      liveTarget.style.flex = "0 0 auto";
      if (dir.includes("s") || dir.includes("n") || layerSnapshot.kind === "image" || layerSnapshot.kind === "shape") {
        liveTarget.style.height = `${Math.round(nextH)}px`;
        liveTarget.style.minHeight = `${Math.round(nextH)}px`;
      }
      applyTplTransformStyle(liveTarget, offsetX, offsetY, startRot);

      const liveBox = computeTemplateElementBox(liveTarget, pageIdx);
      setSelectedTplLayerInfo((prev) => (prev ? { ...prev, box: liveBox } : null));
    };

    const onUp = (upEv: PointerEvent) => {
      if (resizeNode?.releasePointerCapture) {
        try {
          resizeNode.releasePointerCapture(upEv.pointerId);
        } catch {}
      }
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      const updatedPages = [...pagesRef.current];
      updatedPages[pageIdx] = editorEl.innerHTML;
      pagesRef.current = updatedPages;
      handleContentChange(updatedPages);
      requestAnimationFrame(() => {
        isTplGestureActiveRef.current = false;
      });
    };

    window.addEventListener("pointermove", onMove, { passive: false });
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  const startTplLayerRotate = (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    if (!selectedTplLayerInfo) return;
    const layerSnapshot = { ...selectedTplLayerInfo };
    const pageIdx = layerSnapshot.pageIndex;
    const editorEl = document.getElementById(`document-page-editor-${pageIdx}`);
    let targetEl = getSelectedTemplateDomNode(layerSnapshot);
    if (!editorEl || !targetEl) return;

    isTplGestureActiveRef.current = true;

    if (document.activeElement === editorEl) {
      editorEl.blur();
    }

    const handleNode = e.currentTarget as HTMLElement | null;
    if (handleNode?.setPointerCapture) {
      try {
        handleNode.setPointerCapture(e.pointerId);
      } catch {}
    }

    const rect = targetEl.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const startX = parseFloat(targetEl.getAttribute("data-tpl-x") || "0") || 0;
    const startY = parseFloat(targetEl.getAttribute("data-tpl-y") || "0") || 0;
    const startRot = parseFloat(targetEl.getAttribute("data-tpl-rot") || "0") || 0;

    let lastX = e.clientX;
    let lastY = e.clientY;
    const initRx = e.clientX - centerX;
    const initRy = e.clientY - centerY;
    const initR = Math.max(1, Math.hypot(initRx, initRy));
    const ux0 = initRx / initR;
    const uy0 = initRy / initR;
    let accumulatedDeg = startRot;
    let lastFinalDeg = Math.round(startRot);

    const resolveLiveTarget = (): HTMLElement | null => {
      if (targetEl && editorEl.contains(targetEl)) return targetEl;
      const fresh = getSelectedTemplateDomNode(layerSnapshot);
      if (fresh) targetEl = fresh;
      return fresh;
    };

    const onMove = (moveEv: PointerEvent) => {
      moveEv.preventDefault();
      const stepDx = moveEv.clientX - lastX;
      const stepDy = moveEv.clientY - lastY;
      lastX = moveEv.clientX;
      lastY = moveEv.clientY;

      const rx = moveEv.clientX - centerX;
      const ry = moveEv.clientY - centerY;
      const r = Math.hypot(rx, ry);

      // Clamped-radius tangential + angular rotation: never too slow on large sections, never flips on small elements
      const ux = r >= 22 ? rx / r : ux0;
      const uy = r >= 22 ? ry / r : uy0;
      const effectiveRadius = Math.max(46, Math.min(92, r));
      const deltaDeg = ((ux * stepDy - uy * stepDx) / effectiveRadius) * (180 / Math.PI);

      accumulatedDeg += deltaDeg;
      let normDeg = ((accumulatedDeg + 180) % 360 + 360) % 360 - 180;

      // Gentle magnetic snap (±2°) at cardinal angles (0°, 90°, -90°, 180°, -180°) with zero sticky lock
      for (const cardinal of [0, 90, -90, 180, -180]) {
        if (Math.abs(normDeg - cardinal) <= 2) {
          normDeg = cardinal === -180 ? 180 : cardinal;
          break;
        }
      }

      const finalDeg = Math.round(normDeg);
      lastFinalDeg = finalDeg;
      const liveTarget = resolveLiveTarget();
      if (liveTarget) {
        applyTplTransformStyle(liveTarget, startX, startY, finalDeg);
      }
      setSelectedTplLayerInfo((prev) => (prev ? { ...prev, rotation: finalDeg } : null));
    };

    const onUp = (upEv: PointerEvent) => {
      if (handleNode?.releasePointerCapture) {
        try {
          handleNode.releasePointerCapture(upEv.pointerId);
        } catch {}
      }
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      const updatedPages = [...pagesRef.current];
      updatedPages[pageIdx] = editorEl.innerHTML;
      pagesRef.current = updatedPages;
      handleContentChange(updatedPages);
      setSelectedTplLayerInfo((prev) => (prev ? { ...prev, rotation: lastFinalDeg } : null));
      requestAnimationFrame(() => {
        isTplGestureActiveRef.current = false;
      });
    };

    window.addEventListener("pointermove", onMove, { passive: false });
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  const triggerTplLayerImageUpload = () => {
    if (!selectedTplLayerInfo) return;
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = (ev: any) => {
      const file = ev.target?.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = reader.result as string;
        const editorEl = document.getElementById(`document-page-editor-${selectedTplLayerInfo.pageIndex}`);
        const targetEl = getSelectedTemplateDomNode(selectedTplLayerInfo);
        if (!editorEl || !targetEl) return;
        const imgEl = (targetEl.tagName.toLowerCase() === "img" ? targetEl : targetEl.querySelector("img")) as HTMLImageElement | null;
        if (imgEl) {
          imgEl.src = dataUrl;
          const updatedPages = [...pages];
          updatedPages[selectedTplLayerInfo.pageIndex] = editorEl.innerHTML;
          handleContentChange(updatedPages);
        }
      };
      reader.readAsDataURL(file);
    };
    input.click();
  };

  const convertCoverToPageHtml = (
    docToUse: SmartDocument,
    coverImg: string,
    extra?: { subtitle?: string; companyName?: string; date?: string; type?: string }
  ): string => {
    const tempDoc: SmartDocument = {
      ...docToUse,
      coverImage: coverImg,
      coverSubtitle: extra?.subtitle !== undefined ? extra.subtitle : (docToUse.coverSubtitle || "PROJET / DOCUMENT"),
      coverCompanyName: extra?.companyName !== undefined ? extra.companyName : (docToUse.coverCompanyName || "SIMPLIFY CREATIVE"),
      coverDate: extra?.date !== undefined ? extra.date : (docToUse.coverDate || new Date(docToUse.createdAt || Date.now()).toLocaleDateString('fr-FR', { year: 'numeric', month: 'long', day: 'numeric' })),
      type: extra?.type !== undefined ? extra.type : (docToUse.type || "Document Professionnel")
    };
    const coverMarkup = getCoverPageHtml(tempDoc);
    return `<div class="cover-page-wrapper" data-cover-page="true" style="width: 800px; height: 100%; min-height: 100%; position: absolute; top: 0; left: 0; right: 0; bottom: 0; overflow: hidden; margin: 0; padding: 0; box-sizing: border-box; z-index: 1;">${coverMarkup}</div>`;
  };

  // Automatically convert any doc.coverImage property into Page 0 of the document pages (skip for imported visual PDFs)
  useEffect(() => {
    if (doc && doc.coverImage && doc.coverImage.trim() !== "") {
      if (doc.type === "Visuel" || (doc.pageBackgrounds && doc.pageBackgrounds.length > 0)) {
        return;
      }
      let currentPages: string[] = [];
      try {
        const parsed = JSON.parse(doc.content);
        if (Array.isArray(parsed) && parsed.length > 0) {
          currentPages = [...parsed];
        } else {
          currentPages = [doc.content || "<p><br/></p>"];
        }
      } catch (e) {
        currentPages = [doc.content || "<p><br/></p>"];
      }

      const coverPageHtml = convertCoverToPageHtml(doc, doc.coverImage);

      if (currentPages.length > 0 && (currentPages[0].includes('data-cover-page="true"') || currentPages[0].includes('cover-page-wrapper') || currentPages[0].includes('light-cover'))) {
        currentPages[0] = coverPageHtml;
      } else {
        currentPages.unshift(coverPageHtml);
      }

      if (onChangeDocument) {
        onChangeDocument({
          ...doc,
          content: JSON.stringify(currentPages),
          coverImage: ""
        });
      }
    }
  }, [doc.id, doc.coverImage]);

  // Automatically repair legacy saved documents (white card text masks, 0/string image dimensions, un-erased PDF backgrounds)
  const repairedDocIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!doc || !doc.id || !doc.elements || doc.elements.length === 0) return;
    if (repairedDocIdsRef.current.has(doc.id)) return;
    const repairKey = `${doc.id}_${doc.elements.length}`;
    if (repairedDocIdsRef.current.has(repairKey)) return;

    const hasLegacyArtifacts = doc.elements.some((el) => {
      const w = parseFloat(String(el.width));
      const h = parseFloat(String(el.height));
      if (!Number.isFinite(w) || w <= 0 || !Number.isFinite(h) || h <= 0 || typeof el.width === "string" || typeof el.height === "string") {
        return true;
      }
      if (el.type === "text") {
        const hasWhiteBg = el.backgroundColor === "#ffffff" || el.backgroundColor === "white" || el.backgroundColor === "rgb(255, 255, 255)";
        const hasCardBorder = (el.borderWidth && el.borderWidth > 0) || el.borderColor === "#cbd5e1" || el.borderColor === "#e2e8f0" || (el.borderRadius && el.borderRadius > 0);
        const hasInvisibleColor = !el.color || el.color === "transparent" || (hasWhiteBg && (el.color.toLowerCase() === "#ffffff" || el.color.toLowerCase() === "#fff"));
        return hasWhiteBg || hasCardBorder || hasInvisibleColor;
      }
      return false;
    });

    if (!hasLegacyArtifacts) {
      repairedDocIdsRef.current.add(doc.id);
      repairedDocIdsRef.current.add(repairKey);
      return;
    }

    repairedDocIdsRef.current.add(doc.id);
    repairedDocIdsRef.current.add(repairKey);

    let cancelled = false;
    (async () => {
      const legacyTextToInpaintByPage = new Map<number, Array<{ x: number; y: number; width: number; height: number; fontSize: number }>>();

      const cleanedElements = (doc.elements || []).map((el) => {
        const safeW = Math.max(20, parseFloat(String(el.width)) || 200);
        const safeH = Math.max(18, parseFloat(String(el.height)) || (el.type === "image" ? 200 : 24));

        if (el.type === "text") {
          const hadWhiteCard =
            el.backgroundColor === "#ffffff" ||
            el.backgroundColor === "white" ||
            el.backgroundColor === "rgb(255, 255, 255)" ||
            el.borderColor === "#cbd5e1" ||
            el.borderColor === "#e2e8f0" ||
            (el.borderWidth !== undefined && el.borderWidth > 0);

          if (hadWhiteCard) {
            const pIdx = el.pageIndex || 0;
            const list = legacyTextToInpaintByPage.get(pIdx) || [];
            list.push({
              x: el.x,
              y: el.y,
              width: safeW,
              height: safeH,
              fontSize: el.fontSize || 14,
            });
            legacyTextToInpaintByPage.set(pIdx, list);
          }

          const rawColor = (el.color || "#0f172a").trim();
          const safeColor =
            !rawColor || rawColor === "transparent" || (hadWhiteCard && (rawColor.toLowerCase() === "#ffffff" || rawColor.toLowerCase() === "#fff"))
              ? "#0f172a"
              : rawColor;

          return {
            ...el,
            width: safeW,
            height: Math.min(safeH, Math.max(20, Math.ceil((el.fontSize || 14) * 1.45 * ((el.content?.match(/\n/g)?.length || 0) + 1)))),
            backgroundColor: "transparent",
            borderColor: "transparent",
            borderWidth: 0,
            borderRadius: 0,
            borderRadiusTopLeft: 0,
            borderRadiusTopRight: 0,
            borderRadiusBottomRight: 0,
            borderRadiusBottomLeft: 0,
            color: safeColor,
          };
        }

        return {
          ...el,
          width: safeW,
          height: safeH,
        };
      });

      let updatedBackgrounds = doc.pageBackgrounds ? [...doc.pageBackgrounds] : undefined;

      if (updatedBackgrounds && legacyTextToInpaintByPage.size > 0) {
        for (const [pIdx, boxes] of legacyTextToInpaintByPage.entries()) {
          const bgUrl = updatedBackgrounds[pIdx];
          if (!bgUrl || boxes.length === 0) continue;
          try {
            const inpaintedUrl = await new Promise<string>((resolve) => {
              const img = new Image();
              img.crossOrigin = "anonymous";
              img.onload = () => {
                try {
                  const cw = img.naturalWidth || img.width || 794;
                  const ch = img.naturalHeight || img.height || 1123;
                  const canvas = document.createElement("canvas");
                  canvas.width = cw;
                  canvas.height = ch;
                  const ctx = canvas.getContext("2d");
                  if (!ctx) {
                    resolve(bgUrl);
                    return;
                  }
                  ctx.drawImage(img, 0, 0);
                  const scaleX = cw / 794;
                  const scaleY = ch / 1123;

                  for (const box of boxes) {
                    const rx = Math.max(0, Math.round((box.x / 100) * cw));
                    const ry = Math.max(0, Math.round((box.y / 100) * ch));
                    const rw = Math.min(cw - rx, Math.max(8, Math.round(box.width * scaleX)));
                    const tightH = Math.min(box.height, Math.max(16, box.fontSize * 1.35));
                    const rh = Math.min(ch - ry, Math.max(8, Math.round(tightH * scaleY)));
                    if (rw <= 0 || rh <= 0) continue;

                    // Sample ring just outside top/bottom/left/right of the text box
                    let rSum = 0, gSum = 0, bSum = 0, count = 0;
                    const sampleYTop = Math.max(0, ry - 2);
                    const stripData = ctx.getImageData(rx, sampleYTop, Math.min(rw, 40), 1).data;
                    for (let i = 0; i < stripData.length; i += 4) {
                      if (stripData[i + 3] > 128) {
                        rSum += stripData[i];
                        gSum += stripData[i + 1];
                        bSum += stripData[i + 2];
                        count++;
                      }
                    }
                    const fillStyle = count > 0
                      ? `rgb(${Math.round(rSum / count)}, ${Math.round(gSum / count)}, ${Math.round(bSum / count)})`
                      : "#ffffff";
                    ctx.fillStyle = fillStyle;
                    ctx.fillRect(rx, ry, rw, rh);
                  }
                  resolve(canvas.toDataURL("image/jpeg", 0.92));
                } catch {
                  resolve(bgUrl);
                }
              };
              img.onerror = () => resolve(bgUrl);
              img.src = bgUrl;
            });
            updatedBackgrounds[pIdx] = inpaintedUrl;
          } catch {
            // Keep original background on error
          }
        }
      }

      if (!cancelled && onChangeDocument) {
        onChangeDocument({
          ...doc,
          elements: cleanedElements,
          ...(updatedBackgrounds ? { pageBackgrounds: updatedBackgrounds } : {}),
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [doc.id, doc.elements?.length]);

  const openCoverModal = () => {
    setCoverSubtitle(doc.coverSubtitle || "PROJET / DOCUMENT");
    setCoverCompanyName(doc.coverCompanyName || "SIMPLIFY CREATIVE");
    setCoverDate(doc.coverDate || new Date(doc.createdAt || Date.now()).toLocaleDateString('fr-FR', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    }));
    setCoverDocType(doc.type || "Document Professionnel");
    setCoverImage(doc.coverImage || "");
    setShowCoverModal(true);
  };

  // Text element dragging states for Move Mode
  const [editorMode, setEditorMode] = useState<"edit" | "move">("edit");
  
  const { t, i18n } = useTranslation();
  const [speakState, setSpeakState] = useState<"idle" | "playing" | "paused">("idle");
  const [showAudioTools, setShowAudioTools] = useState<boolean>(false);
  const [speakVolume, setSpeakVolume] = useState<number>(1.0);
  const [speakRate, setSpeakRate] = useState<number>(1.0);
  const [spokenChunk, setSpokenChunk] = useState<string>("");
  
    const [isVoiceListening, setIsVoiceListening] = useState<boolean>(false);
  const [isCorrecting, setIsCorrecting] = useState<boolean>(false);
  const docRef = useRef(doc);
  const lastSpokenRangeRef = useRef<Range | null>(null);


  useEffect(() => {
    docRef.current = doc;
  }, [doc]);
  const [interimVoiceText, setInterimVoiceText] = useState<string>("");

  useEffect(() => {
    voiceService.setSpeakListener((state) => setSpeakState(state));
    voiceService.setChunkListener((chunk) => setSpokenChunk(chunk));
    voiceService.setListeners(
      (listening) => {
        setIsVoiceListening(listening);
        if (!listening) setInterimVoiceText("");
      },
      (errMsg) => showErrorToast(errMsg),
      (text) => setInterimVoiceText(text)
    );
  }, []);

  useEffect(() => {
    voiceService.setPageContext(activePageIndexLocal, i18n.language || "fr");
  }, [activePageIndexLocal, i18n.language]);

  
  
  
  useEffect(() => {
    if (speakState === 'playing' && spokenChunk) {
        try {
            // Remove punctuation that might have been added by TTS processing (e.g. artificial dots from HTML tags)
            let searchStr = spokenChunk.replace(/[.,;!?]/g, '').trim();
            
            if (searchStr) {
                if (lastSpokenRangeRef.current) {
                    const sel = window.getSelection();
                    sel?.removeAllRanges();
                    const r = lastSpokenRangeRef.current.cloneRange();
                    r.collapse(false);
                    sel?.addRange(r);
                }
                
                // Try searching the cleaned string without punctuation
                let found = (window as any).find(searchStr, false, false, false, false, false, false);
                
                if (!found) {
                    // Fallback 1: The original chunk with punctuation (if the DOM actually has the punctuation)
                    found = (window as any).find(spokenChunk.trim(), false, false, false, false, false, false);
                }
                
                if (!found) {
                    // Fallback 2: Just the first few words to anchor the highlight
                    const words = searchStr.split(/\s+/);
                    if (words.length >= 2) {
                        (window as any).find(words.slice(0, Math.min(4, words.length)).join(' '), false, false, false, false, false, false);
                    }
                }
                
                const sel = window.getSelection();
                if (sel && sel.rangeCount > 0) {
                    lastSpokenRangeRef.current = sel.getRangeAt(0).cloneRange();
                    
                    const node = sel.anchorNode?.parentElement;
                    if (node && node.scrollIntoView) {
                        node.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    }
                }
            }
        } catch (err) {
            console.warn("Highlight failed", err);
        }
    }
  }, [spokenChunk, speakState]);

  useEffect(() => {
    if (speakState === 'idle') {
         window.getSelection()?.removeAllRanges();
    }
  }, [speakState]);

  const handlePlaySpeak = (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const firstPage = document.getElementById("document-page-wrapper-0");
      if (firstPage) {
          const sel = window.getSelection();
          const range = document.createRange();
          range.setStart(firstPage, 0);
          range.collapse(true);
          sel?.removeAllRanges();
          sel?.addRange(range);
          lastSpokenRangeRef.current = range.cloneRange();
      }
      
      try {
          let textParts: string[] = [];
          for (let pIdx = 0; pIdx < pages.length; pIdx++) {
              const pText = extractPageTextForTts(doc, pIdx);
              if (pText && pText.trim()) textParts.push(pText);
          }
          const textToRead = textParts.join(". ");
          if (textToRead.trim()) {
              voiceService.speak(textToRead);
              return;
          }
      } catch (e) {}

      const fallbackText = cleanTextForTts(docRef.current?.content || "");
      if (fallbackText) {
          voiceService.speak(fallbackText);
      }
  };
  const handlePauseSpeak = (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      voiceService.pauseSpeaking();
  };

  const handleResumeSpeak = (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      voiceService.resumeSpeaking();
  };

  const handleStopSpeak = (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      voiceService.stopSpeaking();
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const volume = parseFloat(e.target.value);
      setSpeakVolume(volume);
      voiceService.setVolume(volume);
  };

  const handleRateChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
      const rate = parseFloat(e.target.value);
      setSpeakRate(rate);
      voiceService.setRate(rate);
  };

    
  const handlePlayPage = (pageIndex: number) => {
      // 1. Try extracting actual page content (HTML or PDF text layer)
      const pageText = extractPageTextForTts(doc, pageIndex);
      if (pageText && pageText.trim()) {
          voiceService.speak(pageText);
          return;
      }
      
      // 2. Fallback to DOM element text cleaned
      const pageContainer = document.getElementById(`document-page-wrapper-${pageIndex}`);
      if (pageContainer) {
          const domText = cleanTextForTts(pageContainer.innerText || pageContainer.textContent || "");
          if (domText.trim()) {
              voiceService.speak(domText);
              return;
          }
      }
        
      try {
          const docContent = docRef.current?.content || "[]";
          const parsed = JSON.parse(docContent);
          const pgs = Array.isArray(parsed) && parsed.length > 0 ? parsed.map((p: any) => typeof p === "string" ? p : (p ? JSON.stringify(p) : "")) : [docContent];
          if (pgs[pageIndex]) {
              const cleaned = cleanTextForTts(pgs[pageIndex]);
              if (cleaned) voiceService.speak(cleaned);
          }
      } catch (e) {}
  };



  const isSpeakingRef = useRef(false);
  useEffect(() => {
    isSpeakingRef.current = (speakState === 'playing');
  }, [speakState]);

  const prevActivePageIndexRef = useRef(activePageIndexLocal);
  useEffect(() => {
    if (prevActivePageIndexRef.current !== activePageIndexLocal) {
      prevActivePageIndexRef.current = activePageIndexLocal;
      // If voice reader is actively playing, immediately stop reading the previous page and read the newly active page!
      if (isSpeakingRef.current || speakState === 'playing') {
        voiceService.stopSpeaking();
        const t = setTimeout(() => {
          handlePlayPage(activePageIndexLocal);
        }, 100);
        return () => clearTimeout(t);
      }
    }
  }, [activePageIndexLocal, speakState]);

  const handleToggleVoice = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    ensureEditorFocus(activePageIndexLocal);
    await voiceService.toggle();
  };

  const [isEditingText, setIsEditingText] = useState(false);
  const [isContentFocused, setIsContentFocused] = useState(false);
  const [forceShowToolbar, setForceShowToolbar] = useState(false);
  const blurTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [isDesignSidebarOpen, setIsDesignSidebarOpen] = useState(typeof window !== "undefined" ? window.innerWidth > 768 : true);
  const [isPageSorterOpen, setIsPageSorterOpen] = useState(false);
  const [colorTarget, setColorTarget] = useState<"text" | "bg" | "border">("text");
  const [isToolbarHidden, setIsToolbarHidden] = useState<boolean>(false);
  const [toolbarOffset, setToolbarOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDraggingToolbar, setIsDraggingToolbar] = useState<boolean>(false);
  const [showLinkPrompt, setShowLinkPrompt] = useState(false);
  const [showAlignAllMenu, setShowAlignAllMenu] = useState(false);
  const [showCornerRadiusMenu, setShowCornerRadiusMenu] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkSelection, setLinkSelection] = useState<Range | null>(null);
  const [savedRange, setSavedRange] = useState<Range | null>(null);
  const [resizingBadge, setResizingBadge] = useState<{ id: string; w?: number; h?: number; x?: number; y?: number; fontSize?: number; content?: string; rotation?: number; pathPoints?: { x: number; y: number }[] } | null>(null);

  const [stampPickerOpen, setStampPickerOpen] = useState<{
    pageIndex: number;
    xPercent: number;
    yPercent: number;
  } | null>(null);
  const pendingImagePlacementRef = useRef<{ pageIndex: number; xPercent: number; yPercent: number } | null>(null);
  const directImageInputRef = useRef<HTMLInputElement>(null);
  const contentExtractionInputRef = useRef<HTMLInputElement>(null);
  const [isExtractingContent, setIsExtractingContent] = useState(false);
  const [extractionProgressMsg, setExtractionProgressMsg] = useState<string | null>(null);
  const [linkModalElementId, setLinkModalElementId] = useState<string | null>(null);
  const [showBookmarksModal, setShowBookmarksModal] = useState(false);
  const [showPdfAnalysisModal, setShowPdfAnalysisModal] = useState(false);
  const [activeLinkToast, setActiveLinkToast] = useState<string | null>(null);

  useEffect(() => {
    if (selectedElementIds.length > 0) {
      setIsToolbarHidden(false);
    }
  }, [selectedElementIds]);

  // Automatically detect interactive text, frame, and decorative band regions on any PDF page background
  useEffect(() => {
    const pIdx = Math.min(Math.max(0, activePageIndexLocal), Math.max(0, pages.length - 1));
    const pageBg = doc.pageBackgrounds?.[pIdx];
    const isRealBg = Boolean(pageBg && pageBg !== '#ffffff' && (pageBg.startsWith('data:') || pageBg.startsWith('http') || pageBg.startsWith('blob:')));
    if (!isRealBg || !pageBg) return;

    const existingTxtCount = doc.pageTextLayers?.[pIdx]?.length || 0;
    const existingImgCount = doc.pageImageLayers?.[pIdx]?.length || 0;
    const hasPageElements = activePageElements.length > 0;
    if (existingTxtCount > 0 || existingImgCount > 0 || hasPageElements || pages.length > 10) return;

    const cacheKey = `${doc.id}_p${pIdx}_${pageBg.length}`;
    if (autoHydratedPagesRef.current.has(cacheKey)) return;
    autoHydratedPagesRef.current.add(cacheKey);

    const pDim = doc.pageDimensions?.[pIdx] || { width: standardDocW || 800, height: standardDocH || 1132 };
    const targetW = Number(pDim.width) || 800;
    const targetH = Number(pDim.height) || 1132;

    let cancelled = false;
    detectRegionsFromPageDataUrl(pageBg, targetW, targetH, pIdx).then(({ textRegions, imageRegions }) => {
      if (cancelled) return;
      if (textRegions.length === 0 && imageRegions.length === 0) return;

      const pageElementsOnIdx = (doc.elements || []).filter(el => (el.pageIndex ?? 0) === pIdx);
      const filteredTextRegions = textRegions.filter(tr => {
        const cx = tr.x + tr.width / 2;
        const cy = tr.y + tr.height / 2;
        return !pageElementsOnIdx.some(el => {
          if (el.type !== "text") return false;
          const elX = ((el.x || 0) / 100) * targetW;
          const elY = ((el.y || 0) / 100) * targetH;
          return cx >= elX - 6 && cx <= elX + (el.width || 80) + 6 && cy >= elY - 6 && cy <= elY + (el.height || 24) + 6;
        });
      });

      const filteredImageRegions = imageRegions.filter(ir => {
        const cx = ir.x + ir.width / 2;
        const cy = ir.y + ir.height / 2;
        return !pageElementsOnIdx.some(el => {
          if (el.type !== "image" && el.elementKind !== "frame") return false;
          const elX = ((el.x || 0) / 100) * targetW;
          const elY = ((el.y || 0) / 100) * targetH;
          return Math.abs(cx - (elX + (el.width || 80) / 2)) < 14 && Math.abs(cy - (elY + (el.height || 24) / 2)) < 14;
        });
      });

      const nextTextLayers = [...(doc.pageTextLayers || [])];
      while (nextTextLayers.length <= pIdx) nextTextLayers.push([]);
      if ((nextTextLayers[pIdx] || []).length === 0) {
        nextTextLayers[pIdx] = filteredTextRegions;
      }

      const nextImageLayers = [...(doc.pageImageLayers || [])];
      while (nextImageLayers.length <= pIdx) nextImageLayers.push([]);
      if ((nextImageLayers[pIdx] || []).length === 0) {
        nextImageLayers[pIdx] = filteredImageRegions;
      }

      if (onChangeDocument) {
        onChangeDocument({
          ...doc,
          pageTextLayers: nextTextLayers,
          pageImageLayers: nextImageLayers
        });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [doc.id, activePageIndexLocal, doc.pageBackgrounds, doc.pageTextLayers, doc.pageImageLayers, doc.elements?.length, pages.length, standardDocW, standardDocH]);

  const toolbarDragStartPos = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const toolbarDragStartOffset = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const pinnedToolbarPosRef = useRef<{ top: number; left: number } | null>(null);

  const startFloatingToolbarDrag = (e: React.PointerEvent<HTMLElement>) => {
    e.stopPropagation();
    e.preventDefault();
    toolbarDragStartPos.current = { x: e.clientX, y: e.clientY };
    toolbarDragStartOffset.current = { ...toolbarOffset };
    const startBaseTop = pinnedToolbarPosRef.current
      ? pinnedToolbarPosRef.current.top
      : (floatingToolbarPos?.top ?? 12) + toolbarOffset.y;
    const startBaseLeft = pinnedToolbarPosRef.current
      ? pinnedToolbarPosRef.current.left
      : (floatingToolbarPos?.left ?? 12) + toolbarOffset.x;

    const handlePointerMove = (moveEvent: PointerEvent) => {
      const dx = moveEvent.clientX - toolbarDragStartPos.current.x;
      const dy = moveEvent.clientY - toolbarDragStartPos.current.y;
      const nextTop = Math.max(4, startBaseTop + dy);
      const nextLeft = Math.max(4, startBaseLeft + dx);
      pinnedToolbarPosRef.current = { top: nextTop, left: nextLeft };
      setToolbarOffset({ x: 0, y: 0 });
      setFloatingToolbarPos((prev) => ({
        top: nextTop,
        left: nextLeft,
        placement: prev?.placement || "top",
        maxWidth: prev?.maxWidth,
      }));
    };

    const handlePointerUp = () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
  };

  // Undo/Redo history tracking
  interface HistoryState {
    pages: string[];
    signatures: DocumentSignature[];
    elements: DocumentElement[];
    styleSettings?: DocumentStyleSettings;
    pageBackgrounds?: string[];
  }
  const [history, setHistory] = useState<HistoryState[]>([]);
  const [historyPointer, setHistoryPointer] = useState<number>(-1);
  const prevDocIdRef = useRef<string | null>(null);

  const lastKnownContentRef = useRef<string>("");
  const lastKnownSignaturesRef = useRef<string>("");
  const restoringStateRef = useRef<{ content: string; signatures: string; elements?: string; styleSettings?: string; pageBackgrounds?: string } | null>(null);
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const fileTemplateInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && activeSignatureId && onClearActiveSignature) {
        onClearActiveSignature();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeSignatureId, onClearActiveSignature]);

  const [floatingToolbarPos, setFloatingToolbarPos] = useState<{ top: number; left: number; placement: 'top' | 'bottom'; maxWidth?: number } | null>(null);

  const updateFloatingToolbarPosition = () => {
    if (isPreviewMode || isExporting) {
      setFloatingToolbarPos(null);
      return;
    }
    const hasSelectedElements = selectedElementIds.length >= 1;
    const isSingleSig = selectedSigId !== null && selectedElementIds.length === 0;

    if (!hasSelectedElements && !isSingleSig) {
      setFloatingToolbarPos(null);
      return;
    }

    const wrapper = document.getElementById("document-wrapper");
    if (!wrapper) {
      setFloatingToolbarPos(null);
      return;
    }

    let elNode: HTMLElement | null = null;
    if (hasSelectedElements) {
      elNode = document.getElementById(`canvas-element-${selectedElementIds[0]}`);
    } else if (isSingleSig) {
      elNode = document.getElementById(`canvas-signature-${selectedSigId}`);
    }

    if (!elNode) {
      setFloatingToolbarPos(null);
      return;
    }

    const elRect = elNode.getBoundingClientRect();
    const wrapRect = wrapper.getBoundingClientRect();

    const elTopInWrapper = elRect.top - wrapRect.top + wrapper.scrollTop;
    const elLeftInWrapper = elRect.left - wrapRect.left + wrapper.scrollLeft;

    const tbNode =
      document.getElementById("floating-element-toolbar") ||
      document.getElementById("floating-signature-toolbar");
    const tbHeight = tbNode ? Math.max(38, tbNode.offsetHeight) : 42;
    const maxAllowedW = Math.max(180, wrapper.clientWidth - 16);

    if (pinnedToolbarPosRef.current) {
      setFloatingToolbarPos({
        top: pinnedToolbarPosRef.current.top,
        left: pinnedToolbarPosRef.current.left,
        placement: 'top',
        maxWidth: maxAllowedW
      });
      return;
    }

    const measuredTbW = tbNode ? tbNode.offsetWidth : Math.min(maxAllowedW, 360);
    const tbWidth = Math.min(maxAllowedW, Math.max(180, measuredTbW));

    let top = elTopInWrapper - tbHeight - 10;
    let placement: 'top' | 'bottom' = 'top';

    if (top < wrapper.scrollTop + 8) {
      top = elTopInWrapper + elRect.height + 10;
      placement = 'bottom';
    }

    let left = elLeftInWrapper + (elRect.width / 2) - (tbWidth / 2);
    const minLeft = wrapper.scrollLeft + 8;
    const maxLeft = Math.max(minLeft, wrapper.scrollLeft + wrapper.clientWidth - tbWidth - 8);
    left = Math.max(minLeft, Math.min(maxLeft, left));

    setFloatingToolbarPos({ top, left, placement, maxWidth: maxAllowedW });
  };

  useEffect(() => {
    setIsToolbarHidden(false);
    if (!pinnedToolbarPosRef.current) {
      setToolbarOffset({ x: 0, y: 0 });
    }
    updateFloatingToolbarPosition();
    const t1 = setTimeout(updateFloatingToolbarPosition, 35);
    const t2 = setTimeout(updateFloatingToolbarPosition, 120);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [selectedElementIds, selectedSigId, zoom, doc.elements, doc.signatures]);

  useEffect(() => {
    const wrapper = document.getElementById("document-wrapper");
    if (!wrapper) return;
    const handleScrollOrResize = () => {
      if (selectedElementIds.length >= 1 || selectedSigId !== null) {
        updateFloatingToolbarPosition();
      }
    };
    wrapper.addEventListener("scroll", handleScrollOrResize, { passive: true });
    window.addEventListener("resize", handleScrollOrResize, { passive: true });
    return () => {
      wrapper.removeEventListener("scroll", handleScrollOrResize);
      window.removeEventListener("resize", handleScrollOrResize);
    };
  }, [selectedElementIds, selectedSigId]);

  const calculateFitZoom = (mode: 'page' | 'width' = 'width', isManualUserAction: boolean = false, overrideW?: number, overrideH?: number) => {
    const wrapper = document.getElementById("document-wrapper");
    const isVisual = doc.type === "Visuel" || doc.styleSettings?.isVisualMode;
    const docDimensions = doc.pageDimensions || [];
    const allValidWidths = docDimensions.map(d => Number(d?.width)).filter(w => !isNaN(w) && w > 0);
    const maxPageWidth = allValidWidths.length > 0 ? allValidWidths[0] : (isVisual ? 1080 : (standardDocW || 800));
    const currentDimW = Number(docDimensions[activePageIndexLocal]?.width);
    const activePageW = !isNaN(currentDimW) && currentDimW > 0 ? currentDimW : maxPageWidth;
    const customVisualW = Number(overrideW) || Number(doc.styleSettings?.visualWidth);
    const effectivePageW = customVisualW > 0 ? customVisualW : (isVisual ? activePageW : (standardDocW || 800));

    const currentDimH = Number(docDimensions[activePageIndexLocal]?.height);
    const maxPageHeight = isVisual ? 1080 : (standardDocH || 1132);
    const activePageH = !isNaN(currentDimH) && currentDimH > 0 ? currentDimH : maxPageHeight;
    const customVisualH = Number(overrideH) || Number(doc.styleSettings?.visualHeight);
    const effectivePageH = customVisualH > 0 ? customVisualH : (isVisual ? activePageH : (standardDocH || 1132));

    const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
    const sidebarWidth = (!isPreviewMode && !isFullscreen && !isDesignSidebarOpen) ? (isMobile ? 56 : 64) : 0;
    
    // Accurately measure available width from wrapper or window minus lateral sidebar
    const wrapW = wrapper && wrapper.clientWidth > 50 ? wrapper.clientWidth : (window.innerWidth - sidebarWidth);
    const isNearStandardA4 =
      (customVisualW >= 785 && customVisualW <= 815 && customVisualH >= 1110 && customVisualH <= 1145) ||
      (customVisualW === 595 && customVisualH === 842);
    const isCustomNonA4Format = customVisualW > 0 && customVisualH > 0 && !isNearStandardA4;
    const padX = isMobile ? (isCustomNonA4Format ? 16 : 0) : 20;
    const availW = Math.max(120, wrapW - padX);

    const wrapH = wrapper && wrapper.clientHeight > 100 
      ? wrapper.clientHeight 
      : (window.innerHeight - (isMobile ? 120 : 140));
    
    const padY = isMobile ? (isCustomNonA4Format ? 24 : 8) : 24;
    const availH = Math.max(120, wrapH - padY);

    const scaleW = availW / effectivePageW;
    const scaleH = availH / effectivePageH;

    let targetZoom: number;
    if (mode === 'page' || isCustomNonA4Format) {
      const fitScale = Math.min(scaleW, scaleH);
      targetZoom = isMobile 
        ? Math.min(1.0, Math.max(0.15, fitScale))
        : Math.min(1.35, Math.max(0.2, fitScale));
    } else {
      // 'width' mode: occupies 100% of the available width to eliminate left and right empty space
      targetZoom = scaleW;
    }

    const clamped = Math.max(0.15, Math.min(2.5, Number(targetZoom.toFixed(3))));
    if (isManualUserAction) {
      isZoomManuallySet.current = true;
    }
    setZoom(clamped);
  };

  const lastResizeWidthRef = useRef<number>(typeof window !== 'undefined' ? window.innerWidth : 0);

  useEffect(() => {
    const t1 = setTimeout(() => {
      if (!isZoomManuallySet.current) {
        calculateFitZoom('width', false);
      }
    }, 30);

    const handleResize = () => {
      if (typeof window === 'undefined') return;
      const curW = window.innerWidth;
      const widthChanged = Math.abs(curW - lastResizeWidthRef.current) >= 4;
      // On mobile, opening the virtual keyboard shrinks window.innerHeight without changing innerWidth:
      // ignore height-only resizes so the certificate/template never shrinks when tapping or typing!
      if (curW < 768 && !widthChanged) {
        return;
      }
      lastResizeWidthRef.current = curW;
      if (!isZoomManuallySet.current) {
        calculateFitZoom('width', false);
      }
    };
    window.addEventListener('resize', handleResize, { passive: true });

    return () => {
      clearTimeout(t1);
      window.removeEventListener('resize', handleResize);
    };
  }, [doc.id, doc.pageDimensions?.length, doc.styleSettings?.visualWidth, doc.styleSettings?.visualHeight]);

  const handleSelectThumbnailPage = useCallback((idx: number) => {
    setActivePageIndexLocal(idx);
    const wrapper = document.getElementById("document-wrapper");
    if (wrapper) {
      wrapper.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
    if (onActivePageChange) {
      React.startTransition(() => {
        onActivePageChange(idx);
      });
    }
  }, [onActivePageChange]);

  const navigateToInternalTarget = useCallback((targetPageIndex: number, targetYPercent?: number, targetElementId?: string) => {
    const maxPage = Math.max(0, (pages?.length || 1) - 1);
    const validPage = Math.max(0, Math.min(maxPage, targetPageIndex));
    playPageTurnSound();
    setActivePageIndexLocal(validPage);
    if (onActivePageChange) {
      onActivePageChange(validPage);
    }

    setActiveLinkToast(`Navigation vers la Page ${validPage + 1}`);
    setTimeout(() => {
      setActiveLinkToast(prev => prev === `Navigation vers la Page ${validPage + 1}` ? null : prev);
    }, 2200);

    setTimeout(() => {
      if (targetElementId) {
        const targetElNode = document.getElementById(`canvas-element-${targetElementId}`);
        if (targetElNode) {
          targetElNode.scrollIntoView({ behavior: "smooth", block: "center" });
          targetElNode.classList.add("ring-4", "ring-blue-500");
          setTimeout(() => targetElNode.classList.remove("ring-4", "ring-blue-500"), 1800);
          return;
        }
      }
      const pageContainer = document.getElementById(`document-page-container-${validPage}`) || document.getElementById(`document-page-wrapper-${validPage}`);
      const wrapper = document.getElementById("document-wrapper");
      if (pageContainer && wrapper) {
        const pageRect = pageContainer.getBoundingClientRect();
        const wrapRect = wrapper.getBoundingClientRect();
        const yOffsetPx = targetYPercent !== undefined ? (targetYPercent / 100) * pageRect.height : 0;
        const targetScrollTop = wrapper.scrollTop + (pageRect.top - wrapRect.top) + yOffsetPx - 24;
        wrapper.scrollTo({ top: Math.max(0, targetScrollTop), behavior: "smooth" });
      } else if (pageContainer) {
        pageContainer.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }, 80);
  }, [pages?.length, onActivePageChange]);

  const handleFollowElementLink = useCallback((el: DocumentElement) => {
    const linkData = el.linkData;
    if (linkData) {
      if (linkData.linkType === 'internal') {
        let resolvedPage = linkData.targetPageIndex ?? 0;
        if (linkData.targetPageId && Array.isArray(doc.pageIds)) {
          const idxById = doc.pageIds.indexOf(linkData.targetPageId);
          if (idxById !== -1) resolvedPage = idxById;
        }
        if (linkData.targetElementId) {
          const targetEl = (doc.elements || []).find(item => item.id === linkData.targetElementId);
          if (targetEl && typeof targetEl.pageIndex === 'number') {
            resolvedPage = targetEl.pageIndex;
          }
        }
        navigateToInternalTarget(resolvedPage, linkData.targetY, linkData.targetElementId);
        return;
      }
      if (linkData.linkType === 'external' && linkData.url) {
        const a = document.createElement('a');
        a.href = linkData.url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        return;
      }
    }
    if (el.link) {
      if (el.link.startsWith('#page-')) {
        const pNum = parseInt(el.link.replace('#page-', ''), 10);
        if (!isNaN(pNum)) {
          navigateToInternalTarget(Math.max(0, pNum - 1), 0);
          return;
        }
      }
      const a = document.createElement('a');
      a.href = el.link;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }
  }, [doc.pageIds, doc.elements, navigateToInternalTarget]);

  const historyStackRef = useRef<typeof history>([]);
  const historyPtrRef = useRef<number>(0);

  const handleUndo = () => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    const currentPtr = historyPtrRef.current;
    const stack = historyStackRef.current;
    if (currentPtr > 0 && stack.length > 0) {
      const prevPointer = currentPtr - 1;
      const prevState = stack[prevPointer];
      if (!prevState) return;

      const contentStr = JSON.stringify(prevState.pages);
      const sigsStr = JSON.stringify(prevState.signatures || []);
      const elementsStr = getElementsFingerprint(prevState.elements);
      const styleStr = JSON.stringify(prevState.styleSettings || {});
      const pageBgStr = getPageBgFingerprint(prevState.pageBackgrounds);

      lastKnownContentRef.current = contentStr;
      lastKnownSignaturesRef.current = sigsStr;
      (lastKnownContentRef as any).elements = elementsStr;
      (lastKnownContentRef as any).styleSettings = styleStr;
      (lastKnownContentRef as any).pageBackgrounds = pageBgStr;

      restoringStateRef.current = { 
        content: contentStr, 
        signatures: sigsStr, 
        elements: elementsStr,
        styleSettings: styleStr,
        pageBackgrounds: pageBgStr,
        timestamp: Date.now()
      } as any;

      historyPtrRef.current = prevPointer;
      setHistoryPointer(prevPointer);
      
      // Bump repaginateToken so that SmoothContentEditable forces an update across all sections/pages immediately
      setRepaginateToken(prev => prev + 1);

      const clonedElements = (prevState.elements || []).map(el => ({ ...el }));
      const clonedSignatures = (prevState.signatures || []).map(sig => ({ ...sig }));

      if (onChangeDocument) {
        onChangeDocument({ 
          ...doc, 
          content: contentStr, 
          signatures: clonedSignatures, 
          elements: clonedElements,
          ...(prevState.styleSettings ? { styleSettings: { ...prevState.styleSettings } } : {}),
          ...(prevState.pageBackgrounds ? { pageBackgrounds: [...prevState.pageBackgrounds] } : {})
        });
      } else {
        if (onUpdateContentAndSignatures) {
          onUpdateContentAndSignatures(contentStr, clonedSignatures);
        } else {
          onChangeContent(contentStr);
          onUpdateSignatures(clonedSignatures);
        }
      }
    }
  };

  const handleRedo = () => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    const currentPtr = historyPtrRef.current;
    const stack = historyStackRef.current;
    if (currentPtr < stack.length - 1) {
      const nextPointer = currentPtr + 1;
      const nextState = stack[nextPointer];
      if (!nextState) return;

      const contentStr = JSON.stringify(nextState.pages);
      const sigsStr = JSON.stringify(nextState.signatures || []);
      const elementsStr = getElementsFingerprint(nextState.elements);
      const styleStr = JSON.stringify(nextState.styleSettings || {});
      const pageBgStr = getPageBgFingerprint(nextState.pageBackgrounds);

      lastKnownContentRef.current = contentStr;
      lastKnownSignaturesRef.current = sigsStr;
      (lastKnownContentRef as any).elements = elementsStr;
      (lastKnownContentRef as any).styleSettings = styleStr;
      (lastKnownContentRef as any).pageBackgrounds = pageBgStr;

      restoringStateRef.current = { 
        content: contentStr, 
        signatures: sigsStr, 
        elements: elementsStr,
        styleSettings: styleStr,
        pageBackgrounds: pageBgStr,
        timestamp: Date.now()
      } as any;

      historyPtrRef.current = nextPointer;
      setHistoryPointer(nextPointer);
      
      // Bump repaginateToken so that SmoothContentEditable forces an update across all sections/pages immediately
      setRepaginateToken(prev => prev + 1);

      const clonedElements = (nextState.elements || []).map(el => ({ ...el }));
      const clonedSignatures = (nextState.signatures || []).map(sig => ({ ...sig }));

      if (onChangeDocument) {
        onChangeDocument({ 
          ...doc, 
          content: contentStr, 
          signatures: clonedSignatures, 
          elements: clonedElements,
          ...(nextState.styleSettings ? { styleSettings: { ...nextState.styleSettings } } : {}),
          ...(nextState.pageBackgrounds ? { pageBackgrounds: [...nextState.pageBackgrounds] } : {})
        });
      } else {
        if (onUpdateContentAndSignatures) {
          onUpdateContentAndSignatures(contentStr, clonedSignatures);
        } else {
          onChangeContent(contentStr);
          onUpdateSignatures(clonedSignatures);
        }
      }
    }
  };

  // Keyboard Shortcuts (Ctrl+Z / Ctrl+Y / Ctrl+C / Ctrl+V / Ctrl+D / Ctrl+G / Delete)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't intercept shortcuts when editing title or another focusable input
      const activeEl = document.activeElement;
      if (activeEl && (activeEl.tagName === "INPUT" || activeEl.tagName === "TEXTAREA" || (activeEl as HTMLElement).isContentEditable)) {
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        handleRedo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "c") {
        if (selectedElementIds.length > 0) {
          e.preventDefault();
          const copied = (doc.elements || []).filter(el => selectedElementIds.includes(el.id));
          clipboardElementsRef.current = copied;
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "v") {
        if (clipboardElementsRef.current.length > 0) {
          e.preventDefault();
          const existingElements = doc.elements || [];
          let maxZ = existingElements.reduce((max, el) => Math.max(max, el.zIndex || 20), 20);
          const newIds: string[] = [];
          const pasted = clipboardElementsRef.current.map((item, idx) => {
            maxZ += 2;
            const newId = `el_${Date.now()}_${idx}_${Math.random().toString(36).substr(2, 6)}`;
            newIds.push(newId);
            return {
              ...item,
              id: newId,
              pageIndex: activePageIndexLocal,
              x: Math.min(90, (item.x || 0) + 3),
              y: Math.min(90, (item.y || 0) + 3),
              zIndex: maxZ
            };
          });
          if (onChangeDocument) {
            onChangeDocument({ ...doc, elements: [...existingElements, ...pasted] });
          }
          setSelectedElementIds(newIds);
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") {
        if (selectedElementIds.length > 0) {
          e.preventDefault();
          const existingElements = doc.elements || [];
          let maxZ = existingElements.reduce((max, el) => Math.max(max, el.zIndex || 20), 20);
          const newIds: string[] = [];
          const duplicated = existingElements
            .filter(el => selectedElementIds.includes(el.id))
            .map((item, idx) => {
              maxZ += 2;
              const newId = `el_${Date.now()}_${idx}_${Math.random().toString(36).substr(2, 6)}`;
              newIds.push(newId);
              return {
                ...item,
                id: newId,
                x: Math.min(90, (item.x || 0) + 3),
                y: Math.min(90, (item.y || 0) + 3),
                zIndex: maxZ
              };
            });
          if (onChangeDocument && duplicated.length > 0) {
            onChangeDocument({ ...doc, elements: [...existingElements, ...duplicated] });
            setSelectedElementIds(newIds);
          }
        }
      } else if (e.key === "Delete" || e.key === "Backspace") {
        if (selectedElementIds.length > 0) {
           e.preventDefault();
           const lockedIds = new Set(
             (doc.elements || [])
               .filter(el => selectedElementIds.includes(el.id) && el.isLocked)
               .map(el => el.id)
           );
           const updated = (doc.elements || []).filter(
             el => !selectedElementIds.includes(el.id) || el.isLocked
           );
           if (onChangeDocument) {
             onChangeDocument({ ...doc, elements: updated });
           }
           setSelectedElementIds(Array.from(lockedIds));
        } else if (selectedSigId) {
           e.preventDefault();
           const updated = doc.signatures.filter(s => s.id !== selectedSigId);
           onUpdateSignatures(updated);
           setSelectedSigId(null);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [historyPointer, history, editorMode, selectedElementIds, selectedSigId, doc, activePageIndexLocal]);

  // Sync parent doc adjustments to the Undo/Redo history stack
  useEffect(() => {
    if (!doc) return;
    
    const currentContent = doc.content || "[]";
    const currentSignaturesStr = JSON.stringify(doc.signatures || []);
    const currentElementsStr = getElementsFingerprint(doc.elements);
    const currentStyleStr = JSON.stringify(doc.styleSettings || {});
    const currentPageBgStr = getPageBgFingerprint(doc.pageBackgrounds);

    // 1. If document ID changed, reset the history stack
    if (prevDocIdRef.current !== doc.id) {
      prevDocIdRef.current = doc.id;
      let initialPages: string[] = [];
      try {
        const parsed = JSON.parse(currentContent);
        if (Array.isArray(parsed)) {
          initialPages = parsed;
        } else {
          initialPages = [currentContent || "<p><br/></p>"];
        }
      } catch (e) {
        initialPages = [currentContent || "<p><br/></p>"];
      }
      if (initialPages.length === 0) {
        initialPages = ["<p><br/></p>"];
      }
      const initialSigs = (doc.signatures || []).map(s => ({ ...s }));
      const initialElements = (doc.elements || []).map(el => ({ ...el }));
      const initialStyleSettings = doc.styleSettings ? { ...doc.styleSettings } : undefined;
      const initialPageBackgrounds = doc.pageBackgrounds ? [...doc.pageBackgrounds] : [];

      const initialEntry = { 
        pages: initialPages, 
        signatures: initialSigs, 
        elements: initialElements,
        styleSettings: initialStyleSettings,
        pageBackgrounds: initialPageBackgrounds
      };

      historyStackRef.current = [initialEntry];
      historyPtrRef.current = 0;
      setHistory([initialEntry]);
      setHistoryPointer(0);

      lastKnownContentRef.current = currentContent;
      lastKnownSignaturesRef.current = currentSignaturesStr;
      (lastKnownContentRef as any).elements = currentElementsStr;
      (lastKnownContentRef as any).styleSettings = currentStyleStr;
      (lastKnownContentRef as any).pageBackgrounds = currentPageBgStr;
      restoringStateRef.current = null;
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      return;
    }

    // 2. If we are currently restoring a history state (Undo/Redo), absorb echo render without pushing
    if (restoringStateRef.current) {
      lastKnownContentRef.current = currentContent;
      lastKnownSignaturesRef.current = currentSignaturesStr;
      (lastKnownContentRef as any).elements = currentElementsStr;
      (lastKnownContentRef as any).styleSettings = currentStyleStr;
      (lastKnownContentRef as any).pageBackgrounds = currentPageBgStr;
      restoringStateRef.current = null;
      return;
    }

    // 3. Detect if content, signatures, elements, styles or pageBackgrounds changed
    const contentChanged = lastKnownContentRef.current !== currentContent;
    const signaturesChanged = lastKnownSignaturesRef.current !== currentSignaturesStr;
    const elementsChanged = (lastKnownContentRef as any).elements !== currentElementsStr;
    const styleChanged = (lastKnownContentRef as any).styleSettings !== currentStyleStr;
    const pageBgChanged = (lastKnownContentRef as any).pageBackgrounds !== currentPageBgStr;

    if (contentChanged || signaturesChanged || elementsChanged || styleChanged || pageBgChanged) {
      let currentPages: string[] = [];
      try {
        const parsed = JSON.parse(currentContent);
        if (Array.isArray(parsed)) {
          currentPages = parsed;
        } else {
          currentPages = [currentContent || "<p><br/></p>"];
        }
      } catch (e) {
        currentPages = [currentContent || "<p><br/></p>"];
      }
      if (currentPages.length === 0) {
        currentPages = ["<p><br/></p>"];
      }
      const currentSigs = (doc.signatures || []).map(s => ({ ...s }));
      const currentElements = (doc.elements || []).map(el => ({ ...el }));
      const currentStyleSettings = doc.styleSettings ? { ...doc.styleSettings } : undefined;
      const currentPageBackgrounds = doc.pageBackgrounds ? [...doc.pageBackgrounds] : [];

      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }

      const activePtr = historyPtrRef.current;
      const currentTop = historyStackRef.current[activePtr];
      const isDiscreteAction =
        elementsChanged ||
        signaturesChanged ||
        styleChanged ||
        pageBgChanged ||
        (contentChanged && currentPages.length !== (currentTop?.pages.length ?? 0));

      const pushState = () => {
        const ptr = historyPtrRef.current;
        const baseStack = historyStackRef.current.slice(Math.max(0, ptr - 39), ptr + 1);
        const topEntry = baseStack[baseStack.length - 1];

        // Deduplicate if identical to top entry
        if (
          topEntry &&
          JSON.stringify(topEntry.pages) === currentContent &&
          JSON.stringify(topEntry.signatures || []) === currentSignaturesStr &&
          getElementsFingerprint(topEntry.elements) === currentElementsStr &&
          JSON.stringify(topEntry.styleSettings || {}) === currentStyleStr &&
          getPageBgFingerprint(topEntry.pageBackgrounds) === currentPageBgStr
        ) {
          lastKnownContentRef.current = currentContent;
          lastKnownSignaturesRef.current = currentSignaturesStr;
          (lastKnownContentRef as any).elements = currentElementsStr;
          (lastKnownContentRef as any).styleSettings = currentStyleStr;
          (lastKnownContentRef as any).pageBackgrounds = currentPageBgStr;
          return;
        }

        const nextEntry = { 
          pages: currentPages, 
          signatures: currentSigs, 
          elements: currentElements,
          styleSettings: currentStyleSettings,
          pageBackgrounds: currentPageBackgrounds
        };
        const nextStack = [...baseStack, nextEntry];
        const nextPtr = nextStack.length - 1;

        historyStackRef.current = nextStack;
        historyPtrRef.current = nextPtr;
        setHistory(nextStack);
        setHistoryPointer(nextPtr);

        lastKnownContentRef.current = currentContent;
        lastKnownSignaturesRef.current = currentSignaturesStr;
        (lastKnownContentRef as any).elements = currentElementsStr;
        (lastKnownContentRef as any).styleSettings = currentStyleStr;
        (lastKnownContentRef as any).pageBackgrounds = currentPageBgStr;
      };

      if (isDiscreteAction) {
        pushState();
      } else {
        debounceTimerRef.current = setTimeout(() => {
          pushState();
        }, 180);
      }
    }
  }, [doc]);

  // Canva Pro design additions

  // Maintain mobile screen flag and trigger fit zoom
  useEffect(() => {
    const handleResize = () => {
      const w = window.innerWidth;
      setIsMobileWidth(w < 640);
      if (!isZoomManuallySet.current) {
        calculateFitZoom('width', false);
      }
    };
    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [doc.type, doc.styleSettings, doc.pageDimensions, isDesignSidebarOpen]);

  const handleContentChange = (newPages: string[], overrideStyle?: any) => {
    const contentStr = JSON.stringify(newPages);
    const latestDoc = docRef.current || doc;
    const nextDoc = { ...latestDoc, content: contentStr, ...(overrideStyle ? { styleSettings: overrideStyle } : {}) };
    docRef.current = nextDoc;
    pagesRef.current = newPages;
    if (onChangeDocument) {
      onChangeDocument(nextDoc);
    } else if (onUpdateContentAndSignatures) {
      onUpdateContentAndSignatures(contentStr, doc.signatures);
    } else {
      onChangeContent(contentStr);
    }
  };

  const handleAlignAll = (alignment: string) => {
    const newPages = pages.map(pageContent => {
      const tempDiv = document.createElement("div");
      tempDiv.innerHTML = sanitizeRichHtml(pageContent);
      const blocks = tempDiv.querySelectorAll("p, div, h1, h2, h3, h4, h5, h6, li, td, th");
      blocks.forEach((el) => {
        if (el instanceof HTMLElement) {
          el.style.textAlign = alignment;
        }
      });
      return tempDiv.innerHTML;
    });
    handleContentChange(newPages);
    setShowAlignAllMenu(false);
  };

  const handleAlignSelection = (alignment: string) => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    
    const activeEl = document.activeElement as HTMLElement;
    if (!activeEl || activeEl.getAttribute('contenteditable') !== 'true') return;

    // Ensure text is safely wrapped in a block before aligning
    try {
      document.execCommand('formatBlock', false, 'DIV');
    } catch(e) {}
    
    // Execute native command as baseline
    document.execCommand('justify' + alignment, false, '');
    
    const alignValue = alignment.toLowerCase() === 'full' ? 'justify' : alignment.toLowerCase();

    try {
      // 1. Manually apply to all block elements partially or fully in the selection
      const blocks = activeEl.querySelectorAll('div, p, h1, h2, h3, h4, h5, h6, li, td, th');
      let applied = false;
      blocks.forEach(el => {
        if (sel.containsNode(el, true)) {
          (el as HTMLElement).style.textAlign = alignValue;
          el.removeAttribute('align');
          applied = true;
        }
      });

      // 2. Fallback to anchor parent if no internal blocks matched
      if (!applied) {
        let node = sel.anchorNode;
        let block = node?.nodeType === 3 ? node.parentElement : node as HTMLElement;
        while (block && block !== activeEl) {
          if (['DIV', 'P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'TD', 'TH'].includes(block.tagName)) {
            block.style.textAlign = alignValue;
            block.removeAttribute('align');
            break;
          }
          block = block.parentElement as HTMLElement;
        }
      }
    } catch(e) {
      console.warn("Manual alignment adjustment failed", e);
    }

    // 3. STRICT ENFORCEMENT: Never allow the root page container to have text-align
    if (activeEl.style.textAlign) activeEl.style.textAlign = '';
    if (activeEl.getAttribute('align')) activeEl.removeAttribute('align');

    activeEl.dispatchEvent(new Event('input', { bubbles: true }));
  };

  const executeCommand = (command: string, value: string = '', savedRangeToRestore?: Range | null) => {
    if (savedRangeToRestore) {
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(savedRangeToRestore);
      
      let node: Node | null = savedRangeToRestore.startContainer;
      let ce: HTMLElement | null = node instanceof HTMLElement ? node : node.parentElement;
      while (ce && ce.getAttribute('contenteditable') !== 'true') {
        ce = ce.parentElement;
      }
      if (ce) {
        ce.focus();
      }
    }

    document.execCommand(command, false, value);
    let activeEl = document.activeElement;
    if (activeEl && activeEl.getAttribute('contenteditable') === 'true') {
      activeEl.dispatchEvent(new Event('input', { bubbles: true }));
    } else {
      const selection = window.getSelection();
      if (selection && selection.rangeCount > 0) {
        let node = selection.focusNode as Node | null;
        while (node && (node as HTMLElement).getAttribute && (node as HTMLElement).getAttribute('contenteditable') !== 'true') {
          node = node.parentNode as Node;
        }
        if (node) {
          node.dispatchEvent(new Event('input', { bubbles: true }));
        }
      }
    }
  };

  
  const handleDownloadSingleElement = async (
    el: DocumentElement | DocumentSignature, 
    docTitle: string = "Element", 
    format: "png" | "jpg" = "png",
    withoutBg: boolean = false
  ) => {
    if (!el) return;
    setExportProgress(withoutBg ? "Téléchargement sans arrière-plan..." : "Téléchargement élément...");
    setIsExporting(true);
    try {
      const authResult = await requestExportAuthorization(doc.id, format);
      if (!authResult.success) {
        setIsExporting(false);
        setExportProgress(null);
        handleMonetizationError(authResult.rawRes || authResult);
        return;
      }

      const isSig = 'image' in el && !('type' in el);
      const ext = (withoutBg || format === 'png') ? 'png' : 'jpg';
      const mimeType = (withoutBg || format === 'png') ? 'image/png' : 'image/jpeg';
      const fileName = `${docTitle}_${isSig ? 'signature' : (el as DocumentElement).type}_${el.id.slice(-6)}${withoutBg ? '_transparent' : ''}`;
      
      if (isSig) {
        const sig = el as DocumentSignature;
        if (sig.image.startsWith('data:')) {
          const res = await fetch(sig.image);
          const blob = await res.blob();
          saveAs(blob, `${fileName}.${ext}`);
        } else {
          saveAs(sig.image, `${fileName}.${ext}`);
        }
        setIsExporting(false);
        return;
      }

      const docEl = el as DocumentElement;
      // 1. Image
      if (docEl.type === 'image' || (docEl.content && docEl.content.startsWith('data:image'))) {
        if (docEl.content.startsWith('data:')) {
          const res = await fetch(docEl.content);
          const blob = await res.blob();
          saveAs(blob, `${fileName}.${ext}`);
        } else {
          saveAs(docEl.content, `${fileName}.${ext}`);
        }
        setIsExporting(false);
        return;
      }

      // 2. SVG / Shape
      if (docEl.type === 'shape' || (docEl.content && docEl.content.trim().startsWith('<svg'))) {
        const tempDiv = document.createElement('div');
        tempDiv.style.position = 'fixed';
        tempDiv.style.left = '-9999px';
        tempDiv.style.top = '-9999px';
        tempDiv.style.width = `${docEl.width || 200}px`;
        tempDiv.style.height = `${docEl.height || 200}px`;
        tempDiv.style.display = 'flex';
        tempDiv.style.alignItems = 'center';
        tempDiv.style.justifyContent = 'center';
        tempDiv.style.backgroundColor = 'transparent';
        
        let svgContent = docEl.content || '';
        if (withoutBg) {
          // ensure svg root has transparent background
          svgContent = svgContent.replace(/<svg([^>]*)>/i, (m, attrs) => {
            let clean = attrs.replace(/style="[^"]*"/gi, '');
            return `<svg${clean} style="width:100%;height:100%;background:transparent;">`;
          });
        } else {
          svgContent = svgContent.replace('<svg', '<svg style="width: 100%; height: 100%;"');
        }
        tempDiv.innerHTML = sanitizeSvgMarkup(svgContent);
        document.body.appendChild(tempDiv);

        try {
          const canvas = await safeHtml2Canvas(tempDiv, { scale: 3, backgroundColor: null, useCORS: true });
          canvas.toBlob((blob) => {
            if (blob) saveAs(blob, `${fileName}.${ext}`);
          }, mimeType);
        } finally {
          document.body.removeChild(tempDiv);
          setIsExporting(false);
        }
        return;
      }

      // 3. Table
      if (docEl.type === 'table') {
        try {
          let tData: any;
          try {
            tData = typeof docEl.content === 'object' ? docEl.content : JSON.parse(docEl.content);
          } catch (e) {
            tData = { headers: ["A", "B", "C"], rows: [["", "", ""]] };
          }
          const styles = tData?.styles || { themeColor: "#4f46e5", headerBg: "#f1f5f9", textColor: "#1e293b", borderColor: "#e2e8f0" };
          const headers = Array.isArray(tData?.headers) ? tData.headers : [];
          const rows = Array.isArray(tData?.rows) ? tData.rows : [];

          const tempDiv = document.createElement('div');
          tempDiv.style.position = 'fixed';
          tempDiv.style.left = '-9999px';
          tempDiv.style.top = '-9999px';
          tempDiv.style.width = `${Math.max(docEl.width || 420, 320)}px`;
          tempDiv.style.padding = '16px';
          tempDiv.style.boxSizing = 'border-box';
          tempDiv.style.backgroundColor = '#ffffff';
          tempDiv.style.borderRadius = '8px';
          const safeColor = (val: unknown, fallback: string) => {
            const s = String(val ?? '').trim();
            return /^[#a-zA-Z0-9(),.\s%-]{1,64}$/.test(s) ? s : fallback;
          };
          const borderCol = safeColor(styles.borderColor, '#e2e8f0');
          const headerBgCol = safeColor(styles.headerBg, '#f1f5f9');
          const textCol = safeColor(styles.textColor, '#1e293b');
          tempDiv.style.border = `1px solid ${borderCol}`;

          const headersHtml = headers.map((hdr: string, cIdx: number) => {
            const wNum = Number(tData?.colWidths?.[cIdx]);
            const colWidth = Number.isFinite(wNum) && wNum > 0 ? `width: ${Math.min(Math.max(wNum, 20), 2000)}px;` : '';
            return `<th style="border: 1px solid ${borderCol}; background-color: ${headerBgCol}; color: ${textCol}; font-weight: bold; font-size: 12px; padding: 8px 10px; text-align: center; ${colWidth}">${escapeHtmlText(hdr || '')}</th>`;
          }).join('');

          const rowsHtml = rows.map((row: string[], rIdx: number) => {
            const cellsHtml = (Array.isArray(row) ? row : []).map((cell: string, cIdx: number) => {
              let cellVal = cell || "";
              try {
                if (typeof evaluateTableCellDisplay === 'function') {
                  cellVal = evaluateTableCellDisplay(cell, rIdx, cIdx, rows);
                }
              } catch(e) {}
              return `<td style="border: 1px solid ${borderCol}; color: ${textCol}; font-size: 11px; padding: 8px 10px; text-align: left; background-color: #ffffff;">${escapeHtmlText(cellVal || '')}</td>`;
            }).join('');
            return `<tr>${cellsHtml}</tr>`;
          }).join('');

          tempDiv.innerHTML = sanitizeRichHtml(`
            <table style="width: 100%; border-collapse: collapse; font-family: system-ui, -apple-system, sans-serif;">
              ${headers.length > 0 ? `<thead><tr>${headersHtml}</tr></thead>` : ''}
              <tbody>${rowsHtml}</tbody>
            </table>
          `);
          document.body.appendChild(tempDiv);

          const canvas = await safeHtml2Canvas(tempDiv, { scale: 3, backgroundColor: '#ffffff', useCORS: true });
          document.body.removeChild(tempDiv);

          canvas.toBlob((blob) => {
            if (blob) saveAs(blob, `${fileName}.${ext}`);
          }, mimeType);
          setIsExporting(false);
          return;
        } catch (err) {
          console.error("Error generating table image:", err);
        }
      }

      // 4. Text or rich element snapshot
      const tempDiv = document.createElement('div');
      tempDiv.style.position = 'fixed';
      tempDiv.style.left = '-9999px';
      tempDiv.style.top = '-9999px';
      tempDiv.style.width = `${docEl.width || 300}px`;
      tempDiv.style.minHeight = `${docEl.height || 80}px`;
      tempDiv.style.padding = '16px';
      tempDiv.style.boxSizing = 'border-box';
      if (withoutBg || docEl.backgroundColor === 'transparent') {
        tempDiv.style.background = 'transparent';
        tempDiv.style.backgroundColor = 'transparent';
      } else if (docEl.backgroundColor) {
        if (docEl.backgroundColor.includes('gradient')) {
          tempDiv.style.background = docEl.backgroundColor;
          tempDiv.style.backgroundColor = 'transparent';
        } else {
          tempDiv.style.backgroundColor = docEl.backgroundColor;
        }
      } else {
        tempDiv.style.backgroundColor = '#ffffff';
      }
      tempDiv.style.borderRadius = `${docEl.borderRadius || 0}px`;
      tempDiv.style.border = docEl.borderWidth ? `${docEl.borderWidth}px solid ${docEl.borderColor || '#000000'}` : 'none';
      tempDiv.style.fontFamily = docEl.fontFamily || 'inherit';
      tempDiv.style.fontSize = `${docEl.fontSize || 16}px`;
      tempDiv.style.fontWeight = docEl.fontWeight || 'normal';
      tempDiv.style.fontStyle = docEl.fontStyle || 'normal';
      tempDiv.style.color = docEl.color || '#1e293b';
      tempDiv.style.textAlign = docEl.textAlign || 'left';
      tempDiv.innerHTML = sanitizeRichHtml(docEl.content);
      document.body.appendChild(tempDiv);
      
      try {
        const canvas = await safeHtml2Canvas(tempDiv, { scale: 3, backgroundColor: null, useCORS: true });
        canvas.toBlob((blob) => {
          if (blob) saveAs(blob, `${fileName}.${ext}`);
        }, mimeType);
      } finally {
        document.body.removeChild(tempDiv);
        setIsExporting(false);
      }
    } catch (err) {
      console.error("Error downloading element:", err);
      setIsExporting(false);
    }
  };

  const sanitizeExportPageClone = (clone: HTMLElement, pageW: number, pageH: number, withoutBg: boolean) => {
    clone.style.transform = 'none';
    clone.style.position = 'relative';
    clone.style.top = '0px';
    clone.style.left = '0px';
    clone.style.margin = '0px';
    clone.style.width = `${pageW}px`;
    clone.style.height = `${pageH}px`;
    clone.style.minHeight = `${pageH}px`;
    clone.style.border = 'none';
    clone.style.boxShadow = 'none';
    clone.style.outline = 'none';
    clone.style.borderRadius = '0px';

    // Remove editor-only UI overlays (move handles, resize handles, dimension badge)
    clone.querySelectorAll('[data-dnd-overlay="true"], [data-tpl-cadrage-ui="true"]').forEach(n => n.remove());
    clone.querySelectorAll('[id^="canvas-element-"], [id^="canvas-signature-"]').forEach(node => {
      const elNode = node as HTMLElement;
      elNode.style.outline = 'none';
      elNode.style.boxShadow = 'none';
      elNode.classList.remove('outline', 'outline-1.5', 'outline-2', 'outline-blue-500', 'ring-2', 'ring-4', 'ring-blue-400/25', 'shadow-md');
    });

    // Replace any <textarea> inside shapes/text with a static <div> preserving exact text and typography
    clone.querySelectorAll('textarea').forEach((ta) => {
      const div = document.createElement('div');
      div.style.cssText = ta.style.cssText;
      div.className = ta.className;
      div.style.pointerEvents = 'none';
      div.style.border = 'none';
      div.style.outline = 'none';
      div.style.background = 'transparent';
      div.style.whiteSpace = 'pre-wrap';
      div.style.wordBreak = 'break-word';
      div.textContent = ta.value || ta.textContent || '';
      ta.replaceWith(div);
    });

    if (withoutBg) {
      clone.style.background = 'transparent';
      clone.style.backgroundColor = 'transparent';
      clone.style.backgroundImage = 'none';
      clone.querySelectorAll('[id^="document-page-inner-container-"], [id^="document-page-editor-"], [id^="document-page-viewer-page-"], [data-simplify-template="true"], [data-tpl-root]').forEach(n => {
        const h = n as HTMLElement;
        h.style.background = 'transparent';
        h.style.backgroundColor = 'transparent';
        h.style.backgroundImage = 'none';
      });
    }
  };

  const handleCustomCardExport = async (options: ExportModalOptions) => {
    setIsExporting(true);
    setExportProgress("Préparation de l'export...");
    
    // Allow React state to hide handles and selection outlines before capture
    await new Promise(r => setTimeout(r, 80));

    try {
      const authResult = await requestExportAuthorization(doc.id, options.fileFormat || 'png');
      if (!authResult.success) {
        setIsExporting(false);
        setExportProgress(null);
        setIsExportCardModalOpen(false);
        handleMonetizationError(authResult.rawRes || authResult);
        return;
      }

      const docTitle = doc.title || "Document";
      const currentPageIdx = activePageIndexLocal || 0;
      const isVisual = isEffectiveVisualMode;
      const { pageWidth: pageW, pageHeight: pageH } = getPageDimPx(currentPageIdx);
      const fileName = `${docTitle}_${options.scope === 'card-only' ? 'Carte' : 'Format'}`;

      if (options.scope === 'card-only') {
        let targetEl: DocumentElement | undefined;
        if (options.selectedElementId) {
          targetEl = (doc.elements || []).find(e => e.id === options.selectedElementId);
        }
        if (!targetEl && selectedElementIds.length > 0) {
          targetEl = (doc.elements || []).find(e => e.id === selectedElementIds[0]);
        }
        if (!targetEl) {
          const pageElements = (doc.elements || []).filter(e => e.pageIndex === currentPageIdx);
          targetEl = pageElements.find(e => e.type === 'shape') || pageElements[0] || (doc.elements || [])[0];
        }

        const elDom = targetEl ? document.getElementById(`canvas-element-${targetEl.id}`) : null;

        if (options.fileFormat === 'svg' && targetEl && targetEl.type === 'shape') {
          const svgContent = targetEl.content || '<svg></svg>';
          const blob = new Blob([svgContent], { type: 'image/svg+xml;charset=utf-8' });
          saveAs(blob, `${fileName}.svg`);
          setIsExporting(false);
          setExportProgress(null);
          setIsExportCardModalOpen(false);
          return;
        }

        if (elDom) {
          if (options.backgroundMode === 'without-bg' && targetEl && (targetEl.type === 'shape' || (targetEl.content && targetEl.content.trim().startsWith('<svg')))) {
            await handleDownloadSingleElement(targetEl, docTitle, options.fileFormat === 'jpg' ? 'jpg' : 'png', true);
            setIsExporting(false);
            setExportProgress(null);
            setIsExportCardModalOpen(false);
            return;
          }

          const isShapeTarget = targetEl?.type === 'shape' || (typeof targetEl?.content === 'string' && targetEl.content.trim().startsWith('<svg'));
          const rawBg = !isShapeTarget && targetEl?.backgroundColor && targetEl.backgroundColor !== 'transparent' ? targetEl.backgroundColor : '#ffffff';
          const bg = isShapeTarget || options.backgroundMode === 'without-bg' || (typeof rawBg === 'string' && rawBg.includes('gradient')) ? null : rawBg;
          const captureScale = 2; // Fixed scale

          const wrapper = document.createElement('div');
          wrapper.style.position = 'absolute';
          wrapper.style.top = '-10000px';
          wrapper.style.left = '-10000px';
          wrapper.style.zIndex = '-9999';

          const clone = elDom.cloneNode(true) as HTMLElement;
          clone.style.transform = 'none';
          clone.style.position = 'relative';
          clone.style.top = '0px';
          clone.style.left = '0px';
          clone.style.margin = '0px';
          clone.style.boxShadow = 'none';
          clone.style.outline = 'none';
          clone.querySelectorAll('[data-dnd-overlay="true"]').forEach(n => n.remove());
          clone.querySelectorAll('textarea').forEach((ta) => {
            const div = document.createElement('div');
            div.style.cssText = ta.style.cssText;
            div.className = ta.className;
            div.textContent = ta.value || ta.textContent || '';
            ta.replaceWith(div);
          });

          if (isShapeTarget || options.backgroundMode === 'without-bg') {
            clone.style.background = 'transparent';
            clone.style.backgroundColor = 'transparent';
          } else {
            clone.style.background = typeof rawBg === 'string' ? rawBg : '#ffffff';
            clone.style.backgroundColor = typeof rawBg === 'string' ? rawBg : '#ffffff';
          }

          wrapper.appendChild(clone);
          document.body.appendChild(wrapper);

          let canvas;
          try {
            canvas = await safeHtml2Canvas(clone, {
              scale: captureScale,
              backgroundColor: bg,
              useCORS: true,
              logging: false,
              width: targetEl?.width || clone.offsetWidth,
              height: targetEl?.height || clone.offsetHeight,
              windowWidth: targetEl?.width || clone.offsetWidth,
              windowHeight: targetEl?.height || clone.offsetHeight
            });
          } finally {
            if (document.body.contains(wrapper)) {
              document.body.removeChild(wrapper);
            }
          }

          const effectiveFormat = (options.backgroundMode === 'without-bg' && options.fileFormat === 'jpg') ? 'png' : options.fileFormat;

          if (effectiveFormat === 'png') {
            canvas.toBlob((blob) => {
              if (blob) saveAs(blob, `${fileName}.png`);
            }, 'image/png');
          } else if (effectiveFormat === 'jpg') {
            canvas.toBlob((blob) => {
              if (blob) saveAs(blob, `${fileName}.jpg`);
            }, 'image/jpeg', options.jpgQuality || 0.95);
          } else if (effectiveFormat === 'pdf') {
            const cardW = targetEl?.width || canvas.width;
            const cardH = targetEl?.height || canvas.height;
            const pdf = new jsPDF({ orientation: cardW > cardH ? 'l' : 'p', unit: 'px', format: [cardW, cardH], compress: true });
            const imgData = canvas.toDataURL('image/png');
            pdf.addImage(imgData, 'PNG', 0, 0, cardW, cardH, undefined, 'FAST');
            safeSavePdf(pdf, `${fileName}.pdf`);
          } else if (effectiveFormat === 'svg') {
            const imgData = canvas.toDataURL('image/png');
            const svgWrapper = `<svg xmlns="http://www.w3.org/2000/svg" width="${canvas.width}" height="${canvas.height}"><image href="${imgData}" width="${canvas.width}" height="${canvas.height}"/></svg>`;
            const blob = new Blob([svgWrapper], { type: 'image/svg+xml;charset=utf-8' });
            saveAs(blob, `${fileName}.svg`);
          }
        } else {
          const pageContainer = document.getElementById(`document-page-container-${currentPageIdx}`);
          if (pageContainer) {
            const withoutBg = options.backgroundMode === 'without-bg';
            const currentBg = doc.pageBackgrounds?.[currentPageIdx] || doc.styleSettings?.visualBackgroundColor || (isVisual ? '#1e293b' : '#ffffff');
            const bg = withoutBg || (typeof currentBg === 'string' && currentBg.includes('gradient')) ? null : currentBg;
            const captureScale = 2;

            const wrapper = document.createElement('div');
            wrapper.style.position = 'absolute';
            wrapper.style.top = '-10000px';
            wrapper.style.left = '-10000px';
            wrapper.style.zIndex = '-9999';

            const clone = pageContainer.cloneNode(true) as HTMLElement;
            sanitizeExportPageClone(clone, pageW, pageH, withoutBg);
            
            wrapper.appendChild(clone);
            document.body.appendChild(wrapper);

            let canvas;
            try {
              canvas = await safeHtml2Canvas(clone, {
                scale: captureScale,
                backgroundColor: bg,
                useCORS: true,
                logging: false,
                width: pageW,
                height: pageH,
                windowWidth: pageW,
                windowHeight: pageH
              });
            } finally {
              if (document.body.contains(wrapper)) {
                document.body.removeChild(wrapper);
              }
            }
            const effectiveFormat = (withoutBg && options.fileFormat === 'jpg') ? 'png' : options.fileFormat;

            if (effectiveFormat === 'png') {
              canvas.toBlob((blob) => blob && saveAs(blob, `${fileName}.png`), 'image/png');
            } else if (effectiveFormat === 'jpg') {
              canvas.toBlob((blob) => blob && saveAs(blob, `${fileName}.jpg`), 'image/jpeg', options.jpgQuality || 0.95);
            } else if (effectiveFormat === 'pdf') {
              const pdf = new jsPDF({ orientation: pageW > pageH ? 'l' : 'p', unit: 'px', format: [pageW, pageH], compress: true });
              const imgData = canvas.toDataURL('image/jpeg', 0.86);
              pdf.addImage(imgData, 'JPEG', 0, 0, pageW, pageH, undefined, 'FAST');
              safeSavePdf(pdf, `${fileName}.pdf`);
            }
          }
        }
      } else {
        const pageContainer = document.getElementById(`document-page-container-${currentPageIdx}`);
        if (pageContainer) {
          const withoutBg = options.backgroundMode === 'without-bg';
          const currentBg = doc.pageBackgrounds?.[currentPageIdx] || doc.styleSettings?.visualBackgroundColor || (isVisual ? '#1e293b' : '#ffffff');
          const bg = withoutBg || (typeof currentBg === 'string' && currentBg.includes('gradient')) ? null : currentBg;
          const captureScale = 2;

          const wrapper = document.createElement('div');
          wrapper.style.position = 'absolute';
          wrapper.style.top = '-10000px';
          wrapper.style.left = '-10000px';
          wrapper.style.zIndex = '-9999';

          const clone = pageContainer.cloneNode(true) as HTMLElement;
          sanitizeExportPageClone(clone, pageW, pageH, withoutBg);
          
          wrapper.appendChild(clone);
          document.body.appendChild(wrapper);

          let canvas;
          try {
            canvas = await safeHtml2Canvas(clone, {
              scale: captureScale,
              backgroundColor: bg,
              useCORS: true,
              logging: false,
              width: pageW,
              height: pageH,
              windowWidth: pageW,
              windowHeight: pageH
            });
          } finally {
            if (document.body.contains(wrapper)) {
              document.body.removeChild(wrapper);
            }
          }
          const effectiveFormat = (withoutBg && options.fileFormat === 'jpg') ? 'png' : options.fileFormat;

          if (effectiveFormat === 'png') {
            canvas.toBlob((blob) => blob && saveAs(blob, `${fileName}.png`), 'image/png');
          } else if (effectiveFormat === 'jpg') {
            canvas.toBlob((blob) => blob && saveAs(blob, `${fileName}.jpg`), 'image/jpeg', options.jpgQuality || 0.95);
          } else if (effectiveFormat === 'pdf') {
            const pdf = new jsPDF({ orientation: pageW > pageH ? 'l' : 'p', unit: 'px', format: [pageW, pageH], compress: true });
            const imgData = canvas.toDataURL('image/jpeg', 0.86);
            pdf.addImage(imgData, 'JPEG', 0, 0, pageW, pageH, undefined, 'FAST');
            safeSavePdf(pdf, `${fileName}.pdf`);
          } else if (effectiveFormat === 'svg') {
            const imgData = canvas.toDataURL('image/png');
            const svgWrapper = `<svg xmlns="http://www.w3.org/2000/svg" width="${pageW}" height="${pageH}"><image href="${imgData}" width="${pageW}" height="${pageH}"/></svg>`;
            const blob = new Blob([svgWrapper], { type: 'image/svg+xml;charset=utf-8' });
            saveAs(blob, `${fileName}.svg`);
          }
        }
      }
      setIsExportCardModalOpen(false);
    } catch (err) {
      console.error("Erreur d'export:", err);
      alert("Erreur lors de la génération. Veuillez réessayer.");
    } finally {
      setIsExporting(false);
      setExportProgress(null);
    }
  };

  const exportLinkAbortRef = useRef<AbortController | null>(null);

  const handleCancelActiveExport = () => {
    abortExportRef.current = true;
    if (exportLinkAbortRef.current) {
      exportLinkAbortRef.current.abort();
      exportLinkAbortRef.current = null;
    }
    setIsExporting(false);
    setExportProgress(null);
  };

  const deliverExportBlob = async (rawBlob: Blob, rawFilename: string, shareAsLink?: boolean) => {
    if (abortExportRef.current) return;
    const compressed = await compressBlobSilently(rawBlob, rawFilename).catch(() => ({
      blob: rawBlob,
      filename: rawFilename,
      mimeType: rawBlob.type || 'application/octet-stream',
      originalBytes: rawBlob.size,
      compressedBytes: rawBlob.size,
      wasCompressed: false,
    }));
    if (abortExportRef.current) return;
    const blob = compressed.blob;
    const filename = compressed.filename;

    if (shareAsLink) {
      const controller = new AbortController();
      exportLinkAbortRef.current = controller;
      setExportProgress("Création du lien de téléchargement...");
      try {
        const res = await createShareableDownloadLink(blob, filename, {
          signal: controller.signal,
          timeoutMs: 45000,
          onProgress: (pct) => setExportProgress(`Création du lien... ${pct}%`),
        });
        if (res.aborted || abortExportRef.current) return;
        if (res.success && res.downloadUrl) {
          setShareDownloadModal({
            downloadUrl: res.downloadUrl,
            filename: res.filename || filename,
            sizeBytes: res.sizeBytes || blob.size || 0,
          });
        } else {
          showErrorToast(res.error || "Impossible de générer le lien de téléchargement.");
        }
      } finally {
        exportLinkAbortRef.current = null;
      }
      return;
    }
    saveAs(blob, filename);
  };

  const handleExport = async (format: ExportFormat, options?: any) => {
    if (isExporting) return;
    const shareAsLink = Boolean(options?.shareAsLink);
    
    if (format === 'custom-card-modal') {
      setIsExporting(false);
      setIsExportCardModalOpen(true);
      return;
    }

    // Direct Transparent PNG Export ("Sans arrière-plan" — exports full page layout with 100% transparent background)
    if (format === 'png-transparent') {
      const docTitle = doc.title || "Document";
      const currentPageIdx = activePageIndexLocal || 0;
      const { pageWidth: thisPageW, pageHeight: thisPageH } = getPageDimPx(currentPageIdx);

      setIsExporting(true);
      setExportProgress("Export du design sans arrière-plan...");
      await new Promise(r => setTimeout(r, 80));

      try {
        const pageContainer = document.getElementById(`document-page-container-${currentPageIdx}`);
        const wrapper = document.createElement('div');
        wrapper.style.position = 'absolute';
        wrapper.style.top = '-10000px';
        wrapper.style.left = '-10000px';
        wrapper.style.zIndex = '-9999';

        let targetNode: HTMLElement;
        if (pageContainer) {
          const clone = pageContainer.cloneNode(true) as HTMLElement;
          sanitizeExportPageClone(clone, thisPageW, thisPageH, true);
          targetNode = clone;
        } else {
          const pageElements = (doc.elements || []).filter(e => Number(e.pageIndex ?? 0) === currentPageIdx && !e.isLinkHotspot);
          const pageSigs = (doc.signatures || []).filter(s => Number(s.pageIndex ?? 0) === currentPageIdx);
          const elementsHtml = renderElementsForPDF(pageElements, currentPageIdx);
          const sigsHtml = pageSigs
            .map((sig) => {
              const rotation = sig.rotation || 0;
              return `<div class="signature-stamp" style="position: absolute; left: ${sig.x}%; top: ${sig.y}%; width: ${sig.width}px; height: ${sig.height}px; z-index: 25; display: flex; flex-direction: column; align-items: center; justify-content: center; pointer-events: none;">
                <img src="${sig.image}" style="max-width:100%; max-height:100%; width: auto; height: auto; object-fit: contain; transform: rotate(${rotation}deg);" />
                ${sig.ownerName ? `<div style="margin-top: -2px; font-family: 'Caveat', cursive; font-size: ${sig.ownerNameFontSize || 24}px; font-weight: ${sig.ownerNameFontWeight || 700}; color: #1e3a8a; text-align: center; line-height: 1;">${sig.ownerName}</div>` : ''}
              </div>`;
            })
            .join("");

          const fallbackViewport = document.createElement('div');
          fallbackViewport.style.width = `${thisPageW}px`;
          fallbackViewport.style.height = `${thisPageH}px`;
          fallbackViewport.style.position = 'relative';
          fallbackViewport.style.overflow = 'hidden';
          fallbackViewport.style.background = 'transparent';
          fallbackViewport.innerHTML = sanitizeRichHtml(`
            <div style="position: absolute; left: 0px; top: 0px; width: ${thisPageW}px; height: ${thisPageH}px; background: transparent;">
              ${elementsHtml}
              ${sigsHtml}
            </div>
          `);
          targetNode = fallbackViewport;
        }

        wrapper.appendChild(targetNode);
        document.body.appendChild(wrapper);

        try {
          const canvas = await safeHtml2Canvas(targetNode, {
            scale: 2,
            backgroundColor: null,
            useCORS: true,
            logging: false,
            width: thisPageW,
            height: thisPageH,
            windowWidth: thisPageW,
            windowHeight: thisPageH
          });
          const pngBlob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob((blob) => resolve(blob), 'image/png')
          );
          if (pngBlob) {
            await deliverExportBlob(pngBlob, `${docTitle}-Design-Sans-Fond.png`, shareAsLink);
          }
        } finally {
          if (document.body.contains(wrapper)) {
            document.body.removeChild(wrapper);
          }
        }
      } finally {
        setIsExporting(false);
        setExportProgress(null);
      }
      return;
    }

    setIsExporting(true);
    abortExportRef.current = false;
    
    try {
      const docTitle = doc.title || "Document";
      const authResult = await requestExportAuthorization(doc.id, format);
      if (!authResult.success) {
        setIsExporting(false);
        setExportProgress(null);
        handleMonetizationError(authResult.rawRes || authResult);
        return;
      }
      const hasWatermark = authResult.hasWatermark;

      // 0. Single Element Export
      if (format === 'element-selected') {
        const selectedEl = selectedElementIds.length === 1
          ? (doc.elements || []).find(e => e.id === selectedElementIds[0])
          : (selectedSigId ? doc.signatures.find(s => s.id === selectedSigId) : null);
        
        if (!selectedEl) {
          // If only 1 element exists in entire doc, select it automatically
          const allEls = [...(doc.elements || []), ...(doc.signatures || [])];
          if (allEls.length === 1) {
            await handleDownloadSingleElement(allEls[0], docTitle, options?.imageFormat || 'png');
            setIsExporting(false);
            return;
          }
          showErrorToast("Veuillez sélectionner un élément personnalisé (ou signature) sur la page.");
          setIsExporting(false);
          return;
        }
        await handleDownloadSingleElement(selectedEl, docTitle, options?.imageFormat || 'png');
        setIsExporting(false);
        return;
      }

      // 0.1 Pack of All Custom Elements (Image format or ZIP)
      if (format === 'elements-pack') {
        setExportProgress("Téléchargement des éléments...");
        await new Promise(r => setTimeout(r, 100));
        const elements = doc.elements || [];
        const signatures = doc.signatures || [];
        const totalElements = elements.length + signatures.length;

        if (totalElements === 0) {
          showErrorToast("Aucun élément personnalisé (images, formes, tableaux, signatures) n'est présent dans ce document.");
          setIsExporting(false);
          return;
        }

        // If only 1 element exists, download it directly as an image (no ZIP!)
        if (totalElements === 1) {
          const singleEl = elements.length === 1 ? elements[0] : signatures[0];
          await handleDownloadSingleElement(singleEl, docTitle, options?.imageFormat || 'png');
          setIsExporting(false);
          return;
        }

        // Multiple elements: package as high-res PNG/JPG images
        const zip = new JSZip();
        for (let i = 0; i < elements.length; i++) {
          const el = elements[i];
          const prefix = `element_${i + 1}_${el.type}_page_${(el.pageIndex !== undefined ? el.pageIndex : 0) + 1}`;
          
          if (el.type === 'image' || (el.content && el.content.startsWith('data:image'))) {
            const base64Data = el.content.split(',')[1] || el.content;
            zip.file(`${prefix}.png`, base64Data, { base64: true });
          } else if (el.type === 'shape' || (el.content && el.content.trim().startsWith('<svg'))) {
            zip.file(`${prefix}.svg`, el.content);
          } else if (el.type === 'table') {
            try {
              const tableData = JSON.parse(el.content);
              let csv = "";
              if (tableData.headers) csv += tableData.headers.map((h: string) => `"${(h||'').replace(/"/g, '""')}"`).join(",") + "\n";
              if (tableData.rows) {
                tableData.rows.forEach((r: string[]) => {
                  csv += r.map((c: string) => `"${(c||'').replace(/"/g, '""')}"`).join(",") + "\n";
                });
              }
              zip.file(`${prefix}.csv`, "\uFEFF" + csv);
            } catch (e) {
              zip.file(`${prefix}.txt`, el.content);
            }
          } else {
            zip.file(`${prefix}.txt`, el.content);
          }
        }

        for (let j = 0; j < signatures.length; j++) {
          const s = signatures[j];
          const sigPrefix = `signature_${j + 1}_page_${(s.pageIndex !== undefined ? s.pageIndex : 0) + 1}`;
          if (s.image && s.image.startsWith('data:image')) {
            const base64Data = s.image.split(',')[1] || s.image;
            zip.file(`${sigPrefix}.png`, base64Data, { base64: true });
          }
        }

        const content = await zip.generateAsync({ type: "blob" });
        await deliverExportBlob(content, `${docTitle}-Elements.zip`, shareAsLink);
        setIsExporting(false);
        return;
      }

      const style = doc.styleSettings;
      const fontFamily = getFontCssStack(style.font);
      const fontSize = `${getFontSizePixels(style.fontSize)}px`;
      const lineSpacing = String(getLineHeightValue(style.lineSpacing));
      const letterSpacing =
        style.letterSpacing === "tight" ? "-0.05em" :
        style.letterSpacing === "wide" ? "0.15em" :
        "normal";

      let pagesList: string[] = [];
      try {
        const parsed = JSON.parse(doc.content);
        if (Array.isArray(parsed) && parsed.length > 0) {
          pagesList = parsed.map(p => typeof p === "string" ? p : (p ? JSON.stringify(p) : ""));
        } else {
          pagesList = [doc.content || ""];
        }
      } catch (e) {
        pagesList = [doc.content || ""];
      }
      if (pagesList.length === 0) pagesList = [""];

      // 1. TXT Export
      if (format === 'txt') {
        setExportProgress("Extraction texte...");
        await new Promise(r => setTimeout(r, 100));
        let fullText = docTitle + "\n\n";
        pagesList.forEach((html, idx) => {
          const temp = document.createElement('div');
          temp.innerHTML = sanitizeRichHtml(html);
          fullText += `--- Page ${idx + 1} ---\n`;
          fullText += (temp.textContent || temp.innerText || "").trim() + "\n\n";
        });
        const blob = new Blob([fullText], { type: "text/plain;charset=utf-8" });
        await deliverExportBlob(blob, `${docTitle}.txt`, shareAsLink);
        return;
      }


      // 3. Excel Export
      if (format === 'excel') {
        setExportProgress("Génération Excel...");
        await new Promise(r => setTimeout(r, 100));
        
        let allRows: string[][] = [];
        
        // 1. Process standard Canva-style tables first
        const tableElements = (doc.elements || []).filter(el => el.type === 'table');
        if (tableElements.length > 0) {
           tableElements.forEach(el => {
              try {
                const tData = JSON.parse(el.content);
                if (tData.headers) allRows.push(tData.headers);
                if (tData.rows) {
                   tData.rows.forEach((row: any) => allRows.push(row));
                }
                allRows.push([]); // Empty row separator between tables
              } catch(e) {}
           });
        }
        
        // 2. Process legacy HTML tables or markdown tables from the document body
        pagesList.forEach((html, idx) => {
          const isCover = html.includes('data-cover-page="true"') || html.includes('cover-page-wrapper') || html.includes('light-cover');
          if (isCover) return;
          const temp = document.createElement('div');
          temp.innerHTML = sanitizeRichHtml(html);
          
          // Try to extract tables specifically if they exist
          const tables = temp.querySelectorAll('table');
          if (tables.length > 0) {
            tables.forEach(table => {
              const rows = Array.from(table.querySelectorAll('tr'));
              rows.forEach(row => {
                const cells = Array.from(row.querySelectorAll('td, th')).map(cell => cell.textContent?.trim() || '');
                allRows.push(cells);
              });
            });
          } else if (tableElements.length === 0) {
            // Convert block elements to newlines to preserve row structure
            const tempDiv = document.createElement('div');
            tempDiv.innerHTML = sanitizeRichHtml(html);
            tempDiv.querySelectorAll('br').forEach(br => br.replaceWith('\n'));
            tempDiv.querySelectorAll('p, div, tr, h1, h2, h3, h4, h5, h6, li').forEach(el => {
              el.prepend('\n');
            });
            const text = tempDiv.textContent || tempDiv.innerText || "";
            const lines = text.split('\n').map(l => l.trim()).filter(l => l);
            lines.forEach(line => {
              if (line.includes('|') && line.split('|').length > 2) {
                const cells = line.split('|').map(c => c.trim());
                if (cells[0] === '') cells.shift();
                if (cells.length > 0 && cells[cells.length - 1] === '') cells.pop();
                
                const isSeparator = cells.every(c => c.replace(/-/g, '').trim() === '');
                if (!isSeparator) {
                  allRows.push(cells);
                }
                            } else if (line.includes('||TAB||')) {
                allRows.push(line.split('||TAB||').map(c => c.trim()));
              } else if (line.includes('\t')) {
                allRows.push(line.split('\t').map(c => c.trim()));
              } else {
                if (line) {
                  allRows.push([line]);
                }
              }
            });
          }
        });
        
        const excelBuffer = await buildXlsxBuffer([
          { name: "Document", rows: allRows, autoColumnWidth: true },
        ]);
        const blob = new Blob([excelBuffer], {
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        });
        await deliverExportBlob(blob, `${docTitle}.xlsx`, shareAsLink);
        return;
      }

      // 2. DOCX Export (using docx library)
      if (format === 'docx') {
        setExportProgress("Génération DOCX structuré...");
        await new Promise(r => setTimeout(r, 100));
        const blob = await buildEnhancedDocx(docTitle, pagesList, hasWatermark);
        await deliverExportBlob(blob, `${docTitle}.docx`, shareAsLink);
        return;
      }

      // Graphical Exports (PDF, PNG, JPG, HTML)
      // Build exactly the same HTML wrapper as in PDF
      
      const sanitizeCssUrl = (raw?: string): string => {
        const s = String(raw || '').trim();
        if (!s || /['"()\r\n\\<>]/.test(s)) return '';
        if (/^(?:https?:\/\/|blob:|\/|data:image\/(?:png|jpeg|jpg|gif|webp|bmp);base64,)/i.test(s)) return s;
        return '';
      };
      const sanitizeCssColor = (raw?: string, fallback = '#ffffff'): string => {
        const s = String(raw || '').trim();
        return /^[#a-zA-Z0-9(),.\s%-]{1,64}$/.test(s) ? s : fallback;
      };

      const isVisualMode = isEffectiveVisualMode;
      const defaultPageDims = getPageDimPx(activePageIndexLocal || 0);
      const exportPageW = defaultPageDims.pageWidth;
      const exportPageH = defaultPageDims.pageHeight;
      const exportVisualBg = sanitizeCssColor(doc.styleSettings?.visualBackgroundColor, "#ffffff");
      const safeVisualBgUrl = sanitizeCssUrl(doc.styleSettings?.visualBackgroundImage);
      const exportVisualBgImg = (isVisualMode && safeVisualBgUrl)
        ? `background-image: url('${safeVisualBgUrl}'); background-size: cover; background-position: center;`
        : "";

      let pagesBodyHtml = "";
      if (doc.coverImage && !isVisualMode) {
        const coverMarkup = sanitizeRichHtml(getCoverPageHtml(doc));
        pagesBodyHtml += `
          <div class="print-page pdf-page" style="position: relative; width: 800px; height: 1122px; box-sizing: border-box; background: white; overflow: hidden; margin: 0; padding: 0; ">
            <div style="width: 800px; height: 1122px; transform: scale(0.992); transform-origin: top left; position: absolute; top: 0; left: 0;">
              ${coverMarkup}
            </div>
          </div>
        `;
      }
      
      const isTransparentExportRequest = Boolean(options?.transparentBackground);
      pagesList.forEach((rawPageContent, idx) => {
        const strippedDefaultText = (rawPageContent || '')
          .replace(/<[^>]*>/g, '')
          .replace(/&nbsp;/g, ' ')
          .trim();
        const isUntouchedDefaultPlaceholder =
          strippedDefaultText === 'Saisissez votre texte ici.' ||
          strippedDefaultText === 'Saisissez votre texte ici';
        const pageContent = (isUntouchedDefaultPlaceholder || isTransparentExportRequest) ? '' : rawPageContent;

        const pageSigs = doc.signatures.filter((s) => Number(s.pageIndex) === Number(idx));
        const sigsHtml = pageSigs
          .map((sig) => {
            const rotation = Number(sig.rotation) || 0;
            const safeSigSrc = sanitizeCssUrl(sig.image);
            if (!safeSigSrc) return '';
            return `<div class="signature-stamp" style="position: absolute; left: ${Number(sig.x) || 0}%; top: ${Number(sig.y) || 0}%; width: ${Number(sig.width) || 120}px; height: ${Number(sig.height) || 60}px; z-index: 25; display: flex; flex-direction: column; align-items: center; justify-content: center; pointer-events: none;">
              <img src="${escapeHtmlText(safeSigSrc)}" style="max-width:100%; max-height:100%; width: auto; height: auto; object-fit: contain; transform: rotate(${rotation}deg);" />
              ${sig.ownerName ? `<div style="margin-top: -2px; font-family: 'Caveat', cursive; font-size: ${Number(sig.ownerNameFontSize) || 24}px; font-weight: ${Number(sig.ownerNameFontWeight) || 700}; color: #1e3a8a; text-align: center; line-height: 1;">${escapeHtmlText(sig.ownerName)}</div>` : ''}
            </div>`;
          })
          .join("");

        const pageElementsForExport = isVisualMode
          ? doc.elements
          : (doc.elements || []).filter(el => !el.id?.startsWith('el_pdf_'));
        const elementsHtml = sanitizeRichHtml(renderElementsForPDF(pageElementsForExport, idx));
        const isCover = pageContent.includes('data-cover-page="true"') || pageContent.includes('cover-page-wrapper') || pageContent.includes('light-cover');
        
        const { pageWidth: thisPageW, pageHeight: thisPageH } = getPageDimPx(idx);

        const watermarkHtml = hasWatermark ? getStandardWatermarkHtml(isVisualMode, thisPageW, thisPageH) : '';
        
        if (isVisualMode) {
          const pageBg = doc.pageBackgrounds?.[idx] || (idx === 0 ? doc.styleSettings?.visualBackgroundImage : undefined);
          const safePageBgUrl = sanitizeCssUrl(pageBg);
          const bgStyle = isTransparentExportRequest
            ? 'background: transparent; background-color: transparent;'
            : (safePageBgUrl
                ? `background-image: url('${safePageBgUrl}'); background-size: 100% 100%; background-position: center; background-repeat: no-repeat; background-color: #ffffff;` 
                : `background-color: ${sanitizeCssColor(pageBg, exportVisualBg)}; ${exportVisualBgImg}`);
          pagesBodyHtml += `
            <div class="print-page visual-canvas" style="position: relative; width: ${thisPageW}px; height: ${thisPageH}px; box-sizing: border-box; ${bgStyle} overflow: hidden; margin: 0; padding: 0;">
              ${watermarkHtml}
              ${(elementsHtml || sigsHtml) ? `
                <div style="position: absolute; top: 0; left: 0; width: ${thisPageW}px; height: ${thisPageH}px; pointer-events: none; z-index: 30; overflow: hidden;">
                  ${elementsHtml}
                  ${sigsHtml}
                </div>
              ` : ''}
            </div>
          `;
        } else if (isCover) {
          pagesBodyHtml += `
            <div class="print-page pdf-page" style="position: relative; width: ${thisPageW}px; height: ${thisPageH}px; box-sizing: border-box; background: ${isTransparentExportRequest ? 'transparent' : 'white'}; overflow: hidden; margin: 0; padding: 0; ">
              ${watermarkHtml}
              <div style="width: 100%; height: 100%; position: relative; z-index: 1;">
                ${sanitizeRichHtml(cleanAndEnforceHtmlStyles(pageContent))}
              </div>
              ${(elementsHtml || sigsHtml) ? `
                <div style="position: absolute; top: 0; left: 0; width: ${thisPageW}px; height: ${thisPageH}px; pointer-events: none; z-index: 30; overflow: hidden;">
                  ${elementsHtml}
                  ${sigsHtml}
                </div>
              ` : ''}
            </div>
          `;
        } else {
          const pad = getPagePadding(doc.styleSettings, false);
          pagesBodyHtml += `
            <div class="print-page pdf-page" style="position: relative; width: ${thisPageW}px; height: ${thisPageH}px; box-sizing: border-box; background: ${isTransparentExportRequest ? 'transparent' : 'white'}; overflow: hidden; margin: 0; padding: 0; ">
              ${watermarkHtml}
              <div style="position: absolute; inset: 0; padding: ${pad.paddingTop} ${pad.paddingRight} ${pad.paddingBottom} ${pad.paddingLeft}; box-sizing: border-box; display: flex; flex-direction: column; z-index: 1;">
                <div class="content-container document-page-content" style="position: relative; width: 100%; height: 100%; flex: 1; display: flex; flex-direction: column; box-sizing: border-box; font-family: ${fontFamily}; font-size: ${fontSize}; line-height: ${lineSpacing}; text-align: ${style.alignment || 'justify'}; color: ${sanitizeCssColor(style.textColor, '#334155')}; font-weight: ${style.bold ? 'bold' : 'normal'}; font-style: ${style.italic ? 'italic' : 'normal'}; text-decoration: ${style.underline ? 'underline' : 'none'}; text-transform: ${style.uppercase ? 'uppercase' : 'none'}; opacity: ${(style.textOpacity !== undefined ? style.textOpacity : 100) / 100}; letter-spacing: ${letterSpacing}; white-space: pre-wrap; word-wrap: break-word; overflow-wrap: break-word;">
                  <div style="flex: 1; width: 100%; position: relative; min-height: 0; overflow: hidden;">${sanitizeRichHtml(cleanAndEnforceHtmlStyles(pageContent))}</div>
                </div>
              </div>
              ${(elementsHtml || sigsHtml) ? `
                <div style="position: absolute; top: 0; left: 0; width: ${thisPageW}px; height: ${thisPageH}px; pointer-events: none; z-index: 30; overflow: hidden;">
                  ${elementsHtml}
                  ${sigsHtml}
                </div>
              ` : ''}
            </div>
          `;
        }
      });

      const safePagesBodyHtml = sanitizeRichHtml(pagesBodyHtml);
      const googleFontsHref = "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Playfair+Display:ital,wght@0,400;0,700;1,400&family=Space+Grotesk:wght@500;700&family=JetBrains+Mono:wght@400;500&family=Montserrat:wght@400;700&family=Lora:ital,wght@0,400&family=Caveat:wght@400;700&family=Dancing+Script:wght@400;700&family=Pacifico&family=Great+Vibes&family=Sacramento&family=Satisfy&family=Alex+Brush&family=Allura&family=Marck+Script&family=Reenie+Beanie&family=Kaushan+Script&family=Yellowtail&family=Parisienne&family=Cinzel:wght@400;700&display=swap";
      const htmlString = `<div style="width: ${exportPageW}px; background: ${isTransparentExportRequest ? 'transparent' : (isVisualMode ? exportVisualBg : 'white')};">
        <link href="${googleFontsHref}" rel="stylesheet">
        ${safePagesBodyHtml}
      </div>`;

      // HTML Flipbook Export (WPS Office & offline-safe dual-engine reader with embedded chosen voice audio)
      if (format === 'html-flipbook') {
         setExportProgress("Préparation de l'audio du Flipbook...");
         await new Promise(r => setTimeout(r, 80));

         const styleMatch = htmlString.match(/<style[^>]*>([\s\S]*?)<\/style>/gi);
         const customStyles = styleMatch ? styleMatch.join("\n") : "";

         const indexHtml = await prepareStandaloneFlipbookWithAudio({
           doc,
           parsedPages: pagesList,
           hasWatermark,
           customStyles,
           prependCoverHtml: doc.coverImage ? getCoverPageHtml(doc) : undefined,
           onAudioProgress: (done, total) => {
             if (total > 0) {
               setExportProgress(`Préparation audio Flipbook (${done}/${total})...`);
             }
           },
         });

         const blob = new Blob([indexHtml], { type: "text/html;charset=utf-8" });
         if (shareAsLink) {
           await deliverExportBlob(blob, `${docTitle}-Flipbook.html`, true);
           setIsExporting(false);
           return;
         }
         const file = new File([blob], `${docTitle}-Flipbook.html`, { type: "text/html" });

         if (navigator.canShare && navigator.canShare({ files: [file] })) {
             try {
                 await navigator.share({
                     title: docTitle,
                     text: "Voici le document interactif (Flipbook).",
                     files: [file]
                 });
             } catch (err: any) {
                 if (err?.name !== 'AbortError') {
                     saveAs(blob, `${docTitle}-Flipbook.html`);
                 }
             }
         } else {
             saveAs(blob, `${docTitle}-Flipbook.html`);
         }
         setIsExporting(false);
         return;
      }

      // Graphical Canvas Render (PDF, PNG, JPG)
      setExportProgress("Génération...");
      
      const pageW = exportPageW;
      const pageH = exportPageH;

      const wrapper = document.createElement('div');
      wrapper.style.position = 'absolute';
            wrapper.style.top = '-10000px';
            wrapper.style.left = '-10000px';
            wrapper.style.zIndex = '-9999';
      
      const tempContainer = document.createElement('div');
      tempContainer.style.width = `${pageW}px`;
      const rootDiv = document.createElement('div');
      rootDiv.style.width = `${exportPageW}px`;
      rootDiv.style.background = isTransparentExportRequest ? 'transparent' : (isVisualMode ? exportVisualBg : 'white');
      const fontsLink = document.createElement('link');
      fontsLink.rel = 'stylesheet';
      fontsLink.href = googleFontsHref;
      rootDiv.appendChild(fontsLink);
      const sanitizedBucket = document.createElement('div');
      sanitizedBucket.innerHTML = safePagesBodyHtml;
      while (sanitizedBucket.firstChild) {
        rootDiv.appendChild(sanitizedBucket.firstChild);
      }
      tempContainer.appendChild(rootDiv);
      
      wrapper.appendChild(tempContainer);
      document.body.appendChild(wrapper);
      
      const pagesToRender = tempContainer.children[0].children;
      for (let i = 0; i < pagesToRender.length; i++) {
         if (pagesToRender[i].tagName !== 'LINK') {
             (pagesToRender[i] as HTMLElement).style.display = 'none';
         }
      }
      
      await Promise.race([
        document.fonts.ready,
        new Promise(r => setTimeout(r, 2000))
      ]);
      await new Promise(r => setTimeout(r, 150)); 
      
      const total = Array.from(pagesToRender).filter(el => el.tagName !== 'LINK').length;
      const dynamicScale = options?.scale || getOptimalExportScale(total);
      const isPng = format.includes('png');
      const isTransparent = isPng && (options?.transparentBackground || (isVisualMode && (!exportVisualBg || exportVisualBg === 'transparent')));
      
      const zip = new JSZip();
      let pdf: any = null;
      if (format.startsWith('pdf')) {
        pdf = new jsPDF({ orientation: pageW > pageH ? 'l' : 'p', unit: 'px', format: [pageW, pageH], compress: true });
      }
      let pageIndex = 0;
      
      const targetIndex = (format.includes('current')) ? (activePageIndexLocal || 0) : -1;
      
      for (let i = 0; i < pagesToRender.length; i++) {
        const pageEl = pagesToRender[i] as HTMLElement;
        if (pageEl.tagName === 'LINK') continue;
        
        // Skip pages if exporting current page
        if (targetIndex !== -1 && pageIndex !== targetIndex) {
          pageIndex++;
          continue;
        }
        
        setExportProgress(`Génération... ${pageIndex + 1} / ${total}`);
        await new Promise(r => setTimeout(r, 40));
        
        pageEl.style.display = 'block';
        if (abortExportRef.current) { document.body.removeChild(wrapper); return; }
        
        const rawPageBg = doc.pageBackgrounds?.[pageIndex];
        const isPageBgUrl = !!rawPageBg && (rawPageBg.startsWith('data:') || rawPageBg.startsWith('http') || rawPageBg.startsWith('blob:') || rawPageBg.startsWith('/'));
        const safeCanvasBgColor = isTransparent
          ? null
          : (isVisualMode ? (isPageBgUrl ? '#ffffff' : (rawPageBg || exportVisualBg || '#ffffff')) : '#ffffff');

        const canvas = await safeHtml2Canvas(pageEl, { 
           scale: dynamicScale, 
           useCORS: true, 
           logging: false,
           backgroundColor: safeCanvasBgColor,
        });
        
        pageEl.style.display = 'none';
        
        if (format.startsWith('pdf') && pdf) {
          const imgData = canvas.toDataURL('image/jpeg', 0.85);
          if (pageIndex > 0) pdf.addPage([pageW, pageH], pageW > pageH ? 'l' : 'p');
          pdf.addImage(imgData, 'JPEG', 0, 0, pageW, pageH, undefined, 'FAST');
        } else if (format === 'png-current') {
          const pngBlob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob((blob) => resolve(blob), 'image/png')
          );
          if (pngBlob) {
            await deliverExportBlob(
              pngBlob,
              `${docTitle}-Page-${(pageIndex + 1).toString().padStart(2, '0')}.png`,
              shareAsLink
            );
          }
        } else if (format === 'jpg-current') {
          const jpgBlob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob((blob) => resolve(blob), 'image/jpeg', options?.quality || 0.95)
          );
          if (jpgBlob) {
            await deliverExportBlob(
              jpgBlob,
              `${docTitle}-Page-${(pageIndex + 1).toString().padStart(2, '0')}.jpg`,
              shareAsLink
            );
          }
        } else if (format === 'png-all') {
          const b64 = canvas.toDataURL('image/png').split(',')[1];
          zip.file(`${docTitle}-Page-${(pageIndex+1).toString().padStart(2,'0')}.png`, b64, {base64: true});
        } else if (format === 'jpg-all') {
          const b64 = canvas.toDataURL('image/jpeg', options?.quality || 0.95).split(',')[1];
          zip.file(`${docTitle}-Page-${(pageIndex+1).toString().padStart(2,'0')}.jpg`, b64, {base64: true});
        }
        
        cleanupCanvas(canvas);
        pageIndex++;
      }
      
      document.body.removeChild(wrapper);
      
      if (format.startsWith('pdf') && pdf && !abortExportRef.current) {
        if (shareAsLink) {
          const pdfBlob = pdf.output('blob');
          await deliverExportBlob(pdfBlob, `${docTitle}.pdf`, true);
        } else {
          await safeSavePdf(pdf, `${docTitle}.pdf`, doc);
        }
      } else if ((format === 'png-all' || format === 'jpg-all') && !abortExportRef.current) {
        setExportProgress("Compression ZIP...");
        const blob = await zip.generateAsync({ type: "blob" });
        await deliverExportBlob(blob, `${docTitle}-${format === 'png-all' ? 'PNG' : 'JPG'}.zip`, shareAsLink);
      }
      
      // Native Share API support
      if (navigator.share && format.includes('current')) {
         // Optionally you could create a file and share it, but saveAs already triggers download.
      }

    } catch (err) {
      console.error("Erreur d'export:", err);
      alert("Erreur lors de la génération. Veuillez réessayer.");
    } finally {
      setIsExporting(false);
      setExportProgress(null);
    }
  };


  const exportToPDF = async () => {
    setIsExporting(true);
    
    const style = doc.styleSettings;
    const theme = DOCUMENT_THEMES.find((t) => t.id === style.themeId) || DOCUMENT_THEMES[0];
    
    // Process content into pages
    let pagesList: string[] = [];
    try {
      const parsed = JSON.parse(doc.content);
      if (Array.isArray(parsed) && parsed.length > 0) {
        pagesList = parsed.map(p => typeof p === "string" ? p : (p ? JSON.stringify(p) : ""));
      } else {
        pagesList = [doc.content || ""];
      }
    } catch (e) {
      pagesList = [doc.content || ""];
    }

    if (pagesList.length === 0) {
      pagesList = [""];
    }

    const fontFamily = getFontCssStack(style.font);

    const fontSize = `${getFontSizePixels(style.fontSize)}px`;

    const lineSpacing = String(getLineHeightValue(style.lineSpacing));

    const letterSpacing =
      style.letterSpacing === "tight" ? "-0.05em" :
      style.letterSpacing === "wide" ? "0.15em" :
      "normal";

    const sanitizeCssUrlPdf = (raw?: string): string => {
      const s = String(raw || '').trim();
      if (!s || /['"()\r\n\\<>]/.test(s)) return '';
      if (/^(?:https?:\/\/|blob:|\/|data:image\/(?:png|jpeg|jpg|gif|webp|bmp);base64,)/i.test(s)) return s;
      return '';
    };
    const sanitizeCssColorPdf = (raw?: string, fallback = '#334155'): string => {
      const s = String(raw || '').trim();
      return /^[#a-zA-Z0-9(),.\s%-]{1,64}$/.test(s) ? s : fallback;
    };

    let pagesBodyHtml = "";
    if (doc.coverImage) {
      const coverMarkup = sanitizeRichHtml(getCoverPageHtml(doc));
      pagesBodyHtml += `
        <div class="print-page pdf-page" style="position: relative; width: 800px; height: 1122px; box-sizing: border-box; background: white; overflow: hidden; margin: 0; padding: 0; ">
          <div style="width: 800px; height: 1122px; transform: scale(0.992); transform-origin: top left; position: absolute; top: 0; left: 0;">
            ${coverMarkup}
          </div>
        </div>
      `;
    }
    pagesList.forEach((pageContent, idx) => {
      // Filter signatures belonging strictly to this page
      const pageSigs = (doc.signatures || []).filter((s) => Number(s.pageIndex) === Number(idx));
      const sigsHtml = pageSigs
        .map((sig) => {
          const rotation = Number(sig.rotation) || 0;
          const safeSigSrc = sanitizeCssUrlPdf(sig.image);
          if (!safeSigSrc) return '';
          return `<div class="signature-stamp" style="position: absolute; left: ${Number(sig.x) || 0}%; top: ${Number(sig.y) || 0}%; width: ${Number(sig.width) || 120}px; height: ${Number(sig.height) || 60}px; z-index: 25; display: flex; flex-direction: column; align-items: center; justify-content: center; pointer-events: none;">
            <img src="${escapeHtmlText(safeSigSrc)}" style="max-width:100%; max-height:100%; width: auto; height: auto; object-fit: contain; transform: rotate(${rotation}deg);" />
            ${sig.ownerName ? `<div style="margin-top: -2px; font-family: 'Caveat', cursive; font-size: ${Number(sig.ownerNameFontSize) || 24}px; font-weight: ${Number(sig.ownerNameFontWeight) || 700}; color: #1e3a8a; text-align: center; line-height: 1;">${escapeHtmlText(sig.ownerName)}</div>` : ''}
          </div>`;
        })
        .join("");

      const elementsHtml = sanitizeRichHtml(renderElementsForPDF(doc.elements, idx));

      const isCover = pageContent.includes('data-cover-page="true"') || pageContent.includes('cover-page-wrapper') || pageContent.includes('light-cover');

      if (isCover) {
        pagesBodyHtml += `
          <div class="print-page pdf-page" style="position: relative; width: 800px; height: 1122px; box-sizing: border-box; background: white; overflow: hidden; margin: 0; padding: 0; ">
            <div style="width: 100%; height: 100%; position: relative; z-index: 1;">
              ${sanitizeRichHtml(cleanAndEnforceHtmlStyles(pageContent))}
            </div>
            ${(elementsHtml || sigsHtml) ? `
              <div style="position: absolute; top: 0; left: 0; width: 800px; height: 1122px; pointer-events: none; z-index: 30; overflow: hidden;">
                ${elementsHtml}
                ${sigsHtml}
              </div>
            ` : ''}
          </div>
        `;
      } else {
        const pad = getPagePadding(doc.styleSettings, false);
        pagesBodyHtml += `
          <div class="print-page pdf-page" style="position: relative; width: 800px; height: 1122px; box-sizing: border-box; background: white; overflow: hidden; margin: 0; padding: 0; ">
            <div style="position: absolute; inset: 0; padding: ${pad.paddingTop} ${pad.paddingRight} ${pad.paddingBottom} ${pad.paddingLeft}; box-sizing: border-box; display: flex; flex-direction: column; z-index: 1;">
              <div class="content-container document-page-content" style="position: relative; width: 100%; height: 100%; flex: 1; display: flex; flex-direction: column; box-sizing: border-box; font-family: ${fontFamily}; font-size: ${fontSize}; line-height: ${lineSpacing}; text-align: ${style.alignment || 'justify'}; color: ${sanitizeCssColorPdf(style.textColor, '#334155')}; font-weight: ${style.bold ? 'bold' : 'normal'}; font-style: ${style.italic ? 'italic' : 'normal'}; text-decoration: ${style.underline ? 'underline' : 'none'}; text-transform: ${style.uppercase ? 'uppercase' : 'none'}; opacity: ${(style.textOpacity !== undefined ? style.textOpacity : 100) / 100}; letter-spacing: ${letterSpacing}; white-space: pre-wrap; word-wrap: break-word; overflow-wrap: break-word;">
                <div style="flex: 1; width: 100%; position: relative; min-height: 0; overflow: hidden;">${sanitizeRichHtml(cleanAndEnforceHtmlStyles(pageContent))}</div>
              </div>
            </div>
            ${(elementsHtml || sigsHtml) ? `
              <div style="position: absolute; top: 0; left: 0; width: 800px; height: 1122px; pointer-events: none; z-index: 30; overflow: hidden;">
                ${elementsHtml}
                ${sigsHtml}
              </div>
            ` : ''}
          </div>
        `;
      }
    });

    const safePagesBodyHtmlPdf = sanitizeRichHtml(pagesBodyHtml);
    const pdfFontsHref = "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Playfair+Display:ital,wght@0,400;0,700;1,400&family=Space+Grotesk:wght@500;700&family=JetBrains+Mono:wght@400;500&family=Montserrat:wght@400;700&family=Lora:ital,wght@0,400&family=Caveat:wght@400;700&family=Dancing+Script:wght@400;700&family=Pacifico&family=Great+Vibes&family=Sacramento&family=Satisfy&family=Alex+Brush&family=Allura&family=Marck+Script&family=Reenie+Beanie&family=Kaushan+Script&family=Yellowtail&family=Parisienne&family=Cinzel:wght@400;700&display=swap";

    const generatePDF = async () => {
      const authResult = await requestExportAuthorization(doc.id, 'pdf');
      if (!authResult.success) {
        setIsExporting(false);
        setExportProgress(null);
        handleMonetizationError(authResult.rawRes || authResult);
        return;
      }
      const hasWatermark = authResult.hasWatermark;

      abortExportRef.current = false;
      try {
        setExportProgress("Génération...");
        
        const wrapper = document.createElement('div');
        wrapper.style.position = 'absolute';
            wrapper.style.top = '-10000px';
            wrapper.style.left = '-10000px';
            wrapper.style.zIndex = '-9999';

        const isVisual = doc.styleSettings?.isVisualMode;
        const pageW = isVisual ? (doc.styleSettings.visualWidth || 1080) : 800;
        const pageH = isVisual ? (doc.styleSettings.visualHeight || 1080) : 1122;

        const tempContainer = document.createElement('div');
        tempContainer.style.width = `${pageW}px`;
        const rootDiv = document.createElement('div');
        rootDiv.style.width = '800px';
        rootDiv.style.background = 'white';
        const fontsLink = document.createElement('link');
        fontsLink.rel = 'stylesheet';
        fontsLink.href = pdfFontsHref;
        rootDiv.appendChild(fontsLink);
        const sanitizedBucket = document.createElement('div');
        sanitizedBucket.innerHTML = safePagesBodyHtmlPdf;
        while (sanitizedBucket.firstChild) {
          rootDiv.appendChild(sanitizedBucket.firstChild);
        }
        tempContainer.appendChild(rootDiv);
        
        wrapper.appendChild(tempContainer);
        document.body.appendChild(wrapper);
        
        const pagesToRender = tempContainer.children[0].children;
        // Hide all pages initially BEFORE appending to DOM to prevent massive layout recalculations
        for (let i = 0; i < pagesToRender.length; i++) {
           if (pagesToRender[i].tagName !== 'LINK') {
               (pagesToRender[i] as HTMLElement).style.display = 'none';
           }
        }

        // Wait for fonts to load
        await document.fonts.ready;
        await new Promise(r => setTimeout(r, 150)); // Small yield
        
        const pdf = new jsPDF({ orientation: pageW > pageH ? 'l' : 'p', unit: 'px', format: [pageW, pageH], compress: true });
        
        let pageIndex = 0;
        const total = Array.from(pagesToRender).filter(el => el.tagName !== 'LINK').length;
        const optimalScale = getOptimalExportScale(total);

        for (let i = 0; i < pagesToRender.length; i++) {
          const pageEl = pagesToRender[i] as HTMLElement;
          if (pageEl.tagName === 'LINK') continue;
          
          setExportProgress(`Génération... ${pageIndex + 1} / ${total}`);
          await new Promise(r => setTimeout(r, 40)); // Fast yield for UI update
          
          pageEl.style.display = 'block'; // Show only the current page
          if (abortExportRef.current) { document.body.removeChild(wrapper); return; }
          const canvas = await safeHtml2Canvas(pageEl, { 
            scale: optimalScale, 
            useCORS: true, 
            logging: false
          });
          pageEl.style.display = 'none'; // Hide it again
          
          const imgData = canvas.toDataURL('image/jpeg', 0.85);
          
          if (pageIndex > 0) pdf.addPage([pageW, pageH], pageW > pageH ? 'l' : 'p');
          pdf.addImage(imgData, 'JPEG', 0, 0, pageW, pageH, undefined, 'FAST');
          cleanupCanvas(canvas);
          pageIndex++;
        }
        
        if (!abortExportRef.current) await safeSavePdf(pdf, `${doc.title || "document"}.pdf`, doc);
        document.body.removeChild(wrapper);
      } catch (err) {
        console.error("Error during PDF rendering:", err);
      } finally {
        setIsExporting(false);
        setExportProgress(null);
      }
    };
    generatePDF();

  };


  const exportPageToPDF = (index: number) => {
    setIsExporting(true);
    setExportProgress(`Page ${index + 1}`);

    const style = doc.styleSettings;

    const fontFamily = getFontCssStack(style.font);

    const fontSize = `${getFontSizePixels(style.fontSize)}px`;

    const lineSpacing = String(getLineHeightValue(style.lineSpacing));

    const letterSpacing =
      style.letterSpacing === "tight" ? "-0.05em" :
      style.letterSpacing === "wide" ? "0.15em" :
      "normal";

    let pageHtml = "";

    const isVisual = doc.styleSettings?.isVisualMode;
    const pageW = isVisual ? (doc.styleSettings.visualWidth || 1080) : 800;
    const pageH = isVisual ? (doc.styleSettings.visualHeight || 1080) : 1122;

    const sanitizeCssUrlSingle = (raw?: string): string => {
      const s = String(raw || '').trim();
      if (!s || /['"()\r\n\\<>]/.test(s)) return '';
      if (/^(?:https?:\/\/|blob:|\/|data:image\/(?:png|jpeg|jpg|gif|webp|bmp);base64,)/i.test(s)) return s;
      return '';
    };
    const sanitizeCssColorSingle = (raw?: string, fallback = '#ffffff'): string => {
      const s = String(raw || '').trim();
      return /^[#a-zA-Z0-9(),.\s%-]{1,64}$/.test(s) ? s : fallback;
    };

    const pageContent = pages[index] || "";
    const pageSigs = (doc.signatures || []).filter((s) => s.pageIndex === index);
    const sigsHtml = pageSigs
      .map((sig) => {
        const rotation = Number(sig.rotation) || 0;
        const safeSigSrc = sanitizeCssUrlSingle(sig.image);
        if (!safeSigSrc) return '';
        return `<div class="signature-stamp" style="position: absolute; left: ${Number(sig.x) || 0}%; top: ${Number(sig.y) || 0}%; width: ${Number(sig.width) || 120}px; height: ${Number(sig.height) || 60}px; z-index: 20; pointer-events: none; display: flex; flex-direction: column; align-items: center; justify-content: center;">
          <img src="${escapeHtmlText(safeSigSrc)}" style="max-width:100%; max-height:100%; width: auto; height: auto; object-fit: contain; transform: rotate(${rotation}deg);" />
          ${sig.ownerName ? `<div style="margin-top: -2px; font-family: 'Caveat', cursive; font-size: ${Number(sig.ownerNameFontSize) || 24}px; font-weight: ${Number(sig.ownerNameFontWeight) || 700}; color: #1e3a8a; text-align: center; line-height: 1;">${escapeHtmlText(sig.ownerName)}</div>` : ''}
        </div>`;
      })
      .join("");

    const elementsHtml = sanitizeRichHtml(renderElementsForPDF(doc.elements, index));
    const safePageContentSingle = sanitizeRichHtml(cleanAndEnforceHtmlStyles(pageContent));
    const safeBgImgSingle = sanitizeCssUrlSingle(doc.styleSettings?.visualBackgroundImage);
    const bgImageStyle = isVisual && safeBgImgSingle ? `background-image: url('${safeBgImgSingle}'); background-size: cover; background-position: center;` : '';
    const bgColor = sanitizeCssColorSingle(doc.pageBackgrounds?.[index] || doc.styleSettings?.visualBackgroundColor, "#ffffff");
    const bgStyle = `${bgImageStyle} background-color: ${bgColor};`;

    pageHtml = `
      <div class="pdf-page" style="position: relative; width: ${pageW}px; min-height: ${pageH}px; box-sizing: border-box; ${bgStyle} page-break-after: always; page-break-inside: avoid; overflow: hidden; margin: 0; padding: 0;">
        <div style="position: absolute; inset: 0; padding: ${isVisual ? '0px' : getPagePadding(doc.styleSettings, index === 0).paddingTop} ${isVisual ? '0px' : getPagePadding(doc.styleSettings, index === 0).paddingRight} ${isVisual ? '0px' : getPagePadding(doc.styleSettings, index === 0).paddingBottom} ${isVisual ? '0px' : getPagePadding(doc.styleSettings, index === 0).paddingLeft}; box-sizing: border-box; display: flex; flex-direction: column; z-index: 1;">
          <div class="content-container document-page-content" style="position: relative; width: 100%; height: 100%; flex: 1; display: flex; flex-direction: column; box-sizing: border-box; font-family: ${fontFamily}; font-size: ${fontSize}; line-height: ${lineSpacing}; text-align: ${style.alignment || 'justify'}; color: ${sanitizeCssColorSingle(style.textColor, '#334155')}; font-weight: ${style.bold ? 'bold' : 'normal'}; font-style: ${style.italic ? 'italic' : 'normal'}; text-decoration: ${style.underline ? 'underline' : 'none'}; text-transform: ${style.uppercase ? 'uppercase' : 'none'}; opacity: ${(style.textOpacity !== undefined ? style.textOpacity : 100) / 100}; letter-spacing: ${letterSpacing}; white-space: pre-wrap; word-wrap: break-word; overflow-wrap: break-word;">
            <div style="flex: 1; width: 100%; position: relative; min-height: 0; overflow: hidden;">${safePageContentSingle}</div>
          </div>
        </div>
        ${(elementsHtml || sigsHtml) ? `
          <div style="position: absolute; top: 0; left: 0; width: ${pageW}px; height: ${pageH}px; pointer-events: none; z-index: 30; overflow: hidden;">
            ${elementsHtml}
            ${sigsHtml}
          </div>
        ` : ''}
      </div>
    `;

    const generateSinglePagePDF = async () => {
      try {
        setExportProgress("Génération...");
        const authResult = await requestExportAuthorization(doc.id, 'pdf');
        if (!authResult.success) {
          setIsExporting(false);
          setExportProgress(null);
          handleMonetizationError(authResult.rawRes || authResult);
          return;
        }
        const hasWatermark = authResult.hasWatermark;
        const watermarkHtml = hasWatermark ? getStandardWatermarkHtml(isVisual, pageW, pageH) : '';

        const finalPageHtml = `
          <div class="pdf-page" style="position: relative; width: ${pageW}px; min-height: ${pageH}px; box-sizing: border-box; ${bgStyle} page-break-after: always; page-break-inside: avoid; overflow: hidden; margin: 0; padding: 0;">
            ${watermarkHtml}
            <div style="position: absolute; inset: 0; padding: ${isVisual ? '0px' : getPagePadding(doc.styleSettings, index === 0).paddingTop} ${isVisual ? '0px' : getPagePadding(doc.styleSettings, index === 0).paddingRight} ${isVisual ? '0px' : getPagePadding(doc.styleSettings, index === 0).paddingBottom} ${isVisual ? '0px' : getPagePadding(doc.styleSettings, index === 0).paddingLeft}; box-sizing: border-box; display: flex; flex-direction: column; z-index: 1;">
              <div class="content-container document-page-content" style="position: relative; width: 100%; height: 100%; flex: 1; display: flex; flex-direction: column; box-sizing: border-box; font-family: ${fontFamily}; font-size: ${fontSize}; line-height: ${lineSpacing}; text-align: ${style.alignment || 'justify'}; color: ${sanitizeCssColorSingle(style.textColor, '#334155')}; font-weight: ${style.bold ? 'bold' : 'normal'}; font-style: ${style.italic ? 'italic' : 'normal'}; text-decoration: ${style.underline ? 'underline' : 'none'}; text-transform: ${style.uppercase ? 'uppercase' : 'none'}; opacity: ${(style.textOpacity !== undefined ? style.textOpacity : 100) / 100}; letter-spacing: ${letterSpacing}; white-space: pre-wrap; word-wrap: break-word; overflow-wrap: break-word;">
                <div style="flex: 1; width: 100%; position: relative; min-height: 0; overflow: hidden;">${safePageContentSingle}</div>
              </div>
            </div>
            ${(elementsHtml || sigsHtml) ? `
              <div style="position: absolute; top: 0; left: 0; width: ${pageW}px; height: ${pageH}px; pointer-events: none; z-index: 30; overflow: hidden;">
                ${elementsHtml}
                ${sigsHtml}
              </div>
            ` : ''}
          </div>
        `;

        const wrapper = document.createElement('div');
        wrapper.style.position = 'absolute';
        wrapper.style.top = '-10000px';
        wrapper.style.left = '-10000px';
        wrapper.style.zIndex = '-9999';

        const tempContainer = document.createElement('div');
        tempContainer.style.width = `${pageW}px`;
        tempContainer.innerHTML = sanitizeRichHtml(finalPageHtml);
        wrapper.appendChild(tempContainer);
        document.body.appendChild(wrapper);

        await document.fonts.ready;
        await new Promise(r => setTimeout(r, 150));

        const pageEl = (tempContainer.firstElementChild as HTMLElement) || tempContainer;
        const canvas = await safeHtml2Canvas(pageEl, {
          scale: getOptimalExportScale(1),
          useCORS: true,
          logging: false
        });
        const imgData = canvas.toDataURL('image/jpeg', 0.86);
        const pdf = new jsPDF({ orientation: pageW > pageH ? 'l' : 'p', unit: 'px', format: [pageW, pageH], compress: true });
        pdf.addImage(imgData, 'JPEG', 0, 0, pageW, pageH, undefined, 'FAST');
        cleanupCanvas(canvas);
        document.body.removeChild(wrapper);
        await safeSavePdf(pdf, `${doc.title || "document"}_page_${index + 1}.pdf`, doc);
      } catch (err) {
        console.error("Error during single page PDF rendering:", err);
      } finally {
        setIsExporting(false);
        setExportProgress(null);
      }
    };
    generateSinglePagePDF();
  };

  const handleAddPage = () => {
    // Capture any live DOM edits from existing page editors before adding a new page
    const currentSnapshotPages = pages.map((p, idx) => {
      const editorNode = document.getElementById(`document-page-editor-${idx}`);
      return editorNode ? editorNode.innerHTML : p;
    });
    const newPages = [...currentSnapshotPages, "<p>Saisissez votre texte ici.</p>"];
    
    // Explicit white backgrounds for pages array so PDF page doesn't duplicate
    const currentBgs = doc.pageBackgrounds ? [...doc.pageBackgrounds] : Array(pages.length).fill(doc.styleSettings?.visualBackgroundImage || '#ffffff');
    const updatedBackgrounds = [...currentBgs];
    while (updatedBackgrounds.length < newPages.length - 1) {
      updatedBackgrounds.push('#ffffff');
    }
    // New blank page is explicitly white (#ffffff), preventing any PDF background duplication
    updatedBackgrounds.push('#ffffff');

    const isVisual = doc.type === "Visuel" || doc.styleSettings?.isVisualMode;
    const currentDims = doc.pageDimensions ? [...doc.pageDimensions] : [];
    const baseDim = currentDims[0] || { 
      width: isVisual ? (doc.styleSettings?.visualWidth || 800) : 794, 
      height: isVisual ? (doc.styleSettings?.visualHeight || 1122) : 1123 
    };
    const updatedDims = [...currentDims];
    while (updatedDims.length < newPages.length - 1) {
      updatedDims.push({ ...baseDim });
    }
    updatedDims.push({ width: isVisual ? (baseDim.width || 800) : 794, height: isVisual ? (baseDim.height || 1122) : 1123 });

    const oldPageIds = ensureDocumentPageIds(doc, currentSnapshotPages.length);
    const newPageIds = [...oldPageIds, `page_id_${currentSnapshotPages.length}_${Date.now().toString(36)}`];

    const updatedDoc: SmartDocument = {
      ...doc,
      content: JSON.stringify(newPages),
      pageBackgrounds: updatedBackgrounds,
      pageDimensions: updatedDims,
      pageIds: newPageIds
    };

    if (onChangeDocument) {
      onChangeDocument(updatedDoc);
    } else {
      handleContentChange(newPages);
    }
    
    const newIndex = newPages.length - 1;
    setActivePageIndexLocal(newIndex);
    if (onActivePageChange) {
      onActivePageChange(newIndex);
    }

    // Scroll to the new page nicely and focus its editor if available
    setTimeout(() => {
      const pageEl = document.getElementById(`document-page-wrapper-${newIndex}`);
      if (pageEl) {
        pageEl.scrollIntoView({ behavior: "smooth", block: "start" });
      } else {
        const wrapper = document.getElementById("document-wrapper");
        if (wrapper) {
          wrapper.scrollTo({
            top: wrapper.scrollHeight,
            behavior: "smooth"
          });
        }
      }
      const newEditorEl = document.getElementById(`document-page-editor-${newIndex}`);
      if (newEditorEl) {
        newEditorEl.focus();
      }
    }, 150);
  };

  const handleInsertExtractedContent = (extractedHtml: string, mode?: 'insert' | 'newPage' | 'replace') => {
    const currentPage = pages[activePageIndexLocal] || '';
    const rawText = currentPage.replace(/<[^>]*>/g, '').trim();
    const isCurrentEmpty = rawText.length === 0 && !currentPage.includes('<table') && !currentPage.includes('<img');

    const styleSettings: any = doc.styleSettings || {};
    const padFirst = getPagePadding(styleSettings, true);
    const padOther = getPagePadding(styleSettings, false);
    const BOTTOM_SAFE_MARGIN = 10;
    const firstPageHeight = Math.max(1122 - parseInt(padFirst.paddingTop) - parseInt(padFirst.paddingBottom) - BOTTOM_SAFE_MARGIN, 200);
    const otherPageHeight = Math.max(1122 - parseInt(padOther.paddingTop) - parseInt(padOther.paddingBottom) - BOTTOM_SAFE_MARGIN, 200);

    const paginationOpts = {
      ...styleSettings,
      firstPageHeight,
      otherPageHeight
    };

    const targetInsertIndex = activePageIndexLocal;

    if (isCurrentEmpty || mode === 'replace') {
      // 1. User added a blank page before importing -> render on that blank page, and auto-paginate/overflow automatically if large
      const paginated = paginateHtml(extractedHtml, paginationOpts, styleSettings.charsPerPage);
      const parts = paginated.length > 0 ? paginated : [extractedHtml];

      const newPages = [...pages];
      newPages[targetInsertIndex] = parts[0];

      const overflowPages = parts.slice(1);
      if (overflowPages.length > 0) {
        newPages.splice(targetInsertIndex + 1, 0, ...overflowPages);
      }

      // Synchronize page backgrounds & dimensions
      const currentBgs = doc.pageBackgrounds ? [...doc.pageBackgrounds] : Array(pages.length).fill(doc.styleSettings?.visualBackgroundImage || '#ffffff');
      const updatedBgs = [...currentBgs];
      while (updatedBgs.length < newPages.length) {
        updatedBgs.push('#ffffff');
      }

      const currentDims = doc.pageDimensions ? [...doc.pageDimensions] : [];
      const baseDim = currentDims[0] || { width: 850, height: 1122 };
      const updatedDims = [...currentDims];
      while (updatedDims.length < newPages.length) {
        updatedDims.push({ ...baseDim });
      }

      const updatedDoc: SmartDocument = {
        ...doc,
        content: JSON.stringify(newPages),
        pageBackgrounds: updatedBgs,
        pageDimensions: updatedDims
      };

      if (onChangeDocument) onChangeDocument(updatedDoc);
      else handleContentChange(newPages);

      setActivePageIndexLocal(targetInsertIndex);
      if (onActivePageChange) onActivePageChange(targetInsertIndex);
    } else {
      // 2. User did NOT add a blank page -> insert into current page, combine and auto-distribute overflow into new page(s)
      const combinedHtml = currentPage + '<p><br/></p>' + extractedHtml;
      const paginated = paginateHtml(combinedHtml, paginationOpts, styleSettings.charsPerPage);
      const parts = paginated.length > 0 ? paginated : [combinedHtml];

      const newPages = [...pages];
      newPages[targetInsertIndex] = parts[0];

      const overflowPages = parts.slice(1);
      if (overflowPages.length > 0) {
        newPages.splice(targetInsertIndex + 1, 0, ...overflowPages);
      }

      const currentBgs = doc.pageBackgrounds ? [...doc.pageBackgrounds] : Array(pages.length).fill(doc.styleSettings?.visualBackgroundImage || '#ffffff');
      const updatedBgs = [...currentBgs];
      while (updatedBgs.length < newPages.length) {
        updatedBgs.push('#ffffff');
      }

      const currentDims = doc.pageDimensions ? [...doc.pageDimensions] : [];
      const baseDim = currentDims[0] || { width: 850, height: 1122 };
      const updatedDims = [...currentDims];
      while (updatedDims.length < newPages.length) {
        updatedDims.push({ ...baseDim });
      }

      const updatedDoc: SmartDocument = {
        ...doc,
        content: JSON.stringify(newPages),
        pageBackgrounds: updatedBgs,
        pageDimensions: updatedDims
      };

      if (onChangeDocument) onChangeDocument(updatedDoc);
      else handleContentChange(newPages);

      setActivePageIndexLocal(targetInsertIndex);
      if (onActivePageChange) onActivePageChange(targetInsertIndex);
    }

    setRepaginateToken(Date.now().toString());
  };

  const handleDirectContentExtraction = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsExtractingContent(true);
    setExtractionProgressMsg(`Analyse et extraction automatique de ${file.name}...`);

    try {
      const result = await extractContentFromFile(file, (percent, msg) => {
        setExtractionProgressMsg(msg);
      });

      if (result && result.formattedHtml) {
        handleInsertExtractedContent(result.formattedHtml);
        setExtractionProgressMsg("Contenu extrait et réparti avec succès !");
        setTimeout(() => {
          setIsExtractingContent(false);
          setExtractionProgressMsg(null);
        }, 2200);
      } else {
        setExtractionProgressMsg("Aucun contenu n'a pu être extrait de ce document.");
        setTimeout(() => {
          setIsExtractingContent(false);
          setExtractionProgressMsg(null);
        }, 2500);
      }
    } catch (err: any) {
      console.error("Direct content extraction error:", err);
      setExtractionProgressMsg(err.message || "Erreur lors de l'extraction.");
      setTimeout(() => {
        setIsExtractingContent(false);
        setExtractionProgressMsg(null);
      }, 3000);
    } finally {
      if (e.target) e.target.value = '';
    }
  };

  
  
  const handleCorrectDocument = async () => {
    if (!doc || !doc.content) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      showErrorToast("Connexion requise : La correction et l'analyse par l'IA nécessitent une connexion Internet. Vos importations, saisies et signatures restent 100% disponibles hors ligne.");
      return;
    }
    setIsCorrecting(true);
    try {
      const res = await fetch("/api/gemini/correct-document", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ htmlContent: doc.content })
      });
      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.message || "Erreur réseau");
      }
      const data = await res.json();
      if (data.correctedHtml) {
        onChangeContent(data.correctedHtml);
      }
    } catch (err: any) {
      console.error(err);
      showErrorToast(err.message || "Erreur lors de la correction du document");
    } finally {
      setIsCorrecting(false);
    }
  };

  const handleRepaginate = (overrideStyle?: any) => {
    console.log("Repaginating! Pages currently:", pages.length);
    
    // Save cursor
    let markerId = null;
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && sel.focusNode) {
      let isInsideEditor = false;
      let node: any = sel.focusNode;
      while (node) {
        if ((node as any).classList && (node as any).classList.contains('editor-content-editable')) {
          isInsideEditor = true;
          break;
        }
        node = node.parentNode as Node;
      }
      if (isInsideEditor) {
        const range = sel.getRangeAt(0);
        const marker = document.createElement('span');
        markerId = 'caret-marker-' + Date.now();
        marker.id = markerId;
        range.insertNode(marker);
      }
    }

    // Check if page 0 is a cover page
    const isCoverPage = pages.length > 0 && (pages[0].includes('data-cover-page="true"') || pages[0].includes('cover-page-wrapper') || pages[0].includes('light-cover'));

    const styleSettings = overrideStyle || doc.styleSettings;
    const padFirst = getPagePadding(styleSettings, true);
    const padOther = getPagePadding(styleSettings, false);
    const BOTTOM_SAFE_MARGIN = 10;
    const firstPageHeight = Math.max(1122 - parseInt(padFirst.paddingTop) - parseInt(padFirst.paddingBottom) - BOTTOM_SAFE_MARGIN, 200);
    const otherPageHeight = Math.max(1122 - parseInt(padOther.paddingTop) - parseInt(padOther.paddingBottom) - BOTTOM_SAFE_MARGIN, 200);

    // Paginate each page independently so distinct manual pages are NEVER merged together onto Page 2!
    const finalPages: string[] = [];
    const currentBgs = doc.pageBackgrounds ? [...doc.pageBackgrounds] : [];
    const currentDims = doc.pageDimensions ? [...doc.pageDimensions] : [];
    const currentIds = ensureDocumentPageIds(doc, pages.length);
    const finalBgs: string[] = [];
    const finalDims: { width: number; height: number }[] = [];
    const finalIds: string[] = [];
    let didInsertOverflowPages = false;

    for (let idx = 0; idx < pages.length; idx++) {
      const bg = currentBgs[idx] || '#ffffff';
      const rawDim = currentDims[idx] || currentDims[0] || { width: 800, height: 1122 };
      const dim =
        rawDim.width === 595 && rawDim.height === 842
          ? { width: 800, height: 1122 }
          : rawDim;
      const pid = currentIds[idx] || `page_id_${idx}_${Date.now().toString(36)}`;

      const pageContentStr = String(pages[idx] || "");
      const isTemplatePageAtIdx =
        pageContentStr.includes('data-simplify-template="true"') ||
        pageContentStr.includes('data-tpl-layer=') ||
        pageContentStr.includes('data-tpl-root=') ||
        pageContentStr.includes('Fonds perdus');

      if ((idx === 0 && isCoverPage) || isTemplatePageAtIdx) {
        const elForTpl = document.getElementById(`document-page-editor-${idx}`);
        finalPages.push(elForTpl ? elForTpl.innerHTML : pages[idx]);
        finalBgs.push(bg);
        finalDims.push(dim);
        finalIds.push(pid);
        continue;
      }

      const el = document.getElementById(`document-page-editor-${idx}`);
      const rawHtml = el ? el.innerHTML : pages[idx];
      const pageMaxH = idx === 0 ? firstPageHeight : otherPageHeight;
      const plainTextLen = (rawHtml || '').replace(/<[^>]*>/g, '').trim().length;
      const isPageOverflowing = (el ? el.scrollHeight > pageMaxH + 4 : false) || plainTextLen > 1450;

      if (isPageOverflowing) {
        const paginatedSlices = paginateHtml(
          rawHtml,
          {
            ...styleSettings,
            firstPageHeight: Math.min(pageMaxH, 950),
            otherPageHeight: Math.min(otherPageHeight, 950)
          },
          styleSettings.charsPerPage || 1450
        );
        if (paginatedSlices.length > 1) {
          didInsertOverflowPages = true;
          paginatedSlices.forEach((sliceHtml, sIdx) => {
            finalPages.push(sliceHtml);
            finalBgs.push(sIdx === 0 ? bg : '#ffffff');
            finalDims.push({ ...dim });
            finalIds.push(sIdx === 0 ? pid : `page_id_${idx}_ovf_${sIdx}_${Date.now().toString(36)}`);
          });
          continue;
        }
      }

      finalPages.push(rawHtml || "<p><br/></p>");
      finalBgs.push(bg);
      finalDims.push(dim);
      finalIds.push(pid);
    }

    // Update content while preserving each page's background, dimensions, and pageIds
    console.log("Repaginate Result: pages=", finalPages.length, "lengths=", finalPages.map(p => p.length));
    const latestDoc = docRef.current || doc;
    if (onChangeDocument) {
      onChangeDocument({
        ...latestDoc,
        content: JSON.stringify(finalPages),
        pageBackgrounds: finalBgs,
        pageDimensions: finalDims,
        pageIds: finalIds,
        styleSettings: {
          ...(overrideStyle || latestDoc.styleSettings),
          visualWidth: (overrideStyle || latestDoc.styleSettings)?.isVisualMode ? (overrideStyle || latestDoc.styleSettings)?.visualWidth : 800,
          visualHeight: (overrideStyle || latestDoc.styleSettings)?.isVisualMode ? (overrideStyle || latestDoc.styleSettings)?.visualHeight : 1122,
        }
      });
    } else {
      handleContentChange(finalPages, overrideStyle);
    }

    // Stay on current page or go to last page if current exceeds
    let targetIndex = activePageIndexLocal;
    if (targetIndex >= finalPages.length) {
       targetIndex = Math.max(0, finalPages.length - 1);
    }
    setActivePageIndexLocal(targetIndex);
    if (onActivePageChange) {
      onActivePageChange(targetIndex);
    }

    if (markerId) {
      cursorToRestoreRef.current = markerId;
    }
    setRepaginateToken(Date.now().toString());
  };

  const handleAutoFitFontSize = () => {
    if (!onUpdateStyle || !doc.styleSettings) return;

    const pagePad = getPagePadding(doc.styleSettings);
    const BOTTOM_SAFE_MARGIN = 10;
    const baseMaxHeight = 1122 - parseInt(pagePad.paddingTop) - parseInt(pagePad.paddingBottom) - BOTTOM_SAFE_MARGIN;

    let maxOverflowRatio = 1;
    pages.forEach((_, idx) => {
      const el = document.getElementById(`document-page-editor-${idx}`);
      if (el && el.scrollHeight > baseMaxHeight + 4) {
        const ratio = el.scrollHeight / baseMaxHeight;
        if (ratio > maxOverflowRatio) {
          maxOverflowRatio = ratio;
        }
      }
    });

    const currentSize = getFontSizePixels(doc.styleSettings.fontSize);

    if (maxOverflowRatio > 1) {
      // Reduce font size proportionally so voluminous text fits page dimensions without being hidden
      const targetSize = Math.max(8, Math.floor((currentSize / maxOverflowRatio) * 10) / 10);
      const newStyle = { ...doc.styleSettings, fontSize: `${targetSize}px` as any };
      onUpdateStyle(newStyle);
      setTimeout(() => handleRepaginate(newStyle), 100);
    } else {
      handleRepaginate();
    }
  };

  useEffect(() => {
    if (cursorToRestoreRef.current) {
      const markerId = cursorToRestoreRef.current;
      setTimeout(() => {
        const marker = document.getElementById(markerId);
        if (marker) {
          const newSel = window.getSelection();
          const newRange = document.createRange();
          newRange.setStartAfter(marker);
          newRange.collapse(true);
          newSel?.removeAllRanges();
          newSel?.addRange(newRange);
          let p: any = marker.parentNode;
          while (p && !(p.classList && (p as HTMLElement).classList.contains('editor-content-editable'))) {
            p = p.parentNode;
          }
          if (p) (p as HTMLElement).focus();
          const parentNode = marker.parentNode;
          if (parentNode) {
            parentNode.removeChild(marker);
            // If the parent is now completely empty (not even a <br>), insert a <br> to prevent it from collapsing to 0 height
            if (parentNode.childNodes.length === 0 && ['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI'].includes((parentNode as HTMLElement).tagName)) {
              (parentNode as HTMLElement).innerHTML = '<br>';
              // Move cursor inside the new <br> if needed, though usually just focusing is enough
              const newSel = window.getSelection();
              const newRange = document.createRange();
              newRange.setStart(parentNode, 0);
              newRange.collapse(true);
              newSel?.removeAllRanges();
              newSel?.addRange(newRange);
            }
          }
        }
      }, 50);
      cursorToRestoreRef.current = null;
    }
  }, [repaginateToken, doc.content]);

  const prevStyleRef = useRef({
    fontSize: doc.styleSettings.fontSize,
    lineSpacing: doc.styleSettings.lineSpacing,
    font: doc.styleSettings.font,
    margins: doc.styleSettings.margins,
    marginTop: doc.styleSettings.marginTop,
    marginBottom: doc.styleSettings.marginBottom,
    marginLeft: doc.styleSettings.marginLeft,
    marginRight: doc.styleSettings.marginRight,
  });

  useEffect(() => {
    const current = {
      fontSize: doc.styleSettings.fontSize,
      lineSpacing: doc.styleSettings.lineSpacing,
      font: doc.styleSettings.font,
      margins: doc.styleSettings.margins,
      marginTop: doc.styleSettings.marginTop,
      marginBottom: doc.styleSettings.marginBottom,
      marginLeft: doc.styleSettings.marginLeft,
      marginRight: doc.styleSettings.marginRight,
    };
    if (
      current.fontSize !== prevStyleRef.current.fontSize ||
      current.lineSpacing !== prevStyleRef.current.lineSpacing ||
      current.font !== prevStyleRef.current.font ||
      current.margins !== prevStyleRef.current.margins ||
      current.marginTop !== prevStyleRef.current.marginTop ||
      current.marginBottom !== prevStyleRef.current.marginBottom ||
      current.marginLeft !== prevStyleRef.current.marginLeft ||
      current.marginRight !== prevStyleRef.current.marginRight
    ) {
      prevStyleRef.current = current;
      // Use a timeout to debounce repagination slightly when style/margins change
      const timer = setTimeout(() => {
        handleRepaginate();
      }, 350);
      return () => clearTimeout(timer);
    }
  }, [
    doc.styleSettings.fontSize, 
    doc.styleSettings.lineSpacing, 
    doc.styleSettings.font,
    doc.styleSettings.margins,
    doc.styleSettings.marginTop,
    doc.styleSettings.marginBottom,
    doc.styleSettings.marginLeft,
    doc.styleSettings.marginRight
  ]);

  const initiateDeletePage = (indexToDelete: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (pages.length <= 1) {
      setShowMinPageWarning(true);
      return;
    }
    setPageToDelete(indexToDelete);
  };

  const confirmDeletePage = () => {
    if (pageToDelete === null) return;
    
    const indexToDelete = pageToDelete;
    const newPages = pages.filter((_, idx) => idx !== indexToDelete);
    
    // Clean up signatures belonging to this page, and shift pageIndexes for later pages
    const updatedSignatures = doc.signatures
      .filter(sig => sig.pageIndex !== indexToDelete)
      .map(sig => {
        if (sig.pageIndex > indexToDelete) {
          return { ...sig, pageIndex: sig.pageIndex - 1 };
        }
        return sig;
      });

    const oldPageIds = ensureDocumentPageIds(doc, pages.length);
    const newPageIds = oldPageIds.filter((_, idx) => idx !== indexToDelete);

    // Also update elements, pageBackgrounds, and sync internal links & bookmarks
    const shiftedElements = (doc.elements || [])
      .filter(el => el.pageIndex !== indexToDelete)
      .map(el => el.pageIndex > indexToDelete ? { ...el, pageIndex: el.pageIndex - 1 } : el);

    const updatedBgs = (doc.pageBackgrounds || []).filter((_, idx) => idx !== indexToDelete);
    const updatedDims = (doc.pageDimensions || []).filter((_, idx) => idx !== indexToDelete);

    const synced = syncInternalLinksAndBookmarks(
      { ...doc, elements: shiftedElements },
      newPageIds,
      oldPageIds
    );

    if (onChangeDocument) {
      onChangeDocument({
        ...doc,
        content: JSON.stringify(newPages),
        signatures: updatedSignatures,
        elements: synced.elements,
        bookmarks: synced.bookmarks,
        pageIds: synced.pageIds,
        pageBackgrounds: updatedBgs,
        pageDimensions: updatedDims
      });
    } else if (onUpdateContentAndSignatures) {
      onUpdateContentAndSignatures(JSON.stringify(newPages), updatedSignatures);
    } else {
      handleContentChange(newPages);
      onUpdateSignatures(updatedSignatures);
    }

    const targetIndex = Math.max(0, indexToDelete - 1);
    setActivePageIndexLocal(targetIndex);
    if (onActivePageChange) {
      onActivePageChange(targetIndex);
    }
    
    setPageToDelete(null);
  };

  
  const handleGenerateCover = async () => {
    const quota = await checkQuota('cover');
    if (!quota.allowed) {
       if (onRequestUpgrade) onRequestUpgrade();
       return;
    }
    
    setIsGeneratingCover(true);
    try {
      await incrementUsage('cover');
      const response = await fetch('/api/gemini/generate-cover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ documentContent: doc.content, title: doc.title })
      });
      const data = await response.json();
      if (response.ok && data.imageUrl) {
        setCoverImage(data.imageUrl);

        const coverPageHtml = convertCoverToPageHtml(doc, data.imageUrl, {
          subtitle: coverSubtitle,
          companyName: coverCompanyName,
          date: coverDate,
          type: coverDocType
        });

        let currentPages: string[] = [];
        try {
          const parsed = JSON.parse(doc.content);
          if (Array.isArray(parsed) && parsed.length > 0) {
            currentPages = [...parsed];
          } else {
            currentPages = [doc.content || "<p><br/></p>"];
          }
        } catch (e) {
          currentPages = [doc.content || "<p><br/></p>"];
        }

        if (currentPages.length > 0 && (currentPages[0].includes('data-cover-page="true"') || currentPages[0].includes('cover-page-wrapper') || currentPages[0].includes('light-cover'))) {
          currentPages[0] = coverPageHtml;
        } else {
          currentPages.unshift(coverPageHtml);
        }

        if (onChangeDocument) {
          onChangeDocument({
            ...doc,
            coverSubtitle: coverSubtitle || doc.coverSubtitle,
            coverCompanyName: coverCompanyName || doc.coverCompanyName,
            coverDate: coverDate || doc.coverDate,
            type: coverDocType || doc.type,
            content: JSON.stringify(currentPages),
            coverImage: ""
          });
        }

        setActivePageIndexLocal(0);
        if (onActivePageChange) onActivePageChange(0);
      } else {
        alert("Impossible de générer la couverture : " + (data.error || "Erreur inconnue"));
      }
    } catch (err) {
      console.error("Erreur lors de la génération de la couverture:", err);
    } finally {
      setIsGeneratingCover(false);
    }
  };

  const handleDuplicatePage = (indexToDuplicate: number, e: React.MouseEvent) => {
    e.stopPropagation();
    
    const newPages = [...pages];
    newPages.splice(indexToDuplicate + 1, 0, pages[indexToDuplicate]);
    
    const updatedSignatures = doc.signatures.map(sig => {
      if (sig.pageIndex === indexToDuplicate) {
        return [
          sig,
          {
            ...sig,
            id: "sig-" + Math.random().toString(36).substr(2, 9),
            x: Math.min(90, sig.x + 3),
            y: Math.min(90, sig.y + 3),
            pageIndex: indexToDuplicate + 1
          }
        ];
      } else if (sig.pageIndex > indexToDuplicate) {
        return [{ ...sig, pageIndex: sig.pageIndex + 1 }];
      }
      return [sig];
    }).flat();

    const oldPageIds = ensureDocumentPageIds(doc, pages.length);
    const newPageIds = [...oldPageIds];
    newPageIds.splice(indexToDuplicate + 1, 0, `page_id_dup_${Date.now().toString(36)}`);

    const shiftedElements = (doc.elements || []).flatMap(el => {
      if (el.pageIndex === indexToDuplicate) {
        return [
          el,
          {
            ...el,
            id: `el_${Date.now()}_${Math.random().toString(36).substr(2, 7)}`,
            pageIndex: indexToDuplicate + 1
          }
        ];
      }
      if (el.pageIndex > indexToDuplicate) {
        return [{ ...el, pageIndex: el.pageIndex + 1 }];
      }
      return [el];
    });

    const synced = syncInternalLinksAndBookmarks(
      { ...doc, elements: shiftedElements },
      newPageIds,
      oldPageIds
    );

    const updatedBgs = doc.pageBackgrounds ? [...doc.pageBackgrounds] : [];
    if (updatedBgs.length > indexToDuplicate) {
      updatedBgs.splice(indexToDuplicate + 1, 0, updatedBgs[indexToDuplicate]);
    }

    if (onChangeDocument) {
      onChangeDocument({
        ...doc,
        content: JSON.stringify(newPages),
        signatures: updatedSignatures,
        elements: synced.elements,
        bookmarks: synced.bookmarks,
        pageIds: synced.pageIds,
        ...(updatedBgs.length > 0 ? { pageBackgrounds: updatedBgs } : {})
      });
    } else if (onUpdateContentAndSignatures) {
      onUpdateContentAndSignatures(JSON.stringify(newPages), updatedSignatures);
    } else {
      handleContentChange(newPages);
      onUpdateSignatures(updatedSignatures);
    }

    const newIndex = indexToDuplicate + 1;
    setActivePageIndexLocal(newIndex);
    if (onActivePageChange) {
      onActivePageChange(newIndex);
    }

    setTimeout(() => {
      const wrapper = document.getElementById("document-wrapper");
      if (wrapper) {
        const pagesEls = wrapper.querySelectorAll("[id^='document-page-container-']");
        if (pagesEls && pagesEls[newIndex]) {
          pagesEls[newIndex].scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
        }
      }
    }, 150);
  };


  const handlePageClickForStamping = (e: React.MouseEvent<HTMLDivElement>, pageIndex: number) => {
    // If we have an active stamp image selected, click to stamp it
    if (!activeSignatureId) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = (e.clientX - rect.left) / zoom;
    const clickY = (e.clientY - rect.top) / zoom;

    // Convert to percentage coordinates of standard 800x1122 page
    const xPercent = (clickX / 800) * 100;
    const yPercent = (clickY / 1122) * 100;

    const xVal = Math.min(Math.max(0, xPercent - 8), 85); // center slightly
    const yVal = Math.min(Math.max(0, yPercent - 4), 92);

    // To prevent duplication, check if there's already a signature on the document with the SAME activeSignatureId image
    const existingSigIdx = doc.signatures.findIndex(s => s.image === activeSignatureId);

    if (existingSigIdx !== -1) {
      const updated = [...doc.signatures];
      const targetSig = updated[existingSigIdx];
      updated[existingSigIdx] = {
        ...targetSig,
        pageIndex: pageIndex,
        x: xVal,
        y: yVal
      };
      
      setSelectedSigId(targetSig.id);
      onUpdateSignatures(updated);
      
      if (onClearActiveSignature) {
        onClearActiveSignature();
      }
      return;
    }

    const sigId = `sig_${Date.now()}`;
    const newSig: DocumentSignature = {
      id: sigId,
      name: "Cachet/Signature",
      image: activeSignatureId,
      pageIndex: pageIndex,
      x: xVal,
      y: yVal,
      width: 160,
      height: 80,
      rotation: 0
    };

    setSelectedSigId(sigId);
    onUpdateSignatures([...doc.signatures, newSig]);
    
    if (onClearActiveSignature) {
      onClearActiveSignature();
    }
  };

  // Signatures Dragging Handlers
  const startDrag = (e: React.MouseEvent<any> | React.TouchEvent<any> | any, sig: DocumentSignature) => {
    // Prevent default scrolling on touch devices to make dragging perfectly smooth
    if (e.cancelable) {
      e.preventDefault();
    }
    e.stopPropagation();
    
    setSelectedSigId(sig.id);
    setIsDragging(true);
    
    const pageElement = document.getElementById(`document-page-container-${sig.pageIndex}`);
    if (!pageElement) return;
    
    const rect = pageElement.getBoundingClientRect();
    
    // Support all mobile touch event schemes safely
    const touches = e.touches || (e.nativeEvent && e.nativeEvent.touches) || e.targetTouches || (e.nativeEvent && e.nativeEvent.targetTouches) || e.changedTouches;
    const clientX = (touches && touches[0]) ? touches[0].clientX : e.clientX;
    const clientY = (touches && touches[0]) ? touches[0].clientY : e.clientY;

    // Mouse/touch coords relative to the unscaled page element
    const mouseX = (clientX - rect.left) / zoom;
    const mouseY = (clientY - rect.top) / zoom;
    
    const sigXPx = (sig.x / 100) * 800;
    const sigYPx = (sig.y / 100) * 1122;
    
    // Store coordinates synchronously in the ref
    dragOffsetRef.current = {
      x: mouseX - sigXPx,
      y: mouseY - sigYPx,
    };
  };

  useEffect(() => {
    const handleMove = (clientX: number, clientY: number) => {
      if (!isDragging || !selectedSigId) return;
      
      const sig = doc.signatures.find(s => s.id === selectedSigId);
      if (!sig) return;
      
      const pageElement = document.getElementById(`document-page-container-${sig.pageIndex}`);
      if (!pageElement) return;
      
      const rect = pageElement.getBoundingClientRect();
      
      const mouseX = (clientX - rect.left) / zoom;
      const mouseY = (clientY - rect.top) / zoom;
      
      // Read synchronously from ref
      const newXPx = mouseX - dragOffsetRef.current.x;
      const newYPx = mouseY - dragOffsetRef.current.y;
      
      // Convert back to percentages and clamp within sheet bounds nicely
      const maxValX = 100 - (sig.width / 800) * 100;
      const maxValY = 100 - (sig.height / 1122) * 100;
      const newXPercent = Math.min(Math.max(0, (newXPx / 800) * 100), maxValX > 0 ? maxValX : 92);
      const newYPercent = Math.min(Math.max(0, (newYPx / 1122) * 100), maxValY > 0 ? maxValY : 95);
      
      const domEl =
        document.getElementById(`canvas-signature-${selectedSigId}`) ||
        document.getElementById(`canvas-sig-${selectedSigId}`);
      if (domEl) {
        domEl.style.left = `${newXPercent}%`;
        domEl.style.top = `${newYPercent}%`;
      }
      draggedSigPosRef.current = { id: selectedSigId, x: newXPercent, y: newYPercent };
    };

    const handleMouseMove = (e: MouseEvent) => {
      handleMove(e.clientX, e.clientY);
    };

    const handleTouchMove = (e: TouchEvent) => {
      const touches = e.touches || e.targetTouches || e.changedTouches;
      if (touches && touches.length > 0) {
        if (e.cancelable) {
          e.preventDefault();
        }
        handleMove(touches[0].clientX, touches[0].clientY);
      }
    };

    const handleEnd = () => {
      if (draggedSigPosRef.current) {
        const { id, x, y } = draggedSigPosRef.current;
        const updated = doc.signatures.map(s => {
          if (s.id === id) {
            return { ...s, x, y };
          }
          return s;
        });
        onUpdateSignatures(updated);
        draggedSigPosRef.current = null;
      }
      setIsDragging(false);
    };

    if (isDragging) {
      window.addEventListener("mousemove", handleMouseMove);
      window.addEventListener("mouseup", handleEnd);
      window.addEventListener("touchmove", handleTouchMove, { passive: false });
      window.addEventListener("touchend", handleEnd);
      window.addEventListener("touchcancel", handleEnd);
    }
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleEnd);
      window.removeEventListener("touchmove", handleTouchMove);
      window.removeEventListener("touchend", handleEnd);
      window.removeEventListener("touchcancel", handleEnd);
    };
  }, [isDragging, selectedSigId, doc.signatures, onUpdateSignatures, zoom]);


    // Canva Pro Elements Logic
  const handleAddNewElement = (
    type: "text" | "shape" | "image", 
    content: string, 
    width: number, 
    height: number, 
    fontFamily?: string, 
    fontSize?: number, 
    fontWeight?: string,
    color?: string,
    fontStyle?: string,
    textDecoration?: string,
    customPosPercent?: { x: number; y: number }
  ) => {
    const pageIdx = activePageIndexLocal;
    const defaultXPercent = customPosPercent ? customPosPercent.x : (180 / 800) * 100;
    const defaultYPercent = customPosPercent ? customPosPercent.y : (180 / 1122) * 100;

    const existingElements = doc.elements || [];
    const maxZ = existingElements.reduce((max, e) => Math.max(max, e.zIndex || 20), 20);
    const newZIndex = maxZ + 5;

    const newId = `el_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    let normalizedContent = content;
    if (type === "shape" && typeof normalizedContent === "string" && normalizedContent.includes("<svg")) {
      const hasFillNone = /\bfill=["']none["']/i.test(normalizedContent);
      if (!hasFillNone) {
        normalizedContent = normalizedContent
          .replace(/\bstroke=["'][^"']*["']/gi, 'stroke="none"')
          .replace(/\bstroke-width=["'][^"']*["']/gi, 'stroke-width="0"');
      }
    }

    const newElement: DocumentElement = {
      id: newId,
      type,
      content: normalizedContent,
      pageIndex: pageIdx,
      x: defaultXPercent,
      y: defaultYPercent,
      width,
      height,
      fontFamily: fontFamily || "Inter",
      fontSize: fontSize || 14,
      fontWeight: fontWeight || "normal",
      fontStyle: fontStyle || "normal",
      textDecoration: textDecoration || "none",
      color: color || (type === "shape" ? "#ffffff" : "#1e293b"),
      backgroundColor: "transparent",
      borderColor: "transparent",
      borderWidth: 0,
      borderRadius: 0,
      textAlign: "left",
      zIndex: newZIndex,
      rotation: 0
    };

    const newElements = [...(doc.elements || []), newElement];
    if (onChangeDocument) {
      onChangeDocument({ ...doc, elements: newElements });
    }
    setEditorMode("move");
    setSelectedElementIds([newId]);
  };

  const handleAddNewTextBox = (type: string) => {
    let content = "Double-cliquez pour modifier le texte";
    let fontSize = 14;
    let fontWeight = "normal";
    let fontFamily = "Inter";
    let color = "#1e293b";
    let fontStyle = "normal";
    let textDecoration = "none";
    
    if (type.startsWith("{")) {
      try {
        const premium = JSON.parse(type);
        content = premium.text || "Texte Premium";
        fontSize = premium.fontSize || 28;
        fontWeight = premium.fontWeight || "bold";
        fontFamily = premium.fontFamily || "Inter";
        color = premium.color || "#1e293b";
        fontStyle = premium.fontStyle || "normal";
        textDecoration = premium.textDecoration || "none";
      } catch (e) {
        console.error("Failed to parse premium style addition", e);
      }
    } else if (type === "h1") {
      content = "Nouveau Titre";
      fontSize = 24;
      fontWeight = "bold";
    } else if (type === "h2") {
      content = "Titre de Section / Niveau 2";
      fontSize = 20;
      fontWeight = "bold";
      fontFamily = "Poppins";
    } else if (type === "subtitle") {
      content = "Nouveau Sous-titre";
      fontSize = 18;
      fontWeight = "bold";
    } else if (type === "p") {
      content = "Double-cliquez pour saisir votre paragraphe de texte libre. C'est idéal pour raconter une histoire, décrire un projet ou ajouter des informations détaillées.";
      fontSize = 12;
      fontWeight = "normal";
    } else if (type === "caption") {
      content = "Légende ou petite note explicative.";
      fontSize = 10;
      fontWeight = "normal";
      color = "#64748b";
      fontStyle = "italic";
    } else if (type === "quote") {
      content = "« Le design n'est pas seulement ce à quoi il ressemble et ce qu'on ressent. Le design est la façon dont ça fonctionne. »\n— Steve Jobs";
      fontSize = 14;
      fontWeight = "normal";
      fontFamily = "Lora";
      fontStyle = "italic";
      color = "#0f172a";
    } else if (type === "bullet") {
      content = "• Premier élément clé de votre liste\n• Deuxième argument fort & impactant\n• Troisième point important à retenir";
      fontSize = 12;
      fontWeight = "normal";
    } else if (type === "numbered") {
      content = "1. Première étape du processus\n2. Deuxième consigne essentielle\n3. Conclusion ou action finale";
      fontSize = 12;
      fontWeight = "normal";
    } else if (type === "letterhead") {
      content = "SOCIÉTÉ DUVAL & CIE\n12 Rue de la Paix, 75002 Paris | contact@duval.com";
      fontSize = 11;
      fontWeight = "bold";
      fontFamily = "Montserrat";
      color = "#475569";
    } else if (type === "footer") {
      content = "Document Officiel — Tous droits réservés © 2026";
      fontSize = 8;
      fontWeight = "normal";
      color = "#94a3b8";
    } else if (type === "dropcap") {
      content = "I";
      fontSize = 48;
      fontWeight = "bold";
      fontFamily = "Playfair Display";
      color = "#be185d";
    } else if (type === "annotation") {
      content = "✍️ Annotation / Seuil 80%";
      fontSize = 12;
      fontWeight = "bold";
      color = "#0284c7";
    } else if (type === "badge") {
      content = "⭐ Valeur / Point Clé";
      fontSize = 11;
      fontWeight = "extrabold";
      color = "#be185d";
    }
    
    let width = 450;
    let height = Math.max(80, fontSize * 1.5 + 40);
    if (type === "p") {
      height = 160;
    } else if (type === "quote") {
      height = 160;
    } else if (type === "bullet" || type === "numbered") {
      height = 140;
    } else if (type === "letterhead") {
      height = 100;
    } else if (type === "dropcap") {
      width = 120;
      height = 120;
    } else if (type === "caption") {
      height = 60;
    }
    
    handleAddNewElement("text", content, width, height, fontFamily, fontSize, fontWeight, color, fontStyle, textDecoration);
  };

  const handleAddNewShape = (shapeType: string, svgMarkup: string) => {
    let width = 140;
    let height = 140;
    if (shapeType.startsWith("line-")) {
      width = 240;
      height = 30;
    } else if (shapeType === "geo-rect" || shapeType === "geo-rect-rounded" || shapeType === "flow-process") {
      width = 180;
      height = 115;
    } else if (shapeType === "geo-rect-narrow" || shapeType === "geo-pill" || shapeType === "flow-terminal") {
      width = 190;
      height = 75;
    } else if (shapeType.startsWith("banner-") || shapeType.startsWith("ribbon-")) {
      width = 240;
      height = 65;
    } else if (shapeType.startsWith("form-")) {
      width = shapeType.includes("checkbox") || shapeType.includes("radio") ? 50 : 220;
      height = shapeType.includes("checkbox") || shapeType.includes("radio") ? 50 : 45;
    } else if (shapeType === "geo-whiteout") {
      width = 220;
      height = 40;
    } else if (shapeType.startsWith("stamp-") || shapeType.startsWith("badge-")) {
      width = 180;
      height = 70;
    } else if (shapeType.startsWith("icon-")) {
      width = 64;
      height = 64;
    }
    handleAddNewElement("shape", svgMarkup, width, height);
  };

  const handleAddNewImage = (base64Data: string) => {
    handleAddNewElement("image", base64Data, 200, 200);
  };

  const handleAddNewTable = (type: string, targetPageIdx?: number) => {
    const pageIdx = targetPageIdx !== undefined ? targetPageIdx : activePageIndexLocal;
    
    if (type === "ai-table") {
      setTargetPageIdxForTable(pageIdx);
      setShowAiTableModal(true);
      return;
    }
    
    let tableData = {
      headers: ["A", "B", "C"],
      rows: [
        ["", "", ""],
        ["", "", ""],
        ["", "", ""]
      ],
      colWidths: [120, 120, 120],
      styles: {
        themeColor: "#4f46e5",
        headerBg: "#f1f5f9",
        textColor: "#1e293b",
        borderColor: "#e2e8f0"
      }
    };

    const template = TABLE_TEMPLATES.find(t => t.id === type);
    if (template) {
      tableData = {
        headers: [...template.headers],
        rows: template.rows.map(r => [...r]),
        colWidths: [...template.colWidths],
        styles: { ...template.styles }
      };
    }

    const content = JSON.stringify(tableData);
    const defaultXPercent = (100 / 800) * 100;
    const defaultYPercent = (300 / 1122) * 100;

    const existingElements = doc.elements || [];
    const maxZ = existingElements.reduce((max, e) => Math.max(max, e.zIndex || 20), 20);
    const newZIndex = maxZ + 5;

    const newId = `el_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const newElement: DocumentElement = {
      id: newId,
      type: "table",
      content,
      pageIndex: pageIdx,
      x: defaultXPercent,
      y: defaultYPercent,
      width: tableData.colWidths.reduce((a, b) => a + b, 0) + 10,
      height: (tableData.rows.length + 1) * 36 + 15,
      zIndex: newZIndex,
      rotation: 0
    };

    const newElements = [...(doc.elements || []), newElement];
    if (onChangeDocument) {
      onChangeDocument({ ...doc, elements: newElements });
    }
    setEditorMode("move");
    setSelectedElementIds([newId]);
  };

  const handleCreateTextAtCoords = (pageIndex: number, xPercent: number, yPercent: number, initialText?: string, withWhiteoutBg = false) => {
    const newId = `el_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const newElement: DocumentElement = {
      id: newId,
      type: "text",
      content: initialText || "Nouveau texte...",
      pageIndex,
      x: Math.max(0, Math.min(92, xPercent)),
      y: Math.max(0, Math.min(95, yPercent)),
      width: 240,
      height: 48,
      fontFamily: "Inter",
      fontSize: 14,
      fontWeight: "normal",
      fontStyle: "normal",
      textDecoration: "none",
      color: "#0f172a",
      backgroundColor: withWhiteoutBg ? "#ffffff" : "transparent",
      borderColor: withWhiteoutBg ? "#cbd5e1" : "transparent",
      borderWidth: withWhiteoutBg ? 1 : 0,
      borderRadius: 4,
      textAlign: "left",
      zIndex: 100,
      rotation: 0
    };

    const newElements = [...(doc.elements || []), newElement];
    if (onChangeDocument) {
      onChangeDocument({ ...doc, elements: newElements });
    }
    setEditorMode("move");
    setSelectedElementIds([newId]);
    setEditingTextId(newId);
    setIsEditingText(true);
  };

  const handleCreateWhiteoutAtCoords = (pageIndex: number, xPercent: number, yPercent: number) => {
    const newId = `el_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const newElement: DocumentElement = {
      id: newId,
      type: "shape",
      content: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><rect x="2" y="10" width="96" height="80" rx="4" ry="4" fill="#ffffff" stroke="#94a3b8" stroke-width="1.5" stroke-dasharray="4 3" /></svg>`,
      pageIndex,
      x: Math.max(0, Math.min(85, xPercent)),
      y: Math.max(0, Math.min(95, yPercent)),
      width: 220,
      height: 40,
      backgroundColor: "#ffffff",
      borderColor: "#cbd5e1",
      borderWidth: 1,
      borderRadius: 4,
      zIndex: 90,
      rotation: 0
    };

    const newElements = [...(doc.elements || []), newElement];
    if (onChangeDocument) {
      onChangeDocument({ ...doc, elements: newElements });
    }
    setEditorMode("move");
    setSelectedElementIds([newId]);
  };

  const handleCreateTableAtCoords = (pageIndex: number, xPercent: number, yPercent: number) => {
    const newId = `el_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const tableData = {
      headers: ["Désignation", "Quantité", "Prix Unitaire", "Total"],
      rows: [
        ["Prestation / Article", "1", "10 000 F", "10 000 F"],
        ["Option / Service", "2", "5 000 F", "10 000 F"],
        ["Total Général", "-", "-", "20 000 F"]
      ],
      colWidths: [150, 80, 110, 110],
      styles: {
        themeColor: "#2563eb",
        headerBg: "#eff6ff",
        textColor: "#0f172a",
        borderColor: "#cbd5e1"
      }
    };

    const newElement: DocumentElement = {
      id: newId,
      type: "table",
      content: JSON.stringify(tableData),
      pageIndex,
      x: Math.max(0, Math.min(60, xPercent)),
      y: Math.max(0, Math.min(85, yPercent)),
      width: 450,
      height: 160,
      zIndex: 95,
      rotation: 0
    };

    const newElements = [...(doc.elements || []), newElement];
    if (onChangeDocument) {
      onChangeDocument({ ...doc, elements: newElements });
    }
    setEditorMode("move");
    setSelectedElementIds([newId]);
  };

  const handleCreateStampAtCoords = (pageIndex: number, xPercent: number, yPercent: number, stampText: string, stampColor: string) => {
    const newId = `el_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const svgStamp = `<svg viewBox="0 0 200 70" width="100%" height="100%" style="overflow: visible;">
      <rect x="4" y="4" width="192" height="62" rx="8" ry="8" fill="none" stroke="${stampColor}" stroke-width="4" stroke-dasharray="8 4" />
      <rect x="8" y="8" width="184" height="54" rx="6" ry="6" fill="${stampColor}15" stroke="${stampColor}" stroke-width="1.5" />
      <text x="100" y="44" font-family="'Impact', 'Arial Black', sans-serif" font-size="24" fill="${stampColor}" font-weight="900" text-anchor="middle" letter-spacing="4">${stampText}</text>
    </svg>`;

    const newElement: DocumentElement = {
      id: newId,
      type: "shape",
      content: svgStamp,
      pageIndex,
      x: Math.max(0, Math.min(80, xPercent)),
      y: Math.max(0, Math.min(92, yPercent)),
      width: 190,
      height: 65,
      rotation: -6,
      zIndex: 120
    };

    const newElements = [...(doc.elements || []), newElement];
    if (onChangeDocument) {
      onChangeDocument({ ...doc, elements: newElements });
    }
    setEditorMode("move");
    setSelectedElementIds([newId]);
  };

  const handleCreateSignatureAtCoords = (pageIndex: number, xPercent: number, yPercent: number) => {
    if (activeSignatureId) {
      const sigId = `sig_${Date.now()}`;
      const newSig: DocumentSignature = {
        id: sigId,
        name: "Signature",
        image: activeSignatureId,
        pageIndex,
        x: Math.max(0, Math.min(80, xPercent)),
        y: Math.max(0, Math.min(92, yPercent)),
        width: 160,
        height: 80,
        rotation: 0
      };
      setSelectedSigId(sigId);
      onUpdateSignatures([...doc.signatures, newSig]);
      if (onClearActiveSignature) onClearActiveSignature();
      return;
    }

    const newId = `el_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const todayStr = new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const newElement: DocumentElement = {
      id: newId,
      type: "text",
      content: `Lu et approuvé\nLe ${todayStr}`,
      pageIndex,
      x: Math.max(0, Math.min(80, xPercent)),
      y: Math.max(0, Math.min(92, yPercent)),
      width: 220,
      height: 64,
      fontFamily: "Caveat",
      fontSize: 20,
      fontWeight: "bold",
      fontStyle: "normal",
      textDecoration: "none",
      color: "#1e3a8a",
      backgroundColor: "transparent",
      borderColor: "transparent",
      borderWidth: 0,
      borderRadius: 4,
      textAlign: "left",
      zIndex: 110,
      rotation: 0
    };
    const newElements = [...(doc.elements || []), newElement];
    if (onChangeDocument) {
      onChangeDocument({ ...doc, elements: newElements });
    }
    setEditorMode("move");
    setSelectedElementIds([newId]);
  };

  const eraseRectFromPageBackground = async (
    pageIndex: number,
    rectXPx: number,
    rectYPx: number,
    rectWPx: number,
    rectHPx: number,
    pageW: number,
    pageH: number,
    parentFrameBox?: { x: number; y: number; width: number; height: number }
  ): Promise<string[] | null> => {
    const currentBg = doc.pageBackgrounds?.[pageIndex];
    if (!currentBg) return null;

    try {
      const bgImg = new Image();
      if (!currentBg.startsWith('data:') && !currentBg.startsWith('blob:')) {
        bgImg.crossOrigin = "anonymous";
      }
      await new Promise<void>((resolve) => {
        bgImg.onload = () => resolve();
        bgImg.onerror = () => resolve();
        bgImg.src = currentBg;
      });

      if (!bgImg.naturalWidth || !bgImg.naturalHeight) return null;

      const offCanvas = document.createElement("canvas");
      offCanvas.width = bgImg.naturalWidth;
      offCanvas.height = bgImg.naturalHeight;
      const ctx = offCanvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return null;

      ctx.drawImage(bgImg, 0, 0);

      const scaleX = offCanvas.width / pageW;
      const scaleY = offCanvas.height / pageH;

      // Generous padding so ascenders, descenders, serifs & anti-aliasing halos are 100% covered
      const padX = 5;
      const padY = 4;
      let eraseX = Math.max(0, Math.floor((rectXPx - padX) * scaleX));
      let eraseY = Math.max(0, Math.floor((rectYPx - padY) * scaleY));
      let eraseRight = Math.min(offCanvas.width, Math.ceil((rectXPx + rectWPx + padX) * scaleX));
      let eraseBottom = Math.min(offCanvas.height, Math.ceil((rectYPx + rectHPx + padY) * scaleY));

      // If this text is inside a known rectangular frame (e.g. "ACTE DE NAISSANCE"),
      // clamp the erase box strictly inside the frame's 4 borders so the frame is NEVER touched!
      if (parentFrameBox) {
        const marginX = Math.max(3, Math.ceil(3.5 * scaleX));
        const marginY = Math.max(3, Math.ceil(3.5 * scaleY));
        const innerLeft = Math.floor(parentFrameBox.x * scaleX) + marginX;
        const innerTop = Math.floor(parentFrameBox.y * scaleY) + marginY;
        const innerRight = Math.ceil((parentFrameBox.x + parentFrameBox.width) * scaleX) - marginX;
        const innerBottom = Math.ceil((parentFrameBox.y + parentFrameBox.height) * scaleY) - marginY;
        if (innerRight > innerLeft && innerBottom > innerTop) {
          eraseX = Math.max(eraseX, innerLeft);
          eraseY = Math.max(eraseY, innerTop);
          eraseRight = Math.min(eraseRight, innerRight);
          eraseBottom = Math.min(eraseBottom, innerBottom);
        }
      }

      const eraseW = Math.max(1, eraseRight - eraseX);
      const eraseH = Math.max(1, eraseBottom - eraseY);

      const probeX = Math.max(10, Math.ceil(14 * scaleX));
      const probeY = Math.max(10, Math.ceil(14 * scaleY));
      const outerX = Math.max(0, eraseX - probeX);
      const outerY = Math.max(0, eraseY - probeY);
      const outerRight = Math.min(offCanvas.width, eraseRight + probeX);
      const outerBottom = Math.min(offCanvas.height, eraseBottom + probeY);
      const outerW = Math.max(1, outerRight - outerX);
      const outerH = Math.max(1, outerBottom - outerY);

      let fillR = 255, fillG = 255, fillB = 255;
      try {
        const outerPatch = ctx.getImageData(outerX, outerY, outerW, outerH);
        const oData = outerPatch.data;
        const offX = eraseX - outerX;
        const offY = eraseY - outerY;

        // 1. Sample clean paper color from the brightest low-saturation pixels around the perimeter
        const bgCandidates: Array<{ r: number; g: number; b: number; score: number }> = [];
        for (let oy = 0; oy < outerH; oy += 2) {
          for (let ox = 0; ox < outerW; ox += 2) {
            const insideInnerCore =
              ox > offX + 2 && ox < offX + eraseW - 3 && oy > offY + 2 && oy < offY + eraseH - 3;
            if (!insideInnerCore) {
              const idx = (oy * outerW + ox) * 4;
              const r = oData[idx], g = oData[idx + 1], b = oData[idx + 2];
              const lum = 0.299 * r + 0.587 * g + 0.114 * b;
              const sat = Math.max(r, g, b) - Math.min(r, g, b);
              bgCandidates.push({ r, g, b, score: lum - sat * 0.8 });
            }
          }
        }
        if (bgCandidates.length > 0) {
          bgCandidates.sort((a, b) => b.score - a.score);
          const topCount = Math.max(1, Math.floor(bgCandidates.length * 0.35));
          let sr = 0, sg = 0, sb = 0;
          for (let i = 0; i < topCount; i++) {
            sr += bgCandidates[i].r;
            sg += bgCandidates[i].g;
            sb += bgCandidates[i].b;
          }
          fillR = Math.round(sr / topCount);
          fillG = Math.round(sg / topCount);
          fillB = Math.round(sb / topCount);
        }

        const isInkAt = (ox: number, oy: number): boolean => {
          if (ox < 0 || ox >= outerW || oy < 0 || oy >= outerH) return false;
          const idx = (oy * outerW + ox) * 4;
          const r = oData[idx], g = oData[idx + 1], b = oData[idx + 2];
          const diff = Math.abs(r - fillR) + Math.abs(g - fillG) + Math.abs(b - fillB);
          const sat = Math.max(r, g, b) - Math.min(r, g, b);
          return diff > 36 || sat > 26;
        };

        const maxLineVThick = Math.max(5, Math.ceil(4.5 * scaleY));
        const maxLineHThick = Math.max(5, Math.ceil(4.5 * scaleX));

        const getVertStrokeThick = (ox: number, oy: number): number => {
          let t = 1;
          for (let d = 1; d <= maxLineVThick + 2; d++) {
            if (isInkAt(ox, oy - d)) t++;
            else break;
          }
          for (let d = 1; d <= maxLineVThick + 2; d++) {
            if (isInkAt(ox, oy + d)) t++;
            else break;
          }
          return t;
        };

        const getHorizStrokeThick = (ox: number, oy: number): number => {
          let t = 1;
          for (let d = 1; d <= maxLineHThick + 2; d++) {
            if (isInkAt(ox - d, oy)) t++;
            else break;
          }
          for (let d = 1; d <= maxLineHThick + 2; d++) {
            if (isInkAt(ox + d, oy)) t++;
            else break;
          }
          return t;
        };

        // 2. Detect true horizontal table/frame ruling lines:
        // A row is a table/frame border ONLY if it is a thin horizontal stroke (<= maxLineVThick)
        // that continues outside [eraseX..eraseRight] to the left or right (or spans >= 86% on the outer 3px top/bottom margin).
        // Text glyphs (even bold capitals or orange/blue text) never continue outside the box as a thin ruling line!
        const protectedRows = new Uint8Array(eraseH);
        for (let py = 0; py < eraseH; py++) {
          const oy = offY + py;
          let rowInk = 0;
          let thinInk = 0;
          let curRun = 0;
          let maxRun = 0;
          for (let px = 0; px < eraseW; px++) {
            const ox = offX + px;
            if (isInkAt(ox, oy)) {
              rowInk++;
              curRun++;
              if (curRun > maxRun) maxRun = curRun;
              if (getVertStrokeThick(ox, oy) <= maxLineVThick) thinInk++;
            } else {
              curRun = 0;
            }
          }

          let leftOutHits = 0;
          const leftSpan = Math.max(0, offX - 2);
          for (let ox = 0; ox < offX - 2; ox++) {
            if (
              (isInkAt(ox, oy) && getVertStrokeThick(ox, oy) <= maxLineVThick) ||
              (isInkAt(ox, oy - 1) && getVertStrokeThick(ox, oy - 1) <= maxLineVThick) ||
              (isInkAt(ox, oy + 1) && getVertStrokeThick(ox, oy + 1) <= maxLineVThick)
            ) {
              leftOutHits++;
            }
          }

          let rightOutHits = 0;
          const rightStart = offX + eraseW + 2;
          const rightSpan = Math.max(0, outerW - rightStart);
          for (let ox = rightStart; ox < outerW; ox++) {
            if (
              (isInkAt(ox, oy) && getVertStrokeThick(ox, oy) <= maxLineVThick) ||
              (isInkAt(ox, oy - 1) && getVertStrokeThick(ox, oy - 1) <= maxLineVThick) ||
              (isInkAt(ox, oy + 1) && getVertStrokeThick(ox, oy + 1) <= maxLineVThick)
            ) {
              rightOutHits++;
            }
          }

          const continuesLeft = leftSpan >= 4 && leftOutHits >= leftSpan * 0.55;
          const continuesRight = rightSpan >= 4 && rightOutHits >= rightSpan * 0.55;
          const isThinHorizStroke = rowInk > 0 && thinInk >= rowInk * 0.65;
          const isOuterEdgeBorder =
            (py <= Math.ceil(3 * scaleY) || py >= eraseH - Math.ceil(3 * scaleY) - 1) &&
            maxRun >= eraseW * 0.85 &&
            isThinHorizStroke;

          if (((continuesLeft || continuesRight) && isThinHorizStroke && rowInk >= eraseW * 0.25) || isOuterEdgeBorder) {
            protectedRows[py] = 1;
            if (py > 0) protectedRows[py - 1] = 1;
            if (py + 1 < eraseH) protectedRows[py + 1] = 1;
          }
        }

        // 3. Detect true vertical table/form ruling lines:
        // A column is a vertical table/column line ONLY if it is a thin vertical stroke (<= maxLineHThick)
        // that continues outside [eraseY..eraseBottom] above or below (or spans >= 88% on the outer 3px left/right margin).
        const protectedCols = new Uint8Array(eraseW);
        for (let px = 0; px < eraseW; px++) {
          const ox = offX + px;
          let colInk = 0;
          let thinInk = 0;
          for (let py = 0; py < eraseH; py++) {
            const oy = offY + py;
            if (isInkAt(ox, oy)) {
              colInk++;
              if (getHorizStrokeThick(ox, oy) <= maxLineHThick) thinInk++;
            }
          }

          let topOutHits = 0;
          const topSpan = Math.max(0, offY - 2);
          for (let oy = 0; oy < offY - 2; oy++) {
            if (
              (isInkAt(ox, oy) && getHorizStrokeThick(ox, oy) <= maxLineHThick) ||
              (isInkAt(ox - 1, oy) && getHorizStrokeThick(ox - 1, oy) <= maxLineHThick) ||
              (isInkAt(ox + 1, oy) && getHorizStrokeThick(ox + 1, oy) <= maxLineHThick)
            ) {
              topOutHits++;
            }
          }

          let botOutHits = 0;
          const botStart = offY + eraseH + 2;
          const botSpan = Math.max(0, outerH - botStart);
          for (let oy = botStart; oy < outerH; oy++) {
            if (
              (isInkAt(ox, oy) && getHorizStrokeThick(ox, oy) <= maxLineHThick) ||
              (isInkAt(ox - 1, oy) && getHorizStrokeThick(ox - 1, oy) <= maxLineHThick) ||
              (isInkAt(ox + 1, oy) && getHorizStrokeThick(ox + 1, oy) <= maxLineHThick)
            ) {
              botOutHits++;
            }
          }

          const continuesAbove = topSpan >= 4 && topOutHits >= topSpan * 0.55;
          const continuesBelow = botSpan >= 4 && botOutHits >= botSpan * 0.55;
          const isThinVertStroke = colInk > 0 && thinInk >= colInk * 0.65;
          const isOuterEdgeVertBorder =
            (px <= Math.ceil(3 * scaleX) || px >= eraseW - Math.ceil(3 * scaleX) - 1) &&
            colInk >= eraseH * 0.88 &&
            isThinVertStroke;

          if (((continuesAbove || continuesBelow) && isThinVertStroke && colInk >= eraseH * 0.25) || isOuterEdgeVertBorder) {
            protectedCols[px] = 1;
            if (px > 0) protectedCols[px - 1] = 1;
            if (px + 1 < eraseW) protectedCols[px + 1] = 1;
          }
        }

        // 4. Erase 100% of text pixels inside [eraseX..eraseRight, eraseY..eraseBottom] while keeping table/frame lines intact
        for (let py = 0; py < eraseH; py++) {
          if (protectedRows[py]) continue;
          const oy = offY + py;
          for (let px = 0; px < eraseW; px++) {
            if (protectedCols[px]) continue;
            const ox = offX + px;
            const idx = (oy * outerW + ox) * 4;
            oData[idx] = fillR;
            oData[idx + 1] = fillG;
            oData[idx + 2] = fillB;
            oData[idx + 3] = 255;
          }
        }
        ctx.putImageData(outerPatch, outerX, outerY);
      } catch (e) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(eraseX, eraseY, eraseW, eraseH);
      }

      const newBg = offCanvas.toDataURL("image/jpeg", 0.96);
      const updatedBgs = [...(doc.pageBackgrounds || [])];
      updatedBgs[pageIndex] = newBg;
      return updatedBgs;
    } catch (e) {
      console.warn("Could not erase rect from background", e);
      return null;
    }
  };

  const handlePageCanvasClick = async (e: React.MouseEvent<HTMLDivElement>, pageIndex: number, pageW: number, pageH: number) => {
    const target = e.target as HTMLElement;
    if (target.closest("[data-block-id]") || target.closest("[data-sig-id]")) {
      return;
    }

    if (activeSignatureId) {
      e.stopPropagation();
      handlePageClickForStamping(e, pageIndex);
      return;
    }

    // If a text element was currently being edited, clicking outside simply commits and exits text editing
    if (editingTextId !== null) {
      setEditingTextId(null);
      setIsEditingText(false);
      setSelectedElementIds([]);
      setSelectedSigId(null);
      setStampPickerOpen(null);
      return;
    }

    // If this page has a PDF background image, check if the user clicked on a frame contour, text, or image region in the PDF
    const pageBg = doc.pageBackgrounds?.[pageIndex];
    const hasPdfBg = Boolean(pageBg && pageBg !== '#ffffff' && (pageBg.startsWith('data:') || pageBg.startsWith('http') || pageBg.startsWith('blob:')));
    if (hasPdfBg && pageBg && !isPreviewMode && !isExporting && !userForcedWordMode) {
      const rect = e.currentTarget.getBoundingClientRect();
      const clickX = (e.clientX - rect.left) / zoom;
      const clickY = (e.clientY - rect.top) / zoom;

      let txtLayer = doc.pageTextLayers?.[pageIndex] || [];
      let imgLayer = doc.pageImageLayers?.[pageIndex] || [];

      if (txtLayer.length === 0 && imgLayer.length === 0) {
        const detected = await detectRegionsFromPageDataUrl(pageBg, pageW, pageH, pageIndex);
        txtLayer = detected.textRegions;
        imgLayer = detected.imageRegions;
      }

      // 1. Check if click is on the contour of a hollow rectangular frame (kind === 'frame')
      const matchedFrame = imgLayer.find((img) => {
        if (img.kind !== "frame") return false;
        const onHoriz =
          clickX >= img.x - 6 &&
          clickX <= img.x + img.width + 6 &&
          (Math.abs(clickY - img.y) <= 7 || Math.abs(clickY - (img.y + img.height)) <= 7);
        const onVert =
          clickY >= img.y - 6 &&
          clickY <= img.y + img.height + 6 &&
          (Math.abs(clickX - img.x) <= 7 || Math.abs(clickX - (img.x + img.width)) <= 7);
        return onHoriz || onVert;
      });
      if (matchedFrame) {
        await handleDirectPdfImageClick(matchedFrame, pageIndex);
        return;
      }

      // 2. Check if click hits a text region (prioritized inside frames!)
      const hitMargin = 8;
      const matchedTxt = txtLayer.find(
        t =>
          clickX >= t.x - hitMargin &&
          clickX <= t.x + t.width + hitMargin &&
          clickY >= t.y - hitMargin &&
          clickY <= t.y + t.height + hitMargin
      );
      if (matchedTxt) {
        await handleDirectPdfTextEdit(matchedTxt, pageIndex);
        return;
      }

      // 3. Check if click hits a standalone image or decorative band (kind !== 'frame')
      const matchedImg = imgLayer.find(
        img =>
          img.kind !== "frame" &&
          clickX >= img.x - hitMargin &&
          clickX <= img.x + img.width + hitMargin &&
          clickY >= img.y - hitMargin &&
          clickY <= img.y + img.height + hitMargin
      );
      if (matchedImg) {
        await handleDirectPdfImageClick(matchedImg, pageIndex);
        return;
      }

      // 4. On-demand fallback detection directly under (clickX, clickY) for any unindexed phrase/graphic
      const dynamicMatch = await detectElementAtPointOnBackground(pageBg, clickX, clickY, pageW, pageH, pageIndex);
      if (dynamicMatch?.textItem) {
        await handleDirectPdfTextEdit(dynamicMatch.textItem, pageIndex);
        return;
      }
      if (dynamicMatch?.imageItem) {
        await handleDirectPdfImageClick(dynamicMatch.imageItem, pageIndex);
        return;
      }
    }

    // Direct, minimal, and clean: clicking on empty space deselects elements and dismisses popovers
    setSelectedElementIds([]);
    setSelectedSigId(null);
    setEditingTextId(null);
    setStampPickerOpen(null);
  };

  const handlePageCanvasDoubleClick = (e: React.MouseEvent<HTMLDivElement>, pageIndex: number, pageW: number, pageH: number) => {
    const target = e.target as HTMLElement;
    if (target.closest("[data-block-id]") || target.closest("[data-sig-id]")) {
      return;
    }
    if (editingTextId !== null) {
      setEditingTextId(null);
      setIsEditingText(false);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = (e.clientX - rect.left) / zoom;
    const clickY = (e.clientY - rect.top) / zoom;
    const xPercent = Math.max(0, Math.min(95, (clickX / pageW) * 100));
    const yPercent = Math.max(0, Math.min(95, (clickY / pageH) * 100));

    e.stopPropagation();
    handleCreateTextAtCoords(pageIndex, xPercent, yPercent);
  };

  const handleDirectPdfTextEdit = async (tItem: any, pageIndex: number) => {
    // If the user is clicking away from an active text edit, just close editing and never create a duplicate
    if (editingTextId !== null) {
      setEditingTextId(null);
      setIsEditingText(false);
      return;
    }

    const pDim = doc.pageDimensions?.[pageIndex] || { width: 800, height: 1122 };
    const pageW = pDim.width || 800;
    const pageH = pDim.height || 1122;

    const xPercent = Math.max(0, Math.min(95, (tItem.x / pageW) * 100));
    const yPercent = Math.max(0, Math.min(95, (tItem.y / pageH) * 100));

    // Check if an interactive text element already exists at or overlapping this position on this page
    const tCenterX = tItem.x + tItem.width / 2;
    const tCenterY = tItem.y + tItem.height / 2;
    const existingMatch = (doc.elements || []).find((el) => {
      if (el.pageIndex !== pageIndex || el.type !== "text") return false;
      const elXPx = ((el.x || 0) / 100) * pageW;
      const elYPx = ((el.y || 0) / 100) * pageH;
      const elW = el.width || 60;
      const elH = el.height || 20;
      const insideCurrent =
        tCenterX >= elXPx - 6 &&
        tCenterX <= elXPx + elW + 6 &&
        tCenterY >= elYPx - 6 &&
        tCenterY <= elYPx + elH + 6;
      const orig = el.originalBox;
      const insideOriginal = orig
        ? tCenterX >= orig.x - 6 &&
          tCenterX <= orig.x + orig.width + 6 &&
          tCenterY >= orig.y - 6 &&
          tCenterY <= orig.y + orig.height + 6
        : false;
      return (
        insideCurrent ||
        insideOriginal ||
        (Math.abs((el.x || 0) - xPercent) < 3.5 && Math.abs((el.y || 0) - yPercent) < 2.5)
      );
    });
    if (existingMatch) {
      const cleanedLayers = [...(doc.pageTextLayers || [])];
      if (cleanedLayers[pageIndex]) {
        cleanedLayers[pageIndex] = cleanedLayers[pageIndex].filter((i) => i.id !== tItem.id);
        if (onChangeDocument) {
          onChangeDocument({ ...doc, pageTextLayers: cleanedLayers });
        }
      }
      setSelectedElementIds([existingMatch.id]);
      setShowResizeHandles(true);
      setEditingTextId(null);
      setIsEditingText(false);
      setEditorMode("move");
      return;
    }

    const newId = `el_pdf_${Date.now()}_${Math.random().toString(36).substr(2, 7)}`;

    // Sample ink color, stem boldness, and text content from the current page background before erasing
    let sampledTextColor = tItem.color || "#0f172a";
    let sampledBoldVisual = false;
    let recognizedText = tItem.text || "";

    const currentBg = doc.pageBackgrounds?.[pageIndex];
    if (currentBg) {
      try {
        const bgImg = new Image();
        if (!currentBg.startsWith('data:') && !currentBg.startsWith('blob:')) {
          bgImg.crossOrigin = "anonymous";
        }
        await new Promise<void>((resolve) => {
          bgImg.onload = () => resolve();
          bgImg.onerror = () => resolve();
          bgImg.src = currentBg;
        });
        if (bgImg.naturalWidth > 0 && bgImg.naturalHeight > 0) {
          const scaleX = bgImg.naturalWidth / pageW;
          const scaleY = bgImg.naturalHeight / pageH;

          // Clamp crop inside parentFrameBox if present so OCR and color sampling never read the frame border!
          let cropX = tItem.x;
          let cropY = tItem.y;
          let cropW = tItem.width;
          let cropH = tItem.height;
          if (tItem.parentFrameBox) {
            const fb = tItem.parentFrameBox;
            const x1 = Math.max(cropX, fb.x + 4);
            const y1 = Math.max(cropY, fb.y + 4);
            const x2 = Math.min(cropX + cropW, fb.x + fb.width - 4);
            const y2 = Math.min(cropY + cropH, fb.y + fb.height - 4);
            if (x2 > x1 + 6 && y2 > y1 + 6) {
              cropX = x1;
              cropY = y1;
              cropW = x2 - x1;
              cropH = y2 - y1;
            }
          }

          const sx = Math.max(0, Math.floor(cropX * scaleX));
          const sy = Math.max(0, Math.floor(cropY * scaleY));
          const sw = Math.min(bgImg.naturalWidth - sx, Math.max(1, Math.ceil(cropW * scaleX)));
          const sh = Math.min(bgImg.naturalHeight - sy, Math.max(1, Math.ceil(cropH * scaleY)));

          const cropCanvas = document.createElement("canvas");
          cropCanvas.width = sw;
          cropCanvas.height = sh;
          const cropCtx = cropCanvas.getContext("2d", { willReadFrequently: true });
          if (cropCtx) {
            cropCtx.drawImage(bgImg, sx, sy, sw, sh, 0, 0, sw, sh);
            const imgData = cropCtx.getImageData(0, 0, sw, sh).data;

            // Chromatic-aware foreground ink sampling (preserves blue/orange/red/green/brown text accurately)
            const chromaticInk: Array<{ r: number; g: number; b: number; sat: number }> = [];
            const darkInk: Array<{ r: number; g: number; b: number; lum: number }> = [];
            let inkCount = 0;

            for (let i = 0; i < imgData.length; i += 4) {
              const r = imgData[i], g = imgData[i + 1], b = imgData[i + 2];
              const lum = 0.299 * r + 0.587 * g + 0.114 * b;
              const sat = Math.max(r, g, b) - Math.min(r, g, b);
              if (lum < 215 || sat >= 28) {
                inkCount++;
                if (sat >= 24 && lum < 230) {
                  chromaticInk.push({ r, g, b, sat });
                } else if (lum < 195) {
                  darkInk.push({ r, g, b, lum });
                }
              }
            }

            if (chromaticInk.length >= Math.max(3, Math.floor(inkCount * 0.15))) {
              chromaticInk.sort((a, b) => b.sat - a.sat);
              const topN = Math.max(1, Math.floor(chromaticInk.length * 0.45));
              let sr = 0, sg = 0, sb = 0;
              for (let i = 0; i < topN; i++) {
                sr += chromaticInk[i].r;
                sg += chromaticInk[i].g;
                sb += chromaticInk[i].b;
              }
              const r = Math.round(sr / topN);
              const g = Math.round(sg / topN);
              const b = Math.round(sb / topN);
              sampledTextColor = `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
            } else if (darkInk.length > 0) {
              darkInk.sort((a, b) => a.lum - b.lum);
              const topN = Math.max(1, Math.floor(darkInk.length * 0.35));
              let sr = 0, sg = 0, sb = 0;
              for (let i = 0; i < topN; i++) {
                sr += darkInk[i].r;
                sg += darkInk[i].g;
                sb += darkInk[i].b;
              }
              const r = Math.round(sr / topN);
              const g = Math.round(sg / topN);
              const b = Math.round(sb / topN);
              sampledTextColor = `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
            }

            // Measure horizontal stem run length on middle rows to detect bold weight visually
            let totalRuns = 0;
            let thickRuns = 0;
            const yStart = Math.floor(sh * 0.25);
            const yEnd = Math.max(yStart + 1, Math.ceil(sh * 0.75));
            for (let py = yStart; py < yEnd; py++) {
              let run = 0;
              for (let px = 0; px < sw; px++) {
                const idx = (py * sw + px) * 4;
                const lum = 0.299 * imgData[idx] + 0.587 * imgData[idx + 1] + 0.114 * imgData[idx + 2];
                if (lum < 195) {
                  run++;
                } else if (run > 0) {
                  totalRuns++;
                  if (run >= Math.max(3, Math.round(scaleX * 1.65))) thickRuns++;
                  run = 0;
                }
              }
            }
            const inkDensity = inkCount / Math.max(1, sw * sh);
            sampledBoldVisual = (totalRuns >= 3 && thickRuns / totalRuns >= 0.42 && inkDensity >= 0.18) || inkDensity >= 0.31;

            // If this is a scanned text region with no text yet, run OCR on an upscaled, padded crop
            if (!recognizedText.trim()) {
              try {
                const ocrCanvas = document.createElement("canvas");
                const pad = 16;
                ocrCanvas.width = sw * 2 + pad * 2;
                ocrCanvas.height = sh * 2 + pad * 2;
                const ocrCtx = ocrCanvas.getContext("2d");
                if (ocrCtx) {
                  ocrCtx.fillStyle = "#ffffff";
                  ocrCtx.fillRect(0, 0, ocrCanvas.width, ocrCanvas.height);
                  ocrCtx.drawImage(cropCanvas, 0, 0, sw, sh, pad, pad, sw * 2, sh * 2);
                }
                const Tesseract = await import("tesseract.js");
                const recognizeFn = Tesseract.recognize || (Tesseract as any).default?.recognize;
                if (recognizeFn) {
                  const res = await recognizeFn((ocrCtx ? ocrCanvas : cropCanvas).toDataURL("image/png"), "fra+eng");
                  if (res?.data?.text?.trim()) {
                    recognizedText = res.data.text
                      .trim()
                      .replace(/^[\[\]"'|_—\-]+|[\[\]"'|_—\-]+$/g, "")
                      .trim();
                  }
                }
              } catch (ocrErr) {
                // Fallback to manual entry if offline
              }
            }
          }
        }
      } catch (err) {}
    }

    // Merge any adjacent items in the same column/cell to guarantee full paragraph & table cell selection
    const existingLayer = doc.pageTextLayers?.[pageIndex] || [];
    const contiguousItems = existingLayer.filter((other) => {
      if (other.id === tItem.id) return false;
      const vertGap = other.y > tItem.y ? other.y - (tItem.y + tItem.height) : tItem.y - (other.y + other.height);
      const horizOverlap = Math.min(other.x + other.width, tItem.x + tItem.width) - Math.max(other.x, tItem.x);
      const inSameColumn = horizOverlap > Math.min(other.width, tItem.width) * 0.4;
      return vertGap >= -4 && vertGap <= Math.max(22, Math.max(tItem.fontSize, other.fontSize) * 1.7) && inSameColumn;
    });

    const allBlockItems = [tItem, ...contiguousItems].sort((a, b) => a.y - b.y);
    const eraseMinX = Math.min(...allBlockItems.map(i => i.x));
    const eraseMinY = Math.min(...allBlockItems.map(i => i.y));
    const eraseMaxR = Math.max(...allBlockItems.map(i => i.x + i.width));
    const eraseMaxB = Math.max(...allBlockItems.map(i => i.y + i.height));
    const eraseW = Math.max(eraseMaxR - eraseMinX, tItem.width);
    const eraseH = Math.max(eraseMaxB - eraseMinY, tItem.height);

    const fullBlockText = allBlockItems.map(i => i.text).join('\n');
    const fullBlockRuns = allBlockItems.flatMap(i => i.textRuns || []);
    const blockIds = new Set(allBlockItems.map(i => i.id));

    // 1. Non-destructively erase the full text block glyphs from the background image
    const updatedBackgrounds = await eraseRectFromPageBackground(
      pageIndex,
      eraseMinX,
      eraseMinY,
      eraseW,
      eraseH,
      pageW,
      pageH,
      tItem.parentFrameBox
    );

    // 2. Remove all block text items from the detection layer of this page
    const updatedTextLayers = [...(doc.pageTextLayers || [])];
    if (updatedTextLayers[pageIndex]) {
      updatedTextLayers[pageIndex] = updatedTextLayers[pageIndex].filter((i) => {
        if (blockIds.has(i.id)) return false;
        const icx = i.x + i.width / 2;
        const icy = i.y + i.height / 2;
        const insideErased =
          icx >= eraseMinX - 3 &&
          icx <= eraseMinX + eraseW + 3 &&
          icy >= eraseMinY - 3 &&
          icy <= eraseMinY + eraseH + 3;
        return !insideErased;
      });
    }

    // 3. Create the direct interactive text element in place, preserving multi-color runs & typography
    const effectiveColor = (tItem.color && tItem.color !== 'transparent' && tItem.color !== '#000000' && tItem.color !== '#0f172a')
      ? tItem.color
      : (sampledTextColor || tItem.color || "#0f172a");

    const effectiveFontWeight = tItem.fontWeight === "bold" ? "bold" : "normal";
    const effectiveFontStyle = tItem.fontStyle === "italic" ? "italic" : "normal";
    const effectiveFontSize = tItem.fontSize || 14;
    const rawFontFam = (tItem.fontFamily || "").trim();
    const effectiveFontFamily =
      rawFontFam && !rawFontFam.includes("+") && !/^(g_d\d+_f\d+|f\d+|internal|pdf)/i.test(rawFontFam)
        ? rawFontFam
        : "Inter";

    const blockXPercent = Number(((eraseMinX / pageW) * 100).toFixed(2));
    const blockYPercent = Number(((eraseMinY / pageH) * 100).toFixed(2));
    const minCalculatedW = Math.max(eraseW + Math.max(12, Math.round(effectiveFontSize * 0.75)), 48);
    const minCalculatedH = Math.max(eraseH + 2, Math.round(effectiveFontSize * 1.22));

    const finalElementText = (allBlockItems.length > 1 ? fullBlockText : (recognizedText || tItem.text));

    const newElement: DocumentElement = {
      id: newId,
      type: "text",
      elementKind: "text",
      content: finalElementText,
      textRuns: fullBlockRuns.length > 0 ? fullBlockRuns : tItem.textRuns,
      pageIndex,
      x: blockXPercent,
      y: blockYPercent,
      width: minCalculatedW,
      height: minCalculatedH,
      fontFamily: effectiveFontFamily,
      fontSize: effectiveFontSize,
      fontWeight: effectiveFontWeight,
      fontStyle: effectiveFontStyle,
      textDecoration: tItem.textDecoration || "none",
      color: effectiveColor,
      backgroundColor: "transparent",
      borderColor: "transparent",
      borderWidth: 0,
      borderRadius: 0,
      textAlign: tItem.textAlign || (tItem.parentFrameBox ? "center" : "left"),
      letterSpacing: tItem.letterSpacing,
      lineHeight: tItem.lineHeight || 1.22,
      zIndex: 100,
      rotation: 0,
      originalText: finalElementText,
      isImportedPdfElement: true,
      erasedFromBackground: true,
      originalBox: { x: eraseMinX, y: eraseMinY, width: eraseW, height: eraseH },
      sourceType: tItem.confidence === "exact_native" ? "pdf_native" : "pdf_ocr",
      groupId: tItem.groupId,
      parentFrameBox: tItem.parentFrameBox
    };

    const newElements = [...(doc.elements || []), newElement];
    const newDoc: SmartDocument = {
      ...doc,
      elements: newElements,
      pageBackgrounds: updatedBackgrounds || doc.pageBackgrounds,
      pageTextLayers: updatedTextLayers,
      ...(pageIndex === 0 && updatedBackgrounds ? {
        styleSettings: {
          ...doc.styleSettings,
          visualBackgroundImage: updatedBackgrounds[0]
        }
      } : {})
    };

    if (onChangeDocument) {
      onChangeDocument(newDoc);
    }

    // Select the block and show resize handles immediately on first click without deforming layout;
    // clicking the selected block again (or double-clicking) activates cursor text editing.
    setSelectedElementIds([newId]);
    setShowResizeHandles(true);
    setEditingTextId(null);
    setIsEditingText(false);
    setEditorMode("move");
  };

  const handleDirectPdfImageClick = async (imgItem: any, pageIndex: number) => {
    const pDim = doc.pageDimensions?.[pageIndex] || { width: 800, height: 1122 };
    const pageW = pDim.width || 800;
    const pageH = pDim.height || 1122;

    const currentBg = doc.pageBackgrounds?.[pageIndex];
    if (!currentBg) return;

    try {
      const bgImg = new Image();
      if (!currentBg.startsWith('data:') && !currentBg.startsWith('blob:')) {
        bgImg.crossOrigin = "anonymous";
      }
      await new Promise<void>((resolve) => {
        bgImg.onload = () => resolve();
        bgImg.onerror = () => resolve();
        bgImg.src = currentBg;
      });

      if (!bgImg.naturalWidth || !bgImg.naturalHeight) return;

      const scaleX = bgImg.naturalWidth / pageW;
      const scaleY = bgImg.naturalHeight / pageH;

      const srcX = Math.max(0, Math.floor(imgItem.x * scaleX));
      const srcY = Math.max(0, Math.floor(imgItem.y * scaleY));
      const srcW = Math.min(bgImg.naturalWidth - srcX, Math.ceil(imgItem.width * scaleX));
      const srcH = Math.min(bgImg.naturalHeight - srcY, Math.ceil(imgItem.height * scaleY));

      const bgCanvas = document.createElement("canvas");
      bgCanvas.width = bgImg.naturalWidth;
      bgCanvas.height = bgImg.naturalHeight;
      const bgCtx = bgCanvas.getContext("2d", { willReadFrequently: true });
      if (!bgCtx) return;

      bgCtx.drawImage(bgImg, 0, 0);

      let fillCol = "#ffffff";
      try {
        const sampleX = Math.max(0, srcX - 3);
        const sampleY = Math.max(0, srcY - 3);
        const p = bgCtx.getImageData(sampleX, sampleY, 1, 1).data;
        if (p[3] > 200) fillCol = `rgb(${p[0]}, ${p[1]}, ${p[2]})`;
      } catch (e) {
        fillCol = "#ffffff";
      }

      // Case A: Hollow rectangular frame (e.g. border around "ACTE DE NAISSANCE")
      if (imgItem.kind === "frame") {
        // Erase ONLY the 4 border strokes from the background image so inner text ("ACTE DE NAISSANCE") stays 100% intact!
        const strokeBandX = Math.max(4, Math.ceil(4.5 * scaleX));
        const strokeBandY = Math.max(4, Math.ceil(4.5 * scaleY));
        bgCtx.fillStyle = fillCol;
        // Top border stroke
        bgCtx.fillRect(Math.max(0, srcX - 2), Math.max(0, srcY - 2), srcW + 4, strokeBandY);
        // Bottom border stroke
        bgCtx.fillRect(Math.max(0, srcX - 2), Math.max(0, srcY + srcH - strokeBandY + 2), srcW + 4, strokeBandY);
        // Left border stroke
        bgCtx.fillRect(Math.max(0, srcX - 2), Math.max(0, srcY - 2), strokeBandX, srcH + 4);
        // Right border stroke
        bgCtx.fillRect(Math.max(0, srcX + srcW - strokeBandX + 2), Math.max(0, srcY - 2), strokeBandX, srcH + 4);

        const newBg = bgCanvas.toDataURL("image/jpeg", 0.96);
        const updatedBgs = [...(doc.pageBackgrounds || [])];
        updatedBgs[pageIndex] = newBg;

        const updatedImgLayers = [...(doc.pageImageLayers || [])];
        if (updatedImgLayers[pageIndex]) {
          updatedImgLayers[pageIndex] = updatedImgLayers[pageIndex].filter(i => i.id !== imgItem.id);
        }

        const effectiveGroupId = imgItem.groupId || `grp_frame_p${pageIndex}_${Date.now()}`;
        const borderCol = imgItem.borderColor || "#0f172a";
        const borderW = imgItem.borderThickness || 2;
        const newId = `el_frame_${Date.now()}_${Math.random().toString(36).substr(2, 7)}`;

        const svgFrame = `<svg viewBox="0 0 ${imgItem.width} ${imgItem.height}" width="100%" height="100%" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg"><rect x="1" y="1" width="${Math.max(2, imgItem.width - 2)}" height="${Math.max(2, imgItem.height - 2)}" fill="none" stroke="${borderCol}" stroke-width="${borderW}" vector-effect="non-scaling-stroke" /></svg>`;

        const newFrameElement: DocumentElement = {
          id: newId,
          type: "shape",
          elementKind: "frame",
          groupId: effectiveGroupId,
          content: svgFrame,
          pageIndex,
          x: Math.max(0, Math.min(95, (imgItem.x / pageW) * 100)),
          y: Math.max(0, Math.min(95, (imgItem.y / pageH) * 100)),
          width: imgItem.width,
          height: imgItem.height,
          backgroundColor: "transparent",
          borderColor: borderCol,
          borderWidth: borderW,
          zIndex: 26,
          rotation: 0,
          isImportedPdfElement: true
        };

        // Ensure any existing text elements on this page inside the frame share the same groupId & parentFrameBox
        const frameBox = { x: imgItem.x, y: imgItem.y, width: imgItem.width, height: imgItem.height };
        const syncedElements = (doc.elements || []).map(el => {
          if (el.pageIndex === pageIndex && el.type === "text") {
            const elXPx = ((el.x || 0) / 100) * pageW;
            const elYPx = ((el.y || 0) / 100) * pageH;
            const cx = elXPx + (el.width || 60) / 2;
            const cy = elYPx + (el.height || 20) / 2;
            if (cx >= imgItem.x && cx <= imgItem.x + imgItem.width && cy >= imgItem.y && cy <= imgItem.y + imgItem.height) {
              return { ...el, groupId: effectiveGroupId, parentFrameBox: frameBox };
            }
          }
          return el;
        });

        // Also tag any unextracted text layer items inside the frame with the same groupId & parentFrameBox
        const updatedTextLayers = [...(doc.pageTextLayers || [])];
        if (updatedTextLayers[pageIndex]) {
          updatedTextLayers[pageIndex] = updatedTextLayers[pageIndex].map(t => {
            const cx = t.x + t.width / 2;
            const cy = t.y + t.height / 2;
            if (cx >= imgItem.x && cx <= imgItem.x + imgItem.width && cy >= imgItem.y && cy <= imgItem.y + imgItem.height) {
              return { ...t, groupId: effectiveGroupId, parentFrameBox: frameBox };
            }
            return t;
          });
        }

        const newDoc: SmartDocument = {
          ...doc,
          elements: [...syncedElements, newFrameElement],
          pageBackgrounds: updatedBgs,
          pageImageLayers: updatedImgLayers,
          pageTextLayers: updatedTextLayers,
          ...(pageIndex === 0 ? {
            styleSettings: {
              ...doc.styleSettings,
              visualBackgroundImage: updatedBgs[0]
            }
          } : {})
        };

        if (onChangeDocument) {
          onChangeDocument(newDoc);
        }

        setSelectedElementIds([newId]);
        setShowResizeHandles(true);
        setEditingTextId(null);
        setEditorMode("move");
        return;
      }

      // Case B: Standalone image or decorative band (e.g., Benin tricolor green-yellow-red band, logo, emblem)
      const cropCanvas = document.createElement("canvas");
      cropCanvas.width = srcW;
      cropCanvas.height = srcH;
      const cropCtx = cropCanvas.getContext("2d");
      if (!cropCtx) return;

      cropCtx.drawImage(bgImg, srcX, srcY, srcW, srcH, 0, 0, srcW, srcH);
      const croppedDataUrl = cropCanvas.toDataURL("image/png");

      bgCtx.fillStyle = fillCol;
      bgCtx.fillRect(Math.max(0, srcX - 1), Math.max(0, srcY - 1), srcW + 2, srcH + 2);

      const newBg = bgCanvas.toDataURL("image/jpeg", 0.96);
      const updatedBgs = [...(doc.pageBackgrounds || [])];
      updatedBgs[pageIndex] = newBg;

      // Remove from detection layer
      const updatedImgLayers = [...(doc.pageImageLayers || [])];
      if (updatedImgLayers[pageIndex]) {
        updatedImgLayers[pageIndex] = updatedImgLayers[pageIndex].filter(i => i.id !== imgItem.id);
      }

      const newId = `el_img_${Date.now()}_${Math.random().toString(36).substr(2, 7)}`;
      const newElement: DocumentElement = {
        id: newId,
        type: "image",
        elementKind: imgItem.kind || "image",
        content: croppedDataUrl,
        pageIndex,
        x: Math.max(0, Math.min(95, (imgItem.x / pageW) * 100)),
        y: Math.max(0, Math.min(95, (imgItem.y / pageH) * 100)),
        width: imgItem.width,
        height: imgItem.height,
        zIndex: imgItem.kind === "decorative_band" ? 45 : 80,
        rotation: 0,
        isImportedPdfElement: true
      };

      const newDoc: SmartDocument = {
        ...doc,
        elements: [...(doc.elements || []), newElement],
        pageBackgrounds: updatedBgs,
        pageImageLayers: updatedImgLayers,
        ...(pageIndex === 0 ? {
          styleSettings: {
            ...doc.styleSettings,
            visualBackgroundImage: updatedBgs[0]
          }
        } : {})
      };

      if (onChangeDocument) {
        onChangeDocument(newDoc);
      }

      setSelectedElementIds([newId]);
      setShowResizeHandles(true);
      setEditingTextId(null);
      setEditorMode("move");
    } catch (e) {
      console.warn("Could not extract image from background", e);
    }
  };

  const handleToggleGroupManipulation = async (targetEl: DocumentElement) => {
    const nextMode = !isGroupManipulationActive;
    setIsGroupManipulationActive(nextMode);
    if (!nextMode) return;

    const pageIndex = targetEl.pageIndex ?? 0;
    const effectiveGroupId = targetEl.groupId || `grp_frame_p${pageIndex}_${Date.now()}`;
    const existingGroupMembers = (doc.elements || []).filter(
      el => el.pageIndex === pageIndex && el.groupId === effectiveGroupId
    );

    // If both frame and text are already materialized in doc.elements, nothing more to extract
    const hasFrameEl = existingGroupMembers.some(el => el.elementKind === "frame" || el.type === "shape");
    const hasTextEl = existingGroupMembers.some(el => el.type === "text");
    if (hasFrameEl && hasTextEl) return;

    const pDim = doc.pageDimensions?.[pageIndex] || { width: 800, height: 1122 };
    const pageW = pDim.width || 800;
    const pageH = pDim.height || 1122;

    // Case 1: User selected inner text ("ACTE DE NAISSANCE") and wants to manipulate it together with its rectangular frame
    if (!hasFrameEl) {
      const frameLayerItem = (doc.pageImageLayers?.[pageIndex] || []).find(
        img => img.kind === "frame" && (
          img.groupId === effectiveGroupId ||
          (targetEl.parentFrameBox &&
            Math.abs(img.x - targetEl.parentFrameBox.x) < 12 &&
            Math.abs(img.y - targetEl.parentFrameBox.y) < 12)
        )
      ) || (targetEl.parentFrameBox ? {
        id: `auto_frame_${Date.now()}`,
        kind: "frame" as const,
        groupId: effectiveGroupId,
        x: targetEl.parentFrameBox.x,
        y: targetEl.parentFrameBox.y,
        width: targetEl.parentFrameBox.width,
        height: targetEl.parentFrameBox.height,
        borderColor: "#0f172a",
        borderThickness: 2
      } : null);

      if (frameLayerItem) {
        await handleDirectPdfImageClick(frameLayerItem, pageIndex);
        setSelectedElementIds([targetEl.id]);
      }
      return;
    }

    // Case 2: User selected the rectangular frame contour and wants to manipulate it together with its inner text
    if (!hasTextEl && targetEl.elementKind === "frame") {
      const frameXPx = ((targetEl.x || 0) / 100) * pageW;
      const frameYPx = ((targetEl.y || 0) / 100) * pageH;
      const frameW = targetEl.width || 120;
      const frameH = targetEl.height || 40;
      const innerTextItem = (doc.pageTextLayers?.[pageIndex] || []).find(t => {
        if (t.groupId === effectiveGroupId) return true;
        const cx = t.x + t.width / 2;
        const cy = t.y + t.height / 2;
        return cx >= frameXPx && cx <= frameXPx + frameW && cy >= frameYPx && cy <= frameYPx + frameH;
      });
      if (innerTextItem) {
        await handleDirectPdfTextEdit(
          {
            ...innerTextItem,
            groupId: effectiveGroupId,
            parentFrameBox: { x: frameXPx, y: frameYPx, width: frameW, height: frameH }
          },
          pageIndex
        );
        setSelectedElementIds([targetEl.id]);
      }
    }
  };


  const handleDirectImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const placement = pendingImagePlacementRef.current;
    const pageIdx = placement?.pageIndex ?? activePageIndexLocal;
    const xPercent = placement?.xPercent ?? 25;
    const yPercent = placement?.yPercent ?? 25;

    const reader = new FileReader();
    reader.onload = (ev) => {
      const url = ev.target?.result as string;
      if (!url) return;
      const img = new Image();
      img.onload = () => {
        const naturalW = img.naturalWidth || 200;
        const naturalH = img.naturalHeight || 200;
        const width = Math.min(280, naturalW);
        const height = Math.round(width * (naturalH / naturalW));

        const newId = `el_${Date.now()}_${Math.random().toString(36).substr(2, 7)}`;
        const newElement: DocumentElement = {
          id: newId,
          type: "image",
          content: url,
          pageIndex: pageIdx,
          x: Math.max(0, Math.min(80, xPercent)),
          y: Math.max(0, Math.min(80, yPercent)),
          width,
          height,
          zIndex: 100,
          rotation: 0
        };

        const newElements = [...(doc.elements || []), newElement];
        if (onChangeDocument) onChangeDocument({ ...doc, elements: newElements });
        setSelectedElementIds([newId]);
        setEditorMode("move");
      };
      img.src = url;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

    const updateSelectedElementStyle = (styleKey: string, styleValue: string) => {
    if (selectedElementIds.length === 0) return;
    const updated = (doc.elements || []).map(el => {
      if (selectedElementIds.includes(el.id)) {
        let newContent = el.content;
        const isShape = el.type === "shape";

        if (isShape) {
          if (styleKey === "shape-bg-color" || styleKey === "element-background-color") {
            newContent = updateSvgShapeFill(el.content, styleValue);
            return { ...el, content: newContent, backgroundColor: styleValue };
          }
          if (styleKey === "border-color" || styleKey === "element-border-color") {
            if (!styleValue || styleValue === "transparent") {
              newContent = updateSvgShapeStroke(el.content, "none");
              newContent = updateSvgShapeStrokeWidth(newContent, 0);
              return { ...el, content: newContent, borderColor: "transparent", borderWidth: 0 };
            }
            const bColor = styleValue;
            const bw = Math.max(1, el.borderWidth || 1);
            newContent = updateSvgShapeStroke(el.content, bColor);
            newContent = updateSvgShapeStrokeWidth(newContent, bw);
            return { ...el, content: newContent, borderColor: bColor, borderWidth: bw };
          }
          if (styleKey === "element-border-width") {
            const parsedBw = parseInt(styleValue, 10);
            const bw = Math.max(0, isNaN(parsedBw) ? 0 : parsedBw);
            if (bw <= 0) {
              newContent = updateSvgShapeStroke(el.content, "none");
              newContent = updateSvgShapeStrokeWidth(newContent, 0);
              return { ...el, content: newContent, borderWidth: 0, borderColor: "transparent" };
            }
            const bColor = el.borderColor && el.borderColor !== "transparent" ? el.borderColor : "#0f172a";
            newContent = updateSvgShapeStrokeWidth(el.content, bw);
            if (!newContent.includes('stroke=') || newContent.includes('stroke="none"')) {
              newContent = updateSvgShapeStroke(newContent, bColor);
            }
            return { ...el, content: newContent, borderWidth: bw, borderColor: bColor };
          }
        }

        if (styleKey === "apply-premium-style") {
          try {
            const premium = JSON.parse(styleValue);
            return {
              ...el,
              ...(premium.fontFamily ? { fontFamily: premium.fontFamily } : {}),
              ...(premium.color ? { color: premium.color } : {}),
              ...(premium.fontWeight ? { fontWeight: premium.fontWeight } : {}),
              ...(premium.fontStyle ? { fontStyle: premium.fontStyle } : {}),
              ...(premium.textDecoration ? { textDecoration: premium.textDecoration } : {}),
              ...(premium.fontSize ? { fontSize: premium.fontSize } : {}),
              ...(premium.scaleX !== undefined ? { scaleX: premium.scaleX } : {}),
              ...(premium.letterSpacing !== undefined ? { letterSpacing: premium.letterSpacing } : {}),
              ...(premium.lineHeight !== undefined ? { lineHeight: premium.lineHeight } : {})
            };
          } catch (e) {
            console.error("Failed to apply premium style", e);
          }
        }

        if (styleKey === "font-family") {
          const updatedSvg = el.type === "shape" ? updateSvgFontFamily(el.content, styleValue) : el.content;
          return { ...el, fontFamily: styleValue, content: updatedSvg, isModified: true };
        }
        if (styleKey === "font-size") {
          const newSize = Math.max(8, parseInt(styleValue) || 14);
          return { ...el, fontSize: newSize, isModified: true };
        }
        if (styleKey === "bold") {
          const isCurrentlyBold = el.fontWeight === "bold" || el.fontWeight === "700" || (typeof el.fontWeight === "number" && el.fontWeight >= 600);
          return { ...el, fontWeight: isCurrentlyBold ? "normal" : "bold", isModified: true };
        }
        if (styleKey === "italic") return { ...el, fontStyle: el.fontStyle === "italic" ? "normal" : "italic", isModified: true };
        if (styleKey === "underline") return { ...el, textDecoration: el.textDecoration === "underline" ? "none" : "underline", isModified: true };
        if (styleKey === "text-effect") return { ...el, textEffect: styleValue as any, isModified: true };
        if (styleKey === "color") return { ...el, color: styleValue, content: newContent, isModified: true };
        if (styleKey === "bg" || styleKey === "element-background-color" || styleKey === "shape-bg-color") {
          if (el.type === "shape") {
            newContent = updateSvgShapeFill(el.content, styleValue);
            return { ...el, content: newContent, backgroundColor: styleValue, isModified: true };
          }
          return { ...el, backgroundColor: styleValue, isModified: true };
        }
        if (styleKey === "align" || styleKey === "text-align" || styleKey.startsWith("text-align-")) {
          const alignVal = styleKey.startsWith("text-align-") ? styleKey.replace("text-align-", "") : styleValue;
          return { ...el, textAlign: alignVal as any, isModified: true };
        }
        if (styleKey === "border-color") return { ...el, content: newContent, isModified: true };
        if (styleKey === "element-background-color") return { ...el, backgroundColor: styleValue, isModified: true };
        if (styleKey === "stretch-to-page") {
          const currentWidth = el.width || 100;
          const currentHeight = el.height || 100;
          let newContent = el.content;
          const targetW = Math.min(1200, currentWidth + 60);
          const targetH = Math.min(1600, currentHeight + 80);
          if (el.type === "table") {
            try {
              const tableData = JSON.parse(el.content);
              if (Array.isArray(tableData.colWidths) && tableData.colWidths.length > 0) {
                const factor = targetW / currentWidth;
                tableData.colWidths = tableData.colWidths.map((w: number) => Math.max(20, Math.round(w * factor)));
                newContent = JSON.stringify(tableData);
              }
            } catch (e) {}
          }
          return {
            ...el,
            content: newContent,
            width: targetW,
            height: targetH,
          };
        }
        if (styleKey === "shrink-to-normal") {
          const currentWidth = el.width || 100;
          const currentHeight = el.height || 100;
          let newContent = el.content;
          const targetW = Math.max(50, currentWidth - 60);
          const targetH = Math.max(40, currentHeight - 80);
          if (el.type === "table") {
            try {
              const tableData = JSON.parse(el.content);
              if (Array.isArray(tableData.colWidths) && tableData.colWidths.length > 0) {
                const factor = targetW / currentWidth;
                tableData.colWidths = tableData.colWidths.map((w: number) => Math.max(20, Math.round(w * factor)));
                newContent = JSON.stringify(tableData);
              }
            } catch (e) {}
          }
          return {
            ...el,
            content: newContent,
            width: targetW,
            height: targetH,
          };
        }
        if (styleKey === "element-border-color") {
          if (!styleValue || styleValue === "transparent") {
            return { ...el, borderColor: "transparent", borderWidth: 0 };
          }
          return { ...el, borderColor: styleValue, borderWidth: Math.max(1, el.borderWidth || 1) };
        }
        if (styleKey === "element-border-width") {
          const parsedBw = parseInt(styleValue, 10);
          const bw = Math.max(0, isNaN(parsedBw) ? 0 : parsedBw);
          if (bw <= 0) {
            return { ...el, borderWidth: 0, borderColor: "transparent" };
          }
          return { ...el, borderWidth: bw, borderColor: el.borderColor && el.borderColor !== "transparent" ? el.borderColor : "#0f172a" };
        }
        if (styleKey === "element-border-radius") {
          const br = Math.max(0, parseInt(styleValue) || 0);
          return {
            ...el,
            borderRadius: br,
            borderRadiusTopLeft: br,
            borderRadiusTopRight: br,
            borderRadiusBottomRight: br,
            borderRadiusBottomLeft: br
          };
        }
        if (styleKey === "element-border-radius-tl") {
          const val = Math.max(0, parseInt(styleValue) || 0);
          const isLinked = el.borderRadiusLinked === true;
          if (isLinked) {
            return { ...el, borderRadius: val, borderRadiusTopLeft: val, borderRadiusTopRight: val, borderRadiusBottomRight: val, borderRadiusBottomLeft: val };
          }
          return { ...el, borderRadiusTopLeft: val, borderRadiusLinked: false };
        }
        if (styleKey === "element-border-radius-tr") {
          const val = Math.max(0, parseInt(styleValue) || 0);
          const isLinked = el.borderRadiusLinked === true;
          if (isLinked) {
            return { ...el, borderRadius: val, borderRadiusTopLeft: val, borderRadiusTopRight: val, borderRadiusBottomRight: val, borderRadiusBottomLeft: val };
          }
          return { ...el, borderRadiusTopRight: val, borderRadiusLinked: false };
        }
        if (styleKey === "element-border-radius-br") {
          const val = Math.max(0, parseInt(styleValue) || 0);
          const isLinked = el.borderRadiusLinked === true;
          if (isLinked) {
            return { ...el, borderRadius: val, borderRadiusTopLeft: val, borderRadiusTopRight: val, borderRadiusBottomRight: val, borderRadiusBottomLeft: val };
          }
          return { ...el, borderRadiusBottomRight: val, borderRadiusLinked: false };
        }
        if (styleKey === "element-border-radius-bl") {
          const val = Math.max(0, parseInt(styleValue) || 0);
          const isLinked = el.borderRadiusLinked === true;
          if (isLinked) {
            return { ...el, borderRadius: val, borderRadiusTopLeft: val, borderRadiusTopRight: val, borderRadiusBottomRight: val, borderRadiusBottomLeft: val };
          }
          return { ...el, borderRadiusBottomLeft: val, borderRadiusLinked: false };
        }
        if (styleKey === "element-border-radius-toggle-link") {
          const currentLinked = el.borderRadiusLinked === true;
          return { ...el, borderRadiusLinked: !currentLinked };
        }
        if (styleKey === "element-border-radius-preset") {
          try {
            const data = JSON.parse(styleValue);
            return {
              ...el,
              borderRadius: data.tl || 0,
              borderRadiusTopLeft: data.tl ?? 0,
              borderRadiusTopRight: data.tr ?? 0,
              borderRadiusBottomRight: data.br ?? 0,
              borderRadiusBottomLeft: data.bl ?? 0,
              borderRadiusLinked: data.linked ?? false
            };
          } catch(e) {}
        }
        if (styleKey === "element-opacity") return { ...el, opacity: parseInt(styleValue) };
        if (styleKey === "width-adjust") {
           const isVisual = doc.type === "Visuel" || doc.styleSettings?.isVisualMode;
           const pageWidth = isVisual ? (doc.styleSettings?.visualWidth || 1080) : 800;
           let delta = parseInt(styleValue);
           let newWidth = Math.max(30, (el.width || 0) + delta);
           const xPx = (el.x / 100) * pageWidth;
           newWidth = Math.min(newWidth, pageWidth - xPx);
           let newContent = el.content;
           if (el.type === "table") {
             try {
               const tableData = JSON.parse(el.content);
               if (Array.isArray(tableData.colWidths) && tableData.colWidths.length > 0) {
                 const oldW = el.width || 100;
                 const factor = newWidth / oldW;
                 tableData.colWidths = tableData.colWidths.map((w: number) => Math.max(15, Math.round(w * factor)));
                 newContent = JSON.stringify(tableData);
               }
             } catch (e) {}
           }
           return { ...el, content: newContent, width: newWidth };
        }
        if (styleKey === "height-adjust") {
           const pageHeight = 1122;
           let delta = parseInt(styleValue);
           let newHeight = Math.max(30, (el.height || 0) + delta);
           const yPx = (el.y / 100) * pageHeight;
           newHeight = Math.min(newHeight, pageHeight - yPx);
           return { ...el, height: newHeight };
        }
        if (styleKey === "scale-x-adjust") return { ...el, scaleX: Math.max(0.5, Math.min(3.0, parseFloat(((el.scaleX || 1.0) + parseFloat(styleValue)).toFixed(2)))) };
        if (styleKey === "letter-spacing-adjust") return { ...el, letterSpacing: Math.max(-4, Math.min(40, (el.letterSpacing || 0) + parseInt(styleValue))) };
        if (styleKey === "line-height-adjust") return { ...el, lineHeight: Math.max(0.5, Math.min(3.0, parseFloat(((el.lineHeight || 1.2) + parseFloat(styleValue)).toFixed(2)))) };
        if (styleKey === "text-align-left") return { ...el, textAlign: "left" };
        if (styleKey === "text-align-center") return { ...el, textAlign: "center" };
        if (styleKey === "text-align-right") return { ...el, textAlign: "right" };
        if (styleKey === "z-index") return { ...el, zIndex: Math.max(1, parseInt(styleValue) || 20) };
        if (styleKey === "z-index-back") return { ...el, zIndex: Math.max(1, (el.zIndex || 20) - 5) };
        if (styleKey === "z-index-front") return { ...el, zIndex: (el.zIndex || 20) + 5 };

        if (el.type === "table") {
          try {
            const tableData = JSON.parse(el.content);
            if (styleKey === "table-add-row") {
              const newRow = Array(tableData.headers.length).fill("");
              tableData.rows.push(newRow);
              const MAX_HEIGHT = Math.max(50, 1123 - (el.y || 0) - 20);
              return { ...el, content: JSON.stringify(tableData), height: Math.min(el.height + 35, MAX_HEIGHT) };
            }
            if (styleKey === "table-add-total-row") {
              const initialLen = tableData.rows.length;
              const { newRows } = buildTotalOrAverageRow(tableData.headers, tableData.rows, "SOMME", false);
              tableData.rows = newRows;
              const MAX_HEIGHT = Math.max(50, 1123 - (el.y || 0) - 20);
              const isNewRowAdded = newRows.length > initialLen;
              return { ...el, content: JSON.stringify(tableData), height: isNewRowAdded ? Math.min(el.height + 35, MAX_HEIGHT) : el.height };
            }
            if (styleKey === "table-add-total-all-cols") {
              const initialLen = tableData.rows.length;
              const { newRows } = buildTotalOrAverageRow(tableData.headers, tableData.rows, "SOMME", true);
              tableData.rows = newRows;
              const MAX_HEIGHT = Math.max(50, 1123 - (el.y || 0) - 20);
              const isNewRowAdded = newRows.length > initialLen;
              return { ...el, content: JSON.stringify(tableData), height: isNewRowAdded ? Math.min(el.height + 35, MAX_HEIGHT) : el.height };
            }
            if (styleKey === "table-delete-row") {
              if (tableData.rows.length > 1) {
                tableData.rows.pop();
                return { ...el, content: JSON.stringify(tableData), height: Math.max(50, el.height - 35) };
              }
            }
            if (styleKey === "table-add-col") {
              const nextLetter = String.fromCharCode(65 + tableData.headers.length);
              tableData.headers.push(nextLetter);
              tableData.rows = tableData.rows.map((row: any) => [...row, ""]);
              
              const MAX_WIDTH = Math.max(200, 794 - (el.x || 0) - 20); // Max width to avoid overflowing 794px page
              let currentTotal = tableData.colWidths.reduce((a: number, b: number) => a + b, 0);
              
              if (currentTotal + 80 > MAX_WIDTH) {
                const unscaledTotal = currentTotal + 80;
                tableData.colWidths = [...tableData.colWidths, 80].map((w: number) => Math.max(20, Math.floor((w / unscaledTotal) * MAX_WIDTH)));
              } else {
                tableData.colWidths.push(80);
              }
              
              const newTotal = tableData.colWidths.reduce((a: number, b: number) => a + b, 0);
              return { ...el, content: JSON.stringify(tableData), width: newTotal };
            }
            if (styleKey === "isLocked") {
          return { ...el, isLocked: styleValue === "true" };
        }
        if (styleKey === "table-delete-col") {
              if (tableData.headers.length > 1) {
                tableData.headers.pop();
                tableData.rows = tableData.rows.map((row: any) => row.slice(0, -1));
                const poppedWidth = tableData.colWidths.pop() || 100;
                return { ...el, content: JSON.stringify(tableData), width: Math.max(50, el.width - poppedWidth) };
              }
            }
            if (styleKey === "table-theme") {
              let themeColors = {
                themeColor: "#4f46e5",
                headerBg: "#f1f5f9",
                textColor: "#1e293b",
                borderColor: "#e2e8f0"
              };
              if (styleValue === "emerald") {
                themeColors = { themeColor: "#10b981", headerBg: "#ecfdf5", textColor: "#065f46", borderColor: "#a7f3d0" };
              } else if (styleValue === "rose") {
                themeColors = { themeColor: "#f43f5e", headerBg: "#fff1f2", textColor: "#9f1239", borderColor: "#fecdd3" };
              } else if (styleValue === "amber") {
                themeColors = { themeColor: "#f59e0b", headerBg: "#fef3c7", textColor: "#92400e", borderColor: "#fde68a" };
              } else if (styleValue === "blue") {
                themeColors = { themeColor: "#3b82f6", headerBg: "#eff6ff", textColor: "#1e3a8a", borderColor: "#bfdbfe" };
              } else if (styleValue === "indigo") {
                themeColors = { themeColor: "#6366f1", headerBg: "#e0e7ff", textColor: "#312e81", borderColor: "#c7d2fe" };
              } else if (styleValue === "dark") {
                themeColors = { themeColor: "#1e293b", headerBg: "#334155", textColor: "#ffffff", borderColor: "#475569" };
              }
              tableData.styles = themeColors;
              return { ...el, content: JSON.stringify(tableData) };
            }
            if (styleKey === "table-import-csv") {
              const imported = JSON.parse(styleValue);
              tableData.headers = imported.headers;
              tableData.rows = imported.rows;
              tableData.colWidths = Array(imported.headers.length).fill(100);
              return { 
                ...el, 
                content: JSON.stringify(tableData),
                width: imported.headers.length * 100 + 40,
                height: (imported.rows.length + 1) * 35 + 40
              };
            }
          } catch (e) {
            console.error("Failed to parse table content", e);
          }
        }
      }
      return el;
    });
    if (onChangeDocument) onChangeDocument({ ...doc, elements: updated });
  };

  const deleteSelectedElement = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (selectedElementIds.length === 0) return;
    const lockedIds = (doc.elements || [])
      .filter(el => selectedElementIds.includes(el.id) && el.isLocked)
      .map(el => el.id);
    const updated = (doc.elements || []).filter(
      el => !selectedElementIds.includes(el.id) || el.isLocked
    );
    if (onChangeDocument) {
      onChangeDocument({ ...doc, elements: updated });
    }
    setSelectedElementIds(lockedIds);
  };

  const duplicateSelectedElement = (e: React.MouseEvent | React.PointerEvent) => {
    e.stopPropagation();
    if (selectedElementIds.length === 0) return;
    const existingElements = doc.elements || [];
    const targets = existingElements.filter(el => selectedElementIds.includes(el.id));
    if (targets.length === 0) return;

    let maxZ = existingElements.reduce((max, el) => Math.max(max, el.zIndex || 20), 20);
    const newIds: string[] = [];
    const newGroupId = targets.length > 1 && targets.every(t => t.groupId && t.groupId === targets[0].groupId)
      ? `grp_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`
      : undefined;

    const duplicated: DocumentElement[] = targets.map((target, idx) => {
      maxZ += 3;
      const newId = `el_${Date.now()}_${idx}_${Math.random().toString(36).substr(2, 7)}`;
      newIds.push(newId);
      return {
        ...target,
        id: newId,
        x: Math.min(90, target.x + 3),
        y: Math.min(90, target.y + 3),
        zIndex: maxZ,
        ...(newGroupId ? { groupId: newGroupId } : {})
      };
    });

    const newElements = [...existingElements, ...duplicated];
    if (onChangeDocument) {
      onChangeDocument({ ...doc, elements: newElements });
    }
    setSelectedElementIds(newIds);
  };

  const groupSelectedElements = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (selectedElementIds.length < 2) return;
    const newGroupId = `grp_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
    const updated = (doc.elements || []).map(el =>
      selectedElementIds.includes(el.id) ? { ...el, groupId: newGroupId } : el
    );
    if (onChangeDocument) {
      onChangeDocument({ ...doc, elements: updated });
    }
  };

  const ungroupSelectedElements = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (selectedElementIds.length === 0) return;
    const selectedEls = (doc.elements || []).filter(el => selectedElementIds.includes(el.id));
    const groupIdsToClear = new Set(selectedEls.map(el => el.groupId).filter(Boolean));
    const updated = (doc.elements || []).map(el => {
      if (selectedElementIds.includes(el.id) || (el.groupId && groupIdsToClear.has(el.groupId))) {
        const next = { ...el };
        delete next.groupId;
        return next;
      }
      return el;
    });
    if (onChangeDocument) {
      onChangeDocument({ ...doc, elements: updated });
    }
  };

  const handleSwitchCanvaWordMode = (targetMode: 'canva' | 'word') => {
    if (targetMode === 'canva' && isEffectiveVisualMode && !userForcedWordMode) return;
    if (targetMode === 'word' && !isEffectiveVisualMode && userForcedWordMode) return;

    if (targetMode === 'word') {
      setUserForcedWordMode(true);
      // Sync current reconstructed elements into structured Word HTML pages so edits carry over
      const totalPages = Math.max(pages.length, doc.pageBackgrounds?.length || 0, 1);
      const syncedWordPages: string[] = [];
      for (let pIdx = 0; pIdx < totalPages; pIdx++) {
        const pageEls = (doc.elements || []).filter(el => el.pageIndex === pIdx && !el.isLinkHotspot);
        const pDim = doc.pageDimensions?.[pIdx] || { width: 800, height: 1132 };
        const existingPageHtml = pages[pIdx] || "";
        const hasSubstantialWordHtml = existingPageHtml.replace(/<[^>]*>/g, '').trim().length > 40;
        if (pageEls.length >= 3 && !hasSubstantialWordHtml) {
          syncedWordPages.push(buildStructuredWordHtmlFromElements(pageEls, pDim.width || 800, pDim.height || 1132));
        } else {
          syncedWordPages.push(existingPageHtml || (pageEls.length > 0 ? buildStructuredWordHtmlFromElements(pageEls, pDim.width || 800, pDim.height || 1132) : "<p><br/></p>"));
        }
      }
      const nextStyle: DocumentStyleSettings = {
        ...doc.styleSettings,
        isVisualMode: false
      };
      if (onChangeDocument) {
        onChangeDocument({
          ...doc,
          type: doc.type === "Visuel" ? "Document PDF" : doc.type,
          content: JSON.stringify(syncedWordPages),
          styleSettings: nextStyle
        });
      }
      setSelectedElementIds([]);
      setEditingTextId(null);
      setEditorMode("edit");
      setRepaginateToken(String(Date.now()));
    } else {
      setUserForcedWordMode(false);
      const firstDim = doc.pageDimensions?.[activePageIndexLocal] || doc.pageDimensions?.[0] || { width: 800, height: 1132 };
      const nextStyle: DocumentStyleSettings = {
        ...doc.styleSettings,
        isVisualMode: true,
        visualWidth: firstDim.width || 800,
        visualHeight: firstDim.height || 1132
      };
      if (onChangeDocument) {
        onChangeDocument({
          ...doc,
          styleSettings: nextStyle
        });
      }
    }
  };

  const handleRunPageOcr = async (pageIdx: number) => {
    const pageBg = doc.pageBackgrounds?.[pageIdx];
    if (!pageBg || isOcrRunning) return;
    setIsOcrRunning(true);
    try {
      const pDim = doc.pageDimensions?.[pageIdx] || { width: 800, height: 1132 };
      const res = await reconstructScannedPageWithOcr(pageBg, pageIdx, pDim.width || 800, pDim.height || 1132);
      if (res.elements.length > 0) {
        const otherElements = (doc.elements || []).filter(el => el.pageIndex !== pageIdx);
        const nextElements = [...otherElements, ...res.elements];
        const nextBgs = [...(doc.pageBackgrounds || [])];
        nextBgs[pageIdx] = res.cleanBackgroundDataUrl;
        const nextTextLayers = [...(doc.pageTextLayers || [])];
        nextTextLayers[pageIdx] = [];
        const nextPages = [...pages];
        nextPages[pageIdx] = res.wordHtml;

        if (onChangeDocument) {
          onChangeDocument({
            ...doc,
            elements: nextElements,
            pageBackgrounds: nextBgs,
            pageTextLayers: nextTextLayers,
            content: JSON.stringify(nextPages)
          });
        }
      }
    } catch (err) {
      console.error("OCR Page reconstruction failed:", err);
    } finally {
      setIsOcrRunning(false);
    }
  };

  const bringSelectedElementForward = (e?: React.MouseEvent | React.PointerEvent) => {
    if (e) e.stopPropagation();
    if (selectedElementIds.length === 0) return;
    const selectedId = selectedElementIds[0];
    const elements = [...(doc.elements || [])];
    const targetIdx = elements.findIndex(el => el.id === selectedId);
    if (targetIdx === -1) return;

    const target = elements[targetIdx];
    const pageIndex = target.pageIndex;

    // Elements on the same page
    const pageElements = elements.filter(el => el.pageIndex === pageIndex);
    const currentZ = target.zIndex || 20;

    // Find the elements with higher zIndex on the same page
    const higherElements = pageElements.filter(el => (el.zIndex || 20) > currentZ);
    let newZ = currentZ + 5;
    if (higherElements.length > 0) {
      const minHigherZ = Math.min(...higherElements.map(el => el.zIndex || 20));
      newZ = minHigherZ + 1;
    }

    // Move element forward in the array if there is another element after it
    if (targetIdx < elements.length - 1) {
      const updatedElements = [...elements];
      const nextItem = updatedElements[targetIdx + 1];
      updatedElements[targetIdx] = nextItem;
      updatedElements[targetIdx + 1] = { ...target, zIndex: newZ };
      if (onChangeDocument) {
        onChangeDocument({ ...doc, elements: updatedElements });
      }
    } else {
      const updatedElements = elements.map(el => el.id === selectedId ? { ...el, zIndex: newZ } : el);
      if (onChangeDocument) {
        onChangeDocument({ ...doc, elements: updatedElements });
      }
    }
  };

  const sendSelectedElementBackward = (e?: React.MouseEvent | React.PointerEvent) => {
    if (e) e.stopPropagation();
    if (selectedElementIds.length === 0) return;
    const selectedId = selectedElementIds[0];
    const elements = [...(doc.elements || [])];
    const targetIdx = elements.findIndex(el => el.id === selectedId);
    if (targetIdx === -1) return;

    const target = elements[targetIdx];
    const pageIndex = target.pageIndex;

    // Elements on the same page
    const pageElements = elements.filter(el => el.pageIndex === pageIndex);
    const currentZ = target.zIndex || 20;

    // Find the elements with lower zIndex on the same page
    const lowerElements = pageElements.filter(el => (el.zIndex || 20) < currentZ);
    let newZ = Math.max(1, currentZ - 5);
    if (lowerElements.length > 0) {
      const maxLowerZ = Math.max(...lowerElements.map(el => el.zIndex || 20));
      newZ = Math.max(1, maxLowerZ - 1);
    }

    // Move element backward in the array if there is another element before it
    if (targetIdx > 0) {
      const updatedElements = [...elements];
      const prevItem = updatedElements[targetIdx - 1];
      updatedElements[targetIdx] = prevItem;
      updatedElements[targetIdx - 1] = { ...target, zIndex: newZ };
      if (onChangeDocument) {
        onChangeDocument({ ...doc, elements: updatedElements });
      }
    } else {
      const updatedElements = elements.map(el => el.id === selectedId ? { ...el, zIndex: newZ } : el);
      if (onChangeDocument) {
        onChangeDocument({ ...doc, elements: updatedElements });
      }
    }
  };

  const handleUpdatePageBackground = (pageIndex: number, color: string) => {
    const backgrounds = [...(doc.pageBackgrounds || [])];
    for (let i = 0; i <= pageIndex; i++) {
      if (backgrounds[i] === undefined) {
        backgrounds[i] = "#ffffff";
      }
    }
    backgrounds[pageIndex] = color;
    if (onChangeDocument) {
      onChangeDocument({
        ...doc,
        pageBackgrounds: backgrounds
      });
    }
  };
  
  const resizeElement = (id: string, deltaW: number, deltaH: number, e: any) => {
    e.stopPropagation();
    const isVisual = doc.type === "Visuel" || doc.styleSettings?.isVisualMode;
    const pageWidth = isVisual ? (doc.styleSettings?.visualWidth || 1080) : 800;
    const pageHeight = isVisual ? (doc.styleSettings?.visualHeight || 1080) : 1122;
    const updated = (doc.elements || []).map(el => {
      if (el.id === id) {
        const xPx = (el.x / 100) * pageWidth;
        const yPx = (el.y / 100) * pageHeight;
        const maxW = Math.max(20, pageWidth - xPx);
        const maxH = Math.max(20, pageHeight - yPx);
        const newW = Math.max(20, Math.min(maxW, el.width + deltaW));
        const newH = Math.max(20, Math.min(maxH, el.height + deltaH));
        let newContent = el.content;
        let newFontSize = el.fontSize;

        if (el.type === "table") {
          try {
            const tableData = JSON.parse(el.content);
            if (Array.isArray(tableData.colWidths) && tableData.colWidths.length > 0) {
              const oldW = el.width || 100;
              const factor = newW / oldW;
              tableData.colWidths = tableData.colWidths.map((w: number) => Math.max(15, Math.round(w * factor)));
              newContent = JSON.stringify(tableData);
            }
          } catch (err) {}

          const currentFS = el.fontSize || 11;
          if (deltaW > 0) {
            newFontSize = Math.min(36, currentFS + 1);
          } else if (deltaW < 0) {
            newFontSize = Math.max(8, currentFS - 1);
          }
        }

        return {
          ...el,
          width: newW,
          height: newH,
          content: newContent,
          fontSize: newFontSize
        };
      }
      return el;
    });
    if (onChangeDocument) {
      onChangeDocument({ ...doc, elements: updated });
    }
  };

  const rotateElement = (id: string, e: any) => {
    e.stopPropagation();
    const updated = (doc.elements || []).map(el => {
      if (el.id === id) {
        return { ...el, rotation: ((el.rotation || 0) + 90) % 360 };
      }
      return el;
    });
    if (onChangeDocument) {
      onChangeDocument({ ...doc, elements: updated });
    }
  };

  
  
  const activePinchRef = useRef<any>(null);
  const pinchRafRef = useRef<number | null>(null);

  useEffect(() => {
    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        const target = e.target as HTMLElement;
        const elNode = typeof target.closest === "function" ? target.closest('[id^="canvas-element-"]') : null;
        const sigNode = typeof target.closest === "function"
          ? (target.closest('[id^="canvas-signature-"]') || target.closest('[id^="canvas-sig-"]'))
          : null;
        
        let id: string | null = null;
        let type: 'element' | 'signature' | 'document' | null = null;
        let startW = 0;
        let startH = 0;
        let startRot = 0;

        if (elNode) {
           id = elNode.id.replace('canvas-element-', '');
           const el = (doc.elements || []).find(e => e.id === id);
           if (el) {
              type = 'element';
              const domNode = document.getElementById(`canvas-element-${el.id}`);
         if (domNode) {
            startW = el.width || 100;
            startH = domNode.offsetHeight;
         } else {
            startW = el.width || 100; 
            startH = el.height || 100;
         }
              startRot = el.rotation || 0;
              setSelectedElementIds([id]);
              setEditorMode("move");
           }
        } else if (sigNode) {
           id = sigNode.id.replace(/^canvas-(?:signature|sig)-/, '');
           const sig = doc.signatures.find(s => s.id === id);
           if (sig) {
              type = 'signature';
              startW = sig.width || 100;
              startH = sig.height || 100;
              startRot = sig.rotation || 0;
              setSelectedSigId(id);
              setEditorMode("move");
           }
        } else {
           type = 'document'; // Handle general page pinch-to-zoom
        }

        const touch1 = e.touches[0];
        const touch2 = e.touches[1];
        const dist = Math.hypot(touch1.clientX - touch2.clientX, touch1.clientY - touch2.clientY);
        const angle = Math.atan2(touch2.clientY - touch1.clientY, touch2.clientX - touch1.clientX) * (180 / Math.PI);

        if (true) {
            // Force pinch-to-zoom to always scale the document on mobile, not the individual elements
            activePinchRef.current = { type: 'document', initialDist: dist, initialZoom: zoomRef.current };
            if (e.cancelable) e.preventDefault();
        }
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && activePinchRef.current) {
        if (e.cancelable) e.preventDefault();
        
        const touch1 = e.touches[0];
        const touch2 = e.touches[1];
        const currentDist = Math.hypot(touch1.clientX - touch2.clientX, touch1.clientY - touch2.clientY);
        
        if (activePinchRef.current.type === 'document') {
          const { initialDist, initialZoom } = activePinchRef.current;
          const scale = currentDist / initialDist;
          
          if (pinchRafRef.current) cancelAnimationFrame(pinchRafRef.current);
          pinchRafRef.current = requestAnimationFrame(() => {
             // Limit zoom between 10% and 500%
             const newZoom = Math.max(0.1, Math.min(5.0, initialZoom * scale));
             isZoomManuallySet.current = true; setZoom(newZoom);
          });
        } else {
          const { id, type, initialDist, initialAngle, initialRotation, initialW, initialH } = activePinchRef.current;
          const currentAngle = Math.atan2(touch2.clientY - touch1.clientY, touch2.clientX - touch1.clientX) * (180 / Math.PI);
          const scale = currentDist / initialDist;
          const angleDelta = currentAngle - initialAngle;
          
          const newW = Math.max(20, initialW * scale);
          const newH = Math.max(20, initialH * scale);
          let newRot = Math.round((initialRotation + angleDelta + 360) % 360);
          if (isNaN(newRot)) newRot = 0;
          
          if (pinchRafRef.current) cancelAnimationFrame(pinchRafRef.current);
          pinchRafRef.current = requestAnimationFrame(() => {
            if (type === 'element') {
               const updated = (doc.elements || []).map(el => {
                  if (el.id === id) {
                     return { ...el, width: newW, height: newH, rotation: newRot };
                  }
                  return el;
               });
               if (onChangeDocument) onChangeDocument({ ...doc, elements: updated });
            } else {
               const updated = doc.signatures.map(s => s.id === id ? { ...s, width: newW, height: newH, rotation: newRot } : s);
               if (onChangeDocument) onChangeDocument({ ...doc, signatures: updated });
            }
          });
        }
      }
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        activePinchRef.current = null;
        if (pinchRafRef.current) {
          cancelAnimationFrame(pinchRafRef.current);
          pinchRafRef.current = null;
        }
      }
    };

    const wrapper = document.getElementById("document-wrapper");
    if (!wrapper) return;

    wrapper.addEventListener('touchstart', handleTouchStart, { passive: true });
    wrapper.addEventListener('touchmove', handleTouchMove, { passive: false });
    wrapper.addEventListener('touchend', handleTouchEnd, { passive: true });
    wrapper.addEventListener('touchcancel', handleTouchEnd, { passive: true });

    return () => {
      wrapper.removeEventListener('touchstart', handleTouchStart);
      wrapper.removeEventListener('touchmove', handleTouchMove);
      wrapper.removeEventListener('touchend', handleTouchEnd);
      wrapper.removeEventListener('touchcancel', handleTouchEnd);
      if (pinchRafRef.current) cancelAnimationFrame(pinchRafRef.current);
    };
  }, [selectedElementIds, selectedSigId, doc, editorMode, onChangeDocument]);

  const startNativeRotate = (e: React.PointerEvent, id: string) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.nativeEvent && (e.nativeEvent as any).stopImmediatePropagation) {
      try { (e.nativeEvent as any).stopImmediatePropagation(); } catch (err) {}
    }

    const target = e.currentTarget as HTMLElement;
    if (target.setPointerCapture) {
      try { target.setPointerCapture(e.pointerId); } catch(err) {}
    }

    const elNode =
      document.getElementById(`canvas-element-${id}`) ||
      document.getElementById(`canvas-signature-${id}`) ||
      document.getElementById(`canvas-sig-${id}`);
    if (!elNode) return;

    const rect = elNode.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;

    const existingEl = (doc.elements || []).find(item => item.id === id);
    const existingSig = doc.signatures.find(item => item.id === id);
    const startRot = Number(existingEl?.rotation ?? existingSig?.rotation ?? 0) || 0;

    let lastX = e.clientX;
    let lastY = e.clientY;
    const initRx = e.clientX - centerX;
    const initRy = e.clientY - centerY;
    const initR = Math.max(1, Math.hypot(initRx, initRy));
    const ux0 = initRx / initR;
    const uy0 = initRy / initR;
    let accumulatedDeg = startRot;

    let rafId: number | null = null;
    let pendingDegree: number | null = null;

    const onPointerMove = (moveEvent: PointerEvent) => {
      moveEvent.preventDefault();
      const stepDx = moveEvent.clientX - lastX;
      const stepDy = moveEvent.clientY - lastY;
      lastX = moveEvent.clientX;
      lastY = moveEvent.clientY;

      const rx = moveEvent.clientX - centerX;
      const ry = moveEvent.clientY - centerY;
      const r = Math.hypot(rx, ry);

      const ux = r >= 22 ? rx / r : ux0;
      const uy = r >= 22 ? ry / r : uy0;
      const effectiveRadius = Math.max(46, Math.min(92, r));
      const deltaDeg = ((ux * stepDy - uy * stepDx) / effectiveRadius) * (180 / Math.PI);

      accumulatedDeg += deltaDeg;
      let deg = ((accumulatedDeg % 360) + 360) % 360;

      if (moveEvent.shiftKey) {
        deg = Math.round(deg / 15) * 15;
      } else {
        deg = Math.round(deg);
      }

      for (const angle of [0, 90, 180, 270, 360]) {
        if (Math.abs(deg - angle) <= 2) {
          deg = angle === 360 ? 0 : angle;
          break;
        }
      }

      pendingDegree = deg;

      if (rafId === null) {
        rafId = requestAnimationFrame(() => {
          rafId = null;
          if (pendingDegree !== null) {
            const rotVal = pendingDegree;
            const isEl = (doc.elements || []).some(item => item.id === id);
            if (isEl) {
              const updated = (doc.elements || []).map(item => item.id === id ? { ...item, rotation: rotVal } : item);
              if (onChangeDocument) onChangeDocument({ ...doc, elements: updated });
            } else {
              const updated = doc.signatures.map(item => item.id === id ? { ...item, rotation: rotVal } : item);
              if (onChangeDocument) onChangeDocument({ ...doc, signatures: updated });
            }
          }
        });
      }
    };

    const onPointerUp = (upEvent: PointerEvent) => {
      setResizingBadge(null);
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (pendingDegree !== null) {
        const rotVal = pendingDegree;
        const isEl = (doc.elements || []).some(item => item.id === id);
        if (isEl) {
          const updated = (doc.elements || []).map(item => item.id === id ? { ...item, rotation: rotVal } : item);
          if (onChangeDocument) onChangeDocument({ ...doc, elements: updated });
        } else {
          const updated = doc.signatures.map(item => item.id === id ? { ...item, rotation: rotVal } : item);
          if (onChangeDocument) onChangeDocument({ ...doc, signatures: updated });
        }
      }
      if (target.releasePointerCapture) {
        try { target.releasePointerCapture(upEvent.pointerId); } catch(err) {}
      }
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };

    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
  };

  const startNodeDrag = (e: React.PointerEvent, elementId: string, pointIndex: number) => {
    e.preventDefault();
    e.stopPropagation();
    const el = (doc.elements || []).find(e => e.id === elementId);
    if (!el || !el.pathPoints) return;
    
    const startX = e.clientX;
    const startY = e.clientY;
    const initialPoints = [...el.pathPoints];
    
    const rect = document.getElementById(`canvas-element-${elementId}`)?.getBoundingClientRect();
    if (!rect) return;
    
    let rafId: number | null = null;
    let pendingPoints = [...initialPoints];

    const handlePointerMove = (moveEvent: PointerEvent) => {
      const deltaX = (moveEvent.clientX - startX) / zoom;
      const deltaY = (moveEvent.clientY - startY) / zoom;
      
      const percentDeltaX = (deltaX / (rect.width / zoom)) * 100;
      const percentDeltaY = (deltaY / (rect.height / zoom)) * 100;
      
      const newPoints = [...initialPoints];
      newPoints[pointIndex] = {
        x: Math.max(0, Math.min(100, initialPoints[pointIndex].x + percentDeltaX)),
        y: Math.max(0, Math.min(100, initialPoints[pointIndex].y + percentDeltaY))
      };
      
      pendingPoints = newPoints;
      
      if (rafId === null) {
        rafId = requestAnimationFrame(() => {
          rafId = null;
          setResizingBadge({ id: elementId, pathPoints: pendingPoints });
        });
      }
    };
    
    const handlePointerUp = () => {
      setResizingBadge(null);
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      
      const updated = (doc.elements || []).map(e => {
        if (e.id === elementId) {
          // Calculate tight bounding box of the modified points
          let minX = 100, maxX = 0, minY = 100, maxY = 0;
          pendingPoints.forEach(p => {
            if (p.x < minX) minX = p.x;
            if (p.x > maxX) maxX = p.x;
            if (p.y < minY) minY = p.y;
            if (p.y > maxY) maxY = p.y;
          });
          
          // If shape collapsed to a line/point, don't re-normalize to avoid div by zero
          if (maxX - minX < 5 || maxY - minY < 5) {
             return { ...e, pathPoints: pendingPoints };
          }
          
          // Calculate new dimensions based on the min/max percentages
          const isVisual = doc.type === "Visuel" || doc.styleSettings?.isVisualMode;
          const pageWidth = isVisual ? (doc.styleSettings?.visualWidth || 1080) : 800;
          const pageHeight = isVisual ? (doc.styleSettings?.visualHeight || 1080) : 1122;
          
          const newW = e.width! * ((maxX - minX) / 100);
          const newH = e.height! * ((maxY - minY) / 100);
          
          // Calculate absolute center shift due to bounding box change (accounting for rotation)
          const rad = (e.rotation || 0) * Math.PI / 180;
          const cosR = Math.cos(rad);
          const sinR = Math.sin(rad);
          
          // Old center in pixels
          const oldCx = (e.x / 100) * pageWidth + e.width! / 2;
          const oldCy = (e.y / 100) * pageHeight + e.height! / 2;
          
          // The new local center (relative to top-left of old bounding box)
          const localCx = e.width! * ((minX + maxX) / 2 / 100);
          const localCy = e.height! * ((minY + maxY) / 2 / 100);
          
          // The shift from old local center to new local center
          const dxLocal = localCx - e.width! / 2;
          const dyLocal = localCy - e.height! / 2;
          
          // Rotate shift to global space
          const dxGlobal = dxLocal * cosR - dyLocal * sinR;
          const dyGlobal = dxLocal * sinR + dyLocal * cosR;
          
          const newCx = oldCx + dxGlobal;
          const newCy = oldCy + dyGlobal;
          
          // Calculate new top-left x, y
          const newXPx = newCx - newW / 2;
          const newYPx = newCy - newH / 2;
          
          const newX = (newXPx / pageWidth) * 100;
          const newY = (newYPx / pageHeight) * 100;
          
          // Normalize points to new 0-100 range
          const normalizedPoints = pendingPoints.map(p => ({
            x: ((p.x - minX) / (maxX - minX)) * 100,
            y: ((p.y - minY) / (maxY - minY)) * 100
          }));
          
          return {
            ...e,
            width: newW,
            height: newH,
            x: newX,
            y: newY,
            pathPoints: normalizedPoints
          };
        }
        return e;
      });
      
      if (onChangeDocument) onChangeDocument({ ...doc, elements: updated });
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
    
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
  };

  const startNativeDrag = (
    e: React.PointerEvent,
    id: string,
    type: 'element' | 'signature'
  ) => {
    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const currentZoom = zoom || 1;

    let pIdx = activePageIndexLocal || 0;
    let startElXPercent = 0;
    let startElYPercent = 0;
    let itemW = 100;
    let itemH = 40;
    let groupPeers: Array<{ id: string; startX: number; startY: number }> = [];

    if (type === 'element') {
      const targetEl = (doc.elements || []).find(item => item.id === id);
      if (!targetEl || targetEl.isLocked) return;
      pIdx = Number(targetEl.pageIndex ?? activePageIndexLocal ?? 0);
      startElXPercent = Number(targetEl.x) || 0;
      startElYPercent = Number(targetEl.y) || 0;
      itemW = Math.max(20, Number(targetEl.width) || 160);
      itemH = Math.max(18, Number(targetEl.height) || 40);

      if (isGroupManipulationActive && targetEl.groupId) {
        groupPeers = (doc.elements || [])
          .filter(peer => peer.id !== id && peer.groupId === targetEl.groupId && !peer.isLocked)
          .map(peer => ({
            id: peer.id,
            startX: Number(peer.x) || 0,
            startY: Number(peer.y) || 0
          }));
      }
    } else {
      const targetSig = (doc.signatures || []).find(s => s.id === id);
      if (!targetSig) return;
      pIdx = Number(targetSig.pageIndex ?? activePageIndexLocal ?? 0);
      startElXPercent = Number(targetSig.x) || 0;
      startElYPercent = Number(targetSig.y) || 0;
      itemW = Math.max(20, Number(targetSig.width) || 160);
      itemH = Math.max(20, Number(targetSig.height) || 80);
    }

    const { pageWidth, pageHeight } = getPageDimPx(pIdx);
    const startXPx = (startElXPercent / 100) * pageWidth;
    const startYPx = (startElYPercent / 100) * pageHeight;

    let hasMoved = false;
    let latestXPercent = startElXPercent;
    let latestYPercent = startElYPercent;
    let rafId: number | null = null;

    const handlePointerMove = (moveEvent: PointerEvent) => {
      const rawDxScreen = moveEvent.clientX - startClientX;
      const rawDyScreen = moveEvent.clientY - startClientY;

      if (!hasMoved && Math.hypot(rawDxScreen, rawDyScreen) < 3) {
        return;
      }
      if (!hasMoved) {
        hasMoved = true;
        setIsDraggingElement(true);
        setDraggedElementId(id);
      }

      if (moveEvent.cancelable) moveEvent.preventDefault();

      const dxCanvas = rawDxScreen / currentZoom;
      const dyCanvas = rawDyScreen / currentZoom;

      let nextXPx = startXPx + dxCanvas;
      let nextYPx = startYPx + dyCanvas;

      if (snapEnabled) {
        const excludeSet = new Set<string>([id, ...groupPeers.map(p => p.id)]);
        const snapRes = computeMagneticSnap(nextXPx, nextYPx, itemW, itemH, pIdx, excludeSet, 7);
        nextXPx = snapRes.snappedXpx;
        nextYPx = snapRes.snappedYpx;
        setGuides({
          v: snapRes.v,
          h: snapRes.h,
          edges: snapRes.edges,
          xLines: snapRes.xLines,
          yLines: snapRes.yLines,
          pageIndex: pIdx
        });
      }

      const minXPx = -Math.min(itemW * 0.6, pageWidth * 0.25);
      const maxXPx = pageWidth - Math.max(24, itemW * 0.25);
      const minYPx = -Math.min(itemH * 0.6, pageHeight * 0.25);
      const maxYPx = pageHeight - Math.max(20, itemH * 0.25);

      nextXPx = Math.max(minXPx, Math.min(maxXPx, nextXPx));
      nextYPx = Math.max(minYPx, Math.min(maxYPx, nextYPx));

      latestXPercent = (nextXPx / pageWidth) * 100;
      latestYPercent = (nextYPx / pageHeight) * 100;

      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        setResizingBadge({
          id,
          x: latestXPercent,
          y: latestYPercent
        } as any);
      });
    };

    const handlePointerUp = () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);

      setGuides({ v: false, h: false, edges: [], xLines: [], yLines: [], pageIndex: null });
      setIsDraggingElement(false);
      setDraggedElementId(null);
      setResizingBadge(null);

      if (!hasMoved) return;

      const deltaXPercent = latestXPercent - startElXPercent;
      const deltaYPercent = latestYPercent - startElYPercent;

      if (type === 'element') {
        const peerMap = new Map(groupPeers.map(p => [p.id, p]));
        const updatedElements = (doc.elements || []).map(item => {
          if (item.id === id) {
            return { ...item, x: latestXPercent, y: latestYPercent };
          }
          const peer = peerMap.get(item.id);
          if (peer) {
            return {
              ...item,
              x: peer.startX + deltaXPercent,
              y: peer.startY + deltaYPercent
            };
          }
          return item;
        });
        if (onChangeDocument) {
          onChangeDocument({ ...doc, elements: updatedElements });
        }
      } else {
        const updatedSigs = (doc.signatures || []).map(s =>
          s.id === id ? { ...s, x: latestXPercent, y: latestYPercent } : s
        );
        onUpdateSignatures(updatedSigs);
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: false });
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
  };

  const startNativeResize = (
    e: React.PointerEvent, 
    id: string, 
    handle: 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w', 
    type: 'element' | 'signature'
  ) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.nativeEvent && (e.nativeEvent as any).stopImmediatePropagation) {
      try { (e.nativeEvent as any).stopImmediatePropagation(); } catch (err) {}
    }
    
    const target = e.currentTarget as HTMLElement;
    if (target.setPointerCapture) {
      try { target.setPointerCapture(e.pointerId); } catch(err) {}
    }
    
    const startX = e.clientX;
    const startY = e.clientY;
    
    let startW = 0;
    let startH = 0;
    let startElX = 0;
    let startElY = 0;
    let rotation = 0;
    let startFontSize = 14;
    let elType = 'text';
    
    if (type === 'element') {
       const el = (doc.elements || []).find(e => e.id === id);
       if (el) { 
         const domNode = document.getElementById(`canvas-element-${el.id}`);
         if (domNode) {
            startW = el.width || 100;
            startH = domNode.offsetHeight;
         } else {
            startW = el.width || 100; 
            startH = el.height || 100; 
         } 
         startElX = el.x || 0;
         startElY = el.y || 0;
         rotation = el.rotation || 0;
         startFontSize = el.fontSize || 14;
         elType = el.type || 'text';
       }
    } else {
       const sig = doc.signatures.find(s => s.id === id);
       if (sig) { 
         startW = sig.width || 100; 
         startH = sig.height || 100; 
         startElX = sig.x || 0;
         startElY = sig.y || 0;
         rotation = sig.rotation || 0;
         elType = 'signature';
       }
    }
    
    if (startW === 0 || startH === 0) return;

    const isVisual = doc.type === "Visuel" || doc.styleSettings?.isVisualMode;
    const pageWidth = isVisual ? (doc.styleSettings?.visualWidth || 1080) : 800;
    const pageHeight = isVisual ? (doc.styleSettings?.visualHeight || 1080) : 1122;

    const startXPx = (startElX / 100) * pageWidth;
    const startYPx = (startElY / 100) * pageHeight;

    const rad = (rotation * Math.PI) / 180;
    const cosR = Math.cos(-rad);
    const sinR = Math.sin(-rad);
    const cosPosR = Math.cos(rad);
    const sinPosR = Math.sin(rad);

    const c0X = startXPx + startW / 2;
    const c0Y = startYPx + startH / 2;

    let rafId: number | null = null;
    let pendingUpdate: { newW: number; newH: number; newX: number; newY: number; newFontSize: number } | null = null;

    const onPointerMove = (moveEvent: PointerEvent) => {
      moveEvent.preventDefault();
      const deltaX = (moveEvent.clientX - startX) / zoom;
      const deltaY = (moveEvent.clientY - startY) / zoom;
      
      const localDx = deltaX * cosR - deltaY * sinR;
      const localDy = deltaX * sinR + deltaY * cosR;

      const isCorner = handle === 'nw' || handle === 'ne' || handle === 'se' || handle === 'sw';
      const isSideEW = handle === 'e' || handle === 'w';
      const isSideNS = handle === 'n' || handle === 's';
      const isMedia = elType === 'image' || elType === 'shape' || elType === 'table' || elType === 'signature';

      let newW = startW;
      let newH = startH;
      let newFontSize = startFontSize;

      if (isSideEW) {
        // Canva model: side handles resize width only (reflowing text or stretching shape)
        const dW = handle === 'e' ? localDx : -localDx;
        newW = Math.max(20, startW + dW);
        newH = startH;
      } else if (isSideNS) {
        // Canva model: side handles resize height only
        const dH = handle === 's' ? localDy : -localDy;
        newW = startW;
        newH = Math.max(20, startH + dH);
      } else if (isCorner) {
        // Canva model: corner handles scale proportionally
        const dW = handle.includes('e') ? localDx : -localDx;
        const dH = handle.includes('s') ? localDy : -localDy;

        if (isMedia) {
          const targetEl = (doc.elements || []).find(e => e.id === id);
          const isProportional = targetEl?.lockAspectRatio !== false && !moveEvent.shiftKey;
          if (isProportional) {
            const aspect = (targetEl?.aspectRatio) || (startW / startH) || 1;
            const scaleW = (startW + dW) / startW;
            const scaleH = (startH + dH) / startH;
            const scale = Math.max(0.1, Math.abs(localDx) > Math.abs(localDy) ? scaleW : scaleH);
            newW = Math.max(20, Math.round(startW * scale));
            newH = Math.max(20, Math.round(newW / aspect));
          } else {
            newW = Math.max(20, startW + dW);
            newH = Math.max(20, startH + dH);
          }
        } else {
          // Text element corner: scales bounding box & text size proportionally
          newW = Math.max(30, startW + dW);
          const scaleRatio = newW / startW;
          newH = Math.max(20, Math.round(startH * scaleRatio));
          newFontSize = Math.max(8, Math.min(200, Math.round(startFontSize * scaleRatio)));
        }
      }

      const actualDw = newW - startW;
      const actualDh = newH - startH;

      const shiftLocalX = handle.includes('w') ? -actualDw / 2 : (handle.includes('e') ? actualDw / 2 : 0);
      const shiftLocalY = handle.includes('n') ? -actualDh / 2 : (handle.includes('s') ? actualDh / 2 : 0);

      const shiftWorldX = shiftLocalX * cosPosR - shiftLocalY * sinPosR;
      const shiftWorldY = shiftLocalX * sinPosR + shiftLocalY * cosPosR;

      const newC_x = c0X + shiftWorldX;
      const newC_y = c0Y + shiftWorldY;

      const newXPx = newC_x - newW / 2;
      const newYPx = newC_y - newH / 2;

      const newX = Math.max(-20, Math.min(120, (newXPx / pageWidth) * 100));
      const newY = Math.max(-20, Math.min(120, (newYPx / pageHeight) * 100));

      pendingUpdate = { newW, newH, newX, newY, newFontSize };
      if (rafId === null) {
        rafId = requestAnimationFrame(() => {
          rafId = null;
          if (!pendingUpdate) return;
          const { newW, newH, newX, newY, newFontSize } = pendingUpdate;
          let newContent = undefined;
          if (type === 'element' && elType === 'table') {
             const el = (doc.elements || []).find(e => e.id === id);
             if (el) {
                const factor = newW / startW;
                try {
                  const tableData = JSON.parse(el.content);
                  if (Array.isArray(tableData.colWidths)) {
                    tableData.colWidths = tableData.colWidths.map((w: number) => Math.max(15, Math.round(w * factor)));
                    newContent = JSON.stringify(tableData);
                  }
                } catch (err) {}
             }
          }
          setResizingBadge({ id, w: Math.round(newW), h: Math.round(newH), x: newX, y: newY, fontSize: newFontSize, content: newContent });
        });
      }
    };

    const onPointerUp = (upEvent: PointerEvent) => {
      setResizingBadge(null);
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (pendingUpdate) {
        const { newW, newH, newX, newY, newFontSize } = pendingUpdate;
        if (type === 'element') {
          const targetEl = (doc.elements || []).find(e => e.id === id);
          const scaleX = startW > 0 ? newW / startW : 1;
          const scaleY = startH > 0 ? newH / startH : 1;
          const scaleFont = Math.sqrt(scaleX * scaleY);

          const updated = (doc.elements || []).map(el => {
            if (el.id === id) {
              let newContent = el.content;
              if (el.type === 'table') {
                const factor = newW / startW;
                try {
                  const tableData = JSON.parse(el.content);
                  if (Array.isArray(tableData.colWidths)) {
                    tableData.colWidths = tableData.colWidths.map((w: number) => Math.max(15, Math.round(w * factor)));
                    newContent = JSON.stringify(tableData);
                  }
                } catch (err) {}
              } else if (el.elementKind === 'frame') {
                const borderCol = el.borderColor || '#0f172a';
                const borderW = el.borderWidth || 2;
                newContent = `<svg viewBox="0 0 ${Math.round(newW)} ${Math.round(newH)}" width="100%" height="100%" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg"><rect x="1" y="1" width="${Math.max(2, Math.round(newW) - 2)}" height="${Math.max(2, Math.round(newH) - 2)}" fill="none" stroke="${borderCol}" stroke-width="${borderW}" vector-effect="non-scaling-stroke" /></svg>`;
              }
              return { 
                ...el, 
                width: newW, 
                height: newH, x: newX, y: newY, fontSize: el.type === 'text' ? newFontSize : el.fontSize,
                content: newContent 
              };
            }
            if (
              isGroupManipulationActive &&
              targetEl?.groupId &&
              el.groupId === targetEl.groupId &&
              el.pageIndex === targetEl.pageIndex
            ) {
              const sibOldXPx = ((el.x || 0) / 100) * pageWidth;
              const sibOldYPx = ((el.y || 0) / 100) * pageHeight;
              const relX = (sibOldXPx - startXPx) / Math.max(1, startW);
              const relY = (sibOldYPx - startYPx) / Math.max(1, startH);
              const targetNewXPx = (newX / 100) * pageWidth;
              const targetNewYPx = (newY / 100) * pageHeight;
              const sibNewXPx = targetNewXPx + relX * newW;
              const sibNewYPx = targetNewYPx + relY * newH;
              const sibNewW = Math.max(20, Math.round((el.width || 60) * scaleX));
              const sibNewH = Math.max(16, Math.round((el.height || 24) * scaleY));
              const sibNewFontSize = el.type === 'text'
                ? Math.max(8, Math.min(200, Math.round((el.fontSize || 14) * scaleFont)))
                : el.fontSize;
              let sibContent = el.content;
              if (el.elementKind === 'frame') {
                const borderCol = el.borderColor || '#0f172a';
                const borderW = el.borderWidth || 2;
                sibContent = `<svg viewBox="0 0 ${sibNewW} ${sibNewH}" width="100%" height="100%" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg"><rect x="1" y="1" width="${Math.max(2, sibNewW - 2)}" height="${Math.max(2, sibNewH - 2)}" fill="none" stroke="${borderCol}" stroke-width="${borderW}" vector-effect="non-scaling-stroke" /></svg>`;
              }
              return {
                ...el,
                x: Math.max(-20, Math.min(120, (sibNewXPx / pageWidth) * 100)),
                y: Math.max(-20, Math.min(120, (sibNewYPx / pageHeight) * 100)),
                width: sibNewW,
                height: sibNewH,
                fontSize: sibNewFontSize,
                content: sibContent
              };
            }
            return el;
          });
          if (onChangeDocument) onChangeDocument({ ...doc, elements: updated });
        } else {
          const updated = doc.signatures.map(s => s.id === id ? { ...s, width: newW, height: newH, x: newX, y: newY } : s);
          if (onChangeDocument) onChangeDocument({ ...doc, signatures: updated });
        }
      }
      if (target.releasePointerCapture) {
        try { target.releasePointerCapture(upEvent.pointerId); } catch(e) {}
      }
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };

    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
  };

  const startDragElement = (e: React.MouseEvent<any> | React.TouchEvent<any>, el: DocumentElement) => {
    if (e.cancelable) {
      e.preventDefault();
    }
    e.stopPropagation();
    setSelectedElementIds([el.id]);

    let clientX, clientY;
    if ("touches" in e) {
      clientX = e.touches[0].clientX;
      clientY = e.touches[0].clientY;
    } else {
      clientX = (e as React.MouseEvent).clientX;
      clientY = (e as React.MouseEvent).clientY;
    }

    const wrapper = document.getElementById(`document-page-container-${el.pageIndex}`);
    if (!wrapper) return;
    const rect = wrapper.getBoundingClientRect();
    
    const isVisual = doc.type === "Visuel" || doc.styleSettings?.isVisualMode;
    const pageWidth = (wrapper && wrapper.offsetWidth) || (isVisual ? (doc.styleSettings?.visualWidth || 1080) : 800);
    const pageHeight = (wrapper && wrapper.offsetHeight) || (isVisual ? (doc.styleSettings?.visualHeight || 1080) : 1122);
    
    const relativeX = (clientX - rect.left) / zoom;
    const relativeY = (clientY - rect.top) / zoom;

    const xPx = (el.x / 100) * pageWidth;
    const yPx = (el.y / 100) * pageHeight;

    setElementDragOffset({
      x: relativeX - xPx,
      y: relativeY - yPx
    });

    setIsDraggingElement(true);
    setDraggedElementId(el.id);
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDraggingElement || !draggedElementId) return;
      
      const targetElement = (doc.elements || []).find(el => el.id === draggedElementId);
      if (!targetElement) return;

      const pageIdx = targetElement.pageIndex;
      const wrapper = document.getElementById(`document-page-container-${pageIdx}`);
      if (!wrapper) return;
      
      const rect = wrapper.getBoundingClientRect();
      const isVisual = doc.type === "Visuel" || doc.styleSettings?.isVisualMode;
      const pageWidth = wrapper.offsetWidth || (isVisual ? (doc.styleSettings?.visualWidth || 1080) : 800);
      const pageHeight = wrapper.offsetHeight || (isVisual ? (doc.styleSettings?.visualHeight || 1080) : 1122);

      const relativeX = (e.clientX - rect.left) / zoom;
      const relativeY = (e.clientY - rect.top) / zoom;

      const newXpx = relativeX - elementDragOffset.x;
      const newYpx = relativeY - elementDragOffset.y;
      
      let xPercent = (newXpx / pageWidth) * 100;
      let yPercent = (newYpx / pageHeight) * 100;

      let vSnapped = false;
      let hSnapped = false;
      
      const widthPercent = (targetElement.width / pageWidth) * 100;
      const heightPercent = (targetElement.height / pageHeight) * 100;

      const elementCenterXPercent = xPercent + widthPercent / 2;
      const elementCenterYPercent = yPercent + heightPercent / 2;
      
      // Center Snapping
      if (Math.abs(elementCenterXPercent - 50) < 1.5) {
        xPercent = 50 - widthPercent / 2;
        vSnapped = true;
      }
      if (Math.abs(elementCenterYPercent - 50) < 1.5) {
        yPercent = 50 - heightPercent / 2;
        hSnapped = true;
      }

      // Extremity Magnet Snapping (flush to edge)
      if (Math.abs(xPercent) < 1.0) {
        xPercent = 0;
        vSnapped = true;
      } else if (Math.abs(xPercent - (100 - widthPercent)) < 1.0) {
        xPercent = 100 - widthPercent;
        vSnapped = true;
      }

      if (Math.abs(yPercent) < 1.0) {
        yPercent = 0;
        hSnapped = true;
      } else if (Math.abs(yPercent - (100 - heightPercent)) < 1.0) {
        yPercent = 100 - heightPercent;
        hSnapped = true;
      }

      setShowVGuide(vSnapped);
      setShowHGuide(hSnapped);

      // Boundaries: allow full range from 0 to extremity (100 - widthPercent)
      xPercent = Math.max(0, Math.min(100 - widthPercent, xPercent));
      yPercent = Math.max(0, Math.min(100 - heightPercent, yPercent));

      const domEl = document.getElementById(`canvas-element-${draggedElementId}`);
      if (domEl) {
        domEl.style.left = `${xPercent}%`;
        domEl.style.top = `${yPercent}%`;
      }
      draggedElementPosRef.current = { id: draggedElementId, x: xPercent, y: yPercent };
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (!isDraggingElement || !draggedElementId) return;
      
      const targetElement = (doc.elements || []).find(el => el.id === draggedElementId);
      if (!targetElement) return;

      const pageIdx = targetElement.pageIndex;
      const wrapper = document.getElementById(`document-page-container-${pageIdx}`);
      if (!wrapper) return;
      
      const rect = wrapper.getBoundingClientRect();
      const isVisual = doc.type === "Visuel" || doc.styleSettings?.isVisualMode;
      const pageWidth = wrapper.offsetWidth || (isVisual ? (doc.styleSettings?.visualWidth || 1080) : 800);
      const pageHeight = wrapper.offsetHeight || (isVisual ? (doc.styleSettings?.visualHeight || 1080) : 1122);

      const clientX = e.touches[0].clientX;
      const clientY = e.touches[0].clientY;

      const relativeX = (clientX - rect.left) / zoom;
      const relativeY = (clientY - rect.top) / zoom;

      const newXpx = relativeX - elementDragOffset.x;
      const newYpx = relativeY - elementDragOffset.y;

      let xPercent = (newXpx / pageWidth) * 100;
      let yPercent = (newYpx / pageHeight) * 100;

      const widthPercent = (targetElement.width / pageWidth) * 100;
      const heightPercent = (targetElement.height / pageHeight) * 100;
      
      // Extremity Magnet Snapping
      if (Math.abs(xPercent) < 1.0) xPercent = 0;
      else if (Math.abs(xPercent - (100 - widthPercent)) < 1.0) xPercent = 100 - widthPercent;

      if (Math.abs(yPercent) < 1.0) yPercent = 0;
      else if (Math.abs(yPercent - (100 - heightPercent)) < 1.0) yPercent = 100 - heightPercent;

      xPercent = Math.max(0, Math.min(100 - widthPercent, xPercent));
      yPercent = Math.max(0, Math.min(100 - heightPercent, yPercent));

      const domEl = document.getElementById(`canvas-element-${draggedElementId}`);
      if (domEl) {
        domEl.style.left = `${xPercent}%`;
        domEl.style.top = `${yPercent}%`;
      }
      draggedElementPosRef.current = { id: draggedElementId, x: xPercent, y: yPercent };
    };

    const handleEnd = () => {
      if (draggedElementPosRef.current) {
        const { id, x, y } = draggedElementPosRef.current;
        const updated = (doc.elements || []).map(el => {
          if (el.id === id) {
            return { ...el, x, y };
          }
          return el;
        });
        if (onChangeDocument) {
          onChangeDocument({ ...doc, elements: updated });
        }
        draggedElementPosRef.current = null;
      }
      setIsDraggingElement(false);
      setShowVGuide(false);
      setShowHGuide(false);
    };

    if (isDraggingElement) {
      window.addEventListener("mousemove", handleMouseMove);
      window.addEventListener("mouseup", handleEnd);
      window.addEventListener("touchmove", handleTouchMove, { passive: false });
      window.addEventListener("touchend", handleEnd);
      window.addEventListener("touchcancel", handleEnd);
    }
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleEnd);
      window.removeEventListener("touchmove", handleTouchMove);
      window.removeEventListener("touchend", handleEnd);
      window.removeEventListener("touchcancel", handleEnd);
    };
  }, [isDraggingElement, draggedElementId, elementDragOffset, zoom, doc, onChangeDocument]);


  
  const removeSignature = (id: string, e: any) => {
    e.stopPropagation();
    onUpdateSignatures(doc.signatures.filter(s => s.id !== id));
    if (selectedSigId === id) {
      setSelectedSigId(null);
    }
  };

  const resizeSignature = (id: string, widthChange: number, heightChange: number, e: any) => {
    e.stopPropagation();
    const isVisual = doc.type === "Visuel" || doc.styleSettings?.isVisualMode;
    const pageWidth = isVisual ? (doc.styleSettings?.visualWidth || 1080) : 800;
    const pageHeight = isVisual ? (doc.styleSettings?.visualHeight || 1080) : 1122;
    const updated = doc.signatures.map(s => {
      if (s.id === id) {
        const xPx = (s.x / 100) * pageWidth;
        const yPx = (s.y / 100) * pageHeight;
        const maxW = Math.max(50, pageWidth - xPx);
        const maxH = Math.max(25, pageHeight - yPx);
        return {
          ...s,
          width: Math.max(50, Math.min(maxW, s.width + widthChange)),
          height: Math.max(25, Math.min(maxH, s.height + heightChange))
        };
      }
      return s;
    });
    onUpdateSignatures(updated);
  };

  const rotateSignature = (id: string, e: any) => {
    e.stopPropagation();
    const updated = doc.signatures.map(s => {
      if (s.id === id) {
        const currentRotation = s.rotation || 0;
        return {
          ...s,
          rotation: (currentRotation + 90) % 360
        };
      }
      return s;
    });
    onUpdateSignatures(updated);
  };

  const recolorSvgDataUrl = (dataUrl: string, newColor: string): string => {
    if (!dataUrl.startsWith("data:image/svg+xml;base64,")) {
      return dataUrl;
    }
    try {
      const base64Part = dataUrl.split(",")[1];
      const binaryStr = atob(base64Part);
      let decoded = "";
      try {
        const bytes = new Uint8Array(binaryStr.length);
        for (let i = 0; i < binaryStr.length; i++) {
          bytes[i] = binaryStr.charCodeAt(i);
        }
        decoded = new TextDecoder().decode(bytes);
      } catch (err) {
        decoded = decodeURIComponent(escape(binaryStr));
      }
      
      const hexMatches = decoded.match(/#[0-9a-fA-F]{6}|#[0-9a-fA-F]{3}/g) || [];
      const uniqueColors = Array.from(new Set(hexMatches)).filter(c => {
        const low = c.toLowerCase();
        return low !== "#ffffff" && low !== "#fff" && low !== "#000000" && low !== "#000" && low !== "none";
      });
      
      let recoloredSvg = decoded;
      uniqueColors.forEach(oldColor => {
        const regex = new RegExp(oldColor, "gi");
        recoloredSvg = recoloredSvg.replace(regex, newColor);
      });
      
      const utf8Bytes = new TextEncoder().encode(recoloredSvg);
      let binary = "";
      for (let i = 0; i < utf8Bytes.length; i++) {
        binary += String.fromCharCode(utf8Bytes[i]);
      }
      return `data:image/svg+xml;base64,${btoa(binary)}`;
    } catch (e) {
      console.error("Error in recolorSvgDataUrl:", e);
      return dataUrl;
    }
  };

  const handleRecolorSignature = (sigId: string, color: string) => {
    const updated = doc.signatures.map(s => {
      if (s.id === sigId) {
        return {
          ...s,
          image: recolorSvgDataUrl(s.image, color)
        };
      }
      return s;
    });
    onUpdateSignatures(updated);
  };

  const theme = DOCUMENT_THEMES.find((t) => t.id === doc.styleSettings.themeId) || DOCUMENT_THEMES[0];
  
  const spacingClass = "";
      
  const sizeClass = "";

  const customDragModifier = ({ transform, active }: any) => {
    if (!active || !active.data.current) return transform;
    
    const isElement = active.data.current.type === 'element';
    const obj = isElement ? active.data.current.element : active.data.current.signature;
    if (!obj) return transform;
    if (isElement && obj.isLocked) {
      return { ...transform, x: 0, y: 0 };
    }

    const targetPIdx = obj.pageIndex ?? 0;
    const { pageWidth, pageHeight } = getPageDimPx(targetPIdx);
    
    let x = transform.x;
    let y = transform.y;
    
    const startXpx = (obj.x / 100) * pageWidth;
    const startYpx = (obj.y / 100) * pageHeight;
    const width = obj.width || 0;
    const height = obj.height || 0;
    
    if (snapEnabled) {
      let newXpx = startXpx + x / zoom;
      let newYpx = startYpx + y / zoom;
      
      const excludeIds = new Set<string>(isElement ? [obj.id, ...selectedElementIds] : []);
      const snap = computeMagneticSnap(newXpx, newYpx, width, height, targetPIdx, excludeIds, 8);
      newXpx = snap.snappedXpx;
      newYpx = snap.snappedYpx;

      // Relaxed limits on visual drag to match drop limits
      const minX = -0.1 * pageWidth;
      const maxX = 1.1 * pageWidth;
      const minY = -0.1 * pageHeight;
      const maxY = 1.1 * pageHeight;
      newXpx = Math.max(minX, Math.min(maxX, newXpx));
      newYpx = Math.max(minY, Math.min(maxY, newYpx));

      x = (newXpx - startXpx) * zoom;
      y = (newYpx - startYpx) * zoom;
    }

    return { ...transform, x, y };
  };

  
  
  return (
    <DndContext sensors={sensors} autoScroll={false} onDragStart={handleDragStart} onDragEnd={handleDragEnd} onDragMove={handleDragMove} modifiers={[customDragModifier]}>
    <div className="flex flex-col h-full bg-slate-100 overflow-hidden relative">
      {isPageSorterOpen && (
        <PageSorterModal
          initialPages={pages}
          onClose={() => setIsPageSorterOpen(false)}
          onApply={(items) => handleContentChange(items)}
          onRepaginate={() => handleRepaginate()}
          t={t}
        />
      )}
      {showHistoryModal && (
        <HistoryModal
          versions={doc.versions || []}
          doc={doc}
          onClose={() => setShowHistoryModal(false)}
          onRestoreVersion={(version) => {
            if (onChangeDocument) {
              onChangeDocument({ 
                ...doc, 
                content: version.content, 
                elements: version.elements || [], 
                signatures: version.signatures || [],
                title: version.title || doc.title,
                coverImage: version.coverImage || doc.coverImage
              });
            }
          }}
        />
      )}
      {/* Global SVG Gradients Container */}
      <svg width="0" height="0" className="absolute pointer-events-none" style={{ position: "absolute", width: 0, height: 0 }}>
        <defs>
          <linearGradient id="grad-sunset" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ff416c" />
            <stop offset="100%" stopColor="#ff4b2b" />
          </linearGradient>
          <linearGradient id="grad-ocean" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#00c6ff" />
            <stop offset="100%" stopColor="#0072ff" />
          </linearGradient>
          <linearGradient id="grad-emerald" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#11998e" />
            <stop offset="100%" stopColor="#38ef7d" />
          </linearGradient>
          <linearGradient id="grad-royal" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#8e2de2" />
            <stop offset="100%" stopColor="#4a00e0" />
          </linearGradient>
          <linearGradient id="grad-gold" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#bf953f" />
            <stop offset="50%" stopColor="#fcf6ba" />
            <stop offset="100%" stopColor="#b38728" />
          </linearGradient>
          <linearGradient id="grad-cyber" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#f107a3" />
            <stop offset="100%" stopColor="#07f1ea" />
          </linearGradient>
          <linearGradient id="grad-cosmic" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#3a1c71" />
            <stop offset="50%" stopColor="#d76d77" />
            <stop offset="100%" stopColor="#ffaf7b" />
          </linearGradient>
          <linearGradient id="grad-aurora" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#2193b0" />
            <stop offset="100%" stopColor="#6dd5ed" />
          </linearGradient>
        </defs>
      </svg>

      <style>{`
        .editor-move-mode > * {
          cursor: move !important;
          user-select: none !important;
          -webkit-user-select: none !important;
        }
        .editor-move-mode > *:hover {
          outline: 2px dashed #10b981 !important;
          outline-offset: 2px;
        }
        .editor-move-mode-dragging {
          outline: 2px solid #10b981 !important;
          opacity: 0.75;
          z-index: 50;
          cursor: grabbing !important;
        }
        .canva-block-selected {
          outline: 2px solid #3b82f6 !important;
          outline-offset: 2px;
          z-index: 45;
        }
      `}</style>

      {/* Document Topbar */}
      <div className="relative w-full shrink-0 flex items-center bg-[#f0f6ff] border-b-2 border-blue-200/80 z-30 overflow-hidden shadow-xs">
        <button
          type="button"
          onClick={() => scrollTopbar('left')}
          className="hidden md:flex absolute left-1 z-40 h-8 w-6 items-center justify-center bg-white hover:bg-black text-black hover:text-white rounded-md border border-black shadow-[0_2px_8px_rgba(0,0,0,0.08)] cursor-pointer transition-colors"
          title="Faire défiler la barre vers la gauche"
        >
          <ChevronLeft size={15} />
        </button>

        <div 
          ref={topbarScrollRef}
          className="flex items-center flex-nowrap space-x-3 px-3 md:px-9 py-2.5 bg-[#f0f6ff] text-slate-900 shrink-0 overflow-x-auto scrollbar-none max-w-full w-full select-none"
          style={{ 
            WebkitOverflowScrolling: 'touch',
            overscrollBehaviorX: 'contain',
            touchAction: 'pan-x',
            transform: 'translateZ(0)',
            willChange: 'scroll-position, transform'
          }}
          onWheel={(e) => handleToolbarWheel(e, topbarScrollRef)}
        >
        <div className="flex items-center flex-nowrap space-x-2 md:space-x-3 shrink-0">
          {leftToolbarControls}
          <div className="flex items-center gap-1.5 shrink-0 px-2.5 py-1 bg-white hover:bg-slate-50 rounded-lg border border-slate-300 shadow-2xs focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-100 transition-all">
            <FileText size={14} className="text-blue-600 shrink-0" />
            <input
              type="text"
              value={doc.title || ""}
              onChange={(e) => {
                const val = e.target.value;
                if (onChangeTitle) onChangeTitle(val);
                if (onChangeDocument) onChangeDocument({ ...doc, title: val });
              }}
              placeholder="Nom du document..."
              className="bg-transparent text-xs font-semibold text-slate-800 placeholder-slate-400 outline-none w-28 sm:w-44 truncate focus:w-56 transition-all"
              title="Cliquer pour renommer ce document"
            />
          </div>
        </div>
        
        <div className="flex items-center flex-nowrap gap-2 sm:gap-2.5 shrink-0 button-section">

          {/* Contrôles de Zoom */}
          <div className="flex items-center gap-1.5 bg-[#f0f6ff] p-1 rounded-lg border border-blue-200 shadow-xs">
            <button 
              onClick={() => { isZoomManuallySet.current = true; setZoom(z => Math.max(0.1, z - 0.1)); }} 
              className="h-9 w-9 flex items-center justify-center rounded-lg bg-white text-black hover:bg-black hover:text-white border border-black/20 font-bold transition-all cursor-pointer shrink-0 shadow-[0_1px_3px_rgba(0,0,0,0.08)]"
              title={t("common.zoomOut")}
            >
              <Minus size={13} />
            </button>
            <input 
              type="range" 
              min="0.1" max="3" step="0.05" 
              value={zoom} 
              onChange={(e) => { isZoomManuallySet.current = true; setZoom(parseFloat(e.target.value)); }}
              className="w-16 sm:w-20 accent-black h-1.5 bg-slate-200 rounded-full appearance-none cursor-pointer mx-1"
              title={`Zoom ${Math.round(zoom * 100)}%`}
            />
            <span className="text-[10px] sm:text-xs font-extrabold text-black text-right select-none shrink-0 mr-1" style={{ minWidth: "38px" }}>
              {Math.round(zoom * 100)}%
            </span>
            <button 
              onClick={() => { isZoomManuallySet.current = true; setZoom(z => Math.min(3, z + 0.1)); }} 
              className="h-9 w-9 flex items-center justify-center rounded-lg bg-white text-black hover:bg-black hover:text-white border border-black/20 font-bold transition-all cursor-pointer shrink-0 shadow-[0_1px_3px_rgba(0,0,0,0.08)]"
              title={t("common.zoomIn")}
            >
              <Plus size={13} />
            </button>
          </div>

          {/* Undo / Redo Actions Group */}
          {!isPreviewMode && (
            <div className="flex items-center gap-2 bg-[#f0f6ff] p-1 rounded-xs border border-blue-200">
              <button
                onClick={handleUndo}
                disabled={historyPointer <= 0}
                className={`h-9 w-9 flex items-center justify-center rounded-xs transition-all border border-black shadow-[0_1px_3px_rgba(0,0,0,0.12)] ${
                  historyPointer > 0
                    ? "bg-white text-black hover:bg-black hover:text-white cursor-pointer"
                    : "bg-white text-slate-300 opacity-50 cursor-not-allowed"
                }`}
                title={t("common.undoShortcut")}
              >
                <Undo size={14} />
              </button>
              <button
                onClick={handleRedo}
                disabled={historyPointer >= history.length - 1}
                className={`h-9 w-9 flex items-center justify-center rounded-xs transition-all border border-black shadow-[0_1px_3px_rgba(0,0,0,0.12)] ${
                  historyPointer < history.length - 1
                    ? "bg-white text-black hover:bg-black hover:text-white cursor-pointer"
                    : "bg-white text-slate-300 opacity-50 cursor-not-allowed"
                }`}
                title={t("common.redoShortcut")}
              >
                <Redo size={14} />
              </button>
            </div>
          )}

          {/* Magnetic Alignment Snap Guides Toggle 🧲 */}
          {!isPreviewMode && (
            <button
              type="button"
              onClick={() => setSnapEnabled((prev) => !prev)}
              className={`h-9 px-2.5 rounded-xs border transition-all cursor-pointer flex items-center gap-1.5 text-xs font-bold shadow-[0_1px_3px_rgba(0,0,0,0.12)] ${
                snapEnabled
                  ? "bg-indigo-600 text-white border-indigo-700 hover:bg-indigo-700"
                  : "bg-white text-slate-700 border-black/30 hover:bg-slate-100"
              }`}
              title={
                snapEnabled
                  ? "Guides d'alignement magnétique activés (cliquer pour désactiver)"
                  : "Activer les guides d'alignement magnétique"
              }
            >
              <span>🧲</span>
              <span className="hidden md:inline">Magnétisme</span>
            </button>
          )}

          {/* Saisie Vocale Button 🎙️ */}
          {!isPreviewMode && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={handleToggleVoice}
              className={`h-9 px-3 rounded-xs border border-black transition-all cursor-pointer flex items-center gap-1.5 shadow-[0_1px_3px_rgba(0,0,0,0.12)] ${
                isVoiceListening
                  ? "bg-black text-white"
                  : "bg-white text-black hover:bg-black hover:text-white"
              }`}
              title={
                isVoiceListening
                  ? "Saisie vocale active (Cliquer pour arrêter)"
                  : "Saisie vocale intelligente (Dictée)"
              }
            >
              <Mic size={15} className={isVoiceListening ? "animate-bounce" : ""} />
              <span className="text-xs font-bold hidden sm:inline">Dictée</span>
            </button>
          )}
          {/* Lecture Audio Controls 🔊 */}
          {!isPreviewMode && (
            <div className="flex items-center space-x-1 mr-1 bg-slate-100 rounded-lg border border-slate-200 p-0.5 transition-all">
              {!showAudioTools && speakState === 'idle' ? (
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setShowAudioTools(true)}
                    className="p-1.5 rounded hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer"
                    title="Outils de lecture audio"
                  >
                    <Volume2 size={14} />
                  </button>
              ) : (
                  <>
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          setShowAudioTools(false);
                          if (speakState !== 'idle') {
                              voiceService.stopSpeaking();
                          }
                        }}
                        className="p-1.5 rounded hover:bg-slate-200 text-slate-500 transition-colors cursor-pointer mr-1"
                        title="Fermer les outils audio"
                      >
                        <X size={14} />
                      </button>

                      {speakState === 'playing' ? (
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={handlePauseSpeak}
                            className="p-1.5 rounded bg-blue-100 hover:bg-blue-200 text-blue-700 transition-colors cursor-pointer"
                            title="Mettre en pause"
                          >
                            <Pause size={16} fill="currentColor" />
                          </button>
                      ) : speakState === 'paused' ? (
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={handleResumeSpeak}
                            className="p-1.5 rounded bg-orange-100 hover:bg-orange-200 text-orange-700 transition-colors cursor-pointer"
                            title="Reprendre la lecture"
                          >
                            <Play size={16} fill="currentColor" />
                          </button>
                      ) : (
                          <div className="flex items-center space-x-1">
                            <button
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => handlePlayPage(activePageIndexLocal)}
                              className="p-1 rounded bg-blue-50 hover:bg-blue-100 text-blue-700 transition-colors cursor-pointer flex items-center space-x-1 px-2 border border-blue-200"
                              title={`Lire la page actuelle (${activePageIndexLocal + 1})`}
                            >
                              <Play size={13} fill="currentColor" /> <span className="text-[10px] font-bold">PAGE {activePageIndexLocal + 1}</span>
                            </button>
                            <button
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={handlePlaySpeak}
                              className="p-1 rounded hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer flex items-center space-x-1 px-2"
                              title="Lire tout le document"
                            >
                              <Play size={13} /> <span className="text-[10px] font-bold">TOUT</span>
                            </button>
                          </div>
                      )}

                      {speakState !== 'idle' && (
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={handleStopSpeak}
                            className="p-1.5 rounded hover:bg-slate-200 text-red-600 transition-colors cursor-pointer"
                            title="Arrêter la lecture"
                          >
                            <Square size={16} fill="currentColor" />
                          </button>
                      )}
                      
                      <div className="flex items-center px-1" title="Volume">
                          <input 
                              type="range" 
                              min="0" 
                              max="1" 
                              step="0.1" 
                              value={speakVolume} 
                              onChange={handleVolumeChange}
                              className="w-16 h-1.5 bg-slate-300 rounded-lg appearance-none cursor-pointer accent-blue-600"
                          />
                      </div>
                      <div className="flex items-center px-1 border-l border-slate-300 ml-1">
                          <select
                              value={speakRate}
                              onChange={handleRateChange}
                              className="bg-transparent text-xs font-medium text-slate-700 outline-none cursor-pointer"
                              title="Vitesse de lecture"
                          >
                              <option value={0.5}>0.5x</option>
                              <option value={1}>1x</option>
                              <option value={1.5}>1.5x</option>
                              <option value={2}>2x</option>
                          </select>
                      </div>
                  </>
              )}
            </div>
          )}

          {/* Bouton Visuel dédié pour afficher/activer le cadre Visuel */}
          {!isPreviewMode && (
            <button
              type="button"
              onClick={() => {
                if (onChangeDocument) {
                  const nextVisual = !isExplicitVisualFrame;
                  const currentStyle = doc.styleSettings || {
                    font: "Inter",
                    fontSize: "14px",
                    lineSpacing: "normal",
                    margins: "standard",
                    themeId: "default"
                  };
                  const targetW = nextVisual
                    ? (Number(currentStyle.visualWidth) > 0 ? Number(currentStyle.visualWidth) : 1080)
                    : 800;
                  const targetH = nextVisual
                    ? (Number(currentStyle.visualHeight) > 0 ? Number(currentStyle.visualHeight) : 1080)
                    : 1122;
                  const totalPagesCount = Math.max(1, pages.length, doc.pageDimensions?.length || 0);
                  const updatedPageDims = Array.from({ length: totalPagesCount }, () => ({ width: targetW, height: targetH }));
                  isZoomManuallySet.current = false;
                  onChangeDocument({
                    ...doc,
                    type: nextVisual ? "Visuel" : "Document",
                    pageDimensions: updatedPageDims,
                    styleSettings: {
                      ...currentStyle,
                      isVisualMode: nextVisual,
                      visualWidth: targetW,
                      visualHeight: targetH,
                      visualFormat: nextVisual ? (currentStyle.visualFormat || "custom") : "a4"
                    }
                  });
                  setTimeout(() => {
                    calculateFitZoom("page", false, targetW, targetH);
                  }, 25);
                }
              }}
              className={`h-9 px-3 rounded-xs border transition-all cursor-pointer flex items-center gap-1.5 text-xs font-bold shadow-[0_1px_3px_rgba(0,0,0,0.12)] shrink-0 ${
                isExplicitVisualFrame
                  ? "bg-blue-600 text-white border-blue-700 hover:bg-blue-700 ring-2 ring-blue-300"
                  : "bg-white text-black border-black hover:bg-black hover:text-white"
              }`}
              title={
                isExplicitVisualFrame
                  ? "Cadre Visuel actif (cliquer pour revenir au mode Document standard)"
                  : "Afficher le cadre Visuel redimensionnable"
              }
            >
              <span>🖼️</span>
              <span>Visuel</span>
            </button>
          )}

          {/* Format & Dimensions Selector (Compact Light Visual Cards Popover + Custom Dimensions) */}
          {!isPreviewMode && (
            <div className="relative flex items-center gap-1.5 bg-slate-100/90 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 shrink-0">
              <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200 whitespace-nowrap">📐 Format :</span>
              {(() => {
                const curW = Number(doc.styleSettings?.visualWidth) || (doc.type === "Visuel" ? 1080 : 800);
                const curH = Number(doc.styleSettings?.visualHeight) || (doc.type === "Visuel" ? 1080 : 1122);
                const matchedPreset =
                  EDITOR_FORMAT_PRESETS.find((p) => p.id === activeFormatPresetId && p.w === curW && p.h === curH) ||
                  EDITOR_FORMAT_PRESETS.find((p) => p.w === curW && p.h === curH);

                return (
                  <>
                    <button
                      type="button"
                      data-no-dark-click="true"
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowFormatPopover((prev) => !prev);
                      }}
                      className={`border text-xs font-extrabold rounded-md px-2.5 py-1 outline-none cursor-pointer max-w-[180px] truncate shrink-0 inline-flex items-center gap-1.5 shadow-2xs transition-all ${
                        showFormatPopover
                          ? "bg-blue-600 border-blue-600 text-white ring-2 ring-blue-300"
                          : "bg-white hover:bg-slate-50 border-slate-300 hover:border-blue-400 text-slate-800"
                      }`}
                      title="Choisir un format prédéfini (Carte de visite, Flyer, YouTube, TikTok, Short, Story, Bannière, A4...)"
                    >
                      <span>{matchedPreset ? `${matchedPreset.icon} ${matchedPreset.label}` : `📐 ${curW}×${curH}`}</span>
                      <span className={`text-[10px] ${showFormatPopover ? "text-blue-100" : "text-slate-400"}`}>▾</span>
                    </button>
                  </>
                );
              })()}

              {/* Quick Width & Height manual inputs */}
              <div className="flex items-center gap-1 pl-1 border-l border-slate-200 dark:border-slate-700">
                <input
                  type="number"
                  min="200"
                  max="4000"
                  value={doc.styleSettings?.visualWidth || (doc.type === "Visuel" ? 1080 : 800)}
                  onChange={(e) => {
                    const val = Math.max(100, Math.min(4000, Number(e.target.value) || 800));
                    const curH = Number(doc.styleSettings?.visualHeight) || (doc.type === "Visuel" ? 1080 : 1122);
                    if (onChangeDocument) {
                      const currentStyle = doc.styleSettings || {
                        font: "Inter",
                        fontSize: "14px",
                        lineSpacing: "normal",
                        margins: "standard",
                        themeId: "default"
                      };
                      const stretchedPages = stretchTemplatePagesToDimensions(pages, val, curH);
                      const totalPagesCount = Math.max(1, stretchedPages.length, doc.pageDimensions?.length || 0);
                      const updatedPageDims = Array.from({ length: totalPagesCount }, () => ({ width: val, height: curH }));
                      isZoomManuallySet.current = false;
                      onChangeDocument({
                        ...doc,
                        content: JSON.stringify(stretchedPages),
                        pageDimensions: updatedPageDims,
                        styleSettings: {
                          ...currentStyle,
                          isVisualMode: isExplicitVisualFrame,
                          visualWidth: val,
                          visualHeight: curH
                        }
                      });
                      setRepaginateToken((t) => t + 1);
                      setTimeout(() => {
                        calculateFitZoom("page", false, val, curH);
                      }, 20);
                    }
                  }}
                  className="w-14 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded px-1.5 py-0.5 text-xs text-center font-mono font-bold outline-none focus:ring-1 focus:ring-blue-500"
                  title="Largeur en pixels (px)"
                />
                <span className="text-[10px] font-bold text-slate-400">×</span>
                <input
                  type="number"
                  min="200"
                  max="4000"
                  value={doc.styleSettings?.visualHeight || (doc.type === "Visuel" ? 1080 : 1122)}
                  onChange={(e) => {
                    const val = Math.max(100, Math.min(4000, Number(e.target.value) || 1122));
                    const curW = Number(doc.styleSettings?.visualWidth) || (doc.type === "Visuel" ? 1080 : 800);
                    if (onChangeDocument) {
                      const currentStyle = doc.styleSettings || {
                        font: "Inter",
                        fontSize: "14px",
                        lineSpacing: "normal",
                        margins: "standard",
                        themeId: "default"
                      };
                      const stretchedPages = stretchTemplatePagesToDimensions(pages, curW, val);
                      const totalPagesCount = Math.max(1, stretchedPages.length, doc.pageDimensions?.length || 0);
                      const updatedPageDims = Array.from({ length: totalPagesCount }, () => ({ width: curW, height: val }));
                      isZoomManuallySet.current = false;
                      onChangeDocument({
                        ...doc,
                        content: JSON.stringify(stretchedPages),
                        pageDimensions: updatedPageDims,
                        styleSettings: {
                          ...currentStyle,
                          isVisualMode: isExplicitVisualFrame,
                          visualWidth: curW,
                          visualHeight: val
                        }
                      });
                      setRepaginateToken((t) => t + 1);
                      setTimeout(() => {
                        calculateFitZoom("page", false, curW, val);
                      }, 20);
                    }
                  }}
                  className="w-14 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded px-1.5 py-0.5 text-xs text-center font-mono font-bold outline-none focus:ring-1 focus:ring-blue-500"
                  title="Hauteur en pixels (px)"
                />
                <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">px</span>
              </div>
            </div>
          )}

          {!isPreviewMode && (
            <>
            <button
              onClick={() => handleRepaginate()}
              className="flex items-center space-x-1.5 px-3 h-9 bg-white text-black hover:bg-black hover:text-white border border-black rounded-xs transition-colors text-xs font-bold shadow-[0_1px_3px_rgba(0,0,0,0.12)] cursor-pointer"
              title={t("common.autoDistributeOverflowText")}
            >
              <Sparkles size={14} />
              <span className="hidden sm:inline">Répartir le Texte</span>
              <span className="inline sm:hidden">Répartir</span>
            </button>
            
            <button
              onClick={handleCorrectDocument}
              disabled={isCorrecting}
              className="flex items-center space-x-1.5 px-3 h-9 bg-white text-black hover:bg-black hover:text-white border border-black rounded-xs transition-colors text-xs font-bold shadow-[0_1px_3px_rgba(0,0,0,0.12)] cursor-pointer"
              title={t("common.autoCorrectDocumentHint")}
            >
              {isCorrecting ? <Loader2 size={14} className="animate-spin" /> : <SpellCheck size={14} />}
              <span className="hidden sm:inline">Correcteur</span>
              <span className="inline sm:hidden">Corriger</span>
            </button>
            </>
          )}

          {/* PDF Multi-page Append Button */}
          {onOpenPdfImport && !isPreviewMode && (
            <button
              type="button"
              onClick={onOpenPdfImport}
              className="flex items-center space-x-1.5 px-3 h-9 bg-white text-black hover:bg-black hover:text-white border border-black rounded-xs transition-all text-xs font-bold cursor-pointer shadow-[0_1px_3px_rgba(0,0,0,0.12)]"
              title="Ajouter d'autres documents PDF à ce document (ex: justificatifs, pièces administratives)"
            >
              <FileText size={14} />
              <span className="hidden sm:inline">Ajouter PDF</span>
              <span className="inline sm:hidden">+ PDF</span>
            </button>
          )}

          {/* Internal Links & Bookmarks Interactive Controls */}
          {!isPreviewMode && (
            <>

              <button
                type="button"
                onClick={() => {
                  if (selectedElementIds.length === 1) {
                    setLinkModalElementId(selectedElementIds[0]);
                  } else {
                    const sel = window.getSelection();
                    if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
                      setLinkSelection(sel.getRangeAt(0).cloneRange());
                    }
                    setShowLinkPrompt(true);
                  }
                }}
                className="flex items-center space-x-1.5 px-2.5 sm:px-3 h-8 sm:h-9 bg-white text-black hover:bg-black hover:text-white border border-black rounded-xs transition-colors text-xs font-bold cursor-pointer shadow-[0_1px_3px_rgba(0,0,0,0.12)]"
                title="Ajouter ou modifier un lien interne (page/section) ou externe (URL) sur l'élément sélectionné"
              >
                <Link size={13} />
                <span>Lien</span>
              </button>
            </>
          )}

          {/* Flybook moved to Tools ("Outils") per user request */}

          {/* Cover Generation Button */}
          {!isPreviewMode && (
            <button
              onClick={openCoverModal}
              disabled={isGeneratingCover}
              className="flex items-center space-x-1.5 px-3 h-9 bg-white text-black hover:bg-black hover:text-white border border-black rounded-xs transition-colors text-xs font-bold cursor-pointer shadow-[0_1px_3px_rgba(0,0,0,0.12)]"
              title={t("common.generateOrChooseCover")}
            >
              {isGeneratingCover ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
              <span className="hidden sm:inline">{doc.coverImage ? "Changer Couverture" : "Couverture IA"}</span>
              <span className="inline sm:hidden">{doc.coverImage ? "Change." : "Couv. IA"}</span>
            </button>
          )}

          {isPreviewMode ? (
            <button
              onClick={() => setIsPreviewMode(false)}
              className="flex items-center space-x-1.5 px-3 h-9 bg-white text-black hover:bg-black hover:text-white border border-black rounded-xs transition-colors text-xs font-bold shadow-[0_1px_3px_rgba(0,0,0,0.12)] cursor-pointer"
            >
              <X size={14} />
              <span className="hidden sm:inline">Fermer l'aperçu</span>
              <span className="inline sm:hidden">Fermer</span>
            </button>
          ) : (
            <>
              <button
                onClick={() => setIsPreviewMode(true)}
                className="flex items-center space-x-1.5 px-3 h-9 bg-white text-black hover:bg-black hover:text-white border border-black rounded-xs transition-colors text-xs font-bold shadow-[0_1px_3px_rgba(0,0,0,0.12)] cursor-pointer"
              >
                <Eye size={14} />
                <span>{t("common.preview")}</span>
              </button>
            </>
          )}

          <button
            onClick={() => window.print()}
            className="flex items-center space-x-1.5 px-3 h-9 bg-white text-black hover:bg-black hover:text-white border border-black rounded-xs transition-colors text-xs font-bold cursor-pointer shadow-[0_1px_3px_rgba(0,0,0,0.12)]"
            title={t("common.printOrSavePdfHint")}
          >
            <Printer size={14} />
            <span className="hidden sm:inline">Imprimer</span>
            <span className="inline sm:hidden">Imprimer</span>
          </button>

          {onOpenSimplifySign && (
            <button
              type="button"
              onClick={onOpenSimplifySign}
              className="h-8 px-3 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-bold rounded-lg transition-all flex items-center space-x-1.5 shadow-sm cursor-pointer whitespace-nowrap shrink-0"
              title="Signer ou apposer un cachet avec Simplify Sign"
            >
              <span>✍️</span>
              <span>Simplify Sign</span>
            </button>
          )}

          {onSendToMailMerge && (
            <button
              type="button"
              onClick={() => onSendToMailMerge(doc)}
              className="h-8 px-3 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-bold rounded-lg transition-all flex items-center space-x-1.5 shadow-sm cursor-pointer whitespace-nowrap shrink-0"
              title="Utiliser ce document personnalisé comme modèle dans Publipostage"
            >
              <span>📮</span>
              <span>Publipostage</span>
            </button>
          )}

          <div className="flex items-center gap-1.5">
              {isExporting && (
                <button
                  onClick={handleCancelActiveExport}
                  className="flex items-center space-x-1 px-2 py-1.5 bg-red-100 hover:bg-red-200 text-red-600 rounded-md transition-colors text-xs font-bold shadow-sm cursor-pointer"
                  title={t("common.cancelDownload")}
                >
                  <X size={14} />
                </button>
              )}
              <ExportMenu 
                onExport={handleExport}
                onOpenCustomExportModal={() => setIsExportCardModalOpen(true)}
                onCancelExport={handleCancelActiveExport}
                isExporting={isExporting}
                progressText={exportProgress}
                documentName={doc.title || "Document"}
                hasSelectedElement={selectedElementIds.length === 1 || !!selectedSigId}
                selectedElementName={
                  selectedElementIds.length === 1 
                    ? ((doc.elements || []).find(e => e.id === selectedElementIds[0])?.type === 'image' ? 'Image' :
                       (doc.elements || []).find(e => e.id === selectedElementIds[0])?.type === 'table' ? 'Tableau' :
                       (doc.elements || []).find(e => e.id === selectedElementIds[0])?.type === 'shape' ? 'Forme / SVG' : 'Texte')
                    : (selectedSigId ? 'Signature / Cachet' : 'Élément')
                }
                totalElementsCount={(doc.elements?.length || 0) + (doc.signatures?.length || 0)}
              />
            </div>
          {rightToolbarControls}
        </div>
        </div>

        <button
          type="button"
          onClick={() => scrollTopbar('right')}
          className="hidden md:flex absolute right-1 z-40 h-8 w-6 items-center justify-center bg-white/95 dark:bg-slate-800/95 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 rounded-md border border-slate-200 dark:border-slate-700 shadow-sm cursor-pointer transition-colors"
          title="Faire défiler la barre vers la droite"
        >
          <ChevronRight size={15} />
        </button>
      </div>

      {/* Format Cards Popover rendered outside overflow-hidden / transform:translateZ(0) topbar */}
      {showFormatPopover && !isPreviewMode && (() => {
        const curW = Number(doc.styleSettings?.visualWidth) || (doc.type === "Visuel" ? 1080 : 800);
        const curH = Number(doc.styleSettings?.visualHeight) || (doc.type === "Visuel" ? 1080 : 1122);
        return (
          <>
            <div
              className="fixed inset-0 z-[9998] bg-slate-900/10"
              onClick={() => setShowFormatPopover(false)}
            />
            <div
              onClick={(e) => e.stopPropagation()}
              className="fixed left-2 right-2 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 top-14 sm:w-[490px] max-h-[78vh] overflow-y-auto bg-white border border-slate-200 rounded-2xl shadow-2xl p-3.5 z-[9999] animate-fade-in"
            >
              <div className="flex items-center justify-between pb-2.5 mb-2.5 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-extrabold text-slate-900">📐 Formats Prédéfinis</span>
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 text-[10px] font-bold text-slate-600">
                    {EDITOR_FORMAT_PRESETS.length} formats
                  </span>
                </div>
                <button
                  type="button"
                  data-no-dark-click="true"
                  onClick={() => setShowFormatPopover(false)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <X size={14} />
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {EDITOR_FORMAT_PRESETS.map((preset) => {
                  const isSelected =
                    (activeFormatPresetId === preset.id && curW === preset.w && curH === preset.h) ||
                    (!activeFormatPresetId && curW === preset.w && curH === preset.h && preset.id !== "short" && preset.id !== "tiktok");

                  return (
                    <button
                      key={preset.id}
                      type="button"
                      data-no-dark-click="true"
                      onClick={() => {
                        setActiveFormatPresetId(preset.id);
                        setShowFormatPopover(false);
                        const newW = preset.w;
                        const newH = preset.h;
                        const isVis =
                          preset.isVis || Boolean(doc.type === "Visuel" || hasAnyRealPdfBackground);

                        if (onChangeDocument) {
                          const currentStyle = doc.styleSettings || {
                            font: "Inter",
                            fontSize: "14px",
                            lineSpacing: "normal",
                            margins: "standard",
                            themeId: "default",
                          };
                          const stretchedPages = stretchTemplatePagesToDimensions(pages, newW, newH);
                          const totalPagesCount = Math.max(
                            1,
                            stretchedPages.length,
                            doc.pageDimensions?.length || 0
                          );
                          const updatedPageDims = Array.from({ length: totalPagesCount }, () => ({
                            width: newW,
                            height: newH,
                          }));
                          isZoomManuallySet.current = false;
                          onChangeDocument({
                            ...doc,
                            content: JSON.stringify(stretchedPages),
                            pageDimensions: updatedPageDims,
                            styleSettings: {
                              ...currentStyle,
                              isVisualMode: isVis,
                              visualWidth: newW,
                              visualHeight: newH,
                            },
                          });
                          setRepaginateToken((t) => t + 1);
                          setTimeout(() => {
                            calculateFitZoom(
                              preset.id === "a4" || preset.id === "us-letter" ? "width" : "page",
                              false,
                              newW,
                              newH
                            );
                          }, 25);
                        }
                      }}
                      className={`p-2 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
                        isSelected
                          ? "bg-slate-900 border-slate-900 text-white shadow-sm"
                          : "bg-white hover:bg-slate-50 border-slate-200/90 hover:border-blue-400 text-slate-900 shadow-2xs"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 mb-0.5">
                        <span
                          className={`text-[10px] px-1 py-0.5 rounded font-bold ${
                            isSelected ? "bg-white/15 text-white" : "bg-slate-100 text-slate-700"
                          }`}
                        >
                          {preset.icon}
                        </span>
                        {preset.badge && (
                          <span className="px-1.5 py-0.5 rounded-full bg-indigo-600 text-white text-[7px] font-extrabold tracking-wider uppercase">
                            {preset.badge}
                          </span>
                        )}
                      </div>
                      <div
                        className={`text-[11px] font-extrabold leading-tight truncate ${
                          isSelected ? "text-white" : "text-slate-900"
                        }`}
                      >
                        {preset.label}
                      </div>
                      <div
                        className={`text-[9px] font-mono mt-0.5 ${
                          isSelected ? "text-slate-300" : "text-slate-400"
                        }`}
                      >
                        {preset.w} × {preset.h} px
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        );
      })()}

      {/* Helper notice if stamp active */}
      {activeSignatureId && (
        <div className="bg-gradient-to-r from-blue-50 to-indigo-50 border-b border-blue-200 py-1.5 px-4 shrink-0 z-10 flex items-center justify-between gap-3 animate-fade-in shadow-sm w-full select-none relative">
          <div className="flex items-center gap-3 w-full overflow-x-auto scrollbar-thin scrollbar-thumb-slate-200 py-1 flex-nowrap pr-2">
            
            {/* The Text Column - single-line */}
            <div className="flex items-center space-x-2 shrink-0">
              <span className="flex h-2 w-2 rounded-full bg-blue-500 animate-pulse shrink-0" />
              <span className="text-[11px] font-extrabold text-blue-900 uppercase tracking-wider whitespace-nowrap">
                ✍️ Signature Active :
              </span>
              <span className="text-[11px] font-semibold text-slate-600 whitespace-nowrap">
                Cliquez directement sur le document pour la poser ou la déplacer.
              </span>
            </div>

            <div className="h-5 w-px bg-slate-200 shrink-0" />

            {/* The Buttons Column - single-line */}
            <div className="flex items-center gap-2 shrink-0 flex-nowrap">
              <div className="flex items-center space-x-1.5 bg-white border border-slate-200 rounded-lg h-8 px-2.5">
                <span className="text-[10px] font-bold text-slate-500 uppercase">Page :</span>
                <select
                  value={selectedPageToSign}
                  onChange={(e) => {
                    const pIdx = Number(e.target.value);
                    setSelectedPageToSign(pIdx);
                    // Scroll to page
                    setTimeout(() => {
                      const wrapper = document.getElementById("document-wrapper");
                      if (wrapper) {
                        const pagesEls = wrapper.querySelectorAll("[id^='document-page-container-']");
                        if (pagesEls && pagesEls[pIdx]) {
                          pagesEls[pIdx].scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
                        }
                      }
                    }, 50);
                  }}
                  className="bg-transparent text-slate-800 text-[11px] font-bold outline-none cursor-pointer"
                >
                  {pages.map((_, pIdx) => (
                    <option key={pIdx} value={pIdx}>
                      Page {pIdx + 1}
                    </option>
                  ))}
                </select>
              </div>

              <button
                onClick={() => {
                  if (onClearActiveSignature) onClearActiveSignature();
                }}
                className="h-8 px-3.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg transition-all shadow-sm flex items-center space-x-1.5 uppercase tracking-wider cursor-pointer whitespace-nowrap"
              >
                <span>{t("common.validateAndLock")}</span>
              </button>

              <div className="h-5 w-px bg-slate-200 shrink-0" />

              <input
                type="file"
                ref={fileTemplateInputRef}
                onChange={() => {}}
                accept=".json"
                className="hidden"
              />
              
              <button
                type="button"
                onClick={() => fileTemplateInputRef.current?.click()}
                className="h-8 px-3 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-bold rounded-lg transition-all flex items-center space-x-1.5 cursor-pointer shadow-sm whitespace-nowrap"
                title={t("common.importPageTemplateJson")}
              >
                <Upload size={11} className="text-slate-500" />
                <span>{t("common.importTemplate")}</span>
              </button>

              <button
                type="button"
                onClick={() => {}}
                className="h-8 px-3 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-bold rounded-lg transition-all flex items-center space-x-1.5 cursor-pointer shadow-sm whitespace-nowrap"
                title={t("common.exportPageTemplateJson")}
              >
                <FileDown size={11} className="text-slate-500" />
                <span>{t("common.downloadTemplate")}</span>
              </button>

              
              <button
                type="button"
                onClick={() => handleExport('pdf-current' as any)}
                className="h-8 px-3 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold rounded-lg transition-all flex items-center space-x-1.5 shadow-sm cursor-pointer whitespace-nowrap"
                title={t("common.downloadPage")}
              >
                <FileDown size={11} className="text-rose-500" />
                <span className="hidden sm:inline">PDF</span>
              </button>
              <button
                type="button"
                onClick={() => handleExport('docx')}
                className="h-8 px-3 bg-cyan-50 hover:bg-cyan-100 text-cyan-700 border border-cyan-200 text-xs font-bold rounded-lg transition-all flex items-center space-x-1.5 shadow-sm cursor-pointer whitespace-nowrap"
                title={t("common.exportWord")}
              >
                <FileDown size={11} className="text-cyan-500" />
                <span className="hidden sm:inline">Word</span>
              </button>
              <button
                type="button"
                onClick={() => handleExport('excel')}
                className="h-8 px-3 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-bold rounded-lg transition-all flex items-center space-x-1.5 shadow-sm cursor-pointer whitespace-nowrap"
                title={t("common.exportExcel")}
              >
                <FileDown size={11} className="text-emerald-500" />
                <span className="hidden sm:inline">Excel</span>
              </button>
              <button
                type="button"
                onClick={() => handleExport('png-current')}
                className="h-8 px-3 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-bold rounded-lg transition-all flex items-center space-x-1.5 shadow-sm cursor-pointer whitespace-nowrap"
                title={t("common.downloadPageImage")}
              >
                <ImageIcon size={11} className="text-blue-500" />
                <span className="hidden sm:inline">PNG</span>
              </button>

            </div>

          </div>
        </div>
      )}




      {/* Editor Main Canvas Wrapper */}
      <div className="flex-1 flex flex-row overflow-hidden relative">
        {/* Canva Pro sidebar on the left side */}
        {!isPreviewMode && !isFullscreen && isDesignSidebarOpen && (
          <div className="relative w-[280px] sm:w-[320px] max-w-[85vw] h-full border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0 shadow-lg flex flex-col z-40 animate-fade-in">
            <button 
              onClick={() => setIsDesignSidebarOpen(false)}
              className="absolute top-3 right-3 w-7 h-7 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg shadow-xs flex items-center justify-center text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-200 dark:hover:bg-slate-700 z-50 cursor-pointer transition-all"
              title={t("common.hideMenu")}
            >
              <ChevronLeft size={16} />
            </button>
            <React.Suspense fallback={<div className="p-4 text-xs text-slate-400">Chargement...</div>}>
              <CanvaProPanel
                activePageIndex={activePageIndexLocal}
                totalPages={pages.length}
                selectedBlockId={selectedElementIds[0]}
                onAddTextBox={handleAddNewTextBox}
                onAddShape={handleAddNewShape}
                onAddImage={handleAddNewImage}
                onUpdateBlockStyle={updateSelectedElementStyle}
                selectedBlockType={selectedElementIds.length === 1 ? ((doc.elements || []).find(e => e.id === selectedElementIds[0])?.type || null) : null}
                pageBackground={doc.pageBackgrounds?.[activePageIndexLocal] || "#ffffff"}
                onUpdatePageBackground={(color) => handleUpdatePageBackground(activePageIndexLocal, color)}
                onAddTable={handleAddNewTable}
                selectedBlockContent={selectedElementIds.length === 1 ? ((doc.elements || []).find(e => e.id === selectedElementIds[0])?.content || "") : undefined}
                onEditTableMode={() => { if (selectedElementIds.length > 0) setEditingTableElementId(selectedElementIds[0]); }}
                smartDocument={doc}
                onUpdateStyle={onUpdateStyle}
                onChangeDocument={onChangeDocument}
                onTriggerSave={() => { if (onChangeDocument) onChangeDocument(doc); }}
              />
            </React.Suspense>
          </div>
        )}

        {!isPreviewMode && !isFullscreen && !isDesignSidebarOpen && (
          <div className="relative w-14 sm:w-16 h-full bg-slate-50/95 dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 shrink-0 shadow-xs flex flex-col z-30 select-none">
            {/* Header with Arrow to open Design & Elements menu */}
            <div className="p-1.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-center bg-white dark:bg-slate-900/90 shrink-0">
              <button 
                onClick={() => setIsDesignSidebarOpen(true)}
                className="w-7 h-7 bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-900/40 border border-slate-200 dark:border-slate-700 rounded-lg shadow-2xs flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer transition-all"
                title={t("common.showDesignElements")}
              >
                <ChevronRight size={15} />
              </button>
            </div>

            {/* Virtualized & Memoized list of page thumbnails */}
            <div className="flex-1 overflow-y-auto p-1.5 space-y-2.5 scrollbar-thin scrollbar-thumb-slate-300 dark:scrollbar-thumb-slate-700">
              {pages.map((_, idx) => (
                <MemoizedPageThumbnailItem
                  key={`lateral-page-thumb-${idx}`}
                  idx={idx}
                  isActive={idx === activePageIndexLocal}
                  pageBg={doc.pageBackgrounds?.[idx]}
                  onSelectPage={handleSelectThumbnailPage}
                />
              ))}

              {/* Add Blank Page button matching thumbnail width */}
              <div className="pt-1 pb-2 flex justify-center">
                <button
                  type="button"
                  onClick={handleAddPage}
                  className="w-11 sm:w-12 h-8 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:border-blue-500 hover:text-blue-600 text-slate-500 flex items-center justify-center shadow-2xs transition-all cursor-pointer"
                  title="Ajouter une page vierge"
                >
                  <Plus size={14} />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Workspace area on the right side */}
        <div 
          id="document-wrapper"
          className="flex-1 overflow-x-auto overflow-y-auto bg-slate-100 dark:bg-slate-900/90 flex flex-col select-text relative"
          onClick={(e) => {
            // If we click in the empty space ("dans le vide"), deselect any active Cadrage / element
            const target = e.target as HTMLElement;
            if (
              typeof target.closest !== "function" ||
              (!target.closest("[data-block-id]") &&
                !target.closest("#floating-element-toolbar") &&
                !target.closest("[data-tpl-cadrage-ui]"))
            ) {
              setSelectedElementIds([]);
              setEditingShapeId(null);
              setEditingTextId(null);
              document.querySelectorAll(".canva-block-selected").forEach((el) => el.classList.remove("canva-block-selected"));
            }
            if (
              typeof target.closest === "function" &&
              !target.closest("[data-tpl-cadrage-ui]") &&
              !target.closest("[id^='document-page-inner-container-']")
            ) {
              setSelectedTplLayerInfo(null);
              setSelectedSigId(null);
            }
          }}
        >
          {/* Floating Contextual Toolbar Attached to Selected Element or Signature */}
          {floatingToolbarPos && !isPreviewMode && !isExporting && (() => {
            if (selectedSigId && selectedElementIds.length === 0) {
              const selectedSig = doc.signatures.find(s => s.id === selectedSigId);
              if (!selectedSig) return null;
              return (
                <div
                  id="floating-signature-toolbar"
                  className="absolute z-[1050] h-9 shadow-2xl rounded-xl border border-blue-300 dark:border-blue-600 bg-white/98 dark:bg-slate-800/98 backdrop-blur-md px-1.5 py-1 flex items-center justify-between gap-1 select-none pointer-events-auto overflow-hidden max-w-[calc(100vw-16px)]"
                  style={{
                    top: `${floatingToolbarPos.top}px`,
                    left: `${floatingToolbarPos.left}px`,
                    transform: `translate3d(${toolbarOffset.x}px, ${toolbarOffset.y}px, 0)`,
                    maxWidth: floatingToolbarPos.maxWidth ? `${floatingToolbarPos.maxWidth}px` : "calc(100vw - 16px)",
                  }}
                  onClick={(e) => e.stopPropagation()}
                  onPointerDown={(e) => e.stopPropagation()}
                >
                  {/* Zone 1: Scrollable Signature Tools */}
                  <div className="flex-1 min-w-0 flex items-center gap-1 overflow-x-auto no-scrollbar pr-1">
                    <button
                      type="button"
                      onPointerDown={startFloatingToolbarDrag}
                      style={{ touchAction: "none" }}
                      className="w-6 h-7 flex items-center justify-center rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-300 cursor-grab active:cursor-grabbing shrink-0"
                      title="Maintenir et glisser pour déplacer la barre d'outils"
                    >
                      <Move size={12} />
                    </button>
                    <div className="flex items-center gap-1 bg-blue-50 text-blue-700 px-2 py-1 rounded-lg text-xs font-bold shrink-0">
                      <span>🖊️ Signature</span>
                    </div>
                    <button
                      onClick={() => {
                        const newRot = ((selectedSig.rotation || 0) + 90) % 360;
                        onUpdateSignatures(doc.signatures.map(s => s.id === selectedSig.id ? { ...s, rotation: newRot } : s));
                      }}
                      className="h-7 px-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors shrink-0"
                      title="Pivoter de 90°"
                    >
                      <RotateCw size={12} />
                      <span>{selectedSig.rotation || 0}°</span>
                    </button>
                    <div className="flex items-center bg-slate-100 rounded-lg h-7 overflow-hidden shrink-0 border border-slate-200">
                      <button
                        onClick={() => {
                          const updated = doc.signatures.map(s => s.id === selectedSig.id ? {
                            ...s,
                            width: Math.max(40, Math.round(s.width * 0.9)),
                            height: Math.max(20, Math.round(s.height * 0.9))
                          } : s);
                          onUpdateSignatures(updated);
                        }}
                        className="w-6 h-full flex items-center justify-center hover:bg-slate-200 text-slate-700 cursor-pointer"
                        title="Diminuer taille"
                      >
                        <Minus size={11} />
                      </button>
                      <span className="text-[10px] font-bold text-slate-700 px-1">{Math.round(selectedSig.width)}px</span>
                      <button
                        onClick={() => {
                          const updated = doc.signatures.map(s => s.id === selectedSig.id ? {
                            ...s,
                            width: Math.min(600, Math.round(s.width * 1.1)),
                            height: Math.min(450, Math.round(s.height * 1.1))
                          } : s);
                          onUpdateSignatures(updated);
                        }}
                        className="w-6 h-full flex items-center justify-center hover:bg-slate-200 text-slate-700 cursor-pointer"
                        title="Agrandir taille"
                      >
                        <Plus size={11} />
                      </button>
                    </div>
                  </div>

                  {/* Zone 2: Fixed Right Pinned Actions (Duplicate & Delete) */}
                  <div className="shrink-0 flex items-center gap-1 pl-1.5 border-l border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                    <button
                      onClick={() => {
                        const newSig: DocumentSignature = {
                          ...selectedSig,
                          id: `sig_${Date.now()}`,
                          x: Math.min(80, selectedSig.x + 3),
                          y: Math.min(85, selectedSig.y + 3)
                        };
                        onUpdateSignatures([...doc.signatures, newSig]);
                        setSelectedSigId(newSig.id);
                      }}
                      className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-blue-50 text-blue-600 cursor-pointer shrink-0"
                      title="Dupliquer"
                    >
                      <Copy size={13} />
                    </button>
                    <button
                      onClick={() => {
                        onUpdateSignatures(doc.signatures.filter(s => s.id !== selectedSig.id));
                        setSelectedSigId(null);
                      }}
                      className="w-7 h-7 flex items-center justify-center rounded-lg bg-red-50 hover:bg-red-600 text-red-600 hover:text-white cursor-pointer shrink-0 transition-colors"
                      title="Supprimer la signature"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              );
            }

            if (selectedElementIds.length > 1) {
              const selectedEls = (doc.elements || []).filter(e => selectedElementIds.includes(e.id));
              const allSameGroup = selectedEls.length > 1 && selectedEls.every(e => e.groupId && e.groupId === selectedEls[0].groupId);
              return (
                <div
                  id="floating-element-toolbar"
                  className="absolute z-[95] h-9 shadow-2xl rounded-xl border border-slate-200/95 dark:border-slate-700 bg-white/98 dark:bg-slate-800/98 backdrop-blur-md px-1.5 py-1 flex items-center justify-between gap-1 select-none pointer-events-auto overflow-hidden max-w-[calc(100vw-16px)]"
                  style={{
                    top: `${floatingToolbarPos.top}px`,
                    left: `${floatingToolbarPos.left}px`,
                    transform: `translate3d(${toolbarOffset.x}px, ${toolbarOffset.y}px, 0)`,
                    maxWidth: floatingToolbarPos.maxWidth ? `${floatingToolbarPos.maxWidth}px` : "calc(100vw - 16px)",
                  }}
                  onClick={(e) => e.stopPropagation()}
                  onPointerDown={(e) => e.stopPropagation()}
                >
                  {/* Zone 1: Scrollable Multi-Selection Tools */}
                  <div className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar pr-1">
                    <button
                      type="button"
                      onPointerDown={startFloatingToolbarDrag}
                      style={{ touchAction: "none" }}
                      className="w-6 h-7 flex items-center justify-center rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-300 cursor-grab active:cursor-grabbing shrink-0"
                      title="Maintenir et glisser pour déplacer la barre d'outils"
                    >
                      <Move size={12} />
                    </button>
                    <span className="text-xs font-bold text-blue-700 bg-blue-50 px-2 py-1 rounded-lg shrink-0">
                      {selectedElementIds.length} éléments
                    </span>
                    {allSameGroup ? (
                      <button
                        onClick={(e) => ungroupSelectedElements(e)}
                        className="h-7 px-2.5 bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold rounded-lg flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <Layers size={12} />
                        <span>Dégrouper</span>
                      </button>
                    ) : (
                      <button
                        onClick={(e) => groupSelectedElements(e)}
                        className="h-7 px-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-lg flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <Layers size={12} />
                        <span>Grouper</span>
                      </button>
                    )}
                  </div>

                  {/* Zone 2: Fixed Right Pinned Actions (Duplicate & Delete) */}
                  <div className="shrink-0 flex items-center gap-1 pl-1.5 border-l border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800">
                    <button
                      onClick={(e) => duplicateSelectedElement(e)}
                      className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-slate-100 text-slate-700 cursor-pointer shrink-0"
                      title="Dupliquer la sélection"
                    >
                      <Copy size={13} />
                    </button>
                    <button
                      onClick={(e) => deleteSelectedElement(e)}
                      className="w-7 h-7 flex items-center justify-center rounded-lg bg-red-50 hover:bg-red-600 text-red-600 hover:text-white cursor-pointer shrink-0 transition-colors"
                      title="Supprimer la sélection"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              );
            }

            if (selectedElementIds.length !== 1) return null;
            const selectedElement = (doc.elements || []).find(e => e.id === selectedElementIds[0]);
            if (!selectedElement) return null;

            return (
              <div
                id="floating-element-toolbar"
                className="absolute z-[95] h-9 shadow-xl rounded-xl border border-slate-200/95 dark:border-slate-700 bg-white/98 dark:bg-slate-800/98 backdrop-blur-md px-1.5 py-1 flex items-center justify-between gap-1 select-none pointer-events-auto overflow-hidden max-w-[calc(100vw-16px)]"
                style={{
                  top: `${floatingToolbarPos.top}px`,
                  left: `${floatingToolbarPos.left}px`,
                  transform: `translate3d(${toolbarOffset.x}px, ${toolbarOffset.y}px, 0)`,
                  maxWidth: floatingToolbarPos.maxWidth ? `${floatingToolbarPos.maxWidth}px` : "calc(100vw - 16px)",
                }}
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
                onMouseDown={(e) => {
                  const tag = (e.target as HTMLElement).tagName;
                  if (tag !== "SELECT" && tag !== "INPUT") {
                    e.preventDefault();
                  }
                }}
              >
                {/* Zone 1: Left/Center Scrollable Contextual Tools */}
                <div className="flex-1 min-w-0 flex items-center gap-1 overflow-x-auto no-scrollbar pr-1">
                {/* Drag Handle Button to Move Floating Toolbar Anywhere */}
                <button
                  type="button"
                  onPointerDown={startFloatingToolbarDrag}
                  style={{ touchAction: "none" }}
                  className="w-6 h-7 flex items-center justify-center rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-300 cursor-grab active:cursor-grabbing shrink-0"
                  title="Maintenir et glisser pour déplacer la barre d'outils"
                >
                  <Move size={12} />
                </button>
                {/* Toggle Resize Handles Button (Poignées de cadrage — 1 clic sur mobile et PC) */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (editingTextId === selectedElement.id) {
                      setEditingTextId(null);
                      setIsEditingText(false);
                      setShowResizeHandles(true);
                    } else {
                      setShowResizeHandles(prev => !prev);
                    }
                  }}
                  className={`h-7 px-2 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0 transition-colors ${
                    showResizeHandles && editingTextId !== selectedElement.id
                      ? "bg-blue-600 text-white shadow-2xs"
                      : "bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200"
                  }`}
                  title={
                    showResizeHandles && editingTextId !== selectedElement.id
                      ? "Masquer les poignées de redimensionnement"
                      : "Afficher les poignées de cadrage et redimensionnement"
                  }
                >
                  <Maximize2 size={11} />
                  <span>Cadrage</span>
                </button>

                {/* Group / Individual Manipulation Toggle for Framed Text (e.g., ACTE DE NAISSANCE + Rectangle) */}
                {(selectedElement.groupId || selectedElement.parentFrameBox || selectedElement.elementKind === "frame") && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleToggleGroupManipulation(selectedElement);
                    }}
                    className={`h-7 px-2 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0 transition-colors ${
                      isGroupManipulationActive
                        ? "bg-indigo-600 text-white shadow-2xs"
                        : "bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300"
                    }`}
                    title={
                      isGroupManipulationActive
                        ? "Mode Groupe actif : le cadre et le texte se déplacent et se redimensionnent ensemble (cliquer pour séparer)"
                        : "Mode Individuel actif : manipuler uniquement cet élément sans déplacer son cadre/texte associé (cliquer pour grouper)"
                    }
                  >
                    <Layers size={11} />
                    <span>{isGroupManipulationActive ? "Groupe (Cadre+Texte)" : "Individuel"}</span>
                  </button>
                )}

                {selectedElement.type === "text" && (
                  <>
                    {/* Font Family */}
                    <select
                      value={
                        selectedElement.fontFamily && !/^(g_d\d+_f\d+|f\d+|internal|pdf)/i.test(selectedElement.fontFamily)
                          ? selectedElement.fontFamily
                          : "Inter"
                      }
                      onChange={(e) => updateSelectedElementStyle("font-family", e.target.value)}
                      className="bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 text-[11px] font-semibold rounded-lg px-1.5 py-0.5 outline-none cursor-pointer h-7 text-slate-800 dark:text-slate-100 shrink-0 max-w-[96px] truncate"
                    >
                      <option value="Inter">Inter</option>
                      <option value="Roboto">Roboto</option>
                      <option value="Arial">Arial</option>
                      <option value="Montserrat">Montserrat</option>
                      <option value="Poppins">Poppins</option>
                      <option value="Space Grotesk">Space Grotesk</option>
                      <option value="Playfair Display">Playfair Display</option>
                      <option value="Times New Roman">Times New Roman</option>
                      <option value="Lora">Lora</option>
                      <option value="Cinzel">Cinzel</option>
                      <option value="JetBrains Mono">JetBrains Mono</option>
                      <option value="Lato">Lato</option>
                      <option value="Open Sans">Open Sans</option>
                      <option value="Georgia">Georgia</option>
                      <option value="Courier New">Courier New</option>
                      <option value="Caveat">Caveat (Manuscrit)</option>
                      <option value="Dancing Script">Dancing Script</option>
                      <option value="Pacifico">Pacifico</option>
                      <option value="Great Vibes">Great Vibes</option>
                      {selectedElement.fontFamily &&
                        !/^(g_d\d+_f\d+|f\d+|internal|pdf)/i.test(selectedElement.fontFamily) &&
                        !["Inter","Roboto","Arial","Montserrat","Poppins","Space Grotesk","Playfair Display","Times New Roman","Lora","Cinzel","JetBrains Mono","Lato","Open Sans","Georgia","Courier New","Caveat","Dancing Script","Pacifico","Great Vibes"].includes(selectedElement.fontFamily) && (
                        <option value={selectedElement.fontFamily}>{selectedElement.fontFamily}</option>
                      )}
                    </select>

                    {/* Font Size */}
                    <div className="flex items-center bg-slate-50 dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-lg h-7 overflow-hidden shrink-0">
                      <button
                        onClick={() => updateSelectedElementStyle("font-size", String(Math.max(6, Number(((selectedElement.fontSize || 14) - 1).toFixed(1)))))}
                        className="w-5 h-full flex items-center justify-center hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-600 dark:text-slate-200 cursor-pointer"
                        title="Diminuer taille"
                      >
                        <Minus size={10} />
                      </button>
                      <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200 w-7 text-center">{Math.round(selectedElement.fontSize || 14)}</span>
                      <button
                        onClick={() => updateSelectedElementStyle("font-size", String(Math.min(120, Number(((selectedElement.fontSize || 14) + 1).toFixed(1)))))}
                        className="w-5 h-full flex items-center justify-center hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-600 dark:text-slate-200 cursor-pointer"
                        title="Augmenter taille"
                      >
                        <Plus size={10} />
                      </button>
                    </div>

                    {/* Bold, Italic, Underline */}
                    <button
                      onClick={() => updateSelectedElementStyle("bold", "")}
                      className={`w-7 h-7 flex items-center justify-center rounded-lg text-xs transition-colors cursor-pointer shrink-0 ${selectedElement.fontWeight === "bold" || selectedElement.fontWeight === "700" ? "bg-blue-600 text-white font-extrabold" : "hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"}`}
                      title="Gras"
                    >
                      <Bold size={12} />
                    </button>
                    <button
                      onClick={() => updateSelectedElementStyle("italic", "")}
                      className={`w-7 h-7 flex items-center justify-center rounded-lg text-xs transition-colors cursor-pointer shrink-0 ${selectedElement.fontStyle === "italic" ? "bg-blue-600 text-white" : "hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"}`}
                      title="Italique"
                    >
                      <Italic size={12} />
                    </button>
                    <button
                      onClick={() => updateSelectedElementStyle("underline", "")}
                      className={`w-7 h-7 flex items-center justify-center rounded-lg text-xs transition-colors cursor-pointer shrink-0 ${selectedElement.textDecoration === "underline" ? "bg-blue-600 text-white" : "hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"}`}
                      title="Souligné"
                    >
                      <Underline size={12} />
                    </button>

                    {/* Color Picker */}
                    <label className="relative flex items-center justify-center w-7 h-7 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer shrink-0" title="Couleur du texte">
                      <span className="w-4 h-4 rounded-full border border-slate-300 dark:border-slate-500 shadow-xs" style={{ backgroundColor: selectedElement.color || '#0f172a' }} />
                      <input
                        type="color"
                        value={selectedElement.color?.startsWith('#') ? selectedElement.color : '#0f172a'}
                        onChange={(e) => updateSelectedElementStyle("color", e.target.value)}
                        className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                      />
                    </label>

                    {/* Alignment */}
                    <div className="flex items-center bg-slate-50 dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-lg h-7 p-0.5 shrink-0">
                      <button
                        onClick={() => updateSelectedElementStyle("align", "left")}
                        className={`w-5 h-5 flex items-center justify-center rounded cursor-pointer ${(!selectedElement.textAlign || selectedElement.textAlign === "left") ? "bg-white dark:bg-slate-600 shadow-xs text-blue-600 font-bold" : "text-slate-600 dark:text-slate-300 hover:bg-slate-200"}`}
                        title="Aligner à gauche"
                      >
                        <AlignLeft size={11} />
                      </button>
                      <button
                        onClick={() => updateSelectedElementStyle("align", "center")}
                        className={`w-5 h-5 flex items-center justify-center rounded cursor-pointer ${selectedElement.textAlign === "center" ? "bg-white dark:bg-slate-600 shadow-xs text-blue-600 font-bold" : "text-slate-600 dark:text-slate-300 hover:bg-slate-200"}`}
                        title="Centrer"
                      >
                        <AlignCenter size={11} />
                      </button>
                      <button
                        onClick={() => updateSelectedElementStyle("align", "right")}
                        className={`w-5 h-5 flex items-center justify-center rounded cursor-pointer ${selectedElement.textAlign === "right" ? "bg-white dark:bg-slate-600 shadow-xs text-blue-600 font-bold" : "text-slate-600 dark:text-slate-300 hover:bg-slate-200"}`}
                        title="Aligner à droite"
                      >
                        <AlignRight size={11} />
                      </button>
                    </div>
                  </>
                )}

                {selectedElement.type === "image" && (
                  <>
                    <label 
                      className="h-7 px-2 bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold rounded-lg cursor-pointer flex items-center gap-1 transition-colors shadow-2xs shrink-0"
                      title={t("common.replaceThisImageHint")}
                    >
                      <ImageIcon size={11} />
                      <span>{t("common.replace")}</span>
                      <input 
                        type="file" 
                        accept="image/*" 
                        className="hidden" 
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) {
                            const r = new FileReader();
                            r.onload = (ev) => {
                              const url = ev.target?.result as string;
                              if (url) {
                                const updated = (doc.elements || []).map(eEl => eEl.id === selectedElement.id ? { ...eEl, content: url, isModified: true } : eEl);
                                if (onChangeDocument) onChangeDocument({ ...doc, elements: updated });
                              }
                            };
                            r.readAsDataURL(f);
                          }
                        }}
                      />
                    </label>
                    <button
                      onClick={() => setCroppingElementId(selectedElement.id)}
                      className="h-7 px-2 bg-slate-100 hover:bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-100 text-[11px] font-bold rounded-lg flex items-center gap-1 cursor-pointer transition-colors shrink-0"
                      title="Rogner l'image"
                    >
                      <Crop size={11} />
                      <span>Rogner</span>
                    </button>
                    <button
                      onClick={(e) => rotateElement(selectedElement.id, e)}
                      className="h-7 px-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-100 text-[11px] font-bold rounded-lg flex items-center gap-0.5 cursor-pointer transition-colors shrink-0"
                      title="Pivoter de 90°"
                    >
                      <RotateCw size={11} />
                      <span>90°</span>
                    </button>
                    <button
                      onClick={() => {
                        const updated = (doc.elements || []).map(eEl =>
                          eEl.id === selectedElement.id ? { ...eEl, flipX: !eEl.flipX, isModified: true } : eEl
                        );
                        if (onChangeDocument) onChangeDocument({ ...doc, elements: updated });
                      }}
                      className={`h-7 px-1.5 text-[11px] font-bold rounded-lg flex items-center cursor-pointer transition-colors shrink-0 ${
                        selectedElement.flipX ? "bg-blue-100 text-blue-700" : "bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200"
                      }`}
                      title="Retourner horizontalement"
                    >
                      <span>↔</span>
                    </button>
                    <button
                      onClick={() => {
                        const updated = (doc.elements || []).map(eEl =>
                          eEl.id === selectedElement.id ? { ...eEl, flipY: !eEl.flipY, isModified: true } : eEl
                        );
                        if (onChangeDocument) onChangeDocument({ ...doc, elements: updated });
                      }}
                      className={`h-7 px-1.5 text-[11px] font-bold rounded-lg flex items-center cursor-pointer transition-colors shrink-0 ${
                        selectedElement.flipY ? "bg-blue-100 text-blue-700" : "bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200"
                      }`}
                      title="Retourner verticalement"
                    >
                      <span>↕</span>
                    </button>
                    <button
                      onClick={() => {
                        const isLocked = selectedElement.lockAspectRatio !== false;
                        const updated = (doc.elements || []).map(eEl =>
                          eEl.id === selectedElement.id ? { ...eEl, lockAspectRatio: !isLocked } : eEl
                        );
                        if (onChangeDocument) onChangeDocument({ ...doc, elements: updated });
                      }}
                      className={`h-7 px-1.5 text-[11px] font-bold rounded-lg flex items-center gap-0.5 cursor-pointer transition-colors shrink-0 ${
                        selectedElement.lockAspectRatio !== false
                          ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-200'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-700 dark:text-slate-200'
                      }`}
                      title={selectedElement.lockAspectRatio !== false ? "Proportions verrouillées (cliquer pour libérer)" : "Proportions libres (cliquer pour verrouiller)"}
                    >
                      {selectedElement.lockAspectRatio !== false ? <Lock size={11} /> : <Unlock size={11} />}
                      <span>{selectedElement.lockAspectRatio !== false ? "Ratio" : "Libre"}</span>
                    </button>
                  </>
                )}

                {selectedElement.type === "shape" && (
                  <>
                    <div className="flex items-center gap-1 bg-purple-50 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300 px-2 py-0.5 rounded-lg text-[11px] font-bold shrink-0">
                      <span>Forme</span>
                    </div>
                    <label className="relative flex items-center justify-center w-7 h-7 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer shrink-0" title="Couleur de remplissage">
                      <span className="w-4 h-4 rounded-full border border-slate-300 dark:border-slate-500 shadow-xs" style={{ backgroundColor: selectedElement.backgroundColor || '#3b82f6' }} />
                      <input
                        type="color"
                        value={selectedElement.backgroundColor?.startsWith('#') ? selectedElement.backgroundColor : '#3b82f6'}
                        onChange={(e) => updateSelectedElementStyle("bg", e.target.value)}
                        className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                      />
                    </label>
                  </>
                )}

                {selectedElement.type === "table" && (
                  <>
                    <button
                      onClick={() => setEditingTableElementId(selectedElement.id)}
                      className="h-7 px-2 bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold rounded-lg flex items-center gap-1 cursor-pointer shrink-0"
                      title="Ouvrir l'éditeur complet du tableau"
                    >
                      <Edit2 size={11} />
                      <span>Éditer</span>
                    </button>
                    <button
                      onClick={() => updateSelectedElementStyle("table-add-row", "")}
                      className="h-7 px-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200 text-[11px] font-bold rounded-lg flex items-center gap-0.5 cursor-pointer shrink-0"
                      title="Ajouter une ligne au tableau"
                    >
                      <Plus size={10} />
                      <span>Ligne</span>
                    </button>
                    <button
                      onClick={() => updateSelectedElementStyle("table-add-col", "")}
                      className="h-7 px-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200 text-[11px] font-bold rounded-lg flex items-center gap-0.5 cursor-pointer shrink-0"
                      title="Ajouter une colonne au tableau"
                    >
                      <Plus size={10} />
                      <span>Col</span>
                    </button>
                  </>
                )}

                {/* Layer Ordering & Hyperlink */}
                <button
                  onClick={(e) => bringSelectedElementForward(e)}
                  className="h-7 px-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[10px] font-bold flex items-center gap-0.5 cursor-pointer shrink-0"
                  title="Avancer d'un calque (Premier plan)"
                >
                  <Layers size={11} />
                  <span>↑</span>
                </button>
                <button
                  onClick={(e) => sendSelectedElementBackward(e)}
                  className="h-7 px-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[10px] font-bold flex items-center gap-0.5 cursor-pointer shrink-0"
                  title="Reculer d'un calque (Arrière-plan)"
                >
                  <Layers size={11} />
                  <span>↓</span>
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setLinkModalElementId(selectedElement.id);
                  }}
                  className={`h-7 px-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0 transition-colors ${
                    selectedElement.linkData || selectedElement.link
                      ? "bg-blue-600 text-white shadow-xs"
                      : "hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
                  }`}
                  title="Ajouter ou modifier un lien interne (vers une page/section) ou externe"
                >
                  <Link size={11} />
                  <span>{selectedElement.linkData || selectedElement.link ? "Lien ✓" : "Lien"}</span>
                </button>
                {(selectedElement.linkData || selectedElement.link) && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleFollowElementLink(selectedElement);
                    }}
                    className="h-7 px-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer shrink-0 shadow-xs"
                    title="Tester et suivre ce lien immédiatement"
                  >
                    <span>
                      {selectedElement.linkData?.linkType === 'internal'
                        ? `↗ P.${(selectedElement.linkData.targetPageIndex ?? 0) + 1}`
                        : "↗ Ouvrir"}
                    </span>
                  </button>
                )}
                </div>

                {/* Fixed Right Pinned Actions: Lock, Duplicate & Delete (NEVER hidden off-screen) */}
                <div className="flex items-center gap-1 pl-1.5 border-l border-slate-200 dark:border-slate-700 shrink-0 bg-white/95 dark:bg-slate-800/95">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      updateSelectedElementStyle("isLocked", selectedElement.isLocked ? "false" : "true");
                    }}
                    className={`w-7 h-7 flex items-center justify-center rounded-lg border text-xs cursor-pointer shrink-0 transition-colors ${
                      selectedElement.isLocked
                        ? "bg-amber-100 border-amber-400 text-amber-800 hover:bg-amber-200"
                        : "bg-white border-slate-200 text-slate-700 hover:bg-slate-100"
                    }`}
                    title={selectedElement.isLocked ? "Déverrouiller cet élément" : "Verrouiller cet élément (empêche déplacement et suppression)"}
                  >
                    {selectedElement.isLocked ? "🔒" : "🔓"}
                  </button>
                  <button
                    onClick={(e) => duplicateSelectedElement(e)}
                    className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer shrink-0"
                    title={t("common.duplicateShortcut")}
                  >
                    <Copy size={13} />
                  </button>
                  <button
                    onClick={(e) => deleteSelectedElement(e)}
                    disabled={Boolean(selectedElement.isLocked)}
                    className={`w-7 h-7 flex items-center justify-center rounded-lg shrink-0 transition-colors ${
                      selectedElement.isLocked
                        ? "bg-slate-100 text-slate-300 cursor-not-allowed"
                        : "bg-red-50 hover:bg-red-600 text-red-600 hover:text-white dark:bg-red-950/50 dark:text-red-400 dark:hover:bg-red-600 dark:hover:text-white cursor-pointer"
                    }`}
                    title={selectedElement.isLocked ? "Déverrouillez l'élément avant de le supprimer" : t("common.deleteShortcut")}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            );
          })()}

          {/* Hidden image input for direct uploads */}
          <input 
            ref={directImageInputRef} 
            type="file" 
            accept="image/*" 
            className="hidden" 
            onChange={handleDirectImageUpload} 
          />

          <div className="w-full min-w-full min-h-full flex flex-col items-center justify-start p-0 sm:p-3 md:p-6 pt-3.5 sm:pt-4 pb-2 sm:pb-6">
            {(() => {
              const currentSafeIdx = Math.min(Math.max(0, activePageIndexLocal), Math.max(0, pages.length - 1));
              const pageHtml = pages[currentSafeIdx] || "";
              const index = currentSafeIdx;
              const safePageHtml = typeof pageHtml === "string" ? pageHtml : (pageHtml ? String(pageHtml) : "");
              const isPageActive = index === activePageIndexLocal;
              const pageSigs = doc.signatures.filter(sig => sig.pageIndex === index);
              const isCoverPage = safePageHtml.includes('data-cover-page="true"') || safePageHtml.includes('cover-page-wrapper') || safePageHtml.includes('light-cover');
              const isTemplatePage =
                safePageHtml.includes('data-simplify-template="true"') ||
                safePageHtml.includes('data-tpl-layer=') ||
                safePageHtml.includes('data-tpl-root=') ||
                safePageHtml.includes('Fonds perdus');
              
              const isVisual = isEffectiveVisualMode;
              const pageDim = doc.pageDimensions?.[index];

              // Faithful dimensions per page (handles landscape, portrait, and custom formats seamlessly)
              const customVisualW = Number(doc.styleSettings?.visualWidth);
              const customVisualH = Number(doc.styleSettings?.visualHeight);
              let pageW = Number(pageDim?.width) || (customVisualW > 0 ? customVisualW : 0) || standardDocW || 800;
              let pageH = Number(pageDim?.height) || (customVisualH > 0 ? customVisualH : 0) || standardDocH || 1132;
              if (isVisual && resizingBadge?.id === 'canvas') {
                pageW = resizingBadge.w || pageW;
                pageH = resizingBadge.h || pageH;
              }

              return (
                <div
                  key={index}
                  id={`document-page-wrapper-${index}`}
                  style={{
                    width: `${pageW * zoom}px`,
                    height: `${pageH * zoom}px`,
                  }}
                  className="relative shrink-0 group"
                  onClick={() => {
                    setActivePageIndexLocal(index);
                    if (onActivePageChange) {
                      onActivePageChange(index);
                    }
                  }}
                >
                  {/* Customization controls are in the bottom Bande de Personnalisation; the companion Move handle (✢) sits directly next to the Cadrage */}

                  {/* Alignment Guides */}
                  {editorMode === "move" && guides.v && (
                     <div className="absolute top-0 bottom-0 left-1/2 w-[1px] bg-red-500 z-50 pointer-events-none" style={{ transform: 'translateX(-0.5px)' }} />
                  )}
                  {editorMode === "move" && guides.h && (
                     <div className="absolute left-0 right-0 top-1/2 h-[1px] bg-red-500 z-50 pointer-events-none" style={{ transform: 'translateY(-0.5px)' }} />
                  )}
                  {editorMode === "move" && guides.edges.includes('left') && (
                     <div className="absolute top-0 bottom-0 left-[64px] w-[1px] bg-purple-400 z-50 pointer-events-none" style={{ transform: 'translateX(-0.5px)' }} />
                  )}
                  {editorMode === "move" && guides.edges.includes('right') && (
                     <div className="absolute top-0 bottom-0 right-[64px] w-[1px] bg-purple-400 z-50 pointer-events-none" style={{ transform: 'translateX(-0.5px)' }} />
                  )}
                  {editorMode === "move" && guides.edges.includes('top') && (
                     <div className="absolute left-0 right-0 top-[64px] h-[1px] bg-purple-400 z-50 pointer-events-none" style={{ transform: 'translateY(-0.5px)' }} />
                  )}
                  {editorMode === "move" && guides.edges.includes('bottom') && (
                     <div className="absolute left-0 right-0 bottom-[64px] h-[1px] bg-purple-400 z-50 pointer-events-none" style={{ transform: 'translateY(-0.5px)' }} />
                  )}



                  {/* Page container scaled by zoom */}
                  <div
                    id={`document-page-container-${index}`}
                    className={`absolute top-0 left-0 origin-top-left flex flex-col overflow-visible transition-shadow ${
                      isExplicitVisualFrame
                        ? "rounded-lg shadow-2xl ring-2 ring-blue-500/40 border-2 border-blue-500/70"
                        : (isPageActive 
                            ? "border border-slate-400/80 shadow-2xl ring-1 ring-slate-400/30 bg-white" 
                            : "border border-slate-300 shadow-lg bg-white")
                    }`}
                    style={{
                      transform: `scale(${zoom})`,
                      width: `${pageW}px`,
                      height: `${pageH}px`,
                      minHeight: `${pageH}px`,
                      boxSizing: "border-box",
                      ...((isCoverPage || isTemplatePage) ? { paddingTop: "0px", paddingRight: "0px", paddingBottom: "0px", paddingLeft: "0px" } : (isVisual ? { padding: 0 } : getPagePadding(doc.styleSettings, false))),
                      backgroundColor: (() => {
                        const pageBg = doc.pageBackgrounds?.[index];
                        const isBgImg = pageBg && (pageBg.startsWith('data:') || pageBg.startsWith('http') || pageBg.startsWith('blob:'));
                        if (isBgImg) return "#ffffff";
                        if (pageBg) return pageBg;
                        return doc.styleSettings?.visualBackgroundColor || "#ffffff";
                      })(),
                      backgroundImage: (() => {
                        const pageBg = doc.pageBackgrounds?.[index];
                        const isBgImg = pageBg && (pageBg.startsWith('data:') || pageBg.startsWith('http') || pageBg.startsWith('blob:'));
                        if (isBgImg) return `url("${pageBg}")`;
                        if (index === 0 && (!doc.pageBackgrounds || doc.pageBackgrounds.length === 0) && doc.styleSettings?.visualBackgroundImage) {
                          return `url("${doc.styleSettings.visualBackgroundImage}")`;
                        }
                        // Fallback for documents created from an imported image saved in doc.coverImage
                        if (
                          index === 0 &&
                          !isCoverPage &&
                          doc.coverImage &&
                          (doc.coverImage.startsWith('data:') || doc.coverImage.startsWith('http') || doc.coverImage.startsWith('blob:')) &&
                          !(doc.elements || []).some(e => e.pageIndex === 0 && e.type === 'image' && e.content)
                        ) {
                          return `url("${doc.coverImage}")`;
                        }
                        return 'none';
                      })(),
                      backgroundSize: '100% 100%',
                      backgroundPosition: 'center center',
                      backgroundRepeat: 'no-repeat',
                      cursor: activeSignatureId ? "crosshair" : "default"
                    }}
                    onClick={(e) => {
                      handlePageCanvasClick(e, index, pageW, pageH);
                    }}
                    onDoubleClick={(e) => {
                      handlePageCanvasDoubleClick(e, index, pageW, pageH);
                    }}
                  >

                  {/* Visual Mode Stretch / Resize Handles (Canva Pro / Document Model) */}
                  {isExplicitVisualFrame && !isPreviewMode && !isExporting && (
                    <>
                      {/* Live Dimensions Badge */}
                      <div data-dnd-overlay="true" className="absolute -bottom-8 left-1/2 -translate-x-1/2 bg-slate-900/95 text-white text-[10px] font-mono font-semibold px-2.5 py-0.5 rounded shadow-lg pointer-events-none whitespace-nowrap z-[70] flex items-center space-x-1.5 border border-slate-700">
                        <span className="text-blue-400 font-bold">{pageW} × {pageH} px</span>
                      </div>

                      {/* 4 Circular Corner Handles (Canva Pro Model) */}
                      {[
                        { id: 'nw', className: '-top-1.5 -left-1.5 cursor-nwse-resize', title: 'Ajuster dimensions Haut-Gauche' },
                        { id: 'ne', className: '-top-1.5 -right-1.5 cursor-nesw-resize', title: 'Ajuster dimensions Haut-Droite' },
                        { id: 'se', className: '-bottom-1.5 -right-1.5 cursor-nwse-resize', title: 'Ajuster dimensions Bas-Droite' },
                        { id: 'sw', className: '-bottom-1.5 -left-1.5 cursor-nesw-resize', title: 'Ajuster dimensions Bas-Gauche' },
                      ].map(h => (
                        <div 
                          key={h.id}
                          data-dnd-overlay="true"
                          onPointerDown={(e) => handleStartCanvasResize(e, h.id as any)}
                          className={`absolute w-3.5 h-3.5 bg-white border-2 border-blue-600 rounded-full shadow-md ring-2 ring-blue-500/20 hover:scale-125 z-50 transition-transform touch-none ${h.className}`}
                          style={{ touchAction: 'none' }}
                          title={h.title}
                        />
                      ))}

                      {/* 4 Pill Side Handles (Canva Pro Model) */}
                      <div 
                        data-dnd-overlay="true"
                        onPointerDown={(e) => handleStartCanvasResize(e, 'w')}
                        className="absolute top-1/2 -left-1.5 -translate-y-1/2 w-2 h-5 bg-white border-2 border-blue-600 rounded-full shadow-sm hover:scale-125 z-50 transition-transform touch-none cursor-ew-resize"
                        style={{ touchAction: 'none' }}
                        title="Ajuster Largeur Gauche"
                      />
                      <div 
                        data-dnd-overlay="true"
                        onPointerDown={(e) => handleStartCanvasResize(e, 'e')}
                        className="absolute top-1/2 -right-1.5 -translate-y-1/2 w-2 h-5 bg-white border-2 border-blue-600 rounded-full shadow-sm hover:scale-125 z-50 transition-transform touch-none cursor-ew-resize"
                        style={{ touchAction: 'none' }}
                        title="Ajuster Largeur Droite"
                      />
                      <div 
                        data-dnd-overlay="true"
                        onPointerDown={(e) => handleStartCanvasResize(e, 'n')}
                        className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-5 h-2 bg-white border-2 border-blue-600 rounded-full shadow-sm hover:scale-125 z-50 transition-transform touch-none cursor-ns-resize"
                        style={{ touchAction: 'none' }}
                              title="Ajuster Hauteur Haut"
                            />
                      <div 
                        data-dnd-overlay="true"
                        onPointerDown={(e) => handleStartCanvasResize(e, 's')}
                        className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-5 h-2 bg-white border-2 border-blue-600 rounded-full shadow-sm hover:scale-125 z-50 transition-transform touch-none cursor-ns-resize"
                        style={{ touchAction: 'none' }}
                              title="Ajuster Hauteur Bas"
                            />
                    </>
                  )}

                {/* Stamping overlay for mobile/desktop to move and place instantly without keyboard focus conflicts */}
                {activeSignatureId && (
                  <div
                    className="absolute inset-0 z-10 cursor-crosshair bg-transparent"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      
                      const rect = e.currentTarget.getBoundingClientRect();
                      const clickX = (e.clientX - rect.left) / zoom;
                      const clickY = (e.clientY - rect.top) / zoom;
                      
                      const xPercent = (clickX / 800) * 100;
                      const yPercent = (clickY / 1122) * 100;
                      
                      const xVal = Math.min(Math.max(0, xPercent - 10), 80); 
                      const yVal = Math.min(Math.max(0, yPercent - 3.5), 92);
                      
                      const existingSigIdx = doc.signatures.findIndex(s => s.image === activeSignatureId);
                      
                      if (existingSigIdx !== -1) {
                        const updated = [...doc.signatures];
                        const targetSig = updated[existingSigIdx];
                        updated[existingSigIdx] = {
                          ...targetSig,
                          pageIndex: index,
                          x: xVal,
                          y: yVal
                        };
                        
                        setSelectedSigId(targetSig.id);
                        onUpdateSignatures(updated);
                        if (onClearActiveSignature) {
                          onClearActiveSignature();
                        }
                        return;
                      }
                      
                      const sigId = `sig_${Date.now()}`;
                      const newSig: DocumentSignature = {
                        id: sigId,
                        name: "Cachet/Signature",
                        image: activeSignatureId,
                        pageIndex: index,
                        x: xVal,
                        y: yVal,
                        width: 160,
                        height: 80,
                        rotation: 0
                      };
                      
                      setSelectedSigId(sigId);
                      onUpdateSignatures([...doc.signatures, newSig]);
                      if (onClearActiveSignature) {
                        onClearActiveSignature();
                      }
                    }}
                  />
                )}

                {/* Canva Alignment Snapping Guides */}

                {/* Canva Elements overlay specifically for this page */}
                {activePageElements.map((el) => {
                  const isSelected = selectedElementIds.includes(el.id);
                  const isText = el.type === "text";
                  
                  let displayEl = el;
                  if (resizingBadge?.id === el.id) {
                    displayEl = { ...el, width: resizingBadge.w ?? el.width, height: resizingBadge.h ?? el.height, x: resizingBadge.x ?? el.x, y: resizingBadge.y ?? el.y, fontSize: resizingBadge.fontSize ?? el.fontSize, content: resizingBadge.content ?? el.content, rotation: resizingBadge.rotation ?? el.rotation, pathPoints: resizingBadge.pathPoints ?? el.pathPoints };
                  }
                  
                  const displayElWithLink = Object.assign({}, displayEl, {
                    __onFollowLink: handleFollowElementLink
                  });
                  
                  return (
                    <DraggableElementNode
                      isEditingText={editingTextId === el.id}
                      onDoubleClick={() => {
                        setEditingTextId(el.id);
                        setTimeout(() => document.getElementById(`textarea-el-${el.id}`)?.focus(), 50);
                      }}
                      key={el.id}
                      el={displayElWithLink}
                      zoom={zoom}
                      pageW={pageW}
                      pageH={pageH}
                      showResizeHandles={showResizeHandles}
                      onStartRotate={(e: React.PointerEvent) => startNativeRotate(e, el.id)}
                      onStartDrag={(e: React.PointerEvent) => startNativeDrag(e, el.id, 'element')}
                      isSelected={isSelected}
                      isExporting={isExporting}
                      isPreviewMode={isPreviewMode}
                      editorMode={editorMode}
                      onSelectClick={(e: any) => {
                          e.stopPropagation();
                          if (e.shiftKey) {
                             setSelectedElementIds((prev: string[]) => prev.includes(el.id) ? prev.filter(id => id !== el.id) : [...prev, el.id]);
                          } else {
                             const wasAlreadySelected = selectedElementIds.length === 1 && selectedElementIds[0] === el.id;
                             setSelectedElementIds([el.id]);
                             setEditorMode("move");
                             if (el.type === "text" && wasAlreadySelected) {
                               setEditingTextId(el.id);
                               setIsEditingText(true);
                               setTimeout(() => {
                                 const ta = document.getElementById(`textarea-el-${el.id}`) as HTMLTextAreaElement | null;
                                 if (ta) ta.focus();
                               }, 30);
                             }
                          }
                      }}
                      onSelectPointerDown={(e: any) => {
                          if (!isSelected && !isPreviewMode && !isExporting) {
                             setSelectedElementIds([el.id]);
                             setEditorMode("move");
                          }
                      }}
                    >
                      {(() => {
                        const safeElW = Math.max(20, parseFloat(String(el.width)) || 200);
                        const safeElH = Math.max(18, parseFloat(String(el.height)) || (el.type === "image" ? 200 : 28));
                        const isLegacyTextCard = el.type === "text" && (
                          el.id?.startsWith("el_pdf_") ||
                          el.id?.startsWith("el_txt_") ||
                          el.borderColor === "#cbd5e1" ||
                          el.borderColor === "#e2e8f0" ||
                          el.backgroundColor === "#ffffff" ||
                          el.backgroundColor === "white" ||
                          el.backgroundColor === "rgb(255, 255, 255)"
                        );
                        const rawTl = isLegacyTextCard ? 0 : (el.borderRadiusTopLeft !== undefined ? el.borderRadiusTopLeft : (el.borderRadius || 0));
                        const rawTr = isLegacyTextCard ? 0 : (el.borderRadiusTopRight !== undefined ? el.borderRadiusTopRight : (el.borderRadius || 0));
                        const rawBr = isLegacyTextCard ? 0 : (el.borderRadiusBottomRight !== undefined ? el.borderRadiusBottomRight : (el.borderRadius || 0));
                        const rawBl = isLegacyTextCard ? 0 : (el.borderRadiusBottomLeft !== undefined ? el.borderRadiusBottomLeft : (el.borderRadius || 0));
                        const elHasRadius = rawTl > 0 || rawTr > 0 || rawBr > 0 || rawBl > 0;
                        const bw = (!isLegacyTextCard && el.borderWidth !== undefined && el.borderWidth > 0 && el.borderColor && el.borderColor !== 'transparent') ? el.borderWidth : 0;
                        const elTl = Math.max(0, rawTl - bw);
                        const elTr = Math.max(0, rawTr - bw);
                        const elBr = Math.max(0, rawBr - bw);
                        const elBl = Math.max(0, rawBl - bw);
                        const elRadiusVal = elHasRadius ? `${elTl}px ${elTr}px ${elBr}px ${elBl}px` : undefined;
                        const safeTextBg = isLegacyTextCard ? 'transparent' : (el.backgroundColor || 'transparent');
                        const rawTextColor = (el.color || '#0f172a').trim();
                        const hasPdfPageBackground = Boolean(doc.pageBackgrounds?.[index] && doc.pageBackgrounds[index] !== '#ffffff');
                        const safeTextColor = (!rawTextColor || rawTextColor === 'transparent' || (!hasPdfPageBackground && safeTextBg === 'transparent' && (rawTextColor.toLowerCase() === '#ffffff' || rawTextColor.toLowerCase() === '#fff')))
                          ? '#0f172a'
                          : rawTextColor;

                        return (
                          <div
                            style={{
                              width: `${safeElW}px`,
                              minHeight: `${safeElH}px`,
                              height: el.type === "text" ? 'auto' : `${safeElH}px`,
                            }}
                          >
                          <div 
                            className="relative" 
                            style={{ 
                              width: `${safeElW}px`,
                              minHeight: `${safeElH}px`,
                              height: el.type === "text" ? 'auto' : `${safeElH}px`,
                              pointerEvents: (isExporting || isPreviewMode || isSelected) ? "auto" : "none",
                              borderRadius: elRadiusVal,
                              overflow: (el.type === "text" || !elHasRadius) ? 'visible' : 'hidden'
                            }}
                          >
                        {/* Visual Link Indicator Badge in Editor Mode */}
                        {(el.linkData || el.link) && !isExporting && !isPreviewMode && (
                          <div
                            className="absolute -top-6 right-0 z-[65] flex items-center gap-1 pointer-events-auto select-none"
                            onClick={(e) => e.stopPropagation()}
                            onPointerDown={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleFollowElementLink(el);
                              }}
                              className="px-2 py-0.5 bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-bold rounded-md shadow-md flex items-center gap-1 cursor-pointer transition-all"
                              title="Cliquer pour suivre ce lien"
                            >
                              <Link size={10} />
                              <span>
                                {el.linkData?.linkType === 'internal'
                                  ? `Page ${(el.linkData.targetPageIndex ?? 0) + 1} ↗`
                                  : el.link?.startsWith('#page-')
                                  ? `Page ${el.link.replace('#page-', '')} ↗`
                                  : 'Lien web ↗'}
                              </span>
                            </button>
                            {isSelected && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setLinkModalElementId(el.id);
                                }}
                                className="px-1.5 py-0.5 bg-slate-900 hover:bg-slate-800 text-white text-[10px] font-bold rounded-md shadow-md cursor-pointer"
                                title="Modifier la destination du lien"
                              >
                                ✏️
                              </button>
                            )}
                          </div>
                        )}
                        {el.type === "image" && (() => {
                          const imgSrc = el.content || (index === 0 && doc.coverImage ? doc.coverImage : '');
                          return (
                            <div
                              className="relative group/img overflow-hidden w-full h-full"
                              style={{
                                width: `${safeElW}px`,
                                height: `${safeElH}px`,
                                minHeight: `${safeElH}px`,
                                background: 'transparent',
                                borderRadius: elRadiusVal,
                              }}
                            >
                              {imgSrc && imgSrc.trim().length > 0 ? (
                                <img
                                  src={imgSrc}
                                  alt=""
                                  style={{
                                    width: "100%",
                                    height: "100%",
                                    objectFit: el.crop ? "none" : (el.fit || "fill"),
                                    display: "block",
                                    borderRadius: elRadiusVal,
                                    opacity: 1,
                                    visibility: "visible",
                                    transform: (el.flipX || el.flipY)
                                      ? `scale(${el.flipX ? -1 : 1}, ${el.flipY ? -1 : 1})`
                                      : undefined,
                                  }}
                                  className="pointer-events-none select-none block w-full h-full"
                                />
                              ) : (
                              <label
                                className="w-full h-full flex flex-col items-center justify-center bg-slate-50/90 border-2 border-dashed border-blue-400 rounded-lg cursor-pointer text-blue-600 p-3 text-center pointer-events-auto select-none"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <ImageIcon size={24} className="mb-1 text-blue-500" />
                                <span className="text-xs font-bold">Choisir une image</span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  className="hidden"
                                  onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    if (f) {
                                      const r = new FileReader();
                                      r.onload = (ev) => {
                                        const url = ev.target?.result as string;
                                        if (url) {
                                          const updated = (doc.elements || []).map(eEl => eEl.id === el.id ? { ...eEl, content: url } : eEl);
                                          if (onChangeDocument) onChangeDocument({ ...doc, elements: updated });
                                        }
                                      };
                                      r.readAsDataURL(f);
                                    }
                                  }}
                                />
                              </label>
                            )}
                            {isSelected && !isExporting && !isPreviewMode && (
                              <label 
                                className="absolute top-2 right-2 bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-bold px-2 py-1 rounded shadow-md cursor-pointer flex items-center gap-1 z-50 transition-all pointer-events-auto select-none"
                                title="Changer / Remplacer cette image"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <ImageIcon size={11} />
                                <span>Changer image</span>
                                <input 
                                  type="file" 
                                  accept="image/*" 
                                  className="hidden" 
                                  onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    if (f) {
                                      const r = new FileReader();
                                      r.onload = (ev) => {
                                        const url = ev.target?.result as string;
                                        if (url) {
                                          const updated = (doc.elements || []).map(eEl => eEl.id === el.id ? { ...eEl, content: url } : eEl);
                                          if (onChangeDocument) onChangeDocument({ ...doc, elements: updated });
                                        }
                                      };
                                      r.readAsDataURL(f);
                                    }
                                  }}
                                />
                              </label>
                            )}
                          </div>
                        ); })()}
                        {el.type === "shape" && (
                          <div 
                            className="w-full h-full pointer-events-none select-none overflow-visible relative" 
                            style={{
                              width: `${safeElW}px`,
                              height: `${safeElH}px`,
                              fontFamily: `'${el.fontFamily || 'Inter'}', system-ui, -apple-system, sans-serif`
                            }}
                          >
                            <div dangerouslySetInnerHTML={{
                              __html: sanitizeSvgMarkup((() => {
                                const effectiveBorderW = el.borderWidth !== undefined ? el.borderWidth : 0;
                                if (el.pathPoints && el.pathPoints.length > 0) {
                                  const scaleX = safeElW / 100;
                                  const scaleY = safeElH / 100;
                                  const strokeScale = Math.max(scaleX, scaleY) || 1;
                                  const scaledBorder = effectiveBorderW > 0 ? effectiveBorderW / strokeScale : 0;
                                  const strokeColor = effectiveBorderW > 0 ? (el.borderColor && el.borderColor !== 'transparent' ? el.borderColor : '#0f172a') : 'none';
                                  return `<svg viewBox="0 0 ${safeElW} ${safeElH}" xmlns="http://www.w3.org/2000/svg" style="width: 100%; height: 100%; font-family: inherit; background: transparent; display: block;"><g transform="scale(${scaleX}, ${scaleY})"><path d="${getSvgPathFromPoints(el.pathPoints, el.pathSmooth)}" fill="${(el.backgroundColor && el.backgroundColor !== 'transparent') ? el.backgroundColor : 'transparent'}" stroke="${strokeColor}" stroke-width="${scaledBorder}" stroke-linejoin="round" /></g></svg>`;
                                }
                                let svg = el.content || '';
                                if (effectiveBorderW <= 0 && el.elementKind !== 'frame') {
                                  const hasFillNone = /\bfill=["']none["']/i.test(svg);
                                  if (!hasFillNone) {
                                    svg = svg
                                      .replace(/\bstroke=["'][^"']*["']/gi, 'stroke="none"')
                                      .replace(/\bstroke-width=["'][^"']*["']/gi, 'stroke-width="0"');
                                  }
                                }
                                svg = svg.replace(/<svg([^>]*)>/i, (match, p1) => {
                                  let inner = p1;
                                  inner = inner.replace(/\s+width="[^"]*"/ig, '');
                                  inner = inner.replace(/\s+height="[^"]*"/ig, '');
                                  if (!inner.includes('preserveAspectRatio')) {
                                    inner += ' preserveAspectRatio="none"';
                                  }
                                  if (!inner.includes('xmlns=')) {
                                    inner += ' xmlns="http://www.w3.org/2000/svg"';
                                  }
                                  if (inner.includes('style="')) {
                                    inner = inner.replace('style="', 'style="width: 100%; height: 100%; display: block; ');
                                  } else {
                                    inner += ' style="width: 100%; height: 100%; display: block;"';
                                  }
                                  return '<svg' + inner + '>';
                                });
                                return svg;
                              })())
                            }} className="w-full h-full absolute inset-0 pointer-events-none" />
                            {(Boolean(el.textContent) || editingTextId === el.id) && (
                              isExporting ? (
                                <div
                                  style={{
                                    position: 'absolute',
                                    top: 0,
                                    left: 0,
                                    right: 0,
                                    bottom: 0,
                                    zIndex: 10,
                                    width: '100%',
                                    height: '100%',
                                    background: 'transparent',
                                    border: 'none',
                                    outline: 'none',
                                    textAlign: (el.textAlign || "left") as any,
                                    color: el.color || "#1e293b",
                                    fontFamily: el.fontFamily || "Inter",
                                    fontSize: `${el.fontSize || 16}px`,
                                    fontWeight: el.fontWeight || "normal",
                                    fontStyle: el.fontStyle || "normal",
                                    textDecoration: el.textDecoration || "none",
                                    letterSpacing: el.letterSpacing !== undefined ? `${el.letterSpacing}px` : undefined,
                                    lineHeight: el.lineHeight !== undefined ? `${el.lineHeight}` : undefined,
                                    padding: '8px',
                                    whiteSpace: "pre-wrap",
                                    wordBreak: "break-word",
                                    overflow: "visible",
                                    boxSizing: 'border-box'
                                  }}
                                  className="leading-relaxed"
                                >
                                  {el.textContent || ""}
                                </div>
                              ) : (
                                <textarea
                                  id={`textarea-el-${el.id}`} 
                                  value={el.textContent || ""}
                                  onChange={(e) => {
                                    const updated = (doc.elements || []).map(eEl => eEl.id === el.id ? { ...eEl, textContent: e.target.value } : eEl);
                                    if (onChangeDocument) onChangeDocument({ ...doc, elements: updated });
                                  }}
                                  onFocus={() => {
                                    // Preserve natural cursor placement without auto-selecting all text
                                  }}
                                  onKeyDown={(e) => { if (e.key === "Escape") { setEditingTextId(null); (e.target as HTMLElement).blur(); } }}
                                  onPointerDown={(e) => e.stopPropagation()}
                                  placeholder=""
                                  style={{
                                    position: 'absolute',
                                    top: 0,
                                    left: 0,
                                    right: 0,
                                    bottom: 0,
                                    zIndex: 10,
                                    width: '100%',
                                    height: '100%',
                                    background: 'transparent',
                                    border: 'none',
                                    outline: 'none',
                                    resize: 'none',
                                    textAlign: (el.textAlign || "left") as any,
                                    color: el.color || "#1e293b",
                                    fontFamily: el.fontFamily || "Inter",
                                    fontSize: `${el.fontSize || 16}px`,
                                    fontWeight: el.fontWeight || "normal",
                                    fontStyle: el.fontStyle || "normal",
                                    textDecoration: el.textDecoration || "none",
                                    letterSpacing: el.letterSpacing !== undefined ? `${el.letterSpacing}px` : undefined,
                                    lineHeight: el.lineHeight !== undefined ? `${el.lineHeight}` : undefined,
                                    pointerEvents: isSelected ? "auto" : "none",
                                    padding: '8px',
                                    whiteSpace: "pre-wrap",
                                    wordBreak: "break-word",
                                    overflow: "visible",
                                    boxSizing: 'border-box'
                                  }}
                                  className="leading-relaxed"
                                />
                              )
                            )}
                          </div>
                        )}
                        {el.type === "text" && (() => {
                          const hasArabicText = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(el.content || '');
                          const isClickableLink = !!(el.linkData || el.link);
                          const linkColor = isClickableLink ? '#2563eb' : safeTextColor;
                          const linkDecoration = isClickableLink ? 'underline' : (el.textDecoration || 'none');
                          const linkCursor = isClickableLink ? 'pointer' : 'inherit';

                          if (isExporting) {
                            return (
                              <div
                                key="text-export"
                                dir={hasArabicText ? "rtl" : "auto"}
                                style={{
                                  fontFamily: el.fontFamily || "Inter",
                                  fontSize: `${el.fontSize || 14}px`,
                                  fontWeight: el.fontWeight || "normal",
                                  fontStyle: el.fontStyle || "normal",
                                  textDecoration: linkDecoration,
                                  textAlign: (el.textAlign || "left") as any,
                                  width: el.scaleX !== undefined && el.scaleX !== 1 ? `${100 / el.scaleX}%` : "100%",
                                  minHeight: `${safeElH}px`,
                                  height: "auto",
                                  padding: (el.id?.startsWith('el_pdf_') || isLegacyTextCard) ? '0px 2px' : '4px 6px',
                                  boxSizing: 'border-box',
                                  backgroundColor: safeTextBg,
                                  letterSpacing: el.letterSpacing !== undefined ? `${el.letterSpacing}px` : undefined,
                                  lineHeight: el.lineHeight !== undefined ? `${el.lineHeight}` : ((el.id?.startsWith('el_pdf_') || isLegacyTextCard) ? '1.25' : '1.35'),
                                  transform: el.scaleX !== undefined ? `scaleX(${el.scaleX})` : undefined,
                                  transformOrigin: "left top",
                                  position: "relative",
                                  zIndex: 10,
                                  whiteSpace: "pre-wrap",
                                  wordBreak: "break-word",
                                  overflow: "visible",
                                  unicodeBidi: "plaintext" as any,
                                  ...(el.textEffect === "shadow" ? { textShadow: "2px 2px 4px rgba(0,0,0,0.4)" } :
                                      el.textEffect === "lift" ? { textShadow: "0 5px 12px rgba(0,0,0,0.35)" } :
                                      el.textEffect === "hollow" ? { WebkitTextStroke: `1.5px ${linkColor}`, color: "transparent", WebkitTextFillColor: "transparent" } :
                                      el.textEffect === "neon" ? { textShadow: `0 0 5px ${linkColor}, 0 0 10px ${linkColor}, 0 0 20px ${linkColor}` } :
                                      el.textEffect === "echo" ? { textShadow: "3px 3px 0px rgba(79, 70, 229, 0.5), 6px 6px 0px rgba(79, 70, 229, 0.25)" } : {}),
                                  color: linkColor
                                }}
                              >
                                {el.textRuns && el.textRuns.length > 0 ? (
                                  el.textRuns.map((run, rIdx) => (
                                    <span
                                      key={rIdx}
                                      style={{
                                        color: isClickableLink ? '#2563eb' : (run.color || linkColor),
                                        fontWeight: run.fontWeight || el.fontWeight || 'normal',
                                        fontStyle: run.fontStyle || el.fontStyle || 'normal',
                                        fontSize: run.fontSize ? `${run.fontSize}px` : undefined,
                                        fontFamily: run.fontFamily || el.fontFamily || 'Inter',
                                        textDecoration: isClickableLink ? 'underline' : (run.textDecoration || 'none')
                                      }}
                                    >
                                      {run.text}
                                    </span>
                                  ))
                                ) : (
                                  el.content
                                )}
                              </div>
                            );
                          }

                          const isEditing = editingTextId === el.id;

                          if (!isEditing) {
                            return (
                              <div
                                key="text-view"
                                dir={hasArabicText ? "rtl" : "auto"}
                                style={{
                                  fontFamily: el.fontFamily || "Inter",
                                  fontSize: `${el.fontSize || 14}px`,
                                  fontWeight: el.fontWeight || "normal",
                                  fontStyle: el.fontStyle || "normal",
                                  textDecoration: linkDecoration,
                                  textAlign: (el.textAlign || "left") as any,
                                  width: el.scaleX !== undefined && el.scaleX !== 1 ? `${100 / el.scaleX}%` : "100%",
                                  minHeight: `${safeElH}px`,
                                  height: 'auto',
                                  background: safeTextBg,
                                  color: linkColor,
                                  outline: "none",
                                  border: "none",
                                  pointerEvents: isClickableLink ? "auto" : "none",
                                  cursor: linkCursor,
                                  padding: (el.id?.startsWith('el_pdf_') || isLegacyTextCard) ? '0px 2px' : '4px 6px',
                                  letterSpacing: el.letterSpacing !== undefined ? `${el.letterSpacing}px` : undefined,
                                  lineHeight: el.lineHeight !== undefined ? `${el.lineHeight}` : ((el.id?.startsWith('el_pdf_') || isLegacyTextCard) ? '1.25' : '1.35'),
                                  transform: el.scaleX !== undefined ? `scaleX(${el.scaleX})` : undefined,
                                  transformOrigin: "left top",
                                  position: "relative",
                                  zIndex: 10,
                                  whiteSpace: "pre-wrap",
                                  wordBreak: "break-word",
                                  overflow: "visible",
                                  boxSizing: "border-box",
                                  userSelect: "none",
                                  unicodeBidi: "plaintext" as any,
                                  ...(el.textEffect === "shadow" ? { textShadow: "2px 2px 4px rgba(0,0,0,0.4)" } :
                                      el.textEffect === "lift" ? { textShadow: "0 5px 12px rgba(0,0,0,0.35)" } :
                                      el.textEffect === "hollow" ? { WebkitTextStroke: `1.5px ${linkColor}`, color: "transparent", WebkitTextFillColor: "transparent" } :
                                      el.textEffect === "neon" ? { textShadow: `0 0 5px ${linkColor}, 0 0 10px ${linkColor}, 0 0 20px ${linkColor}` } :
                                      el.textEffect === "echo" ? { textShadow: "3px 3px 0px rgba(79, 70, 229, 0.5), 6px 6px 0px rgba(79, 70, 229, 0.25)" } : {}),
                                  ...(linkColor.startsWith("linear-gradient") ? {
                                    background: linkColor,
                                    WebkitBackgroundClip: "text",
                                    WebkitTextFillColor: "transparent",
                                    backgroundImage: linkColor,
                                  } : (el.textEffect !== "hollow" ? {
                                    color: linkColor
                                  } : {}))
                                }}
                              >
                                {el.textRuns && el.textRuns.length > 0 ? (
                                  el.textRuns.map((run, rIdx) => (
                                    <span
                                      key={rIdx}
                                      style={{
                                        color: isClickableLink ? '#2563eb' : (run.color || linkColor),
                                        fontWeight: run.fontWeight || el.fontWeight || 'normal',
                                        fontStyle: run.fontStyle || el.fontStyle || 'normal',
                                        fontSize: run.fontSize ? `${run.fontSize}px` : undefined,
                                        fontFamily: run.fontFamily || el.fontFamily || 'Inter',
                                        textDecoration: isClickableLink ? 'underline' : (run.textDecoration || 'none'),
                                        cursor: linkCursor
                                      }}
                                    >
                                      {run.text}
                                    </span>
                                  ))
                                ) : (
                                  <span style={{ color: linkColor, textDecoration: linkDecoration, cursor: linkCursor }}>
                                    {el.content}
                                  </span>
                                )}
                              </div>
                            );
                          }

                          return (
                            <textarea
                              key="text-edit"
                              id={`textarea-el-${el.id}`}
                              value={el.content}
                              dir={hasArabicText ? "rtl" : "auto"}
                              autoFocus
                              onChange={(e) => {
                                const newContent = e.target.value;
                                e.target.style.height = 'auto';
                                const scrollH = e.target.scrollHeight;
                                const lineCount = (newContent.match(/\n/g) || []).length + 1;
                                const lineEst = Math.ceil(lineCount * (el.fontSize || 14) * (el.lineHeight || 1.28) + 8);
                                const neededHeight = Math.max(22, scrollH, lineEst);
                                const oldHeight = el.height || 24;
                                const deltaHPx = neededHeight - oldHeight;
                                const deltaYPercent = (deltaHPx / pageH) * 100;

                                const elLeftPct = el.x || 0;
                                const elRightPct = elLeftPct + ((el.width || 100) / pageW) * 100;

                                const updated = (doc.elements || []).map(eEl => {
                                  if (eEl.id === el.id) {
                                    return { ...eEl, content: newContent, height: neededHeight, isModified: true };
                                  }
                                  // Smart vertical anti-overlap reflow for paragraphs below in the same column
                                  if (
                                    Math.abs(deltaHPx) > 2 &&
                                    eEl.pageIndex === el.pageIndex &&
                                    eEl.type === "text" &&
                                    (eEl.y || 0) > (el.y || 0) + 0.5
                                  ) {
                                    const otherLeft = eEl.x || 0;
                                    const otherRight = otherLeft + ((eEl.width || 100) / pageW) * 100;
                                    const horizOverlap = Math.min(elRightPct, otherRight) - Math.max(elLeftPct, otherLeft);
                                    if (horizOverlap > 5) {
                                      return {
                                        ...eEl,
                                        y: Math.max(0, Math.min(98, (eEl.y || 0) + deltaYPercent))
                                      };
                                    }
                                  }
                                  return eEl;
                                });
                                if (onChangeDocument) onChangeDocument({ ...doc, elements: updated });
                              }}
                              onBlur={() => {
                                setEditingTextId(null);
                              }}
                              onFocus={() => {
                                // Natural cursor placement
                              }}
                              onKeyDown={(e) => { if (e.key === "Escape") { setEditingTextId(null); (e.target as HTMLElement).blur(); } }}
                              onPointerDown={(e) => e.stopPropagation()}
                              style={{
                                fontFamily: el.fontFamily || "Inter",
                                fontSize: `${el.fontSize || 14}px`,
                                fontWeight: el.fontWeight || "normal",
                                fontStyle: el.fontStyle || "normal",
                                textDecoration: el.textDecoration || "none",
                                textAlign: (el.textAlign || "left") as any,
                                width: el.scaleX !== undefined && el.scaleX !== 1 ? `${100 / el.scaleX}%` : "100%",
                                minHeight: `${Math.max(24, safeElH)}px`,
                                height: 'auto',
                                resize: 'none',
                                background: safeTextBg,
                                color: safeTextColor,
                                outline: "none",
                                border: "none",
                                pointerEvents: "auto",
                                padding: (el.id?.startsWith('el_pdf_') || isLegacyTextCard) ? '0px 2px' : '4px 6px',
                                letterSpacing: el.letterSpacing !== undefined ? `${el.letterSpacing}px` : undefined,
                                lineHeight: el.lineHeight !== undefined ? `${el.lineHeight}` : ((el.id?.startsWith('el_pdf_') || isLegacyTextCard) ? '1.25' : '1.35'),
                                transform: el.scaleX !== undefined ? `scaleX(${el.scaleX})` : undefined,
                                transformOrigin: "left top",
                                position: "relative",
                                zIndex: 10,
                                whiteSpace: "pre-wrap",
                                wordBreak: "break-word",
                                overflow: "visible",
                                boxSizing: "border-box",
                                unicodeBidi: "plaintext" as any,
                                ...(el.textEffect === "shadow" ? { textShadow: "2px 2px 4px rgba(0,0,0,0.4)" } :
                                    el.textEffect === "lift" ? { textShadow: "0 5px 12px rgba(0,0,0,0.35)" } :
                                    el.textEffect === "hollow" ? { WebkitTextStroke: `1.5px ${safeTextColor}`, color: "transparent", WebkitTextFillColor: "transparent" } :
                                    el.textEffect === "neon" ? { textShadow: `0 0 5px ${safeTextColor}, 0 0 10px ${safeTextColor}, 0 0 20px ${safeTextColor}` } :
                                    el.textEffect === "echo" ? { textShadow: "3px 3px 0px rgba(79, 70, 229, 0.5), 6px 6px 0px rgba(79, 70, 229, 0.25)" } : {}),
                                ...(safeTextColor.startsWith("linear-gradient") ? {
                                  background: safeTextColor,
                                  WebkitBackgroundClip: "text",
                                  WebkitTextFillColor: "transparent",
                                  backgroundImage: safeTextColor,
                                } : (el.textEffect !== "hollow" ? {
                                  color: safeTextColor
                                } : {}))
                              }}
                              className="placeholder-slate-400 outline-none border-none focus:outline-none"
                            />
                          );
                        })()}
                        
                        {el.type === "table" && (() => {
                          let tData;
                          try {
                            tData = JSON.parse(el.content);
                          } catch (e) {
                            tData = { headers: ["A", "B", "C"], rows: [["", "", ""]], colWidths: [100, 100, 100] };
                          }
                          const styles = tData.styles || { themeColor: "#4f46e5", headerBg: "#f1f5f9", textColor: "#1e293b", borderColor: "#e2e8f0" };
                          return (
                            <div className="w-full h-full overflow-hidden select-text bg-white rounded-lg shadow-sm border" style={{ borderColor: styles.borderColor, pointerEvents: "auto" }} onClick={(e) => { e.stopPropagation(); setSelectedElementIds([el.id]); }}>
                              <table className="w-full h-full border-collapse" style={{ borderColor: styles.borderColor }}>
                                <thead>
                                  <tr style={{ backgroundColor: styles.headerBg }}>
                                    {tData.headers.map((hdr: string, cIdx: number) => {
                                      const isHeaderEditing = editingCell?.elementId === el.id && editingCell?.rowIndex === -1 && editingCell?.colIndex === cIdx;
                                      return (
                                        <th 
                                          key={cIdx} 
                                          className="border font-extrabold text-[11px] text-center relative" 
                                          style={{ 
                                            borderColor: styles.borderColor, 
                                            width: tData.colWidths && tData.colWidths[cIdx] ? `${tData.colWidths[cIdx]}%` : `${100 / tData.headers.length}%`
                                          }}
                                        >
                                          {isHeaderEditing ? (
                                            <input
                                              type="text"
                                              defaultValue={hdr}
                                              autoFocus
                                              onBlur={(e) => {
                                                const newValue = e.target.value;
                                                const updated = (doc.elements || []).map(eEl => {
                                                  if (eEl.id === el.id) {
                                                    try {
                                                      const parsed = JSON.parse(eEl.content);
                                                      parsed.headers[cIdx] = newValue;
                                                      return { ...eEl, content: JSON.stringify(parsed) };
                                                    } catch (err) { console.error(err); }
                                                  }
                                                  return eEl;
                                                });
                                                if (onChangeDocument) onChangeDocument({ ...doc, elements: updated });
                                                setTimeout(() => {
                                                  setEditingCell(prev => prev?.elementId === el.id && prev.rowIndex === -1 && prev.colIndex === cIdx ? null : prev);
                                                }, 50);
                                              }}
                                              onKeyDown={(e) => {
                                                if (e.key === "Enter") {
                                                  e.preventDefault();
                                                  e.currentTarget.blur();
                                                  if (tData.rows.length > 0) {
                                                    setEditingCell({ elementId: el.id, rowIndex: 0, colIndex: cIdx });
                                                  }
                                                } else if (e.key === "Tab") {
                                                  e.preventDefault();
                                                  e.currentTarget.blur();
                                                  if (e.shiftKey) {
                                                    if (cIdx > 0) setEditingCell({ elementId: el.id, rowIndex: -1, colIndex: cIdx - 1 });
                                                  } else {
                                                    if (cIdx < tData.headers.length - 1) setEditingCell({ elementId: el.id, rowIndex: -1, colIndex: cIdx + 1 });
                                                  }
                                                }
                                              }}
                                              onPointerDown={(e) => e.stopPropagation()}
                                              className="w-full h-full text-center bg-indigo-50/80 outline-none text-[11px] font-extrabold text-slate-800"
                                            />
                                          ) : (
                                            <div 
                                              className="w-full h-full flex items-center justify-center cursor-edit px-2 select-text py-1.5"
                                              onDoubleClick={(e) => {
                                                e.stopPropagation();
                                                if (!isPreviewMode && !isExporting) {
                                                  setEditingCell({ elementId: el.id, rowIndex: -1, colIndex: cIdx });
                                                }
                                              }}
                                            >
                                              {hdr}
                                            </div>
                                          )}
                                        </th>
                                      );
                                    })}
                                  </tr>
                                </thead>
                                <tbody>
                                  {tData.rows.map((row: string[], rIdx: number) => (
                                    <tr key={rIdx} className="hover:bg-slate-50/40">
                                      {row.map((cell: string, cIdx: number) => {
                                        const isCellEditing = editingCell?.elementId === el.id && editingCell?.rowIndex === rIdx && editingCell?.colIndex === cIdx;
                                        return (
                                          <td 
                                            key={cIdx} 
                                            className="border relative text-slate-700 bg-white"
                                            style={{ borderColor: styles.borderColor }}
                                          >
                                            {isCellEditing ? (
                                              <input
                                                type="text"
                                                defaultValue={cell}
                                                autoFocus
                                                onBlur={(e) => {
                                                  const newValue = e.target.value;
                                                  const updated = (doc.elements || []).map(eEl => {
                                                    if (eEl.id === el.id) {
                                                      try {
                                                        const parsed = JSON.parse(eEl.content);
                                                        parsed.rows[rIdx][cIdx] = newValue;
                                                        return { ...eEl, content: JSON.stringify(parsed) };
                                                      } catch (err) { console.error(err); }
                                                    }
                                                    return eEl;
                                                  });
                                                  if (onChangeDocument) onChangeDocument({ ...doc, elements: updated });
                                                  setTimeout(() => {
                                                    setEditingCell(prev => prev?.elementId === el.id && prev.rowIndex === rIdx && prev.colIndex === cIdx ? null : prev);
                                                  }, 50);
                                                }}
                                                onKeyDown={(e) => {
                                                  if (e.key === "Enter") {
                                                    e.preventDefault();
                                                    e.currentTarget.blur();
                                                    if (rIdx < tData.rows.length - 1) {
                                                      setEditingCell({ elementId: el.id, rowIndex: rIdx + 1, colIndex: cIdx });
                                                    }
                                                  } else if (e.key === "Tab") {
                                                    e.preventDefault();
                                                    e.currentTarget.blur();
                                                    if (e.shiftKey) {
                                                      if (cIdx > 0) setEditingCell({ elementId: el.id, rowIndex: rIdx, colIndex: cIdx - 1 });
                                                    } else {
                                                      if (cIdx < row.length - 1) setEditingCell({ elementId: el.id, rowIndex: rIdx, colIndex: cIdx + 1 });
                                                    }
                                                  }
                                                }}
                                                onPointerDown={(e) => e.stopPropagation()}
                                                className="absolute inset-0 w-full h-full px-2 outline-none border-2 border-indigo-500 bg-indigo-50/20 text-xs font-semibold"
                                              />
                                            ) : (
                                              <div 
                                                className="absolute inset-0 w-full h-full px-2.5 py-1.5 text-xs truncate cursor-text flex items-center font-semibold justify-start select-text"
                                                onDoubleClick={(e) => {
                                                  e.stopPropagation();
                                                  if (!isPreviewMode && !isExporting) {
                                                    setEditingCell({ elementId: el.id, rowIndex: rIdx, colIndex: cIdx });
                                                  }
                                                }}
                                              >
                                                {/* Fallback render without evaluateTableCellDisplay since we might not have it in context, wait actually I remember it was there: */}
                                                {typeof evaluateTableCellDisplay === "function" ? evaluateTableCellDisplay(cell, rIdx, cIdx, tData.rows) : cell}
                                              </div>
                                            )}
                                          </td>
                                        );
                                      })}
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          );
                        })()}

                      </div>
{editingShapeId === el.id && el.pathPoints && !isExporting && !isPreviewMode && (
                          <>
                            {el.pathPoints.map((pt, ptIdx) => (
                              <div
                                key={ptIdx}
                                onPointerDown={(e) => startNodeDrag(e, el.id, ptIdx)}
                                onDoubleClick={(e) => {
                                  e.stopPropagation();
                                  if (el.pathPoints!.length > 3) {
                                    const newPoints = el.pathPoints!.filter((_, i) => i !== ptIdx);
                                    const updated = (doc.elements || []).map(eEl => eEl.id === el.id ? { ...eEl, pathPoints: newPoints } : eEl);
                                    if (onChangeDocument) onChangeDocument({ ...doc, elements: updated });
                                  }
                                }}
                                className="absolute w-3 h-3 bg-white border-2 border-indigo-600 rounded-full shadow hover:scale-125 z-[80] transition-transform cursor-pointer"
                                style={{
                                  left: `${pt.x}%`,
                                  top: `${pt.y}%`,
                                  transform: 'translate(-50%, -50%)',
                                  touchAction: 'none'
                                }}
                                title="Déplacer le point (Double-clic pour supprimer)"
                              />
                            ))}
                          </>
                        )}
                        {isSelected && showResizeHandles && !isPreviewMode && !isExporting && editingShapeId !== el.id && editingTextId !== el.id && (
                          <>
                            {/* Live Size Badge */}
                            {resizingBadge?.id === el.id && (
                              <div className="absolute -bottom-8 left-1/2 -translate-x-1/2 bg-slate-900/90 text-white text-[10px] font-mono font-semibold px-2 py-0.5 rounded shadow-lg pointer-events-none whitespace-nowrap z-[70]">
                                {resizingBadge.w} × {resizingBadge.h} px
                              </div>
                            )}

                            {/* 4 Corner Handles */}
                            {[
                              { id: 'nw', className: '-top-1 -left-1 cursor-nwse-resize', title: 'Ajuster Haut-Gauche' },
                              { id: 'ne', className: '-top-1 -right-1 cursor-nesw-resize', title: 'Ajuster Haut-Droite' },
                              { id: 'se', className: '-bottom-1 -right-1 cursor-nwse-resize', title: 'Ajuster Bas-Droite' },
                              { id: 'sw', className: '-bottom-1 -left-1 cursor-nesw-resize', title: 'Ajuster Bas-Gauche' },
                            ].map(h => (
                              <div 
                                key={h.id}
                                onPointerDown={(e) => startNativeResize(e, el.id, h.id as any, 'element')}
                                className={`absolute w-4 h-4 bg-white border-2 border-blue-600 rounded shadow-sm hover:scale-110 z-50 transition-transform touch-none flex items-center justify-center before:content-[''] before:absolute before:-inset-3 ${h.className.replace('-top-1', '-top-2').replace('-bottom-1', '-bottom-2').replace('-left-1', '-left-2').replace('-right-1', '-right-2')}`}
                                style={{ touchAction: 'none' }}
                                title={h.title}
                              />
                            ))}

                            {/* 4 Pill Side Handles */}
                            <div 
                              onPointerDown={(e) => startNativeResize(e, el.id, 'w', 'element')}
                              className="absolute top-1/2 -left-1 -translate-y-1/2 w-3 h-5 before:content-[''] before:absolute before:-inset-3 bg-white border border-blue-600 rounded-xs shadow-xs hover:scale-125 z-50 transition-transform touch-none cursor-ew-resize"
                              style={{ touchAction: 'none' }}
                              title="Ajuster Largeur Gauche"
                            />
                            <div 
                              onPointerDown={(e) => startNativeResize(e, el.id, 'e', 'element')}
                              className="absolute top-1/2 -right-1 -translate-y-1/2 w-3 h-5 before:content-[''] before:absolute before:-inset-3 bg-white border border-blue-600 rounded-xs shadow-xs hover:scale-125 z-50 transition-transform touch-none cursor-ew-resize"
                              style={{ touchAction: 'none' }}
                              title="Ajuster Largeur Droite"
                            />
                            <div 
                              onPointerDown={(e) => startNativeResize(e, el.id, 'n', 'element')}
                              className="absolute -top-1 left-1/2 -translate-x-1/2 w-5 h-3 before:content-[''] before:absolute before:-inset-3 bg-white border border-blue-600 rounded-xs shadow-xs hover:scale-125 z-50 transition-transform touch-none cursor-ns-resize"
                              style={{ touchAction: 'none' }}
                              title="Ajuster Hauteur Haut"
                            />
                            <div 
                              onPointerDown={(e) => startNativeResize(e, el.id, 's', 'element')}
                              className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-5 h-3 before:content-[''] before:absolute before:-inset-3 bg-white border border-blue-600 rounded-xs shadow-xs hover:scale-125 z-50 transition-transform touch-none cursor-ns-resize"
                              style={{ touchAction: 'none' }}
                              title="Ajuster Hauteur Bas"
                            />
                          </>
                        )}

                      </div>
                    );
                  })()}
                </DraggableElementNode>
                  );
                })}


                {/* Editor page content */}
                <div className="flex-1 flex flex-col h-full w-full relative">

                  {/* Page Title (Only on the very first page) */}

                  
                  {(!isVisual || userForcedWordMode || !doc.pageBackgrounds?.[index] || doc.pageBackgrounds[index] === '#ffffff') && (
                    <div
                      id={`document-page-inner-container-${index}`}
                      className="flex-1 flex flex-col w-full h-full relative min-h-0 overflow-visible"
                      onClick={(e) => {
                        const target = e.target as HTMLElement;
                        if (target.closest("[data-block-id]") || target.closest("[data-sig-id]") || target.closest("[data-tpl-cadrage-ui]")) return;

                        // Do not activate framing (cadrage) on blank pages or plain text documents
                        if (!isTemplatePage) {
                          if (selectedTplLayerInfo) {
                            setSelectedTplLayerInfo(null);
                          }
                          return;
                        }

                        const ed = document.getElementById(`document-page-editor-${index}`);
                        if (!ed) return;

                        // If the user is currently in text-editing mode (Cadrage disabled) on a selected element and clicks inside that same element, let them type naturally!
                        if (
                          selectedTplLayerInfo &&
                          selectedTplLayerInfo.pageIndex === index &&
                          !selectedTplLayerInfo.showCadrageHandles
                        ) {
                          const currentDomNode = getSelectedTemplateDomNode(selectedTplLayerInfo);
                          if (currentDomNode && currentDomNode.contains(target)) {
                            const nextBox = computeTemplateElementBox(currentDomNode, index);
                            setSelectedTplLayerInfo((prev) => (prev ? { ...prev, box: nextBox } : null));
                            return;
                          }
                        }

                        const resolved = resolveAtomicTemplateTarget(target, ed);
                        if (resolved) {
                          selectTemplateElementFromClick(resolved.targetEl, index, resolved.subShape, false);
                        } else {
                          // Clicked in empty space ("dans le vide") -> hide Cadrage immediately!
                          setSelectedTplLayerInfo(null);
                        }
                      }}
                    >
                      {isTemplatePage && (
                        <style>{`
                          #document-page-editor-${index} > div:first-child,
                          #document-page-viewer-page-${index} > div:first-child,
                          [data-simplify-template="true"] {
                            min-height: ${pageH}px !important;
                            height: 100% !important;
                            flex: 1 1 auto !important;
                          }
                          #document-page-editor-${index} svg {
                            z-index: 6 !important;
                            pointer-events: none !important;
                          }
                          #document-page-editor-${index} svg path,
                          #document-page-editor-${index} svg circle,
                          #document-page-editor-${index} svg rect,
                          #document-page-editor-${index} svg polygon {
                            pointer-events: auto !important;
                            cursor: pointer !important;
                          }
                          #document-page-editor-${index} [data-tpl-layer^="branding-"] {
                            pointer-events: auto !important;
                            cursor: move !important;
                            z-index: 35 !important;
                          }
                          #document-page-editor-${index} [data-tpl-layer]:hover,
                          #document-page-editor-${index} [data-tpl-atom]:hover,
                          #document-page-editor-${index} img:hover {
                            outline: 1.5px dashed rgba(37, 99, 235, 0.55);
                            outline-offset: 2px;
                          }
                        `}</style>
                      )}

                      {/* Subtle outline when Cadrage is disabled (Text Entry Mode) — clean with no top floating pill */}
                      {selectedTplLayerInfo &&
                        selectedTplLayerInfo.pageIndex === index &&
                        !selectedTplLayerInfo.showCadrageHandles &&
                        !isPreviewMode &&
                        !isExporting && (
                          <div
                            data-tpl-cadrage-ui="true"
                            style={{
                              position: "absolute",
                              left: `${selectedTplLayerInfo.box.x}px`,
                              top: `${selectedTplLayerInfo.box.y}px`,
                              width: `${selectedTplLayerInfo.box.width}px`,
                              height: `${selectedTplLayerInfo.box.height}px`,
                              transform: selectedTplLayerInfo.rotation ? `rotate(${selectedTplLayerInfo.rotation}deg)` : undefined,
                              transformOrigin: "center center",
                              zIndex: 80,
                              pointerEvents: "none",
                            }}
                            className="border border-dashed border-blue-500/80 rounded-[2px]"
                          />
                        )}

                      {/* Full-Surface Fluid Drag & Resize Encadrement + Isolated, Large, Smart-Positioned Move (✢) & Rotate (↻) Buttons */}
                      {selectedTplLayerInfo &&
                        selectedTplLayerInfo.pageIndex === index &&
                        selectedTplLayerInfo.showCadrageHandles &&
                        !isPreviewMode &&
                        !isExporting && (() => {
                          const tplCtrlLayout = getIsolatedCadrageControlsLayout(
                            selectedTplLayerInfo.box,
                            pageW,
                            pageH,
                            zoom || 1
                          );
                          return (
                            <>
                              {/* Rotatable Blue Cadrage Frame + 8 Resize Handles (No top blue pill!) */}
                              <div
                                data-tpl-cadrage-ui="true"
                                style={{
                                  position: "absolute",
                                  left: `${selectedTplLayerInfo.box.x}px`,
                                  top: `${selectedTplLayerInfo.box.y}px`,
                                  width: `${selectedTplLayerInfo.box.width}px`,
                                  height: `${selectedTplLayerInfo.box.height}px`,
                                  transform: selectedTplLayerInfo.rotation ? `rotate(${selectedTplLayerInfo.rotation}deg)` : undefined,
                                  transformOrigin: "center center",
                                  borderWidth: `${Math.max(2, Math.round(2 * tplCtrlLayout.handleScale))}px`,
                                  zIndex: 88,
                                  pointerEvents: "none",
                                }}
                                className="border-blue-600 rounded-[2px] shadow-[0_0_0_1px_rgba(37,99,235,0.20)]"
                              >
                                {/* 100% FULL-SURFACE FLUID DRAG ZONE */}
                                <div
                                  onPointerDown={startTplLayerDrag}
                                  onClick={(e) => e.stopPropagation()}
                                  onDoubleClick={(e) => {
                                    e.stopPropagation();
                                    if (selectedTplLayerInfo.kind === "text") {
                                      const domNode = getSelectedTemplateDomNode(selectedTplLayerInfo);
                                      setSelectedTplLayerInfo((prev) =>
                                        prev ? { ...prev, showCadrageHandles: false } : null
                                      );
                                      if (domNode) {
                                        setTimeout(() => focusTemplateTextForEditing(domNode, index), 20);
                                      }
                                    }
                                  }}
                                  style={{ touchAction: "none", pointerEvents: "auto" }}
                                  className="absolute inset-0 z-40 cursor-move select-none bg-blue-500/[0.03] active:bg-blue-500/[0.08] transition-colors"
                                  title="Glisser pour déplacer librement · Désactivez 'Cadrage' (ou double-cliquez) pour saisir du texte"
                                />

                                {/* 4 Corner Handles (nw, ne, se, sw) */}
                                {[
                                  { id: "nw", className: "-top-2 -left-2 cursor-nwse-resize", title: "Ajuster Haut-Gauche" },
                                  { id: "ne", className: "-top-2 -right-2 cursor-nesw-resize", title: "Ajuster Haut-Droite" },
                                  { id: "se", className: "-bottom-2 -right-2 cursor-nwse-resize", title: "Ajuster Bas-Droite" },
                                  { id: "sw", className: "-bottom-2 -left-2 cursor-nesw-resize", title: "Ajuster Bas-Gauche" },
                                ].map((h) => (
                                  <div
                                    key={h.id}
                                    onPointerDown={(e) => startTplLayerResize(e, h.id as any)}
                                    onClick={(e) => e.stopPropagation()}
                                    style={{
                                      touchAction: "none",
                                      pointerEvents: "auto",
                                      transform: `scale(${tplCtrlLayout.handleScale})`,
                                    }}
                                    className={`absolute w-4 h-4 bg-white border-2 border-blue-600 rounded shadow-sm hover:scale-110 z-50 transition-transform flex items-center justify-center before:content-[''] before:absolute before:-inset-3.5 ${h.className}`}
                                    title={h.title}
                                  />
                                ))}

                                {/* 4 Pill Side Handles (w, e, n, s) */}
                                <div
                                  onPointerDown={(e) => startTplLayerResize(e, "w")}
                                  onClick={(e) => e.stopPropagation()}
                                  style={{
                                    touchAction: "none",
                                    pointerEvents: "auto",
                                    transform: `translateY(-50%) scale(${tplCtrlLayout.handleScale})`,
                                  }}
                                  className="absolute top-1/2 -left-1.5 w-3 h-5 before:content-[''] before:absolute before:-inset-3.5 bg-white border border-blue-600 rounded-xs shadow-xs hover:scale-125 z-50 transition-transform cursor-ew-resize"
                                  title="Ajuster Largeur Gauche"
                                />
                                <div
                                  onPointerDown={(e) => startTplLayerResize(e, "e")}
                                  onClick={(e) => e.stopPropagation()}
                                  style={{
                                    touchAction: "none",
                                    pointerEvents: "auto",
                                    transform: `translateY(-50%) scale(${tplCtrlLayout.handleScale})`,
                                  }}
                                  className="absolute top-1/2 -right-1.5 w-3 h-5 before:content-[''] before:absolute before:-inset-3.5 bg-white border border-blue-600 rounded-xs shadow-xs hover:scale-125 z-50 transition-transform cursor-ew-resize"
                                  title="Ajuster Largeur Droite"
                                />
                                <div
                                  onPointerDown={(e) => startTplLayerResize(e, "n")}
                                  onClick={(e) => e.stopPropagation()}
                                  style={{
                                    touchAction: "none",
                                    pointerEvents: "auto",
                                    transform: `translateX(-50%) scale(${tplCtrlLayout.handleScale})`,
                                  }}
                                  className="absolute -top-1.5 left-1/2 w-5 h-3 before:content-[''] before:absolute before:-inset-3.5 bg-white border border-blue-600 rounded-xs shadow-xs hover:scale-125 z-50 transition-transform cursor-ns-resize"
                                  title="Ajuster Hauteur Haut"
                                />
                                <div
                                  onPointerDown={(e) => startTplLayerResize(e, "s")}
                                  onClick={(e) => e.stopPropagation()}
                                  style={{
                                    touchAction: "none",
                                    pointerEvents: "auto",
                                    transform: `translateX(-50%) scale(${tplCtrlLayout.handleScale})`,
                                  }}
                                  className="absolute -bottom-1.5 left-1/2 w-5 h-3 before:content-[''] before:absolute before:-inset-3.5 bg-white border border-blue-600 rounded-xs shadow-xs hover:scale-125 z-50 transition-transform cursor-ns-resize"
                                  title="Ajuster Hauteur Bas"
                                />
                              </div>

                              {/* Non-Rotated Smart Overlay for Isolated Move (✢) & Isolated Rotate (↻) Buttons */}
                              <div
                                data-tpl-cadrage-ui="true"
                                style={{
                                  position: "absolute",
                                  left: `${selectedTplLayerInfo.box.x}px`,
                                  top: `${selectedTplLayerInfo.box.y}px`,
                                  width: `${selectedTplLayerInfo.box.width}px`,
                                  height: `${selectedTplLayerInfo.box.height}px`,
                                  zIndex: 92,
                                  pointerEvents: "none",
                                }}
                              >
                                {/* ISOLATED LARGE MOVE BUTTON (✢) */}
                                <button
                                  type="button"
                                  data-tpl-companion-move="true"
                                  onPointerDown={startTplLayerDrag}
                                  onClick={(e) => e.stopPropagation()}
                                  style={{
                                    touchAction: "none",
                                    pointerEvents: "auto",
                                    left: `${tplCtrlLayout.movePos.left}px`,
                                    top: `${tplCtrlLayout.movePos.top}px`,
                                    width: `${tplCtrlLayout.btnSize}px`,
                                    height: `${tplCtrlLayout.btnSize}px`,
                                    borderRadius: `${tplCtrlLayout.radiusPx}px`,
                                    borderWidth: `${tplCtrlLayout.borderPx}px`,
                                  }}
                                  className="absolute bg-white border-slate-300 hover:border-blue-600 active:bg-blue-600 text-slate-900 hover:text-blue-600 active:text-white shadow-[0_8px_24px_rgba(15,23,42,0.28)] flex items-center justify-center cursor-grab active:cursor-grabbing select-none transition-colors"
                                  title="Maintenir et glisser ce bouton avec le doigt pour déplacer l'élément facilement"
                                >
                                  <Move size={tplCtrlLayout.iconSize} strokeWidth={2.5} />
                                </button>

                                {/* ISOLATED LARGE ROTATE BUTTON (↻) */}
                                <button
                                  type="button"
                                  data-tpl-companion-rotate="true"
                                  onPointerDown={startTplLayerRotate}
                                  onClick={(e) => e.stopPropagation()}
                                  style={{
                                    touchAction: "none",
                                    pointerEvents: "auto",
                                    left: `${tplCtrlLayout.rotatePos.left}px`,
                                    top: `${tplCtrlLayout.rotatePos.top}px`,
                                    width: `${tplCtrlLayout.btnSize}px`,
                                    height: `${tplCtrlLayout.btnSize}px`,
                                    borderRadius: "9999px",
                                    borderWidth: `${tplCtrlLayout.borderPx}px`,
                                  }}
                                  className="absolute bg-white border-blue-500 hover:border-blue-700 active:bg-blue-600 text-blue-600 hover:text-blue-700 active:text-white shadow-[0_8px_24px_rgba(37,99,235,0.28)] flex items-center justify-center cursor-grab active:cursor-grabbing select-none transition-colors"
                                  title="Maintenir et glisser ce bouton pour faire pivoter l'élément avec fluidité"
                                >
                                  <RotateCw size={tplCtrlLayout.iconSize} strokeWidth={2.5} />
                                </button>

                                {/* QUICK TEXT EDIT BUTTON (✍️) */}
                                {selectedTplLayerInfo.kind === "text" && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      const domNode = getSelectedTemplateDomNode(selectedTplLayerInfo);
                                      setSelectedTplLayerInfo((prev) =>
                                        prev ? { ...prev, showCadrageHandles: false } : null
                                      );
                                      if (domNode) {
                                        setTimeout(() => focusTemplateTextForEditing(domNode, index), 20);
                                      }
                                    }}
                                    style={{
                                      touchAction: "auto",
                                      pointerEvents: "auto",
                                      left: "50%",
                                      top: "-30px",
                                      transform: "translateX(-50%)",
                                    }}
                                    className="absolute bg-amber-500 hover:bg-amber-600 active:bg-amber-700 text-white font-extrabold text-[11px] px-3 py-1 rounded-full shadow-lg border border-white flex items-center gap-1.5 cursor-pointer select-none whitespace-nowrap z-50 transition-all hover:scale-105"
                                    title="Saisir ou modifier le texte directement au clavier"
                                  >
                                    <PenTool size={11} />
                                    <span>✍️ Modifier le texte</span>
                                  </button>
                                )}
                              </div>
                            </>
                          );
                        })()}
                      {(isExporting || isPreviewMode || (editorMode === "move" && isVisual && doc.pageBackgrounds?.[index] && doc.pageBackgrounds[index] !== '#ffffff') || isCoverPage) ? (
                      <div
                        key={`viewer-${doc.id}-p${index}`}
                        id={`document-page-viewer-page-${index}`}
                        className={`w-full h-full whitespace-normal break-words ${isCoverPage ? 'cover-page-container' : 'document-page-content'} container-size ${editorMode === "move" ? "editor-move-mode" : ""} ${sizeClass} ${spacingClass} ${getAnimationClass(doc.styleSettings.animation)} transition-[font-size,line-height] duration-200 ${isDraftMode ? 'draft-mode-active' : ''}`}
                        style={{
                          ...(isCoverPage ? {} : getDocumentInlineStyles(doc.styleSettings)),
                          display: isTemplatePage ? "flex" : "block",
                          flexDirection: isTemplatePage ? "column" : undefined,
                          position: isCoverPage ? "absolute" : "relative",
                          top: isCoverPage ? 0 : undefined,
                          left: isCoverPage ? 0 : undefined,
                          width: isCoverPage ? "800px" : `${pageW}px`,
                          height: isCoverPage ? "1122px" : `${pageH}px`,
                          minHeight: isCoverPage ? "1122px" : `${pageH}px`,
                          overflow: "hidden",
                          pointerEvents: editorMode === "move" ? "none" : "auto",
                          padding: (isCoverPage || isTemplatePage) ? "0px" : undefined,
                          margin: (isCoverPage || isTemplatePage) ? "0px" : undefined
                        }}
                        dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(cleanAndEnforceHtmlStyles(pageHtml)) }}
                        onClick={(e) => {
                          const target = e.target as HTMLElement;
                          const anchor = typeof target.closest === 'function' ? target.closest('a') : null;
                          if (anchor) {
                            const internalPageAttr = anchor.getAttribute('data-internal-page');
                            const hrefAttr = anchor.getAttribute('href') || '';
                            if (internalPageAttr !== null) {
                              e.preventDefault();
                              e.stopPropagation();
                              const pIdx = parseInt(internalPageAttr, 10);
                              const yVal = parseFloat(anchor.getAttribute('data-internal-y') || '0');
                              if (!isNaN(pIdx)) {
                                navigateToInternalTarget(pIdx, isNaN(yVal) ? 0 : yVal);
                              }
                              return;
                            }
                            if (hrefAttr.startsWith('#page-')) {
                              e.preventDefault();
                              e.stopPropagation();
                              const pNum = parseInt(hrefAttr.replace('#page-', ''), 10);
                              if (!isNaN(pNum)) {
                                navigateToInternalTarget(Math.max(0, pNum - 1), 0);
                              }
                              return;
                            }
                            if (hrefAttr.startsWith('http')) {
                              e.preventDefault();
                              e.stopPropagation();
                              const a = document.createElement('a');
                              a.href = hrefAttr;
                              a.target = '_blank';
                              a.rel = 'noopener noreferrer';
                              document.body.appendChild(a);
                              a.click();
                              document.body.removeChild(a);
                            }
                          }
                        }}
                        onMouseDown={(e) => {
                          if (editorMode === "move") {
                          }
                        }}
                        onDoubleClick={(e) => {
                          if (editorMode === "move") {
                          }
                        }}
                      />
                    ) : (
                      <SmoothContentEditable
                        key={`${doc.id}-p${index}`}
                        id={`document-page-editor-${index}`}
                        forceUpdateToken={repaginateToken}
                        suspendSyncRef={isTplGestureActiveRef}
                        html={pageHtml}
                        readOnly={
                          isTemplatePage &&
                          !(
                            selectedTplLayerInfo &&
                            selectedTplLayerInfo.pageIndex === index &&
                            !selectedTplLayerInfo.showCadrageHandles
                          )
                        }
                        onChange={(e: any) => {
                          const updatedPages = [...pagesRef.current];
                          updatedPages[index] = e.target.value;
                          handleContentChange(updatedPages);
                          
                          const editorEl = document.getElementById(`document-page-editor-${index}`);
                          const containerEl = document.getElementById(`document-page-inner-container-${index}`);
                          if (editorEl && containerEl) {
                            const pagePad = getPagePadding(doc.styleSettings);
                            const BOTTOM_SAFE_MARGIN = 10;
                            
                            const baseMaxHeight = Math.max(pageH, 1122) - parseInt(pagePad.paddingTop) - parseInt(pagePad.paddingBottom) - BOTTOM_SAFE_MARGIN;
                            const containerMaxContentHeight = baseMaxHeight;

                            const isOverflow = editorEl.scrollHeight > containerMaxContentHeight + 12;
                            const isPaste = !!e.isPaste;

                            if (!isTemplatePage && !isCoverPage && (isOverflow || isPaste)) {
                              if ((window as any).__autoRepaginateTimer) {
                                clearTimeout((window as any).__autoRepaginateTimer);
                              }
                              const delay = isPaste ? 40 : 350; // Fast response for paste and typing overflow
                              (window as any).__autoRepaginateTimer = setTimeout(() => {
                                handleRepaginate();
                                (window as any).__autoRepaginateTimer = null;
                              }, delay);
                            }
                          }
                        }}
                        onFocus={() => {
                          if (blurTimeoutRef.current) {
                            clearTimeout(blurTimeoutRef.current);
                            blurTimeoutRef.current = null;
                          }
                          setIsContentFocused(true);
                          setActivePageIndexLocal(index);
                          if (onActivePageChange) {
                            onActivePageChange(index);
                          }
                        }}
                        onBlur={() => {
                          if (blurTimeoutRef.current) clearTimeout(blurTimeoutRef.current);
                          blurTimeoutRef.current = setTimeout(() => {
                            setIsContentFocused(false);
                          }, 300);
                        }}
                        className={`min-h-[200px] w-full whitespace-normal break-words bg-transparent outline-none border-none focus:ring-0 editor-content-editable ${isCoverPage ? 'cover-page-container' : 'document-page-content'} container-size  ${sizeClass} ${spacingClass} ${getAnimationClass(doc.styleSettings.animation)} transition-[font-size,line-height] duration-200`}
                        style={{
                          ...getDocumentInlineStyles(doc.styleSettings),
                          display: isTemplatePage ? "flex" : "block",
                          flexDirection: isTemplatePage ? "column" : undefined,
                          height: isTemplatePage ? "100%" : undefined,
                          minHeight: isTemplatePage ? `${pageH}px` : undefined,
                          wordBreak: "normal",
                          whiteSpace: isTemplatePage ? "normal" : "pre-wrap",
                        }}
                      />
                    )}
                  </div>
                  )}

                </div>

                {/* Signatures for this page - Rendered on TOP of all page elements and content */}
                {pageSigs.map((sig) => {
                  const isSelected = selectedSigId === sig.id;
                  let displaySig = sig;
                  if (resizingBadge?.id === sig.id) {
                    displaySig = { ...sig, width: resizingBadge.w ?? sig.width, height: resizingBadge.h ?? sig.height, x: resizingBadge.x ?? sig.x, y: resizingBadge.y ?? sig.y, rotation: resizingBadge.rotation ?? sig.rotation };
                  }
                  return (
                    <DraggableSignatureNode
                      key={sig.id}
                      sig={displaySig}
                      zoom={zoom}
                      isSelected={isSelected}
                      isExporting={isExporting}
                      isPreviewMode={isPreviewMode}
                      editorMode={editorMode}
                      onStartDrag={(e: React.PointerEvent) => startNativeDrag(e, sig.id, 'signature')}
                      onSelectClick={(e: any) => {
                          e.stopPropagation();
                          const activeEl = document.activeElement as HTMLElement | null;
                          if (activeEl && activeEl.isContentEditable) {
                            activeEl.blur();
                          }
                          try { window.getSelection()?.removeAllRanges(); } catch {}
                          setSelectedTplLayerInfo(null);
                          setSelectedElementIds([]);
                          setSelectedSigId(sig.id);
                          setEditorMode("move");
                      }}
                      onSelectPointerDown={(e: any) => {
                          e.stopPropagation();
                          if (!isPreviewMode && !isExporting) {
                             const activeEl = document.activeElement as HTMLElement | null;
                             if (activeEl && activeEl.isContentEditable) {
                               activeEl.blur();
                             }
                             try { window.getSelection()?.removeAllRanges(); } catch {}
                             setSelectedTplLayerInfo(null);
                             setSelectedElementIds([]);
                             setSelectedSigId(sig.id);
                             setEditorMode("move");
                          }
                      }}
                    >
                      <div
                        className="w-full h-full"
                      >
                        <div className="w-full h-full relative" style={{ pointerEvents: (isExporting || isPreviewMode || isSelected) ? "auto" : "none" }}>
                          <img 
                            src={sig.image} 
                            alt="Signature" 
                            className="w-full h-full object-contain pointer-events-none select-none" 
                          />
                          {sig.ownerName && (
                            <div 
                              className="absolute -bottom-6 w-full text-center pointer-events-none select-none" 
                              style={{ 
                                fontFamily: "'Caveat', cursive", 
                                fontSize: `${sig.ownerNameFontSize || 24}px`,
                                fontWeight: sig.ownerNameFontWeight || 700,
                                color: "#1e3a8a",
                                lineHeight: 1
                              }}
                            >
                              {sig.ownerName}
                            </div>
                          )}
                          
                          {isSelected && !isPreviewMode && !isExporting && (
                            <div onPointerDown={(e) => e.stopPropagation()} onTouchStart={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}>
                              {/* Bottom Rotator Handle */}
                              <div className="absolute -bottom-5 left-1/2 -translate-x-1/2 w-[2px] h-5 bg-blue-500 z-50 pointer-events-none" />
                              <div 
                                onPointerDown={(e) => startNativeRotate(e, sig.id)}
                                className="absolute -bottom-11 left-1/2 -translate-x-1/2 w-7 h-7 bg-white border-2 border-blue-600 text-blue-600 rounded-full shadow-lg z-50 flex items-center justify-center cursor-grab active:cursor-grabbing hover:scale-110 active:scale-95 touch-none select-none transition-all"
                                style={{ touchAction: 'none' }}
                                title={t("common.rotateSignature")}
                              >
                                <RotateCw size={13} />
                              </div>

                              {/* Live Size Badge */}
                              {resizingBadge?.id === sig.id && (
                                <div className="absolute -bottom-8 left-1/2 -translate-x-1/2 bg-slate-900/90 text-white text-[10px] font-mono font-semibold px-2 py-0.5 rounded shadow-lg pointer-events-none whitespace-nowrap z-[70]">
                                  {resizingBadge.w} × {resizingBadge.h} px
                                </div>
                              )}

                              {/* 4 Multi-directional Corner Handles for Signature */}
                              {[
                                { id: 'nw', className: '-top-1.5 -left-1.5 cursor-nwse-resize', title: 'Ajuster Haut-Gauche' },
                                { id: 'ne', className: '-top-1.5 -right-1.5 cursor-nesw-resize', title: 'Ajuster Haut-Droite' },
                                { id: 'se', className: '-bottom-1.5 -right-1.5 cursor-nwse-resize', title: 'Ajuster Bas-Droite' },
                                { id: 'sw', className: '-bottom-1.5 -left-1.5 cursor-nesw-resize', title: 'Ajuster Bas-Gauche' },
                              ].map(h => (
                                <div 
                                  key={h.id}
                                  onPointerDown={(e) => startNativeResize(e, sig.id, h.id as any, 'signature')}
                                  className={`absolute w-3.5 h-3.5 bg-white border-2 border-blue-600 rounded-full shadow-md ring-2 ring-blue-500/20 hover:scale-125 z-50 transition-transform touch-none ${h.className}`}
                                  style={{ touchAction: 'none' }}
                                  title={h.title}
                                />
                              ))}

                              {/* 4 Side Pill Handles for Signature */}
                              <div 
                                onPointerDown={(e) => startNativeResize(e, sig.id, 'w', 'signature')}
                                className="absolute top-1/2 -left-1.5 -translate-y-1/2 w-2 h-5 bg-white border-2 border-blue-600 rounded-full shadow-sm hover:scale-125 z-50 transition-transform touch-none cursor-ew-resize"
                                style={{ touchAction: 'none' }}
                                title="Ajuster Largeur Gauche"
                              />
                              <div 
                                onPointerDown={(e) => startNativeResize(e, sig.id, 'e', 'signature')}
                                className="absolute top-1/2 -right-1.5 -translate-y-1/2 w-2 h-5 bg-white border-2 border-blue-600 rounded-full shadow-sm hover:scale-125 z-50 transition-transform touch-none cursor-ew-resize"
                                style={{ touchAction: 'none' }}
                                title="Ajuster Largeur Droite"
                              />
                              <div 
                                onPointerDown={(e) => startNativeResize(e, sig.id, 'n', 'signature')}
                                className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-5 h-2 bg-white border-2 border-blue-600 rounded-full shadow-sm hover:scale-125 z-50 transition-transform touch-none cursor-ns-resize"
                                style={{ touchAction: 'none' }}
                              title="Ajuster Hauteur Haut"
                            />
                              <div 
                                onPointerDown={(e) => startNativeResize(e, sig.id, 's', 'signature')}
                                className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-5 h-2 bg-white border-2 border-blue-600 rounded-full shadow-sm hover:scale-125 z-50 transition-transform touch-none cursor-ns-resize"
                                style={{ touchAction: 'none' }}
                              title="Ajuster Hauteur Bas"
                            />
                            </div>
                          )}
                        </div>
                      </div>
                    </DraggableSignatureNode>
                  );
                })}
                {snapEnabled && guides.pageIndex === index && guides.v && (
                  <div 
                    className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-[1.5px] bg-pink-500 z-50 pointer-events-none shadow-[0_0_8px_rgba(236,72,153,0.8)]"
                    style={{ height: '100%' }}
                  />
                )}
                {snapEnabled && guides.pageIndex === index && guides.h && (
                  <div 
                    className="absolute left-0 right-0 top-1/2 -translate-y-1/2 h-[1.5px] bg-pink-500 z-50 pointer-events-none shadow-[0_0_8px_rgba(236,72,153,0.8)]"
                    style={{ width: '100%' }}
                  />
                )}
                {snapEnabled && guides.pageIndex === index && guides.edges?.includes('left') && (
                  <div className="absolute top-0 bottom-0 left-[64px] w-[1px] border-l border-dashed border-pink-400 z-50 pointer-events-none" />
                )}
                {snapEnabled && guides.pageIndex === index && guides.edges?.includes('right') && (
                  <div className="absolute top-0 bottom-0 right-[64px] w-[1px] border-r border-dashed border-pink-400 z-50 pointer-events-none" />
                )}
                {snapEnabled && guides.pageIndex === index && guides.edges?.includes('top') && (
                  <div className="absolute left-0 right-0 top-[64px] h-[1px] border-t border-dashed border-pink-400 z-50 pointer-events-none" />
                )}
                {snapEnabled && guides.pageIndex === index && guides.edges?.includes('bottom') && (
                  <div className="absolute left-0 right-0 bottom-[64px] h-[1px] border-b border-dashed border-pink-400 z-50 pointer-events-none" />
                )}
                {snapEnabled && guides.pageIndex === index && guides.xLines.map((gx) => (
                  <div
                    key={`gx-${gx}`}
                    className="absolute top-0 bottom-0 w-[1.5px] bg-indigo-500 z-50 pointer-events-none shadow-[0_0_6px_rgba(99,102,241,0.75)]"
                    style={{ left: `${gx}px`, height: '100%' }}
                  />
                ))}
                {snapEnabled && guides.pageIndex === index && guides.yLines.map((gy) => (
                  <div
                    key={`gy-${gy}`}
                    className="absolute left-0 right-0 h-[1.5px] bg-indigo-500 z-50 pointer-events-none shadow-[0_0_6px_rgba(99,102,241,0.75)]"
                    style={{ top: `${gy}px`, width: '100%' }}
                  />
                ))}

                {/* Interactive PDF original text recognition & 1-click edit layer */}
                {!isPreviewMode && !isExporting && !userForcedWordMode && (doc.pageTextLayers?.[index] || []).length > 0 && (
                  <div className="absolute inset-0 pointer-events-none z-[32]">
                    {(doc.pageTextLayers?.[index] || [])
                      .filter((tItem) => {
                        const tcx = tItem.x + tItem.width / 2;
                        const tcy = tItem.y + tItem.height / 2;
                        return !activePageElements.some((el) => {
                          if (el.type !== "text") return false;
                          const elXPx = ((el.x || 0) / 100) * pageW;
                          const elYPx = ((el.y || 0) / 100) * pageH;
                          const inCur =
                            tcx >= elXPx - 4 &&
                            tcx <= elXPx + (el.width || 60) + 4 &&
                            tcy >= elYPx - 4 &&
                            tcy <= elYPx + (el.height || 20) + 4;
                          const orig = el.originalBox;
                          const inOrig = orig
                            ? tcx >= orig.x - 4 &&
                              tcx <= orig.x + orig.width + 4 &&
                              tcy >= orig.y - 4 &&
                              tcy <= orig.y + orig.height + 4
                            : false;
                          return inCur || inOrig;
                        });
                      })
                      .map((tItem) => (
                      <div
                        key={tItem.id}
                        className="absolute pointer-events-auto cursor-pointer group/pdfitem border border-transparent hover:border-blue-500 hover:ring-2 hover:ring-blue-500/40 hover:bg-blue-400/15 active:ring-2 active:ring-blue-600 rounded-xs transition-all"
                        style={{
                          left: `${tItem.x}px`,
                          top: `${tItem.y}px`,
                          width: `${tItem.width}px`,
                          height: `${tItem.height}px`,
                        }}
                        title={tItem.text ? `Cliquer pour modifier : "${tItem.text.replace(/\n/g, ' ')}"` : "Cliquer pour sélectionner et modifier ce texte"}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDirectPdfTextEdit(tItem, index);
                        }}
                      >
                        <div className="hidden group-hover/pdfitem:flex absolute -top-7 left-0 bg-blue-600 text-white text-[10px] font-bold px-2 py-0.5 rounded shadow-lg pointer-events-none whitespace-nowrap z-50 items-center gap-1">
                          <Edit2 size={10} />
                          <span>Modifier</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Interactive PDF images recognition & 1-click move/replace layer */}
                {!isPreviewMode && !isExporting && !userForcedWordMode && (doc.pageImageLayers?.[index] || []).length > 0 && (
                  <div className="absolute inset-0 pointer-events-none z-[31]">
                    {(doc.pageImageLayers?.[index] || []).map((imgItem) => {
                      if (imgItem.kind === "frame") {
                        // Hollow rectangular frame: only the 4 border contour strips capture clicks so inner text ("ACTE DE NAISSANCE") remains directly clickable!
                        return (
                          <div
                            key={imgItem.id}
                            className="absolute pointer-events-none group/pdfimg"
                            style={{
                              left: `${imgItem.x}px`,
                              top: `${imgItem.y}px`,
                              width: `${imgItem.width}px`,
                              height: `${imgItem.height}px`,
                            }}
                          >
                            {/* Top border contour strip */}
                            <div
                              className="absolute -top-1 left-0 right-0 h-2.5 pointer-events-auto cursor-pointer hover:bg-amber-400/35 transition-colors"
                              title="Cadre rectangulaire : Cliquer sur le contour pour sélectionner ou déplacer le cadre"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDirectPdfImageClick(imgItem, index);
                              }}
                            />
                            {/* Bottom border contour strip */}
                            <div
                              className="absolute -bottom-1 left-0 right-0 h-2.5 pointer-events-auto cursor-pointer hover:bg-amber-400/35 transition-colors"
                              title="Cadre rectangulaire : Cliquer sur le contour pour sélectionner ou déplacer le cadre"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDirectPdfImageClick(imgItem, index);
                              }}
                            />
                            {/* Left border contour strip */}
                            <div
                              className="absolute top-0 bottom-0 -left-1 w-2.5 pointer-events-auto cursor-pointer hover:bg-amber-400/35 transition-colors"
                              title="Cadre rectangulaire : Cliquer sur le contour pour sélectionner ou déplacer le cadre"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDirectPdfImageClick(imgItem, index);
                              }}
                            />
                            {/* Right border contour strip */}
                            <div
                              className="absolute top-0 bottom-0 -right-1 w-2.5 pointer-events-auto cursor-pointer hover:bg-amber-400/35 transition-colors"
                              title="Cadre rectangulaire : Cliquer sur le contour pour sélectionner ou déplacer le cadre"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDirectPdfImageClick(imgItem, index);
                              }}
                            />
                            <div className="hidden group-hover/pdfimg:flex absolute -top-7 left-0 bg-amber-600 text-white text-[10px] font-bold px-2 py-0.5 rounded shadow-lg pointer-events-none whitespace-nowrap z-50 items-center gap-1">
                              <Layers size={10} />
                              <span>Cadre : Sélectionner / Déplacer</span>
                            </div>
                          </div>
                        );
                      }

                      return (
                        <div
                          key={imgItem.id}
                          className="absolute pointer-events-auto cursor-pointer group/pdfimg border border-transparent hover:border-emerald-500 hover:ring-2 hover:ring-emerald-500/40 hover:bg-emerald-400/15 active:ring-2 active:ring-emerald-600 rounded-xs transition-all"
                          style={{
                            left: `${imgItem.x}px`,
                            top: `${imgItem.y}px`,
                            width: `${imgItem.width}px`,
                            height: `${imgItem.height}px`,
                          }}
                          title={
                            imgItem.kind === "decorative_band"
                              ? "Bande graphique / décorative : Cliquer pour sélectionner ou déplacer indépendamment du texte"
                              : "Image : Cliquer pour sélectionner, déplacer ou remplacer"
                          }
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDirectPdfImageClick(imgItem, index);
                          }}
                        >
                          <div className="hidden group-hover/pdfimg:flex absolute -top-7 left-0 bg-emerald-600 text-white text-[10px] font-bold px-2 py-0.5 rounded shadow-lg pointer-events-none whitespace-nowrap z-50 items-center gap-1">
                            <ImageIcon size={10} />
                            <span>
                              {imgItem.kind === "decorative_band"
                                ? "Bande graphique : Déplacer / Redimensionner"
                                : "Image : Déplacer / Remplacer"}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Stamp Picker Popover */}
                {stampPickerOpen && stampPickerOpen.pageIndex === index && !isPreviewMode && !isExporting && (
                  <div
                    className="absolute z-[999] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl p-3 min-w-[260px] animate-scale-up"
                    style={{
                      left: `${Math.min(stampPickerOpen.xPercent * (pageW / 100), pageW - 270)}px`,
                      top: `${Math.min(stampPickerOpen.yPercent * (pageH / 100), pageH - 240)}px`
                    }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100 dark:border-slate-800">
                      <span className="text-xs font-bold text-slate-800 dark:text-slate-200">Choisir un tampon officiel</span>
                      <button onClick={() => setStampPickerOpen(null)} className="text-slate-400 hover:text-slate-600 p-0.5 cursor-pointer"><X size={13} /></button>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {[
                        { text: "PAYÉ", color: "#16a34a" },
                        { text: "VU", color: "#2563eb" },
                        { text: "APPROUVÉ", color: "#059669" },
                        { text: "CONFIDENTIEL", color: "#dc2626" },
                        { text: "URGENT", color: "#ea580c" },
                        { text: "CONFORME", color: "#4f46e5" },
                        { text: "ANNULÉ", color: "#e11d48" },
                        { text: "DUPLICATA", color: "#64748b" },
                      ].map((st) => (
                        <button
                          key={st.text}
                          type="button"
                          onClick={() => {
                            handleCreateStampAtCoords(stampPickerOpen.pageIndex, stampPickerOpen.xPercent, stampPickerOpen.yPercent, st.text, st.color);
                            setStampPickerOpen(null);
                          }}
                          className="px-2 py-1.5 border border-dashed rounded text-xs font-bold uppercase transition-all hover:scale-105 active:scale-95 cursor-pointer"
                          style={{ borderColor: st.color, color: st.color, backgroundColor: `${st.color}10` }}
                        >
                          {st.text}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

            </div>
          );
        })()}

        {/* Unified Bottom Page Bar (Abbreviated char count + Single Page X / Y Navigator + Page Actions) */}
        {(() => {
          const currentSafeIdx = Math.min(Math.max(0, activePageIndexLocal), Math.max(0, pages.length - 1));
          const currentHtml = pages[currentSafeIdx] || "";
          const pageElsTextLen = activePageElements
            .filter(el => el.type === "text")
            .reduce((sum, el) => sum + (el.content || "").length, 0);
          const htmlCharCount = Math.round(currentHtml.replace(/<[^>]*>/g, '').trim().length);
          const charCount = htmlCharCount + pageElsTextLen;

          return (
            <div className="w-full max-w-[800px] mt-3 mb-2 px-2.5 py-1.5 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs border border-slate-200/90 dark:border-slate-700 rounded-xl shadow-xs flex items-center justify-between gap-2 select-none z-20 no-print">
              {/* Left: Abbreviated character count */}
              <div className="flex items-center gap-1.5 min-w-0 shrink-0">
                <span
                  className="text-slate-500 dark:text-slate-400 font-bold text-[11px] bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded-lg border border-slate-200/70 dark:border-slate-700 whitespace-nowrap"
                  title={`${charCount} caractères sur cette page`}
                >
                  {charCount} car.
                </span>
                {charCount > 3000 && !isPreviewMode && !isExporting && (
                  <span
                    className="text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded-md flex items-center shrink-0 font-bold text-[10px]"
                    title={t("common.pageOverflowA4Warning")}
                  >
                    ⚠️
                  </span>
                )}
              </div>

              {/* Center: Single unified Page X / Total indicator with prev/next buttons */}
              <div className="flex items-center justify-center gap-1.5 shrink-0">
                {pages.length > 1 && (
                  <button
                    type="button"
                    disabled={currentSafeIdx <= 0}
                    onClick={() => {
                      const prev = Math.max(0, currentSafeIdx - 1);
                      setActivePageIndexLocal(prev);
                      if (onActivePageChange) onActivePageChange(prev);
                    }}
                    className={`p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 transition-all ${currentSafeIdx <= 0 ? 'opacity-35 cursor-not-allowed' : 'hover:bg-slate-100 hover:text-blue-600 cursor-pointer shadow-2xs active:scale-95'}`}
                    title="Page précédente"
                  >
                    <ChevronLeft size={15} />
                  </button>
                )}
                <div className="px-3 py-1 bg-slate-100/90 dark:bg-slate-800 border border-slate-300/90 dark:border-slate-700 rounded-lg text-xs font-extrabold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                  Page {currentSafeIdx + 1} / {pages.length}
                </div>
                {pages.length > 1 && (
                  <button
                    type="button"
                    disabled={currentSafeIdx >= pages.length - 1}
                    onClick={() => {
                      const next = Math.min(pages.length - 1, currentSafeIdx + 1);
                      setActivePageIndexLocal(next);
                      if (onActivePageChange) onActivePageChange(next);
                    }}
                    className={`p-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 transition-all ${currentSafeIdx >= pages.length - 1 ? 'opacity-35 cursor-not-allowed' : 'hover:bg-slate-100 hover:text-blue-600 cursor-pointer shadow-2xs active:scale-95'}`}
                    title="Page suivante"
                  >
                    <ChevronRight size={15} />
                  </button>
                )}
              </div>

              {/* Right: Page Duplicate & Delete actions */}
              <div className="flex items-center justify-end gap-1.5 shrink-0">
                {!isPreviewMode ? (
                  <>
                    <button
                      type="button"
                      onClick={(e) => {
                        playPageTurnSound();
                        handleDuplicatePage(currentSafeIdx, e);
                      }}
                      className="p-1.5 text-slate-600 hover:text-blue-600 hover:bg-blue-50 border border-slate-200/80 rounded-lg transition-colors flex items-center gap-1 text-xs font-semibold cursor-pointer"
                      title={t("common.duplicateThisPage")}
                    >
                      <Copy size={14} />
                      <span className="hidden sm:inline">{t("common.duplicate")}</span>
                    </button>
                    {pages.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => initiateDeletePage(currentSafeIdx, e)}
                        className="p-1.5 text-slate-600 hover:text-red-600 hover:bg-red-50 border border-slate-200/80 rounded-lg transition-colors flex items-center gap-1 text-xs font-semibold cursor-pointer"
                        title={t("common.deleteThisPage")}
                      >
                        <Trash2 size={14} />
                        <span className="hidden sm:inline">{t("common.delete")}</span>
                      </button>
                    )}
                  </>
                ) : (
                  <div className="w-8 shrink-0" />
                )}
              </div>
            </div>
          );
        })()}

        {/* Hidden file input for direct content extraction */}
        <input 
          ref={contentExtractionInputRef}
          type="file"
          accept="image/*,application/pdf,.pdf,.xlsx,.xls,.csv,.docx,.txt"
          className="hidden"
          onChange={handleDirectContentExtraction}
        />

        {/* Floating progress/feedback banner for extraction */}
        {extractionProgressMsg && (
          <div className="fixed bottom-16 sm:bottom-20 left-1/2 -translate-x-1/2 z-[1100] bg-slate-900/95 backdrop-blur-md text-white text-xs sm:text-sm font-bold px-5 py-3 rounded-2xl shadow-2xl border border-slate-700 flex items-center gap-3 animate-fade-in pointer-events-none">
            {isExtractingContent ? <Loader2 size={16} className="animate-spin text-emerald-400 shrink-0" /> : <Check size={16} className="text-emerald-400 shrink-0" />}
            <span>{extractionProgressMsg}</span>
          </div>
        )}
        </div>
      </div>
      </div>
      {/* Unified Fixed Barre de Saisie / Bande d'annonce at the bottom of the document editor */}
      {!isPreviewMode && (() => {
        const isToolbarActive = forceShowToolbar || isContentFocused || selectedElementIds.length > 0 || isEditingText || editingTextId !== null || editingTableElementId !== null || selectedSigId !== null || Boolean(selectedTplLayerInfo);

        if (!isToolbarActive) {
          return null;
        }

        // Mode 0: Signature is selected -> Full dedicated contextual toolbar
        const selectedSig = selectedSigId ? doc.signatures.find(s => s.id === selectedSigId) : null;
        if (selectedSig) {
          return (
            <div 
              className="bg-white/95 backdrop-blur-md border-t border-blue-200 py-1.5 px-3 shrink-0 flex items-center justify-between gap-3 animate-fade-in z-30 shadow-xs w-full select-none overflow-x-auto scrollbar-thin scrollbar-thumb-slate-300 touch-pan-x"
              onWheel={(e) => {
                if (e.deltaY !== 0 && !e.shiftKey) {
                  e.currentTarget.scrollLeft += e.deltaY;
                }
              }}
            >
              <div className="flex items-center gap-2.5 shrink-0 py-0.5">
                {/* Badge Signature */}
                <div className="flex items-center gap-1.5 bg-blue-50 border border-blue-200 rounded-lg px-2.5 py-1 shrink-0">
                  <span className="flex h-2 w-2 rounded-full bg-blue-600 animate-pulse shrink-0" />
                  <span className="text-xs font-bold text-blue-900 uppercase tracking-wide whitespace-nowrap">
                    🖊️ Signature / Cachet
                  </span>
                </div>

                <div className="h-5 w-px bg-slate-200 shrink-0" />

                {/* Rotation */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[10px] font-bold text-slate-500 uppercase">Rotation:</span>
                  <div className="flex items-center bg-white border border-slate-200 rounded-lg h-8 p-0.5 shrink-0">
                    {[0, 90, 180, 270].map((deg) => (
                      <button
                        key={deg}
                        onClick={() => {
                          const updated = doc.signatures.map(s => s.id === selectedSig.id ? { ...s, rotation: deg } : s);
                          onUpdateSignatures(updated);
                        }}
                        className={`px-2 h-7 text-xs font-bold rounded cursor-pointer transition-colors ${(selectedSig.rotation || 0) === deg ? "bg-blue-600 text-white shadow-xs" : "hover:bg-slate-100 text-slate-600"}`}
                      >
                        {deg}°
                      </button>
                    ))}
                    <button
                      onClick={() => {
                        const newRot = ((selectedSig.rotation || 0) + 15) % 360;
                        const updated = doc.signatures.map(s => s.id === selectedSig.id ? { ...s, rotation: newRot } : s);
                        onUpdateSignatures(updated);
                      }}
                      className="px-2 h-7 text-xs font-bold rounded cursor-pointer hover:bg-slate-100 text-slate-600 flex items-center gap-0.5"
                      title="Pivoter de 15°"
                    >
                      <RotateCw size={12} />
                      <span>+15°</span>
                    </button>
                  </div>
                </div>

                <div className="h-5 w-px bg-slate-200 shrink-0" />

                {/* Dimensions */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[10px] font-bold text-slate-500 uppercase">Taille:</span>
                  <div className="flex items-center bg-white border border-slate-200 rounded-lg h-8 overflow-hidden shrink-0">
                    <button
                      onClick={() => {
                        const updated = doc.signatures.map(s => s.id === selectedSig.id ? {
                          ...s,
                          width: Math.max(40, Math.round(s.width * 0.9)),
                          height: Math.max(20, Math.round(s.height * 0.9))
                        } : s);
                        onUpdateSignatures(updated);
                      }}
                      className="w-7 h-full flex items-center justify-center hover:bg-slate-100 text-slate-600 border-r border-slate-100 cursor-pointer"
                      title="Réduire taille (-10%)"
                    >
                      <Minus size={11} />
                    </button>
                    <span className="text-xs font-mono font-bold text-slate-700 px-2.5">
                      {Math.round(selectedSig.width)} × {Math.round(selectedSig.height)} px
                    </span>
                    <button
                      onClick={() => {
                        const updated = doc.signatures.map(s => s.id === selectedSig.id ? {
                          ...s,
                          width: Math.min(600, Math.round(s.width * 1.1)),
                          height: Math.min(450, Math.round(s.height * 1.1))
                        } : s);
                        onUpdateSignatures(updated);
                      }}
                      className="w-7 h-full flex items-center justify-center hover:bg-slate-100 text-slate-600 border-l border-slate-100 cursor-pointer"
                      title="Agrandir taille (+10%)"
                    >
                      <Plus size={11} />
                    </button>
                  </div>
                  <button
                    onClick={() => {
                      const updated = doc.signatures.map(s => s.id === selectedSig.id ? { ...s, width: 160, height: 80, rotation: 0 } : s);
                      onUpdateSignatures(updated);
                    }}
                    className="h-8 px-2 bg-slate-100 hover:bg-slate-200 text-slate-600 text-[10px] font-bold rounded-lg cursor-pointer transition-colors"
                    title="Taille Standard"
                  >
                    Reset
                  </button>
                </div>

                <div className="h-5 w-px bg-slate-200 shrink-0" />

                {/* Dupliquer & Supprimer */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() => {
                      const newSig: DocumentSignature = {
                        ...selectedSig,
                        id: `sig_${Date.now()}`,
                        x: Math.min(80, selectedSig.x + 3),
                        y: Math.min(85, selectedSig.y + 3)
                      };
                      onUpdateSignatures([...doc.signatures, newSig]);
                      setSelectedSigId(newSig.id);
                    }}
                    className="h-8 px-2.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <Copy size={12} />
                    <span>Dupliquer</span>
                  </button>
                  <button
                    onClick={() => {
                      onUpdateSignatures(doc.signatures.filter(s => s.id !== selectedSig.id));
                      setSelectedSigId(null);
                    }}
                    className="h-8 px-2.5 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <Trash2 size={12} />
                    <span>Supprimer</span>
                  </button>
                  <button
                    onClick={() => setSelectedSigId(null)}
                    className="h-8 px-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold cursor-pointer transition-colors"
                  >
                    Terminer
                  </button>
                </div>
              </div>
            </div>
          );
        }

        const selectedElement = selectedElementIds.length === 1 
          ? (doc.elements || []).find(e => e.id === selectedElementIds[0])
          : null;

        // Mode 1: Canva Element is selected -> Clean 5-Pillar Contextual Bar
        if (selectedElement) {
          const isText = selectedElement.type === "text";
          
          const isShape = selectedElement.type === "shape";
          const isImage = selectedElement.type === "image";
          const isTable = selectedElement.type === "table";
          
          return (
            <div 
              className="bg-white/95 backdrop-blur-md border-t border-slate-200/90 py-1.5 px-2 sm:px-3 shrink-0 flex items-center justify-between gap-2 animate-fade-in z-30 shadow-xs w-full select-none overflow-hidden"
            >
              <div
                className="flex-1 min-w-0 flex items-center gap-2.5 overflow-x-auto scrollbar-thin scrollbar-thumb-slate-300 touch-pan-x py-0.5 pr-1"
                onWheel={(e) => {
                  if (e.deltaY !== 0 && !e.shiftKey) {
                    e.currentTarget.scrollLeft += e.deltaY;
                  }
                }}
              >
                {/* PILIER 0: Badge d'élément & État */}
                <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1 shrink-0">
                  <span className="flex h-2 w-2 rounded-full bg-blue-600 animate-pulse shrink-0" />
                  <span className="text-xs font-bold text-slate-800 uppercase tracking-wide whitespace-nowrap">
                    {isText ? "✍️ Texte" : isImage ? "🖼️ Image" : isTable ? "📊 Tableau" : selectedElement.elementKind === "frame" ? "⬜ Cadre" : "🎨 Forme"}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (editingTextId === selectedElement.id) {
                        setEditingTextId(null);
                        setIsEditingText(false);
                        setShowResizeHandles(true);
                      } else {
                        setShowResizeHandles(prev => !prev);
                      }
                    }}
                    className={`ml-1 px-2 py-0.5 rounded text-[10px] font-bold flex items-center gap-1 border transition-colors cursor-pointer ${
                      showResizeHandles && editingTextId !== selectedElement.id
                        ? "bg-blue-600 text-white border-blue-600 shadow-2xs"
                        : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                    }`}
                    title={
                      showResizeHandles && editingTextId !== selectedElement.id
                        ? "Masquer les poignées de cadrage"
                        : "Afficher les poignées de cadrage et redimensionnement"
                    }
                  >
                    <Maximize2 size={10} />
                    <span>Cadrage</span>
                  </button>
                  {(selectedElement.groupId || selectedElement.parentFrameBox || selectedElement.elementKind === "frame") && (
                    <button
                      type="button"
                      onClick={() => handleToggleGroupManipulation(selectedElement)}
                      className={`ml-1 px-2 py-0.5 rounded text-[10px] font-bold flex items-center gap-1 border transition-colors cursor-pointer ${
                        isGroupManipulationActive
                          ? "bg-indigo-600 text-white border-indigo-600 shadow-2xs"
                          : "bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100"
                      }`}
                      title={
                        isGroupManipulationActive
                          ? "Mode Groupe actif (Cadre + Texte ensemble)"
                          : "Mode Individuel actif (Cadre et Texte séparés)"
                      }
                    >
                      <Layers size={10} />
                      <span>{isGroupManipulationActive ? "Groupe" : "Individuel"}</span>
                    </button>
                  )}
                  <button
                    onClick={() => updateSelectedElementStyle("isLocked", selectedElement.isLocked ? "false" : "true")}
                    className={`ml-1 px-2 py-0.5 rounded text-[10px] font-bold flex items-center gap-1 border transition-colors cursor-pointer ${selectedElement.isLocked ? 'text-amber-800 bg-amber-100 border-amber-400' : 'text-slate-600 bg-white border-slate-200 hover:bg-slate-100'}`}
                    title={selectedElement.isLocked ? "Déverrouiller cet élément" : "Verrouiller cet élément"}
                  >
                    <span>{selectedElement.isLocked ? "🔒 Verrouillé" : "🔓 Verrouiller"}</span>
                  </button>
                  {isImage && (
                    <label 
                      className="ml-2 h-7 px-2.5 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white text-xs font-bold rounded-lg cursor-pointer flex items-center gap-1.5 transition-colors shadow-xs"
                      title={t("common.replaceThisImageHint")}
                    >
                      <ImageIcon size={13} />
                      <span>{t("common.changeImage")}</span>
                      <input 
                        type="file" 
                        accept="image/*" 
                        className="hidden" 
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) {
                            const r = new FileReader();
                            r.onload = (ev) => {
                              const url = ev.target?.result as string;
                              if (url) {
                                const updated = (doc.elements || []).map(eEl => eEl.id === selectedElement.id ? { ...eEl, content: url } : eEl);
                                if (onChangeDocument) onChangeDocument({ ...doc, elements: updated });
                              }
                            };
                            r.readAsDataURL(f);
                          }
                        }}
                      />
                    </label>
                  )}
                </div>

                <div className="h-5 w-px bg-slate-200 shrink-0" />

                {/* PILIER 1: Typographie & Contenu */}
                { (isText || isShape) && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[9px] font-extrabold uppercase text-slate-400 tracking-wider">1. Typo</span>
                    {/* Font Family selector */}
                    <select
                      onChange={(e) => updateSelectedElementStyle("font-family", e.target.value)}
                      className="bg-white border border-slate-200 text-slate-800 text-xs font-semibold rounded-lg px-2 py-1 outline-none cursor-pointer h-8 shrink-0 hover:border-slate-300 max-w-[140px] truncate"
                      value={
                        selectedElement.fontFamily && !/^(g_d\d+_f\d+|f\d+|internal|pdf)/i.test(selectedElement.fontFamily)
                          ? selectedElement.fontFamily
                          : "Inter"
                      }
                    >
                      <optgroup label="Modernes Sans-Serif">
                        <option value="Inter">Inter</option>
                        <option value="Roboto">Roboto</option>
                        <option value="Arial">Arial</option>
                        <option value="Montserrat">Montserrat</option>
                        <option value="Poppins">Poppins</option>
                        <option value="Space Grotesk">Space Grotesk</option>
                        <option value="Lato">Lato</option>
                        <option value="Open Sans">Open Sans</option>
                      </optgroup>
                      <optgroup label="Classiques Serif">
                        <option value="Playfair Display">Playfair Display</option>
                        <option value="Lora">Lora</option>
                        <option value="Cinzel">Cinzel</option>
                        <option value="Times New Roman">Times New Roman</option>
                        <option value="Georgia">Georgia</option>
                      </optgroup>
                      <optgroup label="Code / Monospace">
                        <option value="JetBrains Mono">JetBrains Mono</option>
                        <option value="Courier New">Courier New</option>
                      </optgroup>
                      <optgroup label="✍️ Manuscrites & Signatures">
                        <option value="Caveat">Caveat</option>
                        <option value="Dancing Script">Dancing Script</option>
                        <option value="Pacifico">Pacifico</option>
                        <option value="Great Vibes">Great Vibes</option>
                        <option value="Sacramento">Sacramento</option>
                      </optgroup>
                      {selectedElement.fontFamily &&
                        !/^(g_d\d+_f\d+|f\d+|internal|pdf)/i.test(selectedElement.fontFamily) &&
                        !["Inter","Roboto","Arial","Montserrat","Poppins","Space Grotesk","Lato","Open Sans","Playfair Display","Lora","Cinzel","Times New Roman","Georgia","JetBrains Mono","Courier New","Caveat","Dancing Script","Pacifico","Great Vibes","Sacramento"].includes(selectedElement.fontFamily) && (
                        <option value={selectedElement.fontFamily}>{selectedElement.fontFamily}</option>
                      )}
                    </select>

                    {/* Font Size decrease/increase */}
                    <div className="flex items-center bg-white border border-slate-200 rounded-lg h-8 overflow-hidden shrink-0">
                      <button
                        onClick={() => updateSelectedElementStyle("font-size", String(Math.max(8, (selectedElement.fontSize || 16) - 1)))}
                        className="w-7 h-full flex items-center justify-center hover:bg-slate-100 text-slate-600 border-r border-slate-100 cursor-pointer"
                        title={t("common.decreaseSize")}
                      >
                        <Minus size={11} />
                      </button>
                      <span className="text-xs font-bold text-slate-700 select-none w-10 text-center flex justify-center items-center shrink-0">
                        {Math.round(selectedElement.fontSize || 16)}px
                      </span>
                      <button
                        onClick={() => updateSelectedElementStyle("font-size", String(Math.min(160, (selectedElement.fontSize || 16) + 1)))}
                        className="w-7 h-full flex items-center justify-center hover:bg-slate-100 text-slate-600 border-l border-slate-100 cursor-pointer"
                        title={t("common.increaseSize")}
                      >
                        <Plus size={11} />
                      </button>
                    </div>

                    {/* Bold/Italic/Underline */}
                    <div className="flex items-center bg-white border border-slate-200 rounded-lg h-8 p-0.5 shrink-0">
                      <button
                        onClick={() => updateSelectedElementStyle("bold", "")}
                        className={`w-7 h-7 flex items-center justify-center rounded-md transition-colors cursor-pointer ${(selectedElement.fontWeight === "bold" || selectedElement.fontWeight === "700" || (typeof selectedElement.fontWeight === "number" && selectedElement.fontWeight >= 600)) ? "bg-blue-600 text-white font-extrabold" : "hover:bg-slate-100 text-slate-700"}`}
                        title={t("common.bold")}
                      >
                        <Bold size={12} />
                      </button>
                      <button
                        onClick={() => updateSelectedElementStyle("italic", "")}
                        className={`w-7 h-7 flex items-center justify-center rounded-md transition-colors cursor-pointer ${selectedElement.fontStyle === "italic" ? "bg-blue-600 text-white font-extrabold" : "hover:bg-slate-100 text-slate-700"}`}
                        title={t("common.italic")}
                      >
                        <Italic size={12} />
                      </button>
                      <button
                        onClick={() => updateSelectedElementStyle("underline", "")}
                        className={`w-7 h-7 flex items-center justify-center rounded-md transition-colors cursor-pointer ${selectedElement.textDecoration === "underline" ? "bg-blue-600 text-white font-extrabold" : "hover:bg-slate-100 text-slate-700"}`}
                        title={t("common.underline")}
                      >
                        <Underline size={12} />
                      </button>
                    </div>

                    {/* Alignment */}
                    <div className="flex items-center bg-white border border-slate-200 rounded-lg h-8 p-0.5 shrink-0">
                      {(["left", "center", "right"] as const).map((align) => {
                        const Icon = align === "left" ? AlignLeft : align === "center" ? AlignCenter : AlignRight;
                        const isActive = (selectedElement.textAlign || "left") === align;
                        return (
                          <button
                            key={align}
                            onClick={() => updateSelectedElementStyle(`text-align-${align}`, "")}
                            className={`w-7 h-7 flex items-center justify-center rounded-md transition-colors cursor-pointer ${isActive ? "bg-blue-600 text-white font-extrabold" : "hover:bg-slate-100 text-slate-700"}`}
                            title={`Aligner à ${align === "left" ? "gauche" : align === "center" ? "au centre" : "droite"}`}
                          >
                            <Icon size={12} />
                          </button>
                        );
                      })}
                    </div>

                    {/* Text Effects (Ombre, Néon, Évidé, Relief) */}
                    <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-lg h-8 px-2 shrink-0">
                      <span className="text-[10px] font-bold text-slate-600">Effet :</span>
                      <select
                        value={selectedElement.textEffect || "none"}
                        onChange={(e) => updateSelectedElementStyle("text-effect", e.target.value)}
                        className="bg-transparent text-slate-800 text-xs font-semibold outline-none cursor-pointer"
                      >
                        <option value="none">Standard</option>
                        <option value="shadow">🌑 Ombre 3D</option>
                        <option value="lift">☁️ Flou / Élévation</option>
                        <option value="hollow">🔲 Évidé (Contour)</option>
                        <option value="neon">⚡ Néon Lumineux</option>
                        <option value="echo">💫 Écho Double</option>
                      </select>
                    </div>
                  </div>
                )}

                {/* Table quick edit */}
                {isTable && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setEditingTableElementId(selectedElement.id)}
                      className="h-8 px-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center gap-1"
                      title={t("common.enterEditData")}
                    >
                      <Edit2 size={12} />
                      <span>{t("common.editData")}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => updateSelectedElementStyle("table-add-total-row", "")}
                      className="h-8 px-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer"
                      title={t("common.addTotalRow")}
                    >
                      ∑ + Total
                    </button>
                  </div>
                )}

                <div className="h-5 w-px bg-slate-200 shrink-0" />

                {/* PILIER 2: Couleur & Remplissage */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[9px] font-extrabold uppercase text-slate-400 tracking-wider">2. Couleur</span>
                  { (isText || isShape) && (
                    <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg h-8 px-2 shrink-0">
                      <span className="text-[10px] font-bold text-slate-600">Texte:</span>
                      <div className="flex items-center gap-1">
                        {[
                          { hex: "#0f172a", label: "Noir" },
                          { hex: "#1e40af", label: "Bleu Royal" },
                          { hex: "#0284c7", label: "Bleu Ciel" },
                          { hex: "#dc2626", label: "Rouge" },
                          { hex: "#059669", label: "Vert" },
                          { hex: "#ffffff", label: "Blanc" },
                        ].map((c) => (
                          <button
                            key={c.hex}
                            type="button"
                            onClick={() => updateSelectedElementStyle("color", c.hex)}
                            className={`w-4 h-4 rounded-full border border-slate-300 transition-transform hover:scale-125 cursor-pointer ${selectedElement.color === c.hex ? "ring-2 ring-blue-500 scale-110" : ""}`}
                            style={{ backgroundColor: c.hex }}
                            title={c.label}
                          />
                        ))}
                      </div>
                      <input
                        type="color"
                        value={selectedElement.color?.startsWith("#") ? selectedElement.color : "#1e293b"}
                        onChange={(e) => updateSelectedElementStyle("color", e.target.value)}
                        className="w-5 h-5 rounded cursor-pointer border-0 p-0 overflow-hidden shrink-0 ml-0.5"
                        title={t("common.customColor")}
                      />
                    </div>
                  )}

                  {/* Background & Fill Color */}
                  <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg h-8 px-2 shrink-0">
                    <span className="text-[10px] font-bold text-slate-600">Fond:</span>
                    
                    {/* Custom Color Input */}
                    <input
                      type="color"
                      value={selectedElement.backgroundColor && selectedElement.backgroundColor !== "transparent" && selectedElement.backgroundColor.startsWith("#") ? selectedElement.backgroundColor : "#ffffff"}
                      onChange={(e) => updateSelectedElementStyle("element-background-color", e.target.value)}
                      className="w-5 h-5 rounded cursor-pointer border border-slate-300 p-0 overflow-hidden shrink-0 shadow-sm"
                      title={t("common.chooseCustomColor")}
                    />

                    {/* Transparent button */}
                    <button
                      type="button"
                      onClick={() => updateSelectedElementStyle("element-background-color", "transparent")}
                      className={`px-2 py-0.5 text-[10px] font-bold rounded border cursor-pointer transition-colors ${!selectedElement.backgroundColor || selectedElement.backgroundColor === "transparent" ? "bg-blue-50 border-blue-400 text-blue-700" : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"}`}
                      title={t("common.transparentBackground")}
                    >
                      Transparent
                    </button>
                  </div>

                  {/* Opacity */}
                  <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg h-8 px-2 shrink-0">
                    <span className="text-[10px] font-bold text-slate-600">Opacité:</span>
                    <input
                      type="range"
                      min="10"
                      max="100"
                      step="5"
                      value={selectedElement.opacity !== undefined ? selectedElement.opacity : 100}
                      onChange={(e) => updateSelectedElementStyle("element-opacity", e.target.value)}
                      className="w-12 h-1 bg-slate-200 rounded appearance-none cursor-pointer accent-blue-600"
                    />
                    <span className="text-[10px] font-mono font-bold text-slate-700 w-6 text-right">{selectedElement.opacity !== undefined ? selectedElement.opacity : 100}%</span>
                  </div>
                </div>

                <div className="h-5 w-px bg-slate-200 shrink-0" />

                {/* PILIER 3: Bordures & Arrondis */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[9px] font-extrabold uppercase text-slate-400 tracking-wider">3. Bordures</span>
                  
                  {/* Border / Contour avec 2 boutons simples + et - */}
                  <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-lg h-8 px-2 shrink-0">
                    <span className="text-[10px] font-bold text-slate-600">Bordure:</span>
                    <button
                      type="button"
                      onClick={() => {
                        const current = selectedElement.borderWidth !== undefined && selectedElement.borderWidth >= 0 ? selectedElement.borderWidth : 0;
                        const next = Math.max(0, current - 1);
                        updateSelectedElementStyle("element-border-width", `${next}`);
                      }}
                      className="w-5 h-5 flex items-center justify-center bg-slate-100 hover:bg-slate-200 active:bg-slate-300 rounded text-slate-700 text-xs font-black cursor-pointer transition-colors"
                      title={t("common.decreaseBorder")}
                    >
                      -
                    </button>
                    <span className="text-[11px] font-mono font-bold text-slate-700 min-w-[28px] text-center">
                      {(selectedElement.borderWidth !== undefined && selectedElement.borderWidth >= 0 ? selectedElement.borderWidth : 0)}px
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const current = selectedElement.borderWidth !== undefined && selectedElement.borderWidth >= 0 ? selectedElement.borderWidth : 0;
                        const next = Math.min(20, current + 1);
                        if (!selectedElement.borderColor || selectedElement.borderColor === "transparent") {
                          updateSelectedElementStyle("element-border-color", "#0f172a");
                        }
                        updateSelectedElementStyle("element-border-width", `${next}`);
                      }}
                      className="w-5 h-5 flex items-center justify-center bg-slate-100 hover:bg-slate-200 active:bg-slate-300 rounded text-slate-700 text-xs font-black cursor-pointer transition-colors"
                      title={t("common.increaseBorder")}
                    >
                      +
                    </button>
                    
                    <div className="h-4 w-px bg-slate-200 mx-0.5" />
                    
                    <input
                      type="color"
                      value={selectedElement.borderColor && selectedElement.borderColor !== "transparent" && selectedElement.borderColor.startsWith("#") ? selectedElement.borderColor : "#0f172a"}
                      onChange={(e) => {
                        updateSelectedElementStyle("element-border-color", e.target.value);
                      }}
                      className="w-5 h-5 rounded cursor-pointer border border-slate-300 p-0 overflow-hidden shrink-0"
                      title={t("common.outlineColor")}
                    />
                  </div>

                  {/* Border Radius & 4 Sommets Individuels */}
                  {(() => {
                    const curTL = selectedElement.borderRadiusTopLeft !== undefined ? selectedElement.borderRadiusTopLeft : (selectedElement.borderRadius || 0);
                    const curTR = selectedElement.borderRadiusTopRight !== undefined ? selectedElement.borderRadiusTopRight : (selectedElement.borderRadius || 0);
                    const curBR = selectedElement.borderRadiusBottomRight !== undefined ? selectedElement.borderRadiusBottomRight : (selectedElement.borderRadius || 0);
                    const curBL = selectedElement.borderRadiusBottomLeft !== undefined ? selectedElement.borderRadiusBottomLeft : (selectedElement.borderRadius || 0);
                    const isCornersLinked = selectedElement.borderRadiusLinked !== false;
                    const areCornersEqual = curTL === curTR && curTR === curBR && curBR === curBL;
                    const displayRadius = areCornersEqual ? `${curTL}px` : "Mixte";

                    return (
                      <div className="relative shrink-0 flex items-center">
                        <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg h-8 px-2 shrink-0 shadow-xs">
                          <span className="text-[10px] font-bold text-slate-600">Arrondi:</span>
                          <input 
                            type="range" 
                            min="0" max="150" 
                            value={areCornersEqual ? curTL : 0} 
                            onChange={(e) => updateSelectedElementStyle("element-border-radius", e.target.value)}
                            className="w-16 h-1 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
                          />
                          <input
                            type="text"
                            value={displayRadius}
                            onChange={(e) => {
                               const val = parseInt(e.target.value);
                               if (!isNaN(val)) updateSelectedElementStyle("element-border-radius", val.toString());
                            }}
                            className="text-[11px] font-mono font-bold text-slate-700 w-10 text-right bg-transparent outline-none border-b border-transparent focus:border-blue-400"
                          />
                          
                          <div className="h-4 w-px bg-slate-200 mx-0.5" />
                          
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setShowCornerRadiusMenu(!showCornerRadiusMenu);
                            }}
                            className={`px-1.5 h-6 rounded flex items-center gap-1 text-[10px] font-bold cursor-pointer transition-all ${
                              showCornerRadiusMenu || !areCornersEqual
                                ? "bg-blue-600 text-white shadow-xs"
                                : "bg-slate-100 hover:bg-slate-200 text-slate-700"
                            }`}
                            title="Arrondir chaque sommet individuellement (4 sommets)"
                          >
                            <Square size={11} className={!areCornersEqual ? "text-amber-300" : ""} />
                            <span>4 sommets</span>
                            <ChevronDown size={10} className={`transition-transform ${showCornerRadiusMenu ? "rotate-180" : ""}`} />
                          </button>
                        </div>

                        {/* 4-Corners Popover Menu */}
                        {showCornerRadiusMenu && (
                          <div 
                            className="absolute top-full mt-2 left-0 z-[120] bg-white rounded-xl shadow-2xl border border-slate-200 p-3.5 w-72 flex flex-col gap-3 animate-in fade-in zoom-in-95 duration-100 text-slate-800"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                              <div className="flex items-center gap-1.5">
                                <Square size={14} className="text-blue-600" />
                                <span className="text-xs font-extrabold text-slate-800">4 Sommets individuels</span>
                              </div>
                              <button
                                type="button"
                                onClick={() => updateSelectedElementStyle("element-border-radius-toggle-link", "toggle")}
                                className={`px-2 py-0.5 rounded text-[10px] font-bold flex items-center gap-1 transition-colors ${
                                  isCornersLinked
                                    ? "bg-blue-50 text-blue-700 border border-blue-200"
                                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                                }`}
                                title={isCornersLinked ? "Sommets liés (cliquer pour délier)" : "Sommets indépendants (cliquer pour lier)"}
                              >
                                {isCornersLinked ? <Link size={10} /> : <Unlink size={10} />}
                                <span>{isCornersLinked ? "Liés" : "Indépendants"}</span>
                              </button>
                            </div>

                            {/* 4 Corners Grid */}
                            <div className="grid grid-cols-2 gap-2 bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                              {/* Top-Left */}
                              <div className="bg-white p-1.5 rounded-md border border-slate-200 shadow-xs flex flex-col gap-1">
                                <div className="flex items-center justify-between text-[10px] font-bold text-slate-500">
                                  <span>↖ Haut-Gauche</span>
                                </div>
                                <div className="flex items-center justify-between">
                                  <button
                                    type="button"
                                    onClick={() => updateSelectedElementStyle("element-border-radius-tl", `${Math.max(0, curTL - 4)}`)}
                                    className="w-5 h-5 flex items-center justify-center bg-slate-100 hover:bg-slate-200 rounded text-slate-700 text-xs font-bold"
                                  >
                                    -
                                  </button>
                                  <input
                                    type="number"
                                    min="0"
                                    max="200"
                                    value={curTL}
                                    onChange={(e) => updateSelectedElementStyle("element-border-radius-tl", e.target.value)}
                                    className="w-12 text-center text-xs font-mono font-bold border-0 bg-transparent focus:bg-blue-50 rounded outline-none"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => updateSelectedElementStyle("element-border-radius-tl", `${Math.min(200, curTL + 4)}`)}
                                    className="w-5 h-5 flex items-center justify-center bg-slate-100 hover:bg-slate-200 rounded text-slate-700 text-xs font-bold"
                                  >
                                    +
                                  </button>
                                </div>
                              </div>

                              {/* Top-Right */}
                              <div className="bg-white p-1.5 rounded-md border border-slate-200 shadow-xs flex flex-col gap-1">
                                <div className="flex items-center justify-between text-[10px] font-bold text-slate-500">
                                  <span>↗ Haut-Droite</span>
                                </div>
                                <div className="flex items-center justify-between">
                                  <button
                                    type="button"
                                    onClick={() => updateSelectedElementStyle("element-border-radius-tr", `${Math.max(0, curTR - 4)}`)}
                                    className="w-5 h-5 flex items-center justify-center bg-slate-100 hover:bg-slate-200 rounded text-slate-700 text-xs font-bold"
                                  >
                                    -
                                  </button>
                                  <input
                                    type="number"
                                    min="0"
                                    max="200"
                                    value={curTR}
                                    onChange={(e) => updateSelectedElementStyle("element-border-radius-tr", e.target.value)}
                                    className="w-12 text-center text-xs font-mono font-bold border-0 bg-transparent focus:bg-blue-50 rounded outline-none"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => updateSelectedElementStyle("element-border-radius-tr", `${Math.min(200, curTR + 4)}`)}
                                    className="w-5 h-5 flex items-center justify-center bg-slate-100 hover:bg-slate-200 rounded text-slate-700 text-xs font-bold"
                                  >
                                    +
                                  </button>
                                </div>
                              </div>

                              {/* Bottom-Left */}
                              <div className="bg-white p-1.5 rounded-md border border-slate-200 shadow-xs flex flex-col gap-1">
                                <div className="flex items-center justify-between text-[10px] font-bold text-slate-500">
                                  <span>↙ Bas-Gauche</span>
                                </div>
                                <div className="flex items-center justify-between">
                                  <button
                                    type="button"
                                    onClick={() => updateSelectedElementStyle("element-border-radius-bl", `${Math.max(0, curBL - 4)}`)}
                                    className="w-5 h-5 flex items-center justify-center bg-slate-100 hover:bg-slate-200 rounded text-slate-700 text-xs font-bold"
                                  >
                                    -
                                  </button>
                                  <input
                                    type="number"
                                    min="0"
                                    max="200"
                                    value={curBL}
                                    onChange={(e) => updateSelectedElementStyle("element-border-radius-bl", e.target.value)}
                                    className="w-12 text-center text-xs font-mono font-bold border-0 bg-transparent focus:bg-blue-50 rounded outline-none"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => updateSelectedElementStyle("element-border-radius-bl", `${Math.min(200, curBL + 4)}`)}
                                    className="w-5 h-5 flex items-center justify-center bg-slate-100 hover:bg-slate-200 rounded text-slate-700 text-xs font-bold"
                                  >
                                    +
                                  </button>
                                </div>
                              </div>

                              {/* Bottom-Right */}
                              <div className="bg-white p-1.5 rounded-md border border-slate-200 shadow-xs flex flex-col gap-1">
                                <div className="flex items-center justify-between text-[10px] font-bold text-slate-500">
                                  <span>↘ Bas-Droite</span>
                                </div>
                                <div className="flex items-center justify-between">
                                  <button
                                    type="button"
                                    onClick={() => updateSelectedElementStyle("element-border-radius-br", `${Math.max(0, curBR - 4)}`)}
                                    className="w-5 h-5 flex items-center justify-center bg-slate-100 hover:bg-slate-200 rounded text-slate-700 text-xs font-bold"
                                  >
                                    -
                                  </button>
                                  <input
                                    type="number"
                                    min="0"
                                    max="200"
                                    value={curBR}
                                    onChange={(e) => updateSelectedElementStyle("element-border-radius-br", e.target.value)}
                                    className="w-12 text-center text-xs font-mono font-bold border-0 bg-transparent focus:bg-blue-50 rounded outline-none"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => updateSelectedElementStyle("element-border-radius-br", `${Math.min(200, curBR + 4)}`)}
                                    className="w-5 h-5 flex items-center justify-center bg-slate-100 hover:bg-slate-200 rounded text-slate-700 text-xs font-bold"
                                  >
                                    +
                                  </button>
                                </div>
                              </div>
                            </div>

                            {/* Quick Presets */}
                            <div>
                              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1.5">Styles prédéfinis</span>
                              <div className="grid grid-cols-2 gap-1 text-[10px] font-bold">
                                <button
                                  type="button"
                                  onClick={() => updateSelectedElementStyle("element-border-radius-preset", JSON.stringify({ tl: 0, tr: 0, br: 0, bl: 0, linked: true }))}
                                  className="px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded text-slate-700 text-left transition-colors"
                                >
                                  ■ Carré net (0px)
                                </button>
                                <button
                                  type="button"
                                  onClick={() => updateSelectedElementStyle("element-border-radius-preset", JSON.stringify({ tl: 12, tr: 12, br: 12, bl: 12, linked: true }))}
                                  className="px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded text-slate-700 text-left transition-colors"
                                >
                                  ▢ Arrondi doux (12px)
                                </button>
                                <button
                                  type="button"
                                  onClick={() => updateSelectedElementStyle("element-border-radius-preset", JSON.stringify({ tl: 999, tr: 999, br: 999, bl: 999, linked: true }))}
                                  className="px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded text-slate-700 text-left transition-colors"
                                >
                                  ● Pilule / Rond (999px)
                                </button>
                                <button
                                  type="button"
                                  onClick={() => updateSelectedElementStyle("element-border-radius-preset", JSON.stringify({ tl: 16, tr: 16, br: 0, bl: 0, linked: false }))}
                                  className="px-2 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded text-left transition-colors"
                                >
                                  ▔ Onglet Haut (16/16/0/0)
                                </button>
                                <button
                                  type="button"
                                  onClick={() => updateSelectedElementStyle("element-border-radius-preset", JSON.stringify({ tl: 0, tr: 0, br: 16, bl: 16, linked: false }))}
                                  className="px-2 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded text-left transition-colors"
                                >
                                   Onglet Bas (0/0/16/16)
                                </button>
                                <button
                                  type="button"
                                  onClick={() => updateSelectedElementStyle("element-border-radius-preset", JSON.stringify({ tl: 24, tr: 0, br: 24, bl: 0, linked: false }))}
                                  className="px-2 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded text-left transition-colors"
                                >
                                  ◨ Diagonale (24/0/24/0)
                                </button>
                                <button
                                  type="button"
                                  onClick={() => updateSelectedElementStyle("element-border-radius-preset", JSON.stringify({ tl: 0, tr: 24, br: 0, bl: 24, linked: false }))}
                                  className="px-2 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded text-left transition-colors col-span-2"
                                >
                                  🍃 Feuille / Organique (0/24/0/24)
                                </button>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>

                <div className="h-5 w-px bg-slate-200 shrink-0" />

                {/* PILIER 4: Calques, Rotation & Alignement */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[9px] font-extrabold uppercase text-slate-400 tracking-wider">4. Disposition</span>
                  {/* Rotation */}
                  <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg h-8 px-2 shrink-0">
                    <RotateCw size={11} className="text-indigo-500" />
                    <span className="text-[10px] font-mono font-bold text-slate-700">{(selectedElement.rotation || 0)}°</span>
                    <button
                      type="button"
                      onClick={(e) => rotateElement(selectedElement.id, e)}
                      className="px-1.5 h-6 bg-slate-100 hover:bg-slate-200 rounded text-blue-600 font-bold text-[10px] cursor-pointer transition-colors"
                      title={t("common.rotate90")}
                    >
                      +90°
                    </button>
                  </div>

                  {/* Layer Order (Avancer / Reculer) */}
                  <div className="flex items-center bg-white border border-slate-200 rounded-lg h-8 p-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        bringSelectedElementForward(e);
                      }}
                      className="px-2.5 h-7 flex items-center justify-center hover:bg-slate-100 active:bg-slate-200 text-slate-700 text-[10px] font-bold rounded cursor-pointer transition-colors"
                      title={t("common.bringForward")}
                    >
                      ▲ Avant
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        sendSelectedElementBackward(e);
                      }}
                      className="px-2.5 h-7 flex items-center justify-center hover:bg-slate-100 active:bg-slate-200 text-slate-700 text-[10px] font-bold rounded border-l border-slate-100 cursor-pointer transition-colors"
                      title={t("common.sendBackward")}
                    >
                      ▼ Arrière
                    </button>
                  </div>
                </div>

                <div className="h-5 w-px bg-slate-200 shrink-0" />

                {/* PILIER 5: Actions Rapides (Sans Arrière-plan / Avec Fond / Dupliquer / Supprimer) */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[9px] font-extrabold uppercase text-slate-400 tracking-wider">5. Actions</span>
                  <div className="flex items-center bg-white border border-slate-200 rounded-lg h-8 p-0.5 shrink-0 gap-0.5">
                    {selectedElement.type === "shape" && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!selectedElement.pathPoints) {
                            const updated = (doc.elements || []).map(eEl => eEl.id === selectedElement.id ? { 
                              ...eEl, 
                              pathPoints: [
                                {x: 10, y: 10},
                                {x: 90, y: 10},
                                {x: 90, y: 90},
                                {x: 10, y: 90}
                              ],
                              pathSmooth: false
                            } : eEl);
                            if (onChangeDocument) onChangeDocument({ ...doc, elements: updated });
                          }
                          setEditingShapeId(selectedElement.id);
                        }}
                        className={`h-7 px-2 flex items-center gap-1 rounded text-[10px] font-bold cursor-pointer transition-colors border ${editingShapeId === selectedElement.id ? 'bg-indigo-100 text-indigo-700 border-indigo-300' : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'}`}
                        title={t("common.editFreeformPoints")}
                      >
                        <ScanLine size={11} className={editingShapeId === selectedElement.id ? "text-indigo-600" : "text-slate-500"} />
                        <span>Nœuds</span>
                      </button>
                    )}
                    {editingShapeId === selectedElement.id && (
                      <>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (selectedElement.pathPoints) {
                              const newPoints = [...selectedElement.pathPoints];
                              // Add point between last and first
                              const last = newPoints[newPoints.length - 1];
                              const first = newPoints[0];
                              newPoints.push({
                                x: (last.x + first.x) / 2,
                                y: (last.y + first.y) / 2
                              });
                              const updated = (doc.elements || []).map(eEl => eEl.id === selectedElement.id ? { ...eEl, pathPoints: newPoints } : eEl);
                              if (onChangeDocument) onChangeDocument({ ...doc, elements: updated });
                            }
                          }}
                          className="h-7 px-2 flex items-center gap-1 rounded text-[10px] font-bold cursor-pointer transition-colors border bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
                          title={t("common.addPoint")}
                        >
                          <Plus size={11} className="text-slate-500" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const updated = (doc.elements || []).map(eEl => eEl.id === selectedElement.id ? { ...eEl, pathSmooth: !selectedElement.pathSmooth } : eEl);
                            if (onChangeDocument) onChangeDocument({ ...doc, elements: updated });
                          }}
                          className={`h-7 px-2 flex items-center gap-1 rounded text-[10px] font-bold cursor-pointer transition-colors border ${selectedElement.pathSmooth ? 'bg-indigo-100 text-indigo-700 border-indigo-300' : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'}`}
                          title={t("common.smoothCurves")}
                        >
                          <Wand2 size={11} className={selectedElement.pathSmooth ? "text-indigo-600" : "text-slate-500"} />
                          <span>{selectedElement.pathSmooth ? "Courbes" : "Lignes brisées"}</span>
                        </button>
                      </>
                    )}
                    {/* Bouton Lien Interne / Externe */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setLinkModalElementId(selectedElement.id);
                      }}
                      className={`h-7 px-2 flex items-center gap-1 rounded text-[10px] font-bold cursor-pointer transition-colors border ${
                        selectedElement.linkData || selectedElement.link
                          ? "bg-blue-600 text-white border-blue-700"
                          : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
                      }`}
                      title="Ajouter ou modifier un lien interne (page/section) ou externe"
                    >
                      <Link size={11} />
                      <span>{selectedElement.linkData || selectedElement.link ? "Lien actif" : "Lien"}</span>
                    </button>
                    {(selectedElement.linkData || selectedElement.link) && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleFollowElementLink(selectedElement);
                        }}
                        className="h-7 px-2 flex items-center gap-1 rounded text-[10px] font-bold cursor-pointer transition-colors bg-emerald-600 hover:bg-emerald-700 text-white"
                        title="Tester le lien"
                      >
                        <span>↗ Tester</span>
                      </button>
                    )}
                    {/* Bouton Télécharger Sans Arrière-Plan */}
                    <button
                      type="button"
                      onClick={() => handleDownloadSingleElement(selectedElement, doc.title || "Element", "png", true)}
                      className="h-7 px-2 flex items-center gap-1 rounded bg-purple-50 hover:bg-purple-100 text-purple-700 text-[10px] font-bold cursor-pointer transition-colors border border-purple-200"
                      title={t("common.downloadTransparentPng")}
                    >
                      <Layers size={11} className="text-purple-600" />
                      <span>Sans Fond (PNG)</span>
                    </button>

                    {/* Bouton Télécharger avec Fond */}
                    <button
                      type="button"
                      onClick={() => handleDownloadSingleElement(selectedElement, doc.title || "Element", "png", false)}
                      className="w-7 h-7 flex items-center justify-center rounded hover:bg-emerald-50 text-emerald-600 cursor-pointer transition-colors"
                      title={t("common.downloadPngWithBg")}
                    >
                      <Download size={12} />
                    </button>
                  </div>
                </div>
              </div>

              {/* Zone fixe à droite sur mobile & desktop : Dupliquer et Supprimer toujours visibles */}
              <div className="shrink-0 flex items-center gap-1 pl-2 border-l border-slate-200 bg-white/95">
                <button
                  type="button"
                  onClick={(e) => duplicateSelectedElement(e)}
                  className="w-7 h-7 flex items-center justify-center rounded-lg bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-600 cursor-pointer transition-colors shrink-0"
                  title={t("common.duplicate")}
                >
                  <Copy size={13} />
                </button>
                <button
                  type="button"
                  onClick={(e) => deleteSelectedElement(e)}
                  className="w-7 h-7 flex items-center justify-center rounded-lg bg-red-50 hover:bg-red-600 text-red-600 hover:text-white cursor-pointer transition-colors shrink-0"
                  title={t("common.delete")}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          );
        }

        // Mode 1B: 5-Pillar Contextual Bande de Personnalisation for Template Elements (Screenshot 3 Engine for Templates)
        if (selectedTplLayerInfo) {
          return (
            <div
              onClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => e.stopPropagation()}
              onMouseDown={(e) => {
                const tag = (e.target as HTMLElement).tagName;
                if (tag !== "SELECT" && tag !== "INPUT") {
                  e.preventDefault();
                }
              }}
              className="relative bg-white border-t-2 border-blue-500 py-1.5 px-2 shrink-0 flex items-center justify-between gap-1.5 z-30 shadow-lg w-full select-none overflow-hidden"
            >
              {/* Zone défilable centrale : les Piliers de personnalisation du Modèle (identiques à la Capture 3) */}
              <div className="flex-1 min-w-0 flex items-center gap-2 overflow-x-auto no-scrollbar pr-1">
                {/* Badge Type + Move (✢) + Bouton Cadrage + Édition Texte directe */}
                <div className="flex items-center gap-1.5 pr-2 border-r border-slate-200 shrink-0">
                  <button
                    type="button"
                    onClick={() => setSelectedTplLayerInfo(null)}
                    className="w-6 h-6 flex items-center justify-center rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
                    title="Fermer la personnalisation et revenir aux outils généraux"
                  >
                    <X size={13} />
                  </button>
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-blue-600 bg-blue-50 px-2 py-0.5 rounded-md">
                    {selectedTplLayerInfo.kind === "text"
                      ? "✍️ Texte"
                      : selectedTplLayerInfo.kind === "image"
                        ? "🖼️ Image"
                        : selectedTplLayerInfo.kind === "shape"
                          ? "🎨 Design"
                          : "📐 Section"}
                  </span>

                  {/* Bouton Move ✢ (comme encircled en rouge dans la capture 1) avec micro-ajustements */}
                  <div className="flex items-center bg-slate-100 border border-slate-200 rounded-lg p-0.5 gap-0.5">
                    <button
                      type="button"
                      data-tpl-companion-move="true"
                      onPointerDown={startTplLayerDrag}
                      className="h-6 w-6 flex items-center justify-center rounded text-slate-700 hover:bg-white hover:text-blue-600 active:bg-blue-600 active:text-white cursor-grab active:cursor-grabbing transition-colors"
                      title="Glisser ce bouton pour déplacer l'élément"
                    >
                      <Move size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => adjustSelectedTemplateLayerInDom({ dx: -5 })}
                      className="h-6 w-4 flex items-center justify-center rounded text-[10px] text-slate-600 hover:bg-white font-bold cursor-pointer"
                      title="Déplacer vers la gauche (-5px)"
                    >
                      ←
                    </button>
                    <button
                      type="button"
                      onClick={() => adjustSelectedTemplateLayerInDom({ dy: -5 })}
                      className="h-6 w-4 flex items-center justify-center rounded text-[10px] text-slate-600 hover:bg-white font-bold cursor-pointer"
                      title="Déplacer vers le haut (-5px)"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      onClick={() => adjustSelectedTemplateLayerInDom({ dy: 5 })}
                      className="h-6 w-4 flex items-center justify-center rounded text-[10px] text-slate-600 hover:bg-white font-bold cursor-pointer"
                      title="Déplacer vers le bas (+5px)"
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      onClick={() => adjustSelectedTemplateLayerInDom({ dx: 5 })}
                      className="h-6 w-4 flex items-center justify-center rounded text-[10px] text-slate-600 hover:bg-white font-bold cursor-pointer"
                      title="Déplacer vers la droite (+5px)"
                    >
                      →
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const nextState = !selectedTplLayerInfo.showCadrageHandles;
                      const domNode = getSelectedTemplateDomNode(selectedTplLayerInfo);
                      const ed = document.getElementById(`document-page-editor-${selectedTplLayerInfo.pageIndex}`);
                      setSelectedTplLayerInfo((prev) =>
                        prev ? { ...prev, showCadrageHandles: nextState } : null
                      );
                      if (nextState) {
                        if (ed) ed.blur();
                        try {
                          window.getSelection()?.removeAllRanges();
                        } catch {}
                      } else if (domNode && selectedTplLayerInfo.kind === "text") {
                        setTimeout(() => focusTemplateTextForEditing(domNode, selectedTplLayerInfo.pageIndex), 20);
                      }
                    }}
                    className={`h-7 px-2.5 rounded-lg text-[10.5px] font-extrabold flex items-center gap-1 cursor-pointer transition-colors ${
                      selectedTplLayerInfo.showCadrageHandles
                        ? "bg-blue-600 text-white shadow-2xs"
                        : "bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300"
                    }`}
                    title={
                      selectedTplLayerInfo.showCadrageHandles
                        ? "Cadrage actif (glissez pour déplacer/pivoter). Cliquez pour désactiver et saisir directement le texte."
                        : "Mode saisie actif. Cliquez pour réactiver le cadrage et déplacer l'élément."
                    }
                  >
                    <Maximize2 size={11} />
                    <span>{selectedTplLayerInfo.showCadrageHandles ? "Cadrage" : "Saisie active"}</span>
                  </button>

                  {selectedTplLayerInfo.kind === "text" && (
                    <div className="flex items-center gap-1 bg-amber-50 border border-amber-200 rounded-lg px-2 h-7 shrink-0">
                      <span className="text-[10px] font-extrabold text-amber-800">✍️</span>
                      <input
                        type="text"
                        value={selectedTplLayerInfo.textContent ?? ""}
                        placeholder="Modifier le texte..."
                        onChange={(e) => adjustSelectedTemplateLayerInDom({ setTextContent: e.target.value })}
                        className="text-xs bg-white border border-amber-300 rounded px-1.5 py-0.5 text-slate-800 outline-none w-28 sm:w-44 focus:ring-1 focus:ring-amber-500"
                        title="Tapez ici pour modifier immédiatement le contenu du texte"
                      />
                    </div>
                  )}
                </div>

                {/* PILIER 1 : TYPOGRAPHIE (si Texte ou Section) / PHOTO (si Image) */}
                {(selectedTplLayerInfo.kind === "text" || selectedTplLayerInfo.kind === "section") && (
                  <div className="flex items-center gap-1.5 pr-2 border-r border-slate-200 shrink-0">
                    <span className="text-[9px] font-extrabold uppercase tracking-wider text-slate-400 hidden sm:inline">
                      1. Typo
                    </span>
                    <select
                      value={selectedTplLayerInfo.fontFamily || "Inter"}
                      onChange={(e) => adjustSelectedTemplateLayerInDom({ fontFamily: e.target.value })}
                      className="h-7 text-xs font-medium bg-slate-100 border border-slate-200 rounded-lg px-1.5 text-slate-800 outline-none cursor-pointer max-w-[100px]"
                    >
                      {["Inter", "Roboto", "Playfair Display", "Montserrat", "Lora", "Poppins", "Georgia", "Arial"].map(
                        (f) => (
                          <option key={f} value={f}>
                            {f}
                          </option>
                        )
                      )}
                    </select>
                    <div className="flex items-center bg-slate-100 border border-slate-200 rounded-lg h-7 px-0.5">
                      <button
                        type="button"
                        onClick={() => adjustSelectedTemplateLayerInDom({ dFont: -1 })}
                        className="w-5 h-6 flex items-center justify-center text-slate-700 hover:bg-white rounded cursor-pointer font-bold text-xs"
                      >
                        -
                      </button>
                      <input
                        type="number"
                        min={8}
                        max={120}
                        value={selectedTplLayerInfo.fontSize || 14}
                        onChange={(e) => {
                          const v = parseInt(e.target.value, 10);
                          if (!isNaN(v)) adjustSelectedTemplateLayerInDom({ setFontSize: v });
                        }}
                        className="w-8 text-[11px] font-bold text-center bg-transparent text-slate-800 outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => adjustSelectedTemplateLayerInDom({ dFont: 1 })}
                        className="w-5 h-6 flex items-center justify-center text-slate-700 hover:bg-white rounded cursor-pointer font-bold text-xs"
                      >
                        +
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => adjustSelectedTemplateLayerInDom({ toggleBold: true })}
                      className={`w-7 h-7 flex items-center justify-center rounded-lg text-xs font-bold cursor-pointer ${
                        selectedTplLayerInfo.fontWeight === "bold"
                          ? "bg-blue-600 text-white"
                          : "bg-slate-100 hover:bg-slate-200 text-slate-700"
                      }`}
                      title="Gras"
                    >
                      B
                    </button>
                    <button
                      type="button"
                      onClick={() => adjustSelectedTemplateLayerInDom({ toggleItalic: true })}
                      className={`w-7 h-7 flex items-center justify-center rounded-lg text-xs italic font-serif cursor-pointer ${
                        selectedTplLayerInfo.fontStyle === "italic"
                          ? "bg-blue-600 text-white"
                          : "bg-slate-100 hover:bg-slate-200 text-slate-700"
                      }`}
                      title="Italique"
                    >
                      I
                    </button>
                    <button
                      type="button"
                      onClick={() => adjustSelectedTemplateLayerInDom({ toggleUnderline: true })}
                      className={`w-7 h-7 flex items-center justify-center rounded-lg text-xs underline cursor-pointer ${
                        selectedTplLayerInfo.textDecoration === "underline"
                          ? "bg-blue-600 text-white"
                          : "bg-slate-100 hover:bg-slate-200 text-slate-700"
                      }`}
                      title="Souligné"
                    >
                      U
                    </button>
                  </div>
                )}

                {selectedTplLayerInfo.kind === "image" && (
                  <div className="flex items-center gap-1.5 pr-2 border-r border-slate-200 shrink-0">
                    <span className="text-[9px] font-extrabold uppercase tracking-wider text-slate-400 hidden sm:inline">
                      1. Image
                    </span>
                    <button
                      type="button"
                      onClick={triggerTplLayerImageUpload}
                      className="h-7 px-2.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <ImageIcon size={12} />
                      <span>Remplacer la photo</span>
                    </button>
                  </div>
                )}

                {/* PILIER 2 : COULEURS & FOND / DESIGN */}
                <div className="flex items-center gap-1.5 pr-2 border-r border-slate-200 shrink-0">
                  <span className="text-[9px] font-extrabold uppercase tracking-wider text-slate-400 hidden sm:inline">
                    2. Couleurs & Fond
                  </span>
                  {(selectedTplLayerInfo.kind === "text" || selectedTplLayerInfo.kind === "section") && (
                    <label
                      className="flex items-center gap-1 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg px-2 h-7 cursor-pointer"
                      title="Couleur du texte"
                    >
                      <span className="text-[10px] font-bold text-slate-600">Texte</span>
                      <span
                        className="w-4 h-4 rounded-full border border-slate-300 shadow-2xs"
                        style={{ backgroundColor: selectedTplLayerInfo.textColor || "#0f172a" }}
                      />
                      <input
                        type="color"
                        value={selectedTplLayerInfo.textColor || "#0f172a"}
                        onChange={(e) => adjustSelectedTemplateLayerInDom({ textColor: e.target.value })}
                        className="sr-only"
                      />
                    </label>
                  )}

                  {/* MULTI-COULEURS OU COULEUR UNIQUE POUR SECTIONS & FORMES DÉCORATIVES */}
                  {selectedTplLayerInfo.colors && selectedTplLayerInfo.colors.length > 1 ? (
                    <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200/90 rounded-lg p-1 shrink-0">
                      <span className="text-[9px] font-extrabold uppercase tracking-wider text-slate-400 px-1">
                        Couleurs :
                      </span>
                      {selectedTplLayerInfo.colors.map((c, cIdx) => {
                        const isActiveColor = (selectedTplLayerInfo.activeColorIndex ?? 0) === cIdx;
                        return (
                          <label
                            key={cIdx}
                            onClick={() =>
                              setSelectedTplLayerInfo((prev) =>
                                prev ? { ...prev, activeColorIndex: cIdx, bgColor: c.color } : null
                              )
                            }
                            className={`flex items-center gap-1 px-2 h-7 rounded-md cursor-pointer transition-all ${
                              isActiveColor
                                ? "bg-white shadow-xs border-2 border-blue-500 font-bold text-blue-700"
                                : "bg-white/60 hover:bg-slate-200 border border-slate-300 text-slate-700"
                            }`}
                            title={`Modifier ${c.label} (cliquez pour sélectionner et modifier cette couleur)`}
                          >
                            <span className="text-[10px] font-bold">{c.label}</span>
                            <span
                              className="w-4 h-4 rounded-full border border-black/25 shadow-2xs shrink-0"
                              style={{ backgroundColor: c.color }}
                            />
                            <input
                              type="color"
                              value={c.color}
                              onChange={(e) => adjustSelectedTemplateColorAtIndex(cIdx, e.target.value)}
                              className="sr-only"
                            />
                          </label>
                        );
                      })}

                      {/* Bouton Inverser les couleurs en 1 clic */}
                      <button
                        type="button"
                        onClick={swapSelectedTemplateColors}
                        className="flex items-center gap-1 px-2 h-7 rounded-md bg-white hover:bg-blue-50 border border-slate-300 hover:border-blue-400 text-[10px] font-bold text-slate-700 hover:text-blue-700 cursor-pointer transition-colors shrink-0"
                        title="Inverser / permuter les couleurs de cet élément en 1 clic"
                      >
                        <span>⇄</span>
                        <span className="hidden md:inline">Inverser</span>
                      </button>

                      {/* Sélecteur de duos de palettes harmonisées */}
                      <div className="flex items-center gap-1 pl-1 border-l border-slate-200">
                        <span className="text-[9px] font-bold text-slate-400 hidden lg:inline">Duos :</span>
                        {[
                          { name: "Bleu Royal & Corail", pair: ["#1353E8", "#EF4444", "#F59E0B"] },
                          { name: "Obsidienne & Or Prestige", pair: ["#0F172A", "#D4AF37", "#FDE047"] },
                          { name: "Émeraude & Menthe", pair: ["#064E3B", "#10B981", "#A7F3D0"] },
                          { name: "Améthyste & Cyan", pair: ["#6D28D9", "#06B6D4", "#A855F7"] },
                          { name: "Marine & Ambre", pair: ["#1E3A8A", "#F59E0B", "#38BDF8"] },
                        ].map((duo) => (
                          <button
                            key={duo.name}
                            type="button"
                            onClick={() => applySelectedTemplateMultiColors(duo.pair)}
                            className="flex items-center -space-x-1 p-0.5 rounded-full bg-white border border-slate-300 hover:scale-110 transition-transform cursor-pointer shadow-2xs"
                            title={`Appliquer l'harmonie : ${duo.name}`}
                          >
                            <span
                              className="w-3 h-3 rounded-full border border-white"
                              style={{ backgroundColor: duo.pair[0] }}
                            />
                            <span
                              className="w-3 h-3 rounded-full border border-white"
                              style={{ backgroundColor: duo.pair[1] }}
                            />
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <label
                      className="flex items-center gap-1 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg px-2 h-7 cursor-pointer"
                      title={
                        selectedTplLayerInfo.kind === "shape"
                          ? "Couleur du design décoratif"
                          : "Couleur de fond de la section / bloc"
                      }
                    >
                      <span className="text-[10px] font-bold text-slate-600">
                        {selectedTplLayerInfo.kind === "shape" ? "Couleur Design" : "Fond"}
                      </span>
                      <span
                        className="w-4 h-4 rounded-md border border-slate-300 shadow-2xs"
                        style={{ backgroundColor: selectedTplLayerInfo.bgColor || "#10b981" }}
                      />
                      <input
                        type="color"
                        value={selectedTplLayerInfo.bgColor || "#10b981"}
                        onChange={(e) => adjustSelectedTemplateLayerInDom({ bgColor: e.target.value })}
                        className="sr-only"
                      />
                    </label>
                  )}

                  {/* Pastilles de couleurs rapides pour personnaliser les coins et sections en 1 clic */}
                  <div className="flex items-center gap-1">
                    {["#1353e8", "#2563eb", "#059669", "#10b981", "#ef4444", "#f59e0b", "#7c3aed", "#0f172a", "#f8fafc", "#fde047"].map(
                      (presetHex) => (
                        <button
                          key={presetHex}
                          type="button"
                          onClick={() => {
                            if (selectedTplLayerInfo.colors && selectedTplLayerInfo.colors.length > 1) {
                              adjustSelectedTemplateColorAtIndex(
                                selectedTplLayerInfo.activeColorIndex ?? 0,
                                presetHex
                              );
                            } else {
                              adjustSelectedTemplateLayerInDom({ bgColor: presetHex });
                            }
                          }}
                          style={{ backgroundColor: presetHex }}
                          className="w-4 h-4 rounded-full border border-slate-300 hover:scale-125 transition-transform cursor-pointer"
                          title={`Appliquer ${presetHex}`}
                        />
                      )
                    )}
                  </div>
                </div>

                {/* PILIER 3 : BORDURES & ARRONDIS */}
                <div className="flex items-center gap-1.5 pr-2 border-r border-slate-200 shrink-0">
                  <span className="text-[9px] font-extrabold uppercase tracking-wider text-slate-400 hidden sm:inline">
                    3. Bordures & Arrondis
                  </span>
                  <div className="flex items-center gap-1 bg-slate-100 border border-slate-200 rounded-lg px-1.5 h-7">
                    <span className="text-[10px] font-semibold text-slate-600">Ép.</span>
                    <input
                      type="number"
                      min={0}
                      max={20}
                      value={selectedTplLayerInfo.borderWidth || 0}
                      onChange={(e) =>
                        adjustSelectedTemplateLayerInDom({ borderWidth: Math.max(0, parseInt(e.target.value) || 0) })
                      }
                      className="w-7 text-[11px] font-bold text-center bg-transparent outline-none"
                    />
                  </div>
                  <label
                    className="flex items-center justify-center w-6 h-7 bg-slate-100 border border-slate-200 rounded-lg cursor-pointer"
                    title="Couleur de bordure"
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-slate-300"
                      style={{ backgroundColor: selectedTplLayerInfo.borderColor || "#cbd5e1" }}
                    />
                    <input
                      type="color"
                      value={selectedTplLayerInfo.borderColor || "#cbd5e1"}
                      onChange={(e) => adjustSelectedTemplateLayerInDom({ borderColor: e.target.value })}
                      className="sr-only"
                    />
                  </label>
                  <div className="flex items-center gap-1 bg-slate-100 border border-slate-200 rounded-lg px-1.5 h-7">
                    <span className="text-[10px] font-semibold text-slate-600">Rayon</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Math.min(100, selectedTplLayerInfo.borderRadius || 0)}
                      onChange={(e) => adjustSelectedTemplateLayerInDom({ borderRadius: parseInt(e.target.value) || 0 })}
                      className="w-12 accent-blue-600 cursor-pointer"
                    />
                  </div>
                </div>

                {/* PILIER 4 : OPACITÉ & RÉINITIALISATION */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[9px] font-extrabold uppercase tracking-wider text-slate-400 hidden sm:inline">
                    4. Opacité
                  </span>
                  <div className="flex items-center gap-1 bg-slate-100 border border-slate-200 rounded-lg px-1.5 h-7">
                    <input
                      type="range"
                      min={10}
                      max={100}
                      value={selectedTplLayerInfo.opacity || 100}
                      onChange={(e) => adjustSelectedTemplateLayerInDom({ opacity: parseInt(e.target.value) || 100 })}
                      className="w-12 accent-blue-600 cursor-pointer"
                    />
                    <span className="text-[10px] font-bold text-slate-700 w-7 text-right">
                      {selectedTplLayerInfo.opacity || 100}%
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => adjustSelectedTemplateLayerInDom({ reset: true })}
                    className="h-7 px-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold cursor-pointer"
                    title="Réinitialiser cet élément"
                  >
                    Réinit.
                  </button>
                </div>
              </div>

              {/* Zone fixe à droite : Dupliquer et Supprimer toujours visibles (comme Capture 3) */}
              <div className="shrink-0 flex items-center gap-1 pl-2 border-l border-slate-200 bg-white/95">
                <button
                  type="button"
                  onClick={() => adjustSelectedTemplateLayerInDom({ duplicate: true })}
                  className="w-7 h-7 flex items-center justify-center rounded-lg bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-600 cursor-pointer transition-colors shrink-0"
                  title="Dupliquer"
                >
                  <Copy size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => adjustSelectedTemplateLayerInDom({ deleteLayer: true })}
                  className="w-7 h-7 flex items-center justify-center rounded-lg bg-red-50 hover:bg-red-600 text-red-600 hover:text-white cursor-pointer transition-colors shrink-0"
                  title="Supprimer"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          );
        }

        // Mode 2: Main Document Editor Toolbar (Rich Text)
        return (
          <div className="relative bg-white border-t border-slate-200 py-1.5 px-1 sm:px-2 shrink-0 flex items-center justify-between gap-1 z-20 shadow-sm w-full select-none overflow-hidden">
            <button
              type="button"
              onClick={() => scrollBottomToolbar('left')}
              className="hidden sm:flex absolute left-1 z-40 h-8 w-6 items-center justify-center bg-white/95 hover:bg-slate-100 text-slate-600 rounded-md border border-slate-200 shadow-sm cursor-pointer transition-colors"
              title="Faire défiler la barre vers la gauche"
            >
              <ChevronLeft size={15} />
            </button>

            <div 
              ref={bottomToolbarScrollRef}
              className="flex items-center gap-3 w-full overflow-x-auto scrollbar-thin scrollbar-thumb-slate-200 py-1 px-2 sm:px-8 flex-nowrap select-none"
              style={{ WebkitOverflowScrolling: 'touch' }}
              onWheel={(e) => handleToolbarWheel(e, bottomToolbarScrollRef)}
            >
                            <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-widest flex items-center gap-1.5 shrink-0 select-none bg-slate-50 px-2 py-1 rounded border border-slate-100">
                <FileText size={12} className="text-slate-500" />
                Éditeur
              </span>
              

              
              <div className="h-5 w-px bg-slate-200 shrink-0" />
              
              {/* Undo / Redo group */}
              <div className="flex items-center bg-slate-50 border border-slate-200 rounded-md p-0.5 shrink-0">
                <button
                  onMouseDown={(e) => { e.preventDefault(); handleUndo(); }}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-200 text-slate-700 transition-colors"
                  title={t("common.undoShortcut")}
                >
                  <Undo size={13} />
                </button>
                <button
                  onMouseDown={(e) => { e.preventDefault(); handleRedo(); }}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-200 text-slate-700 transition-colors"
                  title={t("common.redoShortcut")}
                >
                  <Redo size={13} />
                </button>
              </div>

              <div className="h-5 w-px bg-slate-200 shrink-0" />

              {/* Block format selection */}
              <div className="flex items-center gap-1 shrink-0 bg-slate-50 border border-slate-200 rounded-md p-0.5 h-8">
                <select
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    const sel = window.getSelection();
                    if (sel && sel.rangeCount > 0) setSavedRange(sel.getRangeAt(0));
                  }}
                  onChange={(e) => {
                    let activeSel = window.getSelection();
                    if (savedRange && activeSel) {
                      activeSel.removeAllRanges();
                      activeSel.addRange(savedRange);
                    }
                    
                    const val = e.target.value;
                    activeSel = window.getSelection();
                    
                    if (activeSel && !activeSel.isCollapsed && val.startsWith("H")) {
                      const sizeMap: Record<string, string> = { H1: '24px', H2: '20px', H3: '18px', H4: '16px' };
                      const size = sizeMap[val] || '16px';
                      
                      document.execCommand("fontSize", false, "7");
                      const fonts = document.querySelectorAll('font[size="7"]');
                      fonts.forEach(font => {
                        const span = document.createElement('span');
                        span.style.fontSize = size;
                        span.style.fontWeight = 'bold';
                        span.innerHTML = font.innerHTML;
                        font.parentNode.replaceChild(span, font);
                        
                        const newRange = document.createRange();
                        newRange.selectNodeContents(span);
                        activeSel.removeAllRanges();
                        activeSel.addRange(newRange);
                      });
                      
                      let activeEl = document.activeElement;
                      if (activeEl && activeEl.getAttribute('contenteditable') === 'true') {
                        activeEl.dispatchEvent(new Event('input', { bubbles: true }));
                      }
                    } else {
                      executeCommand('formatBlock', val);
                      // If Texte normal (DIV) is selected, also remove bold/italic just in case it was a heading
                      if (val === 'DIV') {
                        const sel = window.getSelection();
                        if (sel && !sel.isCollapsed) {
                          document.execCommand('removeFormat', false, null);
                        }
                      }
                    }
                    
                    e.target.value = ''; // Reset select after action
                  }}
                  className="bg-transparent text-slate-800 text-[11px] font-bold px-1.5 py-0.5 outline-none cursor-pointer h-full"
                  defaultValue=""
                >
                  <option value="" disabled hidden>Format...</option>
                  <option value="H1">Titre 1</option>
                  <option value="H2">Titre 2</option>
                  <option value="H3">Titre 3</option>
                  <option value="H4">Titre 4</option>
                  <option value="P">Paragraphe</option>
                  <option value="DIV">Texte normal</option>
                </select>
              </div>

              <div className="h-5 w-px bg-slate-200 shrink-0" />

              {/* Font selection */}
              <div className="flex items-center gap-1 shrink-0 bg-slate-50 border border-slate-200 rounded-md p-0.5 h-8">
                <select
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    const sel = window.getSelection();
                    if (sel && sel.rangeCount > 0) setSavedRange(sel.getRangeAt(0));
                  }}
                  onChange={(e) => {
                    if (savedRange) {
                      const sel = window.getSelection();
                      sel?.removeAllRanges();
                      sel?.addRange(savedRange);
                    }
                    executeCommand('fontName', e.target.value);
                  }}
                  className="bg-transparent text-slate-800 text-[11px] font-bold px-1.5 py-0.5 outline-none cursor-pointer h-full"
                  defaultValue="Inter"
                >
                  <option value="Inter">Inter (Sans)</option>
                  <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
                  <option value="Space Grotesk">Space Grotesk</option>
                  <option value="Playfair Display">Playfair Display</option>
                  <option value="Merriweather">Merriweather</option>
                  <option value="Poppins">Poppins</option>
                  <option value="Montserrat">Montserrat</option>
                  <option value="Roboto">Roboto</option>
                  <option value="Open Sans">Open Sans</option>
                  <option value="Lato">Lato</option>
                  <option value="Oswald">Oswald</option>
                  <option value="Raleway">Raleway</option>
                  <option value="Ubuntu">Ubuntu</option>
                  <option value="Bebas Neue">Bebas Neue</option>
                  <option value="Cormorant Garamond">Cormorant Garamond</option>
                  <option value="Abril Fatface">Abril Fatface</option>
                  <option value="Lobster">Lobster</option>
                  <option value="Cinzel">Cinzel</option>
                  <option value="Righteous">Righteous</option>
                  <option value="Fira Sans">Fira Sans</option>
                  <option value="Karla">Karla</option>
                  <option value="Lora">Lora</option>
                  <option value="Quicksand">Quicksand</option>
                  <option value="Josefin Sans">Josefin Sans</option>
                  <option value="Libre Baskerville">Libre Baskerville</option>
                  <option value="Spectral">Spectral</option>
                  <option value="Outfit">Outfit</option>
                  <option value="Zilla Slab">Zilla Slab</option>
                  <option value="Syne">Syne</option>
                  <option value="JetBrains Mono">JetBrains Mono</option>
                  <option value="Arial">Arial</option>
                  <option value="Georgia">Georgia</option>
                  <option value="Times New Roman">Times New Roman</option>
                  <option value="Garamond">Garamond</option>
                  <option value="Courier New">Courier New</option>
                  <option value="Impact">Impact</option>
                  <optgroup label="✍️ Polices Manuscrites / Écriture à la main">
                    <option value="Caveat">Caveat</option>
                    <option value="Dancing Script">Dancing Script</option>
                    <option value="Pacifico">Pacifico</option>
                    <option value="Great Vibes">Great Vibes</option>
                    <option value="Sacramento">Sacramento</option>
                    <option value="Satisfy">Satisfy</option>
                    <option value="Alex Brush">Alex Brush</option>
                    <option value="Allura">Allura</option>
                    <option value="Marck Script">Marck Script</option>
                    <option value="Reenie Beanie">Reenie Beanie</option>
                    <option value="Kaushan Script">Kaushan Script</option>
                    <option value="Yellowtail">Yellowtail</option>
                    <option value="Parisienne">Parisienne</option>
                  </optgroup>
                </select>

                <div className="w-px h-4 bg-slate-300 mx-0.5" />

                <div className="flex items-center bg-white border border-slate-200 rounded-lg h-7 overflow-hidden shrink-0">
                  <button
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      const activeSel = window.getSelection();
                      if (activeSel && !activeSel.isCollapsed) {
                        let node = activeSel.focusNode;
                        if (node?.nodeType === 3) node = node.parentNode;
                        let currentSize = 14;
                        if (node instanceof Element) {
                          currentSize = parseFloat(window.getComputedStyle(node).fontSize) || 14;
                        }
                        const newSize = Math.max(8, currentSize - 1.6);
                        
                        document.execCommand("fontSize", false, "7");
                        const fonts = document.querySelectorAll('font[size="7"]');
                        fonts.forEach(font => {
                          const span = document.createElement('span');
                          span.style.fontSize = `${newSize}px`;
                          span.innerHTML = font.innerHTML;
                          font.parentNode.replaceChild(span, font);
                          
                          // Restore selection
                          const newRange = document.createRange();
                          newRange.selectNodeContents(span);
                          activeSel.removeAllRanges();
                          activeSel.addRange(newRange);
                        });
                        
                        // force input event
                        let activeEl = document.activeElement;
                        if (activeEl && activeEl.getAttribute('contenteditable') === 'true') {
                          activeEl.dispatchEvent(new Event('input', { bubbles: true }));
                        }
                      } else {
                        if (!onUpdateStyle || !doc.styleSettings) return;
                        const currentSize = getFontSizePixels(doc.styleSettings.fontSize);
                        if (currentSize > 8) {
                          const newSize = Math.max(8, currentSize - 1.6);
                          const newStyle = { ...doc.styleSettings, fontSize: `${newSize}px` as any };
                          onUpdateStyle(newStyle);
                          if ((window as any).__repaginateTimeout) clearTimeout((window as any).__repaginateTimeout);
                          (window as any).__repaginateTimeout = setTimeout(() => handleRepaginate(newStyle), 500);
                        }
                      }
                    }}
                    className="w-7 h-full flex items-center justify-center hover:bg-slate-100 text-slate-600 border-r border-slate-100"
                    title={t("common.decreaseDocumentSize")}
                  >
                    <Minus size={11} />
                  </button>
                  <span className="text-[11px] font-extrabold text-slate-700 select-none w-[48px] text-center flex justify-center items-center shrink-0 overflow-hidden" style={{ minWidth: "48px", maxWidth: "48px", width: "48px" }}>{Math.round((getFontSizePixels(doc.styleSettings?.fontSize) / 16) * 100)}%</span>
                  <button
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      const activeSel = window.getSelection();
                      if (activeSel && !activeSel.isCollapsed) {
                        let node = activeSel.focusNode;
                        if (node?.nodeType === 3) node = node.parentNode;
                        let currentSize = 14;
                        if (node instanceof Element) {
                          currentSize = parseFloat(window.getComputedStyle(node).fontSize) || 14;
                        }
                        const newSize = Math.min(200, currentSize + 1.6);
                        
                        document.execCommand("fontSize", false, "7");
                        const fonts = document.querySelectorAll('font[size="7"]');
                        fonts.forEach(font => {
                          const span = document.createElement('span');
                          span.style.fontSize = `${newSize}px`;
                          span.innerHTML = font.innerHTML;
                          font.parentNode.replaceChild(span, font);
                          
                          // Restore selection
                          const newRange = document.createRange();
                          newRange.selectNodeContents(span);
                          activeSel.removeAllRanges();
                          activeSel.addRange(newRange);
                        });
                        
                        // force input event
                        let activeEl = document.activeElement;
                        if (activeEl && activeEl.getAttribute('contenteditable') === 'true') {
                          activeEl.dispatchEvent(new Event('input', { bubbles: true }));
                        }
                      } else {
                        if (!onUpdateStyle || !doc.styleSettings) return;
                        const currentSize = getFontSizePixels(doc.styleSettings.fontSize);
                        if (currentSize < 200) {
                          const newSize = Math.min(200, currentSize + 1.6);
                          const newStyle = { ...doc.styleSettings, fontSize: `${newSize}px` as any };
                          onUpdateStyle(newStyle);
                          if ((window as any).__repaginateTimeout) clearTimeout((window as any).__repaginateTimeout);
                          (window as any).__repaginateTimeout = setTimeout(() => handleRepaginate(newStyle), 500);
                        }
                      }
                    }}
                    className="w-7 h-full flex items-center justify-center hover:bg-slate-100 text-slate-600 border-l border-slate-100"
                    title={t("common.increaseDocumentSize")}
                  >
                    <Plus size={11} />
                  </button>
                  <button
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={handleAutoFitFontSize}
                    className="h-full px-2 flex items-center justify-center hover:bg-indigo-50 text-indigo-600 font-bold text-[10px] border-l border-slate-200 transition-colors shrink-0"
                    title={t("common.autoFitTextSizeHint")}
                  >
                    <Sparkles size={11} className="mr-1 text-indigo-500" />
                    <span>Ajuster</span>
                  </button>
                </div>
              </div>

              <div className="h-5 w-px bg-slate-200 shrink-0" />

              {/* Text formatting styles */}
              <div className="flex items-center bg-slate-50 border border-slate-200 rounded-md p-0.5 shrink-0">
                <button
                  onMouseDown={(e) => { 
                    e.preventDefault(); 
                    const wasBold = document.queryCommandState('bold');
                    executeCommand('bold', ''); 
                    
                    const sel = window.getSelection();
                    if (wasBold && sel && !sel.isCollapsed) {
                      // It was bold before, we tried to unbold it.
                      // Let's strip inline font-weight: bold from parent just in case
                      let node = sel.focusNode;
                      if (node?.nodeType === 3) node = node.parentNode;
                      if (node instanceof HTMLElement && (node.style.fontWeight === 'bold' || node.style.fontWeight === '700')) {
                        node.style.fontWeight = 'normal';
                      }
                      // Also check the closest span
                      if (node instanceof HTMLElement) {
                        const span = typeof node.closest === "function" ? node.closest('span') : null;
                        if (span && (span.style.fontWeight === 'bold' || span.style.fontWeight === '700')) {
                           span.style.fontWeight = 'normal';
                        }
                      }
                    }
                  }}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-200 text-slate-700 transition-colors"
                  title={t("common.boldShortcut")}
                >
                  <Bold size={13} />
                </button>
                <button
                  onMouseDown={(e) => { e.preventDefault(); executeCommand('italic', ''); }}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-200 text-slate-700 transition-colors"
                  title={t("common.italicShortcut")}
                >
                  <Italic size={13} />
                </button>
                <button
                  onMouseDown={(e) => { e.preventDefault(); executeCommand('underline', ''); }}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-200 text-slate-700 transition-colors"
                  title={t("common.underlineShortcut")}
                >
                  <Underline size={13} />
                </button>
                <button
                  onMouseDown={(e) => { e.preventDefault(); executeCommand('strikeThrough', ''); }}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-200 text-slate-700 transition-colors"
                  title={t("common.strikethrough")}
                >
                  <Strikethrough size={13} />
                </button>
                <div className="w-px h-4 bg-slate-300 mx-1" />
                <button
                  onMouseDown={(e) => { e.preventDefault(); executeCommand('subscript', ''); }}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-200 text-slate-700 transition-colors"
                  title={t("common.subscript")}
                >
                  <Subscript size={13} />
                </button>
                <button
                  onMouseDown={(e) => { e.preventDefault(); executeCommand('superscript', ''); }}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-200 text-slate-700 transition-colors"
                  title={t("common.superscript")}
                >
                  <Superscript size={13} />
                </button>
              </div>

              <div className="h-5 w-px bg-slate-200 shrink-0" />

              {/* Text & Highlight Colors */}
              <div className="flex items-center bg-slate-50 border border-slate-200 rounded-md p-0.5 shrink-0 gap-1 h-8 px-2">
                <div className="flex items-center gap-1.5" title={t("common.fontColor")}>
                  <span className="text-[10px] font-black text-slate-700 uppercase">A</span>
                  <input
                    type="color"
                    onMouseDown={(e) => {
                      const sel = window.getSelection();
                      if (sel && sel.rangeCount > 0) setSavedRange(sel.getRangeAt(0));
                    }}
                    onChange={(e) => {
                      if (savedRange) {
                        const sel = window.getSelection();
                        sel?.removeAllRanges();
                        sel?.addRange(savedRange);
                      }
                      
                      // Ensure the editor gets focus back before applying color
                      document.execCommand('styleWithCSS', false, 'true');
                      executeCommand('foreColor', e.target.value, savedRange);

                    }}
                    defaultValue="#1e293b"
                    className="w-4 h-4 rounded cursor-pointer border-0 p-0 overflow-hidden outline-none"
                  />
                </div>
                <div className="w-px h-4 bg-slate-300 mx-1" />
                <div className="flex items-center gap-1.5" title={t("common.textHighlight")}>
                  <Highlighter size={12} className="text-slate-500" />
                  <input
                    type="color"
                    onMouseDown={(e) => {
                      const sel = window.getSelection();
                      if (sel && sel.rangeCount > 0) setSavedRange(sel.getRangeAt(0));
                    }}
                    onChange={(e) => {
                      if (savedRange) {
                        const sel = window.getSelection();
                        sel?.removeAllRanges();
                        sel?.addRange(savedRange);
                      }
                      
                      document.execCommand('styleWithCSS', false, 'true');
                      executeCommand('hiliteColor', e.target.value, savedRange);

                    }}
                    defaultValue="#ffff00"
                    className="w-4 h-4 rounded cursor-pointer border-0 p-0 overflow-hidden outline-none"
                  />
                </div>
              </div>

              <div className="h-5 w-px bg-slate-200 shrink-0" />

              {/* Alignment */}
              <div className="flex items-center bg-slate-50 border border-slate-200 rounded-md p-0.5 shrink-0">
                <button
                  onMouseDown={(e) => { e.preventDefault(); handleAlignSelection('Left'); }}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-200 text-slate-700 transition-colors"
                  title={t("common.alignLeft")}
                >
                  <AlignLeft size={13} />
                </button>
                <button
                  onMouseDown={(e) => { e.preventDefault(); handleAlignSelection('Center'); }}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-200 text-slate-700 transition-colors"
                  title={t("common.alignCenter")}
                >
                  <AlignCenter size={13} />
                </button>
                <button
                  onMouseDown={(e) => { e.preventDefault(); handleAlignSelection('Right'); }}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-200 text-slate-700 transition-colors"
                  title={t("common.alignRight")}
                >
                  <AlignRight size={13} />
                </button>
                <button
                  onMouseDown={(e) => { e.preventDefault(); handleAlignSelection('Full'); }}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-200 text-slate-700 transition-colors"
                  title={t("common.justify")}
                >
                  <AlignJustify size={13} />
                </button>
                <div className="w-px h-4 bg-slate-300 mx-1" />
                <div className="flex items-center bg-slate-200/50 rounded p-0.5 space-x-0.5 transition-all">
                  {!showAlignAllMenu ? (
                    <button
                      onMouseDown={(e) => { e.preventDefault(); setShowAlignAllMenu(true); }}
                      className="w-auto px-2 h-7 flex items-center justify-center rounded hover:bg-white hover:shadow-sm text-slate-700 transition-colors space-x-1"
                      title={t("common.alignAllDocument")}
                    >
                      <span className="text-[10px] font-bold">TOUT</span>
                      <ChevronDown size={11} className="ml-0.5" />
                    </button>
                  ) : (
                    <>
                      <span className="text-[9px] font-bold text-slate-500 px-1">TOUT:</span>
                      <button onMouseDown={(e) => { e.preventDefault(); handleAlignAll('left'); }} className="w-7 h-7 flex items-center justify-center rounded hover:bg-white hover:shadow-sm text-slate-700" title={t("common.alignLeft")}><AlignLeft size={12} /></button>
                      <button onMouseDown={(e) => { e.preventDefault(); handleAlignAll('center'); }} className="w-7 h-7 flex items-center justify-center rounded hover:bg-white hover:shadow-sm text-slate-700" title={t("common.alignCenter")}><AlignCenter size={12} /></button>
                      <button onMouseDown={(e) => { e.preventDefault(); handleAlignAll('right'); }} className="w-7 h-7 flex items-center justify-center rounded hover:bg-white hover:shadow-sm text-slate-700" title={t("common.alignRight")}><AlignRight size={12} /></button>
                      <button onMouseDown={(e) => { e.preventDefault(); handleAlignAll('justify'); }} className="w-7 h-7 flex items-center justify-center rounded hover:bg-white hover:shadow-sm text-slate-700" title={t("common.justify")}><AlignJustify size={12} /></button>
                      <div className="w-px h-3 bg-slate-300 mx-1" />
                      <button onMouseDown={(e) => { e.preventDefault(); setShowAlignAllMenu(false); }} className="w-6 h-7 flex items-center justify-center rounded hover:bg-red-50 hover:text-red-600 text-slate-400" title={t("common.close")}><X size={12} /></button>
                    </>
                  )}
                </div>
              </div>

              <div className="h-5 w-px bg-slate-200 shrink-0" />

              {/* Lists and Indent */}
              <div className="flex items-center bg-slate-50 border border-slate-200 rounded-md p-0.5 shrink-0">
                <button
                  onMouseDown={(e) => { e.preventDefault(); executeCommand('insertUnorderedList', ''); }}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-200 text-slate-700 transition-colors"
                  title={t("common.bulletedList")}
                >
                  <List size={13} />
                </button>
                <button
                  onMouseDown={(e) => { e.preventDefault(); executeCommand('insertOrderedList', ''); }}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-200 text-slate-700 transition-colors"
                  title={t("common.numberedList")}
                >
                  <ListOrdered size={13} />
                </button>
                <div className="w-px h-4 bg-slate-300 mx-1" />
                <button
                  onMouseDown={(e) => { e.preventDefault(); executeCommand('outdent', ''); }}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-200 text-slate-700 transition-colors"
                  title={t("common.decreaseIndent")}
                >
                  <Outdent size={13} />
                </button>
                <button
                  onMouseDown={(e) => { e.preventDefault(); executeCommand('indent', ''); }}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-200 text-slate-700 transition-colors"
                  title={t("common.increaseIndent")}
                >
                  <Indent size={13} />
                </button>
              </div>

              <div className="h-5 w-px bg-slate-200 shrink-0" />

              {/* Link and Horizontal rule */}
              <div className="flex items-center bg-slate-50 border border-slate-200 rounded-md p-0.5 shrink-0">
                <button
                  onMouseDown={(e) => {
                    e.preventDefault();
                    const selection = window.getSelection();
                    if (selection && selection.rangeCount > 0) {
                      setLinkSelection(selection.getRangeAt(0));
                      let existingLink = "";
                      let node = selection.focusNode;
                      while (node && node.nodeName !== 'A' && node.nodeName !== 'DIV') {
                         node = node.parentNode as Node;
                      }
                      if (node && node.nodeName === 'A') {
                         existingLink = (node as HTMLAnchorElement).href;
                      }
                      setLinkUrl(existingLink);
                      setShowLinkPrompt(true);
                    }
                  }}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-200 text-slate-700 transition-colors"
                  title={t("common.insertLink")}
                >
                  <Link size={13} />
                </button>
                <button
                  onMouseDown={(e) => { e.preventDefault(); executeCommand('unlink', ''); }}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-200 text-slate-700 transition-colors"
                  title={t("common.removeLink")}
                >
                  <Unlink size={13} />
                </button>
                <button
                  onMouseDown={(e) => { e.preventDefault(); executeCommand('insertHorizontalRule', ''); }}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-200 text-slate-700 transition-colors"
                  title={t("common.horizontalSeparatorLine")}
                >
                  <Minus size={13} />
                </button>
              </div>

              <div className="h-5 w-px bg-slate-200 shrink-0" />

              {/* Format Cleaner */}
              <div className="flex items-center bg-slate-50 border border-slate-200 rounded-md p-0.5 shrink-0">
                <button
                  onMouseDown={(e) => { e.preventDefault(); executeCommand('removeFormat', ''); }}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-red-50 hover:text-red-600 text-slate-500 transition-colors"
                  title={t("common.clearAllFormatting")}
                >
                  <Eraser size={13} />
                </button>
              </div>

              <div className="h-5 w-px bg-slate-200 shrink-0" />

              {/* Symboles */}
              <div className="flex items-center bg-slate-50 border border-slate-200 rounded-md p-0.5 shrink-0">
                <button
                  onMouseDown={(e) => { e.preventDefault(); window.dispatchEvent(new CustomEvent("voice-punctuation")); }}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-blue-50 text-slate-700 hover:text-blue-600 transition-colors"
                  title={t("common.symbolsAndPunctuation")}
                >
                  <Sigma size={13} />
                </button>
              </div>

              <div className="h-5 w-px bg-slate-200 shrink-0" />

              {/* Version History & Layout Settings */}
              <div className="flex items-center bg-slate-50 border border-slate-200 rounded-md p-0.5 shrink-0 space-x-1">
                <button
                  onClick={() => setShowHistoryModal(true)}
                  className="px-2 h-7 flex items-center justify-center rounded hover:bg-slate-200 text-slate-700 transition-colors text-xs font-semibold"
                  title={t("common.versionHistory")}
                >
                  <RotateCw size={13} className="mr-1" />
                  Historique
                </button>
                </div>

              <div className="h-5 w-px bg-slate-200 shrink-0" />

              <div className="flex items-center bg-slate-50 border border-slate-200 rounded-md p-0.5 shrink-0">
                <button
                  onClick={() => onToggleFullscreen && onToggleFullscreen()}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-200 text-slate-700 transition-colors"
                  title={isFullscreen ? "Quitter le mode plein écran" : "Mode plein écran"}
                >
                  {isFullscreen ? <Minimize2 size={13} /> : <Maximize size={13} />}
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => scrollBottomToolbar('right')}
              className="hidden sm:flex absolute right-1 z-40 h-8 w-6 items-center justify-center bg-white/95 hover:bg-slate-100 text-slate-600 rounded-md border border-slate-200 shadow-sm cursor-pointer transition-colors"
              title="Faire défiler la barre vers la droite"
            >
              <ChevronRight size={15} />
            </button>
          </div>
        );
      })()}

      {/* Custom Confirmation Modal for Deletion */}
      {pageToDelete !== null && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 animate-fade-in">
          <div className="bg-white rounded-xl shadow-2xl max-w-md w-full p-6 border border-slate-100 transform scale-100 transition-all">
            <div className="flex items-center space-x-3 text-red-600 mb-4">
              <div className="p-2 bg-red-50 rounded-full">
                <Trash2 size={24} />
              </div>
              <h3 className="text-lg font-bold text-slate-900">Confirmer la suppression</h3>
            </div>
            <p className="text-sm text-slate-600 mb-6 leading-relaxed">
              Êtes-vous sûr de vouloir supprimer la <strong>Page {pageToDelete + 1}</strong> ? Cette action est irréversible et supprimera tout le texte ainsi que les signatures associées à cette page.
            </p>
            <div className="flex justify-end space-x-3">
              <button
                type="button"
                onClick={() => setPageToDelete(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-sm font-bold transition-colors"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={confirmDeletePage}
                className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-sm font-bold transition-colors shadow-sm"
              >
                Supprimer la page
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Custom Alert Modal for Minimum Page Limit */}
      {showMinPageWarning && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 animate-fade-in">
          <div className="bg-white rounded-xl shadow-2xl max-w-md w-full p-6 border border-slate-100 transform scale-100 transition-all">
            <div className="flex items-center space-x-3 text-amber-500 mb-4">
              <div className="p-2 bg-amber-50 rounded-full">
                <X size={24} />
              </div>
              <h3 className="text-lg font-bold text-slate-900">Action impossible</h3>
            </div>
            <p className="text-sm text-slate-600 mb-6 leading-relaxed">
              Un document doit contenir au moins une page. Vous ne pouvez pas supprimer l'unique page de ce document.
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowMinPageWarning(false)}
                className="px-4 py-2 bg-slate-950 hover:bg-slate-900 text-white rounded-lg text-sm font-bold transition-colors shadow-sm"
              >
                D'accord
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Custom Print Assistance Modal for Iframe Environments */}
      {showPrintModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 animate-fade-in">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-6 md:p-8 border border-slate-100 transform scale-100 transition-all mx-4">
            <div className="flex items-start space-x-4 text-blue-600 mb-6">
              <div className="p-3 bg-blue-50 rounded-xl shrink-0">
                <Printer size={28} />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900">Assistant d'impression</h3>
                <p className="text-xs text-slate-500 mt-1">Options d'impression sécurisées</p>
              </div>
            </div>

            <div className="space-y-4 mb-8">
              <div className="p-4 bg-amber-50 border border-amber-100 rounded-xl text-amber-800 text-xs leading-relaxed flex items-start space-x-2.5">
                <span className="text-sm mt-0.5 shrink-0">⚠️</span>
                <span>
                  <strong>Restriction de l'aperçu :</strong> L'intégration de l'application dans le panneau d'aperçu de Google AI Studio restreint la fonction d'impression directe de votre navigateur pour des raisons de sécurité.
                </span>
              </div>

              <div className="border border-slate-100 rounded-xl p-4 space-y-3.5">
                <div className="flex items-start space-x-3">
                  <span className="flex items-center justify-center w-5 h-5 bg-blue-50 text-blue-600 rounded-full text-xs font-bold shrink-0 mt-0.5">1</span>
                  <div>
                    <h4 className="text-xs font-bold text-slate-900">Télécharger au format PDF (Recommandé)</h4>
                    <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                      Génère un fichier PDF officiel et haute fidélité avec vos styles et signatures. Vous pourrez l'imprimer directement depuis n'importe quel lecteur PDF ou navigateur.
                    </p>
                  </div>
                </div>

                <div className="h-px bg-slate-100 my-2"></div>

                <div className="flex items-start space-x-3">
                  <span className="flex items-center justify-center w-5 h-5 bg-emerald-50 text-emerald-600 rounded-full text-xs font-bold shrink-0 mt-0.5">2</span>
                  <div>
                    <h4 className="text-xs font-bold text-slate-900">Ouvrir dans un nouvel onglet</h4>
                    <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                      Ouvrez l'application en mode plein écran autonome (icône ↗ en haut à droite d'AI Studio). Le bouton d'impression directe de votre navigateur y fonctionnera de manière fluide !
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              
              <button
                type="button"
                onClick={() => {
                  setShowPrintModal(false);
                  handleExport('pdf');
                }}
                className="flex items-center justify-center space-x-2 px-4 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-colors shadow-sm"
              >
                <FileDown size={14} />
                <span>{t("common.downloadPdfRecommended")}</span>
              </button>

              
              <button
                type="button"
                onClick={() => {
                  setShowPrintModal(false);
                  window.print();
                }}
                className="flex items-center justify-center space-x-2 px-4 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-colors"
              >
                <Printer size={14} />
                <span>{t("common.tryPrintHere")}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowPrintModal(false)}
                className="sm:col-span-2 flex items-center justify-center px-4 py-2 text-xs font-medium text-slate-400 hover:text-slate-600 transition-colors mt-2"
              >
                Fermer l'assistant
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cover Selection Modal */}



      <React.Suspense fallback={null}>
        {showAiTableModal && (
          <AiTableModal
            onClose={() => setShowAiTableModal(false)}
            onSuccess={(tableData) => {
              const pageIdx = targetPageIdxForTable !== null ? targetPageIdxForTable : activePageIndexLocal;
              const defaultXPercent = (100 / 800) * 100;
              const defaultYPercent = (300 / 1122) * 100;
              const newId = `el_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
              
              // Ensure tableData has styles
              if (!tableData.styles) {
                tableData.styles = { themeColor: "#4f46e5", headerBg: "#f1f5f9", textColor: "#1e293b", borderColor: "#e2e8f0" };
              }

              const existingElements = doc.elements || [];
              const maxZ = existingElements.reduce((max, el) => Math.max(max, el.zIndex || 20), 20);
              const newZIndex = maxZ + 5;

              const newElement: DocumentElement = {
                id: newId,
                type: "table",
                content: JSON.stringify(tableData),
                x: defaultXPercent,
                y: defaultYPercent,
                width: 500,
                height: 300,
                zIndex: newZIndex,
                pageIndex: pageIdx,
              };

              const newElements = [...(doc.elements || []), newElement];
              if (onChangeDocument) {
                onChangeDocument({ ...doc, elements: newElements });
              }
              setSelectedElementIds([newId]);
            }}
          />
        )}

        {editingTableElementId && (
          <ManualTableEditorModal
            initialContent={(doc.elements || []).find(el => el.id === editingTableElementId)?.content || ""}
            onClose={() => setEditingTableElementId(null)}
            onSave={(newContent) => {
              const updatedElements = (doc.elements || []).map(el => {
                if (el.id === editingTableElementId) {
                  let height = el.height;
                  try {
                    const data = JSON.parse(newContent);
                    height = (data.rows.length + 1) * 36 + 25;
                  } catch (e) {}
                  return { ...el, content: newContent, height };
                }
                return el;
              });
              if (onChangeDocument) {
                onChangeDocument({ ...doc, elements: updatedElements });
              }
              setEditingTableElementId(null);
            }}
          />
        )}
      </React.Suspense>

      
      {showCoverModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 animate-fade-in">
          <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full p-6 md:p-8 border border-slate-100 transform scale-100 transition-all mx-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between mb-6">
              <div className="flex items-start space-x-4">
                <div className="p-3 bg-amber-50 text-amber-600 rounded-xl shrink-0">
                  <Sparkles size={24} />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900">Personnaliser la couverture</h3>
                  <p className="text-xs text-slate-500 mt-1">Personnalisez le texte et choisissez un modèle de page de garde.</p>
                </div>
              </div>
              <button 
                onClick={() => setShowCoverModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1.5 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Customization Fields */}
            {coverImage?.startsWith("data:") || coverImage?.startsWith("http") ? (
              <div className="mb-8 p-4 bg-amber-50/50 border border-amber-200/60 rounded-xl flex items-start space-x-3 text-amber-800 animate-fade-in">
                <div className="shrink-0 text-amber-500 mt-0.5">
                  <Sparkles size={18} className="animate-pulse" />
                </div>
                <div className="text-xs">
                  <p className="font-bold">Image de couverture personnalisée importée</p>
                  <p className="text-amber-700 mt-1 leading-relaxed">
                    Les champs de modification de texte (sous-titre, nom de l'entreprise, date, type de document) ne s'appliquent pas aux couvertures importées afin de préserver l'intégrité visuelle de votre propre image.
                  </p>
                </div>
              </div>
            ) : (
              <div className="mb-8 p-4 bg-slate-50 border border-slate-100 rounded-xl">
                <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-4">Textes de la couverture</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Sous-titre (En haut)</label>
                    <input
                      type="text"
                      value={coverSubtitle}
                      onChange={(e) => setCoverSubtitle(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition-all"
                      placeholder={t("common.projectDocumentPlaceholder")}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Nom de l'entreprise</label>
                    <input
                      type="text"
                      value={coverCompanyName}
                      onChange={(e) => setCoverCompanyName(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition-all"
                      placeholder={t("common.simplifyCreativePlaceholder")}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Date</label>
                    <input
                      type="text"
                      value={coverDate}
                      onChange={(e) => setCoverDate(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition-all"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Type de document</label>
                    <input
                      type="text"
                      value={coverDocType}
                      onChange={(e) => setCoverDocType(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition-all"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Presets Grid */}
            <div className="mb-8">
              <div className="flex items-center justify-between mb-4">
                <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">Modèles Premium (Prêts à l'emploi)</h4>
                
                <label className="flex items-center space-x-1.5 px-3 py-1.5 bg-blue-50 text-blue-600 hover:bg-blue-100 rounded-lg text-xs font-bold transition-colors cursor-pointer border border-blue-100 shadow-sm">
                  <Upload size={14} />
                  <span>{t("common.importImage")}</span>
                  <input 
                    type="file" 
                    accept="image/*" 
                    className="hidden" 
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        const reader = new FileReader();
                        reader.onload = async (event) => {
                          const base64 = event.target?.result as string;
                          const compressed = await compressImage(base64, 800, 0.75);
                          setCoverImage(compressed);
                        };
                        reader.readAsDataURL(file);
                      }
                    }} 
                  />
                </label>
              </div>
              
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                {/* Remove Cover Option */}
                <button
                  type="button"
                  onClick={() => {
                    setCoverImage("");
                  }}
                  className={`border border-dashed border-slate-200 hover:border-slate-400 rounded-xl p-3 flex flex-col items-center justify-center min-h-[120px] bg-slate-50/50 hover:bg-slate-50 transition-all group cursor-pointer ${!coverImage ? "ring-2 ring-blue-500" : ""}`}
                >
                  <Trash2 size={24} className="text-slate-400 group-hover:text-red-500 transition-colors mb-2" />
                  <span className="text-xs font-semibold text-slate-600 group-hover:text-red-600 transition-colors">Pas de couverture</span>
                </button>

                {ALL_COVER_PRESETS.map((preset) => {
                  const isSelected = coverImage === preset.imageUrl;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setCoverImage(preset.imageUrl);
                      }}
                      className={`relative border rounded-xl overflow-hidden text-left p-3 min-h-[120px] transition-all flex flex-col justify-between cursor-pointer ${
                        isSelected ? "border-blue-600 ring-2 ring-blue-500 shadow-md" : "border-slate-200 hover:border-slate-300 hover:shadow-sm"
                      }`}
                    >
                      {/* Miniature Preview Gradient Background */}
                      <div className={`absolute inset-0 bg-gradient-to-br ${preset.previewGradient} opacity-90 z-0`}></div>
                      
                      {/* Geometric decorations in mini card */}
                      <div className="absolute inset-0 z-0 overflow-hidden opacity-30">
                        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-16 h-16 rounded-full border border-slate-300"></div>
                      </div>

                      {/* Content Overlay */}
                      <div className="relative z-10 flex flex-col justify-between h-full w-full">
                        <span className={`text-[8px] tracking-[0.2em] font-bold ${(preset.class || "").includes("text-white") ? "text-white/60" : "text-slate-600/60"}`}>PROJET</span>
                        <div className="my-2">
                          <p className={`text-[10px] font-bold truncate leading-tight ${(preset.class || "").includes("text-white") ? "text-white" : "text-slate-800"}`}>
                            {doc.title || "Titre"}
                          </p>
                        </div>
                        <span className={`text-[8px] font-medium block truncate ${(preset.class || "").includes("text-white") ? "text-white/70" : "text-slate-700"}`}>
                          {preset.name}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* AI Generation Section */}
            <div className="border-t border-slate-100 pt-6">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between mb-4 gap-2">
                <div>
                  <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">Création Artistique Unique (IA)</h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">L'IA analyse le contenu pour composer un fond abstrait et moderne adapté.</p>
                </div>
                <span className="text-[10px] font-bold bg-amber-50 text-amber-700 px-2 py-1 rounded-full border border-amber-100 uppercase self-start sm:self-center tracking-wider shrink-0">Bêta</span>
              </div>

              <div className="p-4 bg-slate-50 rounded-xl border border-slate-100 mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start space-x-3">
                  <div className="p-2 bg-white rounded-lg border border-slate-200 shrink-0 text-slate-500">
                    <Sparkles size={16} />
                  </div>
                  <div>
                    <h5 className="text-xs font-semibold text-slate-800">Générer une couverture sur-mesure</h5>
                    <p className="text-[11px] text-slate-500 mt-0.5">Met à contribution l'algorithme d'art génératif de Simplify.</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await handleGenerateCover();
                    setShowCoverModal(false);
                  }}
                  disabled={isGeneratingCover}
                  className="flex items-center justify-center space-x-2 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white disabled:bg-slate-100 disabled:text-slate-400 rounded-xl text-xs font-bold transition-all shadow-sm cursor-pointer whitespace-nowrap"
                >
                  {isGeneratingCover ? (
                    <>
                      <Loader2 size={14} className="animate-spin" />
                      <span>{t("common.generating")}</span>
                    </>
                  ) : (
                    <>
                      <Sparkles size={14} className="text-amber-400" />
                      <span>{t("common.launchAi")}</span>
                    </>
                  )}
                </button>
              </div>

              {/* Advanced billing info help trigger */}
              <div className="border border-amber-100 bg-amber-50/50 rounded-xl p-4">
                <div className="flex items-start justify-between">
                  <div className="flex items-start space-x-3">
                    <span className="text-sm mt-0.5">💡</span>
                    <div>
                      <h5 className="text-xs font-bold text-amber-900">Blocage avec l'IA ou erreur [OR_BACR2_44] ?</h5>
                      <p className="text-[11px] text-amber-800 mt-1 leading-relaxed">
                        Si la génération d'images échoue en mentionnant vos quotas, cela est dû à la différence entre l'abonnement grand public et la facturation développeur.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowBillingHelp(!showBillingHelp)}
                    className="text-xs font-bold text-amber-700 hover:text-amber-900 underline shrink-0 ml-2"
                  >
                    {showBillingHelp ? "Masquer" : "En savoir plus"}
                  </button>
                </div>

                {showBillingHelp && (
                  <div className="mt-4 pt-3 border-t border-amber-200/50 text-[11px] text-amber-800/95 space-y-3 leading-relaxed animate-fade-in">
                    <div>
                      <strong className="text-amber-900">1. Pourquoi cet écart ?</strong>
                      <p className="mt-0.5">
                        Votre abonnement de 5,36 $US/mois sur Google Play est une souscription utilisateur (ex: Gemini Advanced). Elle ne s'applique pas aux clés API de développement de Google AI Studio, qui requièrent une facturation de type Pay-as-you-go.
                      </p>
                    </div>
                    <div>
                      <strong className="text-amber-900">2. Résoudre l'erreur [OR_BACR2_44] :</strong>
                      <ul className="list-disc pl-4 mt-1 space-y-1">
                        <li><strong>Éviter les cartes virtuelles :</strong> Google Cloud Billing rejette fréquemment les cartes prépayées ou virtuelles (Revolut, cartes de test temporaires) pour limiter la fraude. Utilisez une carte de débit/crédit physique d'une banque classique.</li>
                        <li><strong>Profil de paiement :</strong> Vérifiez sur <a href="https://pay.google.com" target="_blank" rel="noopener noreferrer" className="underline font-bold">pay.google.com</a> que vos coordonnées (nom, adresse, pays) correspondent exactement à votre moyen de paiement et qu'aucun blocage temporaire n'est actif.</li>
                        <li><strong>Aide Google Pay :</strong> Si le problème persiste, écrivez au support Google Pay en spécifiant le code d'erreur <code className="bg-amber-100 px-1">OR_BACR2_44</code> pour qu'ils lèvent manuellement la sécurité de votre compte.</li>
                      </ul>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-end items-center space-x-3 mt-8">
              <button
                type="button"
                onClick={() => setShowCoverModal(false)}
                className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => {
                  if (onChangeDocument) {
                    onChangeDocument({
                      ...doc,
                      coverSubtitle,
                      coverCompanyName,
                      coverDate,
                      type: coverDocType,
                      coverImage
                    });
                  }
                  setShowCoverModal(false);
                }}
                className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer shadow-sm"
              >
                Appliquer les modifications
              </button>
            </div>
          </div>
        </div>
      )}

      {showFlipbook && (
        <div className="fixed inset-0 z-[200] bg-white flex flex-col">
          <React.Suspense fallback={<div className="flex-1 flex items-center justify-center text-sm text-slate-500">Chargement du Flipbook...</div>}>
            <FlipbookViewer
              document={doc}
              onClose={() => setShowFlipbook(false)}
              onExportHTML={() => {}}
            />
          </React.Suspense>
        </div>
      )}

      {croppingElementId && (() => {
        const cropEl = (doc.elements || []).find(e => e.id === croppingElementId);
        if (!cropEl || cropEl.type !== "image") return null;
        return (
          <ImageCropModal
            imageUrl={cropEl.content}
            initialWidth={cropEl.width || 200}
            initialHeight={cropEl.height || 200}
            onClose={() => setCroppingElementId(null)}
            onApplyCrop={(croppedDataUrl, newW, newH) => {
              const updated = (doc.elements || []).map(item => {
                if (item.id === croppingElementId) {
                  return { ...item, content: croppedDataUrl, width: newW, height: newH };
                }
                return item;
              });
              if (onChangeDocument) {
                onChangeDocument({ ...doc, elements: updated });
              }
              setCroppingElementId(null);
            }}
          />
        );
      })()}

      {/* Toast Notification for Internal Link Navigation */}
      {activeLinkToast && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-[1200] bg-slate-900/95 text-white px-4 py-2 rounded-xl shadow-2xl border border-slate-700 flex items-center gap-2 text-xs font-bold animate-fade-in pointer-events-none">
          <Link size={13} className="text-blue-400" />
          <span>{activeLinkToast}</span>
        </div>
      )}

      {/* Link Editor Modal (for Canvas Elements & Rich Text Selection) */}
      {(linkModalElementId !== null || showLinkPrompt) && (() => {
        const targetEl = linkModalElementId
          ? (doc.elements || []).find(e => e.id === linkModalElementId) || null
          : null;
        return (
          <LinkEditorModal
            isOpen={true}
            onClose={() => {
              setLinkModalElementId(null);
              setShowLinkPrompt(false);
            }}
            doc={doc}
            totalPages={pages.length}
            element={targetEl}
            onTestLink={(pageIdx, yPercent) => {
              setLinkModalElementId(null);
              setShowLinkPrompt(false);
              navigateToInternalTarget(pageIdx, yPercent);
            }}
            onSaveLink={(linkData, clickableText) => {
              const updatedIds = ensureDocumentPageIds(doc, pages.length);
              const enrichedLinkData: DocumentLink | undefined = linkData
                ? {
                    ...linkData,
                    ...(linkData.linkType === 'internal' && linkData.targetPageIndex !== undefined
                      ? { targetPageId: updatedIds[linkData.targetPageIndex] }
                      : {})
                  }
                : undefined;

              const legacyHref = enrichedLinkData
                ? (enrichedLinkData.linkType === 'internal'
                    ? `#page-${(enrichedLinkData.targetPageIndex ?? 0) + 1}`
                    : (enrichedLinkData.url || ''))
                : undefined;

              if (targetEl) {
                const updatedElements = (doc.elements || []).map(item => {
                  if (item.id === targetEl.id) {
                    const nextText =
                      item.type === 'text' && clickableText && clickableText.trim().length > 0
                        ? clickableText.trim()
                        : item.content;
                    const next = {
                      ...item,
                      content: nextText,
                      linkData: enrichedLinkData,
                      link: legacyHref
                    };
                    if (!enrichedLinkData) {
                      delete next.linkData;
                      delete next.link;
                    }
                    return next;
                  }
                  return item;
                });

                if (onChangeDocument) {
                  onChangeDocument({
                    ...doc,
                    pageIds: updatedIds,
                    elements: updatedElements
                  });
                }
              } else if (linkSelection) {
                // Apply internal link to selected text in Word mode
                const sel = window.getSelection();
                if (sel) {
                  sel.removeAllRanges();
                  sel.addRange(linkSelection);
                  if (!linkData) {
                    document.execCommand('unlink', false, '');
                  } else if (linkData.linkType === 'internal') {
                    const pIdx = linkData.targetPageIndex ?? 0;
                    const yVal = linkData.targetY ?? 0;
                    const selectedText = (clickableText && clickableText.trim()) || linkSelection.toString() || `Page ${pIdx + 1}`;
                    const anchorHtml = `<a href="#page-${pIdx + 1}" data-internal-page="${pIdx}" data-internal-y="${yVal}" title="${linkData.label || selectedText}" style="color: #2563eb; text-decoration: underline; cursor: pointer;">${selectedText}</a>`;
                    document.execCommand('insertHTML', false, anchorHtml);
                  } else if (linkData.linkType === 'external' && linkData.url) {
                    const selectedText = (clickableText && clickableText.trim()) || linkSelection.toString() || linkData.url;
                    const anchorHtml = `<a href="${linkData.url}" target="_blank" rel="noopener noreferrer" title="${linkData.url}" style="color: #2563eb; text-decoration: underline; cursor: pointer;">${selectedText}</a>`;
                    document.execCommand('insertHTML', false, anchorHtml);
                  }
                }
              } else if (enrichedLinkData) {
                // Create a new clickable text element on the current page
                const labelText = (clickableText && clickableText.trim()) || enrichedLinkData.label || 'Voir le sommaire';
                const newLinkEl: DocumentElement = {
                  id: `el_link_${Date.now()}`,
                  type: 'text',
                  content: labelText,
                  textRuns: [
                    {
                      text: labelText,
                      fontFamily: 'Inter',
                      fontSize: 13,
                      fontWeight: 'bold',
                      fontStyle: 'normal',
                      textDecoration: 'underline',
                      color: '#2563eb'
                    }
                  ],
                  pageIndex: activePageIndexLocal,
                  x: 12,
                  y: 12,
                  width: Math.max(120, labelText.length * 8 + 20),
                  height: 26,
                  fontFamily: 'Inter',
                  fontSize: 13,
                  fontWeight: 'bold',
                  textDecoration: 'underline',
                  color: '#2563eb',
                  linkData: enrichedLinkData,
                  link: legacyHref,
                  zIndex: 60
                };
                if (onChangeDocument) {
                  onChangeDocument({
                    ...doc,
                    pageIds: updatedIds,
                    elements: [...(doc.elements || []), newLinkEl]
                  });
                }
                setSelectedElementIds([newLinkEl.id]);
              }
              setLinkModalElementId(null);
              setShowLinkPrompt(false);
            }}
          />
        );
      })()}

      {/* Bookmarks, Sommaire & Interactive Test Document Modal */}
      {showBookmarksModal && (
        <BookmarksAndTocModal
          isOpen={showBookmarksModal}
          onClose={() => setShowBookmarksModal(false)}
          doc={doc}
          totalPages={pages.length}
          activePageIndex={activePageIndexLocal}
          onNavigateToPage={(pageIdx, yPercent) => {
            navigateToInternalTarget(pageIdx, yPercent);
          }}
          onUpdateBookmarks={(bookmarks: DocumentBookmark[]) => {
            const updatedIds = ensureDocumentPageIds(doc, pages.length);
            const enriched = bookmarks.map(bm => ({
              ...bm,
              targetPageId: updatedIds[bm.pageIndex] || bm.targetPageId
            }));
            if (onChangeDocument) {
              onChangeDocument({
                ...doc,
                pageIds: updatedIds,
                bookmarks: enriched
              });
            }
          }}
          onGenerateInteractiveToc={(tocPageIndex: number) => {
            const updatedIds = ensureDocumentPageIds(doc, pages.length);
            const docWithIds = { ...doc, pageIds: updatedIds };
            const tocResult: any = generateInteractiveTocElements(docWithIds, tocPageIndex);
            const tocElements = Array.isArray(tocResult) ? tocResult : (tocResult.tocElements || []);
            // Keep existing elements on other pages, replace old TOC entries on tocPageIndex
            const filtered = (doc.elements || []).filter(
              el => !(el.pageIndex === tocPageIndex && el.isTocEntry)
            );
            const nextElements = [...filtered, ...tocElements];
            if (onChangeDocument) {
              onChangeDocument({
                ...doc,
                pageIds: updatedIds,
                elements: nextElements,
                styleSettings: {
                  ...doc.styleSettings,
                  isVisualMode: isExplicitVisualFrame
                }
              });
            }
            navigateToInternalTarget(tocPageIndex, 0);
          }}
          onLoadTestDocument={() => {
            const testDoc = createInteractiveTestLinkDocument();
            if (onChangeDocument) {
              onChangeDocument({
                ...testDoc,
                id: doc.id
              });
            }
            setActivePageIndexLocal(0);
          }}
        />
      )}

      {/* Multi-Level PDF Recognition Report & Reference Prototypes Modal */}
      {showPdfAnalysisModal && (
        <PdfRecognitionReportModal
          isOpen={showPdfAnalysisModal}
          onClose={() => setShowPdfAnalysisModal(false)}
          report={doc.pdfAnalysisReport || null}
          onLoadReferenceCv={async () => {
            const file = await generateReferenceCvPdfFile();
            const importedDoc = await importMultiplePdfsAsDocument([file], doc.id);
            if (onChangeDocument) {
              onChangeDocument(importedDoc);
            }
            setActivePageIndexLocal(0);
          }}
          onLoadReferenceLinksPdf={async () => {
            const file = await generateReferenceInternalLinksPdfFile();
            const importedDoc = await importMultiplePdfsAsDocument([file], doc.id);
            if (onChangeDocument) {
              onChangeDocument(importedDoc);
            }
            setActivePageIndexLocal(0);
          }}
        />
      )}

      {shareDownloadModal && (
        <ShareDownloadLinkModal
          isOpen={Boolean(shareDownloadModal)}
          onClose={() => setShareDownloadModal(null)}
          downloadUrl={shareDownloadModal.downloadUrl}
          filename={shareDownloadModal.filename}
          sizeBytes={shareDownloadModal.sizeBytes}
        />
      )}

    </div>
    </DndContext>
  );
}
