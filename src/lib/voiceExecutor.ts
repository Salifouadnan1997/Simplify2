import { VoiceAction } from "./voiceCommandParser";
import { voiceFormattingService } from "./voiceFormattingService";

export interface VoiceState {
  capsLock: boolean;
  lowercaseMode: boolean;
  capitalizeNext: boolean;
}

const currentState: VoiceState = {
  capsLock: false,
  lowercaseMode: false,
  capitalizeNext: true,
};

/**
 * Ensures caret/selection is positioned inside an active contenteditable element.
 */
export function ensureEditorFocus(activePageIndex: number = 0): Element | null {
  const activeEl = document.activeElement;
  
  let editorEl: Element | null = null;
  if (
    activeEl &&
    (activeEl.getAttribute("contenteditable") === "true" ||
      (activeEl as HTMLElement).isContentEditable)
  ) {
    editorEl = activeEl;
  } else {
    // Find active document page editor element
    editorEl =
      document.getElementById(`document-page-editor-${activePageIndex}`) ||
      document.querySelector('[contenteditable="true"]');
  }

  if (editorEl) {
    (editorEl as HTMLElement).focus();
    
    // Position selection caret at end of editorEl if selection is not inside editorEl
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !sel.anchorNode || !editorEl.contains(sel.anchorNode)) {
      const range = document.createRange();
      range.selectNodeContents(editorEl);
      range.collapse(false); // to end
      sel?.removeAllRanges();
      sel?.addRange(range);
    }
    return editorEl;
  }

  return null;
}

function getCharBeforeCaret(editorEl: Element): string {
  try {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return "";

    const range = sel.getRangeAt(0);
    const node = range.startContainer;
    const offset = range.startOffset;

    if (node.nodeType === Node.TEXT_NODE) {
      if (offset > 0) {
        return node.textContent?.charAt(offset - 1) || "";
      }
      let prev = node.previousSibling;
      while (prev) {
        if (prev.nodeName === 'BR') return '\n';
        if (prev.nodeType === Node.TEXT_NODE && prev.textContent) return prev.textContent.slice(-1);
        prev = prev.previousSibling;
      }
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      if (offset > 0) {
        const child = node.childNodes[offset - 1];
        if (child.nodeName === 'BR') return '\n';
        if (child.nodeName === 'DIV' || child.nodeName === 'P') return '\n';
        if (child && child.textContent) {
          return child.textContent.slice(-1);
        }
      }
    }

    const walker = document.createTreeWalker(editorEl, NodeFilter.SHOW_ALL, null);
    let prevText = "";
    while (walker.nextNode()) {
      if (walker.currentNode === node) {
        return prevText.slice(-1);
      }
      if (walker.currentNode.nodeName === 'BR') {
        prevText = '\n';
      } else if (walker.currentNode.nodeType === Node.TEXT_NODE) {
        prevText = walker.currentNode.textContent || "";
      }
    }
  } catch (e) {}
  return "";
}

/**
 * Executes a list of parsed VoiceActions directly on the DOM editor.
 */
export function executeVoiceActions(
  actions: VoiceAction[],
  activePageIndex: number = 0
) {
  const editorEl = ensureEditorFocus(activePageIndex);
  if (!editorEl) return;

  for (const action of actions) {
    switch (action.type) {
            case "text": {
        if (!action.value) break;

        let processedText = action.value;

        if (currentState.capsLock) {
          processedText = processedText.toUpperCase();
        } else if (currentState.lowercaseMode) {
          processedText = processedText.toLowerCase();
        } else if (currentState.capitalizeNext && /^[a-zà-ÿ]/i.test(processedText.trim())) {
          // Capitaliser la première lettre alphabétique trouvée
          const firstLetterIdx = processedText.search(/[a-zà-ÿ]/i);
          if (firstLetterIdx !== -1) {
             processedText = processedText.substring(0, firstLetterIdx) + processedText.charAt(firstLetterIdx).toUpperCase() + processedText.substring(firstLetterIdx + 1);
          }
          currentState.capitalizeNext = false;
        }

        // Vérifier si le texte se termine par un point, point d'interrogation, exclamation ou saut de ligne
        if (/[.?!\n]\s*$/.test(processedText)) {
          currentState.capitalizeNext = true;
        } else if (/[a-zà-ÿ0-9]/i.test(processedText)) {
          currentState.capitalizeNext = false;
        }

        // Smart auto-spacing before text if needed
        const prevChar = getCharBeforeCaret(editorEl);
        
        // Remove unwanted leading spaces if we are at the start of a line/paragraph
        if (!prevChar || /[\n\r]/.test(prevChar) || prevChar === '') {
           processedText = processedText.trimStart();
        }

        if (
          prevChar &&
          !/\s/.test(prevChar) &&
          !/[\(\n\r«\[\{]/.test(prevChar) &&
          !/^\s/.test(processedText) &&
          !/^[\.,;\:\!\?\)\»\]\}]/.test(processedText)
        ) {
          processedText = " " + processedText;
        }

        console.log("[VOICE INSERT]", processedText);
        document.execCommand("insertText", false, processedText);
        break;
      }

            case "show_symbols": {
        window.dispatchEvent(new CustomEvent("voice-punctuation"));
        break;
      }
      case "punctuation": {
        if (!action.value) break;
        const punct = action.value;
        
        

        const prevChar = getCharBeforeCaret(editorEl);
        const trimmedPunct = punct.trim();

        // Clean up trailing space before inserting punctuation like , . : ; ? ! )
        if (prevChar === " " && [",", ".", ":", ";", "?", "!", ")", "»", "]", "؟", "،", "؛"].includes(trimmedPunct)) {
          document.execCommand("delete", false, "");
        } else if (prevChar === trimmedPunct && [",", ".", "?", "!", "؟"].includes(trimmedPunct)) {
          // Avoid duplicating identical punctuation
          break;
        }

        console.log("[VOICE] punctuationInserted:", punct);
        document.execCommand("insertText", false, punct);

        // Auto-capitalize after sentence enders
        if (["\n", ".", "?", "!"].includes(trimmedPunct)) {
          currentState.capitalizeNext = true;
        }
        
        break;
      }

      case "line_break": {
        console.log("[VOICE] action: line_break -> HTML <br>");
        voiceFormattingService.insertHtmlTagAtCaret("br");
        currentState.capitalizeNext = true;
        break;
      }

      case "paragraph_break": {
        console.log("[VOICE] action: paragraph_break -> HTML <p>");
        voiceFormattingService.insertHtmlTagAtCaret("p");
        currentState.capitalizeNext = true;
        break;
      }

      case "new_section": {
        document.execCommand("insertHorizontalRule", false, "");
        document.execCommand("insertParagraph", false, "");
        currentState.capitalizeNext = true;
        break;
      }

      case "toggle_bold": {
        document.execCommand("bold", false, "");
        break;
      }

      case "toggle_italic": {
        document.execCommand("italic", false, "");
        break;
      }

      case "toggle_underline": {
        document.execCommand("underline", false, "");
        break;
      }

      case "toggle_strikethrough": {
        document.execCommand("strikeThrough", false, "");
        break;
      }

      case "toggle_superscript": {
        document.execCommand("superscript", false, "");
        break;
      }

      case "toggle_subscript": {
        document.execCommand("subscript", false, "");
        break;
      }

      case "heading": {
        const lvl = action.level || 2;
        document.execCommand("formatBlock", false, `<h${lvl}>`);
        currentState.capitalizeNext = true;
        break;
      }

      case "list_unordered": {
        document.execCommand("insertUnorderedList", false, "");
        break;
      }

      case "list_ordered": {
        document.execCommand("insertOrderedList", false, "");
        break;
      }

      case "list_item": {
        document.execCommand("insertParagraph", false, "");
        break;
      }

      case "end_list": {
        // Double paragraph or toggling list command exits list mode
        document.execCommand("insertParagraph", false, "");
        document.execCommand("outdent", false, "");
        break;
      }

      case "undo": {
        document.execCommand("undo", false, "");
        break;
      }

      case "redo": {
        document.execCommand("redo", false, "");
        break;
      }

      case "delete_last_word": {
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0) {
          sel.modify("extend", "backward", "word");
          document.execCommand("delete", false, "");
        }
        break;
      }

      case "delete_last_sentence": {
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0) {
          sel.modify("extend", "backward", "sentence");
          document.execCommand("delete", false, "");
        }
        break;
      }

      case "delete_paragraph": {
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0) {
          sel.modify("extend", "backward", "paragraph");
          document.execCommand("delete", false, "");
        }
        break;
      }

      case "go_to_start": {
        const editor = ensureEditorFocus(activePageIndex);
        if (editor) {
          const sel = window.getSelection();
          if (sel) {
            const range = document.createRange();
            range.selectNodeContents(editor);
            range.collapse(true); // to start
            sel.removeAllRanges();
            sel.addRange(range);
          }
        }
        break;
      }

      case "go_to_end": {
        const editor = ensureEditorFocus(activePageIndex);
        if (editor) {
          const sel = window.getSelection();
          if (sel) {
            const range = document.createRange();
            range.selectNodeContents(editor);
            range.collapse(false); // to end
            sel.removeAllRanges();
            sel.addRange(range);
          }
        }
        break;
      }

      case "capitalize_next": {
        currentState.capitalizeNext = true;
        break;
      }

      case "caps_lock": {
        currentState.capsLock = !!action.enabled;
        break;
      }

      case "lowercase_mode": {
        currentState.lowercaseMode = !!action.enabled;
        break;
      }
    }
  }

  // Trigger input event so react-contenteditable state synchronization picks up changes
  editorEl.dispatchEvent(new Event("input", { bubbles: true }));
}
