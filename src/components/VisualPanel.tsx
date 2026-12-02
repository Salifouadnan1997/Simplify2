import { GENERATED_VISUAL_TEMPLATES } from "../lib/visualTemplatesData";
import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { 
  Image as ImageIcon, 
  Layout, 
  Palette, 
  Maximize, 
  Smartphone, 
  Monitor, 
  Upload, 
  Trash2, 
  CreditCard, 
  Sparkles, 
  Download, 
  FileDown, 
  Layers, 
  PlusCircle, 
  Tv, 
  Megaphone,
  CheckCircle2
} from 'lucide-react';
import { SmartDocument, DocumentStyleSettings, DocumentElement } from '../types';
import { compressAnyImportedAssetInBackground } from '../utils/documentCompressionEngine';

interface VisualPanelProps {
  document: SmartDocument;
  onUpdateStyle: (style: DocumentStyleSettings) => void;
  onUpdateDocument?: (doc: SmartDocument) => void;
  onExport?: (format: string) => void;
}

export const VISUAL_FORMATS = [
  { id: 'business-card', name: 'Carte de Visite Pro', width: 1050, height: 600, icon: CreditCard, badge: 'Recommandé' },
  { id: 'business-card-vertical', name: 'Carte de Visite Verticale', width: 600, height: 1050, icon: CreditCard },
  { id: 'web-banner', name: 'Bannière Web / Blog', width: 1200, height: 500, icon: Monitor, badge: 'Populaire' },
  { id: 'linkedin-banner', name: 'Bannière LinkedIn', width: 1584, height: 396, icon: Monitor },
  { id: 'youtube-banner', name: 'Bannière YouTube', width: 2560, height: 1440, icon: Tv },
  { id: 'promo-banner', name: 'Bannière Promo / Soldes', width: 1200, height: 630, icon: Megaphone },
  { id: 'instagram-post', name: 'Post Carré (Insta/FB)', width: 1080, height: 1080, icon: Smartphone },
  { id: 'instagram-story', name: 'Story / TikTok / Reel', width: 1080, height: 1920, icon: Smartphone },
  { id: 'flyer-a5', name: 'Affiche / Flyer Événement', width: 800, height: 1200, icon: Layout },
  { id: 'custom', name: 'Format Personnalisé', width: null, height: null, icon: Maximize },
];

export default function VisualPanel({ document: doc, onUpdateStyle, onUpdateDocument, onExport }: VisualPanelProps) {
  const { t } = useTranslation();
  const settings = doc.styleSettings;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [activeTab, setActiveTab] = useState<'format' | 'templates' | 'background' | 'export'>('format');
  const [templateAppliedNotice, setTemplateAppliedNotice] = useState<string | null>(null);

  const handleFormatChange = (formatId: string) => {
    const format = VISUAL_FORMATS.find(f => f.id === formatId);
    if (!format) return;
    
    if (format.id === 'custom') {
      onUpdateStyle({
        ...settings,
        visualFormat: 'custom'
      });
    } else {
      onUpdateStyle({
        ...settings,
        visualFormat: format.id,
        visualWidth: format.width!,
        visualHeight: format.height!
      });
    }
  };

  const handleWidthChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const width = Math.max(100, Math.min(5000, parseInt(e.target.value) || 1080));
    onUpdateStyle({
      ...settings,
      visualWidth: width,
      visualFormat: 'custom'
    });
  };

  const handleHeightChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const height = Math.max(100, Math.min(5000, parseInt(e.target.value) || 1080));
    onUpdateStyle({
      ...settings,
      visualHeight: height,
      visualFormat: 'custom'
    });
  };

  const handleColorChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    onUpdateStyle({
      ...settings,
      visualBackgroundColor: e.target.value
    });
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawFile = e.target.files?.[0];
    if (!rawFile) return;

    const compressed = await compressAnyImportedAssetInBackground(rawFile, 'visual_panel').catch(() => null);
    const file = compressed?.processedFile || rawFile;

    const reader = new FileReader();
    reader.onload = (event) => {
      onUpdateStyle({
        ...settings,
        visualBackgroundImage: event.target?.result as string
      });
    };
    reader.readAsDataURL(file);
    
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleRemoveImage = () => {
    onUpdateStyle({
      ...settings,
      visualBackgroundImage: undefined
    });
  };

  // --- Insertion de Modèles Pré-conçus Personnalisables (Carte de visite, Bannières, etc.) ---
  const applyPresetTemplate = (templateType: 'business-card-modern' | 'business-card-luxe' | 'web-banner-promo' | 'linkedin-expert' | 'flyer-event' | string) => {
    if (!onUpdateDocument) return;

    let targetWidth = settings.visualWidth || 1080;
    let targetHeight = settings.visualHeight || 600;
    let bgColor = "#ffffff";
    let newElements: DocumentElement[] = [];

    
    const generatedMatch = GENERATED_VISUAL_TEMPLATES.find(t => t.id === templateType);
    if (generatedMatch) {
      targetWidth = generatedMatch.width;
      targetHeight = generatedMatch.height;
      bgColor = generatedMatch.bgColor;
      newElements = generatedMatch.elements.map(el => ({
        ...el,
        id: el.id.replace('el_', `el_${Date.now()}_`)
      })) as any;
    } else if (templateType === 'business-card-modern') {
      targetWidth = 1050;
      targetHeight = 600;
      bgColor = "#ffffff";
      newElements = [
        // Bandeau latéral décoratif bleu
        {
          id: `el_${Date.now()}_side`,
          type: 'shape',
          content: '<svg viewBox="0 0 100 100" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg"><rect width="100" height="100" fill="#2563eb" rx="0"/></svg>',
          pageIndex: 0,
          x: 0,
          y: 0,
          width: 320,
          height: 600,
          zIndex: 1,
          rotation: 0
        },
        // Monogramme / Logo dans la bande latérale
        {
          id: `el_${Date.now()}_logo`,
          type: 'shape',
          content: '<svg viewBox="0 0 100 100" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg"><circle cx="50" cy="50" r="45" fill="#ffffff" /><text x="50" y="62" font-size="40" font-family="Inter" font-weight="900" fill="#2563eb" text-anchor="middle">AC</text></svg>',
          pageIndex: 0,
          x: 5,
          y: 20,
          width: 140,
          height: 140,
          zIndex: 5,
          rotation: 0
        },
        // Nom de l'entreprise sous le logo
        {
          id: `el_${Date.now()}_company`,
          type: 'text',
          content: 'ATELIER CRÉATIF\nSTUDIO DESIGN',
          fontFamily: 'Montserrat',
          fontSize: 16,
          fontWeight: 'bold',
          color: '#ffffff',
          textAlign: 'center',
          pageIndex: 0,
          x: 2,
          y: 50,
          width: 280,
          height: 80,
          zIndex: 6,
          rotation: 0
        },
        // Nom de la personne
        {
          id: `el_${Date.now()}_name`,
          type: 'text',
          content: 'Alexandre Dupont',
          fontFamily: 'Space Grotesk',
          fontSize: 34,
          fontWeight: 'bold',
          color: '#0f172a',
          pageIndex: 0,
          x: 36,
          y: 16,
          width: 580,
          height: 55,
          zIndex: 5,
          rotation: 0
        },
        // Titre du poste
        {
          id: `el_${Date.now()}_job`,
          type: 'text',
          content: 'DIRECTEUR ARTISTIQUE & DESIGNER UI/UX',
          fontFamily: 'Inter',
          fontSize: 13,
          fontWeight: 'bold',
          color: '#2563eb',
          letterSpacing: 2,
          pageIndex: 0,
          x: 36,
          y: 27,
          width: 580,
          height: 35,
          zIndex: 5,
          rotation: 0
        },
        // Séparateur fin
        {
          id: `el_${Date.now()}_sep`,
          type: 'shape',
          content: '<svg viewBox="0 0 100 10" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg"><rect width="100" height="4" fill="#e2e8f0" rx="2"/></svg>',
          pageIndex: 0,
          x: 36,
          y: 36,
          width: 450,
          height: 8,
          zIndex: 5,
          rotation: 0
        },
        // Coordonnées : Téléphone
        {
          id: `el_${Date.now()}_tel`,
          type: 'text',
          content: '📞  +33 (0)6 12 34 56 78',
          fontFamily: 'Inter',
          fontSize: 15,
          fontWeight: '500',
          color: '#334155',
          pageIndex: 0,
          x: 36,
          y: 45,
          width: 450,
          height: 35,
          zIndex: 5,
          rotation: 0
        },
        // Coordonnées : Email
        {
          id: `el_${Date.now()}_mail`,
          type: 'text',
          content: '✉️  contact@ateliercreatif.fr',
          fontFamily: 'Inter',
          fontSize: 15,
          fontWeight: '500',
          color: '#334155',
          pageIndex: 0,
          x: 36,
          y: 54,
          width: 450,
          height: 35,
          zIndex: 5,
          rotation: 0
        },
        // Coordonnées : Web
        {
          id: `el_${Date.now()}_web`,
          type: 'text',
          content: '🌐  www.ateliercreatif.fr',
          fontFamily: 'Inter',
          fontSize: 15,
          fontWeight: '500',
          color: '#334155',
          pageIndex: 0,
          x: 36,
          y: 63,
          width: 450,
          height: 35,
          zIndex: 5,
          rotation: 0
        },
        // Coordonnées : Adresse
        {
          id: `el_${Date.now()}_addr`,
          type: 'text',
          content: '📍  14 rue de la République, 75001 Paris',
          fontFamily: 'Inter',
          fontSize: 15,
          fontWeight: '500',
          color: '#334155',
          pageIndex: 0,
          x: 36,
          y: 72,
          width: 550,
          height: 35,
          zIndex: 5,
          rotation: 0
        },
        // Badge QR Code décoratif
        {
          id: `el_${Date.now()}_qr`,
          type: 'shape',
          content: '<svg viewBox="0 0 100 100" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg"><rect width="100" height="100" fill="#f8fafc" stroke="#cbd5e1" stroke-width="3" rx="10"/><rect x="15" y="15" width="30" height="30" fill="#0f172a"/><rect x="55" y="15" width="30" height="30" fill="#0f172a"/><rect x="15" y="55" width="30" height="30" fill="#0f172a"/><rect x="55" y="55" width="15" height="15" fill="#2563eb"/><rect x="70" y="70" width="15" height="15" fill="#0f172a"/></svg>',
          pageIndex: 0,
          x: 82,
          y: 50,
          width: 120,
          height: 120,
          zIndex: 5,
          rotation: 0
        }
      ];
    } else if (templateType === 'business-card-luxe') {
      targetWidth = 1050;
      targetHeight = 600;
      bgColor = "#0f172a"; // Fond Noir Sombre Élégant
      newElements = [
        // Cadre doré d'ornement
        {
          id: `el_${Date.now()}_border`,
          type: 'shape',
          content: '<svg viewBox="0 0 1000 550" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg"><rect x="10" y="10" width="980" height="530" fill="none" stroke="#d4af37" stroke-width="2" rx="12"/><rect x="20" y="20" width="960" height="510" fill="none" stroke="#d4af37" stroke-width="1" stroke-dasharray="8,6" rx="8"/></svg>',
          pageIndex: 0,
          x: 2,
          y: 3,
          width: 1000,
          height: 550,
          zIndex: 1,
          rotation: 0
        },
        // Titre Prestige
        {
          id: `el_${Date.now()}_luxename`,
          type: 'text',
          content: 'VICTORIA DE MONTMIRAIL',
          fontFamily: 'Cinzel',
          fontSize: 32,
          fontWeight: 'bold',
          color: '#fef08a',
          textAlign: 'center',
          letterSpacing: 4,
          pageIndex: 0,
          x: 10,
          y: 22,
          width: 840,
          height: 50,
          zIndex: 5,
          rotation: 0
        },
        // Sous-titre
        {
          id: `el_${Date.now()}_luxejob`,
          type: 'text',
          content: 'IMMOBILIER DE PRESTIGE & GESTION DE PATRIMOINE',
          fontFamily: 'Montserrat',
          fontSize: 12,
          fontWeight: '600',
          color: '#e2e8f0',
          textAlign: 'center',
          letterSpacing: 3,
          pageIndex: 0,
          x: 10,
          y: 33,
          width: 840,
          height: 35,
          zIndex: 5,
          rotation: 0
        },
        // Ligne de séparation or
        {
          id: `el_${Date.now()}_luxesep`,
          type: 'shape',
          content: '<svg viewBox="0 0 400 10" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg"><line x1="0" y1="5" x2="400" y2="5" stroke="#d4af37" stroke-width="2"/></svg>',
          pageIndex: 0,
          x: 30,
          y: 44,
          width: 420,
          height: 10,
          zIndex: 5,
          rotation: 0
        },
        // Contact
        {
          id: `el_${Date.now()}_luxetel`,
          type: 'text',
          content: '+33 (0)1 42 68 00 00  •  victoria@prestige-paris.com\n8 Place Vendôme, 75001 Paris  •  www.prestige-paris.com',
          fontFamily: 'Lora',
          fontSize: 14,
          fontWeight: 'normal',
          color: '#cbd5e1',
          textAlign: 'center',
          lineHeight: 1.8,
          pageIndex: 0,
          x: 10,
          y: 56,
          width: 840,
          height: 70,
          zIndex: 5,
          rotation: 0
        }
      ];
    } else if (templateType === 'web-banner-promo') {
      targetWidth = 1200;
      targetHeight = 500;
      bgColor = "#1e1b4b"; // Indigo profond
      newElements = [
        // Fond abstrait moderne
        {
          id: `el_${Date.now()}_bg`,
          type: 'shape',
          content: '<svg viewBox="0 0 1200 500" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="grad1" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" style="stop-color:#4f46e5;stop-opacity:0.8" /><stop offset="100%" style="stop-color:#ec4899;stop-opacity:0.9" /></linearGradient></defs><rect width="1200" height="500" fill="#1e1b4b"/><circle cx="1000" cy="250" r="320" fill="url(#grad1)" opacity="0.6"/><circle cx="1150" cy="100" r="180" fill="#f59e0b" opacity="0.4"/></svg>',
          pageIndex: 0,
          x: 0,
          y: 0,
          width: 1200,
          height: 500,
          zIndex: 1,
          rotation: 0
        },
        // Tag / Badge Soldes
        {
          id: `el_${Date.now()}_tag`,
          type: 'shape',
          content: '<svg viewBox="0 0 200 60" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg"><rect width="200" height="60" rx="30" fill="#f59e0b"/><text x="100" y="38" font-family="Montserrat" font-size="20" font-weight="900" fill="#ffffff" text-anchor="middle">🔥 OFFRE SPÉCIALE</text></svg>',
          pageIndex: 0,
          x: 6,
          y: 12,
          width: 220,
          height: 60,
          zIndex: 5,
          rotation: 0
        },
        // Grand Titre d'accroche
        {
          id: `el_${Date.now()}_title`,
          type: 'text',
          content: 'BOOSTEZ VOTRE ACTIVITÉ EN LIGNE',
          fontFamily: 'Space Grotesk',
          fontSize: 44,
          fontWeight: 'bold',
          color: '#ffffff',
          pageIndex: 0,
          x: 6,
          y: 30,
          width: 780,
          height: 120,
          zIndex: 5,
          rotation: 0
        },
        // Sous-titre descriptif
        {
          id: `el_${Date.now()}_desc`,
          type: 'text',
          content: 'Découvrez notre suite d\'outils digitaux tout-en-un pour créer, convertir et fidéliser vos clients.',
          fontFamily: 'Inter',
          fontSize: 18,
          fontWeight: 'normal',
          color: '#cbd5e1',
          pageIndex: 0,
          x: 6,
          y: 56,
          width: 700,
          height: 60,
          zIndex: 5,
          rotation: 0
        },
        // Bouton Call To Action
        {
          id: `el_${Date.now()}_cta`,
          type: 'shape',
          content: '<svg viewBox="0 0 260 70" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg"><rect width="260" height="70" rx="35" fill="#22c55e"/><text x="130" y="44" font-family="Montserrat" font-size="22" font-weight="bold" fill="#ffffff" text-anchor="middle">Commencer Gratuitement →</text></svg>',
          pageIndex: 0,
          x: 6,
          y: 72,
          width: 320,
          height: 80,
          zIndex: 6,
          rotation: 0
        },
        // Badge Réduction
        {
          id: `el_${Date.now()}_discount`,
          type: 'shape',
          content: '<svg viewBox="0 0 160 160" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg"><circle cx="80" cy="80" r="75" fill="#ef4444" stroke="#ffffff" stroke-width="6"/><text x="80" y="75" font-family="Montserrat" font-size="34" font-weight="900" fill="#ffffff" text-anchor="middle">-50%</text><text x="80" y="105" font-family="Inter" font-size="14" font-weight="bold" fill="#ffffff" text-anchor="middle">CE MOIS-CI</text></svg>',
          pageIndex: 0,
          x: 75,
          y: 28,
          width: 200,
          height: 200,
          zIndex: 7,
          rotation: -12
        }
      ];
    } else if (templateType === 'linkedin-expert') {
      targetWidth = 1584;
      targetHeight = 396;
      bgColor = "#0b1329";
      newElements = [
        // Lignes géométriques tech
        {
          id: `el_${Date.now()}_bg`,
          type: 'shape',
          content: '<svg viewBox="0 0 1584 396" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg"><rect width="1584" height="396" fill="#0b1329"/><circle cx="1400" cy="200" r="300" fill="#1d4ed8" opacity="0.4"/><line x1="0" y1="390" x2="1584" y2="390" stroke="#3b82f6" stroke-width="8"/></svg>',
          pageIndex: 0,
          x: 0,
          y: 0,
          width: 1584,
          height: 396,
          zIndex: 1,
          rotation: 0
        },
        {
          id: `el_${Date.now()}_title`,
          type: 'text',
          content: 'EXPERTISE DIGITALE & TRANSFORMATION CLOUD',
          fontFamily: 'Montserrat',
          fontSize: 38,
          fontWeight: 'bold',
          color: '#ffffff',
          letterSpacing: 2,
          pageIndex: 0,
          x: 22,
          y: 18,
          width: 1100,
          height: 60,
          zIndex: 5,
          rotation: 0
        },
        {
          id: `el_${Date.now()}_subtitle`,
          type: 'text',
          content: '🚀 Stratégie  •  ☁️ Architecture Cloud  •  🤖 IA Générative  •  🔒 Cybersécurité',
          fontFamily: 'Space Grotesk',
          fontSize: 20,
          fontWeight: 'bold',
          color: '#60a5fa',
          pageIndex: 0,
          x: 22,
          y: 40,
          width: 1100,
          height: 40,
          zIndex: 5,
          rotation: 0
        },
        {
          id: `el_${Date.now()}_contact`,
          type: 'text',
          content: '✉️ alexandre@consulting-tech.com  |  🌐 www.consulting-tech.com  |  📍 Paris & Remote',
          fontFamily: 'Inter',
          fontSize: 16,
          fontWeight: '500',
          color: '#94a3b8',
          pageIndex: 0,
          x: 22,
          y: 62,
          width: 1100,
          height: 40,
          zIndex: 5,
          rotation: 0
        }
      ];
    } else if (templateType === 'flyer-event') {
      targetWidth = 800;
      targetHeight = 1200;
      bgColor = "#18181b";
      newElements = [
        {
          id: `el_${Date.now()}_header`,
          type: 'shape',
          content: '<svg viewBox="0 0 800 350" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="g2" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" style="stop-color:#f43f5e" /><stop offset="100%" style="stop-color:#8b5cf6" /></linearGradient></defs><rect width="800" height="350" fill="url(#g2)"/></svg>',
          pageIndex: 0,
          x: 0,
          y: 0,
          width: 800,
          height: 350,
          zIndex: 1,
          rotation: 0
        },
        {
          id: `el_${Date.now()}_date`,
          type: 'text',
          content: '25 OCTOBRE 2026',
          fontFamily: 'Montserrat',
          fontSize: 20,
          fontWeight: '900',
          color: '#fef08a',
          textAlign: 'center',
          letterSpacing: 4,
          pageIndex: 0,
          x: 5,
          y: 6,
          width: 720,
          height: 40,
          zIndex: 5,
          rotation: 0
        },
        {
          id: `el_${Date.now()}_event_title`,
          type: 'text',
          content: 'SOMMET DU DESIGN &\nINNOVATION CRÉATIVE',
          fontFamily: 'Space Grotesk',
          fontSize: 40,
          fontWeight: 'bold',
          color: '#ffffff',
          textAlign: 'center',
          pageIndex: 0,
          x: 5,
          y: 12,
          width: 720,
          height: 120,
          zIndex: 5,
          rotation: 0
        },
        {
          id: `el_${Date.now()}_desc`,
          type: 'text',
          content: 'Rejoignez plus de 500 designers, créateurs et entrepreneurs pour une journée d\'ateliers exclusifs, de masterclasses et de networking.',
          fontFamily: 'Inter',
          fontSize: 16,
          fontWeight: 'normal',
          color: '#e4e4e7',
          textAlign: 'center',
          lineHeight: 1.6,
          pageIndex: 0,
          x: 10,
          y: 42,
          width: 640,
          height: 100,
          zIndex: 5,
          rotation: 0
        },
        {
          id: `el_${Date.now()}_location`,
          type: 'text',
          content: '📍 PALAIS DES CONGRÈS, PARIS  •  9H00 - 19H00',
          fontFamily: 'Montserrat',
          fontSize: 16,
          fontWeight: 'bold',
          color: '#fb7185',
          textAlign: 'center',
          pageIndex: 0,
          x: 5,
          y: 60,
          width: 720,
          height: 40,
          zIndex: 5,
          rotation: 0
        },
        {
          id: `el_${Date.now()}_btn`,
          type: 'shape',
          content: '<svg viewBox="0 0 300 70" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg"><rect width="300" height="70" rx="35" fill="#f43f5e"/><text x="150" y="44" font-family="Montserrat" font-size="22" font-weight="900" fill="#ffffff" text-anchor="middle">RÉSERVER MON BILLET</text></svg>',
          pageIndex: 0,
          x: 25,
          y: 75,
          width: 400,
          height: 90,
          zIndex: 6,
          rotation: 0
        }
      ];
    }

    onUpdateDocument({
      ...doc,
      type: 'Visuel',
      styleSettings: {
        ...settings,
        isVisualMode: true,
        visualWidth: targetWidth,
        visualHeight: targetHeight,
        visualBackgroundColor: bgColor,
        visualBackgroundImage: undefined
      },
      elements: newElements
    });

    setTemplateAppliedNotice(t('visualPanel.templateAppliedNotice'));
    setTimeout(() => setTemplateAppliedNotice(null), 4000);
  };

  return (
    <div className="h-full flex flex-col bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 w-full md:w-[340px] lg:w-[380px] shadow-sm select-none">
      {/* Header */}
      <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-900 shrink-0">
        <div className="flex items-center space-x-2 text-slate-800 dark:text-white">
          <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shadow-xs">
            <ImageIcon size={18} />
          </div>
          <div>
            <h2 className="text-xs font-black uppercase tracking-wider text-slate-900 dark:text-white">{t('visualPanel.studioTitle')}</h2>
            <span className="text-[10px] text-slate-500 font-medium">{t('visualPanel.studioSubtitle')}</span>
          </div>
        </div>
      </div>

      {/* Tabs navigation */}
      <div className="flex border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0">
        {[
          { id: 'format', label: t('visualPanel.tabFormat'), icon: Layout },
          { id: 'templates', label: t('visualPanel.tabTemplates'), icon: Sparkles },
          { id: 'background', label: t('visualPanel.tabBackground'), icon: Palette },
          { id: 'export', label: t('visualPanel.tabExport'), icon: Download },
        ].map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as any)}
            className={`flex-1 py-2 text-[11px] font-bold text-center border-b-2 transition-colors cursor-pointer flex items-center justify-center gap-1 ${
              activeTab === tab.id
                ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400 bg-indigo-50/40 dark:bg-indigo-950/20'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 hover:bg-slate-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Notice notification */}
      {templateAppliedNotice && (
        <div className="m-3 p-2.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-semibold flex items-center gap-2 animate-fade-in shadow-xs">
          <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
          <span>{templateAppliedNotice}</span>
        </div>
      )}
      
      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        
        {/* TAB 1: FORMATS & ÉTIREMENT */}
        {activeTab === 'format' && (
          <div className="space-y-4">
            
            {/* Stretch system explanation */}
            {false && <div className="p-3 bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200 rounded-xl text-slate-800 space-y-1.5 shadow-xs">
              <span className="text-[11px] font-extrabold text-blue-900 flex items-center gap-1.5">
                <Maximize size={14} className="text-blue-600" /> Système d'étirement en direct
              </span>
              <p className="text-[10px] text-blue-800 leading-relaxed font-medium">
                Vous pouvez étirer directement le support de création à l'aide des <strong className="text-blue-950">poignées latérales et d'angle</strong> sur les bords du visuel, ou choisir un format standard ci-dessous.
              </p>
            </div>}
            {/* Formats Grid */}
            <div className="space-y-2">
              <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300 flex items-center justify-between">
                <span>{t('visualPanel.presetFormatsLabel')}</span>
                <span className="text-[10px] text-slate-400 font-normal">{t('visualPanel.formatsCount', { count: VISUAL_FORMATS.length })}</span>
              </label>
              <div className="grid grid-cols-2 gap-2">
                {VISUAL_FORMATS.map(format => {
                  const Icon = format.icon;
                  const isSelected = settings.visualFormat === format.id || (!settings.visualFormat && format.id === 'business-card');
                  return (
                    <button
                      key={format.id}
                      onClick={() => handleFormatChange(format.id)}
                      className={`flex flex-col items-start p-2.5 rounded-xl border text-left transition-all cursor-pointer relative group ${
                        isSelected
                          ? 'bg-indigo-50/90 border-indigo-300 text-indigo-900 ring-2 ring-indigo-500/20 shadow-xs'
                          : 'bg-white border-slate-200/90 text-slate-700 hover:border-slate-300 hover:bg-slate-50/60'
                      }`}
                    >
                      <div className="flex items-center justify-between w-full mb-1">
                        <Icon size={16} className={isSelected ? 'text-indigo-600' : 'text-slate-400 group-hover:text-slate-600'} />
                        {format.badge && (
                          <span className="text-[8px] font-extrabold uppercase bg-indigo-600 text-white px-1.5 py-0.2 rounded-full">
                            {t(`visualPanel.badges.${format.id}`, { defaultValue: format.badge })}
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] font-bold line-clamp-1">
                        {t(`visualPanel.formats.${format.id}`, { defaultValue: format.name })}
                      </span>
                      {format.width && format.height ? (
                        <span className="text-[9px] font-mono text-slate-400 mt-0.5">{format.width} × {format.height} px</span>
                      ) : (
                        <span className="text-[9px] text-slate-400 mt-0.5">{t('visualPanel.customSizeLabel')}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Custom Dimensions (px) */}
            <div className="space-y-2 p-3 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-200/80">
              <label className="text-[11px] font-extrabold text-slate-700 dark:text-slate-300 flex items-center justify-between">
                <span>{t('visualPanel.exactDimensionsLabel')}</span>
                <span className="text-[10px] text-indigo-600 font-mono font-bold">
                  {settings.visualWidth || 1080} × {settings.visualHeight || 600}
                </span>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[9px] text-slate-500 font-bold mb-1 block">{t('visualPanel.widthLabel')}</label>
                  <input
                    type="number"
                    min="100"
                    max="5000"
                    value={settings.visualWidth || 1080}
                    onChange={handleWidthChange}
                    className="w-full bg-white dark:bg-slate-900 border border-slate-300 rounded-lg px-2 py-1.5 text-xs text-slate-800 font-mono font-bold outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="text-[9px] text-slate-500 font-bold mb-1 block">{t('visualPanel.heightLabel')}</label>
                  <input
                    type="number"
                    min="100"
                    max="5000"
                    value={settings.visualHeight || 600}
                    onChange={handleHeightChange}
                    className="w-full bg-white dark:bg-slate-900 border border-slate-300 rounded-lg px-2 py-1.5 text-xs text-slate-800 font-mono font-bold outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>
            </div>

          </div>
        )}

        {/* TAB 2: TEMPLATES & PACKS EN 1 CLIC */}
        {activeTab === 'templates' && (
          <div className="space-y-4">
            <div className="text-xs text-slate-500">
              {t('visualPanel.templatesIntro')}
            </div>
            <div className="grid grid-cols-1 gap-3 max-h-[600px] overflow-y-auto pb-4 pr-1">
              {GENERATED_VISUAL_TEMPLATES.map((tpl: any) => (
                <div 
                  key={tpl.id} 
                  className="group relative h-36 rounded-xl overflow-hidden shadow-sm border border-slate-200 hover:border-indigo-500 hover:shadow-md transition-all cursor-pointer flex flex-col justify-end"
                  onClick={() => applyPresetTemplate(tpl.id)}
                >
                  {tpl.previewImage && (
                    <div 
                      className="absolute inset-0 bg-cover bg-center transition-transform duration-700 group-hover:scale-105" 
                      style={{ backgroundImage: `url(${tpl.previewImage})` }} 
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />
                  <div className="relative z-10 p-3 text-white">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-sm font-extrabold truncate drop-shadow-md">
                        {tpl.name}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <p className="text-[10px] opacity-90 line-clamp-1 drop-shadow-md">
                        {tpl.description}
                      </p>
                      <span className="text-[9px] font-mono bg-white/20 backdrop-blur-sm px-1.5 py-0.5 rounded font-bold whitespace-nowrap border border-white/20">
                        {tpl.width}×{tpl.height}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
        {/* TAB 3: COULEURS DE FOND & IMAGE */}
        {activeTab === 'background' && (
          <div className="space-y-4">
            {/* Background Color */}
            <div className="space-y-2">
              <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300 flex items-center space-x-2">
                <Palette size={14} />
                <span>{t('visualPanel.bgColorLabel')}</span>
              </label>
              <div className="flex items-center space-x-3">
                <input
                  type="color"
                  value={settings.visualBackgroundColor || '#ffffff'}
                  onChange={handleColorChange}
                  className="w-10 h-10 p-0 border-0 rounded cursor-pointer shrink-0 shadow-xs"
                />
                <input
                  type="text"
                  value={settings.visualBackgroundColor || '#ffffff'}
                  onChange={handleColorChange}
                  className="flex-1 bg-white border border-slate-200 rounded-md px-3 py-2 text-xs font-mono uppercase text-slate-800"
                />
              </div>
              
              {/* Presets */}
              <div className="grid grid-cols-6 gap-2 mt-2">
                {[
                  '#ffffff', '#0f172a', '#1e293b', '#2563eb', '#4f46e5', '#7c3aed',
                  '#db2777', '#dc2626', '#ea580c', '#16a34a', '#0d9488', '#f8fafc'
                ].map(color => (
                  <button
                    key={color}
                    onClick={() => onUpdateStyle({ ...settings, visualBackgroundColor: color })}
                    className={`w-full aspect-square rounded-md border transition-transform hover:scale-110 cursor-pointer ${
                      (settings.visualBackgroundColor || '#ffffff') === color
                        ? 'border-indigo-600 ring-2 ring-indigo-500/20 shadow-xs'
                        : 'border-slate-200'
                    }`}
                    style={{ backgroundColor: color }}
                  />
                ))}
              </div>
            </div>

            {/* Background Image */}
            <div className="space-y-2 pt-3 border-t border-slate-200">
              <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300 flex items-center space-x-2">
                <ImageIcon size={14} />
                <span>{t('visualPanel.bgImageLabel')}</span>
              </label>

              <input
                type="file"
                accept="image/*"
                ref={fileInputRef}
                onChange={handleImageUpload}
                className="hidden"
              />

              {!settings.visualBackgroundImage ? (
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full py-4 border-2 border-dashed border-slate-300 rounded-xl flex flex-col items-center justify-center text-slate-500 hover:text-indigo-600 hover:border-indigo-400 hover:bg-indigo-50/50 transition-all cursor-pointer"
                >
                  <Upload size={20} className="mb-1 text-slate-400" />
                  <span className="text-xs font-bold">{t('visualPanel.uploadBgBtn')}</span>
                </button>
              ) : (
                <div className="relative rounded-xl overflow-hidden border border-slate-200 group h-32">
                  <img
                    src={settings.visualBackgroundImage}
                    alt="Background"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                    <button
                      onClick={handleRemoveImage}
                      className="bg-red-500 text-white p-2 rounded-full hover:bg-red-600 transition-colors shadow-lg cursor-pointer"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: TÉLÉCHARGER / EXPORTER */}
        {activeTab === 'export' && (
          <div className="space-y-3">
            <div className="text-xs text-slate-600 font-medium">
              {t('visualPanel.exportIntro')}
            </div>

            <button
              onClick={() => onExport ? onExport('png-current') : null}
              className="w-full p-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold text-xs flex items-center justify-between shadow-xs transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <ImageIcon size={18} />
                <div className="text-left">
                  <div className="font-bold">{t('visualPanel.exportPngTitle')}</div>
                  <div className="text-[9px] text-blue-200 font-normal">{t('visualPanel.exportPngDesc')}</div>
                </div>
              </div>
              <span className="text-[10px] font-mono bg-blue-500/50 px-2 py-0.5 rounded uppercase">PNG</span>
            </button>

            <button
              onClick={() => onExport ? onExport('jpg-current') : null}
              className="w-full p-3 bg-slate-800 hover:bg-slate-900 text-white rounded-xl font-bold text-xs flex items-center justify-between shadow-xs transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <ImageIcon size={18} />
                <div className="text-left">
                  <div className="font-bold">{t('visualPanel.exportJpgTitle')}</div>
                  <div className="text-[9px] text-slate-400 font-normal">{t('visualPanel.exportJpgDesc')}</div>
                </div>
              </div>
              <span className="text-[10px] font-mono bg-slate-700 px-2 py-0.5 rounded uppercase">JPG</span>
            </button>

            <button
              onClick={() => onExport ? onExport('pdf-current') : null}
              className="w-full p-3 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold text-xs flex items-center justify-between shadow-xs transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <FileDown size={18} />
                <div className="text-left">
                  <div className="font-bold">{t('visualPanel.exportPdfTitle')}</div>
                  <div className="text-[9px] text-rose-200 font-normal">{t('visualPanel.exportPdfDesc')}</div>
                </div>
              </div>
              <span className="text-[10px] font-mono bg-rose-500/50 px-2 py-0.5 rounded uppercase">PDF</span>
            </button>
          </div>
        )}

      </div>
    </div>
  );
}

