import { parseVoiceCommands, VoiceAction } from "./voiceCommandParser";

/**
 * Service de traitement de texte qui intercepte en temps réel les mots-clés
 * de mise en forme (comme 'Paragraphe', 'À la ligne', 'Nouveau ligne', 'Parenthèse', 'Guiémé')
 * et les convertit instantanément en balises HTML (<p>, <br>, etc.) ou caractères spéciaux.
 */
export class VoiceFormattingService {
  /**
   * Expression régulière globale pour intercepter les mots-clés de mise en forme dans une chaîne de texte.
   */
  private keywordRegex = new RegExp(
    [
      // Paragraphes
      "\\b(?:nouveau\\s+paragraphe|un\\s+nouveau\\s+paragraphe|saut\\s+de\\s+paragraphe|passer\\s+au\\s+paragraphe|aller\\s+au\\s+paragraphe|paragraphe\\s+suivant|paragraphe|parangraphe)\\b",
      // Lignes / Sauts de ligne
      "\\b(?:à\\s+la\\s+ligne|a\\s+la\\s+ligne|aller\\s+à\\s+la\\s+ligne|aller\\s+a\\s+la\\s+ligne|passer\\s+à\\s+la\\s+ligne|passer\\s+a\\s+la\\s+ligne|retour\\s+à\\s+la\\s+ligne|retour\\s+a\\s+la\\s+ligne|nouvelle\\s+ligne|nouveau\\s+ligne|une\\s+nouvelle\\s+ligne|ligne\\s+suivante|saut\\s+de\\s+ligne)\\b",
      // Parenthèses
      "\\b(?:parenthèse\\s+ouvrante|paranthèse\\s+ouvrante|ouvrir\\s+(?:la\\s+)?parenthèse|ouvrir\\s+(?:la\\s+)?paranthèse|ouvrez\\s+(?:la\\s+)?parenthèse|ouvrez\\s+(?:la\\s+)?paranthèse|parenthèses?|paranthèses?)\\b",
      "\\b(?:fermer\\s+(?:la\\s+)?parenthèses?|fermer\\s+(?:la\\s+)?paranthèses?|fermez\\s+(?:la\\s+)?parenthèses?|fermez\\s+(?:la\\s+)?paranthèses?|parenthèse\\s+fermante|paranthèse\\s+fermante)\\b",
      // Guillemets / Guiémés
      "\\b(?:guillemet\\s+ouvrant|guiémé\\s+ouvrant|guieme\\s+ouvrant|ouvrir\\s+(?:les\\s+)?guillemets?|ouvrir\\s+(?:les\\s+)?guiémés?|ouvrez\\s+(?:les\\s+)?guillemets?|guillemets?|guiémés?|guiemes?)\\b",
      "\\b(?:fermer\\s+(?:les\\s+)?guillemets?|fermer\\s+(?:les\\s+)?guiémés?|fermer\\s+(?:les\\s+)?guiemes?|fermez\\s+(?:les\\s+)?guillemets?|fermez\\s+(?:les\\s+)?guiémés?|guillemet\\s+fermant|guiémé\\s+fermant|guieme\\s+fermant)\\b"
    ].join("|"),
    "gi"
  );

  /**
   * Convertit un texte brut dicté en HTML structuré avec les balises <p> et <br>
   */
  public convertTextToHtml(rawText: string): string {
    if (!rawText || !rawText.trim()) return "";

    let text = rawText;

    // 1. Intercepter 'Paragraphe' et dérivés -> balises <p>
    text = text.replace(
      /\b(?:nouveau\s+paragraphe|un\s+nouveau\s+paragraphe|saut\s+de\s+paragraphe|passer\s+au\s+paragraphe|aller\s+au\s+paragraphe|paragraphe\s+suivant|paragraphe|parangraphe)\b/gi,
      "</p><p>"
    );

    // 2. Intercepter 'À la ligne' / 'Nouvelle ligne' / 'Nouveau ligne' -> balise <br>
    text = text.replace(
      /\b(?:à\s+la\s+ligne|a\s+la\s+ligne|aller\s+à\s+la\\s+ligne|aller\s+a\s+la\s+ligne|passer\s+à\s+la\s+ligne|passer\s+a\s+la\s+ligne|retour\s+à\s+la\s+ligne|retour\s+a\s+la\s+ligne|nouvelle\s+ligne|nouveau\s+ligne|une\s+nouvelle\s+ligne|ligne\s+suivante|saut\s+de\s+ligne)\b/gi,
      "<br>"
    );

    // 3. Intercepter parenthèses
    text = text.replace(
      /\b(?:parenthèse\s+ouvrante|paranthèse\s+ouvrante|ouvrir\s+(?:la\s+)?parenthèse|ouvrir\s+(?:la\s+)?paranthèse|ouvrez\s+(?:la\s+)?parenthèse|ouvrez\s+(?:la\s+)?paranthèse|parenthèses?|paranthèses?)\b/gi,
      "("
    );
    text = text.replace(
      /\b(?:fermer\s+(?:la\s+)?parenthèses?|fermer\s+(?:la\s+)?paranthèses?|fermez\s+(?:la\s+)?parenthèses?|fermez\s+(?:la\s+)?paranthèses?|parenthèse\s+fermante|paranthèse\s+fermante)\b/gi,
      ")"
    );

    // 4. Intercepter guillemets / guiémés
    text = text.replace(
      /\b(?:guillemet\s+ouvrant|guiémé\s+ouvrant|guieme\s+ouvrant|ouvrir\s+(?:les\s+)?guillemets?|ouvrir\s+(?:les\s+)?guiémés?|ouvrez\s+(?:les\s+)?guillemets?|guillemets?|guiémés?|guiemes?)\b/gi,
      "« "
    );
    text = text.replace(
      /\b(?:fermer\s+(?:les\s+)?guillemets?|fermer\s+(?:les\s+)?guiémés?|fermer\s+(?:les\s+)?guiemes?|fermez\s+(?:les\s+)?guillemets?|fermez\s+(?:les\s+)?guiémés?|guillemet\s+fermant|guiémé\s+fermant|guieme\s+fermant)\b/gi,
      " »"
    );

    // Nettoyer les balises de paragraphe si elles entourent le texte
    if (text.includes("</p><p>")) {
      text = `<p>${text}</p>`;
      // Nettoyer d'éventuels paragraphes vides
      text = text.replace(/<p>\s*<\/p>/gi, "");
    }

    return text;
  }

  /**
   * Intercepte en temps réel le flux de transcription et le transforme en actions de saisie ou HTML
   */
  public processTranscriptToActions(transcript: string, lang: string = "fr"): VoiceAction[] {
    return parseVoiceCommands(transcript, lang);
  }

  /**
   * Insère un bloc HTML ou balise dans un élément contenteditable
   */
  public insertHtmlTagAtCaret(tagType: "p" | "br" | "custom", customHtml?: string): void {
    if (tagType === "p") {
      // "sauter une ligne et faire decalement de 3 caractere"
      document.execCommand("insertHTML", false, "<br><br>&nbsp;&nbsp;&nbsp;");
    } else if (tagType === "br") {
      // "la barre va se positionner automatiquement sur nouvelle ligne"
      document.execCommand("insertHTML", false, "<br>&#8203;");
    } else if (tagType === "custom" && customHtml) {
      document.execCommand("insertHTML", false, customHtml);
    }
  }
}

export const voiceFormattingService = new VoiceFormattingService();
