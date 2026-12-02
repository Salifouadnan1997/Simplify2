import React, { useEffect, useRef } from 'react';
import { DocumentElement, PdfTextRun } from '../types';

interface SelectionOffsets {
  startOffset: number;
  endOffset: number;
  caretOffset: number;
  activeRunStyle?: Omit<PdfTextRun, 'text'>;
}

const activeSelectionByElementId = new Map<string, SelectionOffsets>();
const forceSyncCallbacksByElementId = new Map<string, (runs: PdfTextRun[]) => void>();

export function getActiveRichTextSelection(elementId: string): SelectionOffsets | undefined {
  return activeSelectionByElementId.get(elementId);
}

export function clearActiveRichTextSelection(elementId: string): void {
  activeSelectionByElementId.delete(elementId);
}

function normalizeRunStyle(
  run: Partial<PdfTextRun>,
  el: DocumentElement,
  fallbackColor: string
): Omit<PdfTextRun, 'text'> {
  return {
    fontFamily: run.fontFamily || el.fontFamily || 'Inter',
    originalFontName: run.originalFontName || el.originalFontName,
    fontSize: Number(run.fontSize || el.fontSize || 14),
    fontWeight: run.fontWeight || el.fontWeight || 'normal',
    fontStyle: run.fontStyle || el.fontStyle || 'normal',
    textDecoration: run.textDecoration || el.textDecoration || 'none',
    color: run.color || fallbackColor || el.color || '#0f172a',
    letterSpacing: run.letterSpacing !== undefined ? run.letterSpacing : el.letterSpacing
  };
}

export function areRunStylesEqual(a: Omit<PdfTextRun, 'text'>, b: Omit<PdfTextRun, 'text'>): boolean {
  const fsA = Number(a.fontSize || 14);
  const fsB = Number(b.fontSize || 14);
  const lsA = Number(a.letterSpacing || 0);
  const lsB = Number(b.letterSpacing || 0);
  return (
    (a.fontFamily || 'Inter') === (b.fontFamily || 'Inter') &&
    Math.abs(fsA - fsB) < 0.15 &&
    (a.fontWeight || 'normal') === (b.fontWeight || 'normal') &&
    (a.fontStyle || 'normal') === (b.fontStyle || 'normal') &&
    (a.textDecoration || 'none') === (b.textDecoration || 'none') &&
    (a.color || '#0f172a').toLowerCase() === (b.color || '#0f172a').toLowerCase() &&
    Math.abs(lsA - lsB) < 0.05
  );
}

export function compactTextRuns(runs: PdfTextRun[]): PdfTextRun[] {
  const result: PdfTextRun[] = [];
  for (const r of runs) {
    if (!r.text) continue;
    if (result.length > 0) {
      const prev = result[result.length - 1];
      if (areRunStylesEqual(prev, r)) {
        prev.text += r.text;
        continue;
      }
    }
    result.push({ ...r });
  }
  return result;
}

export function getEffectiveTextRuns(el: DocumentElement, fallbackColor: string): PdfTextRun[] {
  const baseStyle = normalizeRunStyle({}, el, fallbackColor);
  if (el.textRuns && Array.isArray(el.textRuns) && el.textRuns.length > 0) {
    const combinedRunsText = el.textRuns.map((r) => r.text).join('');
    // If content matches textRuns length or textRuns are valid, normalize each run
    if (combinedRunsText.length > 0) {
      return el.textRuns.map((r) => ({
        text: r.text,
        ...normalizeRunStyle(r, el, fallbackColor)
      }));
    }
  }
  return [
    {
      text: el.content || '',
      ...baseStyle
    }
  ];
}

/**
 * Replaces the plain text of an element while preserving the primary run's style (used e.g. when updating clickable link text).
 */
export function updateRunsWithNewPlainText(el: DocumentElement, newText: string): PdfTextRun[] {
  const existing = getEffectiveTextRuns(el, el.color || '#0f172a');
  const firstStyle = existing[0] || normalizeRunStyle({}, el, el.color || '#0f172a');
  return [
    {
      ...firstStyle,
      text: newText
    }
  ];
}

/**
 * Applies a toolbar style change (`font-family`, `font-size`, `bold`, `italic`, `underline`, `color`)
 * either to the currently selected character range `[startOffset, endOffset]` inside the active editor,
 * or to all runs in the element if no character range is selected.
 */
export function applyStyleToElementAndRuns(
  el: DocumentElement,
  styleKey: string,
  styleValue: string,
  isEditingThisElement: boolean
): DocumentElement {
  const fallbackColor = el.color || '#0f172a';
  const currentRuns = getEffectiveTextRuns(el, fallbackColor);
  const sel = isEditingThisElement ? activeSelectionByElementId.get(el.id) : undefined;
  const hasRangeSelection = Boolean(sel && sel.endOffset > sel.startOffset);

  const mutateRunStyle = (run: PdfTextRun, allCurrentlyActive: boolean): PdfTextRun => {
    const next = { ...run };
    if (styleKey === 'font-family') {
      next.fontFamily = styleValue;
    } else if (styleKey === 'font-size') {
      const nextSize = Math.max(6, parseFloat(styleValue) || 14);
      const baseOldSize = el.fontSize || run.fontSize || 14;
      const delta = nextSize - baseOldSize;
      next.fontSize = Number(Math.max(6, (run.fontSize || baseOldSize) + delta).toFixed(1));
    } else if (styleKey === 'bold') {
      next.fontWeight = allCurrentlyActive ? 'normal' : 'bold';
    } else if (styleKey === 'italic') {
      next.fontStyle = allCurrentlyActive ? 'normal' : 'italic';
    } else if (styleKey === 'underline') {
      next.textDecoration = allCurrentlyActive ? 'none' : 'underline';
    } else if (styleKey === 'color') {
      next.color = styleValue;
    }
    return next;
  };

  let updatedRuns: PdfTextRun[];
  let updatedEl: DocumentElement = { ...el, isModified: true };

  if (hasRangeSelection && sel) {
    const { startOffset, endOffset } = sel;
    // Check if all runs inside [startOffset, endOffset] already have bold/italic/underline active
    let cursor = 0;
    const overlappingRuns: PdfTextRun[] = [];
    for (const run of currentRuns) {
      const rStart = cursor;
      const rEnd = cursor + run.text.length;
      cursor = rEnd;
      if (rEnd > startOffset && rStart < endOffset) {
        overlappingRuns.push(run);
      }
    }

    const allCurrentlyActive =
      overlappingRuns.length > 0 &&
      overlappingRuns.every((r) => {
        if (styleKey === 'bold') return r.fontWeight === 'bold' || r.fontWeight === '700';
        if (styleKey === 'italic') return r.fontStyle === 'italic';
        if (styleKey === 'underline') return r.textDecoration === 'underline';
        return false;
      });

    const splitRuns: PdfTextRun[] = [];
    let pos = 0;
    for (const run of currentRuns) {
      const rStart = pos;
      const rEnd = pos + run.text.length;
      pos = rEnd;

      if (rEnd <= startOffset || rStart >= endOffset) {
        splitRuns.push(run);
        continue;
      }

      const relStart = Math.max(0, startOffset - rStart);
      const relEnd = Math.min(run.text.length, endOffset - rStart);

      if (relStart > 0) {
        splitRuns.push({
          ...run,
          text: run.text.slice(0, relStart)
        });
      }
      if (relEnd > relStart) {
        splitRuns.push(
          mutateRunStyle(
            {
              ...run,
              text: run.text.slice(relStart, relEnd)
            },
            allCurrentlyActive
          )
        );
      }
      if (relEnd < run.text.length) {
        splitRuns.push({
          ...run,
          text: run.text.slice(relEnd)
        });
      }
    }

    updatedRuns = compactTextRuns(splitRuns);
  } else {
    const allCurrentlyActive = currentRuns.every((r) => {
      if (styleKey === 'bold') return r.fontWeight === 'bold' || r.fontWeight === '700';
      if (styleKey === 'italic') return r.fontStyle === 'italic';
      if (styleKey === 'underline') return r.textDecoration === 'underline';
      return false;
    });

    updatedRuns = compactTextRuns(currentRuns.map((r) => mutateRunStyle(r, allCurrentlyActive)));

    if (styleKey === 'font-family') updatedEl.fontFamily = styleValue;
    if (styleKey === 'font-size') updatedEl.fontSize = Math.max(6, parseFloat(styleValue) || 14);
    if (styleKey === 'bold') updatedEl.fontWeight = allCurrentlyActive ? 'normal' : 'bold';
    if (styleKey === 'italic') updatedEl.fontStyle = allCurrentlyActive ? 'normal' : 'italic';
    if (styleKey === 'underline') updatedEl.textDecoration = allCurrentlyActive ? 'none' : 'underline';
    if (styleKey === 'color') updatedEl.color = styleValue;
  }

  updatedEl.textRuns = updatedRuns;
  updatedEl.content = updatedRuns.map((r) => r.text).join('');

  const syncCb = forceSyncCallbacksByElementId.get(el.id);
  if (syncCb) {
    syncCb(updatedRuns);
  }

  return updatedEl;
}

function escapeHtml(str: string): string {
  return (str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Generates static HTML string for `renderElements.ts` (PDF/Image/Flipbook export) and Word Mode
 * preserving every individual `PdfTextRun`'s exact font, size, weight, style, decoration, and color.
 */
export function renderTextRunsStaticInnerHtml(el: DocumentElement, fallbackColor: string): string {
  const runs = getEffectiveTextRuns(el, fallbackColor);
  if (runs.length === 0) return '';
  return runs
    .map((run) => {
      const ff = run.fontFamily || el.fontFamily || 'Inter';
      const fs = run.fontSize || el.fontSize || 14;
      const fw = run.fontWeight || el.fontWeight || 'normal';
      const fst = run.fontStyle || el.fontStyle || 'normal';
      const td = run.textDecoration || el.textDecoration || 'none';
      const col = run.color || fallbackColor || '#0f172a';
      const ls = run.letterSpacing !== undefined ? `letter-spacing: ${run.letterSpacing}px;` : '';
      return `<span style="font-family: '${ff}', system-ui, -apple-system, sans-serif; font-size: ${fs}px; font-weight: ${fw}; font-style: ${fst}; text-decoration: ${td}; color: ${col}; ${ls}">${escapeHtml(run.text)}</span>`;
    })
    .join('');
}

function populateContentEditableDom(
  container: HTMLElement,
  runs: PdfTextRun[],
  el: DocumentElement,
  fallbackColor: string
) {
  container.innerHTML = '';
  const effective = runs.length > 0 ? runs : getEffectiveTextRuns(el, fallbackColor);

  effective.forEach((run, idx) => {
    const span = document.createElement('span');
    span.setAttribute('data-run-idx', String(idx));
    const ff = run.fontFamily || el.fontFamily || 'Inter';
    const fs = run.fontSize || el.fontSize || 14;
    const fw = run.fontWeight || el.fontWeight || 'normal';
    const fst = run.fontStyle || el.fontStyle || 'normal';
    const td = run.textDecoration || el.textDecoration || 'none';
    const col = run.color || fallbackColor || '#0f172a';

    span.style.fontFamily = `'${ff}', system-ui, -apple-system, sans-serif`;
    span.style.fontSize = `${fs}px`;
    span.style.fontWeight = String(fw);
    span.style.fontStyle = String(fst);
    span.style.textDecoration = String(td);
    span.style.color = col;
    if (run.letterSpacing !== undefined) {
      span.style.letterSpacing = `${run.letterSpacing}px`;
    }

    span.setAttribute('data-ff', ff);
    span.setAttribute('data-fs', String(fs));
    span.setAttribute('data-fw', String(fw));
    span.setAttribute('data-fst', String(fst));
    span.setAttribute('data-td', String(td));
    span.setAttribute('data-col', col);
    if (run.letterSpacing !== undefined) {
      span.setAttribute('data-ls', String(run.letterSpacing));
    }
    if (run.originalFontName) {
      span.setAttribute('data-orig-font', run.originalFontName);
    }

    span.textContent = run.text;
    container.appendChild(span);
  });
}

function readSpanRunStyle(
  node: HTMLElement,
  fallbackStyle: Omit<PdfTextRun, 'text'>
): Omit<PdfTextRun, 'text'> {
  const ff = node.getAttribute('data-ff') || fallbackStyle.fontFamily || 'Inter';
  const fsAttr = node.getAttribute('data-fs');
  const fs = fsAttr ? parseFloat(fsAttr) : (parseFloat(node.style.fontSize) || fallbackStyle.fontSize || 14);
  const fw = node.getAttribute('data-fw') || node.style.fontWeight || fallbackStyle.fontWeight || 'normal';
  const fst = node.getAttribute('data-fst') || node.style.fontStyle || fallbackStyle.fontStyle || 'normal';
  const td = node.getAttribute('data-td') || node.style.textDecoration || fallbackStyle.textDecoration || 'none';
  const col = node.getAttribute('data-col') || node.style.color || fallbackStyle.color || '#0f172a';
  const lsAttr = node.getAttribute('data-ls');
  const ls = lsAttr !== null && lsAttr !== '' ? parseFloat(lsAttr) : fallbackStyle.letterSpacing;
  const origFont = node.getAttribute('data-orig-font') || fallbackStyle.originalFontName;

  return {
    fontFamily: ff,
    originalFontName: origFont,
    fontSize: Number(fs.toFixed(1)),
    fontWeight: fw,
    fontStyle: fst,
    textDecoration: td,
    color: col,
    letterSpacing: ls
  };
}

function parseDomToTextRuns(
  root: HTMLElement,
  activeCaretStyle: Omit<PdfTextRun, 'text'>,
  fallbackStyle: Omit<PdfTextRun, 'text'>
): PdfTextRun[] {
  const extracted: PdfTextRun[] = [];

  const walk = (node: Node, inheritedStyle: Omit<PdfTextRun, 'text'>, isDirectRootChild: boolean) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const txt = node.textContent || '';
      if (txt.length > 0) {
        // Bare text node directly under root means the user deleted a span and typed replacement characters:
        // inherit activeCaretStyle so the replaced word keeps its exact original style!
        const styleToUse = isDirectRootChild ? activeCaretStyle : inheritedStyle;
        extracted.push({
          text: txt,
          ...styleToUse
        });
      }
      return;
    }

    if (node.nodeType === Node.ELEMENT_NODE) {
      const elNode = node as HTMLElement;
      const tag = elNode.tagName.toUpperCase();

      if (tag === 'BR') {
        extracted.push({
          text: '\n',
          ...inheritedStyle
        });
        return;
      }

      let nextStyle = { ...inheritedStyle };
      if (elNode.hasAttribute('data-run-idx') || elNode.hasAttribute('data-ff') || tag === 'SPAN') {
        nextStyle = readSpanRunStyle(elNode, inheritedStyle);
      } else if (tag === 'B' || tag === 'STRONG') {
        nextStyle.fontWeight = 'bold';
      } else if (tag === 'I' || tag === 'EM') {
        nextStyle.fontStyle = 'italic';
      } else if (tag === 'U') {
        nextStyle.textDecoration = 'underline';
      }

      const isBlockWrapper = (tag === 'DIV' || tag === 'P') && extracted.length > 0;
      if (isBlockWrapper && !extracted[extracted.length - 1].text.endsWith('\n')) {
        extracted.push({
          text: '\n',
          ...nextStyle
        });
      }

      const children = Array.from(elNode.childNodes);
      for (const child of children) {
        walk(child, nextStyle, false);
      }
    }
  };

  const rootChildren = Array.from(root.childNodes);
  for (const child of rootChildren) {
    walk(child, fallbackStyle, true);
  }

  return compactTextRuns(extracted);
}

function computeSelectionWithinRoot(
  root: HTMLElement,
  fallbackStyle: Omit<PdfTextRun, 'text'>
): SelectionOffsets | null {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return null;
  const range = sel.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) return null;

  const preStartRange = range.cloneRange();
  preStartRange.selectNodeContents(root);
  preStartRange.setEnd(range.startContainer, range.startOffset);
  const startOffset = preStartRange.toString().length;

  const selectedLength = range.toString().length;
  const endOffset = startOffset + selectedLength;

  // Determine the style of the span at startContainer (or immediately before if at offset 0 of next span)
  let targetSpan: HTMLElement | null = null;
  let curr: Node | null = range.startContainer;
  while (curr && curr !== root) {
    if (curr.nodeType === Node.ELEMENT_NODE && (curr as HTMLElement).hasAttribute('data-run-idx')) {
      targetSpan = curr as HTMLElement;
      break;
    }
    curr = curr.parentNode;
  }

  const activeRunStyle = targetSpan ? readSpanRunStyle(targetSpan, fallbackStyle) : fallbackStyle;

  return {
    startOffset,
    endOffset,
    caretOffset: endOffset,
    activeRunStyle
  };
}

function restoreCaretAtOffset(root: HTMLElement, targetOffset: number) {
  const sel = window.getSelection();
  if (!sel) return;

  let remaining = Math.max(0, targetOffset);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
  let textNode: Node | null = walker.nextNode();
  let lastTextNode: Node | null = null;

  while (textNode) {
    lastTextNode = textNode;
    const len = (textNode.textContent || '').length;
    if (remaining <= len) {
      const range = document.createRange();
      range.setStart(textNode, remaining);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
      return;
    }
    remaining -= len;
    textNode = walker.nextNode();
  }

  if (lastTextNode) {
    const range = document.createRange();
    const len = (lastTextNode.textContent || '').length;
    range.setStart(lastTextNode, len);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
  }
}

export interface RichTextRunsBlockProps {
  el: DocumentElement;
  safeElH: number;
  safeTextBg: string;
  safeTextColor: string;
  isLegacyTextCard: boolean;
  isEditing: boolean;
  isExporting: boolean;
  onUpdateElement: (nextContent: string, nextRuns: PdfTextRun[]) => void;
  onExitEditing: () => void;
}

export const RichTextRunsBlock: React.FC<RichTextRunsBlockProps> = ({
  el,
  safeElH,
  safeTextBg,
  safeTextColor,
  isLegacyTextCard,
  isEditing,
  isExporting,
  onUpdateElement,
  onExitEditing
}) => {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const fallbackStyle = normalizeRunStyle({}, el, safeTextColor);
  const activeRunStyleRef = useRef<Omit<PdfTextRun, 'text'>>(fallbackStyle);

  const effectiveRuns = getEffectiveTextRuns(el, safeTextColor);
  const isPdfText = Boolean(el.id?.startsWith('el_pdf_') || el.sourceType === 'pdf_native' || isLegacyTextCard);
  const computedLineHeight =
    el.lineHeight !== undefined ? `${el.lineHeight}` : isPdfText ? '1.16' : '1.35';
  const computedPadding = isPdfText ? '0px' : '4px 6px';

  const containerStyle: React.CSSProperties = {
    fontFamily: `'${el.fontFamily || 'Inter'}', system-ui, -apple-system, sans-serif`,
    fontSize: `${el.fontSize || 14}px`,
    fontWeight: el.fontWeight || 'normal',
    fontStyle: el.fontStyle || 'normal',
    textDecoration: el.textDecoration || 'none',
    textAlign: (el.textAlign || 'left') as any,
    width: el.scaleX !== undefined && el.scaleX !== 1 ? `${100 / el.scaleX}%` : '100%',
    minHeight: `${safeElH}px`,
    height: 'auto',
    background: safeTextBg,
    color: safeTextColor,
    outline: 'none',
    border: 'none',
    pointerEvents: isEditing ? 'auto' : 'none',
    padding: computedPadding,
    margin: 0,
    letterSpacing: el.letterSpacing !== undefined ? `${el.letterSpacing}px` : undefined,
    lineHeight: computedLineHeight,
    transform: el.scaleX !== undefined ? `scaleX(${el.scaleX})` : undefined,
    transformOrigin: 'left top',
    position: 'relative',
    zIndex: 10,
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
    overflow: 'visible',
    boxSizing: 'border-box',
    userSelect: isEditing ? 'text' : 'none',
    cursor: isEditing ? 'text' : 'inherit',
    ...(el.textEffect === 'shadow'
      ? { textShadow: '2px 2px 4px rgba(0,0,0,0.4)' }
      : el.textEffect === 'lift'
        ? { textShadow: '0 5px 12px rgba(0,0,0,0.35)' }
        : el.textEffect === 'hollow'
          ? {
              WebkitTextStroke: `1.5px ${safeTextColor}`,
              color: 'transparent',
              WebkitTextFillColor: 'transparent'
            }
          : el.textEffect === 'neon'
            ? {
                textShadow: `0 0 5px ${safeTextColor}, 0 0 10px ${safeTextColor}, 0 0 20px ${safeTextColor}`
              }
            : el.textEffect === 'echo'
              ? {
                  textShadow:
                    '3px 3px 0px rgba(79, 70, 229, 0.5), 6px 6px 0px rgba(79, 70, 229, 0.25)'
                }
              : {})
  };

  // Populate the contentEditable container when entering editing mode
  useEffect(() => {
    if (!isEditing) {
      forceSyncCallbacksByElementId.delete(el.id);
      return;
    }

    const node = editorRef.current;
    if (!node) return;

    populateContentEditableDom(node, effectiveRuns, el, safeTextColor);

    forceSyncCallbacksByElementId.set(el.id, (nextRuns: PdfTextRun[]) => {
      if (!editorRef.current) return;
      const prevSel = activeSelectionByElementId.get(el.id);
      populateContentEditableDom(editorRef.current, nextRuns, el, safeTextColor);
      if (prevSel) {
        restoreCaretAtOffset(editorRef.current, prevSel.caretOffset);
      }
    });

    return () => {
      forceSyncCallbacksByElementId.delete(el.id);
    };
  }, [isEditing, el.id]);

  const updateSelectionTracking = () => {
    const node = editorRef.current;
    if (!node) return;
    const selInfo = computeSelectionWithinRoot(node, activeRunStyleRef.current || fallbackStyle);
    if (selInfo) {
      if (selInfo.activeRunStyle) {
        activeRunStyleRef.current = selInfo.activeRunStyle;
      }
      activeSelectionByElementId.set(el.id, selInfo);
    }
  };

  const handleDomInput = () => {
    const node = editorRef.current;
    if (!node) return;

    const selBefore = computeSelectionWithinRoot(node, activeRunStyleRef.current || fallbackStyle);
    const caretOffset = selBefore ? selBefore.caretOffset : (node.textContent || '').length;

    const nextRuns = parseDomToTextRuns(node, activeRunStyleRef.current || fallbackStyle, fallbackStyle);
    const finalRuns =
      nextRuns.length > 0
        ? nextRuns
        : [
            {
              text: '',
              ...(activeRunStyleRef.current || fallbackStyle)
            }
          ];

    const nextPlainText = finalRuns.map((r) => r.text).join('');

    // If the browser created bare text nodes (e.g. after deleting a whole word and typing a new letter),
    // re-normalize the DOM spans immediately and keep the caret at the exact character offset.
    const hasBareTextChild = Array.from(node.childNodes).some((c) => c.nodeType === Node.TEXT_NODE);
    if (hasBareTextChild) {
      populateContentEditableDom(node, finalRuns, el, safeTextColor);
      restoreCaretAtOffset(node, caretOffset);
    }

    updateSelectionTracking();
    onUpdateElement(nextPlainText, finalRuns);
  };

  if (!isEditing || isExporting) {
    return (
      <div style={containerStyle}>
        {effectiveRuns.map((run, idx) => {
          const ff = run.fontFamily || el.fontFamily || 'Inter';
          const fs = run.fontSize || el.fontSize || 14;
          const fw = run.fontWeight || el.fontWeight || 'normal';
          const fst = run.fontStyle || el.fontStyle || 'normal';
          const td = run.textDecoration || el.textDecoration || 'none';
          const col = run.color || safeTextColor || '#0f172a';
          return (
            <span
              key={idx}
              data-run-idx={idx}
              style={{
                fontFamily: `'${ff}', system-ui, -apple-system, sans-serif`,
                fontSize: `${fs}px`,
                fontWeight: fw as any,
                fontStyle: fst as any,
                textDecoration: td,
                color: el.textEffect === 'hollow' ? 'transparent' : col,
                letterSpacing: run.letterSpacing !== undefined ? `${run.letterSpacing}px` : undefined
              }}
            >
              {run.text}
            </span>
          );
        })}
      </div>
    );
  }

  return (
    <div
      ref={editorRef}
      id={`textarea-el-${el.id}`}
      contentEditable
      suppressContentEditableWarning
      spellCheck={false}
      style={containerStyle}
      className="outline-none border-none focus:outline-none"
      onPointerDown={(e) => {
        e.stopPropagation();
      }}
      onClick={(e) => {
        e.stopPropagation();
        updateSelectionTracking();
      }}
      onMouseUp={() => {
        updateSelectionTracking();
      }}
      onKeyUp={() => {
        updateSelectionTracking();
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        updateSelectionTracking();

        if (e.key === 'Escape') {
          e.preventDefault();
          onExitEditing();
          (e.currentTarget as HTMLElement).blur();
          return;
        }

        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          document.execCommand('insertText', false, '\n');
          return;
        }
      }}
      onPaste={(e) => {
        e.preventDefault();
        e.stopPropagation();
        updateSelectionTracking();
        const plain = e.clipboardData?.getData('text/plain') || '';
        if (plain) {
          document.execCommand('insertText', false, plain);
        }
      }}
      onInput={handleDomInput}
      onBlur={(e) => {
        const related = e.relatedTarget as HTMLElement | null;
        if (related && related.closest('#floating-element-toolbar')) {
          return;
        }
        onExitEditing();
      }}
    />
  );
};
