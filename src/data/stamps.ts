export interface StampTemplate {
  name: string;
  type: string;
  svg: string;
}

export const stampsAndBadges: StampTemplate[] = [
  {
    name: "Tampon Circulaire Or Premium",
    type: "stamp-circular-gold",
    svg: `<svg viewBox="0 0 140 140" width="100%" height="100%" style="overflow: visible;"><defs><path id="tp-gold-top" d="M 26,70 A 44,44 0 0,1 114,70" fill="none" /><path id="tp-gold-bottom" d="M 20,70 A 50,50 0 0,0 120,70" fill="none" /></defs><circle cx="70" cy="70" r="64" fill="none" stroke="#bf953f" stroke-width="3" /><circle cx="70" cy="70" r="56" fill="none" stroke="#bf953f" stroke-width="1" stroke-dasharray="2,2" /><circle cx="70" cy="70" r="37" fill="none" stroke="#bf953f" stroke-width="1.5" /><text font-family="Montserrat, Inter, sans-serif" font-size="7.5" font-weight="900" fill="#bf953f"><textPath href="#tp-gold-top" startOffset="50%" text-anchor="middle">QUALITÉ SUPÉRIEURE</textPath></text><text font-family="Montserrat, Inter, sans-serif" font-size="7.5" font-weight="900" fill="#bf953f"><textPath href="#tp-gold-bottom" startOffset="50%" text-anchor="middle">★★★ PREMIUM ★★★</textPath></text><polygon points="70,39 73,47 82,47 75,53 78,62 70,56 62,62 65,53 58,47 67,47" fill="#bf953f" /><text x="70" y="80" font-family="Montserrat, Inter, sans-serif" font-size="13" font-weight="900" fill="#bf953f" text-anchor="middle" letter-spacing="1">OR 24K</text><text x="70" y="92" font-family="Montserrat, Inter, sans-serif" font-size="7" font-weight="bold" fill="#bf953f" text-anchor="middle">GARANTI</text></svg>`
  },
  {
    name: "Tampon Circulaire Certifié",
    type: "stamp-circular-certified",
    svg: `<svg viewBox="0 0 140 140" width="100%" height="100%" style="overflow: visible;"><defs><path id="tp-cert-top" d="M 26,70 A 44,44 0 0,1 114,70" fill="none" /><path id="tp-cert-bottom" d="M 20,70 A 50,50 0 0,0 120,70" fill="none" /></defs><circle cx="70" cy="70" r="64" fill="none" stroke="#16a34a" stroke-width="3" /><circle cx="70" cy="70" r="56" fill="none" stroke="#16a34a" stroke-width="1" stroke-dasharray="2,2" /><circle cx="70" cy="70" r="37" fill="none" stroke="#16a34a" stroke-width="1.5" /><path d="M 54,72 L 64,82 L 86,56" fill="none" stroke="#16a34a" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.3" /><text font-family="Montserrat, Inter, sans-serif" font-size="7.5" font-weight="900" fill="#16a34a"><textPath href="#tp-cert-top" startOffset="50%" text-anchor="middle">CERTIFIÉ CONFORME</textPath></text><text font-family="Montserrat, Inter, sans-serif" font-size="7.5" font-weight="900" fill="#16a34a"><textPath href="#tp-cert-bottom" startOffset="50%" text-anchor="middle">★ APPROUVÉ ET VALIDÉ ★</textPath></text><text x="70" y="74" font-family="Montserrat, Inter, sans-serif" font-size="11" font-weight="900" fill="#16a34a" text-anchor="middle" letter-spacing="0.5">CONFORME</text></svg>`
  },
  {
    name: "Tampon Circulaire Confidentiel",
    type: "stamp-circular-confidential",
    svg: `<svg viewBox="0 0 140 140" width="100%" height="100%" style="overflow: visible;"><defs><path id="tp-conf-top" d="M 26,70 A 44,44 0 0,1 114,70" fill="none" /><path id="tp-conf-bottom" d="M 20,70 A 50,50 0 0,0 120,70" fill="none" /></defs><circle cx="70" cy="70" r="64" fill="none" stroke="#e11d48" stroke-width="3" /><circle cx="70" cy="70" r="56" fill="none" stroke="#e11d48" stroke-width="1" stroke-dasharray="2,2" /><circle cx="70" cy="70" r="37" fill="none" stroke="#e11d48" stroke-width="1.5" /><text font-family="Montserrat, Inter, sans-serif" font-size="7" font-weight="900" fill="#e11d48"><textPath href="#tp-conf-top" startOffset="50%" text-anchor="middle">STRICTEMENT CONFIDENTIEL</textPath></text><text font-family="Montserrat, Inter, sans-serif" font-size="7.5" font-weight="900" fill="#e11d48"><textPath href="#tp-conf-bottom" startOffset="50%" text-anchor="middle">★ NE PAS DIFFUSER ★</textPath></text><g transform="rotate(-12, 70, 70)"><rect x="38" y="59" width="64" height="22" rx="2" fill="#ffffff" stroke="#e11d48" stroke-width="2" /><text x="70" y="75" font-family="Impact, Arial Black, sans-serif" font-size="12" font-weight="900" fill="#e11d48" text-anchor="middle" letter-spacing="1">SECRET</text></g></svg>`
  },
  {
    name: "Tampon Circulaire Officiel",
    type: "stamp-circular-official",
    svg: `<svg viewBox="0 0 140 140" width="100%" height="100%" style="overflow: visible;"><defs><path id="tp-off-top" d="M 26,70 A 44,44 0 0,1 114,70" fill="none" /><path id="tp-off-bottom" d="M 20,70 A 50,50 0 0,0 120,70" fill="none" /></defs><circle cx="70" cy="70" r="64" fill="none" stroke="#1e3a8a" stroke-width="3" /><circle cx="70" cy="70" r="56" fill="none" stroke="#1e3a8a" stroke-width="1" stroke-dasharray="2,2" /><circle cx="70" cy="70" r="37" fill="none" stroke="#1e3a8a" stroke-width="1.5" /><text font-family="Montserrat, Inter, sans-serif" font-size="7.5" font-weight="900" fill="#1e3a8a"><textPath href="#tp-off-top" startOffset="50%" text-anchor="middle">SÉCURITÉ ET INTÉGRITÉ</textPath></text><text font-family="Montserrat, Inter, sans-serif" font-size="7" font-weight="900" fill="#1e3a8a"><textPath href="#tp-off-bottom" startOffset="50%" text-anchor="middle">★ RÉPUBLIQUE FRANÇAISE ★</textPath></text><g><path d="M 58,54 L 70,44 L 82,54 Z" fill="#1e3a8a" /><rect x="56" y="54" width="28" height="3" fill="#1e3a8a" /><rect x="60" y="57" width="3" height="15" fill="#1e3a8a" /><rect x="68.5" y="57" width="3" height="15" fill="#1e3a8a" /><rect x="77" y="57" width="3" height="15" fill="#1e3a8a" /><rect x="54" y="72" width="32" height="3" fill="#1e3a8a" /><text x="70" y="87" font-family="Montserrat, Inter, sans-serif" font-size="9" font-weight="900" fill="#1e3a8a" text-anchor="middle" letter-spacing="0.5">OFFICIEL</text></g></svg>`
  },
  {
    name: "Tampon Circulaire Comptabilité",
    type: "stamp-circular-paid",
    svg: `<svg viewBox="0 0 140 140" width="100%" height="100%" style="overflow: visible;"><defs><path id="tp-paid-top" d="M 26,70 A 44,44 0 0,1 114,70" fill="none" /><path id="tp-paid-bottom" d="M 20,70 A 50,50 0 0,0 120,70" fill="none" /></defs><circle cx="70" cy="70" r="64" fill="none" stroke="#ea580c" stroke-width="3" /><circle cx="70" cy="70" r="56" fill="none" stroke="#ea580c" stroke-width="1" stroke-dasharray="2,2" /><circle cx="70" cy="70" r="37" fill="none" stroke="#ea580c" stroke-width="1.5" /><text font-family="Montserrat, Inter, sans-serif" font-size="7.5" font-weight="900" fill="#ea580c"><textPath href="#tp-paid-top" startOffset="50%" text-anchor="middle">SERVICE COMPTABILITÉ</textPath></text><text font-family="Montserrat, Inter, sans-serif" font-size="7" font-weight="900" fill="#ea580c"><textPath href="#tp-paid-bottom" startOffset="50%" text-anchor="middle">★★ TRANSACTION VALIDÉE ★★</textPath></text><g transform="rotate(-6, 70, 70)"><rect x="36" y="53" width="68" height="34" rx="3" fill="#ffffff" stroke="#ea580c" stroke-width="2" /><text x="70" y="70" font-family="Impact, Arial Black, sans-serif" font-size="13" font-weight="900" fill="#ea580c" text-anchor="middle" letter-spacing="1">PAYÉ</text><text x="70" y="80" font-family="Inter, sans-serif" font-size="6.5" font-weight="bold" fill="#ea580c" text-anchor="middle">LE: __/__/20__</text></g></svg>`
  },
  {
    name: "Tampon Circulaire Signature",
    type: "stamp-circular-signed",
    svg: `<svg viewBox="0 0 140 140" width="100%" height="100%" style="overflow: visible;"><defs><path id="tp-sign-top" d="M 26,70 A 44,44 0 0,1 114,70" fill="none" /><path id="tp-sign-bottom" d="M 20,70 A 50,50 0 0,0 120,70" fill="none" /></defs><circle cx="70" cy="70" r="64" fill="none" stroke="#4f46e5" stroke-width="3" /><circle cx="70" cy="70" r="56" fill="none" stroke="#4f46e5" stroke-width="1" stroke-dasharray="2,2" /><circle cx="70" cy="70" r="37" fill="none" stroke="#4f46e5" stroke-width="1.5" /><text font-family="Montserrat, Inter, sans-serif" font-size="7" font-weight="900" fill="#4f46e5"><textPath href="#tp-sign-top" startOffset="50%" text-anchor="middle">EMPREINTE SECURE PROTOCOL</textPath></text><text font-family="Montserrat, Inter, sans-serif" font-size="7.5" font-weight="900" fill="#4f46e5"><textPath href="#tp-sign-bottom" startOffset="50%" text-anchor="middle">★ SIGNATURE NUMÉRIQUE ★</textPath></text><g><circle cx="70" cy="70" r="26" fill="none" stroke="#4f46e5" stroke-width="1" stroke-dasharray="3,2" opacity="0.5" /><path d="M 50,73 Q 60,58 70,73 T 90,73" fill="none" stroke="#4f46e5" stroke-width="2" stroke-linecap="round" opacity="0.4" /><text x="70" y="66" font-family="Montserrat, Inter, sans-serif" font-size="11" font-weight="900" fill="#4f46e5" text-anchor="middle" letter-spacing="0.5">SIGNÉ</text></g></svg>`
  },
  {
    name: "Tampon Circulaire Urgent",
    type: "stamp-circular-urgent",
    svg: `<svg viewBox="0 0 140 140" width="100%" height="100%" style="overflow: visible;"><defs><path id="tp-urg-top" d="M 26,70 A 44,44 0 0,1 114,70" fill="none" /><path id="tp-urg-bottom" d="M 20,70 A 50,50 0 0,0 120,70" fill="none" /></defs><circle cx="70" cy="70" r="64" fill="none" stroke="#dc2626" stroke-width="3" /><circle cx="70" cy="70" r="56" fill="none" stroke="#dc2626" stroke-width="1" stroke-dasharray="2,2" /><circle cx="70" cy="70" r="37" fill="none" stroke="#dc2626" stroke-width="1.5" /><text font-family="Montserrat, Inter, sans-serif" font-size="7.5" font-weight="900" fill="#dc2626"><textPath href="#tp-urg-top" startOffset="50%" text-anchor="middle">TRAITEMENT IMMÉDIAT</textPath></text><text font-family="Montserrat, Inter, sans-serif" font-size="7.5" font-weight="900" fill="#dc2626"><textPath href="#tp-urg-bottom" startOffset="50%" text-anchor="middle">★ PRIORITAIRE EXPRESS ★</textPath></text><g transform="rotate(-8, 70, 70)"><rect x="36" y="55" width="68" height="30" rx="1" fill="#ffffff" stroke="#dc2626" stroke-width="2" /><text x="70" y="76" font-family="Impact, Arial Black, sans-serif" font-size="13" font-weight="900" fill="#dc2626" text-anchor="middle" letter-spacing="1">URGENT</text></g></svg>`
  },
  {
    name: "Tampon Circulaire Original",
    type: "stamp-circular-original",
    svg: `<svg viewBox="0 0 140 140" width="100%" height="100%" style="overflow: visible;"><defs><path id="tp-orig-top" d="M 26,70 A 44,44 0 0,1 114,70" fill="none" /><path id="tp-orig-bottom" d="M 20,70 A 50,50 0 0,0 120,70" fill="none" /></defs><circle cx="70" cy="70" r="64" fill="none" stroke="#059669" stroke-width="3" /><circle cx="70" cy="70" r="56" fill="none" stroke="#059669" stroke-width="1" stroke-dasharray="2,2" /><circle cx="70" cy="70" r="37" fill="none" stroke="#059669" stroke-width="1.5" /><text font-family="Montserrat, Inter, sans-serif" font-size="7" font-weight="900" fill="#059669"><textPath href="#tp-orig-top" startOffset="50%" text-anchor="middle">PRODUIT ORIGINAL GARANTI</textPath></text><text font-family="Montserrat, Inter, sans-serif" font-size="7.5" font-weight="900" fill="#059669"><textPath href="#tp-orig-bottom" startOffset="50%" text-anchor="middle">★★ SANS ALTERATION ★★</textPath></text><g><circle cx="70" cy="70" r="15" fill="none" stroke="#059669" stroke-width="1.5" /><text x="70" y="72" font-family="Montserrat, Inter, sans-serif" font-size="10" font-weight="900" fill="#059669" text-anchor="middle" letter-spacing="0.5">100%</text><text x="70" y="81" font-family="Montserrat, Inter, sans-serif" font-size="6.5" font-weight="extrabold" fill="#059669" text-anchor="middle">OK</text></g></svg>`
  },
  {
    name: "Tampon Circulaire Archives",
    type: "stamp-circular-archived",
    svg: `<svg viewBox="0 0 140 140" width="100%" height="100%" style="overflow: visible;"><defs><path id="tp-arch-top" d="M 26,70 A 44,44 0 0,1 114,70" fill="none" /><path id="tp-arch-bottom" d="M 20,70 A 50,50 0 0,0 120,70" fill="none" /></defs><circle cx="70" cy="70" r="64" fill="none" stroke="#475569" stroke-width="3" /><circle cx="70" cy="70" r="56" fill="none" stroke="#475569" stroke-width="1" stroke-dasharray="2,2" /><circle cx="70" cy="70" r="37" fill="none" stroke="#475569" stroke-width="1.5" /><text font-family="Montserrat, Inter, sans-serif" font-size="7.5" font-weight="900" fill="#475569"><textPath href="#tp-arch-top" startOffset="50%" text-anchor="middle">DOSSIER HIERARCHISÉ</textPath></text><text font-family="Montserrat, Inter, sans-serif" font-size="7.5" font-weight="900" fill="#475569"><textPath href="#tp-arch-bottom" startOffset="50%" text-anchor="middle">★ ENREGISTRÉ ET CLASSÉ ★</textPath></text><g transform="rotate(5, 70, 70)"><rect x="36" y="55" width="68" height="30" rx="2" fill="#ffffff" stroke="#475569" stroke-width="2" /><text x="70" y="75" font-family="Impact, Arial Black, sans-serif" font-size="11" font-weight="900" fill="#475569" text-anchor="middle" letter-spacing="1">ARCHIVÉ</text></g></svg>`
  },
  {
    name: "Tampon Circulaire Validé",
    type: "stamp-circular-audit",
    svg: `<svg viewBox="0 0 140 140" width="100%" height="100%" style="overflow: visible;"><defs><path id="tp-aud-top" d="M 26,70 A 44,44 0 0,1 114,70" fill="none" /><path id="tp-aud-bottom" d="M 20,70 A 50,50 0 0,0 120,70" fill="none" /></defs><circle cx="70" cy="70" r="64" fill="none" stroke="#0891b2" stroke-width="3" /><circle cx="70" cy="70" r="56" fill="none" stroke="#0891b2" stroke-width="1" stroke-dasharray="2,2" /><circle cx="70" cy="70" r="37" fill="none" stroke="#0891b2" stroke-width="1.5" /><text font-family="Montserrat, Inter, sans-serif" font-size="7.5" font-weight="900" fill="#0891b2"><textPath href="#tp-aud-top" startOffset="50%" text-anchor="middle">CONTRÔLE TECHNIQUE</textPath></text><text font-family="Montserrat, Inter, sans-serif" font-size="7.5" font-weight="900" fill="#0891b2"><textPath href="#tp-aud-bottom" startOffset="50%" text-anchor="middle">★★ AUDIT ET VALIDATION ★★</textPath></text><g><circle cx="70" cy="70" r="26" fill="none" stroke="#0891b2" stroke-width="1" stroke-dasharray="4,2" opacity="0.6" /><text x="70" y="74" font-family="Montserrat, Inter, sans-serif" font-size="10" font-weight="900" fill="#0891b2" text-anchor="middle" letter-spacing="1">VALIDÉ</text></g></svg>`
  },
  {
    name: "Tampon PAYÉ",
    type: "stamp-paid",
    svg: `<svg viewBox="0 0 160 80" width="100%" height="100%" style="overflow: visible;"><g transform="rotate(-8, 80, 40)"><rect x="5" y="5" width="150" height="70" rx="10" fill="none" stroke="#ef4444" stroke-width="4" /><rect x="11" y="11" width="138" height="58" rx="6" fill="none" stroke="#ef4444" stroke-width="1.5" /><text x="80" y="44" font-family="Impact, Arial Black, sans-serif" font-size="28" font-weight="900" fill="#ef4444" text-anchor="middle" letter-spacing="3">PAYÉ</text><text x="80" y="60" font-family="Inter, sans-serif" font-size="10" font-weight="bold" fill="#ef4444" text-anchor="middle">SIMPLIFY HQ</text></g></svg>`
  },
  {
    name: "Tampon APPROUVÉ",
    type: "stamp-approved",
    svg: `<svg viewBox="0 0 160 80" width="100%" height="100%" style="overflow: visible;"><g transform="rotate(4, 80, 40)"><ellipse cx="80" cy="40" rx="72" ry="34" fill="none" stroke="#10b981" stroke-width="4" /><ellipse cx="80" cy="40" rx="66" ry="28" fill="none" stroke="#10b981" stroke-width="1.5" /><text x="80" y="44" font-family="Impact, Arial Black, sans-serif" font-size="22" font-weight="900" fill="#10b981" text-anchor="middle" letter-spacing="1.5">APPROUVÉ</text><text x="80" y="58" font-family="Inter, sans-serif" font-size="9" font-weight="extrabold" fill="#10b981" text-anchor="middle">OFFICIEL</text></g></svg>`
  },
  {
    name: "Tampon CONFIDENTIEL",
    type: "stamp-confidential",
    svg: `<svg viewBox="0 0 160 80" width="100%" height="100%" style="overflow: visible;"><g transform="rotate(-4, 80, 40)"><rect x="5" y="5" width="150" height="70" rx="4" fill="none" stroke="#dc2626" stroke-width="3" /><text x="80" y="44" font-family="Impact, Arial Black, sans-serif" font-size="20" font-weight="900" fill="#dc2626" text-anchor="middle" letter-spacing="1">CONFIDENTIEL</text><text x="80" y="60" font-family="Inter, sans-serif" font-size="9" font-weight="extrabold" fill="#dc2626" text-anchor="middle">NE PAS DIFFUSER</text></g></svg>`
  },
  {
    name: "Tampon URGENT",
    type: "stamp-urgent",
    svg: `<svg viewBox="0 0 160 80" width="100%" height="100%" style="overflow: visible;"><g transform="rotate(-5, 80, 40)"><rect x="5" y="5" width="150" height="70" rx="8" fill="none" stroke="#f97316" stroke-width="4" /><line x1="12" y1="12" x2="148" y2="12" stroke="#f97316" stroke-width="1.5" /><line x1="12" y1="68" x2="148" y2="68" stroke="#f97316" stroke-width="1.5" /><text x="80" y="45" font-family="Helvetica, Arial, sans-serif" font-weight="900" font-size="26" fill="#f97316" text-anchor="middle" letter-spacing="2">URGENT</text><text x="80" y="60" font-family="Inter, sans-serif" font-size="9" font-weight="bold" fill="#f97316" text-anchor="middle">ACTION REQUISE</text></g></svg>`
  },
  {
    name: "Badge de Certification",
    type: "badge-certified",
    svg: `<svg viewBox="0 0 120 120" width="100%" height="100%" style="overflow: visible;"><path d="M45,80 L30,115 L60,102 L90,115 L75,80" fill="#d97706" opacity="0.85" /><path d="M55,80 L40,115 L60,102 L80,115 L65,80" fill="#b45309" /><circle cx="60" cy="60" r="42" fill="#bf953f" stroke="#d97706" stroke-width="3" /><circle cx="60" cy="60" r="36" fill="#fef3c7" stroke="#bf953f" stroke-width="1.5" /><text x="60" y="54" font-family="Inter, sans-serif" font-size="9" font-weight="900" fill="#78350f" text-anchor="middle">CERTIFIÉ</text><text x="60" y="66" font-family="Inter, sans-serif" font-size="7" font-weight="extrabold" fill="#b45309" text-anchor="middle">CONFORME</text><polygon points="60,72 63,77 69,77 64,81 66,86 60,83 54,86 56,81 51,77 57,77" fill="#bf953f" /></svg>`
  },
  {
    name: "Tampon ARCHIVÉ",
    type: "stamp-archived",
    svg: `<svg viewBox="0 0 160 80" width="100%" height="100%" style="overflow: visible;"><g transform="rotate(-6, 80, 40)"><rect x="5" y="5" width="150" height="70" rx="4" fill="none" stroke="#475569" stroke-width="3.5" /><line x1="12" y1="42" x2="45" y2="42" stroke="#475569" stroke-width="1.5" stroke-dasharray="2,2" /><line x1="115" y1="42" x2="148" y2="42" stroke="#475569" stroke-width="1.5" stroke-dasharray="2,2" /><text x="80" y="35" font-family="Impact, Arial Black, sans-serif" font-size="22" font-weight="900" fill="#475569" text-anchor="middle" letter-spacing="2">ARCHIVÉ</text><text x="80" y="60" font-family="Inter, sans-serif" font-size="9" font-weight="extrabold" fill="#475569" text-anchor="middle">DOSSIER COMPLET</text></g></svg>`
  },
  {
    name: "Tampon REFUSÉ",
    type: "stamp-rejected",
    svg: `<svg viewBox="0 0 160 80" width="100%" height="100%" style="overflow: visible;"><g transform="rotate(6, 80, 40)"><rect x="5" y="5" width="150" height="70" rx="10" fill="none" stroke="#ef4444" stroke-width="4" /><line x1="5" y1="5" x2="155" y2="75" stroke="#ef4444" stroke-width="2" opacity="0.3" /><text x="80" y="44" font-family="Impact, Arial Black, sans-serif" font-size="26" font-weight="900" fill="#ef4444" text-anchor="middle" letter-spacing="3">REFUSÉ</text><text x="80" y="60" font-family="Inter, sans-serif" font-size="8.5" font-weight="bold" fill="#ef4444" text-anchor="middle">NON CONFORME</text></g></svg>`
  },
  {
    name: "Tampon EN ATTENTE",
    type: "stamp-pending",
    svg: `<svg viewBox="0 0 160 80" width="100%" height="100%" style="overflow: visible;"><g transform="rotate(-3, 80, 40)"><rect x="5" y="5" width="150" height="70" rx="8" fill="none" stroke="#d97706" stroke-width="3" stroke-dasharray="6,3" /><text x="80" y="44" font-family="Impact, Arial Black, sans-serif" font-size="21" font-weight="900" fill="#d97706" text-anchor="middle" letter-spacing="1.5">EN ATTENTE</text><text x="80" y="60" font-family="Inter, sans-serif" font-size="9" font-weight="extrabold" fill="#d97706" text-anchor="middle">POUR VALIDATION</text></g></svg>`
  },
  {
    name: "Tampon DUPLICATA",
    type: "stamp-duplicate",
    svg: `<svg viewBox="0 0 160 80" width="100%" height="100%" style="overflow: visible;"><g transform="rotate(-4, 80, 40)"><rect x="5" y="5" width="150" height="70" rx="0" fill="none" stroke="#4f46e5" stroke-width="3.5" /><rect x="11" y="11" width="138" height="58" rx="0" fill="none" stroke="#4f46e5" stroke-width="1" /><text x="80" y="44" font-family="Impact, Arial Black, sans-serif" font-size="24" font-weight="900" fill="#4f46e5" text-anchor="middle" letter-spacing="2">DUPLICATA</text><text x="80" y="59" font-family="Inter, sans-serif" font-size="8.5" font-weight="bold" fill="#4f46e5" text-anchor="middle">COPIE DE SAUVEGARDE</text></g></svg>`
  },
  {
    name: "Tampon COPIE",
    type: "stamp-copy",
    svg: `<svg viewBox="0 0 160 80" width="100%" height="100%" style="overflow: visible;"><g transform="rotate(8, 80, 40)"><rect x="5" y="5" width="150" height="70" rx="14" fill="none" stroke="#8b5cf6" stroke-width="3" /><text x="80" y="45" font-family="Impact, Arial Black, sans-serif" font-size="30" font-weight="900" fill="#8b5cf6" text-anchor="middle" letter-spacing="4">COPIE</text><text x="80" y="60" font-family="Inter, sans-serif" font-size="9" font-weight="bold" fill="#8b5cf6" text-anchor="middle">DOCUMENT DE TRAVAIL</text></g></svg>`
  },
  {
    name: "Tampon ANNULÉ",
    type: "stamp-cancelled",
    svg: `<svg viewBox="0 0 160 80" width="100%" height="100%" style="overflow: visible;"><g transform="rotate(-7, 80, 40)"><rect x="5" y="5" width="150" height="70" rx="10" fill="none" stroke="#be123c" stroke-width="4.5" /><text x="80" y="44" font-family="Impact, Arial Black, sans-serif" font-size="26" font-weight="900" fill="#be123c" text-anchor="middle" letter-spacing="2.5">ANNULÉ</text><text x="80" y="60" font-family="Inter, sans-serif" font-size="9" font-weight="extrabold" fill="#be123c" text-anchor="middle">SANS EFFET JURIDIQUE</text></g></svg>`
  },
  {
    name: "Tampon BROUILLON",
    type: "stamp-draft",
    svg: `<svg viewBox="0 0 160 80" width="100%" height="100%" style="overflow: visible;"><g transform="rotate(-2, 80, 40)"><rect x="5" y="5" width="150" height="70" rx="6" fill="none" stroke="#64748b" stroke-width="3" stroke-dasharray="5,4" /><text x="80" y="44" font-family="Impact, Arial Black, sans-serif" font-size="25" font-weight="900" fill="#64748b" text-anchor="middle" letter-spacing="2">BROUILLON</text><text x="80" y="60" font-family="Inter, sans-serif" font-size="9" font-weight="bold" fill="#64748b" text-anchor="middle">VERSION DE TRAVAIL</text></g></svg>`
  },
  {
    name: "Tampon RÉVISÉ",
    type: "stamp-revised",
    svg: `<svg viewBox="0 0 160 80" width="100%" height="100%" style="overflow: visible;"><g transform="rotate(3, 80, 40)"><rect x="5" y="5" width="150" height="70" rx="8" fill="none" stroke="#0d9488" stroke-width="3" /><text x="80" y="44" font-family="Impact, Arial Black, sans-serif" font-size="24" font-weight="900" fill="#0d9488" text-anchor="middle" letter-spacing="2">RÉVISÉ</text><text x="80" y="60" font-family="Inter, sans-serif" font-size="9" font-weight="extrabold" fill="#0d9488" text-anchor="middle">REV. #02 - OK</text></g></svg>`
  },
  {
    name: "Tampon VALIDÉ",
    type: "stamp-validated",
    svg: `<svg viewBox="0 0 160 80" width="100%" height="100%" style="overflow: visible;"><g transform="rotate(-5, 80, 40)"><rect x="5" y="5" width="150" height="70" rx="12" fill="none" stroke="#059669" stroke-width="4" /><circle cx="25" cy="40" r="10" fill="none" stroke="#059669" stroke-width="1.5" /><path d="M21,40 L24,43 L29,37" fill="none" stroke="#059669" stroke-width="2" stroke-linecap="round" /><text x="90" y="44" font-family="Impact, Arial Black, sans-serif" font-size="26" font-weight="900" fill="#059669" text-anchor="middle" letter-spacing="2">VALIDÉ</text><text x="90" y="60" font-family="Inter, sans-serif" font-size="9" font-weight="bold" fill="#059669" text-anchor="middle">CONTRÔLE INTERNE</text></g></svg>`
  },
  {
    name: "Tampon SECRET PRO",
    type: "stamp-urgent-confidential",
    svg: `<svg viewBox="0 0 160 80" width="100%" height="100%" style="overflow: visible;"><g transform="rotate(-4, 80, 40)"><rect x="5" y="5" width="150" height="70" rx="0" fill="none" stroke="#e11d48" stroke-width="3.5" /><rect x="9" y="9" width="142" height="62" rx="0" fill="none" stroke="#e11d48" stroke-width="1.5" stroke-dasharray="4,2" /><text x="80" y="34" font-family="Impact, Arial Black, sans-serif" font-size="16" font-weight="900" fill="#e11d48" text-anchor="middle" letter-spacing="1">TRÈS CONFIDENTIEL</text><text x="80" y="51" font-family="Impact, Arial Black, sans-serif" font-size="13" font-weight="900" fill="#e11d48" text-anchor="middle" letter-spacing="1">DIFFUSION STRICTE</text><text x="80" y="64" font-family="Inter, sans-serif" font-size="8" font-weight="extrabold" fill="#e11d48" text-anchor="middle">PROPRIÉTÉ EXCLUSIVE</text></g></svg>`
  },
  {
    name: "Tampon COMPTABILISÉ",
    type: "stamp-compta",
    svg: `<svg viewBox="0 0 160 80" width="100%" height="100%" style="overflow: visible;"><g transform="rotate(5, 80, 40)"><rect x="5" y="5" width="150" height="70" rx="2" fill="none" stroke="#1d4ed8" stroke-width="3" /><line x1="5" y1="25" x2="155" y2="25" stroke="#1d4ed8" stroke-width="1.5" /><line x1="5" y1="55" x2="155" y2="55" stroke="#1d4ed8" stroke-width="1.5" /><text x="80" y="18" font-family="Inter, sans-serif" font-size="8" font-weight="black" fill="#1d4ed8" text-anchor="middle">SERVICE COMPTABILITÉ</text><text x="80" y="46" font-family="Impact, Arial Black, sans-serif" font-size="16" font-weight="900" fill="#1d4ed8" text-anchor="middle" letter-spacing="1.5">COMPTABILISÉ</text><text x="80" y="67" font-family="Inter, sans-serif" font-size="8" font-weight="bold" fill="#1d4ed8" text-anchor="middle">JOURNAL REÇU</text></g></svg>`
  },
  {
    name: "Tampon ORIGINAL",
    type: "stamp-original",
    svg: `<svg viewBox="0 0 160 80" width="100%" height="100%" style="overflow: visible;"><g transform="rotate(-5, 80, 40)"><rect x="5" y="5" width="150" height="70" rx="16" fill="none" stroke="#16a34a" stroke-width="4.5" /><text x="80" y="44" font-family="Impact, Arial Black, sans-serif" font-size="28" font-weight="900" fill="#16a34a" text-anchor="middle" letter-spacing="3.5">ORIGINAL</text><text x="80" y="60" font-family="Inter, sans-serif" font-size="10" font-weight="extrabold" fill="#16a34a" text-anchor="middle">GARANTI AUTHENTIQUE</text></g></svg>`
  },
  {
    name: "Tampon CERTIFIÉ CONFORME",
    type: "stamp-conforme",
    svg: `<svg viewBox="0 0 160 80" width="100%" height="100%" style="overflow: visible;"><g transform="rotate(-3, 80, 40)"><rect x="5" y="5" width="150" height="70" rx="6" fill="none" stroke="#15803d" stroke-width="3" /><text x="80" y="32" font-family="Impact, Arial Black, sans-serif" font-size="14" font-weight="900" fill="#15803d" text-anchor="middle" letter-spacing="0.5">CERTIFIÉ CONFORME</text><text x="80" y="48" font-family="Inter, sans-serif" font-size="8.5" font-weight="extrabold" fill="#15803d" text-anchor="middle">ADMINISTRATION FINANCIÈRE</text><text x="80" y="64" font-family="Inter, sans-serif" font-size="8" font-weight="medium" fill="#15803d" text-anchor="middle">Le: ___/___/20__ Visa: _____</text></g></svg>`
  },
  {
    name: "Tampon SIGNÉ",
    type: "stamp-signed",
    svg: `<svg viewBox="0 0 160 80" width="100%" height="100%" style="overflow: visible;"><g transform="rotate(3, 80, 40)"><rect x="5" y="5" width="150" height="70" rx="8" fill="none" stroke="#312e81" stroke-width="3.5" /><path d="M25,50 Q45,25 70,45 T115,35 T140,40" fill="none" stroke="#4338ca" stroke-width="2" stroke-linecap="round" opacity="0.3" /><text x="80" y="32" font-family="Impact, Arial Black, sans-serif" font-size="20" font-weight="900" fill="#312e81" text-anchor="middle" letter-spacing="2">SIGNÉ</text><text x="80" y="60" font-family="Inter, sans-serif" font-size="9" font-weight="bold" fill="#312e81" text-anchor="middle">ÉLECTRONIQUEMENT</text></g></svg>`
  },
  {
    name: "Tampon EMBARGO",
    type: "stamp-embargo",
    svg: `<svg viewBox="0 0 160 80" width="100%" height="100%" style="overflow: visible;"><g transform="rotate(-6, 80, 40)"><rect x="5" y="5" width="150" height="70" rx="4" fill="none" stroke="#ea580c" stroke-width="4" /><text x="80" y="35" font-family="Impact, Arial Black, sans-serif" font-size="20" font-weight="900" fill="#ea580c" text-anchor="middle" letter-spacing="1.5">SOUS EMBARGO</text><text x="80" y="52" font-family="Inter, sans-serif" font-size="9" font-weight="extrabold" fill="#ea580c" text-anchor="middle">DIFFUSION RECOUPÉE</text><text x="80" y="65" font-family="Inter, sans-serif" font-size="8" font-weight="bold" fill="#ea580c" text-anchor="middle">JUSQU'À NOUVEL ORDRE</text></g></svg>`
  },
  {
    name: "Tampon VÉRIFIÉ",
    type: "stamp-verified",
    svg: `<svg viewBox="0 0 160 80" width="100%" height="100%" style="overflow: visible;"><g transform="rotate(-2, 80, 40)"><rect x="5" y="5" width="150" height="70" rx="10" fill="none" stroke="#0891b2" stroke-width="3.5" /><line x1="12" y1="42" x2="50" y2="42" stroke="#0891b2" stroke-width="1.5" stroke-dasharray="3,3" /><line x1="110" y1="42" x2="148" y2="42" stroke="#0891b2" stroke-width="1.5" stroke-dasharray="3,3" /><text x="80" y="34" font-family="Impact, Arial Black, sans-serif" font-size="22" font-weight="900" fill="#0891b2" text-anchor="middle" letter-spacing="2">VÉRIFIÉ</text><text x="80" y="60" font-family="Inter, sans-serif" font-size="9" font-weight="extrabold" fill="#0891b2" text-anchor="middle">SANS ERREUR - OK</text></g></svg>`
  },
  {
    name: "Tampon USAGE INTERNE",
    type: "stamp-internal",
    svg: `<svg viewBox="0 0 160 80" width="100%" height="100%" style="overflow: visible;"><g transform="rotate(4, 80, 40)"><rect x="5" y="5" width="150" height="70" rx="0" fill="none" stroke="#991b1b" stroke-width="3" /><line x1="5" y1="12" x2="155" y2="12" stroke="#991b1b" stroke-width="1.5" /><line x1="5" y1="68" x2="155" y2="68" stroke="#991b1b" stroke-width="1.5" /><text x="80" y="34" font-family="Impact, Arial Black, sans-serif" font-size="18" font-weight="900" fill="#991b1b" text-anchor="middle" letter-spacing="1">USAGE INTERNE</text><text x="80" y="52" font-family="Impact, Arial Black, sans-serif" font-size="14" font-weight="900" fill="#991b1b" text-anchor="middle" letter-spacing="1">UNIQUEMENT</text><text x="80" y="64" font-family="Inter, sans-serif" font-size="7" font-weight="extrabold" fill="#991b1b" text-anchor="middle">STRICTEMENT CONFIDENTIEL</text></g></svg>`
  },
  {
    name: "Tampon LIVRÉ",
    type: "stamp-delivered",
    svg: `<svg viewBox="0 0 160 80" width="100%" height="100%" style="overflow: visible;"><g transform="rotate(-5, 80, 40)"><rect x="5" y="5" width="150" height="70" rx="10" fill="none" stroke="#16a34a" stroke-width="4" /><text x="80" y="38" font-family="Impact, Arial Black, sans-serif" font-size="28" font-weight="900" fill="#16a34a" text-anchor="middle" letter-spacing="2">LIVRÉ</text><text x="80" y="58" font-family="Inter, sans-serif" font-size="10" font-weight="bold" fill="#16a34a" text-anchor="middle">EN MAIN PROPRE</text></g></svg>`
  },
  {
    name: "Badge QUALITÉ SUPÉRIEURE",
    type: "badge-premium",
    svg: `<svg viewBox="0 0 120 120" width="100%" height="100%" style="overflow: visible;"><g><path d="M45,80 L30,115 L60,102 L90,115 L75,80" fill="#bf953f" opacity="0.9" /><circle cx="60" cy="60" r="42" fill="none" stroke="#bf953f" stroke-width="3" /><circle cx="60" cy="60" r="36" fill="#1e293b" stroke="#bf953f" stroke-width="1.5" /><path d="M60,32 L63,41 L72,41 L65,47 L68,56 L60,50 L52,56 L55,47 L48,41 L57,41 Z" fill="#bf953f" /><text x="60" y="70" font-family="Inter, sans-serif" font-size="8" font-weight="900" fill="#ffffff" text-anchor="middle" letter-spacing="1">QUALITÉ</text><text x="60" y="80" font-family="Inter, sans-serif" font-size="7" font-weight="extrabold" fill="#bf953f" text-anchor="middle">GARANTIE</text></g></svg>`
  },
  {
    name: "Badge SÉCURISÉ PRO",
    type: "badge-secure",
    svg: `<svg viewBox="0 0 120 120" width="100%" height="100%" style="overflow: visible;"><g><path d="M60,15 C80,15 90,25 90,45 C90,75 60,100 60,100 C60,100 30,75 30,45 C30,25 40,15 60,15 Z" fill="#1e293b" stroke="#0ea5e9" stroke-width="3.5" /><path d="M60,35 L72,47 L65,54 L60,49 L50,59 L45,54 Z" fill="#0ea5e9" /><text x="60" y="74" font-family="Inter, sans-serif" font-size="8" font-weight="900" fill="#ffffff" text-anchor="middle" letter-spacing="1">SÉCURISÉ</text><text x="60" y="83" font-family="Inter, sans-serif" font-size="6.5" font-weight="extrabold" fill="#0ea5e9" text-anchor="middle">CONFORME</text></g></svg>`
  },
  {
    name: "Tampon CE Homologué",
    type: "stamp-circular-ce",
    svg: `<svg viewBox="0 0 140 140" width="100%" height="100%" style="overflow: visible;"><defs><path id="tp-ce-top" d="M 26,70 A 44,44 0 0,1 114,70" fill="none" /><path id="tp-ce-bottom" d="M 20,70 A 50,50 0 0,0 120,70" fill="none" /></defs><circle cx="70" cy="70" r="64" fill="none" stroke="#2563eb" stroke-width="3" /><circle cx="70" cy="70" r="56" fill="none" stroke="#2563eb" stroke-width="1" stroke-dasharray="3,3" /><circle cx="70" cy="70" r="37" fill="none" stroke="#2563eb" stroke-width="1.5" /><text font-family="Montserrat, Inter, sans-serif" font-size="7" font-weight="900" fill="#2563eb"><textPath href="#tp-ce-top" startOffset="50%" text-anchor="middle">CONTRÔLE QUALITÉ CE</textPath></text><text font-family="Montserrat, Inter, sans-serif" font-size="7" font-weight="900" fill="#2563eb"><textPath href="#tp-ce-bottom" startOffset="50%" text-anchor="middle">★ HOMOLOGUÉ ET CERTIFIÉ ★</textPath></text><text x="61" y="77" font-family="Impact, Arial Black, sans-serif" font-size="22" font-weight="bold" fill="#2563eb" text-anchor="middle">C</text><text x="79" y="77" font-family="Impact, Arial Black, sans-serif" font-size="22" font-weight="bold" fill="#2563eb" text-anchor="middle">E</text></svg>`
  },
  {
    name: "Tampon Office Notarial",
    type: "stamp-circular-notaire",
    svg: `<svg viewBox="0 0 140 140" width="100%" height="100%" style="overflow: visible;"><defs><path id="tp-not-top" d="M 26,70 A 44,44 0 0,1 114,70" fill="none" /><path id="tp-not-bottom" d="M 20,70 A 50,50 0 0,0 120,70" fill="none" /></defs><circle cx="70" cy="70" r="64" fill="none" stroke="#7f1d1d" stroke-width="3" /><circle cx="70" cy="70" r="56" fill="none" stroke="#7f1d1d" stroke-width="1" /><circle cx="70" cy="70" r="37" fill="none" stroke="#7f1d1d" stroke-width="1.5" /><text font-family="Montserrat, Inter, sans-serif" font-size="7" font-weight="900" fill="#7f1d1d"><textPath href="#tp-not-top" startOffset="50%" text-anchor="middle">OFFICE NOTARIAL DE PARIS</textPath></text><text font-family="Montserrat, Inter, sans-serif" font-size="6.5" font-weight="900" fill="#7f1d1d"><textPath href="#tp-not-bottom" startOffset="50%" text-anchor="middle">★ ACTE AUTHENTIQUE ET SCELLÉ ★</textPath></text><g transform="translate(58, 52)"><path d="M12,2 L12,22 M2,6 L22,6 M2,10 Q12,18 22,10" fill="none" stroke="#7f1d1d" stroke-width="1.8" stroke-linecap="round"/><circle cx="5" cy="11" r="2" fill="#7f1d1d"/><circle cx="19" cy="11" r="2" fill="#7f1d1d"/></g><text x="70" y="86" font-family="Montserrat, Inter, sans-serif" font-size="9" font-weight="900" fill="#7f1d1d" text-anchor="middle">SCELLÉ</text></svg>`
  },
  {
    name: "Tampon Ordre Médical",
    type: "stamp-circular-medical",
    svg: `<svg viewBox="0 0 140 140" width="100%" height="100%" style="overflow: visible;"><defs><path id="tp-med-top" d="M 26,70 A 44,44 0 0,1 114,70" fill="none" /><path id="tp-med-bottom" d="M 20,70 A 50,50 0 0,0 120,70" fill="none" /></defs><circle cx="70" cy="70" r="64" fill="none" stroke="#0891b2" stroke-width="3" /><circle cx="70" cy="70" r="56" fill="none" stroke="#0891b2" stroke-width="1" stroke-dasharray="2,2" /><circle cx="70" cy="70" r="37" fill="none" stroke="#0891b2" stroke-width="1.5" /><text font-family="Montserrat, Inter, sans-serif" font-size="7.5" font-weight="900" fill="#0891b2"><textPath href="#tp-med-top" startOffset="50%" text-anchor="middle">CONSEIL DE L'ORDRE MÉDICAL</textPath></text><text font-family="Montserrat, Inter, sans-serif" font-size="7.5" font-weight="900" fill="#0891b2"><textPath href="#tp-med-bottom" startOffset="50%" text-anchor="middle">★ USAGE ET ACCORD CLINIQUE ★</textPath></text><path d="M 70,42 L 70,88 M 70,42 Q 80,48 70,55 Q 60,62 70,69 Q 80,76 70,83" fill="none" stroke="#0891b2" stroke-width="2.5" stroke-linecap="round" opacity="0.4" /><circle cx="70" cy="39" r="3" fill="#0891b2" /><text x="70" y="74" font-family="Montserrat, Inter, sans-serif" font-size="11" font-weight="900" fill="#0891b2" text-anchor="middle">APPROUVÉ</text></svg>`
  },
  {
    name: "Tampon Bureau des Douanes",
    type: "stamp-customs",
    svg: `<svg viewBox="0 0 160 80" width="100%" height="100%" style="overflow: visible;"><g transform="rotate(-3, 80, 40)"><rect x="5" y="5" width="150" height="70" rx="4" fill="none" stroke="#0f172a" stroke-width="3" /><path d="M 12,25 L 148,25 M 12,55 L 148,55" stroke="#0f172a" stroke-width="1.5" /><text x="80" y="19" font-family="Montserrat, Inter, sans-serif" font-size="9" font-weight="900" fill="#0f172a" text-anchor="middle">DIRECTION DES DOUANES</text><text x="80" y="44" font-family="Impact, Arial Black, sans-serif" font-size="16" font-weight="900" fill="#0f172a" text-anchor="middle" letter-spacing="1">IMPORTATION AUTORISÉE</text><text x="80" y="68" font-family="Montserrat, Inter, sans-serif" font-size="7.5" font-weight="800" fill="#0f172a" text-anchor="middle">SANS TAXE DOUANIÈRE - OK</text></g></svg>`
  },
  {
    name: "Tampon Reçu & Facturé",
    type: "stamp-invoice-grid",
    svg: `<svg viewBox="0 0 160 100" width="100%" height="100%" style="overflow: visible;"><g transform="rotate(2, 80, 50)"><rect x="5" y="5" width="150" height="90" rx="3" fill="none" stroke="#2563eb" stroke-width="3" /><line x1="5" y1="28" x2="155" y2="28" stroke="#2563eb" stroke-width="1.5" /><line x1="5" y1="58" x2="155" y2="58" stroke="#2563eb" stroke-width="1.5" /><line x1="80" y1="28" x2="80" y2="95" stroke="#2563eb" stroke-width="1.5" /><text x="80" y="20" font-family="Impact, Arial Black, sans-serif" font-size="13" font-weight="900" fill="#2563eb" text-anchor="middle" letter-spacing="2">FACTURATION REÇUE</text><text x="42" y="42" font-family="Inter, sans-serif" font-size="7.5" font-weight="extrabold" fill="#2563eb" text-anchor="middle">LE : __/__/20__</text><text x="117" y="42" font-family="Inter, sans-serif" font-size="7.5" font-weight="extrabold" fill="#2563eb" text-anchor="middle">PAR : _________</text><text x="42" y="72" font-family="Inter, sans-serif" font-size="7.5" font-weight="extrabold" fill="#2563eb" text-anchor="middle">COMPT. N° : _____</text><text x="117" y="72" font-family="Inter, sans-serif" font-size="7.5" font-weight="extrabold" fill="#2563eb" text-anchor="middle">VISA CLIENT : ___</text><text x="80" y="90" font-family="Inter, sans-serif" font-size="6.5" font-weight="bold" fill="#2563eb" text-anchor="middle">DOCUMENT COMPTABILISÉ</text></g></svg>`
  },
  {
    name: "Badge Éco-Responsable",
    type: "badge-eco-friendly",
    svg: `<svg viewBox="0 0 120 120" width="100%" height="100%" style="overflow: visible;"><g><path d="M60,10 C85,10 100,25 100,50 C100,85 60,110 60,110 C60,110 20,85 20,50 C20,25 35,10 60,10 Z" fill="#15803d" stroke="#16a34a" stroke-width="3" /><path d="M60,25 Q75,40 60,70 Q45,40 60,25" fill="#f0fdf4" stroke="#16a34a" stroke-width="1.5" /><line x1="60" y1="25" x2="60" y2="70" stroke="#16a34a" stroke-width="1.5" /><text x="60" y="82" font-family="Montserrat, Inter, sans-serif" font-size="7.5" font-weight="900" fill="#ffffff" text-anchor="middle">ÉCO-RESPONSABLE</text><text x="60" y="94" font-family="Montserrat, Inter, sans-serif" font-size="7" font-weight="bold" fill="#bbf7d0" text-anchor="middle">100% BIODÉGRADABLE</text></g></svg>`
  },
  {
    name: "Tampon Certifié Conforme Original",
    type: "stamp-conforme-detail",
    svg: `<svg viewBox="0 0 160 80" width="100%" height="100%" style="overflow: visible;"><g transform="rotate(-1, 80, 40)"><rect x="5" y="5" width="150" height="70" rx="2" fill="none" stroke="#166534" stroke-width="3" /><text x="80" y="22" font-family="Impact, Arial Black, sans-serif" font-size="13" font-weight="900" fill="#166534" text-anchor="middle" letter-spacing="1">CERTIFIÉ CONFORME À L'ORIGINAL</text><text x="80" y="38" font-family="Inter, sans-serif" font-size="8" font-weight="bold" fill="#166534" text-anchor="middle">Fait à : ______________________</text><text x="80" y="52" font-family="Inter, sans-serif" font-size="8" font-weight="bold" fill="#166534" text-anchor="middle">Le : __/__/20__  Signature : _____</text><text x="80" y="67" font-family="Inter, sans-serif" font-size="7" font-weight="extrabold" fill="#166534" text-anchor="middle">ADMINISTRATION GENERALE</text></g></svg>`
  },
  {
    name: "Tampon Sceau de l'État",
    type: "stamp-circular-state",
    svg: `<svg viewBox="0 0 140 140" width="100%" height="100%" style="overflow: visible;"><defs><path id="tp-state-top" d="M 26,70 A 44,44 0 0,1 114,70" fill="none" /><path id="tp-state-bottom" d="M 20,70 A 50,50 0 0,0 120,70" fill="none" /></defs><circle cx="70" cy="70" r="64" fill="none" stroke="#991b1b" stroke-width="4" /><circle cx="70" cy="70" r="54" fill="none" stroke="#991b1b" stroke-width="1.5" /><circle cx="70" cy="70" r="37" fill="none" stroke="#991b1b" stroke-width="1" stroke-dasharray="3,1" /><text font-family="Montserrat, Inter, sans-serif" font-size="8" font-weight="900" fill="#991b1b"><textPath href="#tp-state-top" startOffset="50%" text-anchor="middle">RÉPUBLIQUE FRANÇAISE</textPath></text><text font-family="Montserrat, Inter, sans-serif" font-size="7" font-weight="900" fill="#991b1b"><textPath href="#tp-state-bottom" startOffset="50%" text-anchor="middle">★ MINISTÈRE DE LA JUSTICE ★</textPath></text><g transform="translate(56, 52)"><path d="M14,4 L14,24 M4,9 L24,9 M4,13 Q14,21 24,13" fill="none" stroke="#991b1b" stroke-width="2.2" stroke-linecap="round"/><circle cx="7" cy="14" r="2" fill="#991b1b"/><circle cx="21" cy="14" r="2" fill="#991b1b"/><circle cx="14" cy="2" r="2.5" fill="#991b1b"/></g><text x="70" y="86" font-family="Montserrat, Inter, sans-serif" font-size="8" font-weight="bold" fill="#991b1b" text-anchor="middle">SCELLÉ</text></svg>`
  },
  {
    name: "Tampon Contrôle ISO 9001",
    type: "stamp-iso-quality",
    svg: `<svg viewBox="0 0 160 80" width="100%" height="100%" style="overflow: visible;"><g transform="rotate(-2, 80, 40)"><rect x="5" y="5" width="150" height="70" rx="8" fill="none" stroke="#0d9488" stroke-width="3" /><rect x="10" y="10" width="140" height="60" rx="4" fill="none" stroke="#0d9488" stroke-width="1" stroke-dasharray="4,2" /><text x="80" y="26" font-family="Impact, Arial Black, sans-serif" font-size="15" font-weight="900" fill="#0d9488" text-anchor="middle" letter-spacing="1">CONFORME ISO 9001</text><text x="80" y="44" font-family="Inter, sans-serif" font-size="8" font-weight="extrabold" fill="#0d9488" text-anchor="middle">LOT REÇU N° : _______________</text><text x="80" y="56" font-family="Inter, sans-serif" font-size="8" font-weight="extrabold" fill="#0d9488" text-anchor="middle">INSPECTÉ PAR : ____________</text><text x="80" y="66" font-family="Inter, sans-serif" font-size="6" font-weight="bold" fill="#0d9488" text-anchor="middle">DÉPARTEMENT QUALITÉ SÉCURITÉ</text></g></svg>`
  },
  {
    name: "Tampon Accès Restreint",
    type: "stamp-restricted-access",
    svg: `<svg viewBox="0 0 160 80" width="100%" height="100%" style="overflow: visible;"><g transform="rotate(-6, 80, 40)"><rect x="5" y="5" width="150" height="70" rx="4" fill="none" stroke="#ea580c" stroke-width="4.5" /><path d="M 5,5 L 20,5 L 5,20 Z M 155,75 L 140,75 L 155,60 Z M 155,5 L 140,5 L 155,20 Z M 5,75 L 20,75 L 5,60 Z" fill="#ea580c" /><text x="80" y="32" font-family="Impact, Arial Black, sans-serif" font-size="18" font-weight="900" fill="#ea580c" text-anchor="middle" letter-spacing="1">ACCÈS RESTREINT</text><text x="80" y="49" font-family="Impact, Arial Black, sans-serif" font-size="13" font-weight="900" fill="#ea580c" text-anchor="middle" letter-spacing="1.5">SÉCURITÉ NIVEAU 3</text><text x="80" y="64" font-family="Inter, sans-serif" font-size="8" font-weight="extrabold" fill="#ea580c" text-anchor="middle">HABILITATION REQUISE</text></g></svg>`
  }
];
