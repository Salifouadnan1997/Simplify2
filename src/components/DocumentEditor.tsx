import { ExportMenu, ExportFormat } from "./ExportMenu";
import { FlipbookViewer } from "./flipbook/FlipbookViewer";
import { compressImage } from "../utils";
import { DndContext, useDraggable, useSensor, useSensors, MouseSensor, TouchSensor, DragEndEvent, DragMoveEvent } from '@dnd-kit/core';

import JSZip from 'jszip';
import { saveAs } from 'file-saver';
import { Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType } from 'docx';

import React, { useRef, useState, useEffect } from "react";
import ContentEditable from "react-contenteditable";
import html2pdf from "html2pdf.js";
import { jsPDF } from "jspdf";
import html2canvas from "html2canvas";
import { safeHtml2Canvas, getSafeHtml2CanvasOptions, safeSavePdf, safeDownloadBlob } from "../utils/pdfSanitizer";
import { SmartDocument, DocumentSignature, DocumentElement, DocumentStyleSettings } from "../types";
import { DOCUMENT_THEMES, getAnimationClass, getDocumentInlineStyles, getDocumentInlineStylesCssString, getPagePadding, paginateHtml, getFontSizePixels, getLineHeightValue, getFontCssStack, cleanAndEnforceHtmlStyles, cleanPastedHtml, GLOBAL_DOCUMENT_TYPOGRAPHY_CSS } from "../utils";
import { playPageTurnSound } from "../utils/soundUtils";
import { Trash2, SpellCheck, Wand2, BookOpen, Loader2,
  Crop, FileDown, Download, Printer, X, Eye, PlusCircle, Sparkles, FileText, Move, Copy, Minus, Plus, Undo, Redo, Upload, RotateCw, ChevronLeft, ChevronRight, ChevronDown, Bold, Italic, Underline, AlignLeft, AlignCenter, AlignRight, List, ListOrdered, Eraser , Magnet, Maximize, Target, Strikethrough, AlignJustify, Indent, Outdent, Link, Unlink, Highlighter, Subscript, Superscript, Check, AlertCircle, Maximize2, Minimize2, Edit2, Mic, Play, Pause, Volume2, Square, Sigma, Image as ImageIcon, FileText as WordIcon, Sheet as ExcelIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { voiceService } from "../lib/voiceService";
import { showErrorToast } from "./ErrorToast";
import { ensureEditorFocus } from "../lib/voiceExecutor";
import CanvaProPanel from "./CanvaProPanel";
import CoverRenderer, { getCoverPageHtml } from "./CoverRenderer";
import { NEW_COVER_PRESETS } from "./coverThemes";
import { TABLE_TEMPLATES } from "./tableTemplates";
import AiTableModal from "./AiTableModal";
import ManualTableEditorModal from "./ManualTableEditorModal";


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
  validateTableCell
};
export type { CellValidationResult };

interface SmoothContentEditableProps {
  forceUpdateToken?: string;
  id?: string;
  html: string;
  onChange: (e: { target: { value: string; isPaste?: boolean } }) => void;
  onFocus?: () => void;
  onBlur?: () => void;
  className?: string;
  style?: React.CSSProperties;
}

const SmoothContentEditable = React.forwardRef<HTMLDivElement, SmoothContentEditableProps>(
  ({ id, html, onChange, onFocus, onBlur, className, style, forceUpdateToken }, outerRef) => {
    const internalRef = useRef<HTMLDivElement | null>(null);
    const divRef = (outerRef as React.RefObject<HTMLDivElement>) || internalRef;
    const isUserEditingRef = useRef<boolean>(false);

    const prevForceUpdateToken = useRef(forceUpdateToken);
    
    useEffect(() => {
      const el = divRef.current;
      if (!el) return;

      const isFocused = document.activeElement === el;
      const isForceUpdate = forceUpdateToken !== prevForceUpdateToken.current;
      prevForceUpdateToken.current = forceUpdateToken;

      // When a forced repagination/sync happens, reset the editing flag and sync innerHTML
      if (isForceUpdate) {
        isUserEditingRef.current = false;
        if (el.innerHTML !== html) {
          el.innerHTML = html;
        }
        return;
      }

      // Sync HTML from prop if element is NOT focused or user is NOT actively typing inside it
      if (!isFocused || !isUserEditingRef.current) {
        if (el.innerHTML !== html) {
          el.innerHTML = html;
        }
      }
    }, [html, forceUpdateToken]);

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
            tempDiv.innerHTML = cleanContent;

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
        contentEditable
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


export function renderElementsForPDF(elements: DocumentElement[] | undefined, pageIndex: number): string {
  if (!elements || !Array.isArray(elements)) return "";
  const pageElements = elements.filter((el) => Number(el.pageIndex !== undefined ? el.pageIndex : 0) === Number(pageIndex));
  if (pageElements.length === 0) return "";

  return pageElements
    .map((el) => {
      const rotation = el.rotation || 0;
      const bgStyle = el.backgroundColor 
        ? `background: ${el.backgroundColor}; background-color: ${el.backgroundColor};` 
        : "background: transparent; background-color: transparent;";
      const borderStyle = (el.borderWidth !== undefined && el.borderWidth > 0)
        ? `border: ${el.borderWidth}px solid ${el.borderColor || '#ef4444'};`
        : (el.borderColor ? `border: 1px solid ${el.borderColor};` : "");
      const borderRadiusStyle = el.borderRadius !== undefined 
        ? `border-radius: ${el.borderRadius}px;` 
        : ((el.borderWidth !== undefined && el.borderWidth > 0) ? `border-radius: 6px;` : "");
      const opacityVal = el.opacity !== undefined ? el.opacity / 100 : 1;
      const opacityStyle = `opacity: ${opacityVal};`;
      const zIndex = el.zIndex || 25;
      
      let contentHtml = "";
      if (el.type === "image" || (el.content && (el.content.startsWith('data:image') || el.content.startsWith('http') || el.content.startsWith('blob:')))) {
        contentHtml = `<img src="${el.content}" style="width: 100%; height: 100%; object-fit: contain; display: block; background: transparent;" />`;
      } else if (el.type === "shape" || (typeof el.content === 'string' && el.content.trim().startsWith('<svg'))) {
        const svgContent = (el.content || "").replace("<svg", '<svg preserveAspectRatio="none" style="width: 100%; height: 100%; font-family: inherit; background: transparent;"');
        contentHtml = `<div style="width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; background: transparent; font-family: '${el.fontFamily || 'Inter'}', system-ui, -apple-system, sans-serif;">${svgContent}</div>`;
      } else if (el.type === "table") {
        let tData: any;
        try {
          tData = typeof el.content === 'object' ? el.content : JSON.parse(el.content);
        } catch (e) {
          tData = { headers: ["A", "B", "C"], rows: [["", "", ""]], colWidths: [100, 100, 100] };
        }
        const styles = tData?.styles || { themeColor: "#4f46e5", headerBg: "#f1f5f9", textColor: "#1e293b", borderColor: "#e2e8f0" };
        const headers = Array.isArray(tData?.headers) ? tData.headers : [];
        const rows = Array.isArray(tData?.rows) ? tData.rows : [];

        const headersHtml = headers.map((hdr: string, cIdx: number) => {
          const colWidth = tData?.colWidths?.[cIdx] ? `width: ${tData.colWidths[cIdx]}px;` : "";
          return `<th style="border: 1px solid ${styles.borderColor || '#e2e8f0'}; background-color: ${styles.headerBg || '#f1f5f9'}; color: ${styles.textColor || '#1e293b'}; font-weight: bold; font-size: 11px; padding: 6px 8px; text-align: center; ${colWidth}">${hdr || ''}</th>`;
        }).join("");
        
        const rowsHtml = rows.map((row: string[], rIdx: number) => {
          const cellsHtml = (Array.isArray(row) ? row : []).map((cell: string, cIdx: number) => {
            let cellVal = cell || "";
            try {
              if (typeof evaluateTableCellDisplay === 'function') {
                cellVal = evaluateTableCellDisplay(cell, rIdx, cIdx, rows);
              }
            } catch (e) {}
            return `<td style="border: 1px solid ${styles.borderColor || '#e2e8f0'}; color: ${styles.textColor || '#1e293b'}; font-size: 11px; padding: 6px 8px; text-align: left; vertical-align: middle; background-color: #ffffff;">${cellVal || ""}</td>`;
          }).join("");
          return `<tr>${cellsHtml}</tr>`;
        }).join("");

        const tblBg = el.backgroundColor || 'transparent';
        contentHtml = `
          <div style="width: 100%; height: 100%; overflow: hidden; background: ${tblBg}; background-color: ${tblBg}; border-radius: 8px; border: 1px solid ${styles.borderColor || '#e2e8f0'}; box-sizing: border-box;">
            <table style="width: 100%; height: 100%; border-collapse: collapse; border: none; font-family: system-ui, -apple-system, sans-serif; background: transparent;">
              ${headers.length > 0 ? `
              <thead>
                <tr style="background-color: ${styles.headerBg || '#f1f5f9'};">${headersHtml}</tr>
              </thead>` : ''}
              <tbody>
                ${rowsHtml}
              </tbody>
            </table>
          </div>
        `;
      } else {
        // Text or rich element
        const isGradient = el.color?.startsWith("linear-gradient");
        const fontColorStyle = isGradient 
          ? `background: ${el.color}; -webkit-background-clip: text; -webkit-text-fill-color: transparent; background-image: ${el.color};` 
          : `color: ${el.color || '#1e293b'};`;
        
        const transformScaleX = (el.scaleX !== undefined && el.scaleX !== 1) ? `transform: scaleX(${el.scaleX}); transform-origin: left top; width: ${100 / el.scaleX}%;` : `width: 100%;`;
        const letterSpacingStyle = el.letterSpacing !== undefined ? `letter-spacing: ${el.letterSpacing}px;` : "";
        const lineHeightStyle = el.lineHeight !== undefined ? `line-height: ${el.lineHeight};` : "line-height: 1.5;";
        
        let safeContent = el.content || "";
        if (!safeContent.includes("<") || !safeContent.includes(">")) {
          safeContent = safeContent
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;");
        }

        contentHtml = `<div style="height: 100%; background: transparent; font-family: '${el.fontFamily || 'Inter'}', system-ui, -apple-system, sans-serif; font-size: ${el.fontSize || 14}px; font-weight: ${el.fontWeight || 'normal'}; font-style: ${el.fontStyle || 'normal'}; text-decoration: ${el.textDecoration || 'none'}; text-align: ${el.textAlign || 'left'}; white-space: pre-wrap; word-break: break-word; overflow-wrap: break-word; overflow: hidden; padding: 6px 8px; box-sizing: border-box; ${transformScaleX} ${letterSpacingStyle} ${lineHeightStyle} ${fontColorStyle}">${safeContent}</div>`;
      }

      const linkWrapOpen = el.link ? `<a href="${el.link}" target="_blank" style="text-decoration: none; color: inherit; display: block; width: 100%; height: 100%;">` : "";
      const linkWrapClose = el.link ? `</a>` : "";
      const pointerEvents = el.link ? 'auto' : 'none';
      const posX = el.x !== undefined ? el.x : 0;
      const posY = el.y !== undefined ? el.y : 0;
      const posW = el.width || 150;
      const posH = el.height || 80;

      return `<div class="canvas-element" style="position: absolute; left: ${posX}%; top: ${posY}%; width: ${posW}px; height: ${posH}px; z-index: ${zIndex}; transform: rotate(${rotation}deg); pointer-events: ${pointerEvents}; box-sizing: border-box; overflow: hidden; ${bgStyle} ${borderStyle} ${borderRadiusStyle} ${opacityStyle}">
        ${linkWrapOpen}${contentHtml}${linkWrapClose}
      </div>`;
    })
    .join("");
}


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
}


// --- DND-KIT WRAPPERS ---
function DraggableElementNode({ el, zoom, isSelected, isExporting, isPreviewMode, editorMode, children }: any) {
  const { t } = useTranslation();
  const { attributes, listeners, setNodeRef, transform } = useDraggable({
    disabled: el.isLocked,
    id: `element-${el.id}`,
    data: { type: 'element', element: el }
  });

  const hasCustomBackground = !!el.backgroundColor;
  const hasCustomBorder = el.borderWidth !== undefined && el.borderWidth > 0;

  const style: React.CSSProperties = {
    position: 'absolute',
    left: `${el.x}%`,
    top: `${el.y}%`,
    width: `${el.width}px`,
    height: `${el.height}px`,
    zIndex: isSelected ? 50 : (el.zIndex || 20),
    transform: transform 
      ? `translate3d(${transform.x / zoom}px, ${transform.y / zoom}px, 0) rotate(${el.rotation || 0}deg)`
      : `rotate(${el.rotation || 0}deg)`,
    pointerEvents: (isExporting || isPreviewMode) ? (el.link ? 'auto' : 'none') : 'auto',
    touchAction: 'none',
    backgroundColor: undefined,
    background: el.backgroundColor || undefined,
    borderColor: el.borderColor || undefined,
    borderWidth: el.borderWidth !== undefined ? `${el.borderWidth}px` : undefined,
    borderStyle: el.borderWidth ? 'solid' : undefined,
    borderRadius: el.borderRadius !== undefined ? `${el.borderRadius}px` : (el.borderWidth ? '6px' : undefined),
    opacity: el.opacity !== undefined ? el.opacity / 100 : undefined,
  };

  const borderClasses = (isExporting || isPreviewMode)
    ? ""
    : isSelected
      ? "border-2 border-emerald-500 bg-emerald-500/5 shadow-lg shadow-emerald-500/10 z-30"
      : hasCustomBorder
        ? "hover:shadow-md z-20 cursor-default"
        : "border-2 border-dashed border-slate-300 hover:border-slate-500 z-20 cursor-default";

  return (
    <div
      ref={setNodeRef}
      id={`canvas-element-${el.id}`}
      className={`absolute group transition-shadow duration-200 ${borderClasses} ${el.link && (isExporting || isPreviewMode) ? 'cursor-pointer hover:opacity-90' : ''}`}
      style={style}
      onClick={(e) => {
        if ((isExporting || isPreviewMode) && el.link) {
          e.stopPropagation();
          window.open(el.link, '_blank');
        }
      }}
    >
      {children}

      {/* Defined Center Drag Handle & Zone (Déplacement uniquement depuis le centre) */}
      {!isExporting && !isPreviewMode && !el.isLocked && (
        <div
          {...(isExporting || isPreviewMode ? {} : listeners)}
          {...(isExporting || isPreviewMode ? {} : attributes)}
          id={`center-drag-zone-${el.id}`}
          className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-40 transition-all cursor-grab active:cursor-grabbing touch-none select-none flex items-center justify-center ${
            isSelected 
              ? "opacity-100 scale-100 pointer-events-auto" 
              : "opacity-30 group-hover:opacity-100 scale-90 group-hover:scale-100 pointer-events-auto"
          }`}
          style={{ touchAction: 'none' }}
          onClick={(e) => e.stopPropagation()}
          title={t("Zone du centre : Cliquer-glisser ici pour déplacer l'élément", "Zone du centre : Cliquer-glisser ici pour déplacer l'élément")}
        >
          <div className={`px-2.5 py-1 rounded-md text-[11px] font-bold shadow-md flex items-center space-x-1.5 transition-all border-2 backdrop-blur-sm ${
            isSelected
              ? "bg-emerald-600 text-white border-emerald-300 ring-2 ring-emerald-500/40 shadow-emerald-600/30"
              : "bg-slate-900/80 text-white border-slate-500 hover:bg-emerald-600 hover:border-emerald-300"
          }`}>
            <Move size={13} className="shrink-0 animate-pulse text-emerald-200" />
            <span className="whitespace-nowrap font-bold text-[10px] tracking-wide">Glisser au centre</span>
          </div>
        </div>
      )}

    </div>
  );
}

function DraggableSignatureNode({ sig, zoom, isSelected, isExporting, isPreviewMode, editorMode, children }: any) {
  const { t } = useTranslation();
  const { attributes, listeners, setNodeRef, transform } = useDraggable({
    id: `sig-${sig.id}`,
    data: { type: 'signature', signature: sig }
  });

  const style: React.CSSProperties = {
    position: 'absolute',
    left: `${sig.x}%`,
    top: `${sig.y}%`,
    width: `${sig.width}px`,
    height: `${sig.height}px`,
    zIndex: isSelected ? 50 : 20,
    transform: transform 
      ? `translate3d(${transform.x / zoom}px, ${transform.y / zoom}px, 0) rotate(${sig.rotation || 0}deg)`
      : `rotate(${sig.rotation || 0}deg)`,
    pointerEvents: (isExporting || isPreviewMode) ? 'none' : 'auto',
    touchAction: 'none',
  };

  return (
    <div
      ref={setNodeRef}
      id={`canvas-sig-${sig.id}`}
      className={`absolute group select-none transition-shadow duration-200 ${
        (isExporting || isPreviewMode) ? "" : `border-2 rounded-lg ${
          isSelected
            ? "border-blue-500 bg-blue-500/5 shadow-lg shadow-blue-500/10 ring-4 ring-blue-500/15 z-30"
            : "border-dashed border-slate-300 hover:border-slate-500 hover:bg-slate-50/5 z-20 cursor-default"
        }`
      }`}
      style={style}
    >
      {children}

      {/* Defined Center Drag Handle & Zone for Signatures */}
      {!isExporting && !isPreviewMode && (
        <div
          {...(isExporting || isPreviewMode ? {} : listeners)}
          {...(isExporting || isPreviewMode ? {} : attributes)}
          id={`center-drag-zone-sig-${sig.id}`}
          className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-40 transition-all cursor-grab active:cursor-grabbing touch-none select-none flex items-center justify-center ${
            isSelected 
              ? "opacity-100 scale-100 pointer-events-auto" 
              : "opacity-30 group-hover:opacity-100 scale-90 group-hover:scale-100 pointer-events-auto"
          }`}
          style={{ touchAction: 'none' }}
          onClick={(e) => e.stopPropagation()}
          title={t("Zone du centre : Cliquer-glisser ici pour déplacer la signature", "Zone du centre : Cliquer-glisser ici pour déplacer la signature")}
        >
          <div className={`px-2.5 py-1 rounded-md text-[11px] font-bold shadow-md flex items-center space-x-1.5 transition-all border-2 backdrop-blur-sm ${
            isSelected
              ? "bg-blue-600 text-white border-blue-300 ring-2 ring-blue-500/40 shadow-blue-600/30"
              : "bg-slate-900/80 text-white border-slate-500 hover:bg-blue-600 hover:border-blue-300"
          }`}>
            <Move size={13} className="shrink-0 animate-pulse text-blue-200" />
            <span className="whitespace-nowrap font-bold text-[10px] tracking-wide">Glisser au centre</span>
          </div>
        </div>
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
  t: (key: string, fallback: string) => string;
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
                  <div dangerouslySetInnerHTML={{ __html: html }} className="whitespace-normal break-words" style={{ wordBreak: 'break-word', whiteSpace: 'pre-wrap', fontFamily: 'Inter', fontSize: '14px' }} />
                </div>
                <div className="absolute inset-0 bg-blue-500/0 group-hover:bg-blue-500/10 transition-colors pointer-events-none" />
             </div>
          ))}
        </div>
        <div className="p-4 border-t flex justify-between bg-white rounded-b-xl">
           <button onClick={() => { onRepaginate(); onClose(); }} className="bg-slate-200 text-slate-700 hover:bg-slate-300 font-bold px-4 py-2 rounded-lg flex items-center space-x-2">
             <Sparkles size={16} /> <span>{t("Répartition automatique", "Répartition automatique")}</span>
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
  onSelectElements
}: DocumentEditorProps) {
    const handleAlignAll = (alignment) => {
    const newPages = pages.map(pageContent => {
      const tempDiv = document.createElement("div");
      tempDiv.innerHTML = pageContent;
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



  const [internalSelectedElementIds, setInternalSelectedElementIds] = useState<string[]>([]);
  const selectedElementIds = propSelectedElementIds !== undefined ? propSelectedElementIds : internalSelectedElementIds;
  const setSelectedElementIds = (ids: string[] | ((prev: string[]) => string[])) => {
    const nextIds = typeof ids === 'function' ? ids(selectedElementIds) : ids;
    if (onSelectElements) {
      onSelectElements(nextIds);
    }
    setInternalSelectedElementIds(nextIds);
  };
  const [editingCell, setEditingCell] = useState<{ elementId: string; rowIndex: number; colIndex: number } | null>(null);
  const [snapEnabled, setSnapEnabled] = useState(false);
  const snapLockRef = useRef<{ 
    rotLockTime: number, rotLockDeg: number, 
    moveLockTime: number, moveLockTimeX: number, moveLockTimeY: number, moveLockX: number, moveLockY: number 
  }>({ 
    rotLockTime: 0, rotLockDeg: -1, 
    moveLockTime: 0, moveLockTimeX: 0, moveLockTimeY: 0, moveLockX: -1, moveLockY: -1 
  });
  const [guides, setGuides] = useState<{v: boolean, h: boolean, edges: string[]}>({v: false, h: false, edges: []});
  const [isDraggingElement, setIsDraggingElement] = useState(false);
  const [elementDragOffset, setElementDragOffset] = useState({ x: 0, y: 0 });
  const [draggedElementId, setDraggedElementId] = useState<string | null>(null);
    const handleDragMove = (event: DragMoveEvent) => {
    if (!snapEnabled) {
       setGuides({v: false, h: false, edges: []});
       return;
    }
    const { active, delta } = event;
    const pageWidth = 800;
    const pageHeight = 1122;
    
    let x = 0, y = 0, width = 0, height = 0;
    
    if (active.data.current?.type === 'element') {
      const el = active.data.current.element;
      x = el.x; y = el.y; width = el.width || 0; height = el.height || 0;
    } else if (active.data.current?.type === 'signature') {
      const sig = active.data.current.signature;
      x = sig.x; y = sig.y; width = sig.width || 0; height = sig.height || 0;
    } else {
      return;
    }

    const deltaXPercent = ((delta.x / zoom) / pageWidth) * 100;
    const deltaYPercent = ((delta.y / zoom) / pageHeight) * 100;
    
    const newX = x + deltaXPercent;
    const newY = y + deltaYPercent;
    
    const xPx = newX * (pageWidth / 100);
    const yPx = newY * (pageHeight / 100);
    
    const centerX = xPx + width / 2;
    const centerY = yPx + height / 2;
    
    const isCenterV = Math.abs(centerX - pageWidth / 2) < 15;
    const isCenterH = Math.abs(centerY - pageHeight / 2) < 15;
    
    const edges = [];
    if (Math.abs(xPx - 64) < 15) edges.push('left');
    if (Math.abs(xPx + width - (pageWidth - 64)) < 15) edges.push('right');
    if (Math.abs(yPx - 64) < 15) edges.push('top');
    if (Math.abs(yPx + height - (pageHeight - 64)) < 15) edges.push('bottom');

    setGuides(prev => {
      const edgesStr = edges.join(',');
      const prevEdgesStr = prev.edges.join(',');
      
      if (prev.v === isCenterV && prev.h === isCenterH && edgesStr === prevEdgesStr) {
         return prev;
      }
      
      if ((isCenterV && !prev.v) || (isCenterH && !prev.h) || (edges.length > prev.edges.length)) {
        if (navigator.vibrate) navigator.vibrate(20);
      }
      
      return { v: isCenterV, h: isCenterH, edges };
    });
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setGuides({v: false, h: false, edges: []});
    const { active, delta } = event;
    if (!delta.x && !delta.y) return;

    if (active.data.current?.type === 'element') {
      const el = active.data.current.element;
      const pageWidth = 800;
      const pageHeight = 1122;
      
      const deltaXPercent = ((delta.x / zoom) / pageWidth) * 100;
      const deltaYPercent = ((delta.y / zoom) / pageHeight) * 100;
      
      const isSelectedGroup = selectedElementIds.includes(el.id);
      const targets = isSelectedGroup ? selectedElementIds : [el.id];
      
      const updated = (doc.elements || []).map(e => {
         if (targets.includes(e.id)) {
            let targetXpx = (e.x / 100) * pageWidth + (delta.x / zoom);
            let targetYpx = (e.y / 100) * pageHeight + (delta.y / zoom);
            
            if (snapEnabled) {
              const snapThreshold = 15;
              const width = e.width || 0;
              const height = e.height || 0;
              
              const centerX = targetXpx + width / 2;
              const centerY = targetYpx + height / 2;
              
              if (Math.abs(centerX - pageWidth / 2) < snapThreshold) {
                 targetXpx = pageWidth / 2 - width / 2;
              } else if (Math.abs(targetXpx - 64) < snapThreshold) {
                 targetXpx = 64;
              } else if (Math.abs(targetXpx + width - (pageWidth - 64)) < snapThreshold) {
                 targetXpx = pageWidth - 64 - width;
              }
              
              if (Math.abs(centerY - pageHeight / 2) < snapThreshold) {
                 targetYpx = pageHeight / 2 - height / 2;
              } else if (Math.abs(targetYpx - 64) < snapThreshold) {
                 targetYpx = 64;
              } else if (Math.abs(targetYpx + height - (pageHeight - 64)) < snapThreshold) {
                 targetYpx = pageHeight - 64 - height;
              }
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
      if (onChangeDocument) onChangeDocument({ ...doc, elements: updated });
    }
    else if (active.data.current?.type === 'signature') {
      const sig = active.data.current.signature;
      const pageWidth = 800;
      const pageHeight = 1122;
      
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
    useSensor(MouseSensor, {
      activationConstraint: {
        distance: 10, // Increased to 10px to prevent standard mouse clicks from being intercepted as drag sequences
      },
    }),
    useSensor(TouchSensor, {
      activationConstraint: {
        delay: 50,
        tolerance: 5,
      },
    })
  );

  const [zoom, setZoom] = useState(1);

  



useEffect(() => {
    const wrapper = document.getElementById("document-wrapper");
    if (!wrapper) return;
    const handleWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        setZoom(z => {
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
  const abortExportRef = useRef(false);
  const [exportProgress, setExportProgress] = useState<string | null>(null);
  const [isPreviewMode, setIsPreviewMode] = useState(false);
  const [isDraftMode, setIsDraftMode] = useState(false);
  const [isGeneratingCover, setIsGeneratingCover] = useState(false);
  const [showFlipbook, setShowFlipbook] = useState(false);
  const [activePageIndexLocal, setActivePageIndexLocal] = useState<number>(0);
  
  useEffect(() => {
    setTimeout(() => {
      const pageEl = document.getElementById(`document-page-container-${activePageIndexLocal}`);
      if (pageEl) {
         const container = document.querySelector('.document-scroll-container');
         if (container) {
            const pageRect = pageEl.getBoundingClientRect();
            const containerRect = container.getBoundingClientRect();
            if (pageRect.bottom > containerRect.bottom || pageRect.top < containerRect.top) {
               pageEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            }
         }
      }
    }, 100);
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

  // Local state for cover page text to prevent rapid database writes and lost focus
  const [coverSubtitle, setCoverSubtitle] = useState("");
  const [coverCompanyName, setCoverCompanyName] = useState("");
  const [coverDate, setCoverDate] = useState("");
  const [coverDocType, setCoverDocType] = useState("");
  const [coverImage, setCoverImage] = useState("");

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

  // Automatically convert any doc.coverImage property into Page 0 of the document pages
  useEffect(() => {
    if (doc && doc.coverImage && doc.coverImage.trim() !== "") {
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
          const docContent = docRef.current?.content || "[]";
          const parsed = JSON.parse(docContent);
          let pgs = [];
          if (Array.isArray(parsed) && parsed.length > 0) {
              pgs = parsed.map((p: any) => typeof p === "string" ? p : (p ? JSON.stringify(p) : ""));
          } else {
              pgs = [docContent];
          }
          const textToRead = pgs.join("\n\n");
          if (textToRead.trim()) {
              voiceService.speak(textToRead);
          }
      } catch (e) {
          const textToRead = docRef.current?.content || "";
          voiceService.speak(textToRead);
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
      const pageContainer = document.getElementById(`document-page-wrapper-${pageIndex}`);
      if (pageContainer) {
          const sel = window.getSelection();
          const range = document.createRange();
          range.setStart(pageContainer, 0);
          range.collapse(true);
          sel?.removeAllRanges();
          sel?.addRange(range);
          if (typeof lastSpokenRangeRef !== 'undefined' && lastSpokenRangeRef) {
              lastSpokenRangeRef.current = range.cloneRange();
          }
      }

      
      if (pageContainer) {
          const textToRead = pageContainer.innerText || pageContainer.textContent || "";
          if (textToRead.trim()) {
              voiceService.speak(textToRead);
              return;
          }
      }
        
      try {
          const docContent = docRef.current?.content || "[]";
          const parsed = JSON.parse(docContent);
          const pgs = Array.isArray(parsed) && parsed.length > 0 ? parsed.map((p: any) => typeof p === "string" ? p : (p ? JSON.stringify(p) : "")) : [docContent];
          if (pgs[pageIndex]) {
              voiceService.speak(pgs[pageIndex]);
          }
      } catch (e) {
          voiceService.speak(docRef.current?.content || "");
      }
  };



  const handleToggleVoice = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    ensureEditorFocus(activePageIndexLocal);
    await voiceService.toggle();
  };

  const [isEditingText, setIsEditingText] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [isDesignSidebarOpen, setIsDesignSidebarOpen] = useState(typeof window !== "undefined" ? window.innerWidth > 768 : true);
  const [isPageSorterOpen, setIsPageSorterOpen] = useState(false);
  const [colorTarget, setColorTarget] = useState<"text" | "bg" | "border">("text");
  const [isToolbarHidden, setIsToolbarHidden] = useState<boolean>(false);
  const [toolbarOffset, setToolbarOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDraggingToolbar, setIsDraggingToolbar] = useState<boolean>(false);
  const [showLinkPrompt, setShowLinkPrompt] = useState(false);
  const [showAlignAllMenu, setShowAlignAllMenu] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkSelection, setLinkSelection] = useState<Range | null>(null);
  const [savedRange, setSavedRange] = useState<Range | null>(null);

  useEffect(() => {
    if (selectedElementIds.length > 0) {
      setIsToolbarHidden(false);
    }
  }, [selectedElementIds]);

  const toolbarDragStartPos = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const toolbarDragStartOffset = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  // Undo/Redo history tracking
  interface HistoryState {
    pages: string[];
    signatures: DocumentSignature[];
    elements: DocumentElement[];
  }
  const [history, setHistory] = useState<HistoryState[]>([]);
  const [historyPointer, setHistoryPointer] = useState<number>(-1);
  const prevDocIdRef = useRef<string | null>(null);

  const lastKnownContentRef = useRef<string>("");
  const lastKnownSignaturesRef = useRef<string>("");
  const restoringStateRef = useRef<{ content: string; signatures: string } | null>(null);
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

  useEffect(() => {
    setIsToolbarHidden(false);
    setToolbarOffset({ x: 0, y: 0 });
    if (selectedElementIds.length === 1) {
      const selectedId = selectedElementIds[0];
      const el = (doc.elements || []).find(e => e.id === selectedId);
      if (el && el.type === "text") {
        setTimeout(() => {
          const ta = document.getElementById(`textarea-el-${selectedId}`) as HTMLTextAreaElement | null;
          if (ta) {
            ta.focus();
            const len = ta.value.length;
            ta.setSelectionRange(len, len);
          }
        }, 80);
      }
    }
  }, [selectedElementIds]);

  const handleUndo = () => {
    if (historyPointer > 0) {
      const prevPointer = historyPointer - 1;
      const prevState = history[prevPointer];
      if (!prevState) return;

      const contentStr = JSON.stringify(prevState.pages);
      const sigsStr = JSON.stringify(prevState.signatures);
      const elementsStr = JSON.stringify(prevState.elements || []);
      restoringStateRef.current = { content: contentStr, signatures: sigsStr, elements: elementsStr } as any;
      setHistoryPointer(prevPointer);
      
      if (onChangeDocument) {
        onChangeDocument({ ...doc, content: contentStr, signatures: prevState.signatures, elements: prevState.elements || [] });
      } else {
        if (onUpdateContentAndSignatures) {
          onUpdateContentAndSignatures(contentStr, prevState.signatures);
        } else {
          onChangeContent(contentStr);
          onUpdateSignatures(prevState.signatures);
        }
      }
    }
  };

  const handleRedo = () => {
    if (historyPointer < history.length - 1) {
      const nextPointer = historyPointer + 1;
      const nextState = history[nextPointer];
      if (!nextState) return;

      const contentStr = JSON.stringify(nextState.pages);
      const sigsStr = JSON.stringify(nextState.signatures);
      const elementsStr = JSON.stringify(nextState.elements || []);
      restoringStateRef.current = { content: contentStr, signatures: sigsStr, elements: elementsStr } as any;
      setHistoryPointer(nextPointer);
      
      if (onChangeDocument) {
        onChangeDocument({ ...doc, content: contentStr, signatures: nextState.signatures, elements: nextState.elements || [] });
      } else {
        if (onUpdateContentAndSignatures) {
          onUpdateContentAndSignatures(contentStr, nextState.signatures);
        } else {
          onChangeContent(contentStr);
          onUpdateSignatures(nextState.signatures);
        }
      }
    }
  };

  // Keyboard Shortcuts (Ctrl+Z / Ctrl+Y)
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
      } else if (e.key === "Delete" || e.key === "Backspace") {
        if (selectedElementIds.length > 0 && editorMode === "move") {
           e.preventDefault();
           const updated = (doc.elements || []).filter(el => el.id !== selectedElementIds[0]);
           if (onChangeDocument) {
             onChangeDocument({ ...doc, elements: updated });
           }
           setSelectedElementIds([]);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [historyPointer, history, editorMode, selectedElementIds, doc]);

  const handleToolbarPointerDown = (e: React.PointerEvent<any>) => {
    if (e.button !== 0) return; // Left click only
    e.stopPropagation();
    
    setIsDraggingToolbar(true);
    toolbarDragStartPos.current = { x: e.clientX, y: e.clientY };
    toolbarDragStartOffset.current = { ...toolbarOffset };
    
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleToolbarPointerMove = (e: React.PointerEvent<any>) => {
    if (!isDraggingToolbar) return;
    e.stopPropagation();
    
    const deltaX = e.clientX - toolbarDragStartPos.current.x;
    const deltaY = e.clientY - toolbarDragStartPos.current.y;
    
    setToolbarOffset({
      x: toolbarDragStartOffset.current.x + deltaX,
      y: toolbarDragStartOffset.current.y + deltaY
    });
  };

  const handleToolbarPointerUp = (e: React.PointerEvent<any>) => {
    if (!isDraggingToolbar) return;
    e.stopPropagation();
    
    setIsDraggingToolbar(false);
    e.currentTarget.releasePointerCapture(e.pointerId);
  };

  const handleToolbarDoubleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    setToolbarOffset({ x: 0, y: 0 });
  };

  // Sync parent doc adjustments to the Undo/Redo history stack (debounced for text editing, fast for drag/discrete actions)
  useEffect(() => {
    if (!doc) return;
    
    const currentContent = doc.content || "[]";
    const currentSignaturesStr = JSON.stringify(doc.signatures || []);
    const currentElementsStr = JSON.stringify(doc.elements || []);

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
      const initialSigs = doc.signatures || [];
      const initialElements = doc.elements || [];

      setHistory([{ pages: initialPages, signatures: initialSigs, elements: initialElements }]);
      setHistoryPointer(0);

      lastKnownContentRef.current = currentContent;
      lastKnownSignaturesRef.current = currentSignaturesStr;
      (lastKnownContentRef as any).elements = currentElementsStr;
      restoringStateRef.current = null;
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      return;
    }

    // 2. If we are currently restoring a history state (Undo/Redo)
    if (restoringStateRef.current) {
      const r = restoringStateRef.current as any;
      const matchesRestoring = r.content === currentContent &&
                               r.signatures === currentSignaturesStr &&
                               (r.elements === currentElementsStr || !r.elements);
      if (matchesRestoring) {
        lastKnownContentRef.current = currentContent;
        lastKnownSignaturesRef.current = currentSignaturesStr;
        (lastKnownContentRef as any).elements = currentElementsStr;
        restoringStateRef.current = null;
      }
      return;
    }

    // 3. Detect if content or signatures actually changed
    const contentChanged = lastKnownContentRef.current !== currentContent;
    const signaturesChanged = lastKnownSignaturesRef.current !== currentSignaturesStr;
    const elementsChanged = (lastKnownContentRef as any).elements !== currentElementsStr;

    if (contentChanged || signaturesChanged || elementsChanged) {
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
      const currentSigs = doc.signatures || [];
      const currentElements = doc.elements || [];

      // Clear any pending debounced history push
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }

      // If it's a typing change, debounce the push to history (e.g. 1000ms delay)
      // We debounce element dragging and signature dragging too!
      const isDiscreteAction = (contentChanged && currentPages.length !== (history[historyPointer]?.pages.length ?? 0));

      const pushState = () => {
        setHistory(prev => {
          const validHistory = prev.slice(0, historyPointer + 1);
          return [...validHistory, { pages: currentPages, signatures: currentSigs, elements: currentElements }];
        });
        setHistoryPointer(prev => prev + 1);
        lastKnownContentRef.current = currentContent;
        lastKnownSignaturesRef.current = currentSignaturesStr;
        (lastKnownContentRef as any).elements = currentElementsStr;
      };

      if (isDiscreteAction) {
        pushState();
      } else {
        debounceTimerRef.current = setTimeout(() => {
          pushState();
        }, 50);
      }
    }
  }, [doc, historyPointer, history]);

  // Canva Pro design additions

  // Auto-scale zoom to fit screen width on mobile devices
  useEffect(() => {
    const handleResize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      setIsMobileWidth(w < 640);
      
      const maxZoomY = (h - 220) / 1122; // Fit vertically
      const defaultZoom = Math.min(1, maxZoomY > 0 ? maxZoomY : 1);
      
      if (w < 850) {
        setZoom(w / 880);
      } else {
        setZoom(defaultZoom);
      }
    };
    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // Parse pages from doc.content JSON string array
  let pages: string[] = [];
  try {
    const parsed = JSON.parse(doc.content);
    if (Array.isArray(parsed) && parsed.length > 0) {
      pages = parsed.map(p => typeof p === "string" ? p : (p ? JSON.stringify(p) : ""));
    } else {
      pages = [doc.content || "<p><br/></p>"];
    }
  } catch (e) {
    pages = [doc.content || "<p><br/></p>"];
  }

  // Fallback to avoid empty page array
  if (pages.length === 0) {
    pages = ["<p><br/></p>"];
  }

  const handleContentChange = (newPages: string[], overrideStyle?: any) => {
    const contentStr = JSON.stringify(newPages);
    const latestDoc = docRef.current || doc;
    if (onChangeDocument) {
      onChangeDocument({ ...latestDoc, content: contentStr, ...(overrideStyle ? { styleSettings: overrideStyle } : {}) });
    } else if (onUpdateContentAndSignatures) {
      onUpdateContentAndSignatures(contentStr, doc.signatures);
    } else {
      onChangeContent(contentStr);
    }
  };

  
  const handleDownloadSingleElement = async (el: DocumentElement | DocumentSignature, docTitle: string = "Element", format: "png" | "jpg" = "png") => {
    if (!el) return;
    setExportProgress("Téléchargement élément...");
    setIsExporting(true);
    try {
      const isSig = 'image' in el && !('type' in el);
      const ext = format === 'jpg' ? 'jpg' : 'png';
      const mimeType = format === 'jpg' ? 'image/jpeg' : 'image/png';
      const fileName = `${docTitle}_${isSig ? 'signature' : (el as DocumentElement).type}_${el.id.slice(-6)}`;
      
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
        tempDiv.innerHTML = (docEl.content || '').replace('<svg', '<svg style="width: 100%; height: 100%;"');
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
          tempDiv.style.border = `1px solid ${styles.borderColor || '#e2e8f0'}`;
          
          const headersHtml = headers.map((hdr: string, cIdx: number) => {
            const colWidth = tData?.colWidths?.[cIdx] ? `width: ${tData.colWidths[cIdx]}px;` : '';
            return `<th style="border: 1px solid ${styles.borderColor || '#e2e8f0'}; background-color: ${styles.headerBg || '#f1f5f9'}; color: ${styles.textColor || '#1e293b'}; font-weight: bold; font-size: 12px; padding: 8px 10px; text-align: center; ${colWidth}">${hdr || ''}</th>`;
          }).join('');

          const rowsHtml = rows.map((row: string[], rIdx: number) => {
            const cellsHtml = (Array.isArray(row) ? row : []).map((cell: string, cIdx: number) => {
              let cellVal = cell || "";
              try {
                if (typeof evaluateTableCellDisplay === 'function') {
                  cellVal = evaluateTableCellDisplay(cell, rIdx, cIdx, rows);
                }
              } catch(e) {}
              return `<td style="border: 1px solid ${styles.borderColor || '#e2e8f0'}; color: ${styles.textColor || '#1e293b'}; font-size: 11px; padding: 8px 10px; text-align: left; background-color: #ffffff;">${cellVal || ''}</td>`;
            }).join('');
            return `<tr>${cellsHtml}</tr>`;
          }).join('');

          tempDiv.innerHTML = `
            <table style="width: 100%; border-collapse: collapse; font-family: system-ui, -apple-system, sans-serif;">
              ${headers.length > 0 ? `<thead><tr>${headersHtml}</tr></thead>` : ''}
              <tbody>${rowsHtml}</tbody>
            </table>
          `;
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
      tempDiv.style.backgroundColor = docEl.backgroundColor && docEl.backgroundColor !== 'transparent' ? docEl.backgroundColor : '#ffffff';
      tempDiv.style.borderRadius = `${docEl.borderRadius || 0}px`;
      tempDiv.style.border = docEl.borderWidth ? `${docEl.borderWidth}px solid ${docEl.borderColor || '#000000'}` : 'none';
      tempDiv.style.fontFamily = docEl.fontFamily || 'inherit';
      tempDiv.style.fontSize = `${docEl.fontSize || 16}px`;
      tempDiv.style.fontWeight = docEl.fontWeight || 'normal';
      tempDiv.style.fontStyle = docEl.fontStyle || 'normal';
      tempDiv.style.color = docEl.color || '#1e293b';
      tempDiv.style.textAlign = docEl.textAlign || 'left';
      tempDiv.innerHTML = docEl.content;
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

  const handleExport = async (format: ExportFormat, options?: any) => {
    setIsExporting(true);
    abortExportRef.current = false;
    
    try {
      const docTitle = doc.title || "Document";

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
        saveAs(content, `${docTitle}-Elements.zip`);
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
          temp.innerHTML = html;
          fullText += `--- Page ${idx + 1} ---\n`;
          fullText += (temp.textContent || temp.innerText || "").trim() + "\n\n";
        });
        const blob = new Blob([fullText], { type: "text/plain;charset=utf-8" });
        saveAs(blob, `${docTitle}.txt`);
        return;
      }


      // 3. Excel Export
      if (format === 'excel') {
        setExportProgress("Génération Excel...");
        await new Promise(r => setTimeout(r, 100));
        
        let allRows: string[][] = [];
        allRows.push([docTitle]);
        allRows.push([]);
        
        pagesList.forEach((html, idx) => {
          const temp = document.createElement('div');
          temp.innerHTML = html;
          
          allRows.push([`--- Page ${idx + 1} ---`]);
          
          // Try to extract tables specifically if they exist
          const tables = temp.querySelectorAll('table');
          if (tables.length > 0) {
            tables.forEach(table => {
              const rows = Array.from(table.querySelectorAll('tr'));
              rows.forEach(row => {
                const cells = Array.from(row.querySelectorAll('td, th')).map(cell => cell.textContent?.trim() || '');
                allRows.push(cells);
              });
              allRows.push([]); // Empty row after table
            });
          } else {
            // Otherwise just dump text lines
            const lines = (temp.textContent || temp.innerText || "").split('\n').map(l => l.trim()).filter(l => l);
            lines.forEach(line => {
              allRows.push([line]);
            });
          }
          allRows.push([]); // Empty row after page
        });
        
        const XLSX = await import('xlsx');
        const worksheet = XLSX.utils.aoa_to_sheet(allRows);
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, "Document");
        
        const excelBuffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
        const blob = new Blob([excelBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        saveAs(blob, `${docTitle}.xlsx`);
        return;
      }

      // 2. DOCX Export (using docx library)
      if (format === 'docx') {
        setExportProgress("Génération DOCX...");
        await new Promise(r => setTimeout(r, 100));
        
        const children: any[] = [
          new Paragraph({
            text: docTitle,
            heading: HeadingLevel.TITLE,
            alignment: AlignmentType.CENTER,
          }),
        ];

        pagesList.forEach((html, idx) => {
          const temp = document.createElement('div');
          temp.innerHTML = html;
          
          // Basic text extraction for now
          // We can parse p, h1, h2, etc.
          const walk = (node: ChildNode) => {
             if (node.nodeType === Node.TEXT_NODE) {
               const txt = node.textContent?.trim();
               if (txt) {
                 children.push(new Paragraph({
                   children: [new TextRun(txt)]
                 }));
               }
             } else if (node.nodeType === Node.ELEMENT_NODE) {
                const el = node as HTMLElement;
                if (el.tagName.match(/^H[1-6]$/)) {
                  children.push(new Paragraph({
                    text: el.innerText.trim(),
                    heading: HeadingLevel.HEADING_1 // Simplify
                  }));
                } else if (el.tagName === 'P') {
                  children.push(new Paragraph({
                    text: el.innerText.trim()
                  }));
                } else {
                  node.childNodes.forEach(walk);
                }
             }
          };
          
          if (idx > 0) {
            children.push(new Paragraph({ text: " " }));
          }
          temp.childNodes.forEach(walk);
        });

        const docxDoc = new Document({
          sections: [{
            properties: {},
            children: children.length > 0 ? children : [new Paragraph({ text: "Vide" })]
          }]
        });

        const blob = await Packer.toBlob(docxDoc);
        saveAs(blob, `${docTitle}.docx`);
        return;
      }

      // Graphical Exports (PDF, PNG, JPG, HTML)
      // Build exactly the same HTML wrapper as in PDF
      
      let pagesBodyHtml = "";
      if (doc.coverImage) {
        const coverMarkup = getCoverPageHtml(doc);
        pagesBodyHtml += `
          <div class="print-page pdf-page" style="position: relative; width: 800px; height: 1122px; box-sizing: border-box; background: white; overflow: hidden; margin: 0; padding: 0; ">
            <div style="width: 800px; height: 1122px; transform: scale(0.992); transform-origin: top left; position: absolute; top: 0; left: 0;">
              ${coverMarkup}
            </div>
          </div>
        `;
      }
      
      pagesList.forEach((pageContent, idx) => {
        const pageSigs = doc.signatures.filter((s) => Number(s.pageIndex) === Number(idx));
        const sigsHtml = pageSigs
          .map((sig) => {
            const rotation = sig.rotation || 0;
            return `<div class="signature-stamp" style="position: absolute; left: ${sig.x}%; top: ${sig.y}%; width: ${sig.width}px; height: ${sig.height}px; z-index: 25; display: flex; flex-direction: column; align-items: center; justify-content: center; pointer-events: none;">
              <img src="${sig.image}" style="max-width:100%; max-height:100%; width: auto; height: auto; object-fit: contain; transform: rotate(${rotation}deg);" />
              ${sig.ownerName ? `<div style="margin-top: -2px; font-family: 'Caveat', cursive; font-size: ${sig.ownerNameFontSize || 24}px; font-weight: ${sig.ownerNameFontWeight || 700}; color: #1e3a8a; text-align: center; line-height: 1;">${sig.ownerName}</div>` : ''}
            </div>`;
          })
          .join("");

        const elementsHtml = renderElementsForPDF(doc.elements, idx);
        const isCover = pageContent.includes('data-cover-page="true"') || pageContent.includes('cover-page-wrapper') || pageContent.includes('light-cover');
        
        if (isCover) {
          pagesBodyHtml += `
            <div class="print-page pdf-page" style="position: relative; width: 800px; height: 1122px; box-sizing: border-box; background: white; overflow: hidden; margin: 0; padding: 0; ">
              <div style="width: 100%; height: 100%; position: relative; z-index: 1;">
                ${cleanAndEnforceHtmlStyles(pageContent)}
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
                <div class="content-container document-page-content" style="position: relative; width: 100%; height: 100%; flex: 1; display: flex; flex-direction: column; box-sizing: border-box; font-family: ${fontFamily}; font-size: ${fontSize}; line-height: ${lineSpacing}; text-align: ${style.alignment || 'justify'}; color: ${style.textColor || '#334155'}; font-weight: ${style.bold ? 'bold' : 'normal'}; font-style: ${style.italic ? 'italic' : 'normal'}; text-decoration: ${style.underline ? 'underline' : 'none'}; text-transform: ${style.uppercase ? 'uppercase' : 'none'}; opacity: ${(style.textOpacity !== undefined ? style.textOpacity : 100) / 100}; letter-spacing: ${letterSpacing}; white-space: pre-wrap; word-wrap: break-word; overflow-wrap: break-word;">
                  <div style="flex: 1; width: 100%; position: relative; min-height: 0; overflow: hidden;">${cleanAndEnforceHtmlStyles(pageContent)}</div>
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

      const htmlString = `<div style="width: 800px; background: white;">
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Playfair+Display:ital,wght@0,400;0,700;1,400&family=Space+Grotesk:wght@500;700&family=JetBrains+Mono:wght@400;500&family=Montserrat:wght@400;700&family=Lora:ital,wght@0,400&family=Caveat:wght@400;700&family=Dancing+Script:wght@400;700&family=Pacifico&family=Great+Vibes&family=Sacramento&family=Satisfy&family=Alex+Brush&family=Allura&family=Marck+Script&family=Reenie+Beanie&family=Kaushan+Script&family=Yellowtail&family=Parisienne&family=Cinzel:wght@400;700&display=swap" rel="stylesheet">
        ${pagesBodyHtml}
      </div>`;

      // HTML Flipbook Export
      if (format === 'html-flipbook') {
         setExportProgress("Création Flipbook Interactive...");
         await new Promise(r => setTimeout(r, 100)); // Allow UI to update
         
         const zip = new JSZip();
         
         // Extract style blocks from htmlString if any
         const styleMatch = htmlString.match(/<style[^>]*>([\s\S]*?)<\/style>/gi);
         const customStyles = styleMatch ? styleMatch.join("\n") : "";
         
         let flipbookPagesHtml = "";
         let printPagesHtml = "";
         
         if (doc.coverImage) {
            let coverMarkup = getCoverPageHtml(doc);
            coverMarkup = coverMarkup.replace(/height:\s*1122px;?/g, 'height: 100%;').replace(/min-height:\s*1122px;?/g, 'min-height: 100%;');
            flipbookPagesHtml += `
            <div class="page bg-white shadow-[0_0_15px_rgba(0,0,0,0.1)] border-l border-slate-200 overflow-hidden relative" data-density="soft" style="background-color: #ffffff !important; background: #ffffff !important; opacity: 1 !important; -webkit-backface-visibility: hidden !important; backface-visibility: hidden !important;">
              <div class="bg-white origin-top-left flex flex-col items-center justify-center" style="width: 100%; height: 100%; position: absolute; top: 0; left: 0; overflow: hidden; background-color: #ffffff !important; background: #ffffff !important; opacity: 1 !important;">
                <div class="w-full h-full" style="background-color: #ffffff !important;">
                  ${coverMarkup}
                </div>
              </div>
              <div class="absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-black/10 to-transparent pointer-events-none mix-blend-multiply z-10"></div>
            </div>`;

            printPagesHtml += `
            <div class="print-page-item">
              <div style="width: 100%; height: 100%; position: relative; overflow: hidden; background-color: #ffffff;">
                ${coverMarkup}
              </div>
            </div>`;
         }

         pagesList.forEach((pageContent, index) => {
            const rawPad = doc.styleSettings ? getPagePadding(doc.styleSettings, false) : {
              paddingLeft: "42px", paddingRight: "42px", paddingTop: "32px", paddingBottom: "64px"
            };
            const shiftUpPixels = 32;
            const padTopPx = Math.max(8, (parseInt(rawPad.paddingTop) || 32) - shiftUpPixels);
            const padBottomPx = parseInt(rawPad.paddingBottom) || 64;
            const padLeftPx = parseInt(rawPad.paddingLeft) || 42;
            const padRightPx = parseInt(rawPad.paddingRight) || 42;
            const inlineStylesStr = getDocumentInlineStylesCssString(doc.styleSettings);
            let contentStr = cleanAndEnforceHtmlStyles(pageContent);
            const isActualCover = contentStr.includes('data-cover') || contentStr.includes('cover-page-wrapper') || contentStr.includes('light-cover') || contentStr.includes('Fin du document');
            
            if (isActualCover) {
              contentStr = contentStr.replace(/height:\s*1122px;?/g, 'height: 100%;').replace(/min-height:\s*1122px;?/g, 'min-height: 100%;');
            }

            const rawIdx = index;
            const elementsHtml = doc.elements 
              ? renderElementsForPDF(doc.elements, rawIdx)
              : "";
            const pageSigs = (doc.signatures || []).filter((s) => Number(s.pageIndex) === Number(rawIdx));
            const sigsHtml = pageSigs
              .map((sig) => {
                const rotation = sig.rotation || 0;
                return `<div class="signature-stamp" style="position: absolute; left: ${sig.x}%; top: ${sig.y}%; width: ${sig.width}px; height: ${sig.height}px; z-index: 25; display: flex; flex-direction: column; align-items: center; justify-content: center; pointer-events: none; background: transparent;">
                  <img src="${sig.image}" style="max-width:100%; max-height:100%; width: auto; height: auto; object-fit: contain; transform: rotate(${rotation}deg); background: transparent;" />
                  ${sig.ownerName ? `<div style="margin-top: -2px; font-family: 'Caveat', cursive; font-size: ${sig.ownerNameFontSize || 24}px; font-weight: ${sig.ownerNameFontWeight || 700}; color: #1e3a8a; text-align: center; line-height: 1;">${sig.ownerName}</div>` : ''}
                </div>`;
              })
              .join("");

            flipbookPagesHtml += `
            <div class="page shadow-[0_0_15px_rgba(0,0,0,0.1)] border-l border-slate-200 overflow-hidden relative" data-density="soft" style="background-color: ${isActualCover ? 'transparent' : '#ffffff'} !important; opacity: 1 !important; -webkit-backface-visibility: hidden !important; backface-visibility: hidden !important;">
              <div class="origin-top-left flex flex-col items-center justify-center page-scaler" style="width: 800px; height: 1122px; position: absolute; top: 0; left: 0; overflow: hidden; transform-origin: top left; background-color: ${isActualCover ? 'transparent' : '#ffffff'} !important; opacity: 1 !important;">
                ${isActualCover ? `
                <div class="w-full h-full" style="position: absolute; inset: 0; z-index: 1; width: 100%; height: 100%;">
                  ${contentStr}
                </div>
                ` : `
                <div style="width: 100%; height: 100%; padding-top: ${padTopPx}px; padding-bottom: ${padBottomPx}px; padding-left: ${padLeftPx}px; padding-right: ${padRightPx}px; box-sizing: border-box; display: flex; flex-direction: column; background-color: #ffffff !important; position: absolute; inset: 0; z-index: 1;" class="page-content">
                  <div style="width: 100%; height: 100%; flex: 1; min-height: 0; overflow: hidden; position: relative; background-color: #ffffff !important;">
                    <div class="document-page-content break-words text-slate-800 text-wrapper" style="box-sizing: border-box; margin: 0; padding: 0; display: block; white-space: pre-wrap; word-break: break-word; overflow-wrap: break-word; text-overflow: ellipsis; text-align: ${doc.styleSettings?.alignment || 'justify'}; text-justify: inter-word; width: 100%; background-color: #ffffff !important; ${inlineStylesStr}">
                      ${contentStr}
                    </div>
                  </div>
                </div>
                <div class="absolute w-full text-center text-slate-400 font-medium tracking-widest font-mono pointer-events-none pagination-num" style="bottom: 16px; font-size: 13px; z-index: 2;">
                  - ${index + 1} -
                </div>
                `}
                ${(elementsHtml || sigsHtml) ? `
                <div style="position: absolute; top: 0; left: 0; width: 800px; height: 1122px; pointer-events: none; z-index: 30; overflow: hidden;">
                  ${elementsHtml}
                  ${sigsHtml}
                </div>
                ` : ''}
              </div>
              <div class="absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-black/10 to-transparent pointer-events-none mix-blend-multiply z-10"></div>
            </div>`;

            if (!contentStr.includes('Fin du document')) {
              printPagesHtml += `
              <div class="print-page-item" style="position: relative; width: 800px; height: 1122px; overflow: hidden; background-color: #ffffff;">
                ${isActualCover ? `
                  <div style="width: 100%; height: 100%; position: relative; overflow: hidden; background-color: #ffffff; z-index: 1;">
                    ${contentStr}
                  </div>
                ` : `
                  <div style="width: 100%; height: 100%; padding-top: ${padTopPx}px; padding-bottom: ${padBottomPx}px; padding-left: ${padLeftPx}px; padding-right: ${padRightPx}px; box-sizing: border-box; display: flex; flex-direction: column; position: relative; background-color: #ffffff; z-index: 1;">
                    <div style="width: 100%; flex: 1; min-height: 0; overflow: hidden; position: relative;">
                      <div class="document-page-content break-words text-slate-800" style="box-sizing: border-box; margin: 0; padding: 0; display: block; white-space: pre-wrap; word-break: break-word; overflow-wrap: break-word; text-overflow: ellipsis; text-align: ${doc.styleSettings?.alignment || 'justify'}; text-justify: inter-word; width: 100%; ${inlineStylesStr}">
                        ${contentStr}
                      </div>
                    </div>
                    <div style="position: absolute; bottom: 16px; left: 0; right: 0; text-align: center; color: #94a3b8; font-size: 13px; font-family: monospace; font-weight: 500; letter-spacing: 0.1em; z-index: 2;">
                      - ${index + 1} -
                    </div>
                  </div>
                `}
                ${(elementsHtml || sigsHtml) ? `
                <div style="position: absolute; top: 0; left: 0; width: 800px; height: 1122px; pointer-events: none; z-index: 30; overflow: hidden;">
                  ${elementsHtml}
                  ${sigsHtml}
                </div>
                ` : ''}
              </div>`;
            }
         });

         const totalPages = pagesList.length + (doc.coverImage ? 1 : 0);
         if (totalPages % 2 !== 0 && totalPages > 1) {
            flipbookPagesHtml += `
            <div class="page bg-white shadow-[0_0_15px_rgba(0,0,0,0.1)] border-l border-slate-200 overflow-hidden relative" data-density="soft" style="background-color: #ffffff !important; background: #ffffff !important; opacity: 1 !important; -webkit-backface-visibility: hidden !important; backface-visibility: hidden !important;">
              <div class="bg-white origin-top-left flex flex-col items-center justify-center" style="width: 100%; height: 100%; position: absolute; top: 0; left: 0; overflow: hidden; background-color: #ffffff !important; background: #ffffff !important; opacity: 1 !important;">
                <div class="w-full h-full flex items-center justify-center text-slate-400">
                   Fin du document
                </div>
              </div>
              <div class="absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-black/10 to-transparent pointer-events-none mix-blend-multiply z-10"></div>
            </div>`;
         }

         const tocItems: { level: number; title: string; page: number }[] = [];
         pagesList.forEach((pageContent, idx) => {
            let title = "";
            let level = 1;
            const displayNum = idx + 1 + (doc.coverImage ? 1 : 0);
            const isCover = idx === 0 && (pageContent.includes('data-cover') || pageContent.includes('cover-page-wrapper') || pageContent.includes('light-cover') || doc.coverImage);

            if (isCover && idx === 0 && !doc.coverImage) {
              title = `Page ${displayNum} - Couverture`;
            } else {
              try {
                const parser = new DOMParser();
                const htmlDoc = parser.parseFromString(pageContent, 'text/html');
                const heading = htmlDoc.querySelector('h1, h2, h3, h4, b, strong');
                if (heading) {
                  const text = heading.textContent?.trim();
                  if (text && text.length > 1 && text.length < 80) {
                    const tag = heading.tagName.toLowerCase();
                    level = tag === 'h1' ? 1 : 2;
                    title = `Page ${displayNum} : ${text}`;
                  }
                }
              } catch (e) {}

              if (!title) {
                title = `Page ${displayNum}`;
              }
            }

            tocItems.push({
              level,
              title,
              page: idx + (doc.coverImage ? 1 : 0)
            });
         });
         
         if (doc.coverImage) {
            tocItems.unshift({
              level: 1,
              title: "Page 1 - Couverture",
              page: 0
            });
         }
         
         let tocHtml = '';
         if (tocItems.length > 0) {
             tocHtml = tocItems.map(item => `
                 <div class="toc-item" onclick="pageFlip.flip(${item.page}); document.getElementById('toc-modal').style.display='none';">
                     <span class="toc-title ${item.level === 1 ? 'level-1' : 'level-2'}">${item.title}</span>
                     <div class="toc-dots"></div>
                     <span class="toc-page">${item.page + 1}</span>
                 </div>
             `).join('');
         } else {
             tocHtml = '<p style="text-align:center; color:#64748b; padding: 20px;">Aucun titre trouvé dans le document.</p>';
         }

         const appSiteUrl = (typeof window !== 'undefined' && window.location && window.location.origin && !window.location.origin.includes('blob') && !window.location.origin.includes('null') && window.location.protocol.startsWith('http'))
           ? window.location.origin
           : 'https://ais-pre-eepycirswf4cyqa2742d5w-559040588642.europe-west2.run.app';

         const indexHtml = `<!DOCTYPE html>
<html lang="fr">
<head>
    <meta charset="utf-8">
    <title>${docTitle}</title>
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;700&family=Montserrat:wght@400;600;800&family=Space+Grotesk:wght@400;700&family=JetBrains+Mono:wght@400;700&family=Playfair+Display:ital,wght@0,400;0,700;1,400&family=Lora:ital,wght@0,400;0,700&family=Caveat:wght@400;700&family=Dancing+Script:wght@400;700&family=Pacifico&family=Great+Vibes&family=Sacramento&family=Satisfy&family=Alex+Brush&family=Allura&family=Marck+Script&family=Reenie+Beanie&family=Kaushan+Script&family=Yellowtail&family=Parisienne&family=Cinzel:wght@400;700;800&family=Poppins:wght@400;600;800&family=Oswald:wght@400;700&family=Raleway:wght@400;700&family=Nunito:wght@400;700&family=Quicksand:wght@400;700&family=Syne:wght@700;800&family=Merriweather:wght@400;700&family=Cormorant+Garamond:ital,wght@0,400;0,700;1,400&family=EB+Garamond:ital,wght@0,400;0,700&family=Libre+Baskerville:wght@400;700&family=PT+Serif:wght@400;700&family=DM+Serif+Display&family=Righteous&family=Playball&family=Lobster&family=Fredoka:wght@400;700&family=Comfortaa:wght@400;700&family=Ultra&family=Abril+Fatface&family=Bebas+Neue&family=Cinzel+Decorative:wght@700&display=swap" rel="stylesheet">
    ${customStyles}
    <script src="https://cdn.tailwindcss.com"></script>
    <script src="https://cdn.jsdelivr.net/npm/page-flip/dist/js/page-flip.browser.js"></script>
    <style>
        ${GLOBAL_DOCUMENT_TYPOGRAPHY_CSS}
        * { box-sizing: border-box; margin: 0; padding: 0; }
        html, body {
            margin: 0;
            padding: 0;
            width: 100%;
            height: 100%;
            height: 100dvh;
            overflow: hidden;
            background: radial-gradient(circle at 50% 40%, #1e293b 0%, #0f172a 65%, #020617 100%);
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
            color: #f8fafc;
            position: fixed;
            inset: 0;
            -webkit-tap-highlight-color: transparent;
            user-select: none;
            -webkit-user-select: none;
        }

        /* Top Reader Header */
        .reader-header {
            position: fixed;
            top: 0;
            left: 0;
            right: 0;
            height: 48px;
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 0 16px;
            background: linear-gradient(to bottom, rgba(15, 23, 42, 0.85) 0%, rgba(15, 23, 42, 0) 100%);
            z-index: 950;
            pointer-events: none;
        }
        .header-left {
            display: flex;
            align-items: center;
            gap: 10px;
            pointer-events: auto;
            max-width: 70%;
        }
        .doc-badge {
            background: rgba(37, 99, 235, 0.25);
            border: 1px solid rgba(59, 130, 246, 0.4);
            color: #93c5fd;
            font-size: 11px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.05em;
            padding: 3px 8px;
            border-radius: 6px;
            white-space: nowrap;
        }
        .doc-title {
            font-size: 14px;
            font-weight: 600;
            color: #f8fafc;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            text-shadow: 0 1px 3px rgba(0,0,0,0.5);
        }
        .header-right {
            display: flex;
            align-items: center;
            gap: 8px;
            pointer-events: auto;
        }
        .header-action-btn {
            background: rgba(15, 23, 42, 0.6);
            backdrop-filter: blur(8px);
            -webkit-backdrop-filter: blur(8px);
            border: 1px solid rgba(255, 255, 255, 0.12);
            color: #e2e8f0;
            padding: 6px 12px;
            border-radius: 8px;
            cursor: pointer;
            font-size: 13px;
            font-weight: 500;
            display: inline-flex;
            align-items: center;
            gap: 6px;
            transition: all 0.2s;
        }
        .header-action-btn:hover {
            background: rgba(30, 41, 59, 0.85);
            color: #ffffff;
            border-color: rgba(255, 255, 255, 0.25);
        }

        /* Flipbook Canvas Area - Centered in viewport with balanced breathing room around */
        #flipbook-container {
            position: absolute;
            top: 48px;
            bottom: 84px;
            left: 0;
            right: 0;
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 16px;
            overflow: hidden;
            box-sizing: border-box;
        }
        #flipbook {
            width: 100%;
            height: 100%;
            display: flex;
            align-items: center;
            justify-content: center;
            background: transparent;
            position: relative;
        }
        .stf__parent {
            margin: 0 auto !important;
        }

        /* Floating Bottom Dock */
        .reader-dock-wrapper {
            position: fixed;
            bottom: 24px;
            left: 0;
            right: 0;
            display: flex;
            justify-content: center;
            align-items: center;
            z-index: 1000;
            pointer-events: none;
            padding: 0 12px;
            padding-bottom: max(8px, env(safe-area-inset-bottom));
        }
        .reader-dock {
            pointer-events: auto;
            background: rgba(15, 23, 42, 0.94);
            backdrop-filter: blur(16px);
            -webkit-backdrop-filter: blur(16px);
            border: 1px solid rgba(255, 255, 255, 0.16);
            box-shadow: 0 14px 40px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(0, 0, 0, 0.3);
            border-radius: 9999px;
            padding: 6px 10px;
            display: flex;
            align-items: center;
            gap: 4px;
            max-width: 100%;
            overflow-x: auto;
            overflow-y: hidden;
            -webkit-overflow-scrolling: touch;
            scrollbar-width: none;
            -ms-overflow-style: none;
        }
        .reader-dock::-webkit-scrollbar {
            display: none;
        }
        .dock-btn {
            background: rgba(255, 255, 255, 0.07);
            border: 1px solid rgba(255, 255, 255, 0.08);
            color: #e2e8f0;
            padding: 6px 12px;
            border-radius: 9999px;
            cursor: pointer;
            font-weight: 500;
            font-size: 13px;
            display: inline-flex;
            align-items: center;
            gap: 6px;
            transition: all 0.18s cubic-bezier(0.4, 0, 0.2, 1);
            text-decoration: none;
            white-space: nowrap;
            user-select: none;
            flex-shrink: 0;
        }
        .dock-btn:hover {
            background: rgba(255, 255, 255, 0.18);
            color: #ffffff;
            border-color: rgba(255, 255, 255, 0.24);
        }
        .dock-btn:active {
            transform: scale(0.95);
        }
        .dock-btn.icon-only {
            padding: 6px 10px;
        }
        .dock-btn.audio-active {
            background: rgba(16, 185, 129, 0.25) !important;
            border-color: rgba(52, 211, 153, 0.6) !important;
            color: #34d399 !important;
            animation: audio-glow 1.6s infinite ease-in-out;
        }
        @keyframes audio-glow {
            0%, 100% { box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.5); }
            50% { box-shadow: 0 0 0 6px rgba(16, 185, 129, 0); }
        }
        .dock-divider {
            width: 1px;
            height: 16px;
            background: rgba(255, 255, 255, 0.14);
            margin: 0 3px;
            flex-shrink: 0;
        }
        .dock-page-badge {
            font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
            font-size: 12px;
            font-weight: 600;
            color: #94a3b8;
            padding: 0 6px;
            white-space: nowrap;
            user-select: none;
            flex-shrink: 0;
        }
        .cta-btn {
            background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%) !important;
            color: white !important;
            border: 1px solid rgba(255, 255, 255, 0.25) !important;
            font-weight: 600 !important;
            padding: 6px 14px !important;
            box-shadow: 0 2px 10px rgba(37, 99, 235, 0.45);
        }
        .cta-btn:hover {
            background: linear-gradient(135deg, #3b82f6 0%, #2563eb 100%) !important;
            box-shadow: 0 4px 14px rgba(37, 99, 235, 0.65);
        }

        /* Responsive adaptations */
        @media (max-width: 640px) {
            .doc-badge { display: none; }
            .dock-btn-text { display: none; }
            .reader-dock-wrapper {
                bottom: 20px;
                padding-bottom: max(6px, env(safe-area-inset-bottom));
            }
            #flipbook-container {
                top: 44px;
                bottom: 74px;
                padding: 4px;
            }
        }
        
        /* TOC Modal Styles */
        #toc-modal {
            display: none;
            position: fixed;
            inset: 0;
            background: rgba(15, 23, 42, 0.7);
            backdrop-filter: blur(6px);
            -webkit-backdrop-filter: blur(6px);
            z-index: 1500;
            align-items: center;
            justify-content: center;
            padding: 20px;
        }
        .toc-content {
            background: white;
            color: #1e293b;
            width: 100%;
            max-width: 500px;
            max-height: 80vh;
            border-radius: 16px;
            box-shadow: 0 25px 50px -12px rgba(0,0,0,0.35);
            display: flex;
            flex-direction: column;
            overflow: hidden;
        }
        .toc-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 16px 20px;
            border-bottom: 1px solid #f1f5f9;
        }
        .toc-header h2 {
            font-size: 20px;
            font-weight: 700;
        }
        .toc-close {
            background: none;
            border: none;
            cursor: pointer;
            color: #94a3b8;
            padding: 4px;
        }
        .toc-close:hover { color: #475569; }
        .toc-body {
            padding: 20px;
            overflow-y: auto;
            flex: 1;
        }
        .toc-item {
            display: flex;
            align-items: baseline;
            cursor: pointer;
            padding: 8px 0;
        }
        .toc-item:hover .toc-title { color: #2563eb; }
        .toc-item:hover .toc-dots { border-color: #93c5fd; }
        .toc-title { font-size: 14px; transition: color 0.2s; }
        .toc-title.level-1 { font-weight: 700; color: #1e293b; }
        .toc-title.level-2 { font-weight: 500; color: #475569; padding-left: 16px; }
        .toc-dots {
            flex: 1;
            border-bottom: 1px dotted #cbd5e1;
            margin: 0 12px;
            position: relative;
            top: -4px;
            transition: border-color 0.2s;
        }
        .toc-page {
            font-size: 12px;
            font-family: monospace;
            color: #94a3b8;
        }

        #print-container {
            display: none;
        }

        /* PRINT / PDF EXPORT STYLES (A4 full page, clean output) */
        @media print {
            @page {
                size: A4 portrait;
                margin: 0;
            }
            *, *:before, *:after {
                -webkit-print-color-adjust: exact !important;
                print-color-adjust: exact !important;
            }
            html, body {
                position: static !important;
                inset: auto !important;
                width: 100% !important;
                height: auto !important;
                min-height: 100% !important;
                overflow: visible !important;
                background: #ffffff !important;
                color: #000000 !important;
                margin: 0 !important;
                padding: 0 !important;
            }
            #flipbook-container,
            .reader-header,
            .reader-dock-wrapper,
            #toc-modal,
            .side-nav-btn {
                display: none !important;
                visibility: hidden !important;
            }
            #print-container {
                display: block !important;
                visibility: visible !important;
                position: static !important;
                width: 100% !important;
                height: auto !important;
                margin: 0 !important;
                padding: 0 !important;
                background: #ffffff !important;
            }
            .print-page-item {
                display: block !important;
                visibility: visible !important;
                position: relative !important;
                width: 210mm !important;
                height: 297mm !important;
                min-height: 297mm !important;
                max-height: 297mm !important;
                page-break-before: auto !important;
                page-break-after: always !important;
                break-after: page !important;
                box-sizing: border-box !important;
                margin: 0 auto !important;
                padding: 0 !important;
                background: #ffffff !important;
                overflow: hidden !important;
            }
            .print-page-item:last-child {
                page-break-after: avoid !important;
                break-after: avoid !important;
            }
        }
    </style>
</head>
<body>
    <!-- Container strictly rendered for A4 Print / PDF export -->
    <div id="print-container">
        ${printPagesHtml}
    </div>

    <!-- Top Reader Header -->
    <header class="reader-header">
        <div class="header-left">
            <span class="doc-badge">Flipbook</span>
            <span class="doc-title">${docTitle}</span>
        </div>
        <div class="header-right">
            <button class="header-action-btn" id="header-toc-btn" title="Sommaire">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><line x1="3" y1="6" x2="3.01" y2="6"></line><line x1="3" y1="12" x2="3.01" y2="12"></line><line x1="3" y1="18" x2="3.01" y2="18"></line></svg>
                <span>Sommaire</span>
            </button>
        </div>
    </header>

    <!-- Sommaire (TOC) Modal -->
    <div id="toc-modal" onclick="this.style.display='none'">
        <div class="toc-content" onclick="event.stopPropagation()">
            <div class="toc-header">
                <h2>Sommaire</h2>
                <button class="toc-close" onclick="document.getElementById('toc-modal').style.display='none'">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
                </button>
            </div>
            <div class="toc-body">
                ${tocHtml}
            </div>
        </div>
    </div>
    
    <!-- Flipbook Stage Container -->
    <div id="flipbook-container">
        <div id="flipbook">
            ${flipbookPagesHtml}
        </div>
    </div>
    
    <!-- Pinned Floating Dock Under Flipbook -->
    <nav class="reader-dock-wrapper">
        <div class="reader-dock">
            <button class="dock-btn" id="toc-btn" title="Sommaire">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><line x1="3" y1="6" x2="3.01" y2="6"></line><line x1="3" y1="12" x2="3.01" y2="12"></line><line x1="3" y1="18" x2="3.01" y2="18"></line></svg>
                <span class="dock-btn-text">Sommaire</span>
            </button>

            <div class="dock-divider"></div>

            <button class="dock-btn icon-only" id="prev-btn" title="Page précédente" aria-label="Précédent">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg>
            </button>

            <span class="dock-page-badge" id="page-num">1 / ${totalPages}</span>

            <button class="dock-btn icon-only" id="next-btn" title="Page suivante" aria-label="Suivant">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>
            </button>

            <div class="dock-divider"></div>

            <!-- Audio TTS Button -->
            <button class="dock-btn" id="audio-btn" title="Écouter le texte en audio">
                <svg id="audio-icon-play" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
                    <path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path>
                    <path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path>
                </svg>
                <svg id="audio-icon-stop" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" stroke="none" style="display:none;">
                    <rect x="6" y="6" width="12" height="12" rx="2"></rect>
                </svg>
                <span class="dock-btn-text" id="audio-btn-text">Audio</span>
            </button>

            <button class="dock-btn" id="fs-btn" title="Plein écran">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/></svg>
                <span class="dock-btn-text">Plein écran</span>
            </button>

            <button class="dock-btn" id="pdf-btn" title="Télécharger / Imprimer en PDF">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>
                <span class="dock-btn-text">PDF</span>
            </button>

            <div class="dock-divider"></div>

            <a href="${appSiteUrl}" target="_blank" rel="noopener noreferrer" class="dock-btn cta-btn" title="Créer ton flipbook sur Symplify">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg>
                <span>Créer ton flipbook</span>
            </a>
        </div>
    </nav>

    <script>
        window.addEventListener('load', function() {
            setTimeout(function() {
                function computeFlipbookDimensions() {
                    const stage = document.getElementById('flipbook-container');
                    const w = stage ? stage.clientWidth : window.innerWidth;
                    const h = stage ? stage.clientHeight : window.innerHeight;
                    const isMobile = window.innerWidth < 640;
                    
                    const padX = isMobile ? 32 : 64;
                    const padY = isMobile ? 24 : 40;
                    const availW = Math.max(280, w - padX);
                    const availH = Math.max(392, h - padY);
                    const targetRatio = 800 / 1122;
                    
                    let pageHeight = availH;
                    let pageWidth = pageHeight * targetRatio;
                    const totalSpreadWidth = isMobile ? pageWidth : (pageWidth * 2);
                    
                    if (totalSpreadWidth > availW) {
                        pageWidth = isMobile ? availW : (availW / 2);
                        pageHeight = pageWidth / targetRatio;
                    }
                    
                    return {
                        width: Math.max(280, Math.floor(pageWidth)),
                        height: Math.max(392, Math.floor(pageHeight))
                    };
                }

                const initialDims = computeFlipbookDimensions();
                const container = document.getElementById('flipbook');
                window.pageFlip = new St.PageFlip(container, {
                    width: initialDims.width,
                    height: initialDims.height,
                    size: "stretch",
                    minWidth: 280,
                    maxWidth: 1200,
                    minHeight: 392,
                    maxHeight: 1683,
                    maxShadowOpacity: 0.3,
                    showCover: true,
                    mobileScrollSupport: true,
                    swipeDistance: 30,
                    flippingTime: 750,
                    useMouseEvents: true,
                    clickEventForward: true,
                    showPageCorners: true,
                    usePortrait: true
                });
                pageFlip.loadFromHTML(document.querySelectorAll('.page'));
                
                const pageNum = document.getElementById('page-num');
                pageFlip.on('flip', (e) => {
                    pageNum.textContent = (e.data + 1) + ' / ' + pageFlip.getPageCount();
                    if (isAudioPlaying) {
                        if (audioAdvanceTimeout) clearTimeout(audioAdvanceTimeout);
                        audioAdvanceTimeout = setTimeout(function() {
                            if (isAudioPlaying) {
                                speakCurrentPage();
                            }
                        }, 600);
                    }
                });

                function openTOC() {
                    document.getElementById('toc-modal').style.display = 'flex';
                }

                document.getElementById('toc-btn').addEventListener('click', openTOC);
                document.getElementById('header-toc-btn').addEventListener('click', openTOC);

                const flipPrev = () => {
                    if (isAudioPlaying) stopAudio();
                    pageFlip.flipPrev();
                };
                const flipNext = () => {
                    if (isAudioPlaying) stopAudio();
                    pageFlip.flipNext();
                };

                document.getElementById('prev-btn').addEventListener('click', flipPrev);
                document.getElementById('next-btn').addEventListener('click', flipNext);
                
                // Keyboard arrow support
                window.addEventListener('keydown', (e) => {
                    if (e.key === 'ArrowLeft') flipPrev();
                    if (e.key === 'ArrowRight') flipNext();
                    if (e.key === 'Escape') {
                        document.getElementById('toc-modal').style.display = 'none';
                        stopAudio();
                    }
                });
                
                document.getElementById('fs-btn').addEventListener('click', () => {
                    if (!document.fullscreenElement) {
                        document.documentElement.requestFullscreen().catch(() => {});
                    } else {
                        document.exitFullscreen().catch(() => {});
                    }
                });

                document.getElementById('pdf-btn').addEventListener('click', () => {
                    window.print();
                });

                // SEQUENTIAL AUDIO / TEXT-TO-SPEECH (TTS) Engine
                let isAudioPlaying = false;
                let audioAdvanceTimeout = null;
                let keepAliveInterval = null;
                let currentUtterance = null;
                let availableVoices = [];

                function loadVoices() {
                    if (window.speechSynthesis) {
                        availableVoices = window.speechSynthesis.getVoices() || [];
                    }
                }
                loadVoices();
                if (window.speechSynthesis && window.speechSynthesis.onvoiceschanged !== undefined) {
                    window.speechSynthesis.onvoiceschanged = loadVoices;
                }

                function getPageText(pageIndex) {
                    const pages = document.querySelectorAll('.page');
                    if (pageIndex < 0 || pageIndex >= pages.length) return '';
                    
                    function extractText(idx) {
                        if (idx < 0 || idx >= pages.length) return '';
                        const pageEl = pages[idx];
                        const content = pageEl.querySelector('.document-page-content') || pageEl.querySelector('.text-wrapper') || pageEl.querySelector('.page-content') || pageEl;
                        let text = content.innerText || content.textContent || '';
                        text = text.replace(/-\s*\d+\s*-/g, '').replace(/Fin du document/gi, '').trim();
                        return text;
                    }

                    let text = extractText(pageIndex);
                    const isDouble = window.innerWidth > 640;
                    if (isDouble && pageIndex > 0 && pageIndex + 1 < pages.length) {
                        const rightText = extractText(pageIndex + 1);
                        if (rightText) text += ' . ' + rightText;
                    }
                    return text;
                }

                function cancelSpeaking() {
                    if (currentUtterance) {
                        currentUtterance.onend = null;
                        currentUtterance.onerror = null;
                        currentUtterance = null;
                    }
                    if (window.speechSynthesis) {
                        try { window.speechSynthesis.cancel(); } catch(e) {}
                    }
                }

                function speakCurrentPage() {
                    if (!window.speechSynthesis) {
                        alert("La synthèse vocale n'est pas supportée par ce navigateur.");
                        stopAudio();
                        return;
                    }
                    if (!isAudioPlaying) return;

                    if (audioAdvanceTimeout) {
                        clearTimeout(audioAdvanceTimeout);
                        audioAdvanceTimeout = null;
                    }

                    cancelSpeaking();

                    const currentIndex = pageFlip.getCurrentPageIndex();
                    let textToSpeak = getPageText(currentIndex);

                    if (!textToSpeak || !textToSpeak.trim()) {
                        textToSpeak = "Page " + (currentIndex + 1);
                    }

                    try {
                        const utterance = new SpeechSynthesisUtterance(textToSpeak);
                        currentUtterance = utterance;
                        utterance.lang = 'fr-FR';
                        utterance.rate = 0.95;
                        utterance.pitch = 1.0;

                        if (availableVoices.length === 0 && window.speechSynthesis.getVoices) {
                            availableVoices = window.speechSynthesis.getVoices() || [];
                        }

                        const frVoice = availableVoices.find(v => (v.lang && (v.lang.startsWith('fr') || v.lang.includes('FR'))));
                        if (frVoice) {
                            utterance.voice = frVoice;
                        }

                        utterance.onend = function() {
                            if (!isAudioPlaying || currentUtterance !== utterance) return;
                            currentUtterance = null;
                            const currentIdx = pageFlip.getCurrentPageIndex();
                            const totalPages = pageFlip.getPageCount();
                            const isDouble = window.innerWidth > 640;
                            const step = (isDouble && currentIdx > 0) ? 2 : 1;
                            const nextIdx = currentIdx + step;

                            if (nextIdx < totalPages) {
                                pageFlip.flip(nextIdx);
                                if (audioAdvanceTimeout) clearTimeout(audioAdvanceTimeout);
                                audioAdvanceTimeout = setTimeout(function() {
                                    if (isAudioPlaying) {
                                        speakCurrentPage();
                                    }
                                }, 1000);
                            } else {
                                stopAudio();
                            }
                        };

                        utterance.onerror = function(err) {
                            if (currentUtterance !== utterance) return;
                            if (err && (err.error === 'interrupted' || err.error === 'canceled')) {
                                return;
                            }
                            console.warn('TTS error on page:', err);
                            stopAudio();
                        };

                        if (keepAliveInterval) clearInterval(keepAliveInterval);
                        keepAliveInterval = setInterval(function() {
                            if (window.speechSynthesis && window.speechSynthesis.speaking && window.speechSynthesis.paused) {
                                window.speechSynthesis.resume();
                            }
                        }, 4000);

                        window.speechSynthesis.speak(utterance);
                    } catch (err) {
                        console.error("Speech Synthesis exception:", err);
                        stopAudio();
                    }
                }

                function startAudio() {
                    isAudioPlaying = true;
                    const btn = document.getElementById('audio-btn');
                    if (btn) {
                        btn.classList.add('audio-active');
                        document.getElementById('audio-icon-play').style.display = 'none';
                        document.getElementById('audio-icon-stop').style.display = 'block';
                        const txt = document.getElementById('audio-btn-text');
                        if (txt) txt.textContent = 'Arrêter';
                    }
                    if (window.speechSynthesis && window.speechSynthesis.paused) {
                        try { window.speechSynthesis.resume(); } catch(e) {}
                    }
                    speakCurrentPage();
                }

                function stopAudio() {
                    isAudioPlaying = false;
                    if (audioAdvanceTimeout) {
                        clearTimeout(audioAdvanceTimeout);
                        audioAdvanceTimeout = null;
                    }
                    if (keepAliveInterval) {
                        clearInterval(keepAliveInterval);
                        keepAliveInterval = null;
                    }
                    cancelSpeaking();
                    const btn = document.getElementById('audio-btn');
                    if (btn) {
                        btn.classList.remove('audio-active');
                        document.getElementById('audio-icon-play').style.display = 'block';
                        document.getElementById('audio-icon-stop').style.display = 'none';
                        const txt = document.getElementById('audio-btn-text');
                        if (txt) txt.textContent = 'Audio';
                    }
                }

                function toggleAudio() {
                    if (isAudioPlaying) {
                        stopAudio();
                    } else {
                        startAudio();
                    }
                }

                document.getElementById('audio-btn').addEventListener('click', toggleAudio);

                window.addEventListener('beforeunload', () => {
                    cancelSpeaking();
                });
                
                document.getElementById('fs-btn').addEventListener('click', () => {
                    if (!document.fullscreenElement) {
                        document.documentElement.requestFullscreen().catch(() => {});
                    } else {
                        document.exitFullscreen().catch(() => {});
                    }
                });

                document.getElementById('pdf-btn').addEventListener('click', () => {
                    window.print();
                });
                
                // Maintain a constant 800x1122 dimension for true WYSIWYG
                function updatePageScale() {
                    document.querySelectorAll('.page').forEach(function(pageEl) {
                        const scaler = pageEl.querySelector('.page-scaler');
                        if (scaler) {
                            const rect = pageEl.getBoundingClientRect();
                            if (rect.width > 0 && rect.height > 0) {
                                const scaleX = rect.width / 800;
                                const scaleY = rect.height / 1122;
                                scaler.style.transform = 'scale(' + scaleX + ',' + scaleY + ')';
                                scaler.style.transformOrigin = 'top left';
                                const pageNumEl = scaler.querySelector('.pagination-num');
                                if (pageNumEl) {
                                    pageNumEl.style.fontSize = Math.max(14, Math.min(20, 13 / Math.min(scaleX, scaleY))) + 'px';
                                }
                            }
                        }
                    });
                }

                function autoFitContent() {
                    document.querySelectorAll('.page-scaler').forEach(function(scaler) {
                        const textWrapper = scaler.querySelector('.text-wrapper');
                        const pageContent = scaler.querySelector('.page-content');
                        if (textWrapper && pageContent) {
                            textWrapper.style.transform = 'none';
                            textWrapper.style.width = '100%';
                            
                            // Measure available height from padding boundaries
                            const padTop = parseInt(pageContent.style.paddingTop) || 0;
                            const padBottom = parseInt(pageContent.style.paddingBottom) || 0;
                            const availableH = 1122 - padTop - padBottom - 10;
                            
                            const naturalHeight = textWrapper.scrollHeight;
                            
                            if (naturalHeight > availableH && availableH > 0) {
                                const targetScale = Math.max(0.4, availableH / naturalHeight);
                                textWrapper.style.transform = 'scale(' + targetScale + ')';
                                textWrapper.style.transformOrigin = 'top center';
                            }
                        }
                    });
                }

                function runFit() {
                    updatePageScale();
                    autoFitContent();
                }

                pageFlip.on('changeState', function(e) {
                    if (e.data === 'read') {
                        setTimeout(runFit, 50);
                    }
                });

                window.addEventListener('resize', runFit);
                
                if (document.fonts) {
                    document.fonts.ready.then(runFit);
                }
                
                window.addEventListener('load', runFit);
                
                document.querySelectorAll('.page-scaler img').forEach(function(img) {
                    if (img.complete) {
                        runFit();
                    } else {
                        img.addEventListener('load', runFit);
                    }
                });
                
                setTimeout(runFit, 100);
                setTimeout(runFit, 500);
                setTimeout(runFit, 1500);
                setTimeout(runFit, 3000);
            }, 300); // 300ms delay to ensure Tailwind CDN parsing is complete
        });
    </script>
</body>
</html>`;
         
         const blob = new Blob([indexHtml], { type: "text/html;charset=utf-8" });
         const file = new File([blob], `${docTitle}-Flipbook.html`, { type: "text/html" });
         
         if (navigator.canShare && navigator.canShare({ files: [file] })) {
             try {
                 await navigator.share({
                     title: docTitle,
                     text: "Voici le document interactif (Flipbook).",
                     files: [file]
                 });
             } catch (err) {
                 if (err.name !== 'AbortError') {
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
      
      const isVisual = doc.styleSettings?.isVisualMode;
      const pageW = isVisual ? (doc.styleSettings.visualWidth || 1080) : 800;
      const pageH = isVisual ? (doc.styleSettings.visualHeight || 1080) : 1122;

      const wrapper = document.createElement('div');
      wrapper.style.position = 'fixed';
      wrapper.style.top = '0px';
      wrapper.style.left = '0px';
      wrapper.style.width = '0px';
      wrapper.style.height = '0px';
      wrapper.style.overflow = 'hidden';
      wrapper.style.zIndex = '-9999';
      
      const tempContainer = document.createElement('div');
      tempContainer.style.width = `${pageW}px`;
      tempContainer.innerHTML = htmlString;
      
      wrapper.appendChild(tempContainer);
      document.body.appendChild(wrapper);
      
      const pagesToRender = tempContainer.children[0].children;
      for (let i = 0; i < pagesToRender.length; i++) {
         if (pagesToRender[i].tagName !== 'LINK') {
             (pagesToRender[i] as HTMLElement).style.display = 'none';
         }
      }
      
      await document.fonts.ready;
      await new Promise(r => setTimeout(r, 150)); 
      
      const total = Array.from(pagesToRender).filter(el => el.tagName !== 'LINK').length;
      
      const zip = new JSZip();
      let pdf: jsPDF | null = format.startsWith('pdf') ? new jsPDF(pageW > pageH ? 'l' : 'p', 'px', [pageW, pageH]) : null;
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
        await new Promise(r => setTimeout(r, 50));
        
        pageEl.style.display = 'block';
        if (abortExportRef.current) { document.body.removeChild(wrapper); return; }
        
        const canvas = await safeHtml2Canvas(pageEl, { 
           scale: 2, 
           useCORS: true, 
           logging: false 
        });
        
        pageEl.style.display = 'none';
        
        if (format.startsWith('pdf') && pdf) {
          const imgData = canvas.toDataURL('image/jpeg', 0.98);
          if (pageIndex > 0) pdf.addPage([pageW, pageH], pageW > pageH ? 'l' : 'p');
          pdf.addImage(imgData, 'JPEG', 0, 0, pageW, pageH);
        } else if (format === 'png-current') {
          canvas.toBlob((blob) => blob && saveAs(blob, `${docTitle}-Page-${(pageIndex+1).toString().padStart(2,'0')}.png`), 'image/png');
        } else if (format === 'jpg-current') {
          canvas.toBlob((blob) => blob && saveAs(blob, `${docTitle}-Page-${(pageIndex+1).toString().padStart(2,'0')}.jpg`), 'image/jpeg', options?.quality || 0.9);
        } else if (format === 'png-all') {
          const b64 = canvas.toDataURL('image/png').split(',')[1];
          zip.file(`${docTitle}-Page-${(pageIndex+1).toString().padStart(2,'0')}.png`, b64, {base64: true});
        } else if (format === 'jpg-all') {
          const b64 = canvas.toDataURL('image/jpeg', options?.quality || 0.9).split(',')[1];
          zip.file(`${docTitle}-Page-${(pageIndex+1).toString().padStart(2,'0')}.jpg`, b64, {base64: true});
        }
        
        pageIndex++;
      }
      
      document.body.removeChild(wrapper);
      
      if (format.startsWith('pdf') && pdf && !abortExportRef.current) {
        safeSavePdf(pdf, `${docTitle}.pdf`);
      } else if ((format === 'png-all' || format === 'jpg-all') && !abortExportRef.current) {
        setExportProgress("Compression ZIP...");
        const blob = await zip.generateAsync({ type: "blob" });
        saveAs(blob, `${docTitle}-${format === 'png-all' ? 'PNG' : 'JPG'}.zip`);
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

    let pagesBodyHtml = "";
    if (doc.coverImage) {
      const coverMarkup = getCoverPageHtml(doc);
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
          const rotation = sig.rotation || 0;
          return `<div class="signature-stamp" style="position: absolute; left: ${sig.x}%; top: ${sig.y}%; width: ${sig.width}px; height: ${sig.height}px; z-index: 25; display: flex; flex-direction: column; align-items: center; justify-content: center; pointer-events: none;">
            <img src="${sig.image}" style="max-width:100%; max-height:100%; width: auto; height: auto; object-fit: contain; transform: rotate(${rotation}deg);" />
            ${sig.ownerName ? `<div style="margin-top: -2px; font-family: 'Caveat', cursive; font-size: ${sig.ownerNameFontSize || 24}px; font-weight: ${sig.ownerNameFontWeight || 700}; color: #1e3a8a; text-align: center; line-height: 1;">${sig.ownerName}</div>` : ''}
          </div>`;
        })
        .join("");

      const elementsHtml = renderElementsForPDF(doc.elements, idx);

      const isCover = pageContent.includes('data-cover-page="true"') || pageContent.includes('cover-page-wrapper') || pageContent.includes('light-cover');

      if (isCover) {
        pagesBodyHtml += `
          <div class="print-page pdf-page" style="position: relative; width: 800px; height: 1122px; box-sizing: border-box; background: white; overflow: hidden; margin: 0; padding: 0; ">
            <div style="width: 100%; height: 100%; position: relative; z-index: 1;">
              ${cleanAndEnforceHtmlStyles(pageContent)}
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
              <div class="content-container document-page-content" style="position: relative; width: 100%; height: 100%; flex: 1; display: flex; flex-direction: column; box-sizing: border-box; font-family: ${fontFamily}; font-size: ${fontSize}; line-height: ${lineSpacing}; text-align: ${style.alignment || 'justify'}; color: ${style.textColor || '#334155'}; font-weight: ${style.bold ? 'bold' : 'normal'}; font-style: ${style.italic ? 'italic' : 'normal'}; text-decoration: ${style.underline ? 'underline' : 'none'}; text-transform: ${style.uppercase ? 'uppercase' : 'none'}; opacity: ${(style.textOpacity !== undefined ? style.textOpacity : 100) / 100}; letter-spacing: ${letterSpacing}; white-space: pre-wrap; word-wrap: break-word; overflow-wrap: break-word;">
                <div style="flex: 1; width: 100%; position: relative; min-height: 0; overflow: hidden;">${cleanAndEnforceHtmlStyles(pageContent)}</div>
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

    
    
    
    const htmlString = `<div style="width: 800px; background: white;">
      <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Playfair+Display:ital,wght@0,400;0,700;1,400&family=Space+Grotesk:wght@500;700&family=JetBrains+Mono:wght@400;500&family=Montserrat:wght@400;700&family=Lora:ital,wght@0,400&family=Caveat:wght@400;700&family=Dancing+Script:wght@400;700&family=Pacifico&family=Great+Vibes&family=Sacramento&family=Satisfy&family=Alex+Brush&family=Allura&family=Marck+Script&family=Reenie+Beanie&family=Kaushan+Script&family=Yellowtail&family=Parisienne&family=Cinzel:wght@400;700&display=swap" rel="stylesheet">
      ${pagesBodyHtml}
    </div>`;

    const generatePDF = async () => {
      abortExportRef.current = false;
      try {
        setExportProgress("Génération...");
        
        const wrapper = document.createElement('div');
        wrapper.style.position = 'fixed';
        wrapper.style.top = '0px';
        wrapper.style.left = '0px';
        wrapper.style.width = '0px';
        wrapper.style.height = '0px';
        wrapper.style.overflow = 'hidden';
        wrapper.style.zIndex = '-9999';

        const isVisual = doc.styleSettings?.isVisualMode;
        const pageW = isVisual ? (doc.styleSettings.visualWidth || 1080) : 800;
        const pageH = isVisual ? (doc.styleSettings.visualHeight || 1080) : 1122;

        const tempContainer = document.createElement('div');
        tempContainer.style.width = `${pageW}px`;
        tempContainer.innerHTML = htmlString;
        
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
        
        const pdf = new jsPDF(pageW > pageH ? 'l' : 'p', 'px', [pageW, pageH]);
        
        let pageIndex = 0;
        const total = Array.from(pagesToRender).filter(el => el.tagName !== 'LINK').length;

        for (let i = 0; i < pagesToRender.length; i++) {
          const pageEl = pagesToRender[i] as HTMLElement;
          if (pageEl.tagName === 'LINK') continue;
          
          setExportProgress(`Génération... ${pageIndex + 1} / ${total}`);
          await new Promise(r => setTimeout(r, 50)); // Fast yield for UI update
          
          pageEl.style.display = 'block'; // Show only the current page
          if (abortExportRef.current) { document.body.removeChild(wrapper); return; }
          const canvas = await safeHtml2Canvas(pageEl, { 
            scale: 2, 
            useCORS: true, 
            logging: false
          });
          pageEl.style.display = 'none'; // Hide it again
          
          const imgData = canvas.toDataURL('image/jpeg', 0.98);
          
          if (pageIndex > 0) pdf.addPage([pageW, pageH], pageW > pageH ? 'l' : 'p');
          pdf.addImage(imgData, 'JPEG', 0, 0, pageW, pageH);
          pageIndex++;
        }
        
        if (!abortExportRef.current) safeSavePdf(pdf, `${doc.title || "document"}.pdf`);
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

    const pageContent = pages[index] || "";
    const pageSigs = (doc.signatures || []).filter((s) => s.pageIndex === index);
    const sigsHtml = pageSigs
      .map((sig) => {
        const rotation = sig.rotation || 0;
        return `<div class="signature-stamp" style="position: absolute; left: ${sig.x}%; top: ${sig.y}%; width: ${sig.width}px; height: ${sig.height}px; z-index: 20; pointer-events: none; display: flex; flex-direction: column; align-items: center; justify-content: center;">
          <img src="${sig.image}" style="max-width:100%; max-height:100%; width: auto; height: auto; object-fit: contain; transform: rotate(${rotation}deg);" />
          ${sig.ownerName ? `<div style="margin-top: -2px; font-family: 'Caveat', cursive; font-size: ${sig.ownerNameFontSize || 24}px; font-weight: ${sig.ownerNameFontWeight || 700}; color: #1e3a8a; text-align: center; line-height: 1;">${sig.ownerName}</div>` : ''}
        </div>`;
      })
      .join("");

    const elementsHtml = renderElementsForPDF(doc.elements, index);

    const bgImageStyle = isVisual && doc.styleSettings?.visualBackgroundImage ? `background-image: url(${doc.styleSettings.visualBackgroundImage}); background-size: cover; background-position: center;` : '';
    const bgColor = doc.pageBackgrounds?.[index] || doc.styleSettings?.visualBackgroundColor || "#ffffff";
    const bgStyle = `${bgImageStyle} background-color: ${bgColor};`;

    pageHtml = `
      <div class="pdf-page" style="position: relative; width: ${pageW}px; min-height: ${pageH}px; box-sizing: border-box; ${bgStyle} page-break-after: always; page-break-inside: avoid; overflow: hidden; margin: 0; padding: 0;">
        <div style="position: absolute; inset: 0; padding: ${isVisual ? '0px' : getPagePadding(doc.styleSettings, index === 0).paddingTop} ${isVisual ? '0px' : getPagePadding(doc.styleSettings, index === 0).paddingRight} ${isVisual ? '0px' : getPagePadding(doc.styleSettings, index === 0).paddingBottom} ${isVisual ? '0px' : getPagePadding(doc.styleSettings, index === 0).paddingLeft}; box-sizing: border-box; display: flex; flex-direction: column; z-index: 1;">
          <div class="content-container document-page-content" style="position: relative; width: 100%; height: 100%; flex: 1; display: flex; flex-direction: column; box-sizing: border-box; font-family: ${fontFamily}; font-size: ${fontSize}; line-height: ${lineSpacing}; text-align: ${style.alignment || 'justify'}; color: ${style.textColor || '#334155'}; font-weight: ${style.bold ? 'bold' : 'normal'}; font-style: ${style.italic ? 'italic' : 'normal'}; text-decoration: ${style.underline ? 'underline' : 'none'}; text-transform: ${style.uppercase ? 'uppercase' : 'none'}; opacity: ${(style.textOpacity !== undefined ? style.textOpacity : 100) / 100}; letter-spacing: ${letterSpacing}; white-space: pre-wrap; word-wrap: break-word; overflow-wrap: break-word;">
            <div style="flex: 1; width: 100%; position: relative; min-height: 0; overflow: hidden;">${cleanAndEnforceHtmlStyles(pageContent)}</div>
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
        const opt = {
          margin: 0,
          filename: `${doc.title || "document"}_page_${index + 1}.pdf`,
          image: { type: "jpeg" as const, quality: 0.75 },
          html2canvas: getSafeHtml2CanvasOptions({ scale: 1, useCORS: true, logging: false, windowWidth: pageW }),
          jsPDF: { unit: 'px', format: [pageW, pageH] as [number, number], orientation: (pageW > pageH ? 'landscape' : 'portrait') as "portrait" | "landscape", compress: true },
          pagebreak: { mode: ['css', 'classes'], before: '.pdf-page' }
        };
        const tempContainer = document.createElement('div');
        tempContainer.innerHTML = pageHtml;
        
        await new Promise(r => setTimeout(r, 1000));
        
        const worker = html2pdf().set(opt).from(tempContainer).toPdf();
        const pdf = await worker.get('pdf');
        safeSavePdf(pdf, `${doc.title || "document"}_page_${index + 1}.pdf`);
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
    const newPages = [...pages, "<p>Nouvelle page... Écrivez ou dictez votre texte ici.</p>"];
    handleContentChange(newPages);
    
    const newIndex = newPages.length - 1;
    setActivePageIndexLocal(newIndex);
    if (onActivePageChange) {
      onActivePageChange(newIndex);
    }

    // Scroll to the new page nicely
    setTimeout(() => {
      const wrapper = document.getElementById("document-wrapper");
      if (wrapper) {
        wrapper.scrollTo({
          top: wrapper.scrollHeight,
          behavior: "smooth"
        });
      }
    }, 150);
  };

  
  
  const handleCorrectDocument = async () => {
    if (!doc || !doc.content) return;
    setIsCorrecting(true);
    try {
      const res = await fetch("/api/gemini/correct-document", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ htmlContent: doc.content })
      });
      if (!res.ok) throw new Error("Erreur réseau");
      const data = await res.json();
      if (data.correctedHtml) {
        onChangeContent(data.correctedHtml);
      }
    } catch (err) {
      console.error(err);
      showErrorToast("Erreur lors de la correction du document");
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

    let textPages: string[] = [];
    if (isCoverPage) {
      textPages = pages.slice(1).map((p, idx) => {
        const el = document.getElementById(`document-page-editor-${idx + 1}`);
        return el ? el.innerHTML : p;
      });
    } else {
      textPages = pages.map((p, idx) => {
        const el = document.getElementById(`document-page-editor-${idx}`);
        return el ? el.innerHTML : p;
      });
    }

    const fullHtml = textPages.join('<div class="page-boundary"></div>');

    // Paginate using our helper
    const styleSettings = overrideStyle || doc.styleSettings;
    
    // Measure available height from DOM
    const padFirst = getPagePadding(styleSettings, true);
    const padOther = getPagePadding(styleSettings, false);
    const BOTTOM_SAFE_MARGIN = 10;
    const firstPageHeight = Math.max(1122 - parseInt(padFirst.paddingTop) - parseInt(padFirst.paddingBottom) - BOTTOM_SAFE_MARGIN, 200);
    const otherPageHeight = Math.max(1122 - parseInt(padOther.paddingTop) - parseInt(padOther.paddingBottom) - BOTTOM_SAFE_MARGIN, 200);
    
    const paginated = paginateHtml(fullHtml, {
        ...styleSettings,
        firstPageHeight: firstPageHeight,
        otherPageHeight: otherPageHeight
    }, styleSettings.charsPerPage);

    const finalPages = isCoverPage ? [pages[0], ...paginated] : paginated;

    // Update content
    console.log("Repaginate Result: pages=", finalPages.length, "lengths=", finalPages.map(p => p.length));
    handleContentChange(finalPages, overrideStyle);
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

    if (onUpdateContentAndSignatures) {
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
    setIsGeneratingCover(true);
    try {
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

    if (onUpdateContentAndSignatures) {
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
      
      const domEl = document.getElementById(`canvas-sig-${selectedSigId}`);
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

    const newId = `el_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const newElement: DocumentElement = {
      id: newId,
      type,
      content,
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
      color: color || "#1e293b",
      textAlign: "left",
      zIndex: 20,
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
      content = "Nouveau Titre Canva";
      fontSize = 24;
      fontWeight = "bold";
    } else if (type === "h2") {
      content = "Titre de Section / Niveau 2";
      fontSize = 20;
      fontWeight = "bold";
      fontFamily = "Poppins";
    } else if (type === "subtitle") {
      content = "Nouveau Sous-titre Canva";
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
    let width = 120;
    let height = 120;
    if (shapeType.startsWith("line-")) {
      width = 200;
      height = 30;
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
      zIndex: 25,
      rotation: 0
    };

    const newElements = [...(doc.elements || []), newElement];
    if (onChangeDocument) {
      onChangeDocument({ ...doc, elements: newElements });
    }
    setEditorMode("move");
    setSelectedElementIds([newId]);
  };

    const updateSelectedElementStyle = (styleKey: string, styleValue: string) => {
    if (selectedElementIds.length === 0) return;
    const updated = (doc.elements || []).map(el => {
      if (selectedElementIds.includes(el.id)) {
        let newContent = el.content;
        if (styleKey === "color" && el.type === "shape") {
           // update SVG text fill specifically
           newContent = updateSvgTextColor(el.content, styleValue);
        }
        if (styleKey === "shape-bg-color" && el.type === "shape") {
           // update SVG outer background rect fill specifically
           newContent = updateSvgBgColor(el.content, styleValue);
        }
        if (styleKey === "border-color" && el.type === "shape") {
           // update SVG stroke globally
           newContent = el.content.replace(/stroke="[^"]*"/g, `stroke="${styleValue}"`);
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
          return { ...el, fontFamily: styleValue, content: updatedSvg };
        }
        if (styleKey === "font-size") return { ...el, fontSize: parseInt(styleValue) };
        if (styleKey === "bold") return { ...el, fontWeight: el.fontWeight === "bold" ? "normal" : "bold" };
        if (styleKey === "italic") return { ...el, fontStyle: el.fontStyle === "italic" ? "normal" : "italic" };
        if (styleKey === "underline") return { ...el, textDecoration: el.textDecoration === "underline" ? "none" : "underline" };
        if (styleKey === "color") return { ...el, color: styleValue, content: newContent };
        if (styleKey === "border-color") return { ...el, content: newContent };
        if (styleKey === "element-background-color") return { ...el, backgroundColor: styleValue };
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
        if (styleKey === "element-border-color") return { ...el, borderColor: styleValue };
        if (styleKey === "element-border-width") return { ...el, borderWidth: parseInt(styleValue) };
        if (styleKey === "element-border-radius") return { ...el, borderRadius: parseInt(styleValue) };
        if (styleKey === "element-opacity") return { ...el, opacity: parseInt(styleValue) };
        if (styleKey === "width-adjust") {
           const pageWidth = 800;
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
        if (styleKey === "z-index-back") return { ...el, zIndex: Math.max(0, (el.zIndex || 20) - 10) };
        if (styleKey === "z-index-front") return { ...el, zIndex: (el.zIndex || 20) + 10 };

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
    const updated = (doc.elements || []).filter(el => !selectedElementIds.includes(el.id));
    if (onChangeDocument) {
      onChangeDocument({ ...doc, elements: updated });
    }
    setSelectedElementIds([]);
  };

  const duplicateSelectedElement = (e: React.MouseEvent | React.PointerEvent) => {
    e.stopPropagation();
    if (selectedElementIds.length !== 1) return;
    const selectedId = selectedElementIds[0];
    const target = (doc.elements || []).find(el => el.id === selectedId);
    if (!target) return;

    const newId = `el_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const duplicated: DocumentElement = {
      ...target,
      id: newId,
      x: Math.min(90, target.x + 4),
      y: Math.min(90, target.y + 3),
      zIndex: (target.zIndex || 20) + 1,
    };

    const newElements = [...(doc.elements || []), duplicated];
    if (onChangeDocument) {
      onChangeDocument({ ...doc, elements: newElements });
    }
    setSelectedElementIds([newId]);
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
    const pageWidth = 800;
    const pageHeight = 1122;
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

  
  
  const activePinchRef = useRef<{ id: string, type: 'element' | 'signature', initialDist: number, initialAngle: number, initialRotation: number, initialW: number, initialH: number } | null>(null);
  const pinchRafRef = useRef<number | null>(null);

  useEffect(() => {
    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        const target = e.target as HTMLElement;
        const elNode = target.closest('[id^="canvas-element-"]');
        const sigNode = target.closest('[id^="canvas-sig-"]');
        
        let id: string | null = null;
        let type: 'element' | 'signature' | null = null;
        let startW = 0;
        let startH = 0;
        let startRot = 0;

        if (elNode) {
           id = elNode.id.replace('canvas-element-', '');
           const el = (doc.elements || []).find(e => e.id === id);
           if (el) {
              type = 'element';
              startW = el.width || 100;
              startH = el.height || 100;
              startRot = el.rotation || 0;
              setSelectedElementIds([id]);
              setEditorMode("move");
           }
        } else if (sigNode) {
           id = sigNode.id.replace('canvas-sig-', '');
           const sig = doc.signatures.find(s => s.id === id);
           if (sig) {
              type = 'signature';
              startW = sig.width || 100;
              startH = sig.height || 100;
              startRot = sig.rotation || 0;
              setSelectedSigId(id);
              setEditorMode("move");
           }
        }

        if (id && type) {
            const touch1 = e.touches[0];
            const touch2 = e.touches[1];
            const dist = Math.hypot(touch1.clientX - touch2.clientX, touch1.clientY - touch2.clientY);
            const angle = Math.atan2(touch2.clientY - touch1.clientY, touch2.clientX - touch1.clientX) * (180 / Math.PI);
            activePinchRef.current = { id, type, initialDist: dist, initialAngle: angle, initialRotation: startRot, initialW: startW, initialH: startH };
            e.preventDefault();
        }
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && activePinchRef.current) {
        e.preventDefault();
        const { id, type, initialDist, initialAngle, initialRotation, initialW, initialH } = activePinchRef.current;
        const touch1 = e.touches[0];
        const touch2 = e.touches[1];
        const currentDist = Math.hypot(touch1.clientX - touch2.clientX, touch1.clientY - touch2.clientY);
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

    window.addEventListener('touchstart', handleTouchStart, { capture: true, passive: false });
    window.addEventListener('touchmove', handleTouchMove, { capture: true, passive: false });
    window.addEventListener('touchend', handleTouchEnd, { capture: true });
    window.addEventListener('touchcancel', handleTouchEnd, { capture: true });

    return () => {
      window.removeEventListener('touchstart', handleTouchStart, { capture: true } as any);
      window.removeEventListener('touchmove', handleTouchMove, { capture: true } as any);
      window.removeEventListener('touchend', handleTouchEnd, { capture: true } as any);
      window.removeEventListener('touchcancel', handleTouchEnd, { capture: true } as any);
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

    const elNode = document.getElementById(`canvas-element-${id}`) || document.getElementById(`canvas-sig-${id}`);
    if (!elNode) return;

    const rect = elNode.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;

    let rafId: number | null = null;
    let pendingDegree: number | null = null;

    const onPointerMove = (moveEvent: PointerEvent) => {
      moveEvent.preventDefault();
      const rad = Math.atan2(moveEvent.clientY - centerY, moveEvent.clientX - centerX);
      let deg = rad * (180 / Math.PI) + 90;
      if (deg < 0) deg += 360;
      deg = deg % 360;

      if (moveEvent.shiftKey) {
        deg = Math.round(deg / 15) * 15;
      } else {
        deg = Math.round(deg * 2) / 2; // Smooth 0.5 deg step
      }

      const now = Date.now();
      const snapThreshold = 3;
      const snapAngles = [0, 90, 180, 270, 360];
      
      let isSnappedAngles = false;
      let targetSnapDeg = deg;
      
      for (const angle of snapAngles) {
        if (Math.abs(deg - angle) < snapThreshold) {
          isSnappedAngles = true;
          targetSnapDeg = angle === 360 ? 0 : angle;
          break;
        }
      }

      if (isSnappedAngles) {
        if (snapLockRef.current.rotLockDeg !== targetSnapDeg) {
           snapLockRef.current.rotLockTime = now;
           snapLockRef.current.rotLockDeg = targetSnapDeg;
           if (navigator.vibrate) navigator.vibrate(50);
        }
      }

      if (snapLockRef.current.rotLockDeg !== -1 && (now - snapLockRef.current.rotLockTime < 4000)) {
        if (isSnappedAngles && targetSnapDeg === snapLockRef.current.rotLockDeg) {
           deg = targetSnapDeg;
        } else if (Math.abs(deg - snapLockRef.current.rotLockDeg) < 15) {
           deg = snapLockRef.current.rotLockDeg;
        } else {
           snapLockRef.current.rotLockDeg = -1;
        }
      } else {
         snapLockRef.current.rotLockDeg = -1;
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
    
    if (type === 'element') {
       const el = (doc.elements || []).find(e => e.id === id);
       if (el) { 
         startW = el.width || 100; 
         startH = el.height || 100; 
         startElX = el.x || 0;
         startElY = el.y || 0;
         rotation = el.rotation || 0;
       }
    } else {
       const sig = doc.signatures.find(s => s.id === id);
       if (sig) { 
         startW = sig.width || 100; 
         startH = sig.height || 100; 
         startElX = sig.x || 0;
         startElY = sig.y || 0;
         rotation = sig.rotation || 0;
       }
    }
    
    if (startW === 0 || startH === 0) return;

    const startXPx = (startElX / 100) * 800;
    const startYPx = (startElY / 100) * 1122;

    const rad = (rotation * Math.PI) / 180;
    const cosR = Math.cos(-rad);
    const sinR = Math.sin(-rad);
    const cosPosR = Math.cos(rad);
    const sinPosR = Math.sin(rad);

    const c0X = startXPx + startW / 2;
    const c0Y = startYPx + startH / 2;

    let rafId: number | null = null;
    let pendingUpdate: { newW: number; newH: number; newX: number; newY: number } | null = null;

    const onPointerMove = (moveEvent: PointerEvent) => {
      moveEvent.preventDefault();
      const deltaX = (moveEvent.clientX - startX) / zoom;
      const deltaY = (moveEvent.clientY - startY) / zoom;
      
      const localDx = deltaX * cosR - deltaY * sinR;
      const localDy = deltaX * sinR + deltaY * cosR;

      let dW = 0;
      let dH = 0;

      if (handle.includes('e')) {
        dW = localDx;
      } else if (handle.includes('w')) {
        dW = -localDx;
      }

      if (handle.includes('s')) {
        dH = localDy;
      } else if (handle.includes('n')) {
        dH = -localDy;
      }

      const newW = Math.max(20, startW + dW);
      const newH = Math.max(20, startH + dH);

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

      const newX = Math.max(0, Math.min(95, (newXPx / 800) * 100));
      const newY = Math.max(0, Math.min(95, (newYPx / 1122) * 100));

      pendingUpdate = { newW, newH, newX, newY };

      if (rafId === null) {
        rafId = requestAnimationFrame(() => {
          rafId = null;
          if (!pendingUpdate) return;
          const { newW, newH, newX, newY } = pendingUpdate;

          if (type === 'element') {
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
                }
                return { 
                  ...el, 
                  width: newW, 
                  height: newH, 
                  x: newX, 
                  y: newY, 
                  content: newContent 
                };
              }
              return el;
            });
            if (onChangeDocument) onChangeDocument({ ...doc, elements: updated });
          } else {
            const updated = doc.signatures.map(s => s.id === id ? { ...s, width: newW, height: newH, x: newX, y: newY } : s);
            if (onChangeDocument) onChangeDocument({ ...doc, signatures: updated });
          }
        });
      }
    };

    const onPointerUp = (upEvent: PointerEvent) => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (pendingUpdate) {
        const { newW, newH, newX, newY } = pendingUpdate;
        if (type === 'element') {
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
              }
              return { ...el, width: newW, height: newH, x: newX, y: newY, content: newContent };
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
    
    const relativeX = (clientX - rect.left) / zoom;
    const relativeY = (clientY - rect.top) / zoom;

    const xPx = (el.x / 100) * 800;
    const yPx = (el.y / 100) * 1122;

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

      const relativeX = (e.clientX - rect.left) / zoom;
      const relativeY = (e.clientY - rect.top) / zoom;

      const newXpx = relativeX - elementDragOffset.x;
      const newYpx = relativeY - elementDragOffset.y;
      
      const pageWidth = 800;
      const pageHeight = 1122;
      
      let xPercent = (newXpx / pageWidth) * 100;
      let yPercent = (newYpx / pageHeight) * 100;

      let vSnapped = false;
      let hSnapped = false;
      
      const elementCenterXPercent = xPercent + ((targetElement.width / pageWidth) * 100) / 2;
      const elementCenterYPercent = yPercent + ((targetElement.height / pageHeight) * 100) / 2;
      
      if (Math.abs(elementCenterXPercent - 50) < 2) {
        xPercent = 50 - ((targetElement.width / pageWidth) * 100) / 2;
        vSnapped = true;
      }
      if (Math.abs(elementCenterYPercent - 50) < 2) {
        yPercent = 50 - ((targetElement.height / pageHeight) * 100) / 2;
        hSnapped = true;
      }

      setShowVGuide(vSnapped);
      setShowHGuide(hSnapped);

      const widthPercent = (targetElement.width / pageWidth) * 100;
      const heightPercent = (targetElement.height / pageHeight) * 100;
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
      const clientX = e.touches[0].clientX;
      const clientY = e.touches[0].clientY;

      const relativeX = (clientX - rect.left) / zoom;
      const relativeY = (clientY - rect.top) / zoom;

      const newXpx = relativeX - elementDragOffset.x;
      const newYpx = relativeY - elementDragOffset.y;

      let xPercent = (newXpx / 800) * 100;
      let yPercent = (newYpx / 1122) * 100;

      const widthPercent = (targetElement.width / 800) * 100;
      const heightPercent = (targetElement.height / 1122) * 100;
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
    const pageWidth = 800;
    const pageHeight = 1122;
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
    
    const pageWidth = 800;
    const pageHeight = 1122;
    
    let x = transform.x;
    let y = transform.y;
    
    const isElement = active.data.current.type === 'element';
    const obj = isElement ? active.data.current.element : active.data.current.signature;
    
    const startXpx = (obj.x / 100) * pageWidth;
    const startYpx = (obj.y / 100) * pageHeight;
    const width = obj.width || 0;
    const height = obj.height || 0;
    
    if (snapEnabled) {
      const snapThreshold = 15;
      
      let newXpx = startXpx + x / zoom;
      let newYpx = startYpx + y / zoom;
      
      const centerX = newXpx + width / 2;
      const centerY = newYpx + height / 2;
      
      const now = Date.now();
      let snappedX = false;
      let snappedY = false;
      let targetXpx = newXpx;
      let targetYpx = newYpx;
      
      if (Math.abs(centerX - pageWidth / 2) < snapThreshold) {
         targetXpx = pageWidth / 2 - width / 2;
         snappedX = true;
      } else if (Math.abs(newXpx - 64) < snapThreshold) {
         targetXpx = 64;
         snappedX = true;
      } else if (Math.abs(newXpx + width - (pageWidth - 64)) < snapThreshold) {
         targetXpx = pageWidth - 64 - width;
         snappedX = true;
      }
      
      if (Math.abs(centerY - pageHeight / 2) < snapThreshold) {
         targetYpx = pageHeight / 2 - height / 2;
         snappedY = true;
      } else if (Math.abs(newYpx - 64) < snapThreshold) {
         targetYpx = 64;
         snappedY = true;
      } else if (Math.abs(newYpx + height - (pageHeight - 64)) < snapThreshold) {
         targetYpx = pageHeight - 64 - height;
         snappedY = true;
      }

      if (snappedX || snappedY) {
        if (snapLockRef.current.moveLockX !== targetXpx || snapLockRef.current.moveLockY !== targetYpx) {
           snapLockRef.current.moveLockTime = now;
           snapLockRef.current.moveLockX = targetXpx;
           snapLockRef.current.moveLockY = targetYpx;
           if (navigator.vibrate) navigator.vibrate(50);
        }
      }

      const lockDuration = 2000;
      const escapeThreshold = 50; // allow escape if pulled hard

      if (snapLockRef.current.moveLockTime > 0 && (now - snapLockRef.current.moveLockTime < lockDuration)) {
         if (snappedX && targetXpx === snapLockRef.current.moveLockX) {
            newXpx = targetXpx;
         } else if (Math.abs(newXpx - snapLockRef.current.moveLockX) < escapeThreshold) {
            newXpx = snapLockRef.current.moveLockX;
         } else {
            snapLockRef.current.moveLockX = -1; // escaped X
         }

         if (snappedY && targetYpx === snapLockRef.current.moveLockY) {
            newYpx = targetYpx;
         } else if (Math.abs(newYpx - snapLockRef.current.moveLockY) < escapeThreshold) {
            newYpx = snapLockRef.current.moveLockY;
         } else {
            snapLockRef.current.moveLockY = -1; // escaped Y
         }
      } else {
         snapLockRef.current.moveLockX = -1;
         snapLockRef.current.moveLockY = -1;
         newXpx = snappedX ? targetXpx : newXpx;
         newYpx = snappedY ? targetYpx : newYpx;
      }

      x = (newXpx - startXpx) * zoom;
      y = (newYpx - startYpx) * zoom;
    }

    // Relaxed limits to prevent snapping to corners if width/height are miscalculated
    const limitMinX = -startXpx * zoom;
    const limitMaxX = Math.max(limitMinX, (pageWidth - startXpx) * zoom);
    const limitMinY = -startYpx * zoom;
    const limitMaxY = Math.max(limitMinY, (pageHeight - startYpx) * zoom);
    
    x = Math.max(limitMinX - 100, Math.min(limitMaxX + 100, x));
    y = Math.max(limitMinY - 100, Math.min(limitMaxY + 100, y));
    
    return { ...transform, x, y };
  };

  
  
  return (
    <DndContext sensors={sensors} onDragEnd={handleDragEnd} onDragMove={handleDragMove} modifiers={[customDragModifier]}>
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
      <div 
        className="flex items-center space-x-3 px-3 md:px-6 py-2.5 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 shrink-0 overflow-x-auto scrollbar-none max-w-full relative z-30 w-full touch-pan-x cursor-grab active:cursor-grabbing"
        style={{ WebkitOverflowScrolling: 'touch' }}
        onWheel={(e) => {
          if (e.deltaY !== 0 && !e.shiftKey) {
            e.currentTarget.scrollLeft += e.deltaY;
          }
        }}
      >
        <div className="flex items-center space-x-2 md:space-x-3 shrink-0">
          {leftToolbarControls}


        </div>
        
        <div className="flex items-center space-x-2 md:space-x-3 shrink-0 ml-auto">
          {/* Mode Toggle Group */}
          {!isPreviewMode && (
            <div className="flex items-center bg-slate-100 p-1 rounded-lg border border-slate-200 mr-1">
              <button
                onClick={() => setEditorMode("edit")}
                className={`flex items-center space-x-1 px-2.5 py-1 rounded-md transition-all text-xs font-bold uppercase tracking-wider ${
                  editorMode === "edit"
                    ? "bg-white text-blue-600 shadow-sm"
                    : "text-slate-600 hover:text-slate-950"
                }`}
                title={t("Modifier le texte normalement", "Modifier le texte normalement")}
              >
                <FileText size={13} />
                <span className="hidden md:inline">Édition</span>
              </button>
              <button
                onClick={() => setEditorMode("move")}
                className={`flex items-center space-x-1 px-2.5 py-1 rounded-md transition-all text-xs font-bold uppercase tracking-wider ${
                  editorMode === "move"
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "text-slate-600 hover:text-slate-950"
                }`}
                title={t("Déplacer les blocs de texte n'importe où", "Déplacer les blocs de texte n'importe où")}
              >
                <Move size={13} />
                <span className="hidden md:inline">Déplacement</span>
              </button>
            </div>
          )}

          {/* Contrôles de Zoom (Déplacés de bas en haut et stylisés de façon assortie) */}
          
          <div className="flex items-center bg-slate-100 p-1 rounded-lg border border-slate-200 mr-1 shadow-sm">
            <button 
              onClick={() => setZoom(z => Math.max(0.1, z - 0.1))} 
              className="w-7 h-7 flex items-center justify-center rounded-md hover:bg-white hover:text-blue-600 hover:shadow-sm text-slate-600 font-bold transition-all cursor-pointer shrink-0"
              title={t("Zoom arrière", "Zoom arrière")}
            >
              <Minus size={13} />
            </button>
            <input 
              type="range" 
              min="0.1" max="3" step="0.05" 
              value={zoom} 
              onChange={(e) => setZoom(parseFloat(e.target.value))}
              className="w-20 sm:w-24 accent-blue-600 h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer mx-2"
              title={`Zoom ${Math.round(zoom * 100)}%`}
            />
            <span className="text-[10px] sm:text-xs font-extrabold text-slate-700 text-right select-none shrink-0 mr-1" style={{ minWidth: "40px" }}>
              {Math.round(zoom * 100)}%
            </span>
            <button 
              onClick={() => setZoom(z => Math.min(3, z + 0.1))} 
              className="w-7 h-7 flex items-center justify-center rounded-md hover:bg-white hover:text-blue-600 hover:shadow-sm text-slate-600 font-bold transition-all cursor-pointer shrink-0"
              title={t("Zoom avant", "Zoom avant")}
            >
              <Plus size={13} />
            </button>
            <div className="h-4 w-[1px] bg-slate-200 mx-1.5" />
            <button 
              onClick={() => setZoom(1)} 
              className="px-2 h-7 flex items-center justify-center rounded-md hover:bg-white hover:shadow-sm text-slate-500 hover:text-slate-950 text-xs font-extrabold uppercase tracking-wider transition-all cursor-pointer"
              title={t("Réinitialiser le zoom", "Réinitialiser le zoom")}
            >
              Reset
            </button>
          </div>

          {/* Undo / Redo Actions Group */}
          {!isPreviewMode && (
            <div className="flex items-center bg-slate-100 p-1 rounded-lg border border-slate-200 mr-1">
              <button
                onClick={handleUndo}
                disabled={historyPointer <= 0}
                className={`flex items-center justify-center p-1.5 rounded-md transition-all text-xs font-bold ${
                  historyPointer > 0
                    ? "text-slate-700 hover:bg-white hover:text-blue-600 cursor-pointer"
                    : "text-slate-300 cursor-not-allowed"
                }`}
                title={t("Annuler (Ctrl+Z)", "Annuler (Ctrl+Z)")}
              >
                <Undo size={14} />
              </button>
              <button
                onClick={handleRedo}
                disabled={historyPointer >= history.length - 1}
                className={`flex items-center justify-center p-1.5 rounded-md transition-all text-xs font-bold ${
                  historyPointer < history.length - 1
                    ? "text-slate-700 hover:bg-white hover:text-blue-600 cursor-pointer"
                    : "text-slate-300 cursor-not-allowed"
                }`}
                title={t("Rétablir (Ctrl+Y)", "Rétablir (Ctrl+Y)")}
              >
                <Redo size={14} />
              </button>
            </div>
          )}

          {/* Saisie Vocale Button 🎙️ - Single Button in Editor Toolbar */}
          {!isPreviewMode && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={handleToggleVoice}
              className={`p-1.5 rounded-lg border transition-all cursor-pointer mr-1 ${
                isVoiceListening
                  ? "bg-red-500 text-white border-red-600 shadow-md animate-pulse"
                  : "bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200"
              }`}
              title={
                isVoiceListening
                  ? "Saisie vocale active (Cliquer pour arrêter)"
                  : "Saisie vocale intelligente (Dictée)"
              }
            >
              <Mic size={16} className={isVoiceListening ? "animate-bounce" : ""} />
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
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={handlePlaySpeak}
                            className="p-1 rounded hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer flex items-center space-x-1 px-2"
                            title="Lire tout le document"
                          >
                            <Play size={14} /> <span className="text-[10px] font-bold">TOUT LIRE</span>
                          </button>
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



          {!isPreviewMode && (
            <button
              onClick={handleAddPage}
              className="flex items-center space-x-1.5 px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white rounded-md transition-colors text-xs font-bold shadow-sm"
              title={t("Ajouter une page", "Ajouter une page")}
            >
              <PlusCircle size={14} />
              <span className="hidden sm:inline">Ajouter Page</span>
              <span className="inline sm:hidden">+ Page</span>
            </button>
          )}

          {!isPreviewMode && (
            
            <>
            <button
              onClick={() => handleRepaginate()}
              className="flex items-center space-x-1.5 px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-md transition-colors text-xs font-bold shadow-sm"
              title={t("Répartir automatiquement le texte qui dépasse sur de nouvelles pages", "Répartir automatiquement le texte qui dépasse sur de nouvelles pages")}
            >
              <Sparkles size={14} />
              <span className="hidden sm:inline">Répartir le Texte</span>
              <span className="inline sm:hidden">Répartir</span>
            </button>
            
            <button
              onClick={handleCorrectDocument}
              disabled={isCorrecting}
              className={`flex items-center space-x-1.5 px-3 py-1.5 ${isCorrecting ? 'bg-emerald-400' : 'bg-emerald-600 hover:bg-emerald-700'} text-white rounded-md transition-colors text-xs font-bold shadow-sm`}
              title={t("Corriger automatiquement les fautes d'orthographe et de grammaire de tout le document", "Corriger automatiquement les fautes d'orthographe et de grammaire de tout le document")}
            >
              {isCorrecting ? <Loader2 size={14} className="animate-spin" /> : <SpellCheck size={14} />}
              <span className="hidden sm:inline">Correcteur</span>
              <span className="inline sm:hidden">Corriger</span>
            </button>
            <button
              onClick={() => setIsPageSorterOpen(true)}

              className="flex items-center space-x-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-md transition-colors text-xs font-bold shadow-sm"
              title={t("Trier et réorganiser l'ordre des pages", "Trier et réorganiser l'ordre des pages")}
            >
              <ListOrdered size={14} />
              <span className="hidden sm:inline">Trier les Pages</span>
              <span className="inline sm:hidden">Trier</span>
            </button>

            </>
          )}

          
          {/* Flipbook Mode Button */}
          {!isPreviewMode && (
            <button
              onClick={() => setShowFlipbook(true)}
              className="flex items-center space-x-1.5 px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-md transition-colors border border-indigo-200 text-xs font-bold cursor-pointer shadow-sm mr-1"
              title="Ouvrir le lecteur Flipbook interactif"
            >
              <BookOpen size={14} />
              <span className="hidden sm:inline">Flipbook</span>
            </button>
          )}

          {/* Cover Generation Button */}
          {!isPreviewMode && (
            <button
              onClick={openCoverModal}
              disabled={isGeneratingCover}
              className={`flex items-center space-x-1.5 px-3 py-1.5 ${isGeneratingCover ? 'bg-amber-100 text-amber-600' : 'bg-gradient-to-r from-amber-100 to-orange-100 hover:from-amber-200 hover:to-orange-200 text-amber-800'} rounded-md transition-colors border border-amber-200 text-xs font-bold cursor-pointer shadow-sm mr-1`}
              title={t("Générer ou choisir une page de couverture", "Générer ou choisir une page de couverture")}
            >
              {isGeneratingCover ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
              <span className="hidden sm:inline">{doc.coverImage ? "Changer Couverture" : "Couverture IA"}</span>
              <span className="inline sm:hidden">{doc.coverImage ? "Change." : "Couv. IA"}</span>
            </button>
          )}
          {isPreviewMode ? (
            <button
              onClick={() => setIsPreviewMode(false)}
              className="flex items-center space-x-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md transition-colors border border-slate-300 text-xs font-bold"
            >
              <X size={14} />
              <span className="hidden sm:inline">Fermer l'aperçu</span>
              <span className="inline sm:hidden">Fermer</span>
            </button>
          ) : (
            <>
              <button
                onClick={() => setIsPreviewMode(true)}
                className="flex items-center space-x-1.5 px-3 py-1.5 bg-slate-50 hover:bg-slate-100 text-slate-700 rounded-md transition-colors border border-slate-200 text-xs font-bold"
              >
              <Eye size={14} />
              <span>{t("Aperçu", "Aperçu")}</span>
            </button>
            <button
              onClick={() => setIsDraftMode(!isDraftMode)}
              className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-md transition-colors border text-xs font-bold ${isDraftMode ? 'bg-indigo-100 border-indigo-300 text-indigo-700' : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700'}`}
              title="Mode Brouillon (Guides de coupe et marges)"
            >
              <Crop size={14} />
              <span className="hidden sm:inline">Brouillon</span>
            </button>
            </>
          )}

          <button
            onClick={() => window.print()}
            className="flex items-center space-x-1.5 px-3 py-1.5 bg-slate-50 hover:bg-slate-100 text-slate-700 rounded-md transition-colors border border-slate-200 text-xs font-bold cursor-pointer"
            title={t("Imprimer le document ou enregistrer en PDF via le navigateur", "Imprimer le document ou enregistrer en PDF via le navigateur")}
          >
            <Printer size={14} />
            <span className="hidden sm:inline">Imprimer</span>
            <span className="inline sm:hidden">Imprimer</span>
          </button>

          <div className="flex items-center gap-1.5">
              {isExporting && (
                <button
                  onClick={() => { abortExportRef.current = true; setIsExporting(false); setExportProgress(null); }}
                  className="flex items-center space-x-1 px-2 py-1.5 bg-red-100 hover:bg-red-200 text-red-600 rounded-md transition-colors text-xs font-bold shadow-sm cursor-pointer"
                  title={t("Annuler le téléchargement", "Annuler le téléchargement")}
                >
                  <X size={14} />
                </button>
              )}
              <ExportMenu 
                onExport={handleExport}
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

      {/* Helper notice if stamp active */}
      {activeSignatureId && (
        <div className="bg-gradient-to-r from-blue-50 to-indigo-50 border-b border-blue-200 py-1.5 px-4 shrink-0 z-10 flex items-center justify-between gap-3 animate-fade-in shadow-sm w-full select-none">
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
                <span>{t("✓ Valider & Fixer", "✓ Valider & Fixer")}</span>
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
                title={t("Importer un modèle de page personnalisé (.json)", "Importer un modèle de page personnalisé (.json)")}
              >
                <Upload size={11} className="text-slate-500" />
                <span>{t("Importer Modèle", "Importer Modèle")}</span>
              </button>

              <button
                type="button"
                onClick={() => {}}
                className="h-8 px-3 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-bold rounded-lg transition-all flex items-center space-x-1.5 cursor-pointer shadow-sm whitespace-nowrap"
                title={t("Exporter cette page et ses éléments comme modèle personnalisé (.json)", "Exporter cette page et ses éléments comme modèle personnalisé (.json)")}
              >
                <FileDown size={11} className="text-slate-500" />
                <span>{t("Télécharger Modèle", "Télécharger Modèle")}</span>
              </button>

              
              <button
                type="button"
                onClick={() => handleExport('pdf-current' as any)}
                className="h-8 px-3 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold rounded-lg transition-all flex items-center space-x-1.5 shadow-sm cursor-pointer whitespace-nowrap"
                title={t("Télécharger la page", "Télécharger la page")}
              >
                <FileDown size={11} className="text-rose-500" />
                <span className="hidden sm:inline">PDF</span>
              </button>
              <button
                type="button"
                onClick={() => handleExport('png-current')}
                className="h-8 px-3 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-bold rounded-lg transition-all flex items-center space-x-1.5 shadow-sm cursor-pointer whitespace-nowrap"
                title={t("Télécharger l'image de la page", "Télécharger l'image de la page")}
              >
                <ImageIcon size={11} className="text-blue-500" />
                <span className="hidden sm:inline">PNG</span>
              </button>

            </div>

          </div>
        </div>
      )}



      {/* Unified Fixed Barre de Saisie at the top of the document page editor */}
      {!isPreviewMode && (() => {
        const selectedElement = selectedElementIds.length === 1 
          ? (doc.elements || []).find(e => e.id === selectedElementIds[0])
          : null;
        
        // Mode 1: Canva Element is selected
        if (selectedElement) {
          const isText = selectedElement.type === "text";
          const isShapeWithText = selectedElement.type === "shape" && selectedElement.content.includes("<text");
          const isShape = selectedElement.type === "shape";
          const isImage = selectedElement.type === "image";
          const isTable = selectedElement.type === "table";
          
          return (
            <div 
              className="bg-gradient-to-r from-blue-50/80 to-indigo-50/80 border-b border-blue-200 py-2 px-4 shrink-0 flex items-center justify-between gap-3 animate-fade-in z-20 shadow-xs w-full select-none overflow-x-auto scrollbar-thin scrollbar-thumb-slate-300 touch-pan-x"
              onWheel={(e) => {
                if (e.deltaY !== 0 && !e.shiftKey) {
                  e.currentTarget.scrollLeft += e.deltaY;
                }
              }}
            >
              <div className="flex items-center gap-2 shrink-0 py-0.5">
                {/* Element Badge & Lock Button */}
                <div className="flex items-center gap-1.5 bg-white border border-blue-200 rounded-lg px-2 py-1 shadow-2xs shrink-0">
                  <span className="flex h-2 w-2 rounded-full bg-blue-500 animate-pulse shrink-0" />
                  <span className="text-xs font-extrabold text-blue-900 uppercase tracking-wider whitespace-nowrap">
                    {isText ? "✍️ Texte" : isImage ? "🖼️ Image" : isTable ? "📊 Tableau" : "🎨 Forme"}
                  </span>
                  <button
                    onClick={() => updateSelectedElementStyle("isLocked", selectedElement.isLocked ? "false" : "true")}
                    className={`ml-1 px-1.5 py-0.5 rounded text-[10px] font-bold flex items-center gap-1 border transition-colors cursor-pointer ${selectedElement.isLocked ? 'text-amber-700 bg-amber-50 border-amber-300' : 'text-slate-600 bg-slate-50 border-slate-200 hover:bg-slate-100'}`}
                    title={selectedElement.isLocked ? "Déverrouiller la position" : "Verrouiller la position"}
                  >
                    {selectedElement.isLocked ? "🔒 Lock" : "🔓 Unlocked"}
                  </button>
                </div>


                
                {/* Main Content Input */}
                {isText ? (
                  <input
                    type="text"
                    value={selectedElement.content}
                    onChange={(e) => {
                      const updated = (doc.elements || []).map(eEl => eEl.id === selectedElement.id ? { ...eEl, content: e.target.value } : eEl);
                      if (onChangeDocument) onChangeDocument({ ...doc, elements: updated });
                    }}
                    onFocus={() => setIsEditingText(true)}
                    onBlur={() => setIsEditingText(false)}
                    className="w-56 lg:w-72 bg-white border border-blue-200 text-slate-900 rounded-lg px-2.5 py-1 text-xs outline-none focus:ring-2 focus:ring-blue-500 font-semibold shadow-2xs transition-all shrink-0"
                    placeholder={t("Saisissez votre texte...", "Saisissez votre texte...")}
                    autoFocus
                  />
                ) : isShapeWithText ? (
                  (() => {
                    const texts = getSvgTexts(selectedElement.content);
                    return (
                      <div className="flex items-center gap-1.5 shrink-0">
                        {texts.map((t, idx) => (
                          <input
                            key={idx}
                            type="text"
                            value={t}
                            onChange={(e) => {
                              const updatedContent = updateSvgTextAt(selectedElement.content, idx, e.target.value);
                              const updated = (doc.elements || []).map(eEl => eEl.id === selectedElement.id ? { ...eEl, content: updatedContent } : eEl);
                              if (onChangeDocument) onChangeDocument({ ...doc, elements: updated });
                            }}
                            onFocus={() => setIsEditingText(true)}
                            onBlur={() => setIsEditingText(false)}
                            className="w-28 bg-white border border-blue-200 text-slate-900 rounded-lg px-2 py-1 text-xs outline-none focus:ring-2 focus:ring-blue-500 font-semibold shadow-2xs transition-all"
                            placeholder={`Texte ${idx + 1}`}
                          />
                        ))}
                      </div>
                    );
                  })()
                ) : null}

                {/* Font & Formatting Controls for Text or Shape with Text */}
                {(isText || isShapeWithText) && (
                  <>
                    {/* Font Family selector */}
                    <select
                      onChange={(e) => updateSelectedElementStyle("font-family", e.target.value)}
                      className="bg-white border border-slate-200 text-slate-800 text-[11px] font-bold rounded-lg px-2 py-1 outline-none cursor-pointer h-8 shrink-0"
                      value={selectedElement.fontFamily || "Inter"}
                    >
                      <option value="Inter">Inter</option>
                      <option value="Space Grotesk">Space Grotesk</option>
                      <option value="Playfair Display">Playfair Display</option>
                      <option value="JetBrains Mono">JetBrains Mono</option>
                      <option value="Montserrat">Montserrat</option>
                      <option value="Lora">Lora</option>
                      <option value="Cinzel">Cinzel</option>
                      <option value="Impact">Impact</option>
                      <optgroup label="✍️ Polices Manuscrites">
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

                    {/* Font Size decrease/increase */}
                    <div className="flex items-center bg-white border border-slate-200 rounded-lg h-8 overflow-hidden shrink-0">
                      <button
                        onClick={() => updateSelectedElementStyle("font-size", String(Math.max(8, (selectedElement.fontSize || 16) - 1.6)))}
                        className="w-7 h-full flex items-center justify-center hover:bg-slate-100 text-slate-600 border-r border-slate-100 cursor-pointer"
                        title={t("Diminuer la taille", "Diminuer la taille")}
                      >
                        <Minus size={11} />
                      </button>
                      <span className="text-[11px] font-extrabold text-slate-700 select-none w-[44px] text-center flex justify-center items-center shrink-0 overflow-hidden">
                        {Math.round(((selectedElement.fontSize || 16) / 16) * 100)}%
                      </span>
                      <button
                        onClick={() => updateSelectedElementStyle("font-size", String(Math.min(120, (selectedElement.fontSize || 16) + 1.6)))}
                        className="w-7 h-full flex items-center justify-center hover:bg-slate-100 text-slate-600 border-l border-slate-100 cursor-pointer"
                        title={t("Augmenter la taille", "Augmenter la taille")}
                      >
                        <Plus size={11} />
                      </button>
                    </div>

                    {/* Bold/Italic/Underline */}
                    <div className="flex items-center bg-white border border-slate-200 rounded-lg h-8 p-0.5 shrink-0">
                      <button
                        onClick={() => updateSelectedElementStyle("bold", "")}
                        className={`w-7 h-7 flex items-center justify-center rounded-md transition-colors cursor-pointer ${selectedElement.fontWeight === "bold" ? "bg-blue-100 text-blue-700 font-extrabold" : "hover:bg-slate-100 text-slate-600"}`}
                        title={t("Gras", "Gras")}
                      >
                        <Bold size={12} />
                      </button>
                      <button
                        onClick={() => updateSelectedElementStyle("italic", "")}
                        className={`w-7 h-7 flex items-center justify-center rounded-md transition-colors cursor-pointer ${selectedElement.fontStyle === "italic" ? "bg-blue-100 text-blue-700 font-extrabold" : "hover:bg-slate-100 text-slate-600"}`}
                        title={t("Italique", "Italique")}
                      >
                        <Italic size={12} />
                      </button>
                      <button
                        onClick={() => updateSelectedElementStyle("underline", "")}
                        className={`w-7 h-7 flex items-center justify-center rounded-md transition-colors cursor-pointer ${selectedElement.textDecoration === "underline" ? "bg-blue-100 text-blue-700 font-extrabold" : "hover:bg-slate-100 text-slate-600"}`}
                        title={t("Souligné", "Souligné")}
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
                            className={`w-7 h-7 flex items-center justify-center rounded-md transition-colors cursor-pointer ${isActive ? "bg-blue-100 text-blue-700 font-extrabold" : "hover:bg-slate-100 text-slate-600"}`}
                            title={`Aligner à ${align === "left" ? "gauche" : align === "center" ? "au centre" : "droite"}`}
                          >
                            <Icon size={12} />
                          </button>
                        );
                      })}
                    </div>

                    {/* Text Color Picker */}
                    <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-lg h-8 px-2 shrink-0">
                      <span className="text-[10px] font-bold text-slate-500 uppercase">Texte:</span>
                      <input
                        type="color"
                        value={selectedElement.color || "#1e293b"}
                        onChange={(e) => {
                          updateSelectedElementStyle("color", e.target.value);
                        }}
                        className="w-5 h-5 rounded cursor-pointer border-0 p-0 overflow-hidden shrink-0"
                      />
                    </div>
                  </>
                )}

                {/* Background & Fill Color (Fond / Arrière-plan) */}
                <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg h-8 px-2 shadow-2xs shrink-0">
                  <span className="text-[10px] font-bold text-slate-500 uppercase">Fond:</span>
                  <input
                    type="color"
                    value={selectedElement.backgroundColor && selectedElement.backgroundColor !== "transparent" ? selectedElement.backgroundColor : "#ffffff"}
                    onChange={(e) => updateSelectedElementStyle("element-background-color", e.target.value)}
                    className="w-5 h-5 rounded cursor-pointer border border-slate-300 p-0 overflow-hidden shrink-0"
                    title={t("Couleur de fond de l'élément", "Couleur de fond de l'élément")}
                  />
                  <div className="flex items-center gap-1">
                    {[
                      { value: "transparent", label: "Aucun" },
                      { value: "#ffffff", label: "Blanc" },
                      { value: "#1e293b", label: "Sombre" },
                      { value: "linear-gradient(135deg, #bf953f 0%, #fcf6ba 50%, #b38728 100%)", label: "✨ Or" },
                      { value: "#f1f5f9", label: "Gris" },
                      { value: "#dbeafe", label: "Bleu" }
                    ].map((item, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => updateSelectedElementStyle("element-background-color", item.value)}
                        className={`w-4 h-4 rounded-full border border-slate-300 transition-transform hover:scale-125 cursor-pointer shrink-0 ${selectedElement.backgroundColor === item.value || (item.value === "transparent" && (!selectedElement.backgroundColor || selectedElement.backgroundColor === "transparent")) ? "ring-2 ring-blue-500" : ""}`}
                        style={{ background: item.value === "transparent" ? "radial-gradient(#94a3b8 1px, transparent 1px) 0 0/4px 4px, #f8fafc" : item.value }}
                        title={item.label}
                      />
                    ))}
                  </div>
                </div>

                {/* Border / Contour */}
                <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg h-8 px-2 shadow-2xs shrink-0">
                  <span className="text-[10px] font-bold text-slate-500 uppercase">Contour:</span>
                  <button
                    type="button"
                    onClick={() => updateSelectedElementStyle("element-border-width", `${Math.max(0, (selectedElement.borderWidth || 0) - 1)}`)}
                    className="w-5 h-5 flex items-center justify-center bg-slate-100 hover:bg-slate-200 rounded text-slate-700 text-xs font-bold cursor-pointer"
                    title={t("Diminuer l'épaisseur", "Diminuer l'épaisseur")}
                  >
                    -
                  </button>
                  <span className="text-[11px] font-mono font-bold text-slate-700 w-5 text-center">{selectedElement.borderWidth || 0}px</span>
                  <button
                    type="button"
                    onClick={() => {
                      if (!selectedElement.borderColor || selectedElement.borderColor === "transparent") {
                        updateSelectedElementStyle("element-border-color", "#1e293b");
                      }
                      updateSelectedElementStyle("element-border-width", `${Math.min(20, (selectedElement.borderWidth || 0) + 1)}`);
                    }}
                    className="w-5 h-5 flex items-center justify-center bg-slate-100 hover:bg-slate-200 rounded text-slate-700 text-xs font-bold cursor-pointer"
                    title={t("Augmenter l'épaisseur", "Augmenter l'épaisseur")}
                  >
                    +
                  </button>
                  <input
                    type="color"
                    value={selectedElement.borderColor && selectedElement.borderColor !== "transparent" ? selectedElement.borderColor : "#1e293b"}
                    onChange={(e) => {
                      updateSelectedElementStyle("element-border-color", e.target.value);
                      if (!selectedElement.borderWidth || selectedElement.borderWidth === 0) {
                        updateSelectedElementStyle("element-border-width", "2");
                      }
                    }}
                    className="w-5 h-5 rounded cursor-pointer border border-slate-300 p-0 overflow-hidden shrink-0"
                    title={t("Couleur du contour", "Couleur du contour")}
                  />
                </div>

                {/* Border Radius */}
                <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg h-8 px-2 shadow-2xs shrink-0">
                  <span className="text-[10px] font-bold text-slate-500 uppercase">Arrondi:</span>
                  <button
                    type="button"
                    onClick={() => updateSelectedElementStyle("element-border-radius", `${Math.max(0, (selectedElement.borderRadius || 0) - 4)}`)}
                    className="w-5 h-5 flex items-center justify-center bg-slate-100 hover:bg-slate-200 rounded text-slate-700 text-xs font-bold cursor-pointer"
                  >
                    -
                  </button>
                  <span className="text-[11px] font-mono font-bold text-slate-700 w-6 text-center">{selectedElement.borderRadius || 0}px</span>
                  <button
                    type="button"
                    onClick={() => updateSelectedElementStyle("element-border-radius", `${Math.min(100, (selectedElement.borderRadius || 0) + 4)}`)}
                    className="w-5 h-5 flex items-center justify-center bg-slate-100 hover:bg-slate-200 rounded text-slate-700 text-xs font-bold cursor-pointer"
                  >
                    +
                  </button>
                  {[0, 8, 20, 999].map((rad) => (
                    <button
                      key={rad}
                      type="button"
                      onClick={() => updateSelectedElementStyle("element-border-radius", `${rad}`)}
                      className={`w-5 h-5 rounded text-[9px] font-bold flex items-center justify-center transition-colors cursor-pointer ${selectedElement.borderRadius === rad ? "bg-blue-600 text-white" : "bg-slate-100 hover:bg-slate-200 text-slate-600"}`}
                      title={`${rad}px`}
                    >
                      {rad === 999 ? "○" : rad}
                    </button>
                  ))}
                </div>

                {/* Opacity */}
                <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg h-8 px-2 shadow-2xs shrink-0">
                  <span className="text-[10px] font-bold text-slate-500 uppercase">Opacité:</span>
                  <input
                    type="range"
                    min="10"
                    max="100"
                    step="5"
                    value={selectedElement.opacity !== undefined ? selectedElement.opacity : 100}
                    onChange={(e) => updateSelectedElementStyle("element-opacity", e.target.value)}
                    className="w-14 h-1 bg-slate-200 rounded appearance-none cursor-pointer accent-blue-600"
                  />
                  <span className="text-[10px] font-mono font-bold text-slate-700 w-7 text-right">{selectedElement.opacity !== undefined ? selectedElement.opacity : 100}%</span>
                </div>

                {/* Rotation */}
                <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg h-8 px-2 shadow-2xs shrink-0">
                  <span className="text-[10px] font-extrabold text-slate-500 uppercase tracking-tight flex items-center gap-1">
                    <RotateCw size={11} className="text-indigo-500" />
                    {(selectedElement.rotation || 0)}°
                  </span>
                  <input
                    type="range"
                    min="0"
                    max="359"
                    value={selectedElement.rotation || 0}
                    onChange={(e) => {
                      const val = parseInt(e.target.value);
                      const updated = (doc.elements || []).map((item: any) => item.id === selectedElement.id ? { ...item, rotation: val } : item);
                      if (onChangeDocument) onChangeDocument({ ...doc, elements: updated });
                    }}
                    className="w-14 accent-blue-600 h-1 bg-slate-200 rounded cursor-pointer"
                    title={t("Ajuster la rotation", "Ajuster la rotation")}
                  />
                  <button
                    type="button"
                    onClick={(e) => rotateElement(selectedElement.id, e)}
                    className="px-1.5 h-6 bg-slate-100 hover:bg-slate-200 rounded text-blue-600 font-bold text-[10px] cursor-pointer transition-colors"
                    title={t("Pivoter de +90°", "Pivoter de +90°")}
                  >
                    +90°
                  </button>
                  {(selectedElement.rotation || 0) !== 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const updated = (doc.elements || []).map((item: any) => item.id === selectedElement.id ? { ...item, rotation: 0 } : item);
                        if (onChangeDocument) onChangeDocument({ ...doc, elements: updated });
                      }}
                      className="px-1.5 h-6 bg-slate-100 hover:bg-slate-200 rounded text-slate-600 font-bold text-[9px] uppercase cursor-pointer transition-colors"
                      title={t("Réinitialiser la rotation à 0°", "Réinitialiser la rotation à 0°")}
                    >
                      Reset
                    </button>
                  )}
                </div>

                {/* Shape Diagram specific controls */}
                {isShape && (
                  <>
                    <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-lg h-8 px-2.5 shadow-2xs shrink-0">
                      <span className="text-[10px] font-bold text-slate-700 uppercase tracking-tight flex items-center gap-1">
                        🎨 Fond Diagramme :
                      </span>
                      <input
                        type="color"
                        value={getSvgBgColor(selectedElement.content)}
                        onChange={(e) => {
                          const val = e.target.value;
                          const newContent = updateSvgBgColor(selectedElement.content, val);
                          const updated = (doc.elements || []).map(el => el.id === selectedElement.id ? { ...el, content: newContent } : el);
                          if (onChangeDocument) onChangeDocument({ ...doc, elements: updated });
                        }}
                        className="w-5 h-5 rounded cursor-pointer border border-slate-300 p-0 overflow-hidden shrink-0"
                        title={t("Modifier la couleur du fond du diagramme", "Modifier la couleur du fond du diagramme")}
                      />

                      <div className="flex items-center gap-1.5 ml-1">
                        {[
                          { name: "Sombre / Noir", color: "#0f172a" },
                          { name: "Nuit Profonde", color: "#111827" },
                          { name: "Bleu Indigo", color: "#1e1b4b" },
                          { name: "Blanc Pur", color: "#ffffff" },
                          { name: "Gris Clair", color: "#f8fafc" },
                          { name: "Bleu Doux", color: "#f0f9ff" }
                        ].map((preset) => (
                          <button
                            key={preset.color}
                            onClick={() => {
                              const newContent = updateSvgBgColor(selectedElement.content, preset.color);
                              const updated = (doc.elements || []).map(el => el.id === selectedElement.id ? { ...el, content: newContent } : el);
                              if (onChangeDocument) onChangeDocument({ ...doc, elements: updated });
                            }}
                            className="w-4 h-4 rounded-full border border-slate-300 transition-transform hover:scale-125 cursor-pointer shrink-0"
                            style={{ backgroundColor: preset.color }}
                            title={`Fond ${preset.name} (${preset.color})`}
                          />
                        ))}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowTemplateCustomizerModal(true)}
                      className="h-8 px-3 bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-700 hover:to-blue-700 text-white text-xs font-extrabold rounded-lg transition-all shadow-xs flex items-center space-x-1.5 cursor-pointer whitespace-nowrap shrink-0"
                      title={t("Ouvrir l'éditeur complet pour personnaliser chaque texte, couleur et dimension du diagramme", "Ouvrir l'éditeur complet pour personnaliser chaque texte, couleur et dimension du diagramme")}
                    >
                      <Sparkles size={13} />
                      <span>{t("🛠️ Personnaliser Template", "🛠️ Personnaliser Template")}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const targetX = (selectedElement.x || 20) + 5;
                        const targetY = (selectedElement.y || 20) + 5;
                        handleAddNewElement(
                          "text", 
                          "✍️ Annotation / Seuil 80%", 
                          200, 
                          45, 
                          "Inter", 
                          12, 
                          "bold", 
                          "#0284c7", 
                          "normal", 
                          "none",
                          { x: targetX, y: targetY }
                        );
                      }}
                      className="h-8 px-3 bg-cyan-50 hover:bg-cyan-100 text-cyan-800 border border-cyan-200 text-xs font-bold rounded-lg transition-all flex items-center space-x-1.5 cursor-pointer shadow-2xs whitespace-nowrap shrink-0"
                      title={t("Ajouter un texte libre ou une valeur directement sur ce diagramme", "Ajouter un texte libre ou une valeur directement sur ce diagramme")}
                    >
                      <Plus size={13} />
                      <span>{t("➕ Texte sur Diagramme", "➕ Texte sur Diagramme")}</span>
                    </button>
                  </>
                )}

                {/* Table Specific Controls */}
                {isTable && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setEditingTableElementId(selectedElement.id)}
                      className="h-8 px-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center gap-1"
                      title={t("Saisir / Modifier les données", "Saisir / Modifier les données")}
                    >
                      <Edit2 size={12} />
                      <span>{t("Éditer Données", "Éditer Données")}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => updateSelectedElementStyle("table-add-total-row", "")}
                      className="h-8 px-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer"
                      title={t("Ajouter une ligne de Total", "Ajouter une ligne de Total")}
                    >
                      ∑ + Total
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        try {
                          const parsed = JSON.parse(selectedElement.content);
                          exportTableToCSV(parsed.headers || [], parsed.rows || [], "tableau_document.csv");
                        } catch (err) {}
                      }}
                      className="h-8 px-2 bg-green-700 hover:bg-green-800 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer"
                      title={t("Exporter CSV", "Exporter CSV")}
                    >
                      📊 Excel (.csv)
                    </button>
                  </div>
                )}

                {/* Download / Duplicate / Delete Actions */}
                <div className="flex items-center bg-white border border-slate-200 rounded-lg h-8 p-0.5 shrink-0">
                  <button
                    onClick={() => handleDownloadSingleElement(selectedElement, doc.title || "Element")}
                    className="w-7 h-7 flex items-center justify-center rounded-md hover:bg-emerald-50 text-emerald-600 cursor-pointer"
                    title={t("Télécharger cet élément personnalisé", "Télécharger cet élément personnalisé")}
                  >
                    <Download size={12} />
                  </button>
                  <button
                    onClick={() => {
                      const newEl: DocumentElement = {
                        ...selectedElement,
                        id: `el-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
                        x: (selectedElement.x || 100) + 30,
                        y: (selectedElement.y || 100) + 30,
                      };
                      const newElements = [...(doc.elements || []), newEl];
                      if (onChangeDocument) onChangeDocument({ ...doc, elements: newElements });
                      setSelectedElementIds([newEl.id]);
                    }}
                    className="w-7 h-7 flex items-center justify-center rounded-md hover:bg-slate-100 text-slate-600 cursor-pointer"
                    title={t("Dupliquer", "Dupliquer")}
                  >
                    <Copy size={12} />
                  </button>
                  <button
                    onClick={deleteSelectedElement}
                    className="w-7 h-7 flex items-center justify-center rounded-md hover:bg-red-50 text-red-600 cursor-pointer"
                    title={t("Supprimer", "Supprimer")}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            </div>
          );
        }

        // Mode 2: Main Document Editor Toolbar (Rich Text)
        return (
          <div className="bg-white border-b border-slate-200 py-1.5 px-4 shrink-0 flex items-center justify-between gap-3 z-20 shadow-sm w-full select-none">
            <div className="flex items-center gap-3 w-full overflow-x-auto scrollbar-thin scrollbar-thumb-slate-200 py-1 flex-nowrap pr-2">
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
                  title={t("Annuler (Ctrl+Z)", "Annuler (Ctrl+Z)")}
                >
                  <Undo size={13} />
                </button>
                <button
                  onMouseDown={(e) => { e.preventDefault(); handleRedo(); }}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-200 text-slate-700 transition-colors"
                  title={t("Rétablir (Ctrl+Y)", "Rétablir (Ctrl+Y)")}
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
                    title={t("Diminuer la taille du document", "Diminuer la taille du document")}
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
                    title={t("Augmenter la taille du document", "Augmenter la taille du document")}
                  >
                    <Plus size={11} />
                  </button>
                  <button
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={handleAutoFitFontSize}
                    className="h-full px-2 flex items-center justify-center hover:bg-indigo-50 text-indigo-600 font-bold text-[10px] border-l border-slate-200 transition-colors shrink-0"
                    title={t("Ajuster la taille du texte automatiquement par rapport aux dimensions des pages", "Ajuster la taille du texte automatiquement par rapport aux dimensions des pages")}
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
                        const span = node.closest('span');
                        if (span && (span.style.fontWeight === 'bold' || span.style.fontWeight === '700')) {
                           span.style.fontWeight = 'normal';
                        }
                      }
                    }
                  }}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-200 text-slate-700 transition-colors"
                  title={t("Gras (Ctrl+B)", "Gras (Ctrl+B)")}
                >
                  <Bold size={13} />
                </button>
                <button
                  onMouseDown={(e) => { e.preventDefault(); executeCommand('italic', ''); }}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-200 text-slate-700 transition-colors"
                  title={t("Italique (Ctrl+I)", "Italique (Ctrl+I)")}
                >
                  <Italic size={13} />
                </button>
                <button
                  onMouseDown={(e) => { e.preventDefault(); executeCommand('underline', ''); }}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-200 text-slate-700 transition-colors"
                  title={t("Souligné (Ctrl+U)", "Souligné (Ctrl+U)")}
                >
                  <Underline size={13} />
                </button>
                <button
                  onMouseDown={(e) => { e.preventDefault(); executeCommand('strikeThrough', ''); }}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-200 text-slate-700 transition-colors"
                  title={t("Barré", "Barré")}
                >
                  <Strikethrough size={13} />
                </button>
                <div className="w-px h-4 bg-slate-300 mx-1" />
                <button
                  onMouseDown={(e) => { e.preventDefault(); executeCommand('subscript', ''); }}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-200 text-slate-700 transition-colors"
                  title={t("Indice", "Indice")}
                >
                  <Subscript size={13} />
                </button>
                <button
                  onMouseDown={(e) => { e.preventDefault(); executeCommand('superscript', ''); }}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-200 text-slate-700 transition-colors"
                  title={t("Exposant", "Exposant")}
                >
                  <Superscript size={13} />
                </button>
              </div>

              <div className="h-5 w-px bg-slate-200 shrink-0" />

              {/* Text & Highlight Colors */}
              <div className="flex items-center bg-slate-50 border border-slate-200 rounded-md p-0.5 shrink-0 gap-1 h-8 px-2">
                <div className="flex items-center gap-1.5" title={t("Couleur de police", "Couleur de police")}>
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
                <div className="flex items-center gap-1.5" title={t("Surlignage du texte", "Surlignage du texte")}>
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
                  title={t("Aligner à gauche", "Aligner à gauche")}
                >
                  <AlignLeft size={13} />
                </button>
                <button
                  onMouseDown={(e) => { e.preventDefault(); handleAlignSelection('Center'); }}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-200 text-slate-700 transition-colors"
                  title={t("Centrer", "Centrer")}
                >
                  <AlignCenter size={13} />
                </button>
                <button
                  onMouseDown={(e) => { e.preventDefault(); handleAlignSelection('Right'); }}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-200 text-slate-700 transition-colors"
                  title={t("Aligner à droite", "Aligner à droite")}
                >
                  <AlignRight size={13} />
                </button>
                <button
                  onMouseDown={(e) => { e.preventDefault(); handleAlignSelection('Full'); }}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-200 text-slate-700 transition-colors"
                  title={t("Justifier", "Justifier")}
                >
                  <AlignJustify size={13} />
                </button>
                <div className="w-px h-4 bg-slate-300 mx-1" />
                <div className="flex items-center bg-slate-200/50 rounded p-0.5 space-x-0.5 transition-all">
                  {!showAlignAllMenu ? (
                    <button
                      onMouseDown={(e) => { e.preventDefault(); setShowAlignAllMenu(true); }}
                      className="w-auto px-2 h-7 flex items-center justify-center rounded hover:bg-white hover:shadow-sm text-slate-700 transition-colors space-x-1"
                      title={t("Aligner tout le document", "Aligner tout le document")}
                    >
                      <span className="text-[10px] font-bold">TOUT</span>
                      <ChevronDown size={11} className="ml-0.5" />
                    </button>
                  ) : (
                    <>
                      <span className="text-[9px] font-bold text-slate-500 px-1">TOUT:</span>
                      <button onMouseDown={(e) => { e.preventDefault(); handleAlignAll('left'); }} className="w-7 h-7 flex items-center justify-center rounded hover:bg-white hover:shadow-sm text-slate-700" title={t("Aligner à gauche", "Aligner à gauche")}><AlignLeft size={12} /></button>
                      <button onMouseDown={(e) => { e.preventDefault(); handleAlignAll('center'); }} className="w-7 h-7 flex items-center justify-center rounded hover:bg-white hover:shadow-sm text-slate-700" title={t("Centrer", "Centrer")}><AlignCenter size={12} /></button>
                      <button onMouseDown={(e) => { e.preventDefault(); handleAlignAll('right'); }} className="w-7 h-7 flex items-center justify-center rounded hover:bg-white hover:shadow-sm text-slate-700" title={t("Aligner à droite", "Aligner à droite")}><AlignRight size={12} /></button>
                      <button onMouseDown={(e) => { e.preventDefault(); handleAlignAll('justify'); }} className="w-7 h-7 flex items-center justify-center rounded hover:bg-white hover:shadow-sm text-slate-700" title={t("Justifier", "Justifier")}><AlignJustify size={12} /></button>
                      <div className="w-px h-3 bg-slate-300 mx-1" />
                      <button onMouseDown={(e) => { e.preventDefault(); setShowAlignAllMenu(false); }} className="w-6 h-7 flex items-center justify-center rounded hover:bg-red-50 hover:text-red-600 text-slate-400" title={t("Fermer", "Fermer")}><X size={12} /></button>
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
                  title={t("Liste à puces", "Liste à puces")}
                >
                  <List size={13} />
                </button>
                <button
                  onMouseDown={(e) => { e.preventDefault(); executeCommand('insertOrderedList', ''); }}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-200 text-slate-700 transition-colors"
                  title={t("Liste numérotée", "Liste numérotée")}
                >
                  <ListOrdered size={13} />
                </button>
                <div className="w-px h-4 bg-slate-300 mx-1" />
                <button
                  onMouseDown={(e) => { e.preventDefault(); executeCommand('outdent', ''); }}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-200 text-slate-700 transition-colors"
                  title={t("Diminuer le retrait", "Diminuer le retrait")}
                >
                  <Outdent size={13} />
                </button>
                <button
                  onMouseDown={(e) => { e.preventDefault(); executeCommand('indent', ''); }}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-200 text-slate-700 transition-colors"
                  title={t("Augmenter le retrait", "Augmenter le retrait")}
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
                  title={t("Insérer un lien", "Insérer un lien")}
                >
                  <Link size={13} />
                </button>
                <button
                  onMouseDown={(e) => { e.preventDefault(); executeCommand('unlink', ''); }}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-200 text-slate-700 transition-colors"
                  title={t("Supprimer le lien", "Supprimer le lien")}
                >
                  <Unlink size={13} />
                </button>
                <button
                  onMouseDown={(e) => { e.preventDefault(); executeCommand('insertHorizontalRule', ''); }}
                  className="w-7 h-7 flex items-center justify-center rounded hover:bg-slate-200 text-slate-700 transition-colors"
                  title={t("Ligne horizontale de séparation", "Ligne horizontale de séparation")}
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
                  title={t("Effacer tout le formatage", "Effacer tout le formatage")}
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
                  title={t("Symboles & Ponctuation", "Symboles & Ponctuation")}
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
                  title={t("Historique des versions", "Historique des versions")}
                >
                  <RotateCw size={13} className="mr-1" />
                  Historique
                </button>
                <div className="flex items-center px-2 h-7 bg-white rounded border border-slate-200" title={t("Nombre maximal de caractères par page", "Nombre maximal de caractères par page")}>
                  <span className="text-[10px] text-slate-500 font-bold mr-1">CHARS/PAGE:</span>
                  <input 
                    type="number" 
                    className="w-16 text-xs font-bold text-slate-900 outline-none text-center bg-transparent [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none" 
                    value={doc.styleSettings.charsPerPage === 20000 ? "" : (doc.styleSettings.charsPerPage || "")}
                    placeholder={t("Auto", "Auto")}
                    onChange={(e) => {
                       if (onUpdateStyle) {
                          const val = e.target.value ? parseInt(e.target.value) : 20000;
                          const newStyle = { ...doc.styleSettings, charsPerPage: val };
                          onUpdateStyle(newStyle);
                          setTimeout(() => handleRepaginate(newStyle), 100);
                       }
                    }}
                  />
                </div>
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
          </div>
        );
      })()}

      {/* Editor Main Canvas Wrapper */}
      <div className="flex-1 flex flex-row overflow-hidden relative">
        {/* Canva Pro sidebar on the left side */}
        {!isPreviewMode && !isFullscreen && isDesignSidebarOpen && (
          <div className="relative w-[280px] sm:w-[320px] max-w-[85vw] h-full border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0 shadow-lg flex flex-col z-40 animate-fade-in">
            <button 
              onClick={() => setIsDesignSidebarOpen(false)}
              className="absolute top-3 right-3 w-7 h-7 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg shadow-xs flex items-center justify-center text-slate-500 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-200 dark:hover:bg-slate-700 z-50 cursor-pointer transition-all"
              title={t("Masquer le menu", "Masquer le menu")}
            >
              <ChevronLeft size={16} />
            </button>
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
          </div>
        )}

        {!isPreviewMode && !isFullscreen && !isDesignSidebarOpen && (
          <div className="relative w-10 sm:w-12 h-full bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 shrink-0 shadow-xs flex flex-col z-30 items-center pt-3">
            <button 
              onClick={() => setIsDesignSidebarOpen(true)}
              className="w-7 h-7 sm:w-8 sm:h-8 bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-900/40 border border-slate-200 dark:border-slate-700 rounded-lg shadow-2xs flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 z-30 cursor-pointer transition-all"
              title={t("Afficher le menu", "Afficher le menu")}
            >
              <ChevronRight size={18} />
            </button>
            <div className="mt-8 text-[10px] font-bold text-slate-400 dark:text-slate-500 tracking-widest uppercase select-none" style={{ writingMode: 'vertical-rl', textOrientation: 'mixed' }}>
              Design & Éléments
            </div>
          </div>
        )}

        {/* Workspace area on the right side */}
        <div 
          id="document-wrapper"
          className="flex-1 overflow-x-auto overflow-y-auto bg-slate-200/50 dark:bg-slate-950 flex flex-col select-text"
          onClick={(e) => {
            // If we click away from any block, deselect
            const target = e.target as HTMLElement;
            if (!target.closest("[data-block-id]")) {
              setSelectedElementIds([]);
              document.querySelectorAll(".canva-block-selected").forEach(el => el.classList.remove("canva-block-selected"));
            }
          }}
        >
          <div className="w-fit min-w-full min-h-full flex flex-col items-center justify-start p-4 sm:p-8 md:p-12 lg:p-16 pt-6 sm:pt-8 md:pt-12 gap-20 md:gap-[90px] pb-32">
            {pages.map((pageHtml, index) => {
              const isPageActive = index === activePageIndexLocal;
              const pageSigs = doc.signatures.filter(sig => sig.pageIndex === index);
              const isCoverPage = pageHtml.includes('data-cover-page="true"') || pageHtml.includes('cover-page-wrapper') || pageHtml.includes('light-cover');
              
              const isVisual = doc.styleSettings?.isVisualMode;
              const pageW = isVisual ? (doc.styleSettings.visualWidth || 1080) : 800;
              const pageH = isVisual ? (doc.styleSettings.visualHeight || 1080) : 1122;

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

                  {!isPreviewMode && (
                    <div 
                      className="absolute top-4 right-4 z-[60] flex flex-col space-y-1 opacity-50 hover:opacity-100 transition-opacity animate-in fade-in"
                      style={{ transform: `scale(${Math.max(0.5, 1 / zoom)})`, transformOrigin: 'top right' }}
                    >
                      <button
                        type="button"
                        title="Lire cette page"
                        className="p-2 bg-white/90 backdrop-blur-sm rounded-full shadow-lg border border-slate-200 text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                        onMouseDown={(e) => {
                          e.preventDefault();
                        }}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          handlePlayPage(index);
                        }}
                      >
                        <Volume2 size={16} />
                      </button>
                    </div>
                  )}

                  {/* Page container scaled by zoom */}
                  <div
                    id={`document-page-container-${index}`}
                    className={`absolute top-0 left-0 origin-top-left flex flex-col border overflow-visible transition-all ${
                      isPageActive 
                        ? "border-blue-500 shadow-2xl ring-2 ring-blue-500/20" 
                        : "border-slate-300 shadow-lg"
                    }`}
                    style={{
                      transform: `scale(${zoom})`,
                      width: isVisual ? `${pageW}px` : "800px",
                      height: isVisual ? `${pageH}px` : "1122px",
                      boxSizing: "border-box",
                      ...(isCoverPage ? { paddingTop: "0px", paddingRight: "0px", paddingBottom: "0px", paddingLeft: "0px" } : (isVisual ? { padding: 0 } : getPagePadding(doc.styleSettings, false))),
                      backgroundColor: doc.pageBackgrounds?.[index] || doc.styleSettings?.visualBackgroundColor || "#ffffff",
                      backgroundImage: isVisual && doc.styleSettings?.visualBackgroundImage ? `url(${doc.styleSettings.visualBackgroundImage})` : 'none',
                      backgroundSize: 'cover',
                      backgroundPosition: 'center',
                      cursor: activeSignatureId ? "crosshair" : "text"
                    }}
                    onClick={(e) => {
                      if (activeSignatureId) {
                        e.stopPropagation();
                        handlePageClickForStamping(e, index);
                      }
                    }}
                  >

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

                {/* Signatures for this page */}
                {pageSigs.map((sig) => {
                  const isSelected = selectedSigId === sig.id;
                  return (
                    <DraggableSignatureNode
                      key={sig.id}
                      sig={sig}
                      zoom={zoom}
                      isSelected={isSelected}
                      isExporting={isExporting}
                      isPreviewMode={isPreviewMode}
                      editorMode={editorMode}
                    >
                      <div
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedSigId(sig.id);
                          setEditorMode("move");
                        }}
                        onPointerDown={(e) => {
                          if (!isSelected && !isPreviewMode && !isExporting) {
                             setSelectedSigId(sig.id);
                             setEditorMode("move");
                          }
                        }}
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
                            <>
                              {/* Quick Actions Toolbar */}
                              <div className="absolute -top-[140px] left-1/2 -translate-x-1/2 flex items-center space-x-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl rounded-xl p-2 z-[60] pointer-events-auto select-none">
                                <button
                                  type="button"
                                  onPointerDown={(e) => e.stopPropagation()}
                                  onClick={(e) => removeSignature(sig.id, e)}
                                  className="w-12 h-12 flex items-center justify-center rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20 text-red-500 transition-colors"
                                  title={t("Supprimer", "Supprimer")}
                                >
                                  <Trash2 size={22} />
                                </button>
                              </div>
                              
                              {/* Top Rotator Handle */}
                              <div className="absolute -top-10 left-1/2 -translate-x-1/2 w-[2px] h-10 bg-indigo-500 z-50 pointer-events-none" />
                              <div 
                                onPointerDown={(e) => startNativeRotate(e, sig.id)}
                                className="absolute -top-[56px] left-1/2 -translate-x-1/2 w-12 h-12 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-900 ring-4 ring-indigo-500/20 border-2 border-white rounded-full shadow-xl z-50 flex items-center justify-center cursor-grab active:cursor-grabbing text-white transition-all hover:scale-110 active:scale-95 touch-none select-none"
                                style={{ touchAction: 'none' }}
                                title={t("Faire pivoter la signature (Cliquer-glisser ou Pince 2 doigts)", "Faire pivoter la signature (Cliquer-glisser ou Pince 2 doigts)")}
                              >
                                <RotateCw size={24} />
                              </div>

                              {/* 4 Multi-directional Stretch / Resize Handles for Signature */}
                              {[
                                { id: 'nw', className: '-top-2 -left-2 cursor-nwse-resize', title: 'Ajuster Haut-Gauche' },
                                { id: 'ne', className: '-top-2 -right-2 cursor-nesw-resize', title: 'Ajuster Haut-Droite' },
                                { id: 'se', className: '-bottom-2 -right-2 cursor-nwse-resize', title: 'Ajuster Bas-Droite' },
                                { id: 'sw', className: '-bottom-2 -left-2 cursor-nesw-resize', title: 'Ajuster Bas-Gauche' },
                              ].map(h => (
                                <div 
                                  key={h.id}
                                  onPointerDown={(e) => startNativeResize(e, sig.id, h.id as any, 'signature')}
                                  className={`absolute w-3.5 h-3.5 bg-white border-2 border-emerald-600 rounded-sm shadow-md hover:bg-emerald-50 hover:scale-125 z-50 transition-transform touch-none ${h.className}`}
                                  style={{ touchAction: 'none' }}
                                  title={h.title}
                                />
                              ))}
                            </>
                          )}
                        </div>
                      </div>
                    </DraggableSignatureNode>
                  );
                })}

                {/* Canva Elements overlay specifically for this page */}
                {(doc.elements || []).filter(el => el.pageIndex === index).map((el) => {
                  const isSelected = selectedElementIds.includes(el.id);
                  const isText = el.type === "text";
                  return (
                    <DraggableElementNode
                      key={el.id}
                      el={el}
                      zoom={zoom}
                      isSelected={isSelected}
                      isExporting={isExporting}
                      isPreviewMode={isPreviewMode}
                      editorMode={editorMode}
                    >
                      <div 
                        onClick={(e) => {
                          e.stopPropagation();
                          if (e.shiftKey) {
                             setSelectedElementIds(prev => prev.includes(el.id) ? prev.filter(id => id !== el.id) : [...prev, el.id]);
                          } else {
                             setSelectedElementIds([el.id]);
                          }
                          setEditorMode("move");
                        }} 
                        onPointerDown={(e) => {
                          if (!isSelected && !isPreviewMode && !isExporting) {
                             setSelectedElementIds([el.id]);
                             setEditorMode("move");
                          }
                        }}
                        className="w-full h-full"
                      >
                      {/* Inner content wrapper, disable pointer events inside so it's draggable unless it's text input */}
                      <div className="w-full h-full relative" style={{ pointerEvents: (isExporting || isPreviewMode || isSelected) ? "auto" : "none" }}>
                        {el.type === "image" && (
                          <img src={el.content} className="w-full h-full object-contain pointer-events-none select-none" />
                        )}
                        {el.type === "shape" && (
                          <div 
                            className="w-full h-full flex items-center justify-center pointer-events-none select-none" 
                            style={{ fontFamily: `'${el.fontFamily || 'Inter'}', system-ui, -apple-system, sans-serif` }}
                            dangerouslySetInnerHTML={{
                              __html: el.content.replace("<svg", '<svg preserveAspectRatio="none" style="font-family: inherit;"')
                            }} 
                          />
                        )}
                        {isSelected && !isPreviewMode && !isExporting && (
                          <>
                            {/* Quick Actions Toolbar */}
                            <div className="absolute -top-[110px] left-1/2 -translate-x-1/2 flex items-center space-x-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl rounded-lg p-1.5 z-[60] pointer-events-auto select-none">
                              <button
                                type="button"
                                onPointerDown={(e) => e.stopPropagation()}
                                onClick={(e) => duplicateSelectedElement(e as any)}
                                className="w-10 h-10 flex items-center justify-center rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors"
                                title={t("Dupliquer", "Dupliquer")}
                              >
                                <Copy size={18} />
                              </button>
                              <button
                                type="button"
                                onPointerDown={(e) => e.stopPropagation()}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setLinkUrl(el.link || "");
                                  setShowLinkPrompt(true);
                                }}
                                className={`w-10 h-10 flex items-center justify-center rounded-md transition-colors ${el.link ? 'bg-blue-100 text-blue-600 dark:bg-blue-900/40 dark:text-blue-400' : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300'}`}
                                title={t("Ajouter un lien", "Ajouter un lien")}
                              >
                                <Link size={18} />
                              </button>
                              <button
                                type="button"
                                onPointerDown={(e) => e.stopPropagation()}
                                onClick={(e) => deleteSelectedElement(e as any)}
                                className="w-10 h-10 flex items-center justify-center rounded-md hover:bg-red-50 dark:hover:bg-red-900/20 text-red-500 transition-colors"
                                title={t("Supprimer", "Supprimer")}
                              >
                                <Trash2 size={18} />
                              </button>
                            </div>

                            {/* Top Rotator Handle */}
                            <div className="absolute -top-8 left-1/2 -translate-x-1/2 w-[2px] h-8 bg-indigo-500 z-50 pointer-events-none" />
                            <div 
                              onPointerDown={(e) => startNativeRotate(e, el.id)}
                              className="absolute -top-[52px] left-1/2 -translate-x-1/2 w-12 h-12 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-900 ring-4 ring-indigo-500/20 border-2 border-white rounded-full shadow-xl z-50 flex items-center justify-center cursor-grab active:cursor-grabbing text-white transition-all hover:scale-110 active:scale-95 touch-none select-none"
                              style={{ touchAction: 'none' }}
                              title={t("Faire pivoter l'élément (Cliquer-glisser ou Pince 2 doigts)", "Faire pivoter l'élément (Cliquer-glisser ou Pince 2 doigts)")}
                            >
                              <RotateCw size={20} />
                            </div>

                            {/* 8 Multi-directional Stretch / Resize Handles */}
                            {[
                              { id: 'nw', className: '-top-2 -left-2 cursor-nwse-resize', title: 'Ajuster Haut-Gauche' },
                              { id: 'n',  className: '-top-2 left-1/2 -translate-x-1/2 cursor-ns-resize', title: 'Ajuster Haut' },
                              { id: 'ne', className: '-top-2 -right-2 cursor-nesw-resize', title: 'Ajuster Haut-Droite' },
                              { id: 'e',  className: 'top-1/2 -right-2 -translate-y-1/2 cursor-ew-resize', title: 'Ajuster Droite' },
                              { id: 'se', className: '-bottom-2 -right-2 cursor-nwse-resize', title: 'Ajuster Bas-Droite' },
                              { id: 's',  className: '-bottom-2 left-1/2 -translate-x-1/2 cursor-ns-resize', title: 'Ajuster Bas' },
                              { id: 'sw', className: '-bottom-2 -left-2 cursor-nesw-resize', title: 'Ajuster Bas-Gauche' },
                              { id: 'w',  className: 'top-1/2 -left-2 -translate-y-1/2 cursor-ew-resize', title: 'Ajuster Gauche' },
                            ].map(h => (
                              <div 
                                key={h.id}
                                onPointerDown={(e) => startNativeResize(e, el.id, h.id as any, 'element')}
                                className={`absolute w-3.5 h-3.5 bg-white border-2 border-emerald-600 rounded-sm shadow-md hover:bg-emerald-50 hover:scale-125 z-50 transition-transform touch-none ${h.className}`}
                                style={{ touchAction: 'none' }}
                                title={h.title}
                              />
                            ))}
                          </>
                        )}
                        {el.type === "text" && (
                          <textarea
                            id={`textarea-el-${el.id}`}
                            value={el.content}
                            onChange={(e) => {
                              const updated = (doc.elements || []).map(eEl => eEl.id === el.id ? { ...eEl, content: e.target.value } : eEl);
                              if (onChangeDocument) onChangeDocument({ ...doc, elements: updated });
                            }}
                            onFocus={(e) => {
                              e.target.select();
                            }}
                            onPointerDown={(e) => e.stopPropagation()} 
                            style={{
                              fontFamily: el.fontFamily || "Inter",
                              fontSize: `${el.fontSize || 14}px`,
                              fontWeight: el.fontWeight || "normal",
                              fontStyle: el.fontStyle || "normal",
                              textDecoration: el.textDecoration || "none",
                              textAlign: (el.textAlign || "left") as any,
                              width: el.scaleX !== undefined && el.scaleX !== 1 ? `${100 / el.scaleX}%` : "100%",
                              height: "100%",
                              resize: "none",
                              background: "transparent",
                              outline: "none",
                              border: "none",
                              pointerEvents: isSelected ? "auto" : "none",
                              minHeight: `${(el.fontSize || 14) * 1.5 + 10}px`,
                              letterSpacing: el.letterSpacing !== undefined ? `${el.letterSpacing}px` : undefined,
                              lineHeight: el.lineHeight !== undefined ? `${el.lineHeight}` : undefined,
                              transform: el.scaleX !== undefined ? `scaleX(${el.scaleX})` : undefined,
                              transformOrigin: "left top",
                              position: "relative",
                              zIndex: 10,
                              padding: "6px 8px",
                              ...(el.color?.startsWith("linear-gradient") ? {
                                background: el.color,
                                WebkitBackgroundClip: "text",
                                WebkitTextFillColor: "transparent",
                                backgroundImage: el.color,
                              } : {
                                color: el.color || "#1e293b"
                              })
                            }}
                            className={`whitespace-normal break-words overflow-hidden leading-relaxed placeholder-slate-400`}
                          />
                        )}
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
                                            color: styles.textColor,
                                            width: tData.colWidths?.[cIdx] ? `${tData.colWidths[cIdx]}px` : "auto",
                                            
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
                                                  setEditingCell({ elementId: el.id, rowIndex: 0, colIndex: cIdx });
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
                                              className="w-full h-full flex items-center justify-center cursor-edit px-2 select-text"
                                              
                                              
                                              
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
                                            style={{ 
                                              borderColor: styles.borderColor,
                                              
                                            }}
                                            
                                            
                                            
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
                                                  // Delay setting to null to allow tab/enter to move focus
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
                                                {evaluateTableCellDisplay(cell, rIdx, cIdx, tData.rows)}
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
                      </div>
                    </DraggableElementNode>
                  );
                })}


                {/* Editor page content */}
                <div className="flex-1 flex flex-col h-full w-full relative">

                  {/* Page Title (Only on the very first page) */}

                  
                  {!isVisual && (
                    <div id={`document-page-inner-container-${index}`} className="flex-1 w-full relative min-h-0 overflow-visible">
                      {(isExporting || isPreviewMode || editorMode === "move" || isCoverPage) ? (
                      <div
                        key={`viewer-${doc.id}-p${index}`}
                        id={`document-page-viewer-page-${index}`}
                        className={`w-full h-full whitespace-normal break-words ${isCoverPage ? 'cover-page-container' : 'document-page-content'} container-size ${editorMode === "move" ? "editor-move-mode" : ""} ${sizeClass} ${spacingClass} ${getAnimationClass(doc.styleSettings.animation)} transition-[font-size,line-height] duration-200 ${isDraftMode ? 'draft-mode-active' : ''}`}
                        style={{
                          ...(isCoverPage ? {} : getDocumentInlineStyles(doc.styleSettings)),
                          display: "block",
                          position: isCoverPage ? "absolute" : "relative",
                          top: isCoverPage ? 0 : undefined,
                          left: isCoverPage ? 0 : undefined,
                          width: "800px",
                          height: "1122px",
                          minHeight: "1122px",
                          overflow: "hidden",
                          pointerEvents: editorMode === "move" ? "none" : "auto",
                          padding: isCoverPage ? "0px" : undefined,
                          margin: isCoverPage ? "0px" : undefined
                        }}
                        dangerouslySetInnerHTML={{ __html: cleanAndEnforceHtmlStyles(pageHtml) }}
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
                        html={pageHtml}
                        onChange={(e: any) => {
                          const updatedPages = [...pages];
                          updatedPages[index] = e.target.value;
                          handleContentChange(updatedPages);
                          
                          const editorEl = document.getElementById(`document-page-editor-${index}`);
                          const containerEl = document.getElementById(`document-page-inner-container-${index}`);
                          if (editorEl && containerEl) {
                            const pagePad = getPagePadding(doc.styleSettings);
                            const BOTTOM_SAFE_MARGIN = 10;
                            
                            const baseMaxHeight = 1122 - parseInt(pagePad.paddingTop) - parseInt(pagePad.paddingBottom) - BOTTOM_SAFE_MARGIN;
                            const containerMaxContentHeight = baseMaxHeight;

                            const isOverflow = editorEl.scrollHeight > containerMaxContentHeight + 8;
                            const isPaste = !!e.isPaste;
                            const emptyGap = containerMaxContentHeight - editorEl.scrollHeight;

                            if (isOverflow || isPaste) {
                              if ((window as any).__autoRepaginateTimer) {
                                clearTimeout((window as any).__autoRepaginateTimer);
                              }
                              const delay = isPaste ? 40 : 350; // Fast response for paste and typing overflow
                              (window as any).__autoRepaginateTimer = setTimeout(() => {
                                handleRepaginate();
                                (window as any).__autoRepaginateTimer = null;
                              }, delay);
                            } else if (index < pages.length - 1 && emptyGap > 45) {
                              // Underflow: repaginate as soon as 2-3 empty lines exist to pull text from next page
                              if ((window as any).__autoRepaginateTimer) {
                                clearTimeout((window as any).__autoRepaginateTimer);
                              }
                              (window as any).__autoRepaginateTimer = setTimeout(() => {
                                handleRepaginate();
                                (window as any).__autoRepaginateTimer = null;
                              }, 300);
                            }
                          }
                        }}
                        onFocus={() => {
                          setActivePageIndexLocal(index);
                          if (onActivePageChange) {
                            onActivePageChange(index);
                          }
                        }}
                        className={`min-h-full w-full whitespace-normal break-words bg-transparent outline-none border-none focus:ring-0 editor-content-editable ${isCoverPage ? 'cover-page-container' : 'document-page-content'} container-size  ${sizeClass} ${spacingClass} ${getAnimationClass(doc.styleSettings.animation)} transition-[font-size,line-height] duration-200`}
                        style={{...getDocumentInlineStyles(doc.styleSettings), display: "block", wordBreak: "normal", whiteSpace: 'pre-wrap'}}
                      />
                    )}
                  </div>
                  )}

                </div>
              </div>

              {/* Page Footer Outside the page (Positioned well below page bounds) */}
              <div 
                className="text-[11px] text-slate-500 font-medium flex items-center justify-between absolute select-none w-full max-w-full px-2 z-50 no-print page-outer-footer page-footer-outer mb-6"
                style={{
                  bottom: '-70px',
                  left: '0',
                  right: '0',
                }}
              >
                <div className="flex items-center space-x-2 shrink-0 max-w-[30%] truncate">
                  <span className="text-slate-400 font-semibold truncate">{t("Saisie Intelligente v2", "Saisie Intelligente v2")}</span>
                  {(pageHtml || "").replace(/<[^>]*>/g, '').length > 3000 && !isPreviewMode && !isExporting && (
                    <span className="text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded flex items-center shrink-0 font-bold" title={t("Le texte de cette page dépasse la capacité recommandée pour une page A4.", "Le texte de cette page dépasse la capacité recommandée pour une page A4.")}>
                      <span>⚠️ {Math.round((pageHtml || "").replace(/<[^>]*>/g, '').length)} car.</span>
                    </span>
                  )}
                </div>
                <div className="flex justify-center shrink-0">
                  <span className="font-bold text-slate-500 bg-slate-100/80 border border-slate-200/80 px-3 py-0.5 rounded-full shadow-2xs">
                    Page {index + 1}
                  </span>
                </div>
                {!isPreviewMode ? (
                  <div className="flex items-center space-x-3 shrink-0 justify-end max-w-[35%]">
                    <button
                      type="button"
                      onClick={(e) => {
                        playPageTurnSound();
                        handleDuplicatePage(index, e);
                      }}
                      className="text-slate-500 hover:text-blue-600 hover:bg-blue-50 px-2 py-0.5 rounded transition-colors flex items-center space-x-1 font-semibold"
                      title={t("Dupliquer cette page", "Dupliquer cette page")}
                    >
                      <Copy size={12} />
                      <span>{t("Dupliquer", "Dupliquer")}</span>
                    </button>
                    {pages.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => initiateDeletePage(index, e)}
                        className="text-slate-500 hover:text-red-600 hover:bg-red-50 px-2 py-0.5 rounded transition-colors flex items-center space-x-1 font-semibold"
                        title={t("Supprimer cette page", "Supprimer cette page")}
                      >
                        <Trash2 size={12} />
                        <span>{t("Supprimer", "Supprimer")}</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="w-12 shrink-0" />
                )}
              </div>
            </div>
          );
        })}
        </div>
      </div>
      </div>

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
                <span>{t("Télécharger PDF (Recommandé)", "Télécharger PDF (Recommandé)")}</span>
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
                <span>{t("Essayer d'imprimer ici", "Essayer d'imprimer ici")}</span>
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

            const newElement: DocumentElement = {
              id: newId,
              type: "table",
              content: JSON.stringify(tableData),
              x: defaultXPercent,
              y: defaultYPercent,
              width: 500,
              height: 300,
              zIndex: 10,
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
                      placeholder={t("PROJET / DOCUMENT", "PROJET / DOCUMENT")}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Nom de l'entreprise</label>
                    <input
                      type="text"
                      value={coverCompanyName}
                      onChange={(e) => setCoverCompanyName(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition-all"
                      placeholder={t("SIMPLIFY CREATIVE", "SIMPLIFY CREATIVE")}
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
                  <span>{t("Importer image", "Importer image")}</span>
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
                      <span>{t("Génération...", "Génération...")}</span>
                    </>
                  ) : (
                    <>
                      <Sparkles size={14} className="text-amber-400" />
                      <span>{t("Lancer l'IA", "Lancer l'IA")}</span>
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

      </div>
      {/* Floating Element Toolbar - Dissolved as requested; all element controls are integrated in the top scrollable formatting bar */}
      {false && !(isExporting || isPreviewMode) && editorMode === "move" && selectedElementIds.length === 1 && (!isEditingText || !isMobileWidth) && (() => {
        const el = (doc.elements || []).find(e => e.id === selectedElementIds[0]);
        if (!el) return null;
        const isText = el.type === "text";
        return (
          <div 
            className="fixed z-[999] pointer-events-auto select-none"
            style={{
              left: isMobileWidth ? "16px" : "calc(50% - 160px)",
              bottom: isMobileWidth ? "72px" : "auto",
              top: isMobileWidth ? "auto" : "120px",
              transform: `translate(${toolbarOffset.x}px, ${toolbarOffset.y}px)`,
              transition: isDraggingToolbar ? "none" : "transform 0.15s ease-out"
            }}
            onPointerDown={(e) => {
              const tagName = (e.target as HTMLElement).tagName;
              if (tagName !== "SELECT" && tagName !== "INPUT" && tagName !== "TEXTAREA") {
                e.preventDefault();
              }
              e.stopPropagation();
            }} 
            onTouchStart={(e) => {
              const tagName = (e.target as HTMLElement).tagName;
              if (tagName !== "SELECT" && tagName !== "INPUT" && tagName !== "TEXTAREA") {
                e.preventDefault();
              }
              e.stopPropagation();
            }}
          >
            {isToolbarHidden ? (
              /* Small floating restore handle when hidden */
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setIsToolbarHidden(false); }}
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  handleToolbarPointerDown(e);
                }}
                onPointerMove={handleToolbarPointerMove}
                onPointerUp={handleToolbarPointerUp}
                onDoubleClick={handleToolbarDoubleClick}
                className={isMobileWidth 
                  ? "fixed bottom-20 right-4 bg-slate-900 border border-slate-700 hover:bg-slate-800 text-white rounded-full px-4 py-2.5 shadow-2xl flex items-center space-x-2 text-xs font-bold pointer-events-auto z-[999] touch-none select-none cursor-grab"
                  : `bg-slate-900 border border-slate-700 hover:bg-slate-800 text-white rounded-full px-3 py-1.5 flex items-center space-x-1.5 shadow-xl hover:scale-105 transition-all text-xs font-bold pointer-events-auto select-none touch-none ${isDraggingToolbar ? 'cursor-grabbing' : 'cursor-grab'}`
                }
                title={t("Cliquer pour afficher les outils.", "Cliquer pour afficher les outils.")}
              >
                <span className="pointer-events-none">⚙️ Outils</span>
              </button>
            ) : (
              /* Beautiful compact floating panel (Rectangle Modéré) / Organized floating card on mobile */
              <div 
                className={isMobileWidth
                  ? "w-[290px] max-h-[50vh] overflow-y-auto bg-slate-950/98 border border-slate-800 text-white rounded-2xl shadow-[0_10px_30px_rgba(0,0,0,0.6)] p-3 flex flex-col space-y-3 pointer-events-auto backdrop-blur-md"
                  : "w-[320px] bg-slate-950/95 border border-slate-800 text-white rounded-2xl shadow-2xl p-3 flex flex-col space-y-3 pointer-events-auto backdrop-blur-md opacity-100 scale-100 visible"
                }
              >
                {/* Header with Title and Minimize */}
                <div 
                  className={`flex items-center justify-between border-b border-slate-900 pb-1.5 select-none touch-none ${isDraggingToolbar ? 'cursor-grabbing' : 'cursor-grab'}`}
                  onPointerDown={handleToolbarPointerDown}
                  onPointerMove={handleToolbarPointerMove}
                  onPointerUp={handleToolbarPointerUp}
                  onDoubleClick={handleToolbarDoubleClick}
                  title={t("Faites glisser pour déplacer. Double-cliquez pour réinitialiser la position.", "Faites glisser pour déplacer. Double-cliquez pour réinitialiser la position.")}
                >
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 flex items-center gap-1 pointer-events-none">
                    {isText ? "✍️ Texte" : el.type === "shape" ? "🎨 Forme" : el.type === "table" ? "📊 Tableau" : "🖼️ Image"} <span className="text-[8px] text-slate-500 font-normal">(Glisser)</span>
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      updateSelectedElementStyle("isLocked", el.isLocked ? "false" : "true");
                    }}
                    onPointerDown={(e) => e.stopPropagation()}
                    onTouchStart={(e) => e.stopPropagation()}
                    className={`mr-1 p-1 rounded transition-colors cursor-pointer ${el.isLocked ? 'text-amber-500 bg-amber-500/10' : 'text-slate-400 hover:text-white hover:bg-slate-800'}`}
                    title={el.isLocked ? "Déverrouiller" : "Verrouiller"}
                  >
                    {el.isLocked ? <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg> : <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 9.9-1"></path></svg>}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); setIsToolbarHidden(true); }}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                    onTouchStart={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                    className="text-slate-400 hover:text-white hover:bg-slate-800 p-1 rounded transition-colors cursor-pointer"
                    title={t("Masquer les outils", "Masquer les outils")}
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M18 6L6 18M6 6l12 12" />
                    </svg>
                  </button>
                </div>

                {/* If locked, dim out controls */}
                <div className={el.isLocked ? "pointer-events-none opacity-40 select-none" : ""}>
                {/* Row 1: Font & Sizing / Rotating */}
                <div className="flex items-center justify-between gap-1.5">
                  {(isText || el.type === "shape") && (
                    <select
                      onPointerDown={(e) => e.stopPropagation()} 
                      onTouchStart={(e) => e.stopPropagation()}
                      onChange={(e) => updateSelectedElementStyle("font-family", e.target.value)}
                      className="bg-slate-900 text-white text-[11px] font-bold rounded-lg px-2 py-1 border border-slate-800 outline-none cursor-pointer h-8 w-[120px]"
                      value={el.fontFamily || "Inter"}
                    >
                      <option value="Inter">Inter</option>
                      <option value="Space Grotesk">Space Grotesk</option>
                      <option value="Poppins">Poppins</option>
                      <option value="Syne">Syne</option>
                      <option value="Playfair Display">Playfair Display</option>
                      <option value="JetBrains Mono">JetBrains Mono</option>
                    </select>
                  )}

                  <div className="flex items-center space-x-2 bg-slate-900/60 px-2 py-1 rounded-lg border border-slate-800">
                    {isText ? (
                      <>
                        <span className="text-[9px] text-slate-400 font-bold whitespace-nowrap">{Math.round(((el.fontSize || 16) / 16) * 100)}%</span>
                        <input 
                          type="range" 
                          min="8" max="144" step="1"
                          value={el.fontSize || 14} 
                          onPointerDown={(e) => e.stopPropagation()} 
                          onTouchStart={(e) => e.stopPropagation()}
                          onChange={(e) => updateSelectedElementStyle("font-size", e.target.value)}
                          className="w-20 accent-blue-500 h-1 bg-slate-700 rounded-lg appearance-none cursor-pointer"
                          title={t("Taille du texte", "Taille du texte")}
                        />
                      </>
                    ) : (
                      <div className="flex items-center space-x-1">
                        <button
                          type="button"
                          onClick={(e) => { 
                          e.stopPropagation();
                          const sel = window.getSelection();
                          if (sel && !sel.isCollapsed) {
                            let node = sel.focusNode;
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
                              const newRange = document.createRange();
                              newRange.selectNodeContents(span);
                              sel.removeAllRanges();
                              sel.addRange(newRange);
                            });
                            let activeEl = document.activeElement;
                            if (activeEl && activeEl.getAttribute('contenteditable') === 'true') {
                              activeEl.dispatchEvent(new Event('input', { bubbles: true }));
                            }
                          } else {
                            resizeElement(el.id, -25, -25, e); 
                          }
                        }}
                          className="w-6.5 h-6.5 flex items-center justify-center hover:bg-slate-800 rounded text-slate-200 text-xs font-bold cursor-pointer"
                          title={t("Réduire la taille (tableau et texte)", "Réduire la taille (tableau et texte)")}
                        >
                          -
                        </button>
                        <span className="text-[9px] text-slate-400 font-bold px-0.5 select-none">Taille</span>
                        <button
                          type="button"
                          onClick={(e) => { 
                          e.stopPropagation();
                          const sel = window.getSelection();
                          if (sel && !sel.isCollapsed) {
                            let node = sel.focusNode;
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
                              const newRange = document.createRange();
                              newRange.selectNodeContents(span);
                              sel.removeAllRanges();
                              sel.addRange(newRange);
                            });
                            let activeEl = document.activeElement;
                            if (activeEl && activeEl.getAttribute('contenteditable') === 'true') {
                              activeEl.dispatchEvent(new Event('input', { bubbles: true }));
                            }
                          } else {
                            resizeElement(el.id, 25, 25, e); 
                          }
                        }}
                          className="w-6.5 h-6.5 flex items-center justify-center hover:bg-slate-800 rounded text-slate-200 text-xs font-bold cursor-pointer"
                          title={t("Agrandir la taille (tableau et texte)", "Agrandir la taille (tableau et texte)")}
                        >
                          +
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                                {/* Formatting Row */}
                {(isText || el.type === "shape" || el.type === "table") && (
                  <div className="flex items-center justify-between gap-1.5 border-t border-slate-900 pt-2 pb-0.5">
                    <div className="flex items-center space-x-1">
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onTouchStart={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          updateSelectedElementStyle("font-weight", el.fontWeight === "bold" ? "normal" : "bold");
                        }}
                        className={`w-7 h-7 flex items-center justify-center rounded transition-colors ${el.fontWeight === "bold" ? "bg-indigo-600 text-white shadow-inner" : "bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700"}`}
                        title={t("Gras", "Gras")}
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M14 12a4 4 0 0 0 0-8H6v8"/><path d="M15 20a4 4 0 0 0 0-8H6v8Z"/></svg>
                      </button>
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onTouchStart={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          updateSelectedElementStyle("font-style", el.fontStyle === "italic" ? "normal" : "italic");
                        }}
                        className={`w-7 h-7 flex items-center justify-center rounded transition-colors ${el.fontStyle === "italic" ? "bg-indigo-600 text-white shadow-inner" : "bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700"}`}
                        title={t("Italique", "Italique")}
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="19" y1="4" x2="10" y2="4"/><line x1="14" y1="20" x2="5" y2="20"/><line x1="15" y1="4" x2="9" y2="20"/></svg>
                      </button>
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onTouchStart={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          updateSelectedElementStyle("text-decoration", el.textDecoration === "underline" ? "none" : "underline");
                        }}
                        className={`w-7 h-7 flex items-center justify-center rounded transition-colors ${el.textDecoration === "underline" ? "bg-indigo-600 text-white shadow-inner" : "bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700"}`}
                        title={t("Souligné", "Souligné")}
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M6 4v6a6 6 0 0 0 12 0V4"/><line x1="4" y1="20" x2="20" y2="20"/></svg>
                      </button>
                    </div>
                    <div className="flex items-center space-x-1 border-l border-slate-800 pl-1.5">
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onTouchStart={(e) => e.stopPropagation()}
                        onClick={(e) => { e.stopPropagation(); updateSelectedElementStyle("text-align", "left"); }}
                        className={`w-7 h-7 flex items-center justify-center rounded transition-colors ${el.textAlign === "left" || !el.textAlign ? "bg-blue-600/20 text-blue-400 border border-blue-500/30" : "bg-slate-900 hover:bg-slate-800 text-slate-400 border border-transparent"}`}
                        title={t("Aligner à gauche", "Aligner à gauche")}
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="21" y1="6" x2="3" y2="6"/><line x1="15" y1="12" x2="3" y2="12"/><line x1="17" y1="18" x2="3" y2="18"/></svg>
                      </button>
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onTouchStart={(e) => e.stopPropagation()}
                        onClick={(e) => { e.stopPropagation(); updateSelectedElementStyle("text-align", "center"); }}
                        className={`w-7 h-7 flex items-center justify-center rounded transition-colors ${el.textAlign === "center" ? "bg-blue-600/20 text-blue-400 border border-blue-500/30" : "bg-slate-900 hover:bg-slate-800 text-slate-400 border border-transparent"}`}
                        title={t("Centrer", "Centrer")}
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="21" y1="6" x2="3" y2="6"/><line x1="19" y1="12" x2="5" y2="12"/><line x1="19" y1="18" x2="5" y2="18"/></svg>
                      </button>
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onTouchStart={(e) => e.stopPropagation()}
                        onClick={(e) => { e.stopPropagation(); updateSelectedElementStyle("text-align", "right"); }}
                        className={`w-7 h-7 flex items-center justify-center rounded transition-colors ${el.textAlign === "right" ? "bg-blue-600/20 text-blue-400 border border-blue-500/30" : "bg-slate-900 hover:bg-slate-800 text-slate-400 border border-transparent"}`}
                        title={t("Aligner à droite", "Aligner à droite")}
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="21" y1="6" x2="3" y2="6"/><line x1="21" y1="12" x2="9" y2="12"/><line x1="21" y1="18" x2="7" y2="18"/></svg>
                      </button>
                    </div>
                  </div>
                )}
                {/* Rotation de l'élément */}
                {el.type !== "table" && (
                  <div className="flex flex-col space-y-1.5 border-t border-slate-900/60 pt-2 pb-0.5 px-0.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] text-slate-300 font-extrabold uppercase tracking-wide flex items-center">
                        <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="mr-1 text-indigo-400">
                          <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/>
                        </svg>
                        Rotation ({(el.rotation || 0)}°)
                      </span>
                      <div className="flex items-center space-x-1.5">
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()} 
                          onTouchStart={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            rotateElement(el.id, e);
                          }}
                          className="px-1.5 h-5 flex items-center justify-center bg-slate-900 hover:bg-slate-800 active:bg-slate-750 rounded border border-slate-700 text-blue-400 font-bold text-[10px] cursor-pointer transition-colors"
                          title={t("Pivoter de +90°", "Pivoter de +90°")}
                        >
                          +90°
                        </button>
                        {(el.rotation || 0) !== 0 && (
                          <button
                            type="button"
                            onPointerDown={(e) => e.stopPropagation()} 
                            onTouchStart={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              const updated = (doc.elements || []).map((item: any) => item.id === el.id ? { ...item, rotation: 0 } : item);
                              if (onChangeDocument) onChangeDocument({ ...doc, elements: updated });
                            }}
                            className="px-1.5 h-5 flex items-center justify-center bg-slate-900 hover:bg-slate-800 active:bg-slate-750 rounded border border-slate-700 text-slate-300 font-bold text-[8px] uppercase cursor-pointer transition-colors"
                            title={t("Réinitialiser la rotation à 0°", "Réinitialiser la rotation à 0°")}
                          >
                            Reset
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center space-x-2">
                      <input
                        type="range"
                        min="0"
                        max="359"
                        value={el.rotation || 0}
                        onPointerDown={(e) => e.stopPropagation()} 
                        onTouchStart={(e) => e.stopPropagation()}
                        onChange={(e) => {
                          const val = parseInt(e.target.value);
                          const updated = (doc.elements || []).map((item: any) => item.id === el.id ? { ...item, rotation: val } : item);
                          if (onChangeDocument) onChangeDocument({ ...doc, elements: updated });
                        }}
                        className="flex-1 accent-blue-500 h-1 bg-slate-800 rounded-lg appearance-none cursor-pointer"
                      />
                    </div>
                  </div>
                )}

                {/* Table Specific Controls */}
                {el.type === "table" && (
                  <div className="flex flex-col space-y-1.5 border-t border-slate-900 pt-1.5">
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onTouchStart={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingTableElementId(el.id);
                      }}
                      className="w-full h-7 flex items-center justify-center bg-blue-600 hover:bg-blue-500 rounded-lg text-white text-[11px] font-bold transition-colors cursor-pointer border border-blue-600 shadow-md shadow-blue-600/10"
                      title={t("Ouvrir l'éditeur de données", "Ouvrir l'éditeur de données")}
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="mr-1"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 1 1 3 3L12 15l-4 1 1-4z"/></svg>
                      <span>{t("Saisir / Modifier Données", "Saisir / Modifier Données")}</span>
                    </button>
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onTouchStart={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        updateSelectedElementStyle("table-add-total-row", "");
                      }}
                      className="w-full h-6.5 flex items-center justify-center bg-emerald-700 hover:bg-emerald-600 rounded-lg text-white text-[10px] font-bold transition-colors cursor-pointer border border-emerald-600 shadow-xs"
                      title={t("Ajouter une ligne de Total Général avec calculs automatiques", "Ajouter une ligne de Total Général avec calculs automatiques")}
                    >
                      <span>{t("∑ + Ligne Total (=SOMME)", "∑ + Ligne Total (=SOMME)")}</span>
                    </button>
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onTouchStart={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        updateSelectedElementStyle("table-add-total-all-cols", "");
                      }}
                      className="w-full h-6.5 flex items-center justify-center bg-indigo-700 hover:bg-indigo-600 rounded-lg text-white text-[10px] font-bold transition-colors cursor-pointer border border-indigo-600 shadow-xs"
                      title={t("Calculer la somme de toutes les colonnes", "Calculer la somme de toutes les colonnes")}
                    >
                      <span>{t("∑ Somme des Colonnes", "∑ Somme des Colonnes")}</span>
                    </button>
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onTouchStart={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        try {
                          const parsed = JSON.parse(el.content);
                          exportTableToCSV(parsed.headers || [], parsed.rows || [], "tableau_document.csv");
                        } catch (err) {
                          console.error(err);
                        }
                      }}
                      className="w-full h-6.5 flex items-center justify-center bg-green-700 hover:bg-green-600 rounded-lg text-white text-[10px] font-bold transition-colors cursor-pointer border border-green-600 shadow-xs"
                      title={t("Télécharger le tableau en format CSV / Excel", "Télécharger le tableau en format CSV / Excel")}
                    >
                      <span>{t("📊 Exporter en Excel (.csv)", "📊 Exporter en Excel (.csv)")}</span>
                    </button>
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center space-x-1 bg-slate-900/60 p-0.5 rounded-lg border border-slate-800 w-full justify-between px-1.5 h-7">
                        <span className="text-[9px] text-slate-400 font-bold uppercase">Lignes</span>
                        <div className="flex items-center space-x-0.5">
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); updateSelectedElementStyle("table-delete-row", ""); }}
                            className="w-4.5 h-4.5 flex items-center justify-center hover:bg-slate-800 rounded text-slate-200 text-xs font-bold"
                          >
                            -
                          </button>
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); updateSelectedElementStyle("table-add-row", ""); }}
                            className="w-4.5 h-4.5 flex items-center justify-center hover:bg-slate-800 rounded text-slate-200 text-xs font-bold"
                          >
                            +
                          </button>
                        </div>
                      </div>
                      <div className="flex items-center space-x-1 bg-slate-900/60 p-0.5 rounded-lg border border-slate-800 w-full justify-between px-1.5 h-7">
                        <span className="text-[9px] text-slate-400 font-bold uppercase">Colonnes</span>
                        <div className="flex items-center space-x-0.5">
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); updateSelectedElementStyle("table-delete-col", ""); }}
                            className="w-4.5 h-4.5 flex items-center justify-center hover:bg-slate-800 rounded text-slate-200 text-xs font-bold"
                          >
                            -
                          </button>
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); updateSelectedElementStyle("table-add-col", ""); }}
                            className="w-4.5 h-4.5 flex items-center justify-center hover:bg-slate-800 rounded text-slate-200 text-xs font-bold"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Direct Color Palettes in Toolbar (✍️ Texte / ⬜ Fond / 🖼️ Contour) */}
                <div className="flex flex-col space-y-2.5 border-t border-slate-900 pt-2.5 text-[10px]">
                  {/* Row 3A: Text Color Section - ONLY for text elements */}
                  {(isText || el.type === "shape") && (
                    <div className="flex flex-col space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-extrabold uppercase tracking-wider text-slate-400">
                          {isText ? "✍️ Couleur du Texte" : "🎨 Couleur de l'élément"}
                        </span>
                        <span className="w-3 h-3 rounded-full border border-slate-800" style={{ background: el.color || "#1e293b" }} />
                      </div>
                      
                      {/* Horizontal scroll container designed to show exactly 3 items at once */}
                      <div className="flex items-center space-x-1.5 overflow-x-auto scrollbar-none pb-1 w-full bg-slate-900/40 p-1.5 rounded-xl border border-slate-900/60 scroll-smooth snap-x snap-mandatory">
                        {[
                          { value: "#1e293b", label: "Sombre" },
                          { value: "#ffffff", label: "Blanc" },
                          { value: "#ef4444", label: "Rouge" },
                          { value: "linear-gradient(135deg, #bf953f 0%, #fcf6ba 50%, #b38728 100%)", label: "✨ Or" },
                          { value: "linear-gradient(135deg, #c0c0c0 0%, #f1f2f6 50%, #7f8c8d 100%)", label: "✨ Argent" },
                          { value: "linear-gradient(135deg, #b87333 0%, #ecbcb4 50%, #caa29a 100%)", label: "✨ Bronze" },
                          { value: "linear-gradient(135deg, #10b981 0%, #059669 100%)", label: "Émeraude" },
                          { value: "linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%)", label: "Saphir" },
                          { value: "#8b5cf6", label: "Violet" }
                        ].map((item, idx) => {
                          const isSelected = el.color === item.value || (!el.color && item.value === "#1e293b");
                          return (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => updateSelectedElementStyle("color", item.value)}
                              className="w-[82px] h-7 rounded-lg border border-slate-800 hover:scale-105 active:scale-95 transition-all cursor-pointer relative shrink-0 overflow-hidden flex items-center justify-center snap-start"
                              style={{ background: item.value }}
                              title={item.label}
                            >
                              <span className="text-[9px] font-bold text-white drop-shadow-[0_1.5px_2px_rgba(0,0,0,0.9)] px-1 truncate select-none">
                                {item.label}
                              </span>
                              {isSelected && (
                                <span className="absolute right-1 top-0.5 text-[8px] text-white font-bold drop-shadow-[0_1.5px_2px_rgba(0,0,0,0.9)]">✓</span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Row 3B: Background Color Section */}
                  <div className="flex flex-col space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-extrabold uppercase tracking-wider text-slate-400">⬜ Arrière-plan & Fond</span>
                      <span className="w-3 h-3 rounded-full border border-slate-800" style={{ background: el.backgroundColor || "transparent" }} />
                    </div>
                    
                    {/* Horizontal scroll container designed to show exactly 3 items at once */}
                    <div className="flex items-center space-x-1.5 overflow-x-auto scrollbar-none pb-1 w-full bg-slate-900/40 p-1.5 rounded-xl border border-slate-900/60 scroll-smooth snap-x snap-mandatory">
                      {[
                        { value: "transparent", label: "Aucun" },
                        { value: "#ffffff", label: "Blanc" },
                        { value: "#1e293b", label: "Sombre" },
                        { value: "linear-gradient(135deg, #bf953f 0%, #fcf6ba 50%, #b38728 100%)", label: "✨ Or" },
                        { value: "linear-gradient(135deg, #c0c0c0 0%, #f1f2f6 50%, #7f8c8d 100%)", label: "✨ Argent" },
                        { value: "linear-gradient(135deg, #b87333 0%, #ecbcb4 50%, #caa29a 100%)", label: "✨ Bronze" },
                        { value: "#f1f5f9", label: "Gris C." },
                        { value: "#fee2e2", label: "Rouge C." },
                        { value: "#dbeafe", label: "Bleu C." },
                        { value: "#d1fae5", label: "Vert C." }
                      ].map((item, idx) => {
                        const isSelected = el.backgroundColor === item.value || (item.value === "transparent" && (!el.backgroundColor || el.backgroundColor === "transparent"));
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => updateSelectedElementStyle("element-background-color", item.value)}
                            className="w-[82px] h-7 rounded-lg border border-slate-800 hover:scale-105 active:scale-95 transition-all cursor-pointer relative shrink-0 overflow-hidden flex items-center justify-center snap-start"
                            style={{ background: item.value === "transparent" ? "radial-gradient(#475569 1px, transparent 1px) 0 0/4px 4px, #0f172a" : item.value }}
                            title={item.label}
                          >
                            <span className="text-[9px] font-bold text-white drop-shadow-[0_1.5px_2px_rgba(0,0,0,0.9)] px-1 truncate select-none">
                              {item.label}
                            </span>
                            {isSelected && (
                              <span className="absolute right-1 top-0.5 text-[8px] text-white font-bold drop-shadow-[0_1.5px_2px_rgba(0,0,0,0.9)]">✓</span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Row 3C: Border & Contour section - ONLY for non-text elements */}
                  {!isText && (
                    <div className="flex items-center justify-between bg-slate-900/40 p-1.5 rounded-xl border border-slate-900/60 mt-0.5">
                      <span className="font-extrabold uppercase tracking-wider text-slate-400">🖼️ Contour</span>
                      <div className="flex items-center space-x-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            const currentWidth = el.borderWidth || 0;
                            updateSelectedElementStyle("element-border-width", `${Math.max(0, currentWidth - 1)}`);
                          }}
                          className="w-5 h-5 flex items-center justify-center bg-slate-900 hover:bg-slate-800 rounded border border-slate-800 text-white text-xs font-bold"
                        >
                          -
                        </button>
                        <span className="text-[10px] text-white font-mono min-w-[12px] text-center">{el.borderWidth || 0}px</span>
                        <button
                          type="button"
                          onClick={() => {
                            const currentWidth = el.borderWidth || 0;
                            if (!el.borderColor || el.borderColor === "transparent") {
                              updateSelectedElementStyle("element-border-color", "#1e293b");
                            }
                            updateSelectedElementStyle("element-border-width", `${Math.min(20, currentWidth + 1)}`);
                          }}
                          className="w-5 h-5 flex items-center justify-center bg-slate-900 hover:bg-slate-800 rounded border border-slate-800 text-white text-xs font-bold"
                        >
                          +
                        </button>
                        {/* Border colors presets */}
                        {["#ffffff", "#1e293b", "#ef4444", "#3b82f6"].map((bc, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => {
                              updateSelectedElementStyle("element-border-color", bc);
                              if (!el.borderWidth || el.borderWidth === 0) {
                                updateSelectedElementStyle("element-border-width", "2");
                              }
                            }}
                            className={`w-4 h-4 rounded-full border border-slate-800 relative hover:scale-110 transition-transform ${el.borderColor === bc ? 'ring-1 ring-white' : ''}`}
                            style={{ background: bc }}
                          />
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Row 3D: Angles Arrondis (Border Radius) & Opacity controls for all element types */}
                  <div className="flex flex-col space-y-1.5 pt-1 border-t border-slate-900/60 mt-1">
                    {/* Border Radius */}
                    <div className="flex items-center justify-between bg-slate-900/40 p-1.5 rounded-xl border border-slate-900/60">
                      <span className="font-extrabold uppercase tracking-wider text-slate-400">💫 Arrondi d'Angle</span>
                      <div className="flex items-center space-x-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            const currentRad = el.borderRadius !== undefined ? el.borderRadius : 0;
                            updateSelectedElementStyle("element-border-radius", `${Math.max(0, currentRad - 4)}`);
                          }}
                          className="w-5 h-5 flex items-center justify-center bg-slate-900 hover:bg-slate-800 rounded border border-slate-800 text-white text-xs font-bold cursor-pointer transition-colors"
                        >
                          -
                        </button>
                        <span className="text-[10px] text-white font-mono min-w-[28px] text-center">{el.borderRadius !== undefined ? el.borderRadius : 0}px</span>
                        <button
                          type="button"
                          onClick={() => {
                            const currentRad = el.borderRadius !== undefined ? el.borderRadius : 0;
                            updateSelectedElementStyle("element-border-radius", `${Math.min(100, currentRad + 4)}`);
                          }}
                          className="w-5 h-5 flex items-center justify-center bg-slate-900 hover:bg-slate-800 rounded border border-slate-800 text-white text-xs font-bold cursor-pointer transition-colors"
                        >
                          +
                        </button>
                        {/* Quick presets */}
                        <div className="flex space-x-1 pl-1">
                          {[0, 8, 20, 999].map((rad) => (
                            <button
                              key={rad}
                              type="button"
                              onClick={() => updateSelectedElementStyle("element-border-radius", `${rad}`)}
                              className="w-4 h-4 rounded bg-slate-800 hover:bg-slate-700 text-[8px] text-slate-300 font-bold flex items-center justify-center cursor-pointer transition-colors"
                              title={`${rad}px`}
                            >
                              {rad === 999 ? "○" : rad}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Opacity */}
                    <div className="flex items-center justify-between bg-slate-900/40 p-1.5 rounded-xl border border-slate-900/60">
                      <span className="font-extrabold uppercase tracking-wider text-slate-400">👁️ Opacité</span>
                      <div className="flex items-center space-x-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            const currentOp = el.opacity !== undefined ? el.opacity : 100;
                            updateSelectedElementStyle("element-opacity", `${Math.max(10, currentOp - 10)}`);
                          }}
                          className="w-5 h-5 flex items-center justify-center bg-slate-900 hover:bg-slate-800 rounded border border-slate-800 text-white text-xs font-bold cursor-pointer transition-colors"
                        >
                          -
                        </button>
                        <span className="text-[10px] text-white font-mono min-w-[28px] text-center">{el.opacity !== undefined ? el.opacity : 100}%</span>
                        <button
                          type="button"
                          onClick={() => {
                            const currentOp = el.opacity !== undefined ? el.opacity : 100;
                            updateSelectedElementStyle("element-opacity", `${Math.min(100, currentOp + 10)}`);
                          }}
                          className="w-5 h-5 flex items-center justify-center bg-slate-900 hover:bg-slate-800 rounded border border-slate-800 text-white text-xs font-bold cursor-pointer transition-colors"
                        >
                          +
                        </button>
                        <input
                          type="range"
                          min="10"
                          max="100"
                          step="5"
                          value={el.opacity !== undefined ? el.opacity : 100}
                          onChange={(e) => updateSelectedElementStyle("element-opacity", e.target.value)}
                          className="w-14 h-1 bg-slate-850 rounded-lg appearance-none cursor-pointer accent-indigo-500"
                        />
                      </div>
                    </div>
                  </div>
                </div>
                </div>

                {/* Row 4: Duplicate & Delete actions */}
                <div className="flex items-center justify-between gap-1.5 border-t border-slate-900 pt-1.5">
                  <button
                    type="button"
                    onClick={(e) => duplicateSelectedElement(e)}
                    className="flex-1 h-7.5 flex items-center justify-center space-x-1 hover:bg-slate-900 active:bg-slate-850 rounded-lg text-emerald-400 hover:text-emerald-300 transition-colors border border-slate-800 text-[10px] font-bold uppercase tracking-wider cursor-pointer"
                    title={t("Dupliquer", "Dupliquer")}
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                    <span>{t("Dupliquer", "Dupliquer")}</span>
                  </button>

                  <button
                    type="button"
                    onClick={(e) => deleteSelectedElement(e)}
                    className="flex-1 h-7.5 flex items-center justify-center space-x-1 hover:bg-red-955 active:bg-red-900 rounded-lg text-red-400 hover:text-red-300 transition-colors border border-red-950/40 text-[10px] font-bold uppercase tracking-wider cursor-pointer"
                    title={t("Supprimer", "Supprimer")}
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18M19 6v14a2 2 0 0 1-2 2V7H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
                    <span>{t("Supprimer", "Supprimer")}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        );
      })()}


      {/* Link Prompt Popover */}
      {showLinkPrompt && (
        <div className="fixed inset-0 z-[6000] flex items-center justify-center bg-slate-900/20 backdrop-blur-sm" onClick={() => setShowLinkPrompt(false)}>
          <div className="bg-white rounded-xl shadow-2xl p-4 w-full max-w-sm border border-slate-200 animate-scale-in" onClick={e => e.stopPropagation()}>
            <h3 className="text-sm font-bold text-slate-800 mb-3">Insérer un lien</h3>
            <input
              autoFocus
              type="text"
              placeholder={t("https://... ou #nom-id", "https://... ou #nom-id")}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 mb-3 text-sm text-slate-900 bg-white"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (linkSelection) {
                    if (linkUrl) {
                      const selection = window.getSelection();
                      selection?.removeAllRanges();
                      selection?.addRange(linkSelection);
                      executeCommand('createLink', linkUrl, linkSelection);
                    }
                  } else if (selectedElementIds.length === 1) {
                    const updated = (doc.elements || []).map(el => {
                      if (el.id === selectedElementIds[0]) {
                        if (linkUrl) return { ...el, link: linkUrl };
                        const { link, ...rest } = el;
                        return rest as any;
                      }
                      return el;
                    });
                    if (onChangeDocument) onChangeDocument({ ...doc, elements: updated });
                  }
                  setShowLinkPrompt(false);
                } else if (e.key === 'Escape') {
                  setShowLinkPrompt(false);
                }
              }}
            />
            <div className="flex justify-end space-x-2">
              <button 
                className="px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-md transition-colors"
                onClick={() => setShowLinkPrompt(false)}
              >
                Annuler
              </button>
              <button 
                className="px-3 py-1.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors"
                onClick={() => {
                  if (linkSelection) {
                    if (linkUrl) {
                      const selection = window.getSelection();
                      selection?.removeAllRanges();
                      selection?.addRange(linkSelection);
                      executeCommand('createLink', linkUrl, linkSelection);
                    }
                  } else if (selectedElementIds.length === 1) {
                    const updated = (doc.elements || []).map(el => {
                      if (el.id === selectedElementIds[0]) {
                        if (linkUrl) return { ...el, link: linkUrl };
                        const { link, ...rest } = el;
                        return rest as any;
                      }
                      return el;
                    });
                    if (onChangeDocument) onChangeDocument({ ...doc, elements: updated });
                  }
                  setShowLinkPrompt(false);
                }}
              >
                Insérer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Voice Interim Text Indicator */}
      {interimVoiceText && isVoiceListening && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-[1000] max-w-[80vw] sm:max-w-md pointer-events-none">
          <div className="bg-slate-900/90 backdrop-blur-md text-white px-5 py-3 rounded-2xl shadow-2xl border border-slate-700/50 flex flex-col items-center animate-fade-in transition-all">
            <div className="flex items-center space-x-2 text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-blue-500"></span>
              </span>
              <span>{t("Dictée en cours", "Dictée en cours")}</span>
            </div>
            <div className="text-sm font-medium text-center text-slate-100 italic break-words w-full">
              {interimVoiceText}
            </div>
          </div>
        </div>
      )}
    
      {showFlipbook && (
        <FlipbookViewer document={doc} onClose={() => setShowFlipbook(false)} onExportHTML={() => handleExport('html-flipbook')} />
      )}
    </DndContext>
  );
}
