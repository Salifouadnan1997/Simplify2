export interface LocalOcrOptions {
  language?: string; // 'fra', 'eng', 'spa', 'por', 'ara', etc.
  onProgress?: (progress: number, status: string) => void;
}

/**
 * Maps an ISO 639-1 language code (or 'auto') to Tesseract.js language pack code(s).
 */
export function mapLangCodeToTesseract(langCode?: string): string {
  const base = (langCode || '').toLowerCase().trim().slice(0, 4);
  if (!base || base === 'auto') return 'ara+fra+eng';
  const iso = base.slice(0, 2);
  switch (iso) {
    case 'ar':
      return 'ara';
    case 'fr':
      return 'fra+eng';
    case 'en':
      return 'eng';
    case 'es':
      return 'spa+eng';
    case 'pt':
      return 'por+eng';
    case 'de':
      return 'deu+eng';
    case 'it':
      return 'ita+eng';
    case 'ru':
      return 'rus';
    case 'zh':
      return 'chi_sim';
    case 'he':
      return 'heb';
    case 'tr':
      return 'tur';
    case 'nl':
      return 'nld';
    case 'pl':
      return 'pol';
    case 'hi':
      return 'hin';
    case 'ja':
      return 'jpn';
    case 'ko':
      return 'kor';
    default:
      return 'eng+fra';
  }
}

/**
 * Clean & format OCR raw text into clean paragraphs & structural blocks
 */
export function formatOcrTextToHtmlOrMarkdown(rawText: string): string {
  if (!rawText) return "";

  // Split into lines
  const lines = rawText.split(/\r?\n/);
  const formattedBlocks: string[] = [];
  let currentParagraph: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();

    if (!line) {
      if (currentParagraph.length > 0) {
        formattedBlocks.push(`<p>${currentParagraph.join(" ")}</p>`);
        currentParagraph = [];
      }
      continue;
    }

    // Check if line looks like a title/heading (short, uppercase, or starts with numbering)
    const isHeading = 
      (line.length < 60 && (line === line.toUpperCase() && /[A-ZÀ-ÿ]{3,}/.test(line))) ||
      /^([0-9]+(\.[0-9]+)*|[A-Z]\.|\b(CHAPITRE|ARTICLE|SECTION|TITRE|PARTIE)\b)/i.test(line);

    // Check if line looks like a list item
    const isBullet = /^([•\-*–—]|\([0-9a-z]\)|[0-9]+[.)])\s+/i.test(line);

    if (isHeading) {
      if (currentParagraph.length > 0) {
        formattedBlocks.push(`<p>${currentParagraph.join(" ")}</p>`);
        currentParagraph = [];
      }
      formattedBlocks.push(`<h3 style="font-weight: bold; margin-top: 1rem; margin-bottom: 0.5rem;">${line}</h3>`);
    } else if (isBullet) {
      if (currentParagraph.length > 0) {
        formattedBlocks.push(`<p>${currentParagraph.join(" ")}</p>`);
        currentParagraph = [];
      }
      formattedBlocks.push(`<p style="margin-left: 1.25rem;">${line}</p>`);
    } else {
      currentParagraph.push(line);
    }
  }

  if (currentParagraph.length > 0) {
    formattedBlocks.push(`<p>${currentParagraph.join(" ")}</p>`);
  }

  return formattedBlocks.join("\n");
}

/**
 * Preprocess image for OCR using canvas to increase contrast and binarize
 */
export async function preprocessImageForOcr(imageSource: string | File | Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const isFileOrBlob = imageSource instanceof File || imageSource instanceof Blob;
    const url = isFileOrBlob ? URL.createObjectURL(imageSource) : imageSource;

    img.onload = () => {
      try {
        if (isFileOrBlob) URL.revokeObjectURL(url);
        const canvas = document.createElement('canvas');
        let { width, height } = img;

        // Optimal dimension for OCR (1500px to 2500px)
        const maxDim = 2000;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          return resolve(typeof imageSource === 'string' ? imageSource : url);
        }

        // Draw image
        ctx.drawImage(img, 0, 0, width, height);

        // Enhance contrast & grayscale
        const imgData = ctx.getImageData(0, 0, width, height);
        const data = imgData.data;

        for (let i = 0; i < data.length; i += 4) {
          // Grayscale luminance
          const avg = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          // Slight contrast stretch
          const factor = (259 * (30 + 255)) / (255 * (259 - 30));
          const adjusted = factor * (avg - 128) + 128;
          const finalVal = Math.min(255, Math.max(0, adjusted));

          data[i] = finalVal;
          data[i + 1] = finalVal;
          data[i + 2] = finalVal;
        }

        ctx.putImageData(imgData, 0, 0);
        const processedDataUrl = canvas.toDataURL('image/png');
        resolve(processedDataUrl);
      } catch (err) {
        resolve(typeof imageSource === 'string' ? imageSource : url);
      }
    };

    img.onerror = () => {
      if (isFileOrBlob) URL.revokeObjectURL(url);
      reject(new Error("Impossible de charger l'image pour le traitement OCR."));
    };

    img.src = url;
  });
}

/**
 * Perform 100% in-browser Local OCR (No API needed, zero cost, works offline)
 */
export async function performLocalOcr(
  imageSource: string | File | Blob,
  options: LocalOcrOptions = {}
): Promise<{ text: string; formattedHtml: string; confidence: number }> {
  const lang = options.language || 'fra+eng';
  
  if (options.onProgress) {
    options.onProgress(10, "Prétraitement de l'image...");
  }

  // 1. Preprocess image
  const preprocessedImg = await preprocessImageForOcr(imageSource);

  // 2. Try native Window TextDetector ONLY for Latin scripts (Chrome TextDetector garbles Arabic/CJK/Cyrillic)
  const usesNonLatinScript = /(ara|heb|chi|jpn|kor|rus|hin|fas|urd)/i.test(lang);
  if (!usesNonLatinScript && typeof (window as any).TextDetector === 'function') {
    try {
      if (options.onProgress) options.onProgress(30, "Lecture via le moteur natif...");
      const textDetector = new (window as any).TextDetector();
      const img = new Image();
      img.src = preprocessedImg;
      await img.decode();
      const detectedTexts = await textDetector.detect(img);
      if (detectedTexts && detectedTexts.length > 0) {
        const rawLines = detectedTexts.map((item: any) => item.rawValue).filter(Boolean);
        const rawText = rawLines.join("\n");
        if (rawText.trim().length > 10) {
          if (options.onProgress) options.onProgress(100, "Extraction terminée !");
          return {
            text: rawText,
            formattedHtml: formatOcrTextToHtmlOrMarkdown(rawText),
            confidence: 95
          };
        }
      }
    } catch (e) {
      console.info("Native TextDetector not available or failed, falling back to Tesseract.js WebAssembly", e);
    }
  }

  // 3. Use Tesseract.js Worker in WebAssembly
  if (options.onProgress) {
    options.onProgress(25, "Initialisation du moteur OCR local...");
  }

  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker(lang, 1, {
    logger: (m) => {
      if (options.onProgress && m.status === 'recognizing text') {
        const pct = Math.round(25 + (m.progress || 0) * 70);
        options.onProgress(pct, `Reconnaissance des caractères (${Math.round((m.progress || 0) * 100)}%)...`);
      }
    }
  });

  try {
    if (options.onProgress) {
      options.onProgress(50, "Lecture directe des caractères...");
    }

    const result = await worker.recognize(preprocessedImg);
    const rawText = result.data.text || "";
    const confidence = result.data.confidence || 0;

    await worker.terminate();

    if (options.onProgress) {
      options.onProgress(100, "Extraction terminée avec succès !");
    }

    return {
      text: rawText,
      formattedHtml: formatOcrTextToHtmlOrMarkdown(rawText),
      confidence
    };
  } catch (err: any) {
    try {
      await worker.terminate();
    } catch {}
    throw new Error(err?.message || "Échec de l'extraction OCR locale.");
  }
}
