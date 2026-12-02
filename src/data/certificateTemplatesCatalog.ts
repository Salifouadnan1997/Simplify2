import type {
  CustomTemplateData,
  ProfessionalTemplateItem,
  TemplateColorPalette,
  TemplateFormatSpec,
} from "./professionalTemplatesEngine";

export type ExtendedCertificateArchetype =
  | "cert_emerald_wave"
  | "cert_sail_rosette"
  | "cert_framed_parchment"
  | "cert_diamond_luxury"
  | "cert_royal_ribbon"
  | "cert_poly_amber"
  | "cert_guilloche_classic"
  | "cert_banner_academic";

export const EXTENDED_CERTIFICATE_ARCHETYPES: ReadonlySet<string> = new Set<ExtendedCertificateArchetype>([
  "cert_emerald_wave",
  "cert_sail_rosette",
  "cert_framed_parchment",
  "cert_diamond_luxury",
  "cert_royal_ribbon",
  "cert_poly_amber",
  "cert_guilloche_classic",
  "cert_banner_academic",
]);

function escHtml(value: string | undefined | null): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function getOrgInitials(orgName: string): string {
  const words = String(orgName || "SI")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return "SI";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0] || ""}${words[1][0] || ""}`.toUpperCase();
}

function getAwardYear(dateStr: string): string {
  const match = String(dateStr || "").match(/\b(20\d{2})\b/);
  return match ? match[1] : String(new Date().getFullYear());
}

function svgToDataImg(svgInner: string, viewBox: string, style: string, preserveAspectRatio = "none"): string {
  const vbParts = viewBox.trim().split(/[\s,]+/).map(Number);
  const svgW = Number.isFinite(vbParts[2]) && vbParts[2] > 0 ? vbParts[2] : 1122;
  const svgH = Number.isFinite(vbParts[3]) && vbParts[3] > 0 ? vbParts[3] : 794;
  const cleanStyle = style.replace(/pointer-events\s*:\s*none\s*;?/gi, "");
  const interactiveInner = svgInner.replace(
    /<(path|rect|polygon|polyline|circle|ellipse)\b([^>]*)>/gi,
    (_m, tag, attrs) => {
      if (/data-tpl-layer=/i.test(attrs)) return `<${tag}${attrs}>`;
      return `<${tag}${attrs} data-tpl-layer="frame-shape" data-tpl-label="Cadre / Section colorée" style="cursor:pointer; pointer-events:auto;">`;
    }
  );
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${svgW}" height="${svgH}" viewBox="${viewBox}" preserveAspectRatio="${preserveAspectRatio}" data-tpl-svg-decor="true" style="${cleanStyle} pointer-events:auto;">${interactiveInner}</svg>`;
}

/**
 * Renders 8 distinct reference-inspired landscape certificate designs with selectable vector artwork,
 * well-spaced non-overlapping typography, editable HTML text nodes, and full Publipostage variable compatibility.
 */
export function renderExtendedCertificatePage(params: {
  archetype: ExtendedCertificateArchetype;
  data: CustomTemplateData;
  palette: TemplateColorPalette;
  format: TemplateFormatSpec;
  font: string;
  dirAttr: string;
  cropMarksOverlay: string;
  floatingLayersHtml: string;
}): string {
  const { archetype, data, palette: pal, format: fmt, font, dirAttr, cropMarksOverlay, floatingLayersHtml } = params;

  const width = fmt.widthPx || 1122;
  const height = fmt.heightPx || 794;
  const title = escHtml(data.certificateTitle || "CERTIFICAT DE RECONNAISSANCE");
  const subtitle = escHtml(data.certificateSubtitle || "DÉCERNÉ AVEC HONNEUR À");
  const rawRecipient = data.recipientAwardName || "le nommé Joseph James";
  const recipient = escHtml(rawRecipient);
  const program = escHtml(data.achievementProgram || "MARKETING DIGITAL");
  const description = escHtml(
    data.achievementDescription ||
      "Pour son professionnalisme, son engagement exemplaire et la qualité remarquable de son parcours dans le domaine de :"
  );
  const orgName = escHtml(data.organizationName || "ACADÉMIE SIMPLIFY");
  const orgSub = escHtml(data.organizationSub || "Centre d'Excellence & de Certification");
  const sigName = escHtml(data.signatoryName || "Direction Générale");
  const sigRole = escHtml(data.signatoryRole || "Directeur");
  const secondSigRole = escHtml(data.recipientRole || "Responsable Pédagogique");
  const dateLabel = escHtml(data.documentDate || new Date().toLocaleDateString("fr-FR"));
  const cityLabel = escHtml(data.documentCity || "Cotonou");
  const refNum = escHtml(data.referenceNumber || "CERT-2026-001");
  const year = escHtml(getAwardYear(data.documentDate));
  const initials = escHtml(getOrgInitials(data.organizationName));

  const gold = "#D4AF37";
  const goldLight = "#F3E09A";
  const goldDeep = "#9A7417";
  const bgImgStyle = "position:absolute; top:0; left:0; right:0; bottom:0; width:100%; height:100%; z-index:1; display:block;";

  // 1. EMERALD & GOLD SWEEPING WAVES + LEFT LAUREL MEDAL
  if (archetype === "cert_emerald_wave") {
    const bgSvg = svgToDataImg(
      `<defs><linearGradient id="goldWaveGrad" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="${goldDeep}"/><stop offset="45%" stop-color="${goldLight}"/><stop offset="100%" stop-color="${gold}"/></linearGradient></defs>` +
        `<path d="M52,36 L1070,36 L1070,52 L1086,52 L1086,742 L1070,742 L1070,758 L52,758 L52,742 L36,742 L36,52 L52,52 Z" fill="none" stroke="${gold}" stroke-width="2.6"/>` +
        `<path d="M62,48 L1060,48 L1060,62 L1074,62 L1074,732 L1060,732 L1060,746 L62,746 L62,732 L48,732 L48,62 L62,62 Z" fill="none" stroke="${gold}" stroke-width="1.2" opacity="0.75"/>` +
        `<path d="M720,0 C890,26 1020,115 1122,315 L1122,0 Z" fill="#CBD5E1" opacity="0.55"/>` +
        `<path d="M775,0 C945,35 1055,145 1122,340 L1122,0 Z" fill="url(#goldWaveGrad)"/>` +
        `<path d="M810,0 C965,44 1068,145 1122,295 L1122,0 Z" fill="${pal.secondary}"/>` +
        `<path d="M890,0 C1000,45 1078,120 1122,235 L1122,0 Z" fill="${pal.primary}"/>` +
        `<path d="M0,450 C105,635 245,745 435,794 L0,794 Z" fill="#CBD5E1" opacity="0.55"/>` +
        `<path d="M0,435 C75,635 190,742 385,794 L0,794 Z" fill="url(#goldWaveGrad)"/>` +
        `<path d="M0,485 C72,665 182,752 340,794 L0,794 Z" fill="${pal.secondary}"/>` +
        `<path d="M0,555 C62,688 148,756 265,794 L0,794 Z" fill="${pal.primary}"/>`,
      "0 0 1122 794",
      bgImgStyle
    );
    const laurelImg = svgToDataImg(
      `<circle cx="80" cy="76" r="46" fill="${pal.primary}"/>` +
        `<circle cx="80" cy="76" r="40" fill="none" stroke="${goldLight}" stroke-width="2" opacity="0.85"/>` +
        `<text x="80" y="84" text-anchor="middle" fill="#FFFFFF" font-size="24" font-weight="800" font-family="Georgia,serif">${initials}</text>` +
        `<path d="M34,114 C16,86 18,46 42,24 C28,50 28,84 44,108 Z" fill="${pal.primary}"/>` +
        `<path d="M126,114 C144,86 142,46 118,24 C132,50 132,84 116,108 Z" fill="${pal.primary}"/>` +
        `<path d="M22,126 L138,126 L124,142 L138,158 L22,158 L36,142 Z" fill="${pal.secondary}"/>` +
        `<text x="80" y="147" text-anchor="middle" fill="${goldLight}" font-size="13" font-weight="800" letter-spacing="2">${year}</text>`,
      "0 0 160 190",
      "width:150px; height:180px; display:block;",
      "xMidYMid meet"
    );
    return `
      <div ${dirAttr} data-tpl-root="cert_emerald_wave" style="position:relative; width:${width}px; height:${height}px; min-height:${height}px; min-width:${width}px; background:#FFFFFF; color:#0F172A; font-family:${font}; overflow:hidden; box-sizing:border-box; display:flex; align-items:center; justify-content:center;">
        ${cropMarksOverlay}
        ${floatingLayersHtml}
        ${bgSvg}

        <div style="position:relative; z-index:5; width:100%; height:100%; min-height:${height}px; padding:74px 92px 68px; box-sizing:border-box; display:flex; flex-direction:column; justify-content:space-between; align-items:center; text-align:center; pointer-events:none;">
          <!-- Left Laurel Emblem -->
          <div data-tpl-layer="badge-laurel" data-tpl-label="Sceau laurier" style="position:absolute; top:112px; left:74px; width:155px; height:190px; display:flex; flex-direction:column; align-items:center; justify-content:center; pointer-events:auto;">
            ${laurelImg}
          </div>

          <!-- Header -->
          <div style="margin-top:6px; max-width:700px; pointer-events:auto;">
            <div data-tpl-layer="org-name" data-tpl-label="Organisation" style="font-size:12px; font-weight:800; letter-spacing:0.26em; text-transform:uppercase; color:${pal.secondary}; margin-bottom:10px; line-height:1.3;">${orgName}</div>
            <h1 data-tpl-layer="cert-title" data-tpl-label="Titre du certificat" style="margin:0; font-size:48px; font-weight:900; letter-spacing:0.06em; color:${pal.primary}; text-transform:uppercase; line-height:1.12;">${title}</h1>
            <div data-tpl-layer="cert-subtitle" data-tpl-label="Sous-titre" style="font-size:21px; font-weight:700; color:#1E293B; margin-top:10px; line-height:1.3;">${subtitle}</div>
            <div data-tpl-layer="accent-divider" data-tpl-label="Ligne décorative" style="width:270px; height:3.5px; background:${pal.primary}; margin:14px auto 0; border-radius:2px;"></div>
          </div>

          <!-- Body -->
          <div style="max-width:780px; margin:12px auto; pointer-events:auto;">
            <div data-tpl-layer="intro-line" data-tpl-label="Texte d'introduction" style="font-size:18px; color:${pal.secondary}; font-weight:600; line-height:1.45;">
              Nous avons l'honneur de décerner ce certificat à :
            </div>
            <div data-tpl-layer="recipient-name" data-tpl-label="Nom du bénéficiaire" style="font-size:38px; font-weight:900; color:#0F172A; margin:14px 0 14px; line-height:1.25; letter-spacing:0.01em; font-family:Georgia,'Times New Roman',serif;">
              ${recipient}
            </div>
            <p data-tpl-layer="achievement-desc" data-tpl-label="Description" style="margin:0 auto; font-size:16.5px; color:#334155; line-height:1.58; max-width:690px;">
              ${description}
            </p>
            <div data-tpl-layer="achievement-program" data-tpl-label="Programme / Formation" style="margin-top:12px; font-size:21px; font-weight:900; letter-spacing:0.06em; text-transform:uppercase; color:${pal.primary}; line-height:1.3;">
              ${program}
            </div>
          </div>

          <!-- Signatures -->
          <div style="width:76%; display:flex; justify-content:space-between; align-items:flex-end; margin-bottom:4px; pointer-events:auto;">
            <div data-tpl-layer="sig-left" data-tpl-label="Bloc date & signataire gauche" style="width:250px; text-align:center;">
              <div style="font-size:13px; color:#64748B; margin-bottom:14px; line-height:1.3;">${cityLabel}, le ${dateLabel}</div>
              <div style="border-top:2px solid #0F172A; padding-top:8px; font-size:17px; font-weight:800; color:#0F172A; line-height:1.25;">${secondSigRole}</div>
              <div style="font-size:11px; color:#64748B; margin-top:3px; line-height:1.2;">Réf. ${refNum}</div>
            </div>
            <div data-tpl-layer="sig-right" data-tpl-label="Bloc signataire droit" style="width:250px; text-align:center;">
              <div style="font-size:15px; font-style:italic; font-family:Georgia,serif; color:${pal.secondary}; margin-bottom:12px; line-height:1.3;">${sigName}</div>
              <div style="border-top:2px solid #0F172A; padding-top:8px; font-size:17px; font-weight:800; color:#0F172A; line-height:1.25;">${sigRole}</div>
              <div style="font-size:11px; color:#64748B; margin-top:3px; line-height:1.2;">${orgSub}</div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  // 2. OPPOSING CORNER SAILS + DOUBLE L-BRACKETS + PLEATED ROSETTE SEAL
  if (archetype === "cert_sail_rosette") {
    const bgSvg = svgToDataImg(
      `<path d="M0,0 L465,0 C245,78 90,175 0,340 Z" fill="#F59E0B"/>` +
        `<path d="M0,0 L418,0 C205,72 72,165 0,300 Z" fill="${pal.secondary}"/>` +
        `<path d="M1122,794 L650,794 C875,712 1030,618 1122,445 Z" fill="#F59E0B"/>` +
        `<path d="M1122,794 L700,794 C912,720 1052,625 1122,490 Z" fill="${pal.secondary}"/>` +
        `<polyline points="825,44 1074,44 1074,230" fill="none" stroke="#0F172A" stroke-width="3"/>` +
        `<polyline points="825,54 1064,54 1064,230" fill="none" stroke="#0F172A" stroke-width="2"/>` +
        `<polyline points="48,555 48,750 315,750" fill="none" stroke="#0F172A" stroke-width="3"/>` +
        `<polyline points="58,555 58,740 315,740" fill="none" stroke="#0F172A" stroke-width="2"/>`,
      "0 0 1122 794",
      bgImgStyle
    );
    const rosetteImg = svgToDataImg(
      `<polygon points="44,104 24,148 48,136 58,150 66,108" fill="${pal.secondary}" stroke="#F59E0B" stroke-width="2"/>` +
        `<polygon points="86,104 106,148 82,136 72,150 64,108" fill="${pal.secondary}" stroke="#F59E0B" stroke-width="2"/>` +
        `<circle cx="65" cy="62" r="46" fill="${pal.secondary}" stroke="#F59E0B" stroke-width="3.5" stroke-dasharray="6 3"/>` +
        `<circle cx="65" cy="62" r="36" fill="#FFFFFF" stroke="${pal.primary}" stroke-width="2"/>` +
        `<text x="65" y="57" text-anchor="middle" fill="${pal.secondary}" font-size="16" font-weight="900">${year}</text>` +
        `<text x="65" y="74" text-anchor="middle" fill="${pal.primary}" font-size="10.5" font-weight="800" letter-spacing="1">CERTIFIÉ</text>`,
      "0 0 130 155",
      "width:112px; height:132px; display:block;",
      "xMidYMid meet"
    );
    return `
      <div ${dirAttr} data-tpl-root="cert_sail_rosette" style="position:relative; width:${width}px; height:${height}px; min-height:${height}px; min-width:${width}px; background:#FFFFFF; color:#0F172A; font-family:${font}; overflow:hidden; box-sizing:border-box;">
        ${cropMarksOverlay}
        ${floatingLayersHtml}
        ${bgSvg}

        <div style="position:relative; z-index:5; width:100%; height:100%; min-height:${height}px; padding:48px 96px 52px; box-sizing:border-box; display:flex; flex-direction:column; justify-content:space-between; align-items:center; text-align:center; pointer-events:none;">
          <!-- Top circular organization badge -->
          <div style="display:flex; flex-direction:column; align-items:center; pointer-events:auto;">
            <div data-tpl-layer="top-badge" data-tpl-label="Badge circulaire" style="width:88px; height:88px; border-radius:999px; background:${pal.secondary}; color:#FFFFFF; display:flex; flex-direction:column; align-items:center; justify-content:center; box-shadow:0 8px 20px rgba(15,23,42,0.16); border:3px solid #F59E0B;">
              <span style="font-size:22px; font-weight:900; letter-spacing:0.06em;">${initials}</span>
              <span style="font-size:8.5px; letter-spacing:0.12em; text-transform:uppercase; opacity:0.9;">OFFICIEL</span>
            </div>
            <h1 data-tpl-layer="cert-title" data-tpl-label="Titre du certificat" style="margin:14px 0 4px; font-size:44px; font-weight:700; font-family:Georgia,'Times New Roman',serif; letter-spacing:0.08em; color:#0F172A; text-transform:uppercase; line-height:1.12;">${title}</h1>
            <div data-tpl-layer="org-name" data-tpl-label="Organisation" style="font-size:14px; font-weight:800; letter-spacing:0.2em; text-transform:uppercase; color:${pal.primary}; line-height:1.3;">${orgName}</div>
          </div>

          <!-- Recipient center -->
          <div style="max-width:780px; width:100%; pointer-events:auto;">
            <div data-tpl-layer="cert-subtitle" data-tpl-label="Sous-titre" style="font-size:16px; font-weight:700; letter-spacing:0.14em; text-transform:uppercase; color:#1E293B; margin-bottom:12px; line-height:1.35;">${subtitle}</div>
            <div data-tpl-layer="recipient-name" data-tpl-label="Nom du bénéficiaire" style="font-size:40px; font-style:italic; font-weight:700; font-family:Georgia,'Times New Roman',serif; color:${pal.secondary}; padding-bottom:10px; border-bottom:3px dotted #0F172A; display:inline-block; min-width:500px; line-height:1.25;">
              ${recipient}
            </div>
            <p data-tpl-layer="achievement-desc" data-tpl-label="Description" style="margin:16px auto 6px; font-size:16px; color:#334155; line-height:1.58; max-width:680px;">
              ${description}
            </p>
            <div data-tpl-layer="achievement-program" data-tpl-label="Programme / Formation" style="font-size:19px; font-weight:800; color:${pal.primary}; margin-top:6px; line-height:1.3;">${program}</div>
          </div>

          <!-- Bottom signature + rosette + date -->
          <div style="width:82%; display:flex; align-items:flex-end; justify-content:space-between; margin-bottom:4px; pointer-events:auto;">
            <div data-tpl-layer="sig-left" data-tpl-label="Bloc signataire gauche" style="width:230px; text-align:center;">
              <div style="font-size:16px; font-style:italic; font-family:Georgia,serif; color:${pal.secondary}; margin-bottom:10px; line-height:1.3;">${sigName}</div>
              <div style="border-top:2.5px dotted #0F172A; padding-top:8px; font-size:14px; font-weight:800; letter-spacing:0.1em; text-transform:uppercase; line-height:1.25;">${sigRole}</div>
            </div>

            <div data-tpl-layer="badge-rosette" data-tpl-label="Cocarde centrale" style="display:flex; flex-direction:column; align-items:center;">
              ${rosetteImg}
            </div>

            <div data-tpl-layer="sig-right" data-tpl-label="Bloc date & ville" style="width:230px; text-align:center;">
              <div style="font-size:17px; font-weight:700; font-family:Georgia,serif; color:#0F172A; margin-bottom:10px; line-height:1.3;">${dateLabel}</div>
              <div style="border-top:2.5px dotted #0F172A; padding-top:8px; font-size:14px; font-weight:800; letter-spacing:0.1em; text-transform:uppercase; line-height:1.25;">DATE · ${cityLabel}</div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  // 3. ROYAL OUTER FRAME + GOLD CURVED EDGE ACCENTS + TINTED INNER PANEL
  if (archetype === "cert_framed_parchment") {
    const bgSvg = svgToDataImg(
      `<rect x="0" y="0" width="1122" height="794" fill="${pal.accent}"/>` +
        `<path d="M180,0 Q561,55 942,0 L942,794 Q561,740 180,794 Z" fill="#FFFFFF" stroke="${gold}" stroke-width="6"/>` +
        `<path d="M0,185 Q65,397 0,609 L1122,609 Q1057,397 1122,185 Z" fill="#FFFFFF" stroke="${gold}" stroke-width="6" opacity="0.92"/>` +
        `<rect x="34" y="34" width="1054" height="726" fill="${pal.primary}"/>` +
        `<rect x="56" y="54" width="1010" height="686" fill="#FFFFFF"/>` +
        `<rect x="72" y="70" width="978" height="654" rx="20" fill="${pal.lightBg}" stroke="${pal.secondary}" stroke-width="2.5"/>`,
      "0 0 1122 794",
      bgImgStyle
    );
    const hexBadgeImg = svgToDataImg(
      `<polygon points="32,4 58,18 58,46 32,60 6,46 6,18" fill="#FFFFFF" stroke="${pal.secondary}" stroke-width="3.5"/>` +
        `<text x="32" y="39" text-anchor="middle" fill="${pal.secondary}" font-size="20" font-weight="900">${initials}</text>`,
      "0 0 64 64",
      "width:50px; height:50px; margin-bottom:8px; display:block;",
      "xMidYMid meet"
    );
    const starburstImg = svgToDataImg(
      `<circle cx="55" cy="55" r="46" fill="${pal.primary}" stroke="${pal.accent}" stroke-width="4" stroke-dasharray="5 3"/>` +
        `<circle cx="55" cy="55" r="35" fill="${pal.secondary}" stroke="#FFFFFF" stroke-width="2"/>` +
        `<text x="55" y="51" text-anchor="middle" fill="#FFFFFF" font-size="11" font-weight="900">EXCELLENCE</text>` +
        `<text x="55" y="67" text-anchor="middle" fill="${goldLight}" font-size="13" font-weight="900">${year}</text>`,
      "0 0 110 110",
      "width:84px; height:84px; display:block;",
      "xMidYMid meet"
    );
    return `
      <div ${dirAttr} data-tpl-root="cert_framed_parchment" style="position:relative; width:${width}px; height:${height}px; min-height:${height}px; min-width:${width}px; background:#FFFFFF; color:#0F172A; font-family:${font}; overflow:hidden; box-sizing:border-box;">
        ${cropMarksOverlay}
        ${floatingLayersHtml}
        ${bgSvg}

        <div style="position:relative; z-index:5; width:100%; height:100%; min-height:${height}px; padding:86px 116px 84px; box-sizing:border-box; display:flex; flex-direction:column; justify-content:space-between; align-items:center; text-align:center; pointer-events:none;">
          <!-- Hexagonal Logo & Header -->
          <div style="display:flex; flex-direction:column; align-items:center; pointer-events:auto;">
            <div data-tpl-layer="hex-logo" data-tpl-label="Emblème hexagonal">${hexBadgeImg}</div>
            <div data-tpl-layer="org-name" data-tpl-label="Organisation" style="font-size:13px; font-weight:800; letter-spacing:0.24em; text-transform:uppercase; color:#475569; line-height:1.3;">${orgName}</div>
            <h1 data-tpl-layer="cert-title" data-tpl-label="Titre du certificat" style="margin:10px 0 8px; font-size:38px; font-weight:900; letter-spacing:0.06em; color:${pal.secondary}; text-transform:uppercase; line-height:1.15;">${title}</h1>
            <div data-tpl-layer="cert-subtitle" data-tpl-label="Sous-titre" style="font-size:13.5px; font-weight:700; letter-spacing:0.18em; text-transform:uppercase; color:#475569; line-height:1.4; margin-bottom:4px;">${subtitle}</div>
          </div>

          <!-- Recipient -->
          <div style="max-width:760px; width:100%; margin:6px 0 10px; pointer-events:auto;">
            <div data-tpl-layer="recipient-name" data-tpl-label="Nom du bénéficiaire" style="font-size:36px; font-weight:800; color:#0F172A; padding:4px 20px 10px; border-bottom:2px solid #94A3B8; display:inline-block; min-width:440px; font-family:Georgia,serif; line-height:1.25;">
              ${recipient}
            </div>
            <p data-tpl-layer="achievement-desc" data-tpl-label="Description" style="margin:14px auto 8px; font-size:15px; color:#334155; line-height:1.58; max-width:670px;">
              ${description}
            </p>
            <div data-tpl-layer="achievement-program" data-tpl-label="Programme / Formation" style="font-size:18.5px; font-weight:900; color:${pal.primary}; letter-spacing:0.04em; text-transform:uppercase; line-height:1.35;">${program}</div>
            <div data-tpl-layer="date-ref-line" data-tpl-label="Date & Référence" style="font-size:12.5px; font-weight:600; color:#475569; margin-top:8px; margin-bottom:8px; line-height:1.35;">Délivré à ${cityLabel}, le ${dateLabel} · N° ${refNum}</div>
          </div>

          <!-- Footer signatures & starburst badge -->
          <div style="width:86%; display:flex; align-items:flex-end; justify-content:space-between; pointer-events:auto;">
            <div data-tpl-layer="sig-left" data-tpl-label="Signataire gauche" style="width:220px; text-align:center;">
              <div style="border-top:1.8px solid #475569; padding-top:8px; font-size:13px; font-weight:700; color:#1E293B; line-height:1.3;">${secondSigRole}</div>
            </div>
            <div data-tpl-layer="badge-starburst" data-tpl-label="Sceau central">${starburstImg}</div>
            <div data-tpl-layer="sig-right" data-tpl-label="Signataire droit" style="width:220px; text-align:center;">
              <div style="font-size:13.5px; font-style:italic; color:${pal.secondary}; margin-bottom:6px; line-height:1.3;">${sigName}</div>
              <div style="border-top:1.8px solid #475569; padding-top:8px; font-size:13px; font-weight:700; color:#1E293B; line-height:1.3;">${sigRole}</div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  // 4. DIAMOND GEOMETRIC FACETS + BEVEL GOLD FRAME + TOP-RIGHT LUXURY AWARD SEAL
  if (archetype === "cert_diamond_luxury") {
    const bgSvg = svgToDataImg(
      `<polygon points="348,46 1076,46 1076,545 812,748 46,748 46,245" fill="#FFFFFF" stroke="${gold}" stroke-width="3.5"/>` +
        `<polygon points="354,56 1066,56 1066,540 806,738 56,738 56,250" fill="none" stroke="${gold}" stroke-width="1.2" opacity="0.7"/>` +
        `<polygon points="0,0 320,0 70,250 0,180" fill="${pal.darkBg}"/>` +
        `<polyline points="0,120 120,240 300,0" fill="none" stroke="${goldLight}" stroke-width="2" opacity="0.8"/>` +
        `<polygon points="1122,794 790,794 1040,545 1122,625" fill="${pal.darkBg}"/>` +
        `<polyline points="830,794 1045,580 1122,658" fill="none" stroke="${goldLight}" stroke-width="2" opacity="0.8"/>`,
      "0 0 1122 794",
      bgImgStyle
    );
    const prestigeSealImg = svgToDataImg(
      `<circle cx="75" cy="75" r="64" fill="${pal.darkBg}" stroke="${gold}" stroke-width="5" stroke-dasharray="7 4"/>` +
        `<circle cx="75" cy="75" r="50" fill="${pal.secondary}" stroke="${goldLight}" stroke-width="3"/>` +
        `<text x="75" y="65" text-anchor="middle" fill="${goldLight}" font-size="11" font-weight="800" letter-spacing="2">★ ★ ★</text>` +
        `<text x="75" y="84" text-anchor="middle" fill="#FFFFFF" font-size="14" font-weight="900" letter-spacing="1.5">PRESTIGE</text>` +
        `<text x="75" y="102" text-anchor="middle" fill="${goldLight}" font-size="12" font-weight="800">${year}</text>`,
      "0 0 150 150",
      "width:132px; height:132px; display:block;",
      "xMidYMid meet"
    );
    return `
      <div ${dirAttr} data-tpl-root="cert_diamond_luxury" style="position:relative; width:${width}px; height:${height}px; min-height:${height}px; min-width:${width}px; background:#F1F5F9; color:#0F172A; font-family:${font}; overflow:hidden; box-sizing:border-box;">
        ${cropMarksOverlay}
        ${floatingLayersHtml}
        ${bgSvg}

        <!-- Top-Right Luxury Seal -->
        <div data-tpl-layer="badge-prestige" data-tpl-label="Sceau Prestige" style="position:absolute; top:86px; right:96px; z-index:6; pointer-events:auto;">
          ${prestigeSealImg}
        </div>

        <div style="position:relative; z-index:5; width:100%; height:100%; min-height:${height}px; padding:88px 120px 80px; box-sizing:border-box; display:flex; flex-direction:column; justify-content:space-between; align-items:center; text-align:center; pointer-events:none;">
          <!-- Title -->
          <div style="pointer-events:auto;">
            <div data-tpl-layer="org-name" data-tpl-label="Organisation" style="font-size:12px; font-weight:800; letter-spacing:0.28em; text-transform:uppercase; color:${goldDeep}; margin-bottom:8px; line-height:1.3;">${orgName}</div>
            <h1 data-tpl-layer="cert-title" data-tpl-label="Titre du certificat" style="margin:0; font-size:42px; font-weight:900; letter-spacing:0.12em; color:${pal.darkBg}; text-transform:uppercase; line-height:1.15;">${title}</h1>
            <div data-tpl-layer="cert-subtitle" data-tpl-label="Sous-titre" style="font-size:20px; font-style:italic; font-family:Georgia,serif; color:${pal.secondary}; margin-top:6px; line-height:1.35;">${subtitle}</div>
            <div style="display:flex; align-items:center; justify-content:center; gap:10px; margin-top:12px;">
              <div style="width:120px; height:2px; background:${gold};"></div>
              <div style="width:10px; height:10px; background:${gold}; transform:rotate(45deg);"></div>
              <div style="width:120px; height:2px; background:${gold};"></div>
            </div>
          </div>

          <!-- Recipient -->
          <div style="max-width:740px; pointer-events:auto;">
            <div data-tpl-layer="recipient-name" data-tpl-label="Nom du bénéficiaire" style="font-size:42px; font-style:italic; font-weight:700; font-family:Georgia,'Times New Roman',serif; color:${pal.darkBg}; padding-bottom:8px; border-bottom:2.5px solid ${gold}; display:inline-block; min-width:460px; line-height:1.25;">
              ${recipient}
            </div>
            <div data-tpl-layer="achievement-program" data-tpl-label="Programme / Formation" style="margin-top:16px; font-size:18.5px; font-weight:900; color:${pal.primary}; letter-spacing:0.05em; text-transform:uppercase; line-height:1.35;">${program}</div>
            <p data-tpl-layer="achievement-desc" data-tpl-label="Description" style="margin:10px auto 0; font-size:15px; color:#475569; line-height:1.6; max-width:650px;">${description}</p>
          </div>

          <!-- Footer -->
          <div style="width:68%; display:flex; justify-content:space-between; align-items:flex-end; pointer-events:auto;">
            <div data-tpl-layer="sig-left" data-tpl-label="Signataire gauche" style="width:210px; text-align:center;">
              <div style="font-size:13px; color:#475569; margin-bottom:8px; line-height:1.3;">${cityLabel}, ${dateLabel}</div>
              <div style="border-top:2px solid ${gold}; padding-top:8px; font-size:12px; font-weight:800; letter-spacing:0.14em; text-transform:uppercase; color:${pal.darkBg}; line-height:1.3;">${secondSigRole}</div>
            </div>
            <div data-tpl-layer="sig-right" data-tpl-label="Signataire droit" style="width:210px; text-align:center;">
              <div style="font-size:14px; font-style:italic; font-family:Georgia,serif; color:${pal.secondary}; margin-bottom:8px; line-height:1.3;">${sigName}</div>
              <div style="border-top:2px solid ${gold}; padding-top:8px; font-size:12px; font-weight:800; letter-spacing:0.14em; text-transform:uppercase; color:${pal.darkBg}; line-height:1.3;">${sigRole}</div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  // 5. ROYAL DIAGONAL CORNER RIBBONS + SILVER/GOLD ACCENTS + TOP CREST
  if (archetype === "cert_royal_ribbon") {
    const bgSvg = svgToDataImg(
      `<rect x="42" y="42" width="1038" height="710" fill="#FFFFFF" stroke="${pal.primary}" stroke-width="3"/>` +
        `<rect x="54" y="54" width="1014" height="686" fill="none" stroke="#CBD5E1" stroke-width="1.5"/>` +
        `<polygon points="0,0 245,0 0,245" fill="${pal.secondary}"/>` +
        `<polygon points="0,0 215,0 0,215" fill="${pal.primary}"/>` +
        `<polygon points="0,195 195,0 225,0 0,225" fill="${gold}"/>` +
        `<polygon points="1122,794 877,794 1122,549" fill="${pal.secondary}"/>` +
        `<polygon points="1122,794 907,794 1122,579" fill="${pal.primary}"/>` +
        `<polygon points="1122,599 927,794 897,794 1122,569" fill="${gold}"/>`,
      "0 0 1122 794",
      bgImgStyle
    );
    const medalImg = svgToDataImg(
      `<polygon points="36,80 22,122 44,112 52,124 58,84" fill="${pal.primary}"/>` +
        `<polygon points="74,80 88,122 66,112 58,124 52,84" fill="${pal.primary}"/>` +
        `<circle cx="55" cy="48" r="36" fill="${pal.secondary}" stroke="${gold}" stroke-width="4"/>` +
        `<text x="55" y="54" text-anchor="middle" fill="${goldLight}" font-size="16" font-weight="900">${year}</text>`,
      "0 0 110 128",
      "width:90px; height:106px; display:block;",
      "xMidYMid meet"
    );
    return `
      <div ${dirAttr} data-tpl-root="cert_royal_ribbon" style="position:relative; width:${width}px; height:${height}px; min-height:${height}px; min-width:${width}px; background:#F8FAFC; color:#0F172A; font-family:${font}; overflow:hidden; box-sizing:border-box;">
        ${cropMarksOverlay}
        ${floatingLayersHtml}
        ${bgSvg}

        <div style="position:relative; z-index:5; width:100%; height:100%; min-height:${height}px; padding:70px 104px 66px; box-sizing:border-box; display:flex; flex-direction:column; justify-content:space-between; align-items:center; text-align:center; pointer-events:none;">
          <!-- Crest -->
          <div style="display:flex; flex-direction:column; align-items:center; pointer-events:auto;">
            <div data-tpl-layer="org-name" data-tpl-label="Organisation" style="font-size:13px; font-weight:800; letter-spacing:0.24em; text-transform:uppercase; color:${pal.primary}; margin-bottom:8px; line-height:1.3;">★ ${orgName} ★</div>
            <h1 data-tpl-layer="cert-title" data-tpl-label="Titre du certificat" style="margin:0; font-size:44px; font-weight:900; font-family:Georgia,'Times New Roman',serif; color:${pal.secondary}; letter-spacing:0.05em; text-transform:uppercase; line-height:1.15;">${title}</h1>
            <div data-tpl-layer="cert-subtitle" data-tpl-label="Sous-titre" style="font-size:15px; font-weight:700; letter-spacing:0.18em; text-transform:uppercase; color:${goldDeep}; margin-top:8px; line-height:1.35;">${subtitle}</div>
          </div>

          <!-- Center -->
          <div style="max-width:760px; pointer-events:auto;">
            <div data-tpl-layer="recipient-name" data-tpl-label="Nom du bénéficiaire" style="font-size:40px; font-weight:800; font-family:Georgia,serif; color:#0F172A; margin-bottom:12px; line-height:1.25;">${recipient}</div>
            <div data-tpl-layer="accent-divider" data-tpl-label="Ligne séparatrice" style="width:320px; height:2px; background:${pal.primary}; margin:0 auto 16px;"></div>
            <p data-tpl-layer="achievement-desc" data-tpl-label="Description" style="margin:0 auto; font-size:15.5px; color:#334155; line-height:1.62; max-width:670px;">${description}</p>
            <div data-tpl-layer="achievement-program" data-tpl-label="Programme / Formation" style="margin-top:12px; font-size:20px; font-weight:900; color:${pal.primary}; text-transform:uppercase; letter-spacing:0.04em; line-height:1.35;">${program}</div>
          </div>

          <!-- Footer with center ribbon medal -->
          <div style="width:78%; display:flex; align-items:flex-end; justify-content:space-between; pointer-events:auto;">
            <div data-tpl-layer="sig-left" data-tpl-label="Bloc date & ville" style="width:220px; text-align:center;">
              <div style="font-size:15px; font-weight:700; color:#0F172A; margin-bottom:8px; line-height:1.3;">${dateLabel}</div>
              <div style="border-top:2px solid ${pal.secondary}; padding-top:8px; font-size:13px; font-weight:800; text-transform:uppercase; color:#475569; line-height:1.3;">Date · ${cityLabel}</div>
            </div>
            <div data-tpl-layer="badge-medal" data-tpl-label="Médaille à ruban">${medalImg}</div>
            <div data-tpl-layer="sig-right" data-tpl-label="Bloc signataire" style="width:220px; text-align:center;">
              <div style="font-size:15px; font-style:italic; font-family:Georgia,serif; color:${pal.secondary}; margin-bottom:8px; line-height:1.3;">${sigName}</div>
              <div style="border-top:2px solid ${pal.secondary}; padding-top:8px; font-size:13px; font-weight:800; text-transform:uppercase; color:#475569; line-height:1.3;">${sigRole}</div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  // 6. FACETED LOW-POLY LEFT EDGE + GOLD YEAR SEAL TOP-RIGHT
  if (archetype === "cert_poly_amber") {
    const bgSvg = svgToDataImg(
      `<polygon points="0,0 165,0 92,165 0,115" fill="${pal.primary}"/>` +
        `<polygon points="0,115 92,165 135,340 0,295" fill="${pal.accent}"/>` +
        `<polygon points="92,165 165,0 198,195 135,340" fill="${pal.secondary}" opacity="0.88"/>` +
        `<polygon points="0,295 135,340 82,535 0,480" fill="${pal.primary}" opacity="0.9"/>` +
        `<polygon points="0,480 82,535 148,794 0,794" fill="${pal.secondary}"/>` +
        `<polygon points="82,535 135,340 190,590 148,794" fill="${gold}" opacity="0.85"/>` +
        `<rect x="196" y="42" width="884" height="710" fill="none" stroke="#E2E8F0" stroke-width="2"/>` +
        `<rect x="206" y="52" width="864" height="690" fill="none" stroke="${pal.primary}" stroke-width="1.5" opacity="0.5"/>`,
      "0 0 1122 794",
      bgImgStyle
    );
    const sealImg = svgToDataImg(
      `<circle cx="60" cy="60" r="52" fill="${gold}" opacity="0.18"/>` +
        `<circle cx="60" cy="60" r="44" fill="${pal.darkBg}" stroke="${gold}" stroke-width="3.5"/>` +
        `<text x="60" y="56" text-anchor="middle" fill="${goldLight}" font-size="18" font-weight="900">${year}</text>` +
        `<text x="60" y="74" text-anchor="middle" fill="#FFFFFF" font-size="9.5" font-weight="800" letter-spacing="1.5">OFFICIEL</text>`,
      "0 0 120 120",
      "width:102px; height:102px; display:block;",
      "xMidYMid meet"
    );
    return `
      <div ${dirAttr} data-tpl-root="cert_poly_amber" style="position:relative; width:${width}px; height:${height}px; min-height:${height}px; min-width:${width}px; background:#FFFFFF; color:#0F172A; font-family:${font}; overflow:hidden; box-sizing:border-box;">
        ${cropMarksOverlay}
        ${floatingLayersHtml}
        ${bgSvg}

        <!-- Top-Right Gold Year Seal -->
        <div data-tpl-layer="badge-seal" data-tpl-label="Sceau Officiel" style="position:absolute; top:76px; right:82px; z-index:6; pointer-events:auto;">
          ${sealImg}
        </div>

        <div style="position:relative; z-index:5; width:100%; height:100%; min-height:${height}px; padding:78px 96px 72px 248px; box-sizing:border-box; display:flex; flex-direction:column; justify-content:space-between; text-align:left; pointer-events:none;">
          <div style="pointer-events:auto;">
            <div data-tpl-layer="org-name" data-tpl-label="Organisation" style="font-size:13px; font-weight:800; letter-spacing:0.22em; text-transform:uppercase; color:${pal.primary}; line-height:1.3;">${orgName} · ${orgSub}</div>
            <h1 data-tpl-layer="cert-title" data-tpl-label="Titre du certificat" style="margin:12px 0 8px; font-size:42px; font-weight:900; color:#0F172A; letter-spacing:0.03em; text-transform:uppercase; line-height:1.12;">${title}</h1>
            <div data-tpl-layer="accent-divider" data-tpl-label="Barre d'accent" style="width:110px; height:5px; background:${pal.primary}; border-radius:3px;"></div>
          </div>

          <div style="pointer-events:auto;">
            <div data-tpl-layer="cert-subtitle" data-tpl-label="Sous-titre" style="font-size:14.5px; font-weight:700; letter-spacing:0.15em; text-transform:uppercase; color:#64748B; line-height:1.35;">${subtitle}</div>
            <div data-tpl-layer="recipient-name" data-tpl-label="Nom du bénéficiaire" style="font-size:40px; font-weight:900; color:${pal.secondary}; margin:10px 0 12px; font-family:Georgia,serif; line-height:1.25;">${recipient}</div>
            <p data-tpl-layer="achievement-desc" data-tpl-label="Description" style="margin:0; font-size:15.5px; color:#334155; line-height:1.62; max-width:680px;">${description}</p>
            <div data-tpl-layer="achievement-program" data-tpl-label="Programme / Formation" style="margin-top:14px; display:inline-block; padding:10px 20px; background:${pal.lightBg}; border-left:5px solid ${pal.primary}; font-size:18px; font-weight:900; color:${pal.secondary}; text-transform:uppercase; line-height:1.3;">
              ${program}
            </div>
          </div>

          <div style="display:flex; justify-content:space-between; align-items:flex-end; padding-top:14px; border-top:1px solid #E2E8F0; pointer-events:auto;">
            <div data-tpl-layer="date-ref-line" data-tpl-label="Date & Référence">
              <div style="font-size:12px; font-weight:700; color:#64748B; text-transform:uppercase; line-height:1.3;">Délivré le</div>
              <div style="font-size:15px; font-weight:800; color:#0F172A; margin-top:3px; line-height:1.3;">${dateLabel} · ${cityLabel}</div>
              <div style="font-size:11px; color:#94A3B8; margin-top:2px; line-height:1.2;">N° ${refNum}</div>
            </div>
            <div data-tpl-layer="sig-left" data-tpl-label="Signataire gauche" style="width:220px; text-align:center;">
              <div style="font-size:15px; font-style:italic; font-family:Georgia,serif; color:${pal.secondary}; margin-bottom:8px; line-height:1.3;">${secondSigRole}</div>
              <div style="border-top:2px solid #0F172A; padding-top:6px; font-size:13px; font-weight:800; color:#0F172A; line-height:1.3;">Visa Pédagogique</div>
            </div>
            <div data-tpl-layer="sig-right" data-tpl-label="Signataire droit" style="width:220px; text-align:center;">
              <div style="font-size:15px; font-style:italic; font-family:Georgia,serif; color:${pal.secondary}; margin-bottom:8px; line-height:1.3;">${sigName}</div>
              <div style="border-top:2px solid #0F172A; padding-top:6px; font-size:13px; font-weight:800; color:#0F172A; line-height:1.3;">${sigRole}</div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  // 7. CLASSIC GUILLOCHÉ SECURITY BORDER + INSTITUTIONAL SEAL
  if (archetype === "cert_guilloche_classic") {
    const bgSvg = svgToDataImg(
      `<rect x="28" y="28" width="1066" height="738" fill="none" stroke="${pal.secondary}" stroke-width="10"/>` +
        `<rect x="44" y="44" width="1034" height="706" fill="none" stroke="${pal.primary}" stroke-width="3" stroke-dasharray="10 5"/>` +
        `<rect x="54" y="54" width="1014" height="686" fill="none" stroke="${gold}" stroke-width="2.2"/>` +
        `<rect x="64" y="64" width="994" height="666" fill="#FFFFFF" stroke="${pal.secondary}" stroke-width="1" opacity="0.9"/>` +
        `<circle cx="44" cy="44" r="18" fill="${pal.secondary}" stroke="${gold}" stroke-width="2.5"/>` +
        `<circle cx="1078" cy="44" r="18" fill="${pal.secondary}" stroke="${gold}" stroke-width="2.5"/>` +
        `<circle cx="44" cy="750" r="18" fill="${pal.secondary}" stroke="${gold}" stroke-width="2.5"/>` +
        `<circle cx="1078" cy="750" r="18" fill="${pal.secondary}" stroke="${gold}" stroke-width="2.5"/>`,
      "0 0 1122 794",
      bgImgStyle
    );
    const sealImg = svgToDataImg(
      `<circle cx="59" cy="59" r="52" fill="none" stroke="${pal.primary}" stroke-width="3" stroke-dasharray="4 3"/>` +
        `<circle cx="59" cy="59" r="43" fill="${pal.lightBg}" stroke="${gold}" stroke-width="2.5"/>` +
        `<text x="59" y="54" text-anchor="middle" fill="${pal.secondary}" font-size="11" font-weight="700">SCEAU</text>` +
        `<text x="59" y="70" text-anchor="middle" fill="${pal.primary}" font-size="14" font-weight="700">${year}</text>`,
      "0 0 118 118",
      "width:94px; height:94px; display:block;",
      "xMidYMid meet"
    );
    return `
      <div ${dirAttr} data-tpl-root="cert_guilloche_classic" style="position:relative; width:${width}px; height:${height}px; min-height:${height}px; min-width:${width}px; background:#FFFDF7; color:#1E293B; font-family:Georgia,'Times New Roman',serif; overflow:hidden; box-sizing:border-box;">
        ${cropMarksOverlay}
        ${floatingLayersHtml}
        ${bgSvg}

        <div style="position:relative; z-index:5; width:100%; height:100%; min-height:${height}px; padding:82px 110px 76px; box-sizing:border-box; display:flex; flex-direction:column; justify-content:space-between; align-items:center; text-align:center; pointer-events:none;">
          <div style="pointer-events:auto;">
            <div data-tpl-layer="org-name" data-tpl-label="Organisation" style="font-size:14px; font-weight:700; letter-spacing:0.26em; text-transform:uppercase; color:${pal.secondary}; line-height:1.3;">${orgName}</div>
            <div data-tpl-layer="org-sub" data-tpl-label="Sous-titre organisation" style="font-size:12px; color:#64748B; margin-top:4px; font-family:${font}; line-height:1.3;">${orgSub}</div>
            <h1 data-tpl-layer="cert-title" data-tpl-label="Titre du certificat" style="margin:14px 0 6px; font-size:44px; font-weight:700; color:${pal.primary}; letter-spacing:0.06em; text-transform:uppercase; line-height:1.15;">${title}</h1>
            <div style="display:flex; align-items:center; justify-content:center; gap:12px; margin-top:6px;">
              <div style="width:140px; height:1.5px; background:${gold};"></div>
              <span style="color:${goldDeep}; font-size:16px;">❖</span>
              <div style="width:140px; height:1.5px; background:${gold};"></div>
            </div>
          </div>

          <div style="max-width:780px; pointer-events:auto;">
            <div data-tpl-layer="cert-subtitle" data-tpl-label="Sous-titre" style="font-size:16px; font-style:italic; color:#475569; margin-bottom:10px; line-height:1.35;">${subtitle}</div>
            <div data-tpl-layer="recipient-name" data-tpl-label="Nom du bénéficiaire" style="font-size:42px; font-weight:700; color:#0F172A; padding:4px 28px 10px; border-bottom:2px solid ${pal.secondary}; display:inline-block; line-height:1.25;">
              ${recipient}
            </div>
            <p data-tpl-layer="achievement-desc" data-tpl-label="Description" style="margin:16px auto 10px; font-size:16px; color:#334155; line-height:1.64; max-width:700px; font-family:${font};">
              ${description}
            </p>
            <div data-tpl-layer="achievement-program" data-tpl-label="Programme / Formation" style="font-size:20px; font-weight:700; color:${pal.secondary}; letter-spacing:0.04em; text-transform:uppercase; line-height:1.35;">${program}</div>
          </div>

          <div style="width:86%; display:flex; align-items:flex-end; justify-content:space-between; pointer-events:auto;">
            <div data-tpl-layer="sig-left" data-tpl-label="Signataire gauche" style="width:230px; text-align:center;">
              <div style="font-size:14px; color:#475569; margin-bottom:10px; font-family:${font}; line-height:1.3;">${cityLabel}, le ${dateLabel}</div>
              <div style="border-top:1.5px solid #334155; padding-top:8px; font-size:14px; font-weight:700; color:#0F172A; line-height:1.3;">${secondSigRole}</div>
            </div>
            <div data-tpl-layer="sig-right" data-tpl-label="Signataire droit" style="width:230px; text-align:center;">
              <div style="font-size:16px; font-style:italic; color:${pal.secondary}; margin-bottom:10px; line-height:1.3;">${sigName}</div>
              <div style="border-top:1.5px solid #334155; padding-top:8px; font-size:14px; font-weight:700; color:#0F172A; line-height:1.3;">${sigRole}</div>
            </div>
            <div data-tpl-layer="badge-seal" data-tpl-label="Sceau institutionnel">${sealImg}</div>
          </div>
        </div>
      </div>
    `;
  }

  // 8. ACADEMIC RIBBON BANNER + DOUBLE FRAMED DIPLOMA (pure HTML/CSS borders & solid banner for 100% crisp PDF & editor customization)
  return `
    <div ${dirAttr} data-tpl-root="cert_banner_academic" style="position:relative; width:${width}px; height:${height}px; min-height:${height}px; min-width:${width}px; background:#FFFFFF; color:#0F172A; font-family:${font}; overflow:hidden; box-sizing:border-box;">
      ${cropMarksOverlay}
      ${floatingLayersHtml}

      <!-- Outer Double Frame (HTML/CSS for reliable PDF rendering & customization) -->
      <div data-tpl-layer="outer-frame" data-tpl-label="Cadre extérieur" style="position:absolute; inset:34px; background:${pal.lightBg}; border:4px solid ${pal.primary}; box-sizing:border-box; z-index:1;">
        <div data-tpl-layer="inner-frame" data-tpl-label="Cadre intérieur" style="position:absolute; inset:10px; background:#FFFFFF; border:2px solid ${gold}; box-sizing:border-box;"></div>
      </div>

      <div style="position:relative; z-index:5; width:100%; height:100%; min-height:${height}px; padding:74px 96px 68px; box-sizing:border-box; display:flex; flex-direction:column; justify-content:space-between; align-items:center; text-align:center; pointer-events:none;">
        <!-- Solid Academic Ribbon Banner Title -->
        <div data-tpl-layer="banner-ribbon" data-tpl-label="Bandeau d'en-tête" style="position:relative; width:760px; max-width:100%; min-height:106px; background:${pal.primary}; border-bottom:4px solid ${gold}; border-radius:6px; padding:16px 40px; box-sizing:border-box; display:flex; flex-direction:column; align-items:center; justify-content:center; box-shadow:0 8px 20px rgba(15,23,42,0.12); pointer-events:auto;">
          <div data-tpl-layer="org-name" data-tpl-label="Organisation" style="font-size:11.5px; font-weight:800; letter-spacing:0.25em; text-transform:uppercase; color:${goldLight}; line-height:1.3;">${orgName}</div>
          <h1 data-tpl-layer="cert-title" data-tpl-label="Titre du certificat" style="margin:5px 0 0; font-size:35px; font-weight:900; letter-spacing:0.06em; color:#FFFFFF; text-transform:uppercase; line-height:1.15;">${title}</h1>
        </div>

        <!-- Recipient Block -->
        <div style="max-width:760px; pointer-events:auto;">
          <div data-tpl-layer="cert-subtitle" data-tpl-label="Sous-titre" style="font-size:15.5px; font-weight:700; letter-spacing:0.18em; text-transform:uppercase; color:${pal.secondary}; line-height:1.35;">${subtitle}</div>
          <div data-tpl-layer="recipient-name" data-tpl-label="Nom du bénéficiaire" style="font-size:42px; font-weight:900; font-family:Georgia,'Times New Roman',serif; color:#0F172A; margin:12px 0 10px; line-height:1.25;">${recipient}</div>
          <div data-tpl-layer="accent-divider" data-tpl-label="Ligne dorée" style="width:360px; height:3px; background:${gold}; margin:0 auto 14px;"></div>
          <p data-tpl-layer="achievement-desc" data-tpl-label="Description" style="margin:0 auto; font-size:15.5px; color:#334155; line-height:1.6; max-width:660px;">${description}</p>
          <div data-tpl-layer="achievement-program" data-tpl-label="Programme / Formation" style="margin-top:12px; font-size:20px; font-weight:900; color:${pal.primary}; text-transform:uppercase; line-height:1.35;">${program}</div>
        </div>

        <!-- Academic Footer -->
        <div style="width:82%; display:flex; align-items:flex-end; justify-content:space-between; pointer-events:auto;">
          <div data-tpl-layer="sig-left" data-tpl-label="Signataire gauche" style="width:230px; text-align:center;">
            <div style="font-size:14px; font-weight:700; color:#334155; margin-bottom:8px; line-height:1.3;">${cityLabel}, le ${dateLabel}</div>
            <div style="border-top:2px solid ${pal.primary}; padding-top:8px; font-size:14px; font-weight:800; color:#0F172A; line-height:1.3;">${secondSigRole}</div>
          </div>
          <div data-tpl-layer="badge-academic" data-tpl-label="Sceau académique" style="display:flex; flex-direction:column; align-items:center;">
            <div style="width:74px; height:74px; border-radius:999px; background:${pal.secondary}; border:3px solid ${gold}; color:${goldLight}; display:flex; flex-direction:column; align-items:center; justify-content:center; font-weight:900;">
              <span style="font-size:18px; line-height:1;">${initials}</span>
              <span style="font-size:9px; margin-top:2px;">${year}</span>
            </div>
            <span style="font-size:10px; color:#64748B; margin-top:6px; line-height:1.2;">Réf. ${refNum}</span>
          </div>
          <div data-tpl-layer="sig-right" data-tpl-label="Signataire droit" style="width:230px; text-align:center;">
            <div style="font-size:15px; font-style:italic; font-family:Georgia,serif; color:${pal.secondary}; margin-bottom:8px; line-height:1.3;">${sigName}</div>
            <div style="border-top:2px solid ${pal.primary}; padding-top:8px; font-size:14px; font-weight:800; color:#0F172A; line-height:1.3;">${sigRole}</div>
          </div>
        </div>
      </div>
    </div>
  `;
}

/**
 * 30 Diverse Domain-Specific Certificate Templates inspired by the user's reference designs.
 * Fully compatible with Guided Studio customization AND Publipostage batch generation.
 */
export const CERTIFICATE_TEMPLATES_30: ProfessionalTemplateItem[] = [
  {
    id: "cert-30-marketing-digital",
    name: "Certificat Marketing Digital (Émeraude & Or)",
    family: "D_CERTS",
    subcategory: "Certificat de formation",
    styleTag: "Luxe",
    archetype: "cert_emerald_wave",
    defaultPaletteId: "emerald-corporate",
    defaultFormatId: "a4-landscape",
    pageCount: 1,
    isFeatured: true,
    isNew: true,
    description: "Vagues émeraude et or avec couronne de laurier, idéal pour formations en Marketing Digital et Growth.",
    seedData: {
      certificateTitle: "CERTIFICAT",
      certificateSubtitle: "De Reconnaissance",
      recipientAwardName: "le nommé Joseph James",
      achievementProgram: "MARKETING DIGITAL & STRATÉGIE SOCIAL MEDIA",
      achievementDescription: "Pour son professionnalisme, son engagement exemplaire et la maîtrise complète des compétences acquises dans le domaine de :",
      organizationName: "DIGITAL ACADEMY PRO",
      signatoryRole: "Directeur",
      recipientRole: "Responsable Formation",
    },
  },
  {
    id: "cert-30-informatique-bureautique",
    name: "Certificat Informatique & Bureautique (Voile & Rosette)",
    family: "D_CERTS",
    subcategory: "Certificat de formation",
    styleTag: "Moderne",
    archetype: "cert_sail_rosette",
    defaultPaletteId: "emerald-corporate",
    defaultFormatId: "a4-landscape",
    pageCount: 1,
    isFeatured: true,
    isNew: true,
    description: "Voiles d'angle vert foncé & ambre avec rosette centrale et encadrement épuré pour certifications bureautiques.",
    seedData: {
      certificateTitle: "CERTIFICAT DE RÉUSSITE",
      certificateSubtitle: "FIÈREMENT DÉCERNÉ À",
      recipientAwardName: "le nommé Joseph James",
      achievementProgram: "INFORMATIQUE GÉNÉRALE & SUITE BUREAUTIQUE",
      achievementDescription: "Pour avoir suivi avec assiduité et validé avec succès l'ensemble des modules pratiques et théoriques de la formation :",
      organizationName: "INSTITUT NUMÉRIQUE EXCELLENCE",
      signatoryRole: "Directeur Académique",
    },
  },
  {
    id: "cert-30-dev-web-fullstack",
    name: "Certificat Développement Web Full-Stack (Cadre Azur)",
    family: "D_CERTS",
    subcategory: "Certificat de formation",
    styleTag: "Moderne",
    archetype: "cert_framed_parchment",
    defaultPaletteId: "royal-electric",
    defaultFormatId: "a4-landscape",
    pageCount: 1,
    isFeatured: true,
    isNew: true,
    description: "Cadre bleu royal et cyan à coins dorés avec médaillon central pour bootcamps et écoles de code.",
    seedData: {
      certificateTitle: "CERTIFICAT DE SPÉCIALISATION",
      certificateSubtitle: "CE CERTIFICAT EST DÉCERNÉ À",
      recipientAwardName: "le nommé Joseph James",
      achievementProgram: "DÉVELOPPEMENT WEB FULL-STACK & ARCHITECTURES CLOUD",
      achievementDescription: "Pour la conception, le déploiement et la soutenance réussie de son projet d'ingénierie logicielle dans le cadre du programme :",
      organizationName: "CODEFORGE ACADEMY",
      signatoryRole: "Directeur Technique",
      recipientRole: "Lead Formateur",
    },
  },
  {
    id: "cert-30-ia-data-science",
    name: "Certificat Intelligence Artificielle & Data (Diamant Or)",
    family: "D_CERTS",
    subcategory: "Certificat d'excellence & mérite",
    styleTag: "Luxe",
    archetype: "cert_diamond_luxury",
    defaultPaletteId: "cyan-executive",
    defaultFormatId: "a4-landscape",
    pageCount: 1,
    isFeatured: true,
    isNew: true,
    description: "Facettes géométriques sombres et cadre polygonal doré avec sceau Prestige pour cursus IA et Data Science.",
    seedData: {
      certificateTitle: "CERTIFICAT D'EXCELLENCE",
      certificateSubtitle: "Décerné avec distinction à",
      recipientAwardName: "le nommé Joseph James",
      achievementProgram: "INTELLIGENCE ARTIFICIELLE & SCIENCE DES DONNÉES",
      achievementDescription: "En reconnaissance de l'excellence de ses travaux pratiques, de sa rigueur analytique et de sa maîtrise des modèles prédictifs en :",
      organizationName: "AI & DATA LAB INTERNATIONAL",
      signatoryRole: "Président du Jury",
    },
  },
  {
    id: "cert-30-cybersecurite",
    name: "Certificat Cybersécurité & Réseaux (Ruban Royal)",
    family: "D_CERTS",
    subcategory: "Certificat de formation",
    styleTag: "Corporate",
    archetype: "cert_royal_ribbon",
    defaultPaletteId: "navy-gold-seal",
    defaultFormatId: "a4-landscape",
    pageCount: 1,
    isNew: true,
    description: "Rubans diagonaux marine & or avec médaille centrale pour certifications sécurité informatique et administration réseau.",
    seedData: {
      certificateTitle: "CERTIFICAT PROFESSIONNEL",
      certificateSubtitle: "ATTRIBUÉ À",
      recipientAwardName: "le nommé Joseph James",
      achievementProgram: "CYBERSÉCURITÉ, AUDIT & ADMINISTRATION RÉSEAUX",
      achievementDescription: "Pour avoir validé les examens de sécurité opérationnelle, de protection des infrastructures et de gestion des incidents en :",
      organizationName: "CYBERSHIELD INSTITUTE",
      signatoryRole: "Directeur des Certifications",
    },
  },
  {
    id: "cert-30-gestion-projet",
    name: "Certificat Gestion de Projet Agile (Mosaïque Ambre)",
    family: "D_CERTS",
    subcategory: "Certificat de formation",
    styleTag: "Moderne",
    archetype: "cert_poly_amber",
    defaultPaletteId: "coral-editorial",
    defaultFormatId: "a4-landscape",
    pageCount: 1,
    isNew: true,
    description: "Bande latérale géométrique low-poly chaleureuse et sceau annuel doré pour managers de projet et Scrum Masters.",
    seedData: {
      certificateTitle: "CERTIFICAT DE MAÎTRISE",
      certificateSubtitle: "DÉLIVRÉ À",
      recipientAwardName: "le nommé Joseph James",
      achievementProgram: "GESTION DE PROJET AGILE, SCRUM & PILOTAGE KPI",
      achievementDescription: "Pour son implication remarquable et la validation complète des compétences de planification et gouvernance en :",
      organizationName: "PMO EXCELLENCE HUB",
      signatoryRole: "Directeur de Programme",
    },
  },
  {
    id: "cert-30-leadership-management",
    name: "Certificat Leadership & Management (Prestige Diamant)",
    family: "D_CERTS",
    subcategory: "Certificat d'excellence & mérite",
    styleTag: "Luxe",
    archetype: "cert_diamond_luxury",
    defaultPaletteId: "obsidian-gold",
    defaultFormatId: "a4-landscape",
    pageCount: 1,
    isNew: true,
    description: "Finition obsidienne et filets or fin pour programmes exécutifs de leadership et direction d'équipes.",
    seedData: {
      certificateTitle: "CERTIFICAT EXÉCUTIF",
      certificateSubtitle: "Honneur & Leadership décerné à",
      recipientAwardName: "le nommé Joseph James",
      achievementProgram: "LEADERSHIP STRATÉGIQUE & MANAGEMENT D'ÉQUIPES",
      achievementDescription: "Pour avoir achevé avec succès le cycle supérieur de gouvernance, prise de décision et conduite du changement en :",
      organizationName: "EXECUTIVE LEADERSHIP SCHOOL",
      signatoryRole: "Doyen Exécutif",
    },
  },
  {
    id: "cert-30-ressources-humaines",
    name: "Certificat Ressources Humaines & Paie (Cadre Bleu)",
    family: "D_CERTS",
    subcategory: "Certificat de formation",
    styleTag: "Corporate",
    archetype: "cert_framed_parchment",
    defaultPaletteId: "navy-gold-seal",
    defaultFormatId: "a4-landscape",
    pageCount: 1,
    isNew: true,
    description: "Présentation institutionnelle encadrée pour formations RH, recrutement et gestion administrative du personnel.",
    seedData: {
      certificateTitle: "CERTIFICAT DE COMPÉTENCES",
      certificateSubtitle: "CE CERTIFICAT EST REMIS À",
      recipientAwardName: "le nommé Joseph James",
      achievementProgram: "GESTION DES RESSOURCES HUMAINES & PAIE",
      achievementDescription: "Pour avoir démontré une maîtrise rigoureuse des outils RH, du droit social et du pilotage des talents dans la filière :",
      organizationName: "INSTITUT DES MÉTIERS RH",
      signatoryRole: "Directrice RH",
    },
  },
  {
    id: "cert-30-comptabilite-finance",
    name: "Certificat Comptabilité & Finance (Guilloché Classique)",
    family: "D_CERTS",
    subcategory: "Diplôme de formation interne",
    styleTag: "Institutionnel",
    archetype: "cert_guilloche_classic",
    defaultPaletteId: "navy-gold-seal",
    defaultFormatId: "a4-landscape",
    pageCount: 1,
    isNew: true,
    description: "Bordure de sécurité guillochée traditionnelle et sceau officiel pour certifications comptables, audit et finance.",
    seedData: {
      certificateTitle: "CERTIFICAT D'APTITUDE",
      certificateSubtitle: "Par délibération du jury, décerné à",
      recipientAwardName: "le nommé Joseph James",
      achievementProgram: "COMPTABILITÉ GÉNÉRALE, AUDIT & ANALYSE FINANCIÈRE",
      achievementDescription: "Après validation des épreuves techniques d'élaboration des états financiers, contrôle de gestion et fiscalité en :",
      organizationName: "ÉCOLE SUPÉRIEURE DE FINANCE",
      signatoryRole: "Expert-Comptable Directeur",
    },
  },
  {
    id: "cert-30-entrepreneuriat",
    name: "Certificat Entrepreneuriat & Création d'Entreprise",
    family: "D_CERTS",
    subcategory: "Certificat de réussite",
    styleTag: "Moderne",
    archetype: "cert_poly_amber",
    defaultPaletteId: "navy-gold-seal",
    defaultFormatId: "a4-landscape",
    pageCount: 1,
    isNew: true,
    description: "Design dynamique à facettes géométriques pour incubateurs, accélérateurs et parcours d'entrepreneurs.",
    seedData: {
      certificateTitle: "CERTIFICAT D'INCUBATION",
      certificateSubtitle: "DÉCERNÉ AVEC FÉLICITATIONS À",
      recipientAwardName: "le nommé Joseph James",
      achievementProgram: "ENTREPRENEURIAT, BUSINESS PLAN & LEVÉE DE FONDS",
      achievementDescription: "Pour l'élaboration complète de son modèle économique et la présentation brillante de son projet devant le comité :",
      organizationName: "STARTUP LAUNCHPAD AFRICA",
      signatoryRole: "Directeur de l'Incubateur",
    },
  },
  {
    id: "cert-30-commerce-vente",
    name: "Certificat Commerce, Vente & Négociation",
    family: "D_CERTS",
    subcategory: "Certificat de formation",
    styleTag: "Corporate",
    archetype: "cert_sail_rosette",
    defaultPaletteId: "royal-electric",
    defaultFormatId: "a4-landscape",
    pageCount: 1,
    isNew: true,
    description: "Voiles bleu électrique & ambre avec rosette centrale pour forces commerciales et techniques de négociation B2B.",
    seedData: {
      certificateTitle: "CERTIFICAT COMMERCIAL",
      certificateSubtitle: "OFFICIELLEMENT DÉCERNÉ À",
      recipientAwardName: "le nommé Joseph James",
      achievementProgram: "TECHNIQUES DE VENTE, NÉGOCIATION & RELATION CLIENT",
      achievementDescription: "En attestation de sa réussite aux ateliers pratiques de prospection, closing commercial et fidélisation client :",
      organizationName: "SALES PERFORMANCE ACADEMY",
      signatoryRole: "Directeur Commercial",
    },
  },
  {
    id: "cert-30-design-graphique",
    name: "Certificat Design Graphique & UI/UX (Améthyste)",
    family: "D_CERTS",
    subcategory: "Certificat de formation",
    styleTag: "Créatif",
    archetype: "cert_emerald_wave",
    defaultPaletteId: "amethyst-creative",
    defaultFormatId: "a4-landscape",
    pageCount: 1,
    isNew: true,
    description: "Vagues créatives améthyste & or avec laurier pour formations en graphisme, branding et design d'interfaces.",
    seedData: {
      certificateTitle: "CERTIFICAT CRÉATIF",
      certificateSubtitle: "Design & Direction Artistique",
      recipientAwardName: "le nommé Joseph James",
      achievementProgram: "DESIGN GRAPHIQUE, IDENTITÉ VISUELLE & UI/UX",
      achievementDescription: "Pour la créativité, le sens esthétique et la qualité de son portfolio validé au terme du parcours certifiant en :",
      organizationName: "STUDIO DESIGN & ARTS VISUELS",
      signatoryRole: "Directeur Artistique",
    },
  },
  {
    id: "cert-30-langues-etrangeres",
    name: "Certificat de Langues & Anglais Professionnel",
    family: "D_CERTS",
    subcategory: "Certificat de réussite",
    styleTag: "Institutionnel",
    archetype: "cert_banner_academic",
    defaultPaletteId: "cyan-executive",
    defaultFormatId: "a4-landscape",
    pageCount: 1,
    isNew: true,
    description: "Bannière ruban azur & cadre académique double pour centres de langues (Anglais, Français, Arabe, Espagnol).",
    seedData: {
      certificateTitle: "CERTIFICAT DE LANGUE",
      certificateSubtitle: "NIVEAU VALIDÉ AVEC SUCCÈS PAR",
      recipientAwardName: "le nommé Joseph James",
      achievementProgram: "ANGLAIS PROFESSIONNEL & COMMUNICATION INTERNATIONALE",
      achievementDescription: "Pour avoir réussi les évaluations écrites et orales attestant de la maîtrise linguistique dans le programme :",
      organizationName: "CENTRE INTERNATIONAL DES LANGUES",
      signatoryRole: "Directeur des Études",
    },
  },
  {
    id: "cert-30-diplome-universitaire",
    name: "Diplôme de Fin d'Études & Graduation (Guilloché)",
    family: "D_CERTS",
    subcategory: "Diplôme de formation interne",
    styleTag: "Institutionnel",
    archetype: "cert_guilloche_classic",
    defaultPaletteId: "bordeaux-institutional",
    defaultFormatId: "a4-landscape",
    pageCount: 1,
    isFeatured: true,
    isNew: true,
    description: "Diplôme solennel à bordure guillochée bordeaux & or avec rosettes d'angle et sceau de faculté.",
    seedData: {
      certificateTitle: "DIPLÔME DE FIN D'ÉTUDES",
      certificateSubtitle: "Le Conseil Académique confère le présent diplôme à",
      recipientAwardName: "le nommé Joseph James",
      achievementProgram: "LICENCE PROFESSIONNELLE — MENTION TRÈS BIEN",
      achievementDescription: "Ayant satisfait à toutes les exigences académiques, soutenu son mémoire avec succès et validé les crédits du cursus :",
      organizationName: "UNIVERSITÉ & HAUTES ÉTUDES",
      signatoryRole: "Le Recteur",
      recipientRole: "Le Doyen de Faculté",
    },
  },
  {
    id: "cert-30-tableau-honneur",
    name: "Tableau d'Honneur & Excellence Scolaire",
    family: "D_CERTS",
    subcategory: "Certificat d'excellence & mérite",
    styleTag: "Institutionnel",
    archetype: "cert_banner_academic",
    defaultPaletteId: "navy-gold-seal",
    defaultFormatId: "a4-landscape",
    pageCount: 1,
    isNew: true,
    description: "Bannière académique marine & or pour félicitations du conseil de classe, prix d'excellence et lauréats.",
    seedData: {
      certificateTitle: "TABLEAU D'HONNEUR",
      certificateSubtitle: "FÉLICITATIONS DU CONSEIL PÉDAGOGIQUE À",
      recipientAwardName: "le nommé Joseph James",
      achievementProgram: "EXCELLENCE SCOLAIRE, DISCIPLINE & MÉRITE",
      achievementDescription: "En récompense de ses résultats brillants, de son comportement exemplaire et de son sérieux remarquable tout au long de l'année :",
      organizationName: "COMPLEXE SCOLAIRE L'EXCELLENCE",
      signatoryRole: "Le Proviseur",
    },
  },
  {
    id: "cert-30-stage-academique",
    name: "Attestation de Stage Académique & Professionnel",
    family: "D_CERTS",
    subcategory: "Attestation de stage",
    styleTag: "Corporate",
    archetype: "cert_royal_ribbon",
    defaultPaletteId: "royal-electric",
    defaultFormatId: "a4-landscape",
    pageCount: 1,
    isNew: true,
    description: "Mise en page structurée à rubans d'angle pour attester la fin de stage en entreprise ou institution.",
    seedData: {
      certificateTitle: "ATTESTATION DE STAGE",
      certificateSubtitle: "LA DIRECTION CERTIFIE QUE",
      recipientAwardName: "le nommé Joseph James",
      achievementProgram: "STAGE PROFESSIONNEL D'IMMERSION & PRATIQUE",
      achievementDescription: "A effectué avec sérieux, ponctualité et esprit d'initiative son stage de perfectionnement au sein de notre structure en :",
      organizationName: "GROUPE SIMPLIFY ENTREPRISES",
      signatoryRole: "Directeur Général",
      recipientRole: "Maître de Stage",
    },
  },
  {
    id: "cert-30-formation-technique",
    name: "Certificat Formation Technique & Maintenance",
    family: "D_CERTS",
    subcategory: "Certificat de formation",
    styleTag: "Corporate",
    archetype: "cert_poly_amber",
    defaultPaletteId: "cyan-executive",
    defaultFormatId: "a4-landscape",
    pageCount: 1,
    isNew: true,
    description: "Style géométrique technique azur pour centres d'apprentissage, électromécanique, froid & climatisation.",
    seedData: {
      certificateTitle: "CERTIFICAT DE QUALIFICATION",
      certificateSubtitle: "DÉCERNÉ AU TECHNICIEN QUALIFIÉ",
      recipientAwardName: "le nommé Joseph James",
      achievementProgram: "MAINTENANCE INDUSTRIELLE & ÉLECTROMÉCANIQUE",
      achievementDescription: "Pour avoir accompli les travaux d'atelier et validé l'examen pratique de qualification professionnelle en :",
      organizationName: "CENTRE DE FORMATION TECHNIQUE",
      signatoryRole: "Chef d'Atelier & Directeur",
    },
  },
  {
    id: "cert-30-secourisme-sante",
    name: "Certificat Secourisme & Premiers Secours (Santé)",
    family: "D_CERTS",
    subcategory: "Certificat de formation",
    styleTag: "Institutionnel",
    archetype: "cert_framed_parchment",
    defaultPaletteId: "bordeaux-institutional",
    defaultFormatId: "a4-landscape",
    pageCount: 1,
    isNew: true,
    description: "Cadre institutionnel bordeaux & blanc pour formations aux gestes qui sauvent, secourisme et hygiène médicale.",
    seedData: {
      certificateTitle: "CERTIFICAT DE SECOURISME",
      certificateSubtitle: "GESTES DE PREMIERS SECOURS — DÉLIVRÉ À",
      recipientAwardName: "le nommé Joseph James",
      achievementProgram: "PRÉVENTION & SECOURS CIVIQUES DE NIVEAU 1",
      achievementDescription: "Pour avoir maîtrisé les protocoles d'urgence, de réanimation et d'assistance immédiate enseignés lors de la session :",
      organizationName: "CENTRE DE FORMATION SANTÉ & SECOURS",
      signatoryRole: "Médecin Formateur",
    },
  },
  {
    id: "cert-30-qhse-securite",
    name: "Certificat QHSE & Sécurité au Travail",
    family: "D_CERTS",
    subcategory: "Certificat de formation",
    styleTag: "Corporate",
    archetype: "cert_sail_rosette",
    defaultPaletteId: "coral-editorial",
    defaultFormatId: "a4-landscape",
    pageCount: 1,
    isNew: true,
    description: "Voiles d'angle haute visibilité et sceau rosette pour certifications Qualité, Hygiène, Sécurité et Environnement.",
    seedData: {
      certificateTitle: "CERTIFICAT HABILITATION QHSE",
      certificateSubtitle: "ATTRIBUÉ OFFICIELLEMENT À",
      recipientAwardName: "le nommé Joseph James",
      achievementProgram: "QUALITÉ, HYGIÈNE, SÉCURITÉ & ENVIRONNEMENT (ISO)",
      achievementDescription: "Pour sa réussite à la formation normative sur la prévention des risques professionnels et le management qualité :",
      organizationName: "INSTITUT QHSE & PRÉVENTION",
      signatoryRole: "Auditeur Lead QHSE",
    },
  },
  {
    id: "cert-30-genie-civil-btp",
    name: "Certificat Génie Civil, Architecture & BTP",
    family: "D_CERTS",
    subcategory: "Certificat de formation",
    styleTag: "Corporate",
    archetype: "cert_diamond_luxury",
    defaultPaletteId: "navy-gold-seal",
    defaultFormatId: "a4-landscape",
    pageCount: 1,
    isNew: true,
    description: "Architecture géométrique marine & or pour formations AutoCAD, BIM, conduite de travaux et génie civil.",
    seedData: {
      certificateTitle: "CERTIFICAT D'INGÉNIERIE",
      certificateSubtitle: "Décerné avec honneur à",
      recipientAwardName: "le nommé Joseph James",
      achievementProgram: "GÉNIE CIVIL, CONDUITE DE TRAVAUX & MODÉLISATION BIM",
      achievementDescription: "Pour avoir complété les modules techniques de conception structurale, métré et suivi de chantier dans la spécialité :",
      organizationName: "ÉCOLE SUPÉRIEURE DU BTP",
      signatoryRole: "Directeur des Études BTP",
    },
  },
  {
    id: "cert-30-logistique-supply",
    name: "Certificat Logistique, Transit & Supply Chain",
    family: "D_CERTS",
    subcategory: "Certificat de formation",
    styleTag: "Corporate",
    archetype: "cert_royal_ribbon",
    defaultPaletteId: "cyan-executive",
    defaultFormatId: "a4-landscape",
    pageCount: 1,
    isNew: true,
    description: "Rubans diagonaux azur & or pour spécialistes transport, douane, gestion des stocks et chaîne logistique.",
    seedData: {
      certificateTitle: "CERTIFICAT LOGISTIQUE",
      certificateSubtitle: "DÉCERNÉ AVEC DISTINCTION À",
      recipientAwardName: "le nommé Joseph James",
      achievementProgram: "TRANSPORT, TRANSIT & SUPPLY CHAIN MANAGEMENT",
      achievementDescription: "Pour la maîtrise démontrée des flux d'approvisionnement, opérations portuaires et gestion d'entrepôts en :",
      organizationName: "ACADÉMIE LOGISTIQUE & TRANSIT",
      signatoryRole: "Directeur Supply Chain",
    },
  },
  {
    id: "cert-30-art-culinaire",
    name: "Certificat Art Culinaire, Pâtisserie & Hôtellerie",
    family: "D_CERTS",
    subcategory: "Diplôme de formation interne",
    styleTag: "Luxe",
    archetype: "cert_guilloche_classic",
    defaultPaletteId: "coral-editorial",
    defaultFormatId: "a4-landscape",
    pageCount: 1,
    isNew: true,
    description: "Cadre classique raffiné aux teintes chaudes pour écoles hôtelières, chefs cuisiniers et ateliers de pâtisserie.",
    seedData: {
      certificateTitle: "DIPLÔME D'ART CULINAIRE",
      certificateSubtitle: "Décerné avec les félicitations du jury à",
      recipientAwardName: "le nommé Joseph James",
      achievementProgram: "GASTRONOMIE, PÂTISSERIE FINE & ARTS DE LA TABLE",
      achievementDescription: "Pour son savoir-faire, sa créativité gastronomique et le respect exemplaire des standards professionnels en :",
      organizationName: "INSTITUT DES ARTS CULINAIRES",
      signatoryRole: "Chef Exécutif Directeur",
    },
  },
  {
    id: "cert-30-mode-couture-beaute",
    name: "Certificat Mode, Couture & Esthétique Beauté",
    family: "D_CERTS",
    subcategory: "Certificat de formation",
    styleTag: "Créatif",
    archetype: "cert_diamond_luxury",
    defaultPaletteId: "bordeaux-institutional",
    defaultFormatId: "a4-landscape",
    pageCount: 1,
    isNew: true,
    description: "Présentation haute couture bordeaux & or pour académies de stylisme, modélisme, coiffure et maquillage pro.",
    seedData: {
      certificateTitle: "CERTIFICAT DE MAÎTRISE",
      certificateSubtitle: "Haute Couture & Esthétique décerné à",
      recipientAwardName: "le nommé Joseph James",
      achievementProgram: "STYLISME, MODÉLISME & SOINS ESTHÉTIQUES PRO",
      achievementDescription: "Pour la qualité d'exécution de ses créations et la réussite brillante à l'examen pratique final en :",
      organizationName: "MAISON DE FORMATION MODE & BEAUTÉ",
      signatoryRole: "Fondatrice & Directrice",
    },
  },
  {
    id: "cert-30-agrobusiness",
    name: "Certificat Agro-Business & Agriculture Moderne",
    family: "D_CERTS",
    subcategory: "Certificat de formation",
    styleTag: "Moderne",
    archetype: "cert_emerald_wave",
    defaultPaletteId: "emerald-corporate",
    defaultFormatId: "a4-landscape",
    pageCount: 1,
    isNew: true,
    description: "Teintes émeraude & laurier d'or pour formations en agro-écologie, élevage moderne et transformation agricole.",
    seedData: {
      certificateTitle: "CERTIFICAT AGRO-BUSINESS",
      certificateSubtitle: "De Qualification Professionnelle",
      recipientAwardName: "le nommé Joseph James",
      achievementProgram: "AGRICULTURE DURABLE & CHAÎNES DE VALEUR AGRO",
      achievementDescription: "Pour avoir acquis les techniques modernes de production, transformation et gestion d'exploitation agricole en :",
      organizationName: "CENTRE AGRO-INNOVATION",
      signatoryRole: "Directeur Agronome",
    },
  },
  {
    id: "cert-30-energies-renouvelables",
    name: "Certificat Énergies Renouvelables & Solaire",
    family: "D_CERTS",
    subcategory: "Certificat de formation",
    styleTag: "Moderne",
    archetype: "cert_sail_rosette",
    defaultPaletteId: "emerald-corporate",
    defaultFormatId: "a4-landscape",
    pageCount: 1,
    isNew: true,
    description: "Voiles vert & soleil ambre parfaitement adaptés aux techniciens photovoltaïques et transition énergétique.",
    seedData: {
      certificateTitle: "CERTIFICAT ÉNERGIE SOLAIRE",
      certificateSubtitle: "DÉCERNÉ OFFICIELLEMENT À",
      recipientAwardName: "le nommé Joseph James",
      achievementProgram: "INSTALLATION PHOTOVOLTAÏQUE & ÉNERGIES VERTES",
      achievementDescription: "Pour la maîtrise du dimensionnement, de l'installation et de la maintenance des systèmes solaires dans le module :",
      organizationName: "GREEN POWER ACADEMY",
      signatoryRole: "Ingénieur Directeur",
    },
  },
  {
    id: "cert-30-seminaire-conference",
    name: "Attestation de Participation — Séminaire & Sommet",
    family: "D_CERTS",
    subcategory: "Certificat de réussite",
    styleTag: "Corporate",
    archetype: "cert_framed_parchment",
    defaultPaletteId: "amethyst-creative",
    defaultFormatId: "a4-landscape",
    pageCount: 1,
    isNew: true,
    description: "Cadre élégant améthyste & or pour colloques, conférences internationales, ateliers et symposiums.",
    seedData: {
      certificateTitle: "ATTESTATION DE PARTICIPATION",
      certificateSubtitle: "CE DOCUMENT ATTESTE LA PARTICIPATION ACTIVE DE",
      recipientAwardName: "le nommé Joseph James",
      achievementProgram: "SÉMINAIRE INTERNATIONAL SUR L'INNOVATION & LE FUTUR",
      achievementDescription: "Pour sa présence active, ses contributions constructives et sa participation aux ateliers pléniers du programme :",
      organizationName: "FORUM INTERNATIONAL DES LEADERS",
      signatoryRole: "Président du Comité",
    },
  },
  {
    id: "cert-30-benevolat-associatif",
    name: "Certificat d'Engagement Bénévole & Humanitaire",
    family: "D_CERTS",
    subcategory: "Certificat d'excellence & mérite",
    styleTag: "Moderne",
    archetype: "cert_banner_academic",
    defaultPaletteId: "emerald-corporate",
    defaultFormatId: "a4-landscape",
    pageCount: 1,
    isNew: true,
    description: "Bannière ruban chaleureuse pour ONG, associations citoyennes et reconnaissance des bénévoles.",
    seedData: {
      certificateTitle: "CERTIFICAT DE GRATITUDE",
      certificateSubtitle: "EN RECONNAISSANCE DE L'ENGAGEMENT DE",
      recipientAwardName: "le nommé Joseph James",
      achievementProgram: "ACTION CITOYENNE, SOLIDARITÉ & BÉNÉVOLAT",
      achievementDescription: "Pour son dévouement désintéressé, son esprit d'entraide et son impact positif auprès de la communauté dans :",
      organizationName: "FONDATION SOLIDARITÉ ACTIVE",
      signatoryRole: "Président de la Fondation",
    },
  },
  {
    id: "cert-30-merite-sportif",
    name: "Certificat de Mérite Sportif & Compétition",
    family: "D_CERTS",
    subcategory: "Certificat d'excellence & mérite",
    styleTag: "Moderne",
    archetype: "cert_poly_amber",
    defaultPaletteId: "bordeaux-institutional",
    defaultFormatId: "a4-landscape",
    pageCount: 1,
    isNew: true,
    description: "Design dynamique à facettes sportives pour clubs, fédérations, tournois et trophées d'athlètes.",
    seedData: {
      certificateTitle: "DIPLÔME DE MÉRITE SPORTIF",
      certificateSubtitle: "DÉCERNÉ AVEC HONNEUR À L'ATHLÈTE",
      recipientAwardName: "le nommé Joseph James",
      achievementProgram: "PERFORMANCE, FAIR-PLAY & CHAMPIONNAT ANNUEL",
      achievementDescription: "En récompense de son esprit d'équipe, de sa persévérance remarquable et de ses performances lors du :",
      organizationName: "FÉDÉRATION & CLUB SPORTIF",
      signatoryRole: "Président de Fédération",
    },
  },
  {
    id: "cert-30-arts-musique",
    name: "Certificat Arts, Musique & Culture",
    family: "D_CERTS",
    subcategory: "Certificat de réussite",
    styleTag: "Créatif",
    archetype: "cert_guilloche_classic",
    defaultPaletteId: "amethyst-creative",
    defaultFormatId: "a4-landscape",
    pageCount: 1,
    isNew: true,
    description: "Cadre artistique classique améthyste & or pour conservatoires, écoles de musique, théâtre et beaux-arts.",
    seedData: {
      certificateTitle: "CERTIFICAT D'EXPRESSION ARTISTIQUE",
      certificateSubtitle: "Décerné avec les félicitations du conservatoire à",
      recipientAwardName: "le nommé Joseph James",
      achievementProgram: "ARTS SCÉNIQUES, MUSIQUE & CRÉATION CULTURELLE",
      achievementDescription: "Pour la sensibilité artistique, la discipline et la qualité de son interprétation présentée lors de l'examen de :",
      organizationName: "CONSERVATOIRE DES ARTS & CULTURE",
      signatoryRole: "Directeur Artistique",
    },
  },
  {
    id: "cert-30-reconnaissance-excellence",
    name: "Certificat d'Honneur & Employé d'Excellence (Or)",
    family: "D_CERTS",
    subcategory: "Certificat d'excellence & mérite",
    styleTag: "Luxe",
    archetype: "cert_royal_ribbon",
    defaultPaletteId: "obsidian-gold",
    defaultFormatId: "a4-landscape",
    pageCount: 1,
    isFeatured: true,
    isNew: true,
    description: "Version Prestige Obsidienne & Or pour récompenser les meilleurs collaborateurs, partenaires et formateurs.",
    seedData: {
      certificateTitle: "CERTIFICAT D'HONNEUR",
      certificateSubtitle: "PRIX D'EXCELLENCE DÉCERNÉ À",
      recipientAwardName: "le nommé Joseph James",
      achievementProgram: "EXCELLENCE PROFESSIONNELLE & CONTRIBUTION EXCEPTIONNELLE",
      achievementDescription: "Pour ses résultats hors pair, son intégrité exemplaire et sa contribution majeure au rayonnement de notre organisation :",
      organizationName: "DIRECTION GÉNÉRALE GROUPE",
      signatoryRole: "Président Directeur Général",
    },
  },
];
