import React, { useState } from 'react';
import {
  Type, Image as ImageIcon, Square, Layers, LayoutTemplate, Palette,
  Search, Lock, Unlock, Eye, EyeOff, Trash2, Copy, ArrowUp, ArrowDown,
  Sparkles, Award, Sliders, Check, Circle, Triangle, Star, MessageSquare,
  ArrowRight, ShieldCheck, FileText, ChevronRight, X
} from 'lucide-react';
import { DocumentElement } from '../../types';
import { stampsAndBadges } from '../../data/stamps';
import { FIFTY_DIAGRAM_TEMPLATES } from '../../data/diagramTemplates';
import { sanitizeSvgMarkup } from '../../lib/sanitizeHtml';

// Preset stock photos for instant one-click insertion
const STOCK_PHOTOS = [
  { label: 'Bureau & Créativité', url: 'https://images.unsplash.com/photo-1499750310107-5fef28a66643?w=800&auto=format&fit=crop&q=80' },
  { label: 'Abstrait Moderne', url: 'https://images.unsplash.com/photo-1579783902614-a3fb3927b675?w=800&auto=format&fit=crop&q=80' },
  { label: 'Nature & Paysage', url: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=800&auto=format&fit=crop&q=80' },
  { label: 'Technologie & Code', url: 'https://images.unsplash.com/photo-1518770660439-4636190af475?w=800&auto=format&fit=crop&q=80' },
  { label: 'Équipe & Réunion', url: 'https://images.unsplash.com/photo-1522071820081-009f0129c71c?w=800&auto=format&fit=crop&q=80' },
  { label: 'Minimalisme Blanc', url: 'https://images.unsplash.com/photo-1513542789411-b6a5d4f31634?w=800&auto=format&fit=crop&q=80' },
];

const PRESET_GRADIENTS = [
  { name: 'Sunset Glow', value: 'linear-gradient(135deg, #f6d365 0%, #fda085 100%)' },
  { name: 'Ocean Blue', value: 'linear-gradient(135deg, #2193b0 0%, #6dd5ed 100%)' },
  { name: 'Royal Purple', value: 'linear-gradient(135deg, #7F00FF 0%, #E100FF 100%)' },
  { name: 'Emerald Soft', value: 'linear-gradient(135deg, #0ba360 0%, #3cba92 100%)' },
  { name: 'Midnight Dark', value: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)' },
  { name: 'Pastel Peach', value: 'linear-gradient(135deg, #ff9a9e 0%, #fecfef 100%)' },
  { name: 'Neon Cyber', value: 'linear-gradient(135deg, #43e97b 0%, #38f9d7 100%)' },
  { name: 'Golden Luxury', value: 'linear-gradient(135deg, #bf953f 0%, #fcf6ba 50%, #b38728 100%)' },
];

const PRESET_COLORS = [
  '#ffffff', '#f8fafc', '#f1f5f9', '#e2e8f0', '#cbd5e1', '#94a3b8',
  '#64748b', '#475569', '#334155', '#1e293b', '#0f172a', '#000000',
  '#ef4444', '#f97316', '#f59e0b', '#eab308', '#84cc16', '#22c55e',
  '#10b981', '#14b8a6', '#06b6d4', '#0ea5e9', '#3b82f6', '#6366f1',
  '#8b5cf6', '#a855f7', '#d946ef', '#ec4899', '#f43f5e'
];

interface GraphicSidebarProps {
  onAddElement: (el: Partial<DocumentElement>) => void;
  elements?: DocumentElement[];
  selectedId?: string | null;
  onSelectElement?: (id: string | null) => void;
  onDeleteElement?: (id: string) => void;
  onUpdateElement?: (id: string, changes: Partial<DocumentElement>) => void;
  backgroundColor?: string;
  onChangeBackground?: (bg: string) => void;
  canvasWidth?: number;
  canvasHeight?: number;
  onChangeCanvasSize?: (width: number, height: number, formatName?: string) => void;
}

export default function GraphicSidebar({
  onAddElement,
  elements = [],
  selectedId,
  onSelectElement,
  onDeleteElement,
  onUpdateElement,
  backgroundColor = '#ffffff',
  onChangeBackground,
  canvasWidth = 1080,
  canvasHeight = 1080,
  onChangeCanvasSize,
}: GraphicSidebarProps) {
  const [activeTab, setActiveTab] = useState<'templates' | 'elements' | 'text' | 'upload' | 'background' | 'layers' | null>('templates');
  const [elementsSubTab, setElementsSubTab] = useState<'shapes' | 'stamps' | 'diagrams'>('shapes');
  const [iconSearch, setIconSearch] = useState('');

  const tabs = [
    { id: 'templates', icon: LayoutTemplate, label: 'Modèles' },
    { id: 'elements', icon: Square, label: 'Éléments' },
    { id: 'text', icon: Type, label: 'Texte' },
    { id: 'upload', icon: ImageIcon, label: 'Images' },
    { id: 'background', icon: Palette, label: 'Fond & Toile' },
    { id: 'layers', icon: Layers, label: 'Calques' },
  ];

  return (
    <div className={`flex h-full bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 shrink-0 z-30 ${activeTab ? 'absolute inset-y-0 left-0 w-80 sm:w-88 lg:relative lg:w-88 shadow-xl lg:shadow-none' : 'w-16 absolute inset-y-0 left-0 lg:relative'}`}>
      {/* Icon Navigation Bar */}
      <div className="w-16 flex flex-col items-center py-3 space-y-2 border-r border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 shrink-0 select-none">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(activeTab === tab.id ? null : (tab.id as any))}
              className={`flex flex-col items-center justify-center w-12 h-12 rounded-xl transition-all ${
                isActive
                  ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20'
                  : 'text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
              title={tab.label}
            >
              <tab.icon size={20} />
              <span className="text-[9px] mt-1 font-semibold leading-none">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Drawer Content Panel */}
      {activeTab && (
        <div className="flex-1 flex flex-col h-full bg-white dark:bg-slate-900 overflow-hidden">
          {/* Header */}
          <div className="p-3.5 border-b border-slate-100 dark:border-slate-800 font-bold text-slate-800 dark:text-slate-100 flex items-center justify-between bg-slate-50/50 dark:bg-slate-800/50">
            <span className="flex items-center space-x-2 text-sm">
              <span>{tabs.find((t) => t.id === activeTab)?.label}</span>
            </span>
            <button
              onClick={() => setActiveTab(null)}
              className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
            >
              <X size={16} />
            </button>
          </div>

          {/* Body Content */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4 text-slate-700 dark:text-slate-200">
            {/* 1. TEMPLATES / MODÈLES */}
            {activeTab === 'templates' && (
              <div className="space-y-4">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Cliquez sur un modèle professionnel prêt à l'emploi pour charger une composition instantanément :
                </p>

                <div className="grid grid-cols-1 gap-3">
                  {/* Template 1: Post Social Moderne */}
                  <div
                    onClick={() => {
                      if (onChangeBackground) onChangeBackground('#0f172a');
                      onAddElement({
                        type: 'shape',
                        width: 900,
                        height: 500,
                        backgroundColor: '#1e293b',
                        borderRadius: 24,
                        x: 90,
                        y: 90,
                        zIndex: 1,
                      });
                      onAddElement({
                        type: 'text',
                        content: 'NOUVELLE COLLECTION 2026',
                        fontSize: 48,
                        fontWeight: 'bold',
                        color: '#38bdf8',
                        width: 800,
                        height: 70,
                        x: 140,
                        y: 150,
                        zIndex: 2,
                      });
                      onAddElement({
                        type: 'text',
                        content: 'Découvrez nos designs exclusifs et nos offres spéciales dès maintenant.',
                        fontSize: 26,
                        color: '#94a3b8',
                        width: 700,
                        height: 80,
                        x: 140,
                        y: 240,
                        zIndex: 2,
                      });
                      onAddElement({
                        type: 'shape',
                        width: 280,
                        height: 64,
                        backgroundColor: '#3b82f6',
                        borderRadius: 32,
                        x: 140,
                        y: 360,
                        zIndex: 2,
                      });
                      onAddElement({
                        type: 'text',
                        content: 'COMMANDER →',
                        fontSize: 22,
                        fontWeight: 'bold',
                        color: '#ffffff',
                        textAlign: 'center',
                        width: 280,
                        height: 64,
                        x: 140,
                        y: 360,
                        zIndex: 3,
                      });
                    }}
                    className="p-3 bg-slate-50 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-blue-500 cursor-pointer transition-all hover:shadow-md group"
                  >
                    <div className="h-28 bg-slate-900 rounded-lg p-3 flex flex-col justify-between text-white overflow-hidden relative mb-2">
                      <div className="text-[11px] font-bold text-sky-400">NOUVELLE COLLECTION</div>
                      <div className="text-[9px] text-slate-400">Offres exclusives & promotions</div>
                      <div className="w-20 h-5 bg-blue-500 rounded-full text-[8px] flex items-center justify-center font-bold">COMMANDER</div>
                    </div>
                    <div className="font-semibold text-xs text-slate-800 dark:text-slate-200">Post Promo Moderne (Sombre)</div>
                  </div>

                  {/* Template 2: Carte Cadeau / Bon d'achat Luxe */}
                  <div
                    onClick={() => {
                      if (onChangeBackground) onChangeBackground('#ffffff');
                      onAddElement({
                        type: 'shape',
                        width: 960,
                        height: 520,
                        backgroundColor: '#f8fafc',
                        borderColor: '#d97706',
                        borderWidth: 4,
                        borderRadius: 20,
                        x: 60,
                        y: 80,
                        zIndex: 1,
                      });
                      onAddElement({
                        type: 'text',
                        content: '★ BON CADEAU PRIVILÈGE ★',
                        fontSize: 38,
                        fontWeight: 'bold',
                        color: '#b45309',
                        textAlign: 'center',
                        width: 960,
                        height: 60,
                        x: 60,
                        y: 130,
                        zIndex: 2,
                      });
                      onAddElement({
                        type: 'text',
                        content: 'VALEUR : 100,00 €',
                        fontSize: 48,
                        fontWeight: '900',
                        color: '#0f172a',
                        textAlign: 'center',
                        width: 960,
                        height: 70,
                        x: 60,
                        y: 220,
                        zIndex: 2,
                      });
                      onAddElement({
                        type: 'text',
                        content: 'Valable sur l\'ensemble des prestations et services.',
                        fontSize: 20,
                        color: '#64748b',
                        textAlign: 'center',
                        width: 960,
                        height: 40,
                        x: 60,
                        y: 310,
                        zIndex: 2,
                      });
                    }}
                    className="p-3 bg-slate-50 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-amber-500 cursor-pointer transition-all hover:shadow-md group"
                  >
                    <div className="h-28 bg-amber-50 dark:bg-amber-950/40 rounded-lg p-3 border-2 border-dashed border-amber-400 flex flex-col items-center justify-center text-center mb-2">
                      <div className="text-[11px] font-bold text-amber-700 dark:text-amber-400">BON CADEAU PRIVILÈGE</div>
                      <div className="text-sm font-black text-slate-800 dark:text-slate-100 my-1">100,00 €</div>
                      <div className="text-[9px] text-slate-500">Valable 1 an</div>
                    </div>
                    <div className="font-semibold text-xs text-slate-800 dark:text-slate-200">Bon d'achat & Certificat Cadeau</div>
                  </div>

                  {/* Template 3: Affiche Événement Épurée */}
                  <div
                    onClick={() => {
                      if (onChangeBackground) onChangeBackground('#eff6ff');
                      onAddElement({
                        type: 'shape',
                        width: 800,
                        height: 800,
                        backgroundColor: '#ffffff',
                        borderRadius: 30,
                        x: 140,
                        y: 140,
                        zIndex: 1,
                      });
                      onAddElement({
                        type: 'text',
                        content: 'CONFÉRENCE ANNUELLE',
                        fontSize: 44,
                        fontWeight: '900',
                        color: '#1e40af',
                        width: 700,
                        height: 70,
                        x: 190,
                        y: 200,
                        zIndex: 2,
                      });
                      onAddElement({
                        type: 'text',
                        content: 'INNOVATION & FUTUR DU DIGITAL',
                        fontSize: 26,
                        fontWeight: 'bold',
                        color: '#60a5fa',
                        width: 700,
                        height: 50,
                        x: 190,
                        y: 270,
                        zIndex: 2,
                      });
                      onAddElement({
                        type: 'text',
                        content: '🗓️ 15 Octobre 2026 • 📍 Palais des Congrès, Paris',
                        fontSize: 22,
                        color: '#475569',
                        width: 700,
                        height: 50,
                        x: 190,
                        y: 350,
                        zIndex: 2,
                      });
                    }}
                    className="p-3 bg-slate-50 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-blue-500 cursor-pointer transition-all hover:shadow-md group"
                  >
                    <div className="h-28 bg-gradient-to-tr from-blue-600 to-indigo-600 rounded-lg p-3 flex flex-col justify-between text-white mb-2">
                      <div className="text-xs font-black">CONFÉRENCE ANNUELLE</div>
                      <div className="text-[10px] opacity-90">Innovation & Digital • 15 Octobre</div>
                    </div>
                    <div className="font-semibold text-xs text-slate-800 dark:text-slate-200">Affiche Conférence & Événement</div>
                  </div>
                </div>
              </div>
            )}

            {/* 2. ÉLÉMENTS : FORMES, SCEAUX, DIAGRAMMES */}
            {activeTab === 'elements' && (
              <div className="space-y-4">
                {/* Sub-tabs */}
                <div className="flex bg-slate-100 dark:bg-slate-800 p-1 rounded-lg">
                  <button
                    onClick={() => setElementsSubTab('shapes')}
                    className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition-all ${
                      elementsSubTab === 'shapes' ? 'bg-white dark:bg-slate-700 shadow-sm text-blue-600 dark:text-blue-400' : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Formes
                  </button>
                  <button
                    onClick={() => setElementsSubTab('stamps')}
                    className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition-all ${
                      elementsSubTab === 'stamps' ? 'bg-white dark:bg-slate-700 shadow-sm text-blue-600 dark:text-blue-400' : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Sceaux & Tampons
                  </button>
                  <button
                    onClick={() => setElementsSubTab('diagrams')}
                    className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition-all ${
                      elementsSubTab === 'diagrams' ? 'bg-white dark:bg-slate-700 shadow-sm text-blue-600 dark:text-blue-400' : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Schémas
                  </button>
                </div>

                {/* Sub-tab 1: Formes Géométriques */}
                {elementsSubTab === 'shapes' && (
                  <div className="space-y-3">
                    <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">Formes de base</div>
                    <div className="grid grid-cols-3 gap-2.5">
                      {/* Rectangle */}
                      <button
                        onClick={() => onAddElement({ type: 'shape', width: 200, height: 120, backgroundColor: '#3b82f6', borderRadius: 0, x: 80, y: 80 })}
                        className="p-3 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg flex flex-col items-center justify-center border border-slate-200 dark:border-slate-700 group transition-all"
                      >
                        <div className="w-10 h-7 bg-blue-500 rounded-none mb-1 group-hover:scale-105 transition-transform" />
                        <span className="text-[10px] text-slate-600 dark:text-slate-300">Rectangle</span>
                      </button>

                      {/* Carré Arrondi */}
                      <button
                        onClick={() => onAddElement({ type: 'shape', width: 140, height: 140, backgroundColor: '#6366f1', borderRadius: 24, x: 80, y: 80 })}
                        className="p-3 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg flex flex-col items-center justify-center border border-slate-200 dark:border-slate-700 group transition-all"
                      >
                        <div className="w-8 h-8 bg-indigo-500 rounded-xl mb-1 group-hover:scale-105 transition-transform" />
                        <span className="text-[10px] text-slate-600 dark:text-slate-300">Arrondi</span>
                      </button>

                      {/* Cercle */}
                      <button
                        onClick={() => onAddElement({ type: 'shape', width: 140, height: 140, backgroundColor: '#ef4444', borderRadius: 70, x: 80, y: 80 })}
                        className="p-3 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg flex flex-col items-center justify-center border border-slate-200 dark:border-slate-700 group transition-all"
                      >
                        <div className="w-8 h-8 bg-red-500 rounded-full mb-1 group-hover:scale-105 transition-transform" />
                        <span className="text-[10px] text-slate-600 dark:text-slate-300">Cercle</span>
                      </button>

                      {/* Triangle */}
                      <button
                        onClick={() => onAddElement({ type: 'shape', width: 140, height: 120, backgroundColor: '#f59e0b', tableTheme: 'triangle', x: 80, y: 80 })}
                        className="p-3 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg flex flex-col items-center justify-center border border-slate-200 dark:border-slate-700 group transition-all"
                      >
                        <div className="w-0 h-0 border-l-[14px] border-l-transparent border-r-[14px] border-r-transparent border-b-[24px] border-b-amber-500 mb-1 group-hover:scale-105 transition-transform" />
                        <span className="text-[10px] text-slate-600 dark:text-slate-300">Triangle</span>
                      </button>

                      {/* Étoile */}
                      <button
                        onClick={() => onAddElement({ type: 'shape', width: 140, height: 140, backgroundColor: '#eab308', tableTheme: 'star', x: 80, y: 80 })}
                        className="p-3 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg flex flex-col items-center justify-center border border-slate-200 dark:border-slate-700 group transition-all"
                      >
                        <Star className="text-yellow-500 fill-yellow-500 mb-1" size={24} />
                        <span className="text-[10px] text-slate-600 dark:text-slate-300">Étoile</span>
                      </button>

                      {/* Bulle de discussion */}
                      <button
                        onClick={() => onAddElement({ type: 'shape', width: 180, height: 130, backgroundColor: '#10b981', tableTheme: 'speech-bubble', x: 80, y: 80 })}
                        className="p-3 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg flex flex-col items-center justify-center border border-slate-200 dark:border-slate-700 group transition-all"
                      >
                        <MessageSquare className="text-emerald-500 fill-emerald-500 mb-1" size={22} />
                        <span className="text-[10px] text-slate-600 dark:text-slate-300">Bulle BD</span>
                      </button>

                      {/* Flèche */}
                      <button
                        onClick={() => onAddElement({ type: 'shape', width: 180, height: 80, backgroundColor: '#8b5cf6', tableTheme: 'arrow-right', x: 80, y: 80 })}
                        className="p-3 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg flex flex-col items-center justify-center border border-slate-200 dark:border-slate-700 group transition-all"
                      >
                        <ArrowRight className="text-purple-500 mb-1" size={24} />
                        <span className="text-[10px] text-slate-600 dark:text-slate-300">Flèche</span>
                      </button>

                      {/* Ligne séparatrice */}
                      <button
                        onClick={() => onAddElement({ type: 'shape', width: 400, height: 4, backgroundColor: '#0f172a', borderRadius: 2, x: 80, y: 80 })}
                        className="p-3 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg flex flex-col items-center justify-center border border-slate-200 dark:border-slate-700 group transition-all"
                      >
                        <div className="w-10 h-1 bg-slate-800 dark:bg-slate-200 mb-2" />
                        <span className="text-[10px] text-slate-600 dark:text-slate-300">Ligne</span>
                      </button>

                      {/* Losange */}
                      <button
                        onClick={() => onAddElement({ type: 'shape', width: 140, height: 140, backgroundColor: '#ec4899', tableTheme: 'diamond', x: 80, y: 80 })}
                        className="p-3 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg flex flex-col items-center justify-center border border-slate-200 dark:border-slate-700 group transition-all"
                      >
                        <div className="w-6 h-6 bg-pink-500 rotate-45 mb-1" />
                        <span className="text-[10px] text-slate-600 dark:text-slate-300">Losange</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Sub-tab 2: Sceaux & Tampons */}
                {elementsSubTab === 'stamps' && (
                  <div className="space-y-3">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Sceaux officiels haute résolution (tampon or, certifié, payé, confidentiel, etc.) :
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      {stampsAndBadges.slice(0, 10).map((stamp, i) => (
                        <div
                          key={i}
                          onClick={() => onAddElement({
                            type: 'shape',
                            content: stamp.svg,
                            width: 180,
                            height: 180,
                            x: 100,
                            y: 100,
                          })}
                          className="p-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl hover:border-blue-500 cursor-pointer flex flex-col items-center justify-center group transition-all"
                        >
                          <div
                            className="w-20 h-20 group-hover:scale-110 transition-transform"
                            dangerouslySetInnerHTML={{ __html: sanitizeSvgMarkup(stamp.svg) }}
                          />
                          <span className="text-[10px] font-semibold mt-2 text-center text-slate-700 dark:text-slate-300 line-clamp-1">{stamp.name}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Sub-tab 3: Schémas & Diagrammes */}
                {elementsSubTab === 'diagrams' && (
                  <div className="space-y-3">
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Organigrammes, flux de processus et schémas vectoriels :
                    </div>
                    <div className="grid grid-cols-1 gap-2.5">
                      {FIFTY_DIAGRAM_TEMPLATES.slice(0, 8).map((diag, i) => (
                        <div
                          key={i}
                          onClick={() => onAddElement({
                            type: 'shape',
                            content: diag.svg,
                            width: 320,
                            height: 160,
                            x: 80,
                            y: 80,
                          })}
                          className="p-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl hover:border-blue-500 cursor-pointer flex flex-col items-center group transition-all"
                        >
                          <div
                            className="w-full h-24 overflow-hidden flex items-center justify-center"
                            dangerouslySetInnerHTML={{ __html: sanitizeSvgMarkup(diag.svg) }}
                          />
                          <span className="text-xs font-semibold mt-2 text-slate-800 dark:text-slate-200">{diag.name}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 3. TEXTE & TYPOGRAPHIE */}
            {activeTab === 'text' && (
              <div className="space-y-4">
                <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">Ajouter un bloc texte</div>
                <div className="space-y-2">
                  <button
                    onClick={() => onAddElement({
                      type: 'text',
                      content: 'Grand Titre',
                      fontSize: 48,
                      fontWeight: '900',
                      fontFamily: 'Montserrat, sans-serif',
                      color: '#0f172a',
                      width: 450,
                      height: 70,
                      x: 80,
                      y: 80,
                    })}
                    className="w-full p-3.5 bg-slate-50 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-900/30 border border-slate-200 dark:border-slate-700 hover:border-blue-500 rounded-xl text-left transition-all group"
                  >
                    <div className="font-extrabold text-2xl text-slate-900 dark:text-slate-100 group-hover:text-blue-600 dark:group-hover:text-blue-400">Grand Titre (H1)</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Police impactante pour les titres principaux</div>
                  </button>

                  <button
                    onClick={() => onAddElement({
                      type: 'text',
                      content: 'Sous-titre explicatif',
                      fontSize: 28,
                      fontWeight: '600',
                      fontFamily: 'Inter, sans-serif',
                      color: '#334155',
                      width: 400,
                      height: 50,
                      x: 80,
                      y: 160,
                    })}
                    className="w-full p-3 bg-slate-50 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-900/30 border border-slate-200 dark:border-slate-700 hover:border-blue-500 rounded-xl text-left transition-all group"
                  >
                    <div className="font-semibold text-lg text-slate-800 dark:text-slate-200 group-hover:text-blue-600 dark:group-hover:text-blue-400">Sous-titre (H2)</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Pour organiser les sections</div>
                  </button>

                  <button
                    onClick={() => onAddElement({
                      type: 'text',
                      content: 'Écrivez votre paragraphe de texte ici. Vous pouvez ajuster la taille, la police, la couleur et l\'alignement selon vos besoins.',
                      fontSize: 16,
                      fontWeight: 'normal',
                      fontFamily: 'Inter, sans-serif',
                      color: '#475569',
                      width: 380,
                      height: 80,
                      x: 80,
                      y: 230,
                    })}
                    className="w-full p-3 bg-slate-50 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-900/30 border border-slate-200 dark:border-slate-700 hover:border-blue-500 rounded-xl text-left transition-all group"
                  >
                    <div className="text-sm text-slate-700 dark:text-slate-300">Corps de texte (Paragraphe)</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">Idéal pour les descriptions et détails</div>
                  </button>
                </div>

                <div className="pt-2">
                  <div className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Styles de texte artistiques</div>
                  <div className="grid grid-cols-2 gap-2">
                    {/* Style Néon */}
                    <button
                      onClick={() => onAddElement({
                        type: 'text',
                        content: 'GLOW NÉON',
                        fontSize: 36,
                        fontWeight: '900',
                        fontFamily: 'Space Grotesk, sans-serif',
                        color: '#38f9d7',
                        backgroundColor: '#0f172a',
                        borderRadius: 12,
                        textAlign: 'center',
                        width: 300,
                        height: 60,
                        x: 80,
                        y: 80,
                      })}
                      className="p-3 bg-slate-900 rounded-xl text-center hover:ring-2 hover:ring-teal-400 transition-all"
                    >
                      <span className="font-extrabold text-teal-400 text-sm tracking-wider">GLOW NÉON</span>
                    </button>

                    {/* Style Badge Rétro */}
                    <button
                      onClick={() => onAddElement({
                        type: 'text',
                        content: '★ OFFRE SPÉCIALE ★',
                        fontSize: 22,
                        fontWeight: '900',
                        color: '#ffffff',
                        backgroundColor: '#dc2626',
                        borderRadius: 25,
                        textAlign: 'center',
                        width: 280,
                        height: 50,
                        x: 80,
                        y: 80,
                      })}
                      className="p-3 bg-red-600 rounded-xl text-center hover:ring-2 hover:ring-red-300 transition-all"
                    >
                      <span className="font-extrabold text-white text-xs">★ OFFRE ★</span>
                    </button>

                    {/* Style Citation Manuscrite */}
                    <button
                      onClick={() => onAddElement({
                        type: 'text',
                        content: '« La créativité est l\'intelligence qui s\'amuse »',
                        fontSize: 28,
                        fontFamily: 'Caveat, cursive',
                        color: '#1e293b',
                        width: 380,
                        height: 60,
                        x: 80,
                        y: 80,
                      })}
                      className="p-3 bg-amber-50 dark:bg-amber-950/40 rounded-xl text-center hover:ring-2 hover:ring-amber-400 transition-all"
                    >
                      <span className="font-serif italic text-amber-900 dark:text-amber-300 text-xs">Manuscrit Cursive</span>
                    </button>

                    {/* Style Luxe Royal */}
                    <button
                      onClick={() => onAddElement({
                        type: 'text',
                        content: 'PRESTIGE & LUXE',
                        fontSize: 26,
                        fontWeight: '700',
                        fontFamily: 'Cinzel, serif',
                        color: '#b45309',
                        textAlign: 'center',
                        letterSpacing: 3,
                        width: 320,
                        height: 50,
                        x: 80,
                        y: 80,
                      })}
                      className="p-3 bg-amber-100/50 dark:bg-amber-900/30 rounded-xl text-center hover:ring-2 hover:ring-amber-500 transition-all"
                    >
                      <span className="font-serif tracking-widest text-amber-800 dark:text-amber-200 text-xs font-bold">PRESTIGE</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* 4. IMAGES & PHOTOS */}
            {activeTab === 'upload' && (
              <div className="space-y-4">
                <label className="w-full p-5 border-2 border-dashed border-blue-400 dark:border-blue-500/50 bg-blue-50/50 dark:bg-blue-900/10 rounded-2xl flex flex-col items-center justify-center cursor-pointer hover:bg-blue-100/50 dark:hover:bg-blue-900/20 transition-all group">
                  <div className="w-12 h-12 rounded-full bg-blue-100 dark:bg-blue-900/40 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-2 group-hover:scale-110 transition-transform">
                    <ImageIcon size={24} />
                  </div>
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200">Importer une image locale</span>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">PNG, JPG, WEBP, SVG</span>
                  <input
                    type="file"
                    accept="image/png, image/jpeg, image/webp, image/svg+xml"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        const reader = new FileReader();
                        reader.onload = (event) => {
                          const imgUrl = event.target?.result as string;
                          onAddElement({
                            type: 'image',
                            content: imgUrl,
                            width: 320,
                            height: 320,
                            x: 80,
                            y: 80,
                            borderRadius: 12,
                          });
                        };
                        reader.readAsDataURL(file);
                      }
                    }}
                  />
                </label>

                <div>
                  <div className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Photos professionnelles HD</div>
                  <div className="grid grid-cols-2 gap-2">
                    {STOCK_PHOTOS.map((photo, idx) => (
                      <div
                        key={idx}
                        onClick={() => onAddElement({
                          type: 'image',
                          content: photo.url,
                          width: 400,
                          height: 300,
                          borderRadius: 16,
                          x: 60,
                          y: 60,
                        })}
                        className="relative rounded-xl overflow-hidden aspect-video border border-slate-200 dark:border-slate-700 hover:ring-2 hover:ring-blue-500 cursor-pointer group transition-all"
                      >
                        <img src={photo.url} alt={photo.label} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-300" />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent flex items-end p-1.5">
                          <span className="text-[10px] font-medium text-white truncate">{photo.label}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* 5. ARRIÈRE-PLAN & FORMAT DE TOILE */}
            {activeTab === 'background' && (
              <div className="space-y-4">
                {/* Dimensions de la toile */}
                {onChangeCanvasSize && (
                  <div>
                    <div className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Format de la toile</div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        onClick={() => onChangeCanvasSize(1080, 1080, 'Post Carré')}
                        className={`p-2.5 rounded-lg border text-left text-xs transition-all ${
                          canvasWidth === 1080 && canvasHeight === 1080 ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/30 text-blue-600 font-bold' : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <div>Carré 1:1</div>
                        <div className="text-[10px] text-slate-400 font-normal">1080 × 1080 px</div>
                      </button>

                      <button
                        onClick={() => onChangeCanvasSize(1080, 1920, 'Story')}
                        className={`p-2.5 rounded-lg border text-left text-xs transition-all ${
                          canvasWidth === 1080 && canvasHeight === 1920 ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/30 text-blue-600 font-bold' : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <div>Story 9:16</div>
                        <div className="text-[10px] text-slate-400 font-normal">1080 × 1920 px</div>
                      </button>

                      <button
                        onClick={() => onChangeCanvasSize(1920, 1080, 'Bannière HD')}
                        className={`p-2.5 rounded-lg border text-left text-xs transition-all ${
                          canvasWidth === 1920 && canvasHeight === 1080 ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/30 text-blue-600 font-bold' : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <div>Bannière 16:9</div>
                        <div className="text-[10px] text-slate-400 font-normal">1920 × 1080 px</div>
                      </button>

                      <button
                        onClick={() => onChangeCanvasSize(2480, 3508, 'Affiche A4')}
                        className={`p-2.5 rounded-lg border text-left text-xs transition-all ${
                          canvasWidth === 2480 && canvasHeight === 3508 ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/30 text-blue-600 font-bold' : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <div>Affiche A4</div>
                        <div className="text-[10px] text-slate-400 font-normal">2480 × 3508 px</div>
                      </button>
                    </div>
                  </div>
                )}

                {/* Dégradés modernes */}
                {onChangeBackground && (
                  <div>
                    <div className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Dégradés tendance</div>
                    <div className="grid grid-cols-2 gap-2">
                      {PRESET_GRADIENTS.map((grad, i) => (
                        <button
                          key={i}
                          onClick={() => onChangeBackground(grad.value)}
                          className="h-14 rounded-xl border border-slate-200 dark:border-slate-700 flex items-end p-2 transition-transform hover:scale-[1.03] shadow-sm"
                          style={{ backgroundImage: grad.value }}
                        >
                          <span className="text-[10px] font-bold text-white drop-shadow-md">{grad.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Nuancier de couleurs solides */}
                {onChangeBackground && (
                  <div>
                    <div className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Couleurs unies</div>
                    <div className="flex flex-wrap gap-1.5">
                      {PRESET_COLORS.map((c, i) => (
                        <button
                          key={i}
                          onClick={() => onChangeBackground(c)}
                          className="w-7 h-7 rounded-lg border border-slate-300 dark:border-slate-700 hover:scale-110 transition-transform shadow-sm flex items-center justify-center"
                          style={{ backgroundColor: c }}
                          title={c}
                        >
                          {backgroundColor === c && <Check size={12} className={c === '#ffffff' || c === '#f8fafc' ? 'text-black' : 'text-white'} />}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 6. GESTION DES CALQUES */}
            {activeTab === 'layers' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>{elements.length} élément(s)</span>
                  <span className="text-[11px]">Haut = Premier plan</span>
                </div>

                {elements.length === 0 ? (
                  <div className="text-center py-12 text-slate-400 dark:text-slate-500 text-xs">
                    Aucun élément sur le visuel. Ajoutez du texte, des formes ou des images pour commencer.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {[...elements].reverse().map((el) => {
                      const isSelected = selectedId === el.id;
                      return (
                        <div
                          key={el.id}
                          className={`flex items-center justify-between p-2.5 rounded-xl border transition-all ${
                            isSelected
                              ? 'border-blue-500 bg-blue-50/80 dark:bg-blue-900/30 shadow-sm'
                              : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                          }`}
                        >
                          <button
                            className="flex-1 text-left truncate text-xs flex items-center gap-2 font-medium"
                            onClick={() => onSelectElement?.(el.id)}
                          >
                            {el.type === 'text' && <Type size={14} className="text-blue-500 shrink-0" />}
                            {el.type === 'image' && <ImageIcon size={14} className="text-emerald-500 shrink-0" />}
                            {el.type === 'shape' && <Square size={14} className="text-purple-500 shrink-0" />}
                            <span className="truncate text-slate-800 dark:text-slate-200">
                              {el.content ? (el.content.startsWith('<') ? 'Forme Vectorielle' : el.content) : el.type === 'shape' ? 'Forme géométrique' : 'Image'}
                            </span>
                          </button>

                          <div className="flex items-center space-x-1 shrink-0">
                            {/* Monter */}
                            <button
                              onClick={() => onUpdateElement?.(el.id, { zIndex: (el.zIndex || 1) + 1 })}
                              className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
                              title="Avancer d'un niveau"
                            >
                              <ArrowUp size={13} />
                            </button>

                            {/* Descendre */}
                            <button
                              onClick={() => onUpdateElement?.(el.id, { zIndex: Math.max(1, (el.zIndex || 1) - 1) })}
                              className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
                              title="Reculer d'un niveau"
                            >
                              <ArrowDown size={13} />
                            </button>

                            {/* Visibilité */}
                            <button
                              onClick={() => onUpdateElement?.(el.id, { isVisible: el.isVisible === false ? true : false })}
                              className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                              title={el.isVisible === false ? 'Afficher' : 'Masquer'}
                            >
                              {el.isVisible === false ? <EyeOff size={13} className="text-amber-500" /> : <Eye size={13} />}
                            </button>

                            {/* Verrouiller */}
                            <button
                              onClick={() => onUpdateElement?.(el.id, { isLocked: !el.isLocked })}
                              className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                              title={el.isLocked ? 'Déverrouiller' : 'Verrouiller'}
                            >
                              {el.isLocked ? <Lock size={13} className="text-red-500" /> : <Unlock size={13} />}
                            </button>

                            {/* Supprimer */}
                            <button
                              onClick={() => onDeleteElement?.(el.id)}
                              className="p-1 rounded text-red-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30"
                              title="Supprimer l'élément"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
