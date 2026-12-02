import React, { useState, useEffect } from "react";
import { SmartDocument, DocumentElement } from "../types";
import { Lock, Unlock, AlignLeft, AlignCenter, AlignRight, AlignStartVertical, AlignCenterVertical, AlignEndVertical, Maximize, Ruler } from "lucide-react";
import { useTranslation } from "react-i18next";

interface DimensionsPanelProps {
  document: SmartDocument;
  selectedElementId: string | null;
  onChangeDocument: (doc: SmartDocument) => void;
}

const PAGE_WIDTH_PX = 794;
const PAGE_HEIGHT_PX = 1123;

export function DimensionsPanel({ document, selectedElementId, onChangeDocument }: DimensionsPanelProps) {
  const { t } = useTranslation();
  const [localWidth, setLocalWidth] = useState<string>("");
  const [localHeight, setLocalHeight] = useState<string>("");
  const [localX, setLocalX] = useState<string>("");
  const [localY, setLocalY] = useState<string>("");

  const selectedElement = document.elements?.find(e => e.id === selectedElementId);

  useEffect(() => {
    if (selectedElement) {
      setLocalWidth(Math.round(selectedElement.width).toString());
      setLocalHeight(Math.round(selectedElement.height).toString());
      // x and y are in % in the model, let's convert to px for user, or keep it simple?
      // Wait, if x and y are in %, it's easier to show them in mm or px.
      // 100% = PAGE_WIDTH_PX.
      const pxX = (selectedElement.x / 100) * PAGE_WIDTH_PX;
      const pxY = (selectedElement.y / 100) * PAGE_HEIGHT_PX;
      setLocalX(Math.round(pxX).toString());
      setLocalY(Math.round(pxY).toString());
    }
  }, [selectedElement]);

  if (!selectedElement) {
    return (
      <div className="p-4 text-center text-slate-500 text-sm">
        <Ruler className="mx-auto mb-2 opacity-50" size={24} />
        <p>{t("dimensionsPanel.selectPrompt")}</p>
      </div>
    );
  }

  const isLocked = selectedElement.lockAspectRatio ?? true;
  const ratio = selectedElement.aspectRatio || (selectedElement.width / selectedElement.height);

  
  const constrainBounds = (w: number, h: number, xPct: number, yPct: number, keepRatio: boolean, rt: number, driving: string) => {
    let newW = w;
    let newH = h;
    let newXpx = (xPct / 100) * PAGE_WIDTH_PX;
    let newYpx = (yPct / 100) * PAGE_HEIGHT_PX;

    if (keepRatio) {
      if (driving === 'width' || driving === 'x' || driving === 'y') {
         newH = newW / rt;
      } else if (driving === 'height') {
         newW = newH * rt;
      }
      
      if (newW > PAGE_WIDTH_PX) {
         newW = PAGE_WIDTH_PX;
         newH = newW / rt;
      }
      if (newH > PAGE_HEIGHT_PX) {
         newH = PAGE_HEIGHT_PX;
         newW = newH * rt;
      }
    } else {
      if (newW > PAGE_WIDTH_PX) newW = PAGE_WIDTH_PX;
      if (newH > PAGE_HEIGHT_PX) newH = PAGE_HEIGHT_PX;
    }

    if (newXpx < 0) newXpx = 0;
    if (newYpx < 0) newYpx = 0;
    if (newXpx + newW > PAGE_WIDTH_PX) newXpx = PAGE_WIDTH_PX - newW;
    if (newYpx + newH > PAGE_HEIGHT_PX) newYpx = PAGE_HEIGHT_PX - newH;

    return { width: newW, height: newH, x: (newXpx / PAGE_WIDTH_PX) * 100, y: (newYpx / PAGE_HEIGHT_PX) * 100, xPx: newXpx, yPx: newYpx };
  };

  const updateElement = (updates: Partial<DocumentElement>) => {
    const newElements = document.elements.map(el => 
      el.id === selectedElement.id ? { ...el, ...updates } : el
    );
    onChangeDocument({ ...document, elements: newElements });
  };

  const applyConstrained = (w: number, h: number, xPct: number, yPct: number, driving: string) => {
    const res = constrainBounds(w, h, xPct, yPct, isLocked, ratio, driving);
    setLocalWidth(Math.round(res.width).toString());
    setLocalHeight(Math.round(res.height).toString());
    setLocalX(Math.round(res.xPx).toString());
    setLocalY(Math.round(res.yPx).toString());
    updateElement({ width: res.width, height: res.height, x: res.x, y: res.y, aspectRatio: isLocked ? undefined : res.width / res.height });
  };

  const handleWidthChange = (val: string) => {
    setLocalWidth(val);
    const num = parseFloat(val);
    if (!isNaN(num) && num > 0) applyConstrained(num, selectedElement.height, selectedElement.x, selectedElement.y, 'width');
  };

  const handleHeightChange = (val: string) => {
    setLocalHeight(val);
    const num = parseFloat(val);
    if (!isNaN(num) && num > 0) applyConstrained(selectedElement.width, num, selectedElement.x, selectedElement.y, 'height');
  };

  const handleXChange = (val: string) => {
    setLocalX(val);
    const num = parseFloat(val);
    if (!isNaN(num)) applyConstrained(selectedElement.width, selectedElement.height, (num / PAGE_WIDTH_PX) * 100, selectedElement.y, 'x');
  };

  const handleYChange = (val: string) => {
    setLocalY(val);
    const num = parseFloat(val);
    if (!isNaN(num)) applyConstrained(selectedElement.width, selectedElement.height, selectedElement.x, (num / PAGE_HEIGHT_PX) * 100, 'y');
  };

  const toggleLock = () => {
    updateElement({ 
      lockAspectRatio: !isLocked,
      aspectRatio: selectedElement.width / selectedElement.height
    });
  };

  const applyPreset = (scale: number) => {
    let w = selectedElement.width * scale;
    let h = selectedElement.height * scale;
    if (selectedElement.originalWidth && selectedElement.originalHeight) {
      w = selectedElement.originalWidth * scale;
      h = selectedElement.originalHeight * scale;
    }
    applyConstrained(w, h, selectedElement.x, selectedElement.y, 'width');
  };
const fitToPage = () => {
    // Keep ratio, fit within page bounds
    const pageRatio = PAGE_WIDTH_PX / PAGE_HEIGHT_PX;
    if (ratio > pageRatio) {
      // Fit to width
      const w = PAGE_WIDTH_PX;
      const h = w / ratio;
      updateElement({ width: w, height: h, x: 0, y: ((PAGE_HEIGHT_PX - h) / 2 / PAGE_HEIGHT_PX) * 100 });
    } else {
      // Fit to height
      const h = PAGE_HEIGHT_PX;
      const w = h * ratio;
      updateElement({ width: w, height: h, y: 0, x: ((PAGE_WIDTH_PX - w) / 2 / PAGE_WIDTH_PX) * 100 });
    }
  };

  const fillPage = () => {
    // Fill page regardless of ratio, but we should probably keep ratio if locked and center it?
    // The prompt says "REMPLIR LA PAGE -> l'image couvre toute la page, conserver les proportions, le system peut recadrer".
    // For CSS, we just make it width PAGE_WIDTH_PX and height PAGE_HEIGHT_PX, and we could rely on object-fit: cover, 
    // but the editor renders it via html2canvas/jspdf which might not support object-fit perfectly.
    // However, if we just set width and height to full, let's see.
    const pageRatio = PAGE_WIDTH_PX / PAGE_HEIGHT_PX;
    if (ratio > pageRatio) {
      // Image is wider. Match height to page.
      const h = PAGE_HEIGHT_PX;
      const w = h * ratio;
      updateElement({ width: w, height: h, y: 0, x: ((PAGE_WIDTH_PX - w) / 2 / PAGE_WIDTH_PX) * 100 });
    } else {
      // Image is taller. Match width to page.
      const w = PAGE_WIDTH_PX;
      const h = w / ratio;
      updateElement({ width: w, height: h, x: 0, y: ((PAGE_HEIGHT_PX - h) / 2 / PAGE_HEIGHT_PX) * 100 });
    }
  };

  const align = (type: 'left'|'center-h'|'right'|'top'|'center-v'|'bottom'|'center-page') => {
    let newX = selectedElement.x;
    let newY = selectedElement.y;

    if (type === 'left') newX = 0;
    if (type === 'center-h') newX = ((PAGE_WIDTH_PX - selectedElement.width) / 2 / PAGE_WIDTH_PX) * 100;
    if (type === 'right') newX = ((PAGE_WIDTH_PX - selectedElement.width) / PAGE_WIDTH_PX) * 100;
    
    if (type === 'top') newY = 0;
    if (type === 'center-v') newY = ((PAGE_HEIGHT_PX - selectedElement.height) / 2 / PAGE_HEIGHT_PX) * 100;
    if (type === 'bottom') newY = ((PAGE_HEIGHT_PX - selectedElement.height) / PAGE_HEIGHT_PX) * 100;

    if (type === 'center-page') {
      newX = ((PAGE_WIDTH_PX - selectedElement.width) / 2 / PAGE_WIDTH_PX) * 100;
      newY = ((PAGE_HEIGHT_PX - selectedElement.height) / 2 / PAGE_HEIGHT_PX) * 100;
    }

    updateElement({ x: newX, y: newY });
  };

  // Check if warning is needed (scaled up > 150%)
  const isScaledUp = selectedElement.originalWidth && selectedElement.width > selectedElement.originalWidth * 1.5;

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-xs font-bold text-slate-900 tracking-tight mb-3 uppercase flex items-center gap-2">
          <Ruler size={14} className="text-blue-500" />
          {t("dimensionsPanel.dimensionsHeading")}
        </h3>
        
        <div className="flex items-center gap-3">
          <div className="flex-1 space-y-1">
            <label className="text-[10px] font-bold text-slate-500 uppercase">{t("dimensionsPanel.widthLabel")}</label>
            <input
              type="number"
              value={localWidth}
              onChange={(e) => handleWidthChange(e.target.value)}
              className="w-full bg-white border border-slate-200 rounded-md px-2 py-1.5 text-xs font-semibold focus:border-blue-500 outline-none"
            />
          </div>
          
          <button 
            onClick={toggleLock}
            className={`mt-4 p-1.5 rounded-md transition-colors ${isLocked ? 'bg-blue-50 text-blue-600' : 'bg-slate-50 text-slate-400'}`}
            title={isLocked ? t("dimensionsPanel.lockTitle") : t("dimensionsPanel.unlockTitle")}
          >
            {isLocked ? <Lock size={14} /> : <Unlock size={14} />}
          </button>

          <div className="flex-1 space-y-1">
            <label className="text-[10px] font-bold text-slate-500 uppercase">{t("dimensionsPanel.heightLabel")}</label>
            <input
              type="number"
              value={localHeight}
              onChange={(e) => handleHeightChange(e.target.value)}
              className="w-full bg-white border border-slate-200 rounded-md px-2 py-1.5 text-xs font-semibold focus:border-blue-500 outline-none"
            />
          </div>
        </div>

        {isScaledUp && (
          <div className="mt-2 p-2 bg-amber-50 text-amber-700 text-[10px] font-semibold rounded border border-amber-200">
            {t("dimensionsPanel.upscaleWarning")}
          </div>
        )}

        <div className="mt-3 grid grid-cols-4 gap-2">
          <button onClick={() => applyPreset(0.25)} className="px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded text-[10px] font-bold text-slate-700">25%</button>
          <button onClick={() => applyPreset(0.50)} className="px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded text-[10px] font-bold text-slate-700">50%</button>
          <button onClick={() => applyPreset(0.75)} className="px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded text-[10px] font-bold text-slate-700">75%</button>
          <button onClick={() => applyPreset(1.00)} className="px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded text-[10px] font-bold text-slate-700">100%</button>
        </div>
        
        <div className="mt-2 grid grid-cols-2 gap-2">
          <button onClick={fitToPage} className="px-2 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded border border-blue-200 text-[10px] font-bold flex items-center justify-center gap-1">
            <Maximize size={12} /> {t("dimensionsPanel.fitBtn")}
          </button>
          <button onClick={fillPage} className="px-2 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded border border-indigo-200 text-[10px] font-bold flex items-center justify-center gap-1">
            {t("dimensionsPanel.fillPageBtn")}
          </button>
        </div>
      </div>

      <div className="pt-4 border-t border-slate-100">
        <h3 className="text-xs font-bold text-slate-900 tracking-tight mb-3 uppercase">
          {t("dimensionsPanel.positionHeading")}
        </h3>
        
        <div className="flex items-center gap-3 mb-4">
          <div className="flex-1 space-y-1">
            <label className="text-[10px] font-bold text-slate-500 uppercase">{t("dimensionsPanel.xLabel")}</label>
            <input
              type="number"
              value={localX}
              onChange={(e) => handleXChange(e.target.value)}
              className="w-full bg-white border border-slate-200 rounded-md px-2 py-1.5 text-xs font-semibold focus:border-blue-500 outline-none"
            />
          </div>
          <div className="flex-1 space-y-1">
            <label className="text-[10px] font-bold text-slate-500 uppercase">{t("dimensionsPanel.yLabel")}</label>
            <input
              type="number"
              value={localY}
              onChange={(e) => handleYChange(e.target.value)}
              className="w-full bg-white border border-slate-200 rounded-md px-2 py-1.5 text-xs font-semibold focus:border-blue-500 outline-none"
            />
          </div>
        </div>

        <div className="space-y-2">
          <label className="text-[10px] font-bold text-slate-500 uppercase">{t("dimensionsPanel.quickAlignLabel")}</label>
          <div className="flex items-center gap-1">
            <button onClick={() => align('left')} className="p-1.5 bg-slate-100 hover:bg-slate-200 rounded text-slate-600 flex-1 flex justify-center"><AlignLeft size={14} /></button>
            <button onClick={() => align('center-h')} className="p-1.5 bg-slate-100 hover:bg-slate-200 rounded text-slate-600 flex-1 flex justify-center"><AlignCenter size={14} /></button>
            <button onClick={() => align('right')} className="p-1.5 bg-slate-100 hover:bg-slate-200 rounded text-slate-600 flex-1 flex justify-center"><AlignRight size={14} /></button>
          </div>
          <div className="flex items-center gap-1">
            <button onClick={() => align('top')} className="p-1.5 bg-slate-100 hover:bg-slate-200 rounded text-slate-600 flex-1 flex justify-center"><AlignStartVertical size={14} /></button>
            <button onClick={() => align('center-v')} className="p-1.5 bg-slate-100 hover:bg-slate-200 rounded text-slate-600 flex-1 flex justify-center"><AlignCenterVertical size={14} /></button>
            <button onClick={() => align('bottom')} className="p-1.5 bg-slate-100 hover:bg-slate-200 rounded text-slate-600 flex-1 flex justify-center"><AlignEndVertical size={14} /></button>
          </div>
          <button onClick={() => align('center-page')} className="w-full mt-1 px-2 py-1.5 bg-slate-800 hover:bg-slate-900 text-white rounded text-[10px] font-bold uppercase tracking-wider">
            {t("dimensionsPanel.centerPageBtn")}
          </button>
        </div>
      </div>
    </div>
  );
}
