import React, { useState } from "react";
import { DimensionsPanel } from "./DimensionsPanel";
import { useTranslation } from "react-i18next";
import { PlusCircle, Image as ImageIcon, Search, Type, Palette, Move, Layers, Grid, Sliders, Settings, Table, Plus, Trash2, Download, Upload, FileSpreadsheet, Edit2, Users, Calendar, Archive, GraduationCap, ClipboardList, Briefcase, CheckSquare, TrendingUp, Coffee, Clock, GitCompare, AlertTriangle, Apple, Truck, PartyPopper, BookOpen, Receipt, Sparkles, Activity, Anchor, Aperture, Bell, Camera, Cloud, Compass, Heart, Home, Key, Lock, Mail, MapPin, Music, Phone, Printer as PrinterIcon, Save, Search as SearchIcon, Send, Shield, ShoppingBag, ShoppingCart, Star, Sun, Tag, Terminal, Ticket, Trash, Umbrella, User, Video, Volume2, Wifi, Zap, ZoomIn, ZoomOut, Target, Smile, Snowflake, Rocket, Radio, Play, Pause, Navigation, Moon, MessageSquare, Mic, Link as LinkIcon, Image as ImageLucide, Headphones, Globe, Flag, LayoutTemplate, Server, Workflow, Network, Database, Accessibility, AlarmClock, AlertCircle, AlertOctagon, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, AtSign, Award, Battery, BatteryCharging, Bluetooth, Book, Bookmark, Box, Cast, Check, CheckCircle, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Clipboard, Code, Copy, Cpu, CreditCard, Crop, Crosshair, Edit, Edit3, ExternalLink, Eye, EyeOff, FastForward, File, FileMinus, FilePlus, FileText, Filter, Folder, FolderMinus, FolderPlus, Maximize, Maximize2, Minimize2, Scissors, Wand2, RefreshCw } from "lucide-react";
import { TABLE_TEMPLATES } from "./tableTemplates";
import { stampsAndBadges } from "../data/stamps";
import { SmartDocument, DocumentStyleSettings } from "../types";
import { removeImageBackground, replaceImageBackgroundWithImage } from "../utils";
import FormattingPanel from "./FormattingPanel";

const PRESET_ICONS = [
  { name: "Activity", icon: Activity }, { name: "Anchor", icon: Anchor }, { name: "Aperture", icon: Aperture }, { name: "Bell", icon: Bell },
  { name: "Camera", icon: Camera }, { name: "Cloud", icon: Cloud }, { name: "Compass", icon: Compass }, { name: "Heart", icon: Heart },
  { name: "Home", icon: Home }, { name: "Key", icon: Key }, { name: "Lock", icon: Lock }, { name: "Mail", icon: Mail },
  { name: "MapPin", icon: MapPin }, { name: "Music", icon: Music }, { name: "Phone", icon: Phone }, { name: "Printer", icon: PrinterIcon },
  { name: "Save", icon: Save }, { name: "Search", icon: SearchIcon }, { name: "Send", icon: Send }, { name: "Shield", icon: Shield },
  { name: "ShoppingBag", icon: ShoppingBag }, { name: "ShoppingCart", icon: ShoppingCart }, { name: "Star", icon: Star }, { name: "Sun", icon: Sun },
  { name: "Tag", icon: Tag }, { name: "Terminal", icon: Terminal }, { name: "Ticket", icon: Ticket }, { name: "Trash", icon: Trash },
  { name: "Umbrella", icon: Umbrella }, { name: "User", icon: User }, { name: "Video", icon: Video }, { name: "Volume2", icon: Volume2 },
  { name: "Wifi", icon: Wifi }, { name: "Zap", icon: Zap }, { name: "ZoomIn", icon: ZoomIn }, { name: "ZoomOut", icon: ZoomOut },
  { name: "Target", icon: Target }, { name: "Smile", icon: Smile }, { name: "Snowflake", icon: Snowflake }, { name: "Rocket", icon: Rocket },
  { name: "Radio", icon: Radio }, { name: "Play", icon: Play }, { name: "Pause", icon: Pause }, { name: "Navigation", icon: Navigation },
  { name: "Moon", icon: Moon }, { name: "MessageSquare", icon: MessageSquare }, { name: "Mic", icon: Mic }, { name: "Link", icon: LinkIcon },
  { name: "Headphones", icon: Headphones }, { name: "Globe", icon: Globe }, { name: "Flag", icon: Flag }
];


import { FIFTY_DIAGRAM_TEMPLATES, DIAGRAM_DOMAINS } from "../data/diagramTemplates";

export const DIAGRAM_MODULES = FIFTY_DIAGRAM_TEMPLATES;

export const TEMPLATE_MODULES = [
  {
    name: "En-tête de Facture",
    type: "invoice-header",
    svg: '<svg viewBox="0 0 400 120" width="100%" height="100%" style="overflow: visible;"><rect x="0" y="0" width="400" height="120" rx="8" fill="#f8fafc" stroke="#e2e8f0" stroke-width="1"/><text x="20" y="40" font-family="sans-serif" font-size="24" fill="#0f172a" font-weight="bold">FACTURE</text><text x="20" y="65" font-family="sans-serif" font-size="12" fill="#64748b">N° FAC-2026-001</text><text x="20" y="85" font-family="sans-serif" font-size="12" fill="#64748b">Date : 19/07/2026</text><rect x="250" y="20" width="130" height="80" rx="4" fill="#ffffff" stroke="#cbd5e1" stroke-width="1"/><text x="260" y="45" font-family="sans-serif" font-size="12" fill="#0f172a" font-weight="bold">Client :</text><text x="260" y="65" font-family="sans-serif" font-size="11" fill="#475569">Nom de l\'entreprise</text><text x="260" y="80" font-family="sans-serif" font-size="11" fill="#475569">Adresse complète</text></svg>'
  },
  {
    name: "Bannière Titre",
    type: "title-banner",
    svg: '<svg viewBox="0 0 400 100" width="100%" height="100%" style="overflow: visible;"><rect x="0" y="0" width="400" height="100" rx="12" fill="#3b82f6"/><text x="40" y="50" font-family="sans-serif" font-size="28" fill="#ffffff" font-weight="bold">Titre Principal</text><text x="40" y="75" font-family="sans-serif" font-size="14" fill="#e0e7ff">Sous-titre ou description courte</text></svg>'
  },
  {
    name: "Carte Kanban",
    type: "kanban-card",
    svg: '<svg viewBox="0 0 200 120" width="100%" height="100%" style="overflow: visible;"><rect x="0" y="0" width="200" height="120" rx="8" fill="#ffffff" stroke="#cbd5e1" stroke-width="2"/><rect x="0" y="0" width="8" height="120" fill="#3b82f6" border-top-left-radius="8" border-bottom-left-radius="8" /><text x="20" y="30" font-family="sans-serif" font-size="14" fill="#0f172a" font-weight="bold">Titre de la Tâche</text><text x="20" y="55" font-family="sans-serif" font-size="12" fill="#64748b">Description courte de la tâche</text><rect x="20" y="85" width="60" height="20" rx="10" fill="#dbeafe" /><text x="50" y="99" font-family="sans-serif" font-size="10" fill="#1d4ed8" font-weight="bold" text-anchor="middle">En cours</text><circle cx="170" cy="95" r="12" fill="#94a3b8" /><text x="170" y="99" font-family="sans-serif" font-size="10" fill="#ffffff" font-weight="bold" text-anchor="middle">JD</text></svg>'
  },
  {
    name: "Statistique KPI",
    type: "kpi-card",
    svg: '<svg viewBox="0 0 150 120" width="100%" height="100%" style="overflow: visible;"><rect x="0" y="0" width="150" height="120" rx="12" fill="#ffffff" stroke="#e2e8f0" stroke-width="2" /><circle cx="35" cy="35" r="15" fill="#fce7f3" /><text x="20" y="80" font-family="sans-serif" font-size="32" fill="#0f172a" font-weight="bold">42%</text><text x="20" y="100" font-family="sans-serif" font-size="12" fill="#64748b">Taux de conversion</text></svg>'
  },
  {
    name: "Carte Profil",
    type: "profile-card",
    svg: '<svg viewBox="0 0 200 250" width="100%" height="100%" style="overflow: visible;"><rect x="0" y="0" width="200" height="250" rx="16" fill="#ffffff" stroke="#e2e8f0" stroke-width="1"/><rect x="0" y="0" width="200" height="80" fill="#8b5cf6" border-top-left-radius="16" border-top-right-radius="16"/><circle cx="100" cy="80" r="40" fill="#f1f5f9" stroke="#ffffff" stroke-width="4"/><circle cx="100" cy="70" r="15" fill="#cbd5e1"/><path d="M70,110 Q100,80 130,110 L130,120 L70,120 Z" fill="#cbd5e1"/><text x="100" y="145" font-family="sans-serif" font-size="16" fill="#0f172a" font-weight="bold" text-anchor="middle">Jane Doe</text><text x="100" y="165" font-family="sans-serif" font-size="12" fill="#64748b" text-anchor="middle">Product Manager</text><rect x="40" y="190" width="120" height="30" rx="15" fill="#f8fafc" stroke="#e2e8f0" stroke-width="1"/><text x="100" y="210" font-family="sans-serif" font-size="12" fill="#3b82f6" font-weight="bold" text-anchor="middle">Contacter</text></svg>'
  },
  {
    name: "Tableau de Prix",
    type: "pricing-table",
    svg: '<svg viewBox="0 0 200 300" width="100%" height="100%" style="overflow: visible;"><rect x="0" y="0" width="200" height="300" rx="12" fill="#ffffff" stroke="#cbd5e1" stroke-width="2"/><rect x="0" y="0" width="200" height="8" fill="#10b981" border-top-left-radius="12" border-top-right-radius="12"/><text x="100" y="40" font-family="sans-serif" font-size="16" fill="#0f172a" font-weight="bold" text-anchor="middle">Plan Pro</text><text x="100" y="80" font-family="sans-serif" font-size="32" fill="#10b981" font-weight="bold" text-anchor="middle">29€</text><text x="100" y="100" font-family="sans-serif" font-size="10" fill="#64748b" text-anchor="middle">par mois</text><circle cx="30" cy="140" r="6" fill="#10b981"/><text x="45" y="144" font-family="sans-serif" font-size="12" fill="#334155">Fonctionnalité 1</text><circle cx="30" cy="170" r="6" fill="#10b981"/><text x="45" y="174" font-family="sans-serif" font-size="12" fill="#334155">Fonctionnalité 2</text><circle cx="30" cy="200" r="6" fill="#10b981"/><text x="45" y="204" font-family="sans-serif" font-size="12" fill="#334155">Support prioritaire</text><rect x="30" y="240" width="140" height="35" rx="8" fill="#10b981"/><text x="100" y="262" font-family="sans-serif" font-size="12" fill="#ffffff" font-weight="bold" text-anchor="middle">S\'abonner</text></svg>'
  }
,
  {
    name: "Bloc de Code",
    type: "code-block",
    svg: '<svg viewBox="0 0 400 150" width="100%" height="100%" style="overflow: visible;"><rect x="0" y="0" width="400" height="150" rx="8" fill="#1e293b" /><circle cx="20" cy="20" r="6" fill="#ef4444" /><circle cx="40" cy="20" r="6" fill="#f59e0b" /><circle cx="60" cy="20" r="6" fill="#22c55e" /><text x="20" y="55" font-family="monospace" font-size="14" fill="#cba6f7">function helloWorld() {</text><text x="40" y="85" font-family="monospace" font-size="14" fill="#89b4fa">  console.log("Hello!");</text><text x="20" y="115" font-family="monospace" font-size="14" fill="#a6adc8">}</text></svg>'
  }
];

// Icon Map for dynamic rendering
const IconMap: Record<string, any> = {
  Grid, FileSpreadsheet, Sliders, Users, Calendar, Archive, GraduationCap, ClipboardList, Briefcase, CheckSquare, TrendingUp, Coffee, Clock, GitCompare, AlertTriangle, Apple, Truck, PartyPopper, BookOpen, Receipt
};


export const PREMIUM_FONTS = [
  { name: "Inter (Moderne)", value: "Inter" },
  { name: "Montserrat (Graphique)", value: "Montserrat" },
  { name: "Space Grotesk (Tech)", value: "Space Grotesk" },
  { name: "Poppins (Géométrique)", value: "Poppins" },
  { name: "Raleway (Élégant)", value: "Raleway" },
  { name: "Oswald (Condensé)", value: "Oswald" },
  { name: "Nunito (Arrondi)", value: "Nunito" },
  { name: "Quicksand (Doux)", value: "Quicksand" },
  { name: "Syne (Artistique)", value: "Syne" },
  { name: "Bebas Neue (Impact)", value: "Bebas Neue" },
  { name: "Playfair Display (Luxe)", value: "Playfair Display" },
  { name: "Lora (Éditorial)", value: "Lora" },
  { name: "Cinzel (Royal)", value: "Cinzel" },
  { name: "Merriweather (Chaud)", value: "Merriweather" },
  { name: "Cormorant Garamond (Fin)", value: "Cormorant Garamond" },
  { name: "EB Garamond (Classique)", value: "EB Garamond" },
  { name: "Libre Baskerville (Livre)", value: "Libre Baskerville" },
  { name: "PT Serif (Sérieux)", value: "PT Serif" },
  { name: "DM Serif Display (Poster)", value: "DM Serif Display" },
  { name: "Abril Fatface (Retro Luxe)", value: "Abril Fatface" },
  { name: "Caveat (Manuscrit)", value: "Caveat" },
  { name: "Dancing Script (Élégant Cursive)", value: "Dancing Script" },
  { name: "Pacifico (Fun Retro)", value: "Pacifico" },
  { name: "Great Vibes (Mariage & Calligraphie)", value: "Great Vibes" },
  { name: "Sacramento (Fine Cursive)", value: "Sacramento" },
  { name: "Satisfy (Fluide)", value: "Satisfy" },
  { name: "Alex Brush (Plume Cursive)", value: "Alex Brush" },
  { name: "Allura (Romantique)", value: "Allura" },
  { name: "Marck Script (Scribble)", value: "Marck Script" },
  { name: "Reenie Beanie (Crayon)", value: "Reenie Beanie" },
  { name: "Kaushan Script (Pinceau)", value: "Kaushan Script" },
  { name: "Yellowtail (Vintage Script)", value: "Yellowtail" },
  { name: "Parisienne (Plume Parisienne)", value: "Parisienne" },
  { name: "Lobster (Vintage)", value: "Lobster" },
  { name: "Righteous (Retro Wave)", value: "Righteous" },
  { name: "Fredoka (Enfant)", value: "Fredoka" },
  { name: "Comfortaa (Futuriste)", value: "Comfortaa" },
  { name: "Ultra (Ultra Gras)", value: "Ultra" },
  { name: "Cinzel Decorative (Orné)", value: "Cinzel Decorative" },
  { name: "JetBrains Mono (Tech Code)", value: "JetBrains Mono" },
];

export const PREMIUM_STYLED_FONTS = [
  { name: "Or Impérial", desc: "Cinzel doré somptueux", config: { text: "Or Impérial", fontFamily: "Cinzel", color: "linear-gradient(135deg, #bf953f 0%, #fcf6ba 50%, #b38728 100%)", fontWeight: "bold", fontSize: 28 } },
  { name: "Sunset Neon", desc: "Space Grotesk dégradé chaud", config: { text: "Sunset Neon", fontFamily: "Space Grotesk", color: "linear-gradient(135deg, #ff416c, #ff4b2b)", fontWeight: "bold", fontSize: 28 } },
  { name: "Nordic Aurora", desc: "Syne vert aurore boréale", config: { text: "Nordic Aurora", fontFamily: "Syne", color: "linear-gradient(135deg, #2193b0, #6dd5ed)", fontWeight: "bold", fontSize: 30 } },
  { name: "Cyberpunk Pink", desc: "Righteous néon magenta", config: { text: "Cyber Neon", fontFamily: "Righteous", color: "linear-gradient(135deg, #f107a3, #07f1ea)", fontWeight: "bold", fontSize: 26 } },
  { name: "Royal Emerald", desc: "Lora vert émeraude riche", config: { text: "Royal Emerald", fontFamily: "Lora", color: "linear-gradient(135deg, #11998e, #38ef7d)", fontWeight: "bold", fontStyle: "italic", fontSize: 26 } },
  { name: "Vogue Classic", desc: "Playfair Display haute couture", config: { text: "VOGUE STYLE", fontFamily: "Playfair Display", color: "#0f172a", fontWeight: "bold", fontStyle: "italic", fontSize: 28 } },
  { name: "Bestseller Novel", desc: "Merriweather classique", config: { text: "Le Roman d'un Soir", fontFamily: "Merriweather", color: "#2d3748", fontWeight: "normal", fontSize: 22 } },
  { name: "Vintage Sepia", desc: "EB Garamond historique", config: { text: "Édition Limitée", fontFamily: "EB Garamond", color: "#4a3728", fontWeight: "normal", fontStyle: "italic", fontSize: 24 } },
  { name: "Luxe Minimal", desc: "Montserrat noir majestueux", config: { text: "MINIMAL LUXE", fontFamily: "Montserrat", color: "#1e293b", fontWeight: "bold", fontSize: 24 } },
  { name: "Royal Wedding", desc: "Great Vibes calligraphie", config: { text: "Invitation Royale", fontFamily: "Great Vibes", color: "linear-gradient(135deg, #8e2de2, #4a00e0)", fontWeight: "normal", fontSize: 32 } },
  { name: "Gamer Tech", desc: "JetBrains Mono néon vert", config: { text: "SYSTEM_ONLINE", fontFamily: "JetBrains Mono", color: "#10b981", fontWeight: "bold", fontSize: 20 } },
  { name: "Futuristic Glow", desc: "Comfortaa turquoise futur", config: { text: "NEO VISION", fontFamily: "Comfortaa", color: "#06b6d4", fontWeight: "bold", fontSize: 24 } },
  { name: "Urban Underground", desc: "Bebas Neue lettres d'impact", config: { text: "STREET CULTURE", fontFamily: "Bebas Neue", color: "#0f172a", fontWeight: "bold", fontSize: 32 } },
  { name: "High Contrast", desc: "Abril Fatface poster lourd", config: { text: "POSTER ART", fontFamily: "Abril Fatface", color: "#ef4444", fontWeight: "bold", fontSize: 34 } },
  { name: "Steel Industrial", desc: "Oswald métal robuste", config: { text: "HEAVY INDUSTRY", fontFamily: "Oswald", color: "#475569", fontWeight: "bold", fontSize: 28 } },
  { name: "Sweet Candy", desc: "Fredoka dégradé sucré", config: { text: "Bonbon Doux", fontFamily: "Fredoka", color: "linear-gradient(135deg, #ff007f, #ffaa00)", fontWeight: "bold", fontSize: 26 } },
  { name: "Cosmic Nebula", desc: "Poppins dégradé galaxie", config: { text: "Galaxie Perdue", fontFamily: "Poppins", color: "linear-gradient(135deg, #3a1c71, #d76d77, #ffaf7b)", fontWeight: "bold", fontSize: 24 } },
  { name: "Retro Beach", desc: "Pacifico vagues lilas", config: { text: "Beach Club", fontFamily: "Pacifico", color: "#8b5cf6", fontWeight: "normal", fontSize: 28 } },
  { name: "Chubby Happy", desc: "Fredoka peluche souriante", config: { text: "Joie Créative", fontFamily: "Fredoka", color: "#f59e0b", fontWeight: "bold", fontSize: 28 } },
  { name: "Dreamy Clouds", desc: "Quicksand doux & rêveur", config: { text: "Rêve Bleu", fontFamily: "Quicksand", color: "#3b82f6", fontWeight: "bold", fontSize: 22 } },
  { name: "Natural Note", desc: "Caveat écriture manuscrite", config: { text: "Une note rapide...", fontFamily: "Caveat", color: "#1e3a8a", fontWeight: "normal", fontSize: 26 } },
  { name: "Chic Script", desc: "Sacramento filigrane or", config: { text: "Chic & Époustouflant", fontFamily: "Sacramento", color: "#b38728", fontWeight: "normal", fontSize: 30 } },
  { name: "Cursive Playball", desc: "Playball sport retro", config: { text: "La Grande Victoire", fontFamily: "Playball", color: "#b91c1c", fontWeight: "normal", fontSize: 26 } },
  { name: "Bold Lobster", desc: "Lobster enseigne vintage", config: { text: "Café de Paris", fontFamily: "Lobster", color: "#ea580c", fontWeight: "normal", fontSize: 28 } },
  { name: "Artisan Fine", desc: "Cormorant Garamond or", config: { text: "Maison Dorée", fontFamily: "Cormorant Garamond", color: "#bf953f", fontWeight: "bold", fontStyle: "italic", fontSize: 24 } },
  { name: "Trust Builder", desc: "Raleway bleu d'affaires", config: { text: "ALLIANCE PRO", fontFamily: "Raleway", color: "#1e3a8a", fontWeight: "bold", fontSize: 22 } },
  { name: "Sturdy Book", desc: "Libre Baskerville sérieux", config: { text: "Le Savoir Partagé", fontFamily: "Libre Baskerville", color: "#1e293b", fontWeight: "bold", fontSize: 20 } },
  { name: "News Reporter", desc: "PT Serif droit & informatif", config: { text: "COMMUNIQUÉ OFFICIEL", fontFamily: "PT Serif", color: "#0f172a", fontWeight: "bold", fontSize: 18 } },
  { name: "Clean Geometric", desc: "Inter neutre absolu", config: { text: "STRUCTURE & DESIGN", fontFamily: "Inter", color: "#334155", fontWeight: "bold", fontSize: 20 } },
  { name: "Poster Heavy", desc: "DM Serif affiche d'art", config: { text: "EXPOSITION D'ART", fontFamily: "DM Serif Display", color: "#7f1d1d", fontWeight: "normal", fontSize: 32 } },
];

interface CanvaProPanelProps {
  activePageIndex: number;
  totalPages?: number;
  selectedBlockId: string | null;
  onAddTextBox: (type: string) => void;
  onAddShape: (shapeType: string, svgMarkup: string) => void;
  onAddImage: (base64Data: string) => void;
  onUpdateBlockStyle: (styleKey: string, styleValue: string) => void;
  selectedBlockType: "text" | "shape" | "image" | "table" | null;
  pageBackground?: string;
  onUpdatePageBackground?: (color: string) => void;
  onAddTable?: (type: string, targetPageIdx?: number) => void;
  selectedBlockContent?: string;
  onEditTableMode?: () => void;
  smartDocument?: SmartDocument;
  onUpdateStyle?: (settings: DocumentStyleSettings) => void;
  onTriggerSave?: () => void;
  onChangeDocument?: (doc: SmartDocument) => void;
}

export default function CanvaProPanel({
  activePageIndex,
  totalPages = 1,
  selectedBlockId,
  onAddTextBox,
  onAddShape,
  onAddImage,
  onUpdateBlockStyle,
  selectedBlockType,
  pageBackground = "#ffffff",
  onUpdatePageBackground,
  onAddTable,
  selectedBlockContent,
  onEditTableMode,
  smartDocument,
  onUpdateStyle,
  onTriggerSave,
  onChangeDocument,
}: CanvaProPanelProps) {
  const { t } = useTranslation();
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedDomain, setSelectedDomain] = useState<string>("Tous les domaines");
  const selectedElement = smartDocument?.elements?.find(e => e.id === selectedBlockId);
  const currentRadius = selectedElement?.borderRadius !== undefined ? selectedElement.borderRadius : 0;
  const currentOpacity = selectedElement?.opacity !== undefined ? selectedElement.opacity : 100;
  const [activeSubTab, setActiveSubTab] = useState<"elements" | "dimensions" | "icons" | "diagrams" | "templates" | "text" | "upload" | "style" | "table" | "format" | "smart-styles">("elements");
  const [tableTargetPageIndex, setTableTargetPageIndex] = useState<number>(activePageIndex);

  // Galerie & Automatic Background Removal State
  interface GalleryItem {
    id: string;
    originalUrl: string;
    currentUrl: string;
    name: string;
    isBgRemoved: boolean;
    transparentSubjectUrl?: string;
  }

  const [gallery, setGallery] = useState<GalleryItem[]>([]);
  const [bgRemoveMode, setBgRemoveMode] = useState<'auto' | 'white' | 'dark' | 'chroma-green' | 'chroma-blue' | 'subject'>('subject');
  const [bgRemoveTolerance, setBgRemoveTolerance] = useState<number>(35);
  const [bgProtectInterior, setBgProtectInterior] = useState<boolean>(true);
  const [bgFeather, setBgFeather] = useState<number>(1.5);
  const [autoRemoveBgOnUpload, setAutoRemoveBgOnUpload] = useState<boolean>(false);
  const [processingImageId, setProcessingImageId] = useState<string | null>(null);
  const [selectingBgForItemId, setSelectingBgForItemId] = useState<string | null>(null);

  const PRESET_BACKGROUNDS = [
    {
      name: "Studio Flou Lumineux",
      url: "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='800' height='600'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0%' stop-color='%23f1f5f9'/><stop offset='50%' stop-color='%23e2e8f0'/><stop offset='100%' stop-color='%23cbd5e1'/></linearGradient></defs><rect width='100%' height='100%' fill='url(%23g)'/></svg>"
    },
    {
      name: "Gradient Émeraude Pro",
      url: "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='800' height='600'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0%' stop-color='%23064e3b'/><stop offset='50%' stop-color='%23047857'/><stop offset='100%' stop-color='%2310b981'/></linearGradient></defs><rect width='100%' height='100%' fill='url(%23g)'/></svg>"
    },
    {
      name: "Studio Sombre Chic",
      url: "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='800' height='600'><defs><radialGradient id='g' cx='50%' cy='50%' r='70%'><stop offset='0%' stop-color='%23334155'/><stop offset='100%' stop-color='%230f172a'/></radialGradient></defs><rect width='100%' height='100%' fill='url(%23g)'/></svg>"
    },
    {
      name: "Papier Texture Douce",
      url: "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='800' height='600'><rect width='100%' height='100%' fill='%23fafaf9'/><circle cx='400' cy='300' r='350' fill='%23f5f5f4' opacity='0.8'/></svg>"
    }
  ];

  React.useEffect(() => {
    setTableTargetPageIndex(activePageIndex);
  }, [activePageIndex]);
  
  React.useEffect(() => {
    if (selectedBlockType === "table") setActiveSubTab("table");
    else if (selectedBlockType === "text" && activeSubTab !== "text" && activeSubTab !== "dimensions") setActiveSubTab("text");
    else if (selectedBlockType && activeSubTab !== "style" && activeSubTab !== "text" && activeSubTab !== "table" && activeSubTab !== "dimensions") setActiveSubTab("dimensions");
    else if (selectedBlockType && activeSubTab === "table") setActiveSubTab("style");
  }, [selectedBlockType]);

  // Flowchart SVG Templates
  const flowchartShapes = [
    {
      name: "Hexagone Logigramme",
      type: "hexagon-flow",
      svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="25,10 75,10 95,50 75,90 25,90 5,50" fill="#3b82f6" stroke="#1d4ed8" stroke-width="2" /></svg>`
    },
    {
      name: "Capsule Arrondie",
      type: "capsule-flow",
      svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><rect x="5" y="20" width="90" height="60" rx="30" ry="30" fill="#10b981" stroke="#047857" stroke-width="2" /></svg>`
    },
    {
      name: "Rectangle",
      type: "rectangle-flow",
      svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><rect x="5" y="10" width="90" height="80" rx="6" fill="#f59e0b" stroke="#d97706" stroke-width="2" /></svg>`
    },
    {
      name: "Losange (Décision)",
      type: "diamond-flow",
      svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="50,5 95,50 50,95 5,50" fill="#ef4444" stroke="#b91c1c" stroke-width="2" /></svg>`
    },
    {
      name: "Document Vague",
      type: "wave-card-flow",
      svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><path d="M 5,10 L 95,10 L 95,75 Q 72.5,90 50,75 Q 27.5,60 5,75 Z" fill="#8b5cf6" stroke="#6d28d9" stroke-width="2" /></svg>`
    },
    {
      name: "Parallélogramme",
      type: "parallelogram-flow",
      svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="25,15 95,15 75,85 5,85" fill="#ec4899" stroke="#be185d" stroke-width="2" /></svg>`
    }
  ];

  // Speech Bubbles SVG Templates
  const textBubbles = [
    {
      name: "Bulle Rectangulaire",
      type: "bubble-rect",
      svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><path d="M 10,10 L 90,10 A 8,8 0 0,1 98,18 L 98,68 A 8,8 0 0,1 90,76 L 45,76 L 25,95 L 30,76 L 10,76 A 8,8 0 0,1 2,68 L 2,18 A 8,8 0 0,1 10,10 Z" fill="#1e293b" stroke="#0f172a" stroke-width="2" /></svg>`
    },
    {
      name: "Bulle Ovale",
      type: "bubble-oval",
      svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><path d="M 50,10 C 78,10 98,25 98,45 C 98,65 78,80 50,80 C 40,80 30,92 18,97 C 22,88 22,83 18,78 C 8,72 2,60 2,45 C 2,25 22,10 50,10 Z" fill="#334155" stroke="#1e293b" stroke-width="2" /></svg>`
    },
    {
      name: "Nuage Rêve",
      type: "bubble-cloud",
      svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><path d="M 22,65 C 12,65 7,55 12,45 C 7,35 17,25 25,30 C 30,15 45,12 55,20 C 65,12 80,15 83,25 C 93,25 98,35 93,45 C 98,55 88,65 78,65 C 80,73 73,78 68,73 C 63,82 50,82 45,73 C 38,78 30,78 25,73 C 15,78 7,75 12,65 Z" fill="#f1f5f9" stroke="#cbd5e1" stroke-width="2" /></svg>`
    },
    {
      name: "Bulle Carrée",
      type: "bubble-square",
      svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><path d="M 5,5 L 95,5 L 95,75 L 40,75 L 20,95 L 20,75 L 5,75 Z" fill="#0284c7" stroke="#0369a1" stroke-width="2" /></svg>`
    }
  ];

  // Lines
  const lineShapes = [
    {
      name: "Ligne Continue",
      type: "line-solid",
      svg: `<svg viewBox="0 0 100 20" width="100%" height="100%" style="overflow: visible;"><line x1="2" y1="10" x2="98" y2="10" stroke="#1e293b" stroke-width="6" stroke-linecap="round" /></svg>`
    },
    {
      name: "Ligne Pointillée",
      type: "line-dashed",
      svg: `<svg viewBox="0 0 100 20" width="100%" height="100%" style="overflow: visible;"><line x1="2" y1="10" x2="98" y2="10" stroke="#1e293b" stroke-width="6" stroke-dasharray="10,10" stroke-linecap="round" /></svg>`
    },
    {
      name: "Ligne Fine Pointillée",
      type: "line-dotted",
      svg: `<svg viewBox="0 0 100 20" width="100%" height="100%" style="overflow: visible;"><line x1="2" y1="10" x2="98" y2="10" stroke="#1e293b" stroke-width="6" stroke-dasharray="2,8" stroke-linecap="round" /></svg>`
    },
    {
      name: "Flèche Directionnelle",
      type: "line-arrow",
      svg: `<svg viewBox="0 0 100 20" width="100%" height="100%" style="overflow: visible;"><line x1="2" y1="10" x2="88" y2="10" stroke="#1e293b" stroke-width="5" stroke-linecap="round" /><polygon points="84,2 98,10 84,18" fill="#1e293b" /></svg>`
    },
    {
      name: "Double Flèche",
      type: "line-double-arrow",
      svg: `<svg viewBox="0 0 100 20" width="100%" height="100%" style="overflow: visible;"><polygon points="16,2 2,10 16,18" fill="#1e293b" /><line x1="12" y1="10" x2="88" y2="10" stroke="#1e293b" stroke-width="5" /><polygon points="84,2 98,10 84,18" fill="#1e293b" /></svg>`
    }
  ];

  // Base Shapes
  const baseShapes = [
    {
      name: "Trapèze",
      type: "trapezoid",
      svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="20,10 80,10 98,90 2,90" fill="#f43f5e" stroke="#be185d" stroke-width="2" /></svg>`
    },
    {
      name: "Bouclier",
      type: "shield",
      svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><path d="M 10,10 L 90,10 L 90,50 C 90,75 50,95 50,95 C 50,95 10,75 10,50 Z" fill="#84cc16" stroke="#4d7c0f" stroke-width="2" /></svg>`
    },
    {
      name: "Arche Ronde",
      type: "arch",
      svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><path d="M 10,90 L 10,40 A 40,40 0 0,1 90,40 L 90,90 Z" fill="#a855f7" stroke="#7e22ce" stroke-width="2" /></svg>`
    },
    {
      name: "Triangle Angle",
      type: "triangle",
      svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="10,10 90,90 10,90" fill="#06b6d4" stroke="#0891b2" stroke-width="2" /></svg>`
    }
  ];

  // Polygons
  const polygons = [
    {
      name: "Pentagone",
      type: "pentagon",
      svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="50,5 98,40 80,95 20,95 2,40" fill="#6366f1" stroke="#4338ca" stroke-width="2" /></svg>`
    },
    {
      name: "Hexagone Régulier",
      type: "hexagon-reg",
      svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="50,2 93,27 93,77 50,98 7,77 7,27" fill="#14b8a6" stroke="#0f766e" stroke-width="2" /></svg>`
    },
    {
      name: "Octogone",
      type: "octagon",
      svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="29,2 71,2 98,29 98,71 71,98 29,98 2,71 2,29" fill="#e11d48" stroke="#9f1239" stroke-width="2" /></svg>`
    }
  ];

  // Stars
  const stars = [
    {
      name: "Étoile 4 Points",
      type: "star-4",
      svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><path d="M 50,2 Q 50,50 98,50 Q 50,50 50,98 Q 50,50 2,50 Q 50,50 50,2 Z" fill="#fbbf24" stroke="#d97706" stroke-width="2" /></svg>`
    },
    {
      name: "Étoile Classique",
      type: "star-5",
      svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><polygon points="50,2 63,37 100,37 70,59 82,97 50,74 18,97 30,59 0,37 37,37" fill="#f59e0b" stroke="#b45309" stroke-width="2" /></svg>`
    },
    {
      name: "Étoile 8 Points",
      type: "star-8",
      svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><path d="M 50,2 L 60,37 L 95,27 L 70,50 L 95,73 L 60,63 L 50,98 L 40,63 L 5,73 L 30,50 L 5,27 L 40,37 Z" fill="#ea580c" stroke="#c2410c" stroke-width="2" /></svg>`
    }
  ];

  // Champs de Formulaire (Interactive Mock Fields)
  const formFields = [
    {
      name: "Champ Saisie Texte",
      type: "form-text",
      svg: `<svg viewBox="0 0 200 40" width="100%" height="100%" style="overflow: visible;"><rect x="2" y="2" width="196" height="36" rx="6" fill="#f8fafc" stroke="#3b82f6" stroke-width="2" /><text x="12" y="24" font-family="Inter, sans-serif" font-size="11" font-weight="500" fill="#94a3b8">Entrez votre texte...</text></svg>`
    },
    {
      name: "Case à cocher Coché",
      type: "form-checkbox-checked",
      svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><rect x="10" y="10" width="80" height="80" rx="15" fill="#10b981" stroke="#047857" stroke-width="3" /><path d="M30,50 L45,65 L70,35" fill="none" stroke="#ffffff" stroke-width="10" stroke-linecap="round" stroke-linejoin="round" /></svg>`
    },
    {
      name: "Case à cocher Vide",
      type: "form-checkbox-empty",
      svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><rect x="10" y="10" width="80" height="80" rx="15" fill="#f8fafc" stroke="#cbd5e1" stroke-width="6" /></svg>`
    },
    {
      name: "Bouton Radio Sélectionné",
      type: "form-radio-selected",
      svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><circle cx="50" cy="50" r="40" fill="#f8fafc" stroke="#3b82f6" stroke-width="6" /><circle cx="50" cy="50" r="20" fill="#3b82f6" /></svg>`
    },
    {
      name: "Bouton Radio Vide",
      type: "form-radio-empty",
      svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><circle cx="50" cy="50" r="40" fill="#f8fafc" stroke="#cbd5e1" stroke-width="6" /></svg>`
    },
    {
      name: "Zone Signature Manuscrite",
      type: "form-signature",
      svg: `<svg viewBox="0 0 200 60" width="100%" height="100%" style="overflow: visible;"><line x1="10" y1="50" x2="190" y2="50" stroke="#475569" stroke-width="2" stroke-dasharray="4,4" /><text x="15" y="44" font-family="Georgia, serif" font-size="28" fontStyle="italic" font-weight="bold" fill="#2563eb">X</text><path d="M40,35 Q60,15 80,35 T120,25 T160,35 T180,20" fill="none" stroke="#1d4ed8" stroke-width="2.5" stroke-linecap="round" /><text x="120" y="58" font-family="Inter, sans-serif" font-size="8" fill="#94a3b8">Signature autorisée</text></svg>`
    },
    {
      name: "Sélecteur de Date",
      type: "form-date",
      svg: `<svg viewBox="0 0 200 40" width="100%" height="100%" style="overflow: visible;"><rect x="2" y="2" width="196" height="36" rx="6" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2" /><text x="12" y="24" font-family="Inter, sans-serif" font-size="11" font-weight="500" fill="#64748b">JJ / MM / AAAA</text><rect x="164" y="8" width="24" height="24" rx="4" fill="#e2e8f0" /><rect x="169" y="14" width="14" height="12" fill="none" stroke="#475569" stroke-width="1.5" /><line x1="173" y1="12" x2="173" y2="15" stroke="#475569" stroke-width="1.5" /><line x1="179" y1="12" x2="179" y2="15" stroke="#475569" stroke-width="1.5" /></svg>`
    },
    {
      name: "Liste Déroulante",
      type: "form-dropdown",
      svg: `<svg viewBox="0 0 200 40" width="100%" height="100%" style="overflow: visible;"><rect x="2" y="2" width="196" height="36" rx="6" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2" /><text x="12" y="24" font-family="Inter, sans-serif" font-size="11" font-weight="500" fill="#64748b">Sélectionnez une option...</text><polygon points="175,17 181,23 187,17" fill="#475569" /></svg>`
    }
  ];

  // Tampons & Badges Professionnels (imported from stamps.ts)
  // Icônes Utilitaires & Réseaux Sociaux
  const utilityIcons = [
    {
      name: "Icône Téléphone",
      type: "icon-phone",
      svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><circle cx="50" cy="50" r="45" fill="#3b82f6" /><path d="M40,30 C38,30 35,32 35,35 C35,48 45,65 58,70 C62,71 65,70 67,68 L72,62 C73,61 73,59 71,58 L60,52 C59,51 57,52 56,53 L52,57 C47,54 44,50 42,45 L46,41 C47,40 47,38 46,37 L40,31 C39,30 39,30 40,30 Z" fill="#ffffff" /></svg>`
    },
    {
      name: "Icône E-mail",
      type: "icon-email",
      svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><circle cx="50" cy="50" r="45" fill="#eab308" /><rect x="25" y="32" width="50" height="36" rx="4" fill="#ffffff" /><path d="M25,36 L50,52 L75,36" fill="none" stroke="#eab308" stroke-width="4" stroke-linejoin="round" /></svg>`
    },
    {
      name: "Icône Localisation",
      type: "icon-pin",
      svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><circle cx="50" cy="50" r="45" fill="#ef4444" /><path d="M50,22 C37,22 28,31 28,43 C28,58 50,78 50,78 C50,78 72,58 72,43 C72,31 63,22 50,22 Z M50,51 C45,51 41,47 41,42 C41,37 45,33 50,33 C55,33 59,37 59,42 C59,47 55,51 50,51 Z" fill="#ffffff" /></svg>`
    },
    {
      name: "Icône Globe Site",
      type: "icon-globe",
      svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><circle cx="50" cy="50" r="45" fill="#6366f1" /><circle cx="50" cy="50" r="28" fill="none" stroke="#ffffff" stroke-width="4" /><ellipse cx="50" cy="50" rx="14" ry="28" fill="none" stroke="#ffffff" stroke-width="4" /><line x1="15" y1="50" x2="85" y2="50" stroke="#ffffff" stroke-width="4" /><line x1="22" y1="30" x2="78" y2="30" stroke="#ffffff" stroke-width="3" /><line x1="22" y1="70" x2="78" y2="70" stroke="#ffffff" stroke-width="3" /></svg>`
    }
  ];

  // Cadres, Ornements & Séparateurs
  const decorativeElements = [
    {
      name: "Cadre Certificat Or",
      type: "frame-certificate",
      svg: `<svg viewBox="0 0 200 140" width="100%" height="100%" style="overflow: visible;"><rect x="4" y="4" width="192" height="132" fill="none" stroke="#b45309" stroke-width="4" /><rect x="10" y="10" width="180" height="120" fill="none" stroke="#fef3c7" stroke-width="1.5" /><rect x="14" y="14" width="172" height="112" fill="none" stroke="#b45309" stroke-width="1" /><rect x="2" y="2" width="14" height="14" fill="#78350f" /><rect x="184" y="2" width="14" height="14" fill="#78350f" /><rect x="2" y="124" width="14" height="14" fill="#78350f" /><rect x="184" y="124" width="14" height="14" fill="#78350f" /></svg>`
    },
    {
      name: "Séparateur Royal",
      type: "divider-royal",
      svg: `<svg viewBox="0 0 200 20" width="100%" height="100%" style="overflow: visible;"><line x1="5" y1="10" x2="195" y2="10" stroke="#bf953f" stroke-width="1.5" /><polygon points="100,2 105,10 100,18 95,10" fill="#bf953f" /><circle cx="85" cy="10" r="3" fill="#bf953f" /><circle cx="115" cy="10" r="3" fill="#bf953f" /></svg>`
    },
    {
      name: "Cadre Simple Minimal",
      type: "frame-simple",
      svg: `<svg viewBox="0 0 200 140" width="100%" height="100%" style="overflow: visible;"><rect x="6" y="6" width="188" height="128" fill="none" stroke="#1e293b" stroke-width="2" /><rect x="12" y="12" width="176" height="116" fill="none" stroke="#94a3b8" stroke-width="0.5" /></svg>`
    },
    {
      name: "Cadre Classique Baroque",
      type: "frame-baroque",
      svg: `<svg viewBox="0 0 200 140" width="100%" height="100%" style="overflow: visible;"><rect x="6" y="6" width="188" height="128" fill="none" stroke="#7c2d12" stroke-width="3" /><rect x="12" y="12" width="176" height="116" fill="none" stroke="#d97706" stroke-width="1" /><path d="M6,16 L16,6 M194,16 L184,6 M6,124 L16,134 M194,124 L184,134" stroke="#7c2d12" stroke-width="3" /><circle cx="16" cy="16" r="4" fill="#d97706" /><circle cx="184" cy="16" r="4" fill="#d97706" /><circle cx="16" cy="124" r="4" fill="#d97706" /><circle cx="184" cy="124" r="4" fill="#d97706" /></svg>`
    },
    {
      name: "Cadre Moderne Art Déco",
      type: "frame-artdeco",
      svg: `<svg viewBox="0 0 200 140" width="100%" height="100%" style="overflow: visible;"><rect x="8" y="8" width="184" height="124" fill="none" stroke="#111827" stroke-width="2.5" /><rect x="14" y="14" width="172" height="112" fill="none" stroke="#b45309" stroke-width="1.5" /><path d="M4,4 L24,4 L24,24 M176,4 L196,4 L196,24 M4,136 L24,136 L24,116 M176,136 L196,136 L196,116" fill="none" stroke="#111827" stroke-width="2" /></svg>`
    },
    {
      name: "Cadre Double Ligne Fin",
      type: "frame-double-fine",
      svg: `<svg viewBox="0 0 200 140" width="100%" height="100%" style="overflow: visible;"><rect x="6" y="6" width="188" height="128" fill="none" stroke="#475569" stroke-width="1.5" /><rect x="10" y="10" width="180" height="120" fill="none" stroke="#475569" stroke-width="0.75" /></svg>`
    },
    {
      name: "Séparateur Floral",
      type: "divider-floral",
      svg: `<svg viewBox="0 0 200 20" width="100%" height="100%" style="overflow: visible;"><line x1="10" y1="10" x2="190" y2="10" stroke="#059669" stroke-width="1.5" /><path d="M90,10 C93,5 97,5 100,10 C103,5 107,5 110,10 C107,15 103,15 100,10 C97,15 93,15 90,10 Z" fill="#059669" /><path d="M75,10 Q80,2 85,10 M125,10 Q120,2 115,10" fill="none" stroke="#059669" stroke-width="1.5" stroke-linecap="round" /></svg>`
    },
    {
      name: "Séparateur Géométrique",
      type: "divider-geo",
      svg: `<svg viewBox="0 0 200 20" width="100%" height="100%" style="overflow: visible;"><line x1="5" y1="10" x2="195" y2="10" stroke="#0f172a" stroke-width="1" /><polygon points="100,4 106,10 100,16 94,10" fill="#0f172a" /><polygon points="80,6 84,10 80,14 76,10" fill="none" stroke="#0f172a" stroke-width="1" /><polygon points="120,6 124,10 120,14 116,10" fill="none" stroke="#0f172a" stroke-width="1" /></svg>`
    },
    {
      name: "Coin Fleur-de-Lys",
      type: "corner-fleurdelys",
      svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><path d="M10,40 L10,10 L40,10 M10,10 C15,18 20,20 28,28 C20,20 18,15 10,10 Z" fill="none" stroke="#d97706" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /><circle cx="28" cy="28" r="3" fill="#d97706" /></svg>`
    },
    {
      name: "Coin Classique",
      type: "corner-classic",
      svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><path d="M5,50 L5,5 L50,5" fill="none" stroke="#1e293b" stroke-width="2" /><path d="M12,35 L12,12 L35,12" fill="none" stroke="#475569" stroke-width="1" /><path d="M5,5 Q18,18 25,25 Q18,32 5,45" fill="none" stroke="#1e293b" stroke-width="1.5" /></svg>`
    },
    {
      name: "Cadre Pointillé",
      type: "frame-dotted",
      svg: `<svg viewBox="0 0 200 140" width="100%" height="100%" style="overflow: visible;"><rect x="6" y="6" width="188" height="128" fill="none" stroke="#2563eb" stroke-width="2" stroke-dasharray="2,3" /></svg>`
    },
    {
      name: "Cadre Grec Antique",
      type: "frame-greek",
      svg: `<svg viewBox="0 0 200 140" width="100%" height="100%" style="overflow: visible;"><rect x="8" y="8" width="184" height="124" fill="none" stroke="#0f172a" stroke-width="1.5" /><path d="M8,8 H20 V20 H14 V14 H8 Z M192,8 H180 V20 H186 V14 H192 Z M8,132 H20 V120 H14 V126 H8 Z M192,132 H180 V120 H186 V126 H192 Z" fill="#0f172a" /></svg>`
    },
    {
      name: "Séparateur Étoilé",
      type: "divider-star",
      svg: `<svg viewBox="0 0 200 20" width="100%" height="100%" style="overflow: visible;"><line x1="10" y1="10" x2="80" y2="10" stroke="#bf953f" stroke-width="1.5" /><line x1="120" y1="10" x2="190" y2="10" stroke="#bf953f" stroke-width="1.5" /><polygon points="100,2 103,9 110,10 105,14 107,21 100,17 93,21 95,14 90,10 97,9" fill="#bf953f" /><polygon points="88,5 90,10 95,11 91,14 92,19 88,16 84,19 85,14 81,11 86,10" fill="#bf953f" opacity="0.7" /><polygon points="112,5 114,10 119,11 115,14 116,19 112,16 108,19 109,14 105,11 110,10" fill="#bf953f" opacity="0.7" /></svg>`
    },
    {
      name: "Séparateur Vague",
      type: "divider-wave",
      svg: `<svg viewBox="0 0 200 20" width="100%" height="100%" style="overflow: visible;"><path d="M10,10 Q32.5,2 55,10 T100,10 T145,10 T190,10" fill="none" stroke="#0891b2" stroke-width="2" stroke-linecap="round" /></svg>`
    },
    {
      name: "Cadre Tech / Cyber",
      type: "frame-tech",
      svg: `<svg viewBox="0 0 200 140" width="100%" height="100%" style="overflow: visible;"><path d="M25,8 H8 V25 M175,8 H192 V25 M25,132 H8 V115 M175,132 H192 V115" fill="none" stroke="#0284c7" stroke-width="3" stroke-linecap="square" /><rect x="14" y="14" width="172" height="112" fill="none" stroke="#0ea5e9" stroke-width="0.75" stroke-dasharray="10,5" /></svg>`
    },
    {
      name: "Cadre Vintage Rose",
      type: "frame-vintage",
      svg: `<svg viewBox="0 0 200 140" width="100%" height="100%" style="overflow: visible;"><rect x="12" y="12" width="176" height="116" fill="none" stroke="#881337" stroke-width="2" /><path d="M12,24 Q6,18 12,12 Q18,6 24,12 M188,24 Q194,18 188,12 Q182,6 176,12 M12,116 Q6,122 12,128 Q18,134 24,128 M188,116 Q194,122 188,128 Q182,134 176,128" fill="none" stroke="#881337" stroke-width="2" /></svg>`
    },
    {
      name: "Séparateur Pointillé",
      type: "divider-dotted-double",
      svg: `<svg viewBox="0 0 200 20" width="100%" height="100%" style="overflow: visible;"><line x1="5" y1="7" x2="195" y2="7" stroke="#475569" stroke-width="1.5" stroke-dasharray="2,3" /><line x1="5" y1="13" x2="195" y2="13" stroke="#475569" stroke-width="1.5" stroke-dasharray="2,3" /><circle cx="100" cy="10" r="5" fill="#475569" stroke="#ffffff" stroke-width="1.5" /></svg>`
    },
    {
      name: "Ornement En-tête",
      type: "ornament-header",
      svg: `<svg viewBox="0 0 200 30" width="100%" height="100%" style="overflow: visible;"><path d="M10,15 Q50,0 100,25 Q150,0 190,15" fill="none" stroke="#b45309" stroke-width="1.5" stroke-linecap="round" /><path d="M30,22 Q100,5 170,22" fill="none" stroke="#d97706" stroke-width="0.75" /><circle cx="100" cy="12" r="3" fill="#b45309" /></svg>`
    },
    {
      name: "Cadre Coins Évidés",
      type: "frame-hollow-corners",
      svg: `<svg viewBox="0 0 200 140" width="100%" height="100%" style="overflow: visible;"><path d="M20,6 H180 A14,14 0 0,1 194,20 V120 A14,14 0 0,1 180,134 H20 A14,14 0 0,1 6,120 V20 A14,14 0 0,1 20,6 Z" fill="none" stroke="#0284c7" stroke-width="2" /><path d="M24,10 H176 A10,10 0 0,1 186,20 V120 A10,10 0 0,1 176,130 H24 A10,10 0 0,1 14,120 V20 A10,10 0 0,1 24,10 Z" fill="none" stroke="#38bdf8" stroke-width="0.75" /></svg>`
    },
    {
      name: "Cadre Watermark",
      type: "frame-double-watermark",
      svg: `<svg viewBox="0 0 200 140" width="100%" height="100%" style="overflow: visible;"><rect x="4" y="4" width="192" height="132" fill="none" stroke="#e2e8f0" stroke-width="3" /><rect x="10" y="10" width="180" height="120" fill="none" stroke="#e2e8f0" stroke-width="1" /></svg>`
    },
    {
      name: "Séparateur Tressé",
      type: "divider-braided",
      svg: `<svg viewBox="0 0 200 20" width="100%" height="100%" style="overflow: visible;"><path d="M10,10 Q25,2 40,10 T70,10 T100,10 T130,10 T160,10 T190,10 M10,10 Q25,18 40,10 T70,10 T100,10 T130,10 T160,10 T190,10" fill="none" stroke="#4f46e5" stroke-width="1.5" stroke-linecap="round" opacity="0.6" /></svg>`
    },
    {
      name: "Coin Moderne",
      type: "corner-modern-dot",
      svg: `<svg viewBox="0 0 100 100" width="100%" height="100%" style="overflow: visible;"><path d="M10,40 L10,10 L40,10" fill="none" stroke="#0ea5e9" stroke-width="3" stroke-linecap="round" /><circle cx="20" cy="20" r="4" fill="#38bdf8" /><circle cx="35" cy="35" r="2.5" fill="#38bdf8" /></svg>`
    },
    {
      name: "Cadre Dentelle",
      type: "frame-lace-royal",
      svg: `<svg viewBox="0 0 200 140" width="100%" height="100%" style="overflow: visible;"><rect x="10" y="10" width="180" height="120" fill="none" stroke="#b45309" stroke-width="2.5" /><path d="M10,10 Q15,5 20,10 T30,10 T40,10 T50,10 T60,10 T70,10 T80,10 T90,10 T100,10 T110,10 T120,10 T130,10 T140,10 T150,10 T160,10 T170,10 T180,10 T190,10" fill="none" stroke="#b45309" stroke-width="1" /><path d="M10,10 Q5,15 10,20 T10,30 T10,40 T10,50 T10,60 T10,70 T10,80 T10,90 T10,100 T10,110 T10,120 T10,130 T10,140" fill="none" stroke="#b45309" stroke-width="1" /><path d="M10,130 Q15,135 20,130 T30,130 T40,130 T50,130 T60,130 T70,130 T80,130 T90,130 T100,130 T110,130 T120,130 T130,130 T140,130 T150,130 T160,130 T170,130 T180,130 T190,130" fill="none" stroke="#b45309" stroke-width="1" /><path d="M190,10 Q195,15 190,20 T190,30 T190,40 T190,50 T190,60 T190,70 T190,80 T190,90 T190,100 T190,110 T190,120 T190,130 T190,140" fill="none" stroke="#b45309" stroke-width="1" /></svg>`
    }
  ];

  // Handle local image upload with optional automatic background removal
  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const fileName = file.name || "Image importée";
    const reader = new FileReader();
    reader.onload = async (uploadEvent) => {
      const base64 = uploadEvent.target?.result as string;
      if (!base64) return;

      let finalUrl = base64;
      let isBgRemoved = false;

      if (autoRemoveBgOnUpload) {
        finalUrl = await removeImageBackground(base64, {
          tolerance: bgRemoveTolerance,
          bgMode: bgRemoveMode,
          protectInterior: bgProtectInterior,
          feather: bgFeather
        });
        isBgRemoved = true;
      }

      const newItem: GalleryItem = {
        id: "img-" + Date.now() + "-" + Math.random().toString(36).substring(2, 7),
        originalUrl: base64,
        currentUrl: finalUrl,
        name: fileName,
        isBgRemoved,
        transparentSubjectUrl: isBgRemoved ? finalUrl : undefined
      };

      setGallery(prev => [newItem, ...prev]);
      onAddImage(finalUrl);
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleRemoveBackgroundForGalleryItem = async (itemId: string) => {
    const item = gallery.find(g => g.id === itemId);
    if (!item) return;

    setProcessingImageId(itemId);
    try {
      const transparentUrl = await removeImageBackground(item.originalUrl, {
        tolerance: bgRemoveTolerance,
        bgMode: bgRemoveMode,
        protectInterior: bgProtectInterior,
        feather: bgFeather
      });
      setGallery(prev => prev.map(g => g.id === itemId ? {
        ...g,
        currentUrl: transparentUrl,
        transparentSubjectUrl: transparentUrl,
        isBgRemoved: true
      } : g));
    } catch (err) {
      console.error("Erreur de suppression d'arrière-plan:", err);
    } finally {
      setProcessingImageId(null);
    }
  };

  const handleRestoreOriginalImage = (itemId: string) => {
    setGallery(prev => prev.map(g => g.id === itemId ? { ...g, currentUrl: g.originalUrl, isBgRemoved: false } : g));
  };

  const handleApplyBackgroundToItem = async (targetItemId: string, bgUrl: string) => {
    const item = gallery.find(g => g.id === targetItemId);
    if (!item) return;

    setProcessingImageId(targetItemId);
    setSelectingBgForItemId(null);

    try {
      // 1. Get or compute transparent foreground subject with no background
      let subjectUrl = item.transparentSubjectUrl;
      if (!subjectUrl) {
        subjectUrl = await removeImageBackground(item.originalUrl, {
          bgMode: 'subject',
          detectMainSubject: true,
          protectInterior: bgProtectInterior,
          feather: bgFeather
        });
      }

      // 2. Composite transparent subject cleanly on top of chosen background image
      const composited = await replaceImageBackgroundWithImage(subjectUrl, bgUrl, true);

      setGallery(prev => prev.map(g => g.id === targetItemId ? {
        ...g,
        currentUrl: composited,
        transparentSubjectUrl: subjectUrl,
        isBgRemoved: true
      } : g));
    } catch (err) {
      console.error("Erreur lors du remplacement de l'arrière-plan:", err);
    } finally {
      setProcessingImageId(null);
    }
  };

  const handleRemoveFromGallery = (itemId: string) => {
    setGallery(prev => prev.filter(g => g.id !== itemId));
  };

  // Filter lists based on search
  const filterShapes = (list: any[]) => {
    if (!searchQuery) return list;
    return list.filter(item => item.name.toLowerCase().includes(searchQuery.toLowerCase()));
  };

  return (
    <div className="flex flex-col h-full bg-white text-slate-800">
      {/* Search Header */}
      <div className="p-4 border-b border-slate-100 bg-slate-50 shrink-0">
        <div className="relative">
          <input
            type="text"
            placeholder="Décrivez votre élément idéal..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-white border border-slate-200 rounded-lg pl-9 pr-4 py-2 text-xs focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all shadow-inner placeholder-slate-400 font-medium"
          />
          <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
        </div>
      </div>

      {/* Navigation Sub-Tabs */}
      <div className="flex border-b border-slate-100 bg-slate-50 shrink-0 overflow-x-auto custom-scrollbar-h">
        {[
          { id: "elements", label: "Éléments", icon: Grid },
          { id: "dimensions", label: "Dimensions", icon: Maximize },
          { id: "icons", label: "Icônes", icon: Sparkles },
          { id: "diagrams", label: "Diagrammes", icon: Layers },
          { id: "templates", label: "Modèles", icon: LayoutTemplate },
          { id: "smart-styles", label: "Styles Pro", icon: Zap },
          { id: "text", label: "Texte", icon: Type },
          { id: "table", label: "Tableau", icon: Table },
          { id: "upload", label: "Galerie", icon: ImageIcon },
          { id: "style", label: "Style", icon: Palette },
          { id: "format", label: "Format", icon: Sliders },
        ].map((sub) => {
          const Icon = sub.icon;
          const isSelected = activeSubTab === sub.id;
          return (
            <button
              key={sub.id}
              onClick={() => setActiveSubTab(sub.id as any)}
              className={`flex-none min-w-[64px] px-2 py-2 text-[9px] font-bold uppercase tracking-wider border-b-2 flex flex-col items-center justify-center gap-1 transition-all ${
                isSelected
                  ? "border-emerald-600 text-emerald-700 bg-white"
                  : "border-transparent text-slate-500 hover:text-slate-800 hover:bg-slate-100/50"
              }`}
            >
              <Icon size={14} />
              <span>{sub.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Contents */}
      <div className="flex-1 overflow-y-auto p-4 pb-36 custom-scrollbar">
        
        {activeSubTab === "dimensions" && (
          <DimensionsPanel 
            document={smartDocument!} 
            selectedElementId={selectedBlockId} 
            onChangeDocument={onChangeDocument!} 
          />
        )}
        
        {activeSubTab === "diagrams" && (
          <div className="space-y-4">
            <div>
              <div className="flex justify-between items-center mb-2">
                <div className="flex items-center gap-1.5">
                  <span className="flex h-2 w-2 rounded-full bg-cyan-500 animate-pulse" />
                  <h3 className="text-xs font-bold text-slate-900 tracking-tight">50 Modèles de Diagrammes</h3>
                </div>
                <span className="text-[10px] text-cyan-700 font-bold px-2 py-0.5 bg-cyan-100/80 rounded-full">
                  {DIAGRAM_MODULES.filter(d => 
                    (selectedDomain === "Tous les domaines" || d.domain === selectedDomain) &&
                    (!searchQuery || d.name.toLowerCase().includes(searchQuery.toLowerCase()) || d.description?.toLowerCase().includes(searchQuery.toLowerCase()) || d.domain.toLowerCase().includes(searchQuery.toLowerCase()))
                  ).length} / 50 Pro
                </span>
              </div>

              {/* Domain filter tags - scrollable horizontally */}
              <div className="flex gap-1.5 overflow-x-auto pb-2 pt-0.5 px-0.5 custom-scrollbar-h my-2 scroll-smooth items-center">
                {DIAGRAM_DOMAINS.map((domain) => {
                  const active = selectedDomain === domain;
                  return (
                    <button
                      key={domain}
                      onClick={() => setSelectedDomain(domain)}
                      className={`text-[9px] font-bold px-2.5 py-1 rounded-full whitespace-nowrap transition-all border shrink-0 cursor-pointer ${
                        active
                          ? "bg-cyan-600 text-white border-cyan-600 shadow-sm scale-105"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200 border-slate-200"
                      }`}
                    >
                      {domain}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-2 mt-2">
                {DIAGRAM_MODULES
                  .filter(shape => {
                    const matchDomain = selectedDomain === "Tous les domaines" || shape.domain === selectedDomain;
                    const matchSearch = !searchQuery || 
                      shape.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                      (shape.description && shape.description.toLowerCase().includes(searchQuery.toLowerCase())) ||
                      shape.domain.toLowerCase().includes(searchQuery.toLowerCase());
                    return matchDomain && matchSearch;
                  })
                  .map((shape) => (
                    <button
                      key={shape.id}
                      onClick={() => onAddShape(shape.type, shape.svg)}
                      className="bg-slate-50 hover:bg-cyan-50/80 rounded-lg p-2 flex flex-col items-center justify-between border border-slate-200/80 hover:border-cyan-400 transition-all group cursor-pointer text-left h-[130px] relative overflow-hidden shadow-xs"
                      title={`${shape.name} (${shape.domain}) - ${shape.description}`}
                    >
                      <div className="w-full h-14 flex items-center justify-center group-hover:scale-105 transition-transform my-auto overflow-hidden" dangerouslySetInnerHTML={{ __html: shape.svg }} />
                      <div className="w-full pt-1 border-t border-slate-100 mt-auto">
                        <span className="text-[9px] text-slate-800 font-bold truncate block w-full text-center">{shape.name}</span>
                        <span className="text-[7.5px] text-cyan-600 font-semibold truncate block w-full text-center">{shape.domain}</span>
                      </div>
                    </button>
                  ))}
              </div>
            </div>

            {/* Flowchart shapes */}
            {filterShapes(flowchartShapes).length > 0 && (
              <div className="pt-2 border-t border-slate-100">
                <div className="flex justify-between items-center mb-2">
                  <h3 className="text-xs font-bold text-slate-900 tracking-tight">Formes de logigramme</h3>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {filterShapes(flowchartShapes).map((shape, idx) => (
                    <button
                      key={idx}
                      onClick={() => onAddShape(shape.type, shape.svg)}
                      className="aspect-square bg-slate-50 hover:bg-emerald-50 rounded-lg p-2.5 flex flex-col items-center justify-center border border-slate-100 hover:border-emerald-300 transition-all group cursor-pointer"
                      title={shape.name}
                    >
                      <div className="w-full h-8 flex items-center justify-center group-hover:scale-110 transition-transform" dangerouslySetInnerHTML={{ __html: shape.svg }} />
                      <span className="text-[8px] text-slate-600 font-bold truncate w-full text-center mt-2">{shape.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-6 p-3.5 bg-gradient-to-r from-cyan-50 to-blue-50 border border-cyan-200/80 rounded-xl text-center space-y-1 shadow-2xs">
              <span className="text-[10px] font-extrabold text-cyan-900 uppercase tracking-wider block">
                ✨ Fin de la liste des 50 Modèles Pro
              </span>
              <p className="text-[9px] text-cyan-700 leading-relaxed">
                Tous les diagrammes ci-dessus sont personnalisables à 100% (textes, couleurs, typographies, annotations).
              </p>
            </div>
          </div>
        )}

        {activeSubTab === "templates" && (
          <div className="space-y-6">
            <div>
              <div className="flex justify-between items-center mb-3">
                <div className="flex items-center gap-1.5">
                  <span className="flex h-2 w-2 rounded-full bg-fuchsia-500 animate-pulse" />
                  <h3 className="text-xs font-bold text-slate-900 tracking-tight">Modèles Prêts à l'emploi</h3>
                </div>
                <span className="text-[10px] text-fuchsia-600 font-bold px-2 py-0.5 bg-fuchsia-50 rounded-full">Premium</span>
              </div>
              <div className="grid grid-cols-1 gap-3">
                {filterShapes(TEMPLATE_MODULES).map((shape, idx) => (
                  <button
                    key={idx}
                    onClick={() => onAddShape(shape.type, shape.svg)}
                    className="h-24 bg-slate-50 hover:bg-fuchsia-50 rounded-lg p-2 flex flex-col items-center justify-center border border-slate-100 hover:border-fuchsia-300 transition-all group cursor-pointer"
                    title={shape.name}
                  >
                    <div className="w-full h-14 flex items-center justify-center group-hover:scale-105 transition-transform" dangerouslySetInnerHTML={{ __html: shape.svg }} />
                    <span className="text-[10px] text-slate-700 font-bold truncate w-full text-center mt-2">{shape.name}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeSubTab === "icons" && (
          <div className="space-y-6">
            <div>
              <div className="flex justify-between items-center mb-3">
                <div className="flex items-center gap-1.5">
                  <span className="flex h-2 w-2 rounded-full bg-indigo-500 animate-pulse" />
                  <h3 className="text-xs font-bold text-slate-900 tracking-tight">Icônes Premium</h3>
                </div>
                <span className="text-[10px] text-indigo-600 font-bold px-2 py-0.5 bg-indigo-50 rounded-full">100+ Inclus</span>
              </div>
              <div className="grid grid-cols-5 gap-2 max-h-[400px] overflow-y-auto pr-1">
                {PRESET_ICONS.map((preset, idx) => {
                  const IconComp = preset.icon;
                  return (
                    <button
                      key={idx}
                      onClick={() => {
                        const svgString = `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 24 24" fill="none" stroke="#1e293b" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v20M2 12h20"/></svg>`;
                        onAddShape("icon-" + preset.name, svgString);
                      }}
                      className="aspect-square bg-slate-50 hover:bg-indigo-50 rounded-xl flex items-center justify-center border border-slate-100 hover:border-indigo-300 transition-all group cursor-pointer text-slate-700 hover:text-indigo-600 shadow-sm hover:shadow"
                      title={preset.name}
                    >
                      <IconComp size={24} className="group-hover:scale-110 transition-transform" />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {activeSubTab === "elements" && (
          <div className="space-y-6">
            {/* Champs de Formulaire (Saisie / Form Fields) */}
            {filterShapes(formFields).length > 0 && (
              <div>
                <div className="flex justify-between items-center mb-2">
                  <div className="flex items-center gap-1.5">
                    <span className="flex h-2 w-2 rounded-full bg-blue-500 animate-pulse" />
                    <h3 className="text-xs font-bold text-slate-900 tracking-tight">Champs de Saisie & Formulaire</h3>
                  </div>
                  <span className="text-[10px] text-blue-600 font-bold hover:underline cursor-pointer">Recommandé</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {filterShapes(formFields).map((shape, idx) => (
                    <button
                      key={idx}
                      onClick={() => onAddShape(shape.type, shape.svg)}
                      className="h-14 bg-slate-50 hover:bg-blue-50 rounded-lg p-2 flex flex-col items-center justify-center border border-slate-100 hover:border-blue-300 transition-all group cursor-pointer"
                      title={shape.name}
                    >
                      <div className="w-full h-8 flex items-center justify-center group-hover:scale-105 transition-transform px-1" dangerouslySetInnerHTML={{ __html: shape.svg }} />
                      <span className="text-[8px] text-slate-600 font-bold truncate w-full text-center mt-1">{shape.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Tampons & Badges Professionnels (Stamps & Badges) */}
            {filterShapes(stampsAndBadges).length > 0 && (
              <div>
                <div className="flex justify-between items-center mb-2">
                  <div className="flex items-center gap-1.5">
                    <span className="flex h-2 w-2 rounded-full bg-rose-500 animate-pulse" />
                    <h3 className="text-xs font-bold text-slate-900 tracking-tight">Tampons & Badges Pro</h3>
                  </div>
                  <span className="text-[10px] text-rose-600 font-bold hover:underline cursor-pointer">Officiel</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {filterShapes(stampsAndBadges).map((shape, idx) => (
                    <button
                      key={idx}
                      onClick={() => onAddShape(shape.type, shape.svg)}
                      className="h-16 bg-slate-50 hover:bg-rose-50 rounded-lg p-2 flex flex-col items-center justify-center border border-slate-100 hover:border-rose-300 transition-all group cursor-pointer"
                      title={shape.name}
                    >
                      <div className="w-full h-10 flex items-center justify-center group-hover:scale-105 transition-transform" dangerouslySetInnerHTML={{ __html: shape.svg }} />
                      <span className="text-[8px] text-slate-600 font-bold truncate w-full text-center mt-1">{shape.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Flowchart Shapes */}
            {filterShapes(flowchartShapes).length > 0 && (
              <div>
                <div className="flex justify-between items-center mb-2">
                  <h3 className="text-xs font-bold text-slate-900 tracking-tight">Formes de logigramme</h3>
                  <span className="text-[10px] text-emerald-600 font-bold hover:underline cursor-pointer">Afficher tout</span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {filterShapes(flowchartShapes).map((shape, idx) => (
                    <button
                      key={idx}
                      onClick={() => onAddShape(shape.type, shape.svg)}
                      className="aspect-square bg-slate-50 hover:bg-emerald-50 rounded-lg p-2.5 flex flex-col items-center justify-center border border-slate-100 hover:border-emerald-300 transition-all group cursor-pointer"
                      title={shape.name}
                    >
                      <div className="w-12 h-12 flex items-center justify-center group-hover:scale-110 transition-transform" dangerouslySetInnerHTML={{ __html: shape.svg }} />
                      <span className="text-[8px] text-slate-500 font-medium truncate w-full text-center mt-1.5">{shape.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Speech Bubbles */}
            {filterShapes(textBubbles).length > 0 && (
              <div>
                <div className="flex justify-between items-center mb-2">
                  <h3 className="text-xs font-bold text-slate-900 tracking-tight">Bulles de texte</h3>
                  <span className="text-[10px] text-emerald-600 font-bold hover:underline cursor-pointer">Afficher tout</span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {filterShapes(textBubbles).map((shape, idx) => (
                    <button
                      key={idx}
                      onClick={() => onAddShape(shape.type, shape.svg)}
                      className="aspect-square bg-slate-50 hover:bg-emerald-50 rounded-lg p-2.5 flex flex-col items-center justify-center border border-slate-100 hover:border-emerald-300 transition-all group cursor-pointer"
                      title={shape.name}
                    >
                      <div className="w-12 h-12 flex items-center justify-center group-hover:scale-110 transition-transform" dangerouslySetInnerHTML={{ __html: shape.svg }} />
                      <span className="text-[8px] text-slate-500 font-medium truncate w-full text-center mt-1.5">{shape.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Lines */}
            {filterShapes(lineShapes).length > 0 && (
              <div>
                <div className="flex justify-between items-center mb-2">
                  <h3 className="text-xs font-bold text-slate-900 tracking-tight">Lignes</h3>
                  <span className="text-[10px] text-emerald-600 font-bold hover:underline cursor-pointer">Afficher tout</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {filterShapes(lineShapes).map((shape, idx) => (
                    <button
                      key={idx}
                      onClick={() => onAddShape(shape.type, shape.svg)}
                      className="h-14 bg-slate-50 hover:bg-emerald-50 rounded-lg p-2 flex flex-col items-center justify-center border border-slate-100 hover:border-emerald-300 transition-all group cursor-pointer"
                      title={shape.name}
                    >
                      <div className="w-full h-6 flex items-center justify-center group-hover:scale-x-105 transition-transform px-2" dangerouslySetInnerHTML={{ __html: shape.svg }} />
                      <span className="text-[8px] text-slate-500 font-medium truncate w-full text-center mt-1">{shape.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Base Shapes */}
            {filterShapes(baseShapes).length > 0 && (
              <div>
                <div className="flex justify-between items-center mb-2">
                  <h3 className="text-xs font-bold text-slate-900 tracking-tight">Formes de base</h3>
                  <span className="text-[10px] text-emerald-600 font-bold hover:underline cursor-pointer">Afficher tout</span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {filterShapes(baseShapes).map((shape, idx) => (
                    <button
                      key={idx}
                      onClick={() => onAddShape(shape.type, shape.svg)}
                      className="aspect-square bg-slate-50 hover:bg-emerald-50 rounded-lg p-2.5 flex flex-col items-center justify-center border border-slate-100 hover:border-emerald-300 transition-all group cursor-pointer"
                      title={shape.name}
                    >
                      <div className="w-12 h-12 flex items-center justify-center group-hover:scale-110 transition-transform" dangerouslySetInnerHTML={{ __html: shape.svg }} />
                      <span className="text-[8px] text-slate-500 font-medium truncate w-full text-center mt-1.5">{shape.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Polygons */}
            {filterShapes(polygons).length > 0 && (
              <div>
                <div className="flex justify-between items-center mb-2">
                  <h3 className="text-xs font-bold text-slate-900 tracking-tight">Polygones</h3>
                  <span className="text-[10px] text-emerald-600 font-bold hover:underline cursor-pointer">Afficher tout</span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {filterShapes(polygons).map((shape, idx) => (
                    <button
                      key={idx}
                      onClick={() => onAddShape(shape.type, shape.svg)}
                      className="aspect-square bg-slate-50 hover:bg-emerald-50 rounded-lg p-2.5 flex flex-col items-center justify-center border border-slate-100 hover:border-emerald-300 transition-all group cursor-pointer"
                      title={shape.name}
                    >
                      <div className="w-12 h-12 flex items-center justify-center group-hover:scale-110 transition-transform" dangerouslySetInnerHTML={{ __html: shape.svg }} />
                      <span className="text-[8px] text-slate-500 font-medium truncate w-full text-center mt-1.5">{shape.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Stars */}
            {filterShapes(stars).length > 0 && (
              <div>
                <div className="flex justify-between items-center mb-2">
                  <h3 className="text-xs font-bold text-slate-900 tracking-tight">Étoiles</h3>
                  <span className="text-[10px] text-emerald-600 font-bold hover:underline cursor-pointer">Afficher tout</span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {filterShapes(stars).map((shape, idx) => (
                    <button
                      key={idx}
                      onClick={() => onAddShape(shape.type, shape.svg)}
                      className="aspect-square bg-slate-50 hover:bg-emerald-50 rounded-lg p-2.5 flex flex-col items-center justify-center border border-slate-100 hover:border-emerald-300 transition-all group cursor-pointer"
                      title={shape.name}
                    >
                      <div className="w-12 h-12 flex items-center justify-center group-hover:scale-110 transition-transform" dangerouslySetInnerHTML={{ __html: shape.svg }} />
                      <span className="text-[8px] text-slate-500 font-medium truncate w-full text-center mt-1.5">{shape.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Icônes Utilitaires & Réseaux (Utility Icons & Socials) */}
            {filterShapes(utilityIcons).length > 0 && (
              <div>
                <div className="flex justify-between items-center mb-2">
                  <div className="flex items-center gap-1.5">
                    <span className="flex h-2 w-2 rounded-full bg-indigo-500 animate-pulse" />
                    <h3 className="text-xs font-bold text-slate-900 tracking-tight">Pictogrammes & Contacts</h3>
                  </div>
                  <span className="text-[10px] text-indigo-600 font-bold hover:underline cursor-pointer">Utilitaires</span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {filterShapes(utilityIcons).map((shape, idx) => (
                    <button
                      key={idx}
                      onClick={() => onAddShape(shape.type, shape.svg)}
                      className="aspect-square bg-slate-50 hover:bg-indigo-50 rounded-lg p-2 flex flex-col items-center justify-center border border-slate-100 hover:border-indigo-300 transition-all group cursor-pointer"
                      title={shape.name}
                    >
                      <div className="w-10 h-10 flex items-center justify-center group-hover:scale-110 transition-transform" dangerouslySetInnerHTML={{ __html: shape.svg }} />
                      <span className="text-[8px] text-slate-500 font-medium truncate w-full text-center mt-1.5">{shape.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Cadres, Ornements & Séparateurs (decorativeElements) */}
            {filterShapes(decorativeElements).length > 0 && (
              <div>
                <div className="flex justify-between items-center mb-2">
                  <div className="flex items-center gap-1.5">
                    <span className="flex h-2 w-2 rounded-full bg-amber-500 animate-pulse" />
                    <h3 className="text-xs font-bold text-slate-900 tracking-tight">Cadres & Ornements de Page</h3>
                  </div>
                  <span className="text-[10px] text-amber-600 font-bold hover:underline cursor-pointer">Mise en page</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {filterShapes(decorativeElements).map((shape, idx) => (
                    <button
                      key={idx}
                      onClick={() => onAddShape(shape.type, shape.svg)}
                      className="h-16 bg-slate-50 hover:bg-amber-50 rounded-lg p-2 flex flex-col items-center justify-center border border-slate-100 hover:border-amber-300 transition-all group cursor-pointer"
                      title={shape.name}
                    >
                      <div className="w-full h-10 flex items-center justify-center group-hover:scale-105 transition-transform" dangerouslySetInnerHTML={{ __html: shape.svg }} />
                      <span className="text-[8px] text-slate-600 font-bold truncate w-full text-center mt-1">{shape.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        
        {activeSubTab === "smart-styles" && (
          <div className="p-3 space-y-4">
            <div className="mb-2">
              <h3 className="text-xs font-bold text-slate-800">Styles Typographiques Intelligents</h3>
              <p className="text-[10px] text-slate-500">Appliquez un formatage professionnel à l'élément sélectionné.</p>
            </div>
            
            <div className="space-y-2">
              <span className="text-[9px] font-extrabold text-slate-400 uppercase tracking-widest block">Titres</span>
              <button
                onClick={() => {
                  onUpdateBlockStyle("font-family", "Playfair Display");
                  onUpdateBlockStyle("font-size", "32");
                  onUpdateBlockStyle("font-weight", "bold");
                  onUpdateBlockStyle("color", "#1e293b");
                  onUpdateBlockStyle("text-align", "center");
                }}
                className="w-full bg-slate-50 hover:bg-indigo-50 border border-slate-200 hover:border-indigo-300 rounded-lg p-2 text-left transition-all group"
              >
                <div className="font-serif text-lg font-bold text-slate-800 group-hover:text-indigo-900">Titre Principal (H1)</div>
                <div className="text-[9px] text-slate-400">Playfair Display, 32px, Centré</div>
              </button>
              
              <button
                onClick={() => {
                  onUpdateBlockStyle("font-family", "Space Grotesk");
                  onUpdateBlockStyle("font-size", "24");
                  onUpdateBlockStyle("font-weight", "bold");
                  onUpdateBlockStyle("color", "#334155");
                  onUpdateBlockStyle("text-align", "left");
                }}
                className="w-full bg-slate-50 hover:bg-indigo-50 border border-slate-200 hover:border-indigo-300 rounded-lg p-2 text-left transition-all group"
              >
                <div className="font-sans text-md font-bold text-slate-800 group-hover:text-indigo-900">Sous-Titre (H2)</div>
                <div className="text-[9px] text-slate-400">Space Grotesk, 24px, Gauche</div>
              </button>
            </div>

            <div className="space-y-2 mt-4">
              <span className="text-[9px] font-extrabold text-slate-400 uppercase tracking-widest block">Corps et Citations</span>
              <button
                onClick={() => {
                  onUpdateBlockStyle("font-family", "Inter");
                  onUpdateBlockStyle("font-size", "12");
                  onUpdateBlockStyle("font-weight", "normal");
                  onUpdateBlockStyle("color", "#475569");
                  onUpdateBlockStyle("text-align", "justify");
                }}
                className="w-full bg-slate-50 hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 rounded-lg p-2 text-left transition-all group"
              >
                <div className="font-sans text-xs text-slate-700 group-hover:text-emerald-900">Corps de Texte Standard</div>
                <div className="text-[9px] text-slate-400">Inter, 12px, Justifié</div>
              </button>
              
              <button
                onClick={() => {
                  onUpdateBlockStyle("font-family", "Playfair Display");
                  onUpdateBlockStyle("font-size", "14");
                  onUpdateBlockStyle("font-weight", "bold");
                  onUpdateBlockStyle("font-style", "italic");
                  onUpdateBlockStyle("color", "#0f172a");
                  onUpdateBlockStyle("text-align", "center");
                }}
                className="w-full bg-slate-50 hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 rounded-lg p-2 text-left transition-all group"
              >
                <div className="font-serif text-sm italic font-bold text-slate-800 group-hover:text-emerald-900">« Citation Importante »</div>
                <div className="text-[9px] text-slate-400">Playfair Display, 14px, Italique</div>
              </button>
            </div>
            
            <div className="space-y-2 mt-4">
              <span className="text-[9px] font-extrabold text-slate-400 uppercase tracking-widest block">Accents</span>
              <button
                onClick={() => {
                  onUpdateBlockStyle("font-family", "JetBrains Mono");
                  onUpdateBlockStyle("font-size", "11");
                  onUpdateBlockStyle("font-weight", "bold");
                  onUpdateBlockStyle("color", "#ea580c");
                  onUpdateBlockStyle("text-align", "left");
                  onUpdateBlockStyle("background-color", "#ffedd5");
                }}
                className="w-full bg-slate-50 hover:bg-orange-50 border border-slate-200 hover:border-orange-300 rounded-lg p-2 text-left transition-all group"
              >
                <div className="font-mono text-[11px] font-bold text-orange-600 group-hover:text-orange-700">TAG OU CODE</div>
                <div className="text-[9px] text-slate-400">JetBrains Mono, 11px, Fond Orange</div>
              </button>
            </div>
          </div>
        )}

        {activeSubTab === "text" && (
          <div className="space-y-5">
            {/* Placer du Texte N'importe Où & Annotations sur Diagramme */}
            <div className="bg-gradient-to-r from-sky-50 to-indigo-50 border border-sky-200 rounded-2xl p-3 space-y-2 shadow-2xs">
              <span className="text-[10px] font-extrabold text-sky-900 uppercase tracking-wide block flex items-center gap-1.5">
                📍 Placer du Texte N'importe Où
              </span>
              <p className="text-[9.5px] text-sky-800 leading-relaxed font-medium">
                Insérez des étiquettes, valeurs (ex: Seuil 80%) ou notes que vous pouvez glisser-déposer librement sur n'importe quel diagramme.
              </p>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onAddTextBox("annotation")}
                  className="bg-white hover:bg-sky-100/80 border border-sky-300 text-sky-900 rounded-xl p-2 text-left transition-all cursor-pointer flex flex-col group shadow-2xs"
                >
                  <span className="text-[11px] font-extrabold group-hover:text-sky-700">✍️ Annotation Diagramme</span>
                  <span className="text-[8.5px] text-sky-600 font-medium">ex: Seuil 80%, Point A</span>
                </button>

                <button
                  type="button"
                  onClick={() => onAddTextBox("badge")}
                  className="bg-white hover:bg-indigo-100/80 border border-indigo-300 text-indigo-900 rounded-xl p-2 text-left transition-all cursor-pointer flex flex-col group shadow-2xs"
                >
                  <span className="text-[11px] font-extrabold group-hover:text-indigo-700">⭐ Valeur / Étiquette</span>
                  <span className="text-[8.5px] text-indigo-600 font-medium">ex: Objectif +15%</span>
                </button>
              </div>
            </div>

            {/* Titres & Structure */}
            <div>
              <span className="text-[9px] font-extrabold text-slate-400 uppercase tracking-widest block mb-2 flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> Titres & Hiérarchie
              </span>
              <div className="space-y-1.5">
                <button
                  onClick={() => onAddTextBox("h1")}
                  className="w-full bg-slate-50 hover:bg-emerald-50/50 border border-slate-200/80 hover:border-emerald-400 rounded-xl p-2.5 text-left transition-all cursor-pointer flex items-center justify-between group shadow-sm"
                >
                  <div>
                    <h1 className="text-sm font-black text-slate-900 group-hover:text-emerald-800 transition-colors">Ajouter un Grand Titre</h1>
                    <span className="text-[9px] text-slate-400 font-medium">Titre principal (Taille 24)</span>
                  </div>
                  <span className="text-[9px] font-mono font-bold bg-white px-1.5 py-0.5 rounded text-slate-400 border border-slate-100 group-hover:text-emerald-600 group-hover:border-emerald-200 transition-all uppercase">H1</span>
                </button>

                <button
                  onClick={() => onAddTextBox("h2")}
                  className="w-full bg-slate-50 hover:bg-emerald-50/50 border border-slate-200/80 hover:border-emerald-400 rounded-xl p-2.5 text-left transition-all cursor-pointer flex items-center justify-between group shadow-sm"
                >
                  <div>
                    <h2 className="text-xs font-extrabold text-slate-800 group-hover:text-emerald-800 transition-colors">Titre de Section / Niveau 2</h2>
                    <span className="text-[9px] text-slate-400 font-medium">Idéal pour découper (Taille 20)</span>
                  </div>
                  <span className="text-[9px] font-mono font-bold bg-white px-1.5 py-0.5 rounded text-slate-400 border border-slate-100 group-hover:text-emerald-600 group-hover:border-emerald-200 transition-all uppercase">H2</span>
                </button>

                <button
                  onClick={() => onAddTextBox("subtitle")}
                  className="w-full bg-slate-50 hover:bg-emerald-50/50 border border-slate-200/80 hover:border-emerald-400 rounded-xl p-2.5 text-left transition-all cursor-pointer flex items-center justify-between group shadow-sm"
                >
                  <div>
                    <h3 className="text-[11px] font-bold text-slate-700 group-hover:text-emerald-800 transition-colors">Sous-titre ou Emphase</h3>
                    <span className="text-[9px] text-slate-400 font-medium">Précision de chapitrage (Taille 18)</span>
                  </div>
                  <span className="text-[9px] font-mono font-bold bg-white px-1.5 py-0.5 rounded text-slate-400 border border-slate-100 group-hover:text-emerald-600 group-hover:border-emerald-200 transition-all uppercase">Sub</span>
                </button>
              </div>
            </div>

            {/* Corps de texte & Listes */}
            <div>
              <span className="text-[9px] font-extrabold text-slate-400 uppercase tracking-widest block mb-2 flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-500" /> Contenu de Page & Listes
              </span>
              <div className="space-y-1.5">
                <button
                  onClick={() => onAddTextBox("p")}
                  className="w-full bg-slate-50 hover:bg-blue-50/40 border border-slate-200/80 hover:border-blue-400 rounded-xl p-2.5 text-left transition-all cursor-pointer flex items-center justify-between group shadow-sm"
                >
                  <div>
                    <p className="text-xs text-slate-700 font-semibold group-hover:text-blue-800 transition-colors">Paragraphe / Corps de texte</p>
                    <span className="text-[9px] text-slate-400 font-medium">Texte d'explication standard (Taille 12)</span>
                  </div>
                  <span className="text-[9px] font-mono font-bold bg-white px-1.5 py-0.5 rounded text-slate-400 border border-slate-100 group-hover:text-blue-600 group-hover:border-blue-200 transition-all uppercase">P</span>
                </button>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => onAddTextBox("bullet")}
                    className="bg-slate-50 hover:bg-blue-50/40 border border-slate-200/80 hover:border-blue-400 rounded-xl p-2.5 text-left transition-all cursor-pointer flex flex-col justify-between group shadow-sm"
                  >
                    <span className="text-xs font-extrabold text-slate-700 group-hover:text-blue-800">• Liste à Puces</span>
                    <span className="text-[8px] text-slate-400 mt-0.5">Points de démonstration</span>
                  </button>

                  <button
                    onClick={() => onAddTextBox("numbered")}
                    className="bg-slate-50 hover:bg-blue-50/40 border border-slate-200/80 hover:border-blue-400 rounded-xl p-2.5 text-left transition-all cursor-pointer flex flex-col justify-between group shadow-sm"
                  >
                    <span className="text-xs font-extrabold text-slate-700 group-hover:text-blue-800">1. Liste Numérotée</span>
                    <span className="text-[8px] text-slate-400 mt-0.5">Étapes chronologiques</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Blocs Typographiques Avancés */}
            <div>
              <span className="text-[9px] font-extrabold text-slate-400 uppercase tracking-widest block mb-2 flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-violet-500" /> Blocs d'Édition Spéciaux
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => onAddTextBox("quote")}
                  className="bg-slate-50 hover:bg-violet-50/40 border border-slate-200/80 hover:border-violet-400 rounded-xl p-2.5 text-left transition-all cursor-pointer flex flex-col group shadow-sm"
                >
                  <span className="text-[11px] font-extrabold text-slate-800 group-hover:text-violet-800 transition-colors">« Citation / Exergue</span>
                  <span className="text-[8px] text-slate-400 mt-1 font-serif italic">Lora élégant, en italique</span>
                </button>

                <button
                  onClick={() => onAddTextBox("letterhead")}
                  className="bg-slate-50 hover:bg-violet-50/40 border border-slate-200/80 hover:border-violet-400 rounded-xl p-2.5 text-left transition-all cursor-pointer flex flex-col group shadow-sm"
                >
                  <span className="text-[11px] font-extrabold text-slate-800 group-hover:text-violet-800 transition-colors">🏢 En-tête Pro</span>
                  <span className="text-[8px] text-slate-400 mt-1 font-sans">Adresse & Logo entreprise</span>
                </button>

                <button
                  onClick={() => onAddTextBox("dropcap")}
                  className="bg-slate-50 hover:bg-violet-50/40 border border-slate-200/80 hover:border-violet-400 rounded-xl p-2.5 text-left transition-all cursor-pointer flex flex-col group shadow-sm"
                >
                  <span className="text-[11px] font-extrabold text-slate-800 group-hover:text-violet-800 transition-colors">🎨 Lettrine Géante</span>
                  <span className="text-[8px] text-slate-400 mt-1">Initiale de paragraphe royale</span>
                </button>

                <button
                  onClick={() => onAddTextBox("caption")}
                  className="bg-slate-50 hover:bg-violet-50/40 border border-slate-200/80 hover:border-violet-400 rounded-xl p-2.5 text-left transition-all cursor-pointer flex flex-col group shadow-sm"
                >
                  <span className="text-[11px] font-extrabold text-slate-800 group-hover:text-violet-800 transition-colors">📝 Légende / Note</span>
                  <span className="text-[8px] text-slate-400 mt-1">Petite annotation discrète</span>
                </button>

                <button
                  onClick={() => onAddTextBox("footer")}
                  className="col-span-2 bg-slate-50 hover:bg-violet-50/40 border border-slate-200/80 hover:border-violet-400 rounded-xl p-2.5 text-left transition-all cursor-pointer flex items-center justify-between group shadow-sm"
                >
                  <div>
                    <span className="text-[11px] font-extrabold text-slate-800 group-hover:text-violet-800 transition-colors">📄 Pied de Page & Copyright</span>
                    <span className="text-[8px] text-slate-400 block mt-0.5">Note de bas de page ou licence (Taille 8)</span>
                  </div>
                  <span className="text-[8px] font-bold bg-white text-slate-400 px-1.5 py-0.5 rounded border border-slate-100 group-hover:text-violet-600 transition-colors">©</span>
                </button>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100">
              <span className="text-[11px] font-extrabold text-indigo-600 uppercase tracking-widest block mb-3 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-indigo-500 animate-pulse" /> ✨ 30 Polices Stylées & Couleurs Premium
              </span>
              
              <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1 custom-scrollbar">
                {PREMIUM_STYLED_FONTS.map((font, idx) => {
                  const isGradient = font.config.color.startsWith("linear-gradient");
                  return (
                    <button
                      key={idx}
                      onClick={() => onAddTextBox(JSON.stringify(font.config))}
                      className="w-full text-left bg-white hover:bg-slate-50 border border-slate-200 hover:border-indigo-400 rounded-xl p-3.5 transition-all cursor-pointer shadow-sm relative overflow-hidden group flex flex-col gap-1 hover:shadow-md"
                      type="button"
                    >
                      <div className="flex justify-between items-center w-full">
                        <span className="text-[9px] font-extrabold text-indigo-500 tracking-widest uppercase">Style #{idx + 1} - {font.name}</span>
                        <span className="text-[8px] bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded-full font-bold group-hover:bg-indigo-100 group-hover:text-indigo-600 transition-colors uppercase">{font.config.fontFamily}</span>
                      </div>
                      
                      <div 
                        style={{
                          fontFamily: font.config.fontFamily,
                          fontWeight: font.config.fontWeight as any,
                          fontStyle: font.config.fontStyle || "normal",
                          ...(isGradient ? {
                            background: font.config.color,
                            WebkitBackgroundClip: "text",
                            WebkitTextFillColor: "transparent",
                            backgroundImage: font.config.color,
                          } : {
                            color: font.config.color
                          })
                        }}
                        className="text-base font-bold leading-tight tracking-tight my-1 break-words py-1"
                      >
                        {font.config.text}
                      </div>
                      <span className="text-[10px] text-slate-400 font-medium">{font.desc}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {activeSubTab === "upload" && (
          <div className="space-y-5">
            {/* Header section */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                  <ImageIcon className="w-4 h-4 text-emerald-600" /> Galerie & Médias
                </h3>
                <span className="text-[9px] font-extrabold bg-emerald-500/10 text-emerald-600 px-2 py-0.5 rounded-full border border-emerald-500/20">
                  ✨ Auto-Détourage IA
                </span>
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed font-medium">
                Importez vos images et profitez de la suppression automatique d'arrière-plan (détourage transparent) pour des visuels impeccables.
              </p>
            </div>

            {/* Background Removal Settings Card */}
            <div className="p-3.5 bg-gradient-to-br from-emerald-50/80 via-slate-50 to-teal-50/60 border border-emerald-200/80 rounded-2xl space-y-3 shadow-xs">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <div className="p-1.5 bg-emerald-600 text-white rounded-lg shadow-xs">
                    <Scissors size={14} />
                  </div>
                  <div>
                    <span className="text-xs font-bold text-slate-800 block leading-tight">Suppression d'Arrière-Plan Auto</span>
                    <span className="text-[9.5px] text-emerald-700 font-medium">Détourage transparent haute précision</span>
                  </div>
                </div>

                {/* Toggle Auto-Détourage on Upload */}
                <button
                  type="button"
                  onClick={() => setAutoRemoveBgOnUpload(prev => !prev)}
                  className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer p-0.5 ${
                    autoRemoveBgOnUpload ? "bg-emerald-600" : "bg-slate-300"
                  }`}
                  title="Activer la suppression automatique de l'arrière-plan à chaque importation"
                >
                  <div className={`w-5 h-5 rounded-full bg-white shadow-md transition-transform ${
                    autoRemoveBgOnUpload ? "translate-x-5" : "translate-x-0"
                  }`} />
                </button>
              </div>

              {/* Mode Selection */}
              <div className="pt-2 border-t border-emerald-200/60 space-y-2">
                <label className="text-[10px] font-extrabold text-slate-600 block uppercase tracking-wider">Mode de Détourage :</label>
                <div className="grid grid-cols-2 gap-1.5">
                  {[
                    { id: 'auto', label: '⚡ Auto (Intelligent)', icon: '✨' },
                    { id: 'subject', label: '🎯 Objet Principal', icon: '🔍' },
                    { id: 'white', label: '⬜ Fond Blanc/Clair', icon: '📄' },
                    { id: 'chroma-green', label: '🟩 Fond Vert / Chroma', icon: '🟢' }
                  ].map(m => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setBgRemoveMode(m.id as any)}
                      className={`px-2 py-1.5 rounded-xl text-[10.5px] font-bold border transition-all cursor-pointer flex items-center justify-center gap-1 ${
                        bgRemoveMode === m.id
                          ? "bg-emerald-600 text-white border-emerald-600 shadow-2xs"
                          : "bg-white/80 hover:bg-emerald-50 text-slate-700 border-slate-200"
                      }`}
                    >
                      <span>{m.icon}</span>
                      <span className="truncate">{m.label}</span>
                    </button>
                  ))}
                </div>

                {/* Sensitivity / Tolerance Slider */}
                <div className="pt-1.5 flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold text-slate-600 shrink-0">Tolérance ({bgRemoveTolerance}%) :</span>
                  <input
                    type="range"
                    min={10}
                    max={75}
                    value={bgRemoveTolerance}
                    onChange={(e) => setBgRemoveTolerance(Number(e.target.value))}
                    className="w-full accent-emerald-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                  />
                </div>
              </div>
            </div>

            {/* Upload Dropzone */}
            <label className="flex flex-col items-center justify-center w-full h-28 border-2 border-dashed border-slate-300 hover:border-emerald-500 bg-slate-50 hover:bg-emerald-50/20 rounded-2xl cursor-pointer transition-all p-4 text-center group shadow-2xs">
              <div className="flex flex-col items-center justify-center">
                <div className="w-9 h-9 rounded-full bg-emerald-500/10 text-emerald-600 flex items-center justify-center mb-1.5 group-hover:scale-110 transition-transform">
                  <Upload className="w-4 h-4" />
                </div>
                <p className="text-xs text-slate-700 font-bold">Importer une image</p>
                <p className="text-[9.5px] text-slate-400 mt-0.5">
                  {autoRemoveBgOnUpload ? "⚡ L'arrière-plan sera supprimé automatiquement" : "PNG, JPG ou SVG (Max. 10Mo)"}
                </p>
              </div>
              <input
                type="file"
                accept="image/*"
                onChange={handleImageUpload}
                className="hidden"
              />
            </label>

            {/* Gallery items list */}
            {gallery.length > 0 && (
              <div className="space-y-2 pt-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-extrabold text-slate-500 uppercase tracking-wider">
                    Images importées ({gallery.length})
                  </span>
                  <button
                    onClick={() => setGallery([])}
                    className="text-[9.5px] text-slate-400 hover:text-rose-500 font-bold transition-colors"
                  >
                    Vider la galerie
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-2.5 max-h-[380px] overflow-y-auto pr-1 custom-scrollbar">
                  {gallery.map((item) => (
                    <div
                      key={item.id}
                      className="p-2.5 bg-white border border-slate-200 hover:border-slate-300 rounded-xl flex flex-col shadow-xs transition-all group"
                    >
                      <div className="flex items-center space-x-3 w-full">
                        {/* Checkerboard background for transparent PNG preview */}
                        <div className="w-16 h-16 rounded-lg border border-slate-200 relative overflow-hidden shrink-0 bg-[radial-gradient(#e2e8f0_1px,transparent_1px)] [background-size:8px_8px] bg-slate-100 flex items-center justify-center">
                          <img
                            src={item.currentUrl}
                            alt={item.name}
                            className="max-w-full max-h-full object-contain p-1"
                          />
                          {item.isBgRemoved && (
                            <span className="absolute top-0.5 right-0.5 bg-emerald-600 text-white text-[8px] font-extrabold px-1 py-0.2 rounded shadow-2xs">
                              PNG ✨
                            </span>
                          )}
                        </div>

                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-bold text-slate-800 truncate leading-tight">{item.name}</p>
                          <p className="text-[9.5px] text-slate-400 truncate mt-0.5">
                            {item.isBgRemoved ? "Arrière-plan personnalisé / détouré" : "Image originale"}
                          </p>

                          <div className="flex items-center space-x-1.5 mt-2 flex-wrap gap-y-1">
                            {/* Add to canvas button */}
                            <button
                              type="button"
                              onClick={() => onAddImage(item.currentUrl)}
                              className="px-2 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-md text-[9.5px] font-bold transition-all flex items-center space-x-1 shadow-2xs cursor-pointer"
                            >
                              <Plus size={11} />
                              <span>Insérer</span>
                            </button>

                            {/* Background removal trigger button */}
                            {!item.isBgRemoved ? (
                              <button
                                type="button"
                                onClick={() => handleRemoveBackgroundForGalleryItem(item.id)}
                                disabled={processingImageId === item.id}
                                className="px-2 py-1 bg-slate-100 hover:bg-emerald-50 text-emerald-700 border border-emerald-300 rounded-md text-[9.5px] font-bold transition-all flex items-center space-x-1 cursor-pointer disabled:opacity-50"
                                title="Supprimer l'arrière-plan de cette image"
                              >
                                {processingImageId === item.id ? (
                                  <RefreshCw size={11} className="animate-spin text-emerald-600" />
                                ) : (
                                  <Scissors size={11} className="text-emerald-600" />
                                )}
                                <span>{processingImageId === item.id ? "Détourage..." : "Supprimer fond"}</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleRestoreOriginalImage(item.id)}
                                className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-600 border border-slate-300 rounded-md text-[9.5px] font-bold transition-all flex items-center space-x-1 cursor-pointer"
                                title="Restaurer l'image originale avec arrière-plan"
                              >
                                <RefreshCw size={11} />
                                <span>Original</span>
                              </button>
                            )}

                            {/* Button: Replace background with another image */}
                            <button
                              type="button"
                              onClick={() => setSelectingBgForItemId(selectingBgForItemId === item.id ? null : item.id)}
                              disabled={processingImageId === item.id}
                              className={`px-2 py-1 rounded-md text-[9.5px] font-bold transition-all flex items-center space-x-1 cursor-pointer border ${
                                selectingBgForItemId === item.id
                                  ? "bg-amber-600 text-white border-amber-600"
                                  : "bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-300"
                              }`}
                              title="Remplacer l'arrière-plan par une autre image de la galerie"
                            >
                              <ImageLucide size={11} className={selectingBgForItemId === item.id ? "text-white" : "text-amber-600"} />
                              <span>Remplacer fond</span>
                            </button>

                            {/* Delete from gallery */}
                            <button
                              type="button"
                              onClick={() => handleRemoveFromGallery(item.id)}
                              className="p-1 text-slate-400 hover:text-rose-500 hover:bg-rose-50 rounded-md transition-colors ml-auto cursor-pointer"
                              title="Supprimer de la galerie"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Background Selector Drawer */}
                      {selectingBgForItemId === item.id && (
                        <div className="mt-2.5 p-3 bg-amber-50/90 border border-amber-200/80 rounded-xl space-y-2.5 animate-in fade-in duration-200">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-extrabold text-amber-950 flex items-center gap-1">
                              <Sparkles size={12} className="text-amber-600" />
                              Choisir le nouvel arrière-plan :
                            </span>
                            <button
                              type="button"
                              onClick={() => setSelectingBgForItemId(null)}
                              className="text-[9px] font-bold text-slate-400 hover:text-slate-600 cursor-pointer"
                            >
                              Fermer ✕
                            </button>
                          </div>

                          {/* Option 1: Choose from existing gallery items */}
                          {gallery.filter(g => g.id !== item.id).length > 0 && (
                            <div>
                              <p className="text-[9px] font-extrabold text-amber-900 mb-1">Depuis la galerie :</p>
                              <div className="flex gap-2 overflow-x-auto pb-1 custom-scrollbar-h">
                                {gallery.filter(g => g.id !== item.id).map(bg => (
                                  <button
                                    key={bg.id}
                                    type="button"
                                    onClick={() => handleApplyBackgroundToItem(item.id, bg.originalUrl)}
                                    className="w-12 h-12 rounded-lg border-2 border-amber-300 hover:border-amber-600 overflow-hidden shrink-0 transition-all cursor-pointer relative group bg-white shadow-2xs"
                                    title={`Utiliser "${bg.name}" comme nouvel arrière-plan`}
                                  >
                                    <img src={bg.originalUrl} alt={bg.name} className="w-full h-full object-cover" />
                                    <div className="absolute inset-0 bg-amber-900/30 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                                      <Plus size={12} className="text-white" />
                                    </div>
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Option 2: Upload a new background image directly */}
                          <div>
                            <label className="w-full py-1.5 px-2 bg-white border border-amber-300 hover:border-amber-500 text-amber-900 rounded-lg text-[9.5px] font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all shadow-2xs hover:bg-amber-100/50">
                              <Upload size={11} className="text-amber-600" />
                              <span>Importer une nouvelle image de fond...</span>
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  if (file) {
                                    const reader = new FileReader();
                                    reader.onload = (ev) => {
                                      const bgDataUrl = ev.target?.result as string;
                                      if (bgDataUrl) {
                                        handleApplyBackgroundToItem(item.id, bgDataUrl);
                                      }
                                    };
                                    reader.readAsDataURL(file);
                                  }
                                }}
                              />
                            </label>
                          </div>

                          {/* Option 3: Studio preset backgrounds */}
                          <div>
                            <p className="text-[9px] font-extrabold text-amber-900 mb-1">Fonds Studio / Préréglés :</p>
                            <div className="grid grid-cols-2 gap-1.5">
                              {PRESET_BACKGROUNDS.map((p, idx) => (
                                <button
                                  key={idx}
                                  type="button"
                                  onClick={() => handleApplyBackgroundToItem(item.id, p.url)}
                                  className="py-1 px-2 bg-white border border-amber-200 hover:border-amber-400 text-slate-700 hover:text-amber-900 rounded-lg text-[9px] font-bold truncate transition-all text-left flex items-center gap-1.5 cursor-pointer"
                                >
                                  <div className="w-3.5 h-3.5 rounded-full shrink-0 border border-amber-300 overflow-hidden">
                                    <img src={p.url} alt="" className="w-full h-full object-cover" />
                                  </div>
                                  <span className="truncate">{p.name}</span>
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {activeSubTab === "table" && (
          <div className="space-y-4">
            <div>
              <h3 className="text-xs font-extrabold text-slate-800 uppercase tracking-wider flex items-center gap-1.5 mb-1">
                <FileSpreadsheet className="w-4 h-4 text-emerald-600" /> Tableaux & Excel Pro
              </h3>
              <p className="text-[10px] text-slate-400 font-medium leading-relaxed">
                Insérez de vrais tableaux intelligents avec formules de calcul (SOMME, MOYENNE) et exportez/importez vos données Excel au format CSV.
              </p>
            </div>

            {/* Page selection dropdown */}
            <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200/50 space-y-1.5">
              <label className="text-[10px] font-extrabold text-slate-500 uppercase tracking-wider block">
                📄 Page de destination du tableau :
              </label>
              <select
                value={tableTargetPageIndex}
                onChange={(e) => setTableTargetPageIndex(parseInt(e.target.value))}
                className="w-full text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:border-slate-300 px-3 py-2 rounded-lg outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all cursor-pointer"
              >
                {Array.from({ length: totalPages }).map((_, idx) => (
                  <option key={idx} value={idx}>
                    Page {idx + 1} {idx === activePageIndex ? "(Page active)" : ""}
                  </option>
                ))}
              </select>
            </div>

            {/* Presets Grid */}
            <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200/50 space-y-2">
              <span className="text-[9px] font-extrabold text-slate-400 uppercase tracking-wider block">Insérer un modèle</span>
                <button
                  onClick={() => onAddTable && onAddTable("ai-table", tableTargetPageIndex)}
                  className="flex items-center justify-between p-2 bg-gradient-to-r from-indigo-50 to-purple-50 hover:from-indigo-100 hover:to-purple-100 border border-indigo-200 hover:border-indigo-300 rounded-lg text-left transition-all cursor-pointer group"
                >
                  <div className="flex items-center space-x-2">
                    <div className="w-7 h-7 rounded bg-white flex items-center justify-center text-indigo-600 shadow-sm">
                      <Sparkles className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <p className="text-[11px] font-bold text-slate-800">IA Tableau Automatique</p>
                      <p className="text-[9px] text-slate-500">Générez un tableau via analyse IA</p>
                    </div>
                  </div>
                  <Plus className="w-3.5 h-3.5 text-indigo-400 group-hover:text-indigo-600" />
                </button>
                
                <div className="h-48 overflow-y-auto pr-1 space-y-2 custom-scrollbar">
                  {TABLE_TEMPLATES.map(tpl => {
                    const IconComp = IconMap[tpl.icon] || Grid;
                    return (
                      <button
                        key={tpl.id}
                        onClick={() => onAddTable && onAddTable(tpl.id, tableTargetPageIndex)}
                        className="w-full flex items-center justify-between p-2 bg-white hover:bg-slate-50 border border-slate-200 hover:border-slate-300 rounded-lg text-left transition-all cursor-pointer group"
                      >
                        <div className="flex items-center space-x-2 truncate">
                          <div className="w-7 h-7 rounded flex items-center justify-center shrink-0" style={{ backgroundColor: tpl.styles.headerBg, color: tpl.styles.themeColor }}>
                            <IconComp className="w-3.5 h-3.5" />
                          </div>
                          <div className="truncate">
                            <p className="text-[11px] font-bold text-slate-700 truncate">{tpl.name}</p>
                            <p className="text-[9px] text-slate-400 truncate">{tpl.description}</p>
                          </div>
                        </div>
                        <Plus className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-600 shrink-0 ml-1" />
                      </button>
                    );
                  })}
              </div>
            </div>

            {/* Editing Tools (Only active if a table block is selected) */}
            {selectedBlockType === "table" ? (
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-3">
                <span className="text-[10px] font-extrabold text-indigo-600 uppercase tracking-wider block flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 animate-pulse" /> ⚙️ Éditeur de Tableau Actif
                </span>

                {/* Rows & Columns adjustment */}
                <div>
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block mb-1.5">Lignes & Colonnes</span>
                  
                  {/* Manual Edit Button */}
                  <button
                    onClick={() => onEditTableMode && onEditTableMode()}
                    className="w-full flex items-center justify-center space-x-2 py-2 mb-2 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 hover:border-indigo-300 rounded-lg text-[10px] font-bold text-indigo-700 transition-colors cursor-pointer"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                    <span>Saisir / Modifier Données</span>
                  </button>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => onUpdateBlockStyle && onUpdateBlockStyle("table-add-row", "")}
                      className="flex items-center justify-center space-x-1 py-1.5 bg-white border border-slate-200 hover:bg-indigo-50/20 hover:border-indigo-300 rounded-lg text-[10px] font-bold text-slate-600 transition-colors cursor-pointer"
                    >
                      <Plus className="w-3 h-3 text-indigo-500" />
                      <span>Ajouter Ligne</span>
                    </button>
                    <button
                      onClick={() => onUpdateBlockStyle && onUpdateBlockStyle("table-delete-row", "")}
                      className="flex items-center justify-center space-x-1 py-1.5 bg-white border border-slate-200 hover:bg-rose-50/20 hover:border-rose-300 rounded-lg text-[10px] font-bold text-slate-600 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3 text-rose-500" />
                      <span>Retirer Ligne</span>
                    </button>
                    <button
                      onClick={() => onUpdateBlockStyle && onUpdateBlockStyle("table-add-col", "")}
                      className="flex items-center justify-center space-x-1 py-1.5 bg-white border border-slate-200 hover:bg-indigo-50/20 hover:border-indigo-300 rounded-lg text-[10px] font-bold text-slate-600 transition-colors cursor-pointer"
                    >
                      <Plus className="w-3 h-3 text-indigo-500" />
                      <span>Ajouter Col</span>
                    </button>
                    <button
                      onClick={() => onUpdateBlockStyle && onUpdateBlockStyle("table-delete-col", "")}
                      className="flex items-center justify-center space-x-1 py-1.5 bg-white border border-slate-200 hover:bg-rose-50/20 hover:border-rose-300 rounded-lg text-[10px] font-bold text-slate-600 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3 text-rose-500" />
                      <span>Retirer Col</span>
                    </button>
                  </div>
                </div>

                {/* Dimensions & Agrandissement */}
                <div className="pt-2.5 border-t border-slate-200/50 space-y-1.5">
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">Dimensions & Agrandissement</span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => onUpdateBlockStyle && onUpdateBlockStyle("stretch-to-page", "")}
                      className="flex items-center justify-center space-x-1 py-1.5 bg-indigo-600 hover:bg-indigo-700 rounded-lg text-[10px] font-bold text-white transition-colors cursor-pointer shadow-sm"
                      title="Agrandir la taille du tableau"
                    >
                      <Maximize2 className="w-3 h-3" />
                      <span>Agrandir (+)</span>
                    </button>
                    <button
                      onClick={() => onUpdateBlockStyle && onUpdateBlockStyle("shrink-to-normal", "")}
                      className="flex items-center justify-center space-x-1 py-1.5 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg text-[10px] font-bold text-slate-700 transition-colors cursor-pointer"
                      title="Réduire la taille du tableau"
                    >
                      <Minimize2 className="w-3 h-3" />
                      <span>Réduire (-)</span>
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div className="flex items-center justify-between px-2 py-1 bg-white border border-slate-200 rounded-lg text-[10px]">
                      <span className="font-bold text-slate-500">↔ Largeur</span>
                      <div className="flex items-center space-x-1">
                        <button
                          onClick={() => onUpdateBlockStyle && onUpdateBlockStyle("width-adjust", "-25")}
                          className="w-4 h-4 flex items-center justify-center hover:bg-slate-100 rounded font-bold text-slate-700 cursor-pointer"
                        >
                          -
                        </button>
                        <button
                          onClick={() => onUpdateBlockStyle && onUpdateBlockStyle("width-adjust", "25")}
                          className="w-4 h-4 flex items-center justify-center hover:bg-slate-100 rounded font-bold text-slate-700 cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    </div>
                    <div className="flex items-center justify-between px-2 py-1 bg-white border border-slate-200 rounded-lg text-[10px]">
                      <span className="font-bold text-slate-500">↕ Hauteur</span>
                      <div className="flex items-center space-x-1">
                        <button
                          onClick={() => onUpdateBlockStyle && onUpdateBlockStyle("height-adjust", "-25")}
                          className="w-4 h-4 flex items-center justify-center hover:bg-slate-100 rounded font-bold text-slate-700 cursor-pointer"
                        >
                          -
                        </button>
                        <button
                          onClick={() => onUpdateBlockStyle && onUpdateBlockStyle("height-adjust", "25")}
                          className="w-4 h-4 flex items-center justify-center hover:bg-slate-100 rounded font-bold text-slate-700 cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Theme palette */}
                <div>
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block mb-1.5">Couleur du Thème</span>
                  <div className="flex gap-2">
                    {[
                      { id: "indigo", bg: "bg-indigo-500", label: "Indigo" },
                      { id: "emerald", bg: "bg-emerald-500", label: "Emeraude" },
                      { id: "rose", bg: "bg-rose-500", label: "Rose" },
                      { id: "amber", bg: "bg-amber-500", label: "Ambre" },
                      { id: "blue", bg: "bg-blue-500", label: "Bleu" },
                      { id: "dark", bg: "bg-slate-800", label: "Sombre" },
                    ].map((theme) => (
                      <button
                        key={theme.id}
                        onClick={() => onUpdateBlockStyle && onUpdateBlockStyle("table-theme", theme.id)}
                        className={`w-5 h-5 rounded-full ${theme.bg} border border-white hover:scale-110 shadow-sm transition-transform cursor-pointer relative group`}
                        title={theme.label}
                      >
                        <span className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 hidden group-hover:block bg-slate-950 text-white text-[8px] font-extrabold px-1 py-0.5 rounded shadow whitespace-nowrap z-50">
                          {theme.label}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Excel & CSV Import/Export */}
                <div className="pt-2.5 border-t border-slate-200/50 space-y-2">
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">Intégration Excel / CSV</span>
                  <div className="grid grid-cols-2 gap-2">
                    {/* Import CSV */}
                    <label className="flex items-center justify-center space-x-1 py-1.5 bg-indigo-600 hover:bg-indigo-700 rounded-lg text-[10px] font-bold text-white transition-colors cursor-pointer text-center">
                      <Upload className="w-3 h-3" />
                      <span>Importer CSV</span>
                      <input
                        type="file"
                        accept=".csv"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const reader = new FileReader();
                          reader.onload = (event) => {
                            const text = event.target?.result as string;
                            if (!text) return;
                            const lines = text.split(/\r?\n/).filter(l => l.trim().length > 0);
                            if (lines.length === 0) return;
                            const parseCSVLine = (lineStr: string) => {
                              let arr = [];
                              let cur = "";
                              let inQuotes = false;
                              for (let i = 0; i < lineStr.length; i++) {
                                const char = lineStr[i];
                                if (char === '"') {
                                  inQuotes = !inQuotes;
                                } else if (char === ',' && !inQuotes) {
                                  arr.push(cur.trim());
                                  cur = "";
                                } else {
                                  cur += char;
                                }
                              }
                              arr.push(cur.trim());
                              return arr;
                            };
                            const parsedRows = lines.map(lineStr => parseCSVLine(lineStr));
                            const headers = parsedRows[0];
                            const rows = parsedRows.slice(1);
                            if (onUpdateBlockStyle) {
                              onUpdateBlockStyle("table-import-csv", JSON.stringify({ headers, rows }));
                            }
                          };
                          reader.readAsText(file);
                        }}
                        className="hidden"
                      />
                    </label>

                    {/* Export CSV */}
                    <button
                      onClick={() => {
                        if (!selectedBlockContent) return;
                        try {
                          const data = JSON.parse(selectedBlockContent);
                          const headerLine = data.headers.map((h: string) => `"${h.replace(/"/g, '""')}"`).join(",");
                          const rowsLines = data.rows.map((r: string[]) => 
                            r.map(cell => `"${(cell || "").toString().replace(/"/g, '""')}"`).join(",")
                          );
                          const csvContent = "data:text/csv;charset=utf-8,\uFEFF" + [headerLine, ...rowsLines].join("\n");
                          const encodedUri = encodeURI(csvContent);
                          const link = document.createElement("a");
                          link.setAttribute("href", encodedUri);
                          link.setAttribute("download", `export_table_excel_${Date.now()}.csv`);
                          link.setAttribute("target", "_blank");
                          link.setAttribute("rel", "noopener noreferrer");
                          document.body.appendChild(link);
                          link.click();
                          setTimeout(() => {
                            if (document.body.contains(link)) document.body.removeChild(link);
                          }, 5000);
                        } catch (err) {
                          console.error("CSV Export failure", err);
                        }
                      }}
                      className="flex items-center justify-center space-x-1 py-1.5 bg-emerald-600 hover:bg-emerald-700 rounded-lg text-[10px] font-bold text-white transition-colors cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                      <span>Exporter CSV</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200/50 text-center py-5">
                <Table className="w-6 h-6 text-slate-300 mx-auto mb-1.5 animate-bounce" />
                <p className="text-[10px] font-bold text-slate-500">Astuce Premium</p>
                <p className="text-[9px] text-slate-400 font-medium leading-relaxed max-w-[200px] mx-auto">
                  Sélectionnez un tableau sur votre document pour activer les outils de calcul Excel avancés et les options d'import/export de données.
                </p>
              </div>
            )}

            {/* Formules explanation card */}
            <div className="bg-gradient-to-br from-slate-900 to-indigo-950 p-3.5 rounded-xl border border-slate-800 text-white shadow-md space-y-2">
              <span className="text-[9px] font-extrabold text-indigo-400 uppercase tracking-widest block">💡 Guide des Formules</span>
              <p className="text-[9px] text-slate-300 font-medium leading-relaxed">
                Les cellules supportent des calculs dynamiques d'Excel. Double-cliquez sur une case pour taper une formule :
              </p>
              <div className="space-y-1 font-mono text-[8px] text-slate-200">
                <div className="flex items-center gap-1 bg-slate-800/40 p-1 rounded">
                  <span className="text-amber-400 font-bold">=B2*C2</span>
                  <span className="text-slate-400">Multiplication</span>
                </div>
                <div className="flex items-center gap-1 bg-slate-800/40 p-1 rounded">
                  <span className="text-amber-400 font-bold">=SUM(D2:D4)</span>
                  <span className="text-slate-400">Somme de plage</span>
                </div>
                <div className="flex items-center gap-1 bg-slate-800/40 p-1 rounded">
                  <span className="text-amber-400 font-bold">=AVERAGE(A1:B2)</span>
                  <span className="text-slate-400">Moyenne</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeSubTab === "style" && (
          <div className="space-y-4">
            {/* Page Background Color Option (ALWAYS VISIBLE) */}
            <div className="bg-slate-50 p-3 rounded-xl border border-slate-200/60 shadow-sm space-y-3">
              <span className="text-[10px] font-extrabold text-indigo-600 uppercase tracking-wider block flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 animate-pulse" /> 🎨 Arrière-plan de la Page #{activePageIndex + 1}
              </span>

              {/* Preset Solid Colors */}
              <div>
                <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block mb-1.5">Couleurs Solides Premium</span>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { name: "Blanc Pur", color: "#ffffff" },
                    { name: "Sable Doux", color: "#fdfbf7" },
                    { name: "Gris Platine", color: "#f8fafc" },
                    { name: "Rose Poudré", color: "#fff1f2" },
                    { name: "Bleu Brise", color: "#f0fdfa" },
                    { name: "Crème Vanille", color: "#fafaf9" },
                    { name: "Menthe Pastel", color: "#f0fdf4" },
                    { name: "Or Impérial", color: "#fef3c7" },
                    { name: "Onyx Sombre", color: "#0f172a" },
                    { name: "Ardoise Canva", color: "#1e293b" },
                  ].map((c) => (
                    <button
                      key={c.color}
                      onClick={() => onUpdatePageBackground && onUpdatePageBackground(c.color)}
                      className={`w-6 h-6 rounded-full border shadow-sm transition-transform hover:scale-110 flex items-center justify-center relative group cursor-pointer ${
                        pageBackground === c.color ? "ring-2 ring-indigo-500 ring-offset-1" : "border-slate-200"
                      }`}
                      style={{ backgroundColor: c.color }}
                      title={c.name}
                      type="button"
                    >
                      <span className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1 hidden group-hover:block bg-slate-900 text-white text-[8px] font-bold px-1.5 py-0.5 rounded shadow whitespace-nowrap z-50">{c.name}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Preset Premium Gradients */}
              <div>
                <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block mb-1.5">Dégradés Magiques Premium</span>
                <div className="grid grid-cols-4 gap-1.5">
                  {[
                    { name: "Aurore Douce", css: "linear-gradient(135deg, #ff9a9e 0%, #fecfef 99%, #fecfef 100%)" },
                    { name: "Ocean Fresh", css: "linear-gradient(135deg, #84fab0 0%, #8fd3f4 100%)" },
                    { name: "Brume d'Or", css: "linear-gradient(135deg, #f5f7fa 0%, #c3cfe2 100%)" },
                    { name: "Crépuscule d'Indigo", css: "linear-gradient(135deg, #a18cd1 0%, #fbc2eb 100%)" },
                    { name: "Lagon Turquoise", css: "linear-gradient(135deg, #e0c3fc 0%, #8ec5fc 100%)" },
                    { name: "Pêche Sucrée", css: "linear-gradient(135deg, #fad0c4 0%, #ffd1ff 100%)" },
                    { name: "Sable Chaud", css: "linear-gradient(135deg, #fdfbf7 0%, #e2ebf0 100%)" },
                    { name: "Espace Cosmique", css: "linear-gradient(135deg, #30cfd0 0%, #330867 100%)" },
                  ].map((g) => (
                    <button
                      key={g.name}
                      onClick={() => onUpdatePageBackground && onUpdatePageBackground(g.css)}
                      className={`h-6 rounded-lg border shadow-sm transition-transform hover:scale-105 relative group cursor-pointer ${
                        pageBackground === g.css ? "ring-2 ring-indigo-500 ring-offset-1" : "border-slate-200"
                      }`}
                      style={{ background: g.css }}
                      title={g.name}
                      type="button"
                    >
                      <span className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1 hidden group-hover:block bg-slate-900 text-white text-[8px] font-bold px-1.5 py-0.5 rounded shadow whitespace-nowrap z-50">{g.name}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Custom Pipette color picker for Pages */}
              <div className="flex items-center justify-between pt-1 border-t border-slate-200/50">
                <span className="text-[10px] font-bold text-slate-500">Teinte sur mesure (Pipette) :</span>
                <input 
                  type="color" 
                  value={pageBackground.startsWith("linear-gradient") ? "#ffffff" : pageBackground}
                  onChange={(e) => onUpdatePageBackground && onUpdatePageBackground(e.target.value)}
                  className="w-10 h-7 rounded-lg cursor-pointer border border-slate-200 overflow-hidden bg-white shadow-sm"
                  title="Choisir une couleur d'arrière-plan libre"
                />
              </div>
            </div>

            <div className="border-t border-slate-200/40 my-1" />

            {selectedBlockId ? (
              <div className="space-y-4">
                <div className="flex items-center space-x-2 text-emerald-700 bg-emerald-50 p-2.5 rounded-lg border border-emerald-100">
                  <Move size={14} />
                  <span className="text-xs font-bold">Élément sélectionné : Prêt à personnaliser !</span>
                </div>

                {/* Quick Styling buttons */}
                <div>
                  <span className="text-[10px] font-extrabold text-slate-500 uppercase tracking-widest block mb-2 flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-indigo-500" /> Palette de Couleurs Premium
                  </span>
                  <div className="flex flex-wrap gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                    {[
                      { name: "Or Impérial", color: "#bf953f" },
                      { name: "Indigo Intense", color: "#4f46e5" },
                      { name: "Émeraude Royale", color: "#065f46" },
                      { name: "Rose Blush", color: "#f43f5e" },
                      { name: "Noir Onyx", color: "#0f172a" },
                      { name: "Ardoise Canva", color: "#1e293b" },
                      { name: "Menthe Douce", color: "#10b981" },
                      { name: "Bleu Canva", color: "#3b82f6" },
                      { name: "Orange Premium", color: "#f97316" },
                      { name: "Jaune Soleil", color: "#eab308" },
                      { name: "Rouge Rubis", color: "#ef4444" },
                      { name: "Violet Royal", color: "#8b5cf6" },
                      { name: "Champagne", color: "#fef3c7" },
                      { name: "Blanc Pur", color: "#ffffff" },
                      { name: "Gris Platine", color: "#f1f5f9" },
                    ].map((c) => (
                      <button
                        key={c.color}
                        onClick={() => onUpdateBlockStyle("color", c.color)}
                        className="w-7 h-7 rounded-full border border-slate-200 shadow-sm transition-transform hover:scale-110 relative group flex items-center justify-center cursor-pointer"
                        style={{ backgroundColor: c.color }}
                        title={c.name}
                        type="button"
                      >
                        <span className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1 hidden group-hover:block bg-slate-900 text-white text-[8px] font-bold px-1.5 py-0.5 rounded shadow whitespace-nowrap z-50">{c.name}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Premium Gradients Swatches */}
                <div>
                  <span className="text-[10px] font-extrabold text-slate-500 uppercase tracking-widest block mb-2 flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-gradient-to-r from-pink-500 to-yellow-500" /> Dégradés de Couleurs Premium
                  </span>
                  <div className="grid grid-cols-4 gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                    {[
                      { name: "Sunset Glow", id: "grad-sunset", css: "linear-gradient(135deg, #ff416c, #ff4b2b)" },
                      { name: "Ocean Breeze", id: "grad-ocean", css: "linear-gradient(135deg, #00c6ff, #0072ff)" },
                      { name: "Premium Emerald", id: "grad-emerald", css: "linear-gradient(135deg, #11998e, #38ef7d)" },
                      { name: "Royal Purple", id: "grad-royal", css: "linear-gradient(135deg, #8e2de2, #4a00e0)" },
                      { name: "Premium Gold", id: "grad-gold", css: "linear-gradient(135deg, #bf953f, #fcf6ba, #b38728)" },
                      { name: "Cyberpunk Neon", id: "grad-cyber", css: "linear-gradient(135deg, #f107a3, #07f1ea)" },
                      { name: "Cosmic Nebula", id: "grad-cosmic", css: "linear-gradient(135deg, #3a1c71, #d76d77, #ffaf7b)" },
                      { name: "Nordic Aurora", id: "grad-aurora", css: "linear-gradient(135deg, #2193b0, #6dd5ed)" },
                    ].map((g) => (
                      <button
                        key={g.id}
                        onClick={() => onUpdateBlockStyle("color", selectedBlockType === "text" ? g.css : `url(#${g.id})`)}
                        className="h-7 rounded-lg border border-slate-200 shadow-sm transition-transform hover:scale-105 relative group cursor-pointer"
                        style={{ background: g.css }}
                        title={g.name}
                        type="button"
                      >
                        <span className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1 hidden group-hover:block bg-slate-900 text-white text-[8px] font-bold px-1.5 py-0.5 rounded shadow whitespace-nowrap z-50">{g.name}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Custom Color Picker Option */}
                <div>
                  <span className="text-[10px] font-extrabold text-slate-500 uppercase tracking-widest block mb-2 flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> Personnalisation de Couleur (Pipette)
                  </span>
                  <div className="flex items-center justify-between p-2.5 bg-slate-50 rounded-xl border border-slate-100">
                    <div className="flex items-center space-x-2">
                      <div className="w-5 h-5 rounded-full bg-gradient-to-tr from-rose-500 via-yellow-500 to-blue-500 shadow-sm" />
                      <span className="text-xs font-bold text-slate-700">Sélectionner sur mesure :</span>
                    </div>
                    <input 
                      type="color" 
                      onChange={(e) => onUpdateBlockStyle("color", e.target.value)}
                      className="w-10 h-8 rounded-lg cursor-pointer border border-slate-200 overflow-hidden bg-white shadow-sm"
                      title="Choisir une couleur libre"
                    />
                  </div>
                </div>

                {/* Sizing & Stretching Controls (Independent Dimensions) */}
                {true && (
                  <div>
                    <span className="text-[10px] font-extrabold text-slate-500 uppercase tracking-widest block mb-2 flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-500" /> Étirer & Redimensionner l'Élément
                    </span>
                    <div className="space-y-2.5 bg-slate-50 p-3 rounded-xl border border-slate-100">
                      {/* Width Control */}
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-700">Largeur (↔) :</span>
                        <div className="flex items-center space-x-1.5">
                          <button
                            onClick={() => onUpdateBlockStyle("width-adjust", "-20")}
                            className="w-8 h-8 flex items-center justify-center bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-lg font-black text-sm transition-colors cursor-pointer shadow-sm"
                            title="Rétrécir la largeur"
                            type="button"
                          >
                            -
                          </button>
                          <span className="text-[10px] font-mono font-bold text-slate-500 w-10 text-center">20px</span>
                          <button
                            onClick={() => onUpdateBlockStyle("width-adjust", "20")}
                            className="w-8 h-8 flex items-center justify-center bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-lg font-black text-sm transition-colors cursor-pointer shadow-sm"
                            title="Étirer la largeur (Rendre plus long)"
                            type="button"
                          >
                            +
                          </button>
                        </div>
                      </div>

                      {/* Height Control */}
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-700">Hauteur (↕) :</span>
                        <div className="flex items-center space-x-1.5">
                          <button
                            onClick={() => onUpdateBlockStyle("height-adjust", "-20")}
                            className="w-8 h-8 flex items-center justify-center bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-lg font-black text-sm transition-colors cursor-pointer shadow-sm"
                            title="Rétrécir la hauteur"
                            type="button"
                          >
                            -
                          </button>
                          <span className="text-[10px] font-mono font-bold text-slate-500 w-10 text-center">20px</span>
                          <button
                            onClick={() => onUpdateBlockStyle("height-adjust", "20")}
                            className="w-8 h-8 flex items-center justify-center bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-lg font-black text-sm transition-colors cursor-pointer shadow-sm"
                            title="Étirer la hauteur (Rendre plus haut)"
                            type="button"
                          >
                            +
                          </button>
                        </div>
                      </div>

                      {/* Formatting Presets */}
                      <div className="flex gap-1.5 pt-2 border-t border-slate-200/60">
                        <button
                          onClick={() => {
                            onUpdateBlockStyle("width-adjust", "100");
                            onUpdateBlockStyle("height-adjust", "-50");
                          }}
                          className="flex-1 py-1.5 px-2 bg-white hover:bg-indigo-50 hover:text-indigo-700 border border-slate-200 rounded-md text-[10px] font-extrabold uppercase transition-all cursor-pointer shadow-sm"
                          type="button"
                        >
                          Paysage (Allonger)
                        </button>
                        <button
                          onClick={() => {
                            onUpdateBlockStyle("width-adjust", "-50");
                            onUpdateBlockStyle("height-adjust", "100");
                          }}
                          className="flex-1 py-1.5 px-2 bg-white hover:bg-indigo-50 hover:text-indigo-700 border border-slate-200 rounded-md text-[10px] font-extrabold uppercase transition-all cursor-pointer shadow-sm"
                          type="button"
                        >
                          Portrait (Hauteur)
                        </button>
                      </div>

                      {/* Progressive Sizing Format +/- system */}
                      {selectedBlockType !== "table" && (
                        <div className="flex items-center justify-between bg-white hover:bg-slate-50 p-2 rounded-lg border border-slate-200 w-full mt-2 transition-all">
                          <span className="text-xs font-bold text-slate-700 flex items-center">
                            <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="mr-1.5 text-indigo-600">
                              <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
                            </svg>
                            Étirer progressivement ↔↕
                          </span>
                          <div className="flex items-center space-x-1.5">
                            <button
                              type="button"
                              onClick={() => onUpdateBlockStyle("shrink-to-normal", "")}
                              className="w-6 h-6 flex items-center justify-center bg-slate-150 hover:bg-slate-200 active:bg-slate-300 rounded border border-slate-300 text-slate-800 font-bold text-xs cursor-pointer transition-colors shadow-sm"
                              title="Réduire progressivement (-)"
                            >
                              -
                            </button>
                            <span className="text-[9px] text-slate-400 font-bold select-none">Taille</span>
                            <button
                              type="button"
                              onClick={() => onUpdateBlockStyle("stretch-to-page", "")}
                              className="w-6 h-6 flex items-center justify-center bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 text-white rounded border border-indigo-500 font-bold text-xs cursor-pointer transition-colors shadow-sm"
                              title="Agrandir progressivement (+)"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Custom Border Color */}
                <div>
                  <span className="text-[10px] font-extrabold text-slate-500 uppercase tracking-widest block mb-2 flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-slate-500" /> Couleur de Bordure de l'Élément
                  </span>
                  <div className="flex flex-wrap gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                    {[
                      { name: "Bleu foncé", color: "#1d4ed8" },
                      { name: "Vert foncé", color: "#047857" },
                      { name: "Rouge foncé", color: "#b91c1c" },
                      { name: "Orange foncé", color: "#c2410c" },
                      { name: "Ardoise", color: "#0f172a" },
                      { name: "Transparente", color: "transparent" },
                    ].map((c) => (
                      <button
                        key={c.color}
                        onClick={() => onUpdateBlockStyle("border-color", c.color)}
                        className="w-7 h-7 rounded border shadow-sm transition-transform hover:scale-110 flex items-center justify-center relative group cursor-pointer"
                        style={{ border: `3px solid ${c.color === "transparent" ? "#cbd5e1" : c.color}`, backgroundColor: "white" }}
                        title={c.name}
                        type="button"
                      >
                        {c.color === "transparent" && <span className="text-[8px] text-slate-400 font-bold">Sans</span>}
                        <span className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1 hidden group-hover:block bg-slate-900 text-white text-[8px] font-bold px-1.5 py-0.5 rounded shadow whitespace-nowrap z-50">{c.name}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Finition de l'Élément: Angles arrondis et Opacité */}
                <div className="space-y-3 bg-slate-50 p-3 rounded-xl border border-slate-100">
                  <span className="text-[10px] font-extrabold text-slate-500 uppercase tracking-widest block flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-indigo-500" /> Finition & Style
                  </span>
                  
                  {/* Rounded Corners */}
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700">Angles arrondis :</span>
                    <div className="flex items-center space-x-1.5">
                      <button
                        type="button"
                        onClick={() => onUpdateBlockStyle("element-border-radius", `${Math.max(0, currentRadius - 4)}`)}
                        className="w-6 h-6 flex items-center justify-center bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-lg font-black text-xs transition-colors shadow-sm cursor-pointer"
                      >
                        -
                      </button>
                      <span className="text-[10px] font-mono font-bold text-slate-600 min-w-[32px] text-center">{currentRadius}px</span>
                      <button
                        type="button"
                        onClick={() => onUpdateBlockStyle("element-border-radius", `${Math.min(200, currentRadius + 4)}`)}
                        className="w-6 h-6 flex items-center justify-center bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-lg font-black text-xs transition-colors shadow-sm cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  {/* Opacity */}
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700">Opacité :</span>
                    <div className="flex items-center space-x-1.5">
                      <button
                        type="button"
                        onClick={() => onUpdateBlockStyle("element-opacity", `${Math.max(10, currentOpacity - 10)}`)}
                        className="w-6 h-6 flex items-center justify-center bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-lg font-black text-xs transition-colors shadow-sm cursor-pointer"
                      >
                        -
                      </button>
                      <span className="text-[10px] font-mono font-bold text-slate-600 min-w-[32px] text-center">{currentOpacity}%</span>
                      <button
                        type="button"
                        onClick={() => onUpdateBlockStyle("element-opacity", `${Math.min(100, currentOpacity + 10)}`)}
                        className="w-6 h-6 flex items-center justify-center bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-lg font-black text-xs transition-colors shadow-sm cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>

                {/* Typography controls */}
                <div>
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-2">Format de Texte</span>
                  <div className="flex gap-1.5">
                    <button onClick={() => onUpdateBlockStyle("bold", "")} className="flex-1 py-1 px-2.5 bg-slate-100 hover:bg-slate-200 font-bold text-xs rounded transition-colors cursor-pointer">Gras</button>
                    <button onClick={() => onUpdateBlockStyle("italic", "")} className="flex-1 py-1 px-2.5 bg-slate-100 hover:bg-slate-200 italic text-xs rounded transition-colors cursor-pointer">Italique</button>
                    <button onClick={() => onUpdateBlockStyle("underline", "")} className="flex-1 py-1 px-2.5 bg-slate-100 hover:bg-slate-200 underline text-xs rounded transition-colors cursor-pointer">Souligné</button>
                  </div>

                  {selectedBlockType === "text" && (
                    <div className="space-y-3.5 pt-3 border-t border-slate-100 mt-3">
                      {/* Choose one of 32 pro fonts */}
                      <div>
                        <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1.5">Choix de la Police (32 Pro)</span>
                        <select
                          onChange={(e) => onUpdateBlockStyle("font-family", e.target.value)}
                          className="w-full bg-white hover:bg-slate-50 text-slate-800 text-[12px] font-semibold rounded-xl px-3 py-2 border border-slate-200 outline-none cursor-pointer h-10 transition-colors shadow-sm"
                        >
                          <option value="">-- Sélectionner une Police --</option>
                          {PREMIUM_FONTS.map((f) => (
                            <option key={f.value} value={f.value}>{f.name}</option>
                          ))}
                        </select>
                      </div>

                      {/* Font Stretch & Spacing options */}
                      <div className="space-y-2.5 bg-indigo-50/50 p-3 rounded-xl border border-indigo-100/60">
                        <span className="text-[10px] font-extrabold text-indigo-600 uppercase tracking-wider block mb-1 flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 animate-pulse" /> 📐 Étirement de Police & Espacement
                        </span>
                        
                        {/* Horizontal scaling */}
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-700">Étirer la Police (↔) :</span>
                          <div className="flex items-center space-x-1.5">
                            <button
                              onClick={() => onUpdateBlockStyle("scale-x-adjust", "-0.1")}
                              className="w-8 h-8 flex items-center justify-center bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-lg font-black text-xs cursor-pointer shadow-sm"
                              title="Compresser horizontalement"
                              type="button"
                            >
                              -
                            </button>
                            <span className="text-[9px] font-mono font-bold text-slate-500 w-10 text-center">Échelle</span>
                            <button
                              onClick={() => onUpdateBlockStyle("scale-x-adjust", "0.1")}
                              className="w-8 h-8 flex items-center justify-center bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-lg font-black text-xs cursor-pointer shadow-sm"
                              title="Étirer horizontalement"
                              type="button"
                            >
                              +
                            </button>
                          </div>
                        </div>

                        {/* Letter Spacing */}
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-700">Espacement Lettres :</span>
                          <div className="flex items-center space-x-1.5">
                            <button
                              onClick={() => onUpdateBlockStyle("letter-spacing-adjust", "-1")}
                              className="w-8 h-8 flex items-center justify-center bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-lg font-black text-xs cursor-pointer shadow-sm"
                              title="Resserrer les lettres"
                              type="button"
                            >
                              -
                            </button>
                            <span className="text-[9px] font-mono font-bold text-slate-500 w-10 text-center">px</span>
                            <button
                              onClick={() => onUpdateBlockStyle("letter-spacing-adjust", "1")}
                              className="w-8 h-8 flex items-center justify-center bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-lg font-black text-xs cursor-pointer shadow-sm"
                              title="Espacer les lettres"
                              type="button"
                            >
                              +
                            </button>
                          </div>
                        </div>

                        {/* Line Height */}
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-700">Interligne Lignes :</span>
                          <div className="flex items-center space-x-1.5">
                            <button
                              onClick={() => onUpdateBlockStyle("line-height-adjust", "-0.1")}
                              className="w-8 h-8 flex items-center justify-center bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-lg font-black text-xs cursor-pointer shadow-sm"
                              title="Serrer les lignes"
                              type="button"
                            >
                              -
                            </button>
                            <span className="text-[9px] font-mono font-bold text-slate-500 w-10 text-center">em</span>
                            <button
                              onClick={() => onUpdateBlockStyle("line-height-adjust", "0.1")}
                              className="w-8 h-8 flex items-center justify-center bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-lg font-black text-xs cursor-pointer shadow-sm"
                              title="Espacer les lignes"
                              type="button"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Apply 30 elite pre-designed text styles with premium colors & gradients */}
                      <div>
                        <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-2 flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 animate-pulse" /> Styles d'Élite Raccourcis (30 Presets)
                        </span>
                        <div className="grid grid-cols-2 gap-1.5 max-h-[190px] overflow-y-auto pr-1 custom-scrollbar">
                          {PREMIUM_STYLED_FONTS.map((font, idx) => {
                            const isGradient = font.config.color.startsWith("linear-gradient");
                            return (
                              <button
                                key={idx}
                                onClick={() => onUpdateBlockStyle("apply-premium-style", JSON.stringify(font.config))}
                                className="text-left bg-white hover:bg-slate-50 border border-slate-200 hover:border-indigo-400 rounded-lg p-2.5 transition-all cursor-pointer shadow-sm relative overflow-hidden group flex flex-col gap-0.5"
                                type="button"
                                title={`Appliquer le style ${font.name}`}
                              >
                                <span className="text-[8px] font-extrabold text-indigo-500 tracking-wider uppercase truncate w-full">{font.name}</span>
                                <div
                                  style={{
                                    fontFamily: font.config.fontFamily,
                                    fontWeight: font.config.fontWeight as any,
                                    fontStyle: font.config.fontStyle || "normal",
                                    ...(isGradient ? {
                                      background: font.config.color,
                                      WebkitBackgroundClip: "text",
                                      WebkitTextFillColor: "transparent",
                                      backgroundImage: font.config.color,
                                    } : {
                                      color: font.config.color
                                    })
                                  }}
                                  className="text-[11px] font-bold truncate leading-none w-full mt-1.5 pb-0.5"
                                >
                                  {font.config.text}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Element Layer placement */}
                <div>
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-2">Position de l'élément (Calques)</span>
                  <div className="flex gap-2">
                    <button
                      onClick={() => onUpdateBlockStyle("z-index-back", "")}
                      className="flex-1 py-1.5 px-3 bg-slate-100 hover:bg-slate-200 text-[10px] font-bold rounded flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Layers className="w-3.5 h-3.5 rotate-180" />
                      Mettre à l'arrière
                    </button>
                    <button
                      onClick={() => onUpdateBlockStyle("z-index-front", "")}
                      className="flex-1 py-1.5 px-3 bg-slate-100 hover:bg-slate-200 text-[10px] font-bold rounded flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Layers className="w-3.5 h-3.5" />
                      Mettre au premier plan
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-center py-10 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                <Palette className="w-8 h-8 text-slate-400 mx-auto mb-2 animate-bounce" />
                <p className="text-xs font-bold text-slate-700">Aucun élément sélectionné</p>
                <p className="text-[10px] text-slate-400 mt-1 px-4 leading-relaxed">
                  Cliquez sur n'importe quel texte, forme ou image de votre page en mode Déplacement pour débloquer sa palette de styles Canva Pro !
                </p>
              </div>
            )}
          </div>
        )}

        {activeSubTab === "format" && smartDocument && onUpdateStyle && (
          <div className="space-y-4 animate-fade-in">
            <FormattingPanel
              document={smartDocument}
              onUpdateStyle={onUpdateStyle}
              onTriggerSave={onTriggerSave || (() => {})}
            />
          </div>
        )}
      </div>

      {/* Info Footer */}
      <div className="p-3 border-t border-slate-100 bg-slate-50 shrink-0 text-[10px] text-slate-400 font-mono text-center select-none">
        Page active: <span className="font-bold text-slate-600">#{activePageIndex + 1}</span>
      </div>
    </div>
  );
}
