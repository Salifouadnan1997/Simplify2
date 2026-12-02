import { PDFDocument, StandardFonts, rgb, PDFName, PDFString } from 'pdf-lib';

/**
 * Generates a realistic high-resolution profile portrait PNG (Uint8Array) on an offscreen canvas
 * so it can be embedded as a true PDF Image XObject (`paintImageXObject`) inside the Reference CV PDF.
 */
function createSamplePortraitPngBytes(): Uint8Array {
  const canvas = document.createElement('canvas');
  canvas.width = 260;
  canvas.height = 260;
  const ctx = canvas.getContext('2d')!;

  // Background gradient
  const grad = ctx.createLinearGradient(0, 0, 260, 260);
  grad.addColorStop(0, '#2563eb');
  grad.addColorStop(1, '#0ea5e9');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 260, 260);

  // Decorative circle ring
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(130, 130, 116, 0, Math.PI * 2);
  ctx.stroke();

  // Shoulders / Suit silhouette
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(130, 275, 95, Math.PI, 0, false);
  ctx.fill();

  // White collar / shirt
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(102, 185);
  ctx.lineTo(158, 185);
  ctx.lineTo(130, 238);
  ctx.closePath();
  ctx.fill();

  // Tie
  ctx.fillStyle = '#ef4444';
  ctx.beginPath();
  ctx.moveTo(124, 198);
  ctx.lineTo(136, 198);
  ctx.lineTo(140, 245);
  ctx.lineTo(130, 256);
  ctx.lineTo(120, 245);
  ctx.closePath();
  ctx.fill();

  // Head
  ctx.fillStyle = '#fde68a';
  ctx.beginPath();
  ctx.arc(130, 108, 48, 0, Math.PI * 2);
  ctx.fill();

  // Hair
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.arc(130, 96, 50, Math.PI * 1.08, Math.PI * 1.92, false);
  ctx.fill();

  // Eyes & smile
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.arc(114, 106, 4.5, 0, Math.PI * 2);
  ctx.arc(146, 106, 4.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(130, 118, 16, 0.2 * Math.PI, 0.8 * Math.PI);
  ctx.stroke();

  const dataUrl = canvas.toDataURL('image/png');
  canvas.width = 0;
  canvas.height = 0;
  return dataUrlToUint8Array(dataUrl);
}

/**
 * Generates a realistic handwritten signature PNG (Uint8Array) for the bottom of the Reference CV.
 */
function createSampleSignaturePngBytes(): Uint8Array {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 110;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 320, 110);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.strokeRect(2, 2, 316, 106);

  ctx.strokeStyle = '#1d4ed8';
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.beginPath();
  ctx.moveTo(32, 78);
  ctx.bezierCurveTo(55, 22, 95, 25, 82, 72);
  ctx.bezierCurveTo(75, 92, 115, 38, 145, 62);
  ctx.bezierCurveTo(168, 78, 195, 35, 228, 58);
  ctx.bezierCurveTo(250, 72, 275, 48, 292, 52);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(48, 88);
  ctx.quadraticCurveTo(165, 72, 285, 84);
  ctx.stroke();

  const dataUrl = canvas.toDataURL('image/png');
  canvas.width = 0;
  canvas.height = 0;
  return dataUrlToUint8Array(dataUrl);
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] || '';
  const binStr = atob(base64);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return bytes;
}

/**
 * PROTOTYPE 1: Generates a real binary PDF of a 2-Column Professional CV
 * containing:
 * - Colored vector left sidebar + top header accent
 * - Embedded XObject Profile Photo (movable/deletable without leaving a copy on the dark sidebar)
 * - Embedded XObject Signature / Stamp at bottom right
 * - White text on dark sidebar + Dark text on white main column
 * - Section dividers, vector borders, and external portfolio link
 */
export async function generateReferenceCvPdfFile(): Promise<File> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle('CV Professionnel — Alexandre Kouassi (Prototype Référence)');
  pdfDoc.setAuthor('Simplify PDF Prototype');

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontItalic = await pdfDoc.embedFont(StandardFonts.HelveticaOblique);

  const portraitPng = await pdfDoc.embedPng(createSamplePortraitPngBytes());
  const signaturePng = await pdfDoc.embedPng(createSampleSignaturePngBytes());

  const page = pdfDoc.addPage([595, 842]); // Standard A4 Portrait

  // 1. Vector Background Shapes (Left Sidebar + Right Header Banner + Section Lines)
  // Dark Navy Left Sidebar (x: 0..205, y: 0..842)
  page.drawRectangle({
    x: 0,
    y: 0,
    width: 205,
    height: 842,
    color: rgb(0.08, 0.14, 0.26)
  });

  // Top Right Header Soft Accent Box
  page.drawRectangle({
    x: 205,
    y: 725,
    width: 390,
    height: 117,
    color: rgb(0.95, 0.97, 1.0)
  });

  // Blue Accent Strip under Header
  page.drawRectangle({
    x: 205,
    y: 722,
    width: 390,
    height: 3,
    color: rgb(0.15, 0.39, 0.92)
  });

  // 2. Standalone Image XObject #1: Profile Photo in Left Sidebar
  page.drawImage(portraitPng, {
    x: 42,
    y: 668,
    width: 120,
    height: 120
  });

  // 3. Left Sidebar Texts (White & Light Blue on Dark Navy Background)
  page.drawText('COORDONNEES', {
    x: 24,
    y: 625,
    size: 11,
    font: fontBold,
    color: rgb(0.38, 0.65, 0.98)
  });
  page.drawLine({
    start: { x: 24, y: 618 },
    end: { x: 180, y: 618 },
    thickness: 1,
    color: rgb(0.22, 0.35, 0.55)
  });

  page.drawText('Tel : +225 07 08 09 10 11', {
    x: 24,
    y: 596,
    size: 9.5,
    font: fontRegular,
    color: rgb(0.96, 0.98, 1.0)
  });
  page.drawText('Email : a.kouassi@simplify.pro', {
    x: 24,
    y: 578,
    size: 9.5,
    font: fontRegular,
    color: rgb(0.96, 0.98, 1.0)
  });
  page.drawText('Ville : Abidjan / Paris', {
    x: 24,
    y: 560,
    size: 9.5,
    font: fontRegular,
    color: rgb(0.96, 0.98, 1.0)
  });

  page.drawText('COMPETENCES CLES', {
    x: 24,
    y: 510,
    size: 11,
    font: fontBold,
    color: rgb(0.38, 0.65, 0.98)
  });
  page.drawLine({
    start: { x: 24, y: 503 },
    end: { x: 180, y: 503 },
    thickness: 1,
    color: rgb(0.22, 0.35, 0.55)
  });

  const skills = [
    '- Architecture Cloud & SaaS',
    '- Pilotage de Projets Agile',
    '- Ingenierie Financiere & Audit',
    '- Transformation Digitale',
    '- Management d Equipe (25 pers.)'
  ];
  skills.forEach((sk, idx) => {
    page.drawText(sk, {
      x: 24,
      y: 480 - idx * 20,
      size: 9.5,
      font: fontRegular,
      color: rgb(0.94, 0.97, 1.0)
    });
  });

  page.drawText('LANGUES', {
    x: 24,
    y: 345,
    size: 11,
    font: fontBold,
    color: rgb(0.38, 0.65, 0.98)
  });
  page.drawLine({
    start: { x: 24, y: 338 },
    end: { x: 180, y: 338 },
    thickness: 1,
    color: rgb(0.22, 0.35, 0.55)
  });
  page.drawText('Francais : Langue maternelle', {
    x: 24,
    y: 316,
    size: 9.5,
    font: fontRegular,
    color: rgb(0.94, 0.97, 1.0)
  });
  page.drawText('Anglais : Courant (TOEIC 945)', {
    x: 24,
    y: 296,
    size: 9.5,
    font: fontRegular,
    color: rgb(0.94, 0.97, 1.0)
  });

  // 4. Right Column Header (Name & Multi-Style Title Line: "Développeur WEB et MARKETING MANAGER")
  page.drawText('ALEXANDRE KOUASSI', {
    x: 232,
    y: 790,
    size: 22,
    font: fontBold,
    color: rgb(0.06, 0.1, 0.2)
  });

  // Multi-style single line: "Développeur " (normal 11.5pt) + "WEB" (bold blue 15pt) + " et " (normal 11.5pt) + "MARKETING MANAGER" (bold 13.5pt)
  let curHeaderX = 232;
  const part1 = 'Developpeur ';
  page.drawText(part1, {
    x: curHeaderX,
    y: 764,
    size: 11.5,
    font: fontRegular,
    color: rgb(0.18, 0.22, 0.3)
  });
  curHeaderX += fontRegular.widthOfTextAtSize(part1, 11.5);

  const part2 = 'WEB';
  page.drawText(part2, {
    x: curHeaderX,
    y: 764,
    size: 15,
    font: fontBold,
    color: rgb(0.15, 0.39, 0.92)
  });
  curHeaderX += fontBold.widthOfTextAtSize(part2, 15);

  const part3 = ' et ';
  page.drawText(part3, {
    x: curHeaderX,
    y: 764,
    size: 11.5,
    font: fontRegular,
    color: rgb(0.18, 0.22, 0.3)
  });
  curHeaderX += fontRegular.widthOfTextAtSize(part3, 11.5);

  const part4 = 'MARKETING MANAGER';
  page.drawText(part4, {
    x: curHeaderX,
    y: 764,
    size: 13.5,
    font: fontBold,
    color: rgb(0.08, 0.14, 0.26)
  });

  page.drawText('12 ans d experience en pilotage strategique, numerisation et optimisation de processus.', {
    x: 232,
    y: 742,
    size: 9.5,
    font: fontItalic,
    color: rgb(0.3, 0.36, 0.45)
  });

  // 5. Right Column Section 1: EXPÉRIENCES PROFESSIONNELLES
  page.drawText('EXPERIENCES PROFESSIONNELLES', {
    x: 232,
    y: 684,
    size: 13,
    font: fontBold,
    color: rgb(0.08, 0.14, 0.26)
  });
  page.drawLine({
    start: { x: 232, y: 676 },
    end: { x: 565, y: 676 },
    thickness: 1.5,
    color: rgb(0.15, 0.39, 0.92)
  });

  // Job 1
  page.drawText('Directeur de la Transformation Digitale — Groupe Horizon SA', {
    x: 232,
    y: 650,
    size: 11,
    font: fontBold,
    color: rgb(0.1, 0.15, 0.24)
  });
  page.drawText('Janvier 2021 - Present | Abidjan & Paris', {
    x: 232,
    y: 634,
    size: 9.5,
    font: fontItalic,
    color: rgb(0.15, 0.39, 0.92)
  });
  page.drawText(
    'Pilotage du programme de dematerialisation documentaire pour 14 filiales.',
    { x: 232, y: 614, size: 10, font: fontRegular, color: rgb(0.18, 0.22, 0.3) }
  );
  page.drawText(
    'Reduction de 42% des delais de validation contractuelle et signature electronique.',
    { x: 232, y: 598, size: 10, font: fontRegular, color: rgb(0.18, 0.22, 0.3) }
  );

  // Job 2
  page.drawText('Chef de Projet Senior SI & Flux Documentaires — NovaTech Conseil', {
    x: 232,
    y: 556,
    size: 11,
    font: fontBold,
    color: rgb(0.1, 0.15, 0.24)
  });
  page.drawText('Mars 2017 - Decembre 2020 | Lyon', {
    x: 232,
    y: 540,
    size: 9.5,
    font: fontItalic,
    color: rgb(0.15, 0.39, 0.92)
  });
  page.drawText(
    'Deploiement de plateformes collaboratives et automatisation des rapports financiers.',
    { x: 232, y: 520, size: 10, font: fontRegular, color: rgb(0.18, 0.22, 0.3) }
  );
  page.drawText(
    'Encadrement technique d une equipe pluridisciplinaire de 12 ingenieurs.',
    { x: 232, y: 504, size: 10, font: fontRegular, color: rgb(0.18, 0.22, 0.3) }
  );

  // 6. Right Column Section 2: FORMATION ACADÉMIQUE
  page.drawText('FORMATION ACADEMIQUE', {
    x: 232,
    y: 454,
    size: 13,
    font: fontBold,
    color: rgb(0.08, 0.14, 0.26)
  });
  page.drawLine({
    start: { x: 232, y: 446 },
    end: { x: 565, y: 446 },
    thickness: 1.5,
    color: rgb(0.15, 0.39, 0.92)
  });

  page.drawText('Master Executive en Management des Systemes d Information', {
    x: 232,
    y: 422,
    size: 11,
    font: fontBold,
    color: rgb(0.1, 0.15, 0.24)
  });
  page.drawText('HEC / Institut Polytechnique — Promotion 2016 (Mention Tres Bien)', {
    x: 232,
    y: 405,
    size: 9.5,
    font: fontRegular,
    color: rgb(0.25, 0.3, 0.4)
  });

  page.drawText('Diplome d Ingenieur en Genie Logiciel & Mathematiques Appliquees', {
    x: 232,
    y: 376,
    size: 11,
    font: fontBold,
    color: rgb(0.1, 0.15, 0.24)
  });
  page.drawText('INP-HB / Ecole Nationale Superieure — Promotion 2014', {
    x: 232,
    y: 359,
    size: 9.5,
    font: fontRegular,
    color: rgb(0.25, 0.3, 0.4)
  });

  // 7. Framed Certification / Key Metrics Box (Vector Rectangle + Text)
  page.drawRectangle({
    x: 232,
    y: 235,
    width: 333,
    height: 92,
    color: rgb(0.96, 0.98, 1.0),
    borderColor: rgb(0.75, 0.84, 0.97),
    borderWidth: 1.2
  });
  page.drawText('CERTIFICATIONS & DISTINCTIONS', {
    x: 246,
    y: 306,
    size: 10.5,
    font: fontBold,
    color: rgb(0.15, 0.39, 0.92)
  });
  page.drawText('• PMP (Project Management Professional) — PMI #849201', {
    x: 246,
    y: 284,
    size: 9.5,
    font: fontRegular,
    color: rgb(0.15, 0.2, 0.3)
  });
  page.drawText('• AWS Certified Solutions Architect — Professional', {
    x: 246,
    y: 266,
    size: 9.5,
    font: fontRegular,
    color: rgb(0.15, 0.2, 0.3)
  });
  page.drawText('• Prix Innovation Digitale Afrique & Europe 2024', {
    x: 246,
    y: 248,
    size: 9.5,
    font: fontRegular,
    color: rgb(0.15, 0.2, 0.3)
  });

  // 8. Standalone Image XObject #2: Signature Box at Bottom Right
  page.drawText('Signature certifiee du candidat :', {
    x: 395,
    y: 132,
    size: 9.5,
    font: fontBold,
    color: rgb(0.25, 0.32, 0.42)
  });
  page.drawImage(signaturePng, {
    x: 395,
    y: 66,
    width: 155,
    height: 54
  });

  const pdfBytes = await pdfDoc.save();
  return new File([pdfBytes], 'CV_Reference_Alexandre_Kouassi_2Colonnes.pdf', {
    type: 'application/pdf'
  });
}

/**
 * PROTOTYPE 2: Generates a real 3-Page PDF with an Interactive Table of Contents (Sommaire),
 * native PDF internal page links (`/Subtype /Link` `/Dest [pageRef /XYZ ...]`),
 * back-to-TOC navigation buttons, embedded images, and a structured financial table.
 */
export async function generateReferenceInternalLinksPdfFile(): Promise<File> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle('Rapport Stratégique Multipage avec Sommaire & Liens Internes');
  pdfDoc.setAuthor('Simplify PDF Prototype');

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const portraitPng = await pdfDoc.embedPng(createSamplePortraitPngBytes());
  const signaturePng = await pdfDoc.embedPng(createSampleSignaturePngBytes());

  const page1 = pdfDoc.addPage([595, 842]);
  const page2 = pdfDoc.addPage([595, 842]);
  const page3 = pdfDoc.addPage([595, 842]);

  // Helper to attach a native PDF internal link annotation on `sourcePage` pointing to `targetPage` at `targetYPt`
  const addInternalLink = (
    sourcePage: any,
    rect: [number, number, number, number],
    targetPage: any,
    targetYPt: number = 800
  ) => {
    const destArray = pdfDoc.context.obj([targetPage.ref, PDFName.of('XYZ'), 0, targetYPt, null]);
    const annotDict = pdfDoc.context.obj({
      Type: PDFName.of('Annot'),
      Subtype: PDFName.of('Link'),
      Rect: rect,
      Border: [0, 0, 0],
      Dest: destArray
    });
    const annotRef = pdfDoc.context.register(annotDict);
    sourcePage.node.addAnnot(annotRef);
  };

  // Helper to attach an external URL link annotation
  const addExternalLink = (
    sourcePage: any,
    rect: [number, number, number, number],
    url: string
  ) => {
    const actionDict = pdfDoc.context.obj({
      Type: PDFName.of('Action'),
      S: PDFName.of('URI'),
      URI: PDFString.of(url)
    });
    const annotDict = pdfDoc.context.obj({
      Type: PDFName.of('Annot'),
      Subtype: PDFName.of('Link'),
      Rect: rect,
      Border: [0, 0, 0],
      A: actionDict
    });
    const annotRef = pdfDoc.context.register(annotDict);
    sourcePage.node.addAnnot(annotRef);
  };

  // ================= PAGE 1: SOMMAIRE INTERACTIF & SYNTHÈSE =================
  page1.drawRectangle({ x: 0, y: 740, width: 595, height: 102, color: rgb(0.07, 0.13, 0.25) });
  page1.drawText('RAPPORT ANNUEL & SOMMAIRE INTERACTIF 2026', {
    x: 42,
    y: 792,
    size: 18,
    font: fontBold,
    color: rgb(1, 1, 1)
  });
  page1.drawText('Prototype de validation : Liens internes PDF, Tableaux et Calques Graphiques', {
    x: 42,
    y: 765,
    size: 10.5,
    font: fontRegular,
    color: rgb(0.75, 0.85, 1)
  });

  page1.drawText('SOMMAIRE CLIQUABLE (LIENS INTERNES NATIFS)', {
    x: 42,
    y: 690,
    size: 14,
    font: fontBold,
    color: rgb(0.08, 0.14, 0.26)
  });
  page1.drawLine({
    start: { x: 42, y: 680 },
    end: { x: 553, y: 680 },
    thickness: 1.5,
    color: rgb(0.15, 0.39, 0.92)
  });

  // TOC Entry 1 -> Page 2 Top (y=780)
  page1.drawRectangle({
    x: 42,
    y: 625,
    width: 511,
    height: 36,
    color: rgb(0.95, 0.97, 1.0),
    borderColor: rgb(0.78, 0.86, 0.98),
    borderWidth: 1
  });
  page1.drawText('1. Chapitre 1 — Architecture & Gouvernance Opérationnelle ...................... Page 2', {
    x: 54,
    y: 639,
    size: 11,
    font: fontBold,
    color: rgb(0.12, 0.35, 0.88)
  });
  addInternalLink(page1, [42, 625, 553, 661], page2, 790);

  // TOC Entry 2 -> Page 2 Lower Section (y=420)
  page1.drawRectangle({
    x: 42,
    y: 578,
    width: 511,
    height: 36,
    color: rgb(0.95, 0.97, 1.0),
    borderColor: rgb(0.78, 0.86, 0.98),
    borderWidth: 1
  });
  page1.drawText('2. Chapitre 2 — Bilan Technique & Séparation des Calques ...................... Page 2', {
    x: 54,
    y: 592,
    size: 11,
    font: fontBold,
    color: rgb(0.12, 0.35, 0.88)
  });
  addInternalLink(page1, [42, 578, 553, 614], page2, 430);

  // TOC Entry 3 -> Page 3 Top (y=790)
  page1.drawRectangle({
    x: 42,
    y: 531,
    width: 511,
    height: 36,
    color: rgb(0.95, 0.97, 1.0),
    borderColor: rgb(0.78, 0.86, 0.98),
    borderWidth: 1
  });
  page1.drawText('3. Chapitre 3 — Tableau Financier & Validation Finale ............................... Page 3', {
    x: 54,
    y: 545,
    size: 11,
    font: fontBold,
    color: rgb(0.12, 0.35, 0.88)
  });
  addInternalLink(page1, [42, 531, 553, 567], page3, 790);

  // Summary paragraph + External Link on Page 1
  page1.drawText('SYNTHESE EXECUTIVE', {
    x: 42,
    y: 475,
    size: 13,
    font: fontBold,
    color: rgb(0.08, 0.14, 0.26)
  });
  page1.drawText(
    'Ce document multipage permet de tester la detection, la conservation, l edition et l exportation',
    { x: 42, y: 450, size: 10.5, font: fontRegular, color: rgb(0.2, 0.25, 0.34) }
  );
  page1.drawText(
    'des liens hypertextes internes entre pages ainsi que la manipulation chirurgicale des images.',
    { x: 42, y: 432, size: 10.5, font: fontRegular, color: rgb(0.2, 0.25, 0.34) }
  );

  // External link box
  page1.drawRectangle({
    x: 42,
    y: 365,
    width: 290,
    height: 32,
    color: rgb(0.93, 0.99, 0.96),
    borderColor: rgb(0.4, 0.8, 0.6),
    borderWidth: 1
  });
  page1.drawText('Portail Web Officiel : https://simplify.example.com', {
    x: 54,
    y: 377,
    size: 10,
    font: fontBold,
    color: rgb(0.04, 0.47, 0.32)
  });
  addExternalLink(page1, [42, 365, 332, 397], 'https://simplify.example.com');

  // ================= PAGE 2: CHAPITRES 1 & 2 =================
  page2.drawRectangle({ x: 0, y: 775, width: 595, height: 67, color: rgb(0.08, 0.14, 0.26) });
  page2.drawText('CHAPITRE 1 — ARCHITECTURE & GOUVERNANCE (PAGE 2)', {
    x: 42,
    y: 802,
    size: 15,
    font: fontBold,
    color: rgb(1, 1, 1)
  });

  // Back to TOC button on Page 2
  page2.drawRectangle({
    x: 415,
    y: 725,
    width: 140,
    height: 28,
    color: rgb(0.93, 0.96, 1),
    borderColor: rgb(0.15, 0.39, 0.92),
    borderWidth: 1
  });
  page2.drawText('Retour au Sommaire (P.1)', {
    x: 426,
    y: 735,
    size: 9.5,
    font: fontBold,
    color: rgb(0.15, 0.39, 0.92)
  });
  addInternalLink(page2, [415, 725, 555, 753], page1, 700);

  page2.drawImage(portraitPng, {
    x: 42,
    y: 560,
    width: 115,
    height: 115
  });

  page2.drawText('1.1 Isolation des Objets Graphiques', {
    x: 175,
    y: 655,
    size: 13,
    font: fontBold,
    color: rgb(0.08, 0.14, 0.26)
  });
  page2.drawText(
    'Chaque image XObject extraite sur cette page peut etre deplacee, redimensionnee',
    { x: 175, y: 630, size: 10.5, font: fontRegular, color: rgb(0.2, 0.25, 0.34) }
  );
  page2.drawText(
    'ou supprimee sans laisser de trace sur l arriere-plan vectoriel du document.',
    { x: 175, y: 612, size: 10.5, font: fontRegular, color: rgb(0.2, 0.25, 0.34) }
  );

  // Section 2 on Page 2
  page2.drawLine({
    start: { x: 42, y: 445 },
    end: { x: 553, y: 445 },
    thickness: 1.5,
    color: rgb(0.15, 0.39, 0.92)
  });
  page2.drawText('CHAPITRE 2 — BILAN TECHNIQUE & SEPARATION DES CALQUES', {
    x: 42,
    y: 418,
    size: 14,
    font: fontBold,
    color: rgb(0.08, 0.14, 0.26)
  });
  page2.drawText(
    'La separation au niveau des operateurs PDF garantit qu aucun texte original ne reste',
    { x: 42, y: 390, size: 10.5, font: fontRegular, color: rgb(0.2, 0.25, 0.34) }
  );
  page2.drawText(
    'visible sous un paragraphe modifie ou deplace par l utilisateur.',
    { x: 42, y: 372, size: 10.5, font: fontRegular, color: rgb(0.2, 0.25, 0.34) }
  );

  // Link from Page 2 to Page 3
  page2.drawRectangle({
    x: 42,
    y: 310,
    width: 230,
    height: 30,
    color: rgb(0.15, 0.39, 0.92)
  });
  page2.drawText('Continuer vers le Chapitre 3 (Page 3) ->', {
    x: 54,
    y: 321,
    size: 10,
    font: fontBold,
    color: rgb(1, 1, 1)
  });
  addInternalLink(page2, [42, 310, 272, 340], page3, 790);

  // ================= PAGE 3: CHAPITRE 3 & TABLEAU FINANCIER =================
  page3.drawRectangle({ x: 0, y: 775, width: 595, height: 67, color: rgb(0.08, 0.14, 0.26) });
  page3.drawText('CHAPITRE 3 — TABLEAU FINANCIER & VALIDATION (PAGE 3)', {
    x: 42,
    y: 802,
    size: 15,
    font: fontBold,
    color: rgb(1, 1, 1)
  });

  // Back to TOC button on Page 3
  page3.drawRectangle({
    x: 415,
    y: 725,
    width: 140,
    height: 28,
    color: rgb(0.93, 0.96, 1),
    borderColor: rgb(0.15, 0.39, 0.92),
    borderWidth: 1
  });
  page3.drawText('Retour au Sommaire (P.1)', {
    x: 426,
    y: 735,
    size: 9.5,
    font: fontBold,
    color: rgb(0.15, 0.39, 0.92)
  });
  addInternalLink(page3, [415, 725, 555, 753], page1, 700);

  // Multi-row Table on Page 3
  const tableRows = [
    ['Indicateur', 'Exercice 2024', 'Exercice 2025', 'Objectif 2026'],
    ['Chiffre Affaires', '1 250 K EUR', '1 680 K EUR', '2 400 K EUR'],
    ['Marge Brute', '640 K EUR', '920 K EUR', '1 380 K EUR'],
    ['Productivite', '+18 %', '+31 %', '+48 %']
  ];

  const colX = [42, 190, 320, 445];
  let rowY = 650;
  tableRows.forEach((r, rIdx) => {
    page3.drawRectangle({
      x: 42,
      y: rowY - 8,
      width: 511,
      height: 28,
      color: rIdx === 0 ? rgb(0.91, 0.95, 1) : rgb(1, 1, 1),
      borderColor: rgb(0.78, 0.83, 0.9),
      borderWidth: 0.8
    });
    r.forEach((cell, cIdx) => {
      page3.drawText(cell, {
        x: colX[cIdx] + 8,
        y: rowY,
        size: 10,
        font: rIdx === 0 ? fontBold : fontRegular,
        color: rgb(0.1, 0.15, 0.25)
      });
    });
    rowY -= 28;
  });

  page3.drawText('Visa et Signature de Validation :', {
    x: 375,
    y: 220,
    size: 10.5,
    font: fontBold,
    color: rgb(0.15, 0.2, 0.3)
  });
  page3.drawImage(signaturePng, {
    x: 375,
    y: 145,
    width: 170,
    height: 60
  });

  const pdfBytes = await pdfDoc.save();
  return new File([pdfBytes], 'Rapport_Multipage_Sommaire_Liens_Internes.pdf', {
    type: 'application/pdf'
  });
}
