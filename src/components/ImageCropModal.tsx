import React, { useState, useRef, useEffect } from 'react';
import { X, Check, Crop, RotateCcw } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface ImageCropModalProps {
  imageUrl: string;
  initialWidth: number;
  initialHeight: number;
  onClose: () => void;
  onApplyCrop: (croppedDataUrl: string, newWidth: number, newHeight: number) => void;
}

export const ImageCropModal: React.FC<ImageCropModalProps> = ({
  imageUrl,
  initialWidth,
  initialHeight,
  onClose,
  onApplyCrop
}) => {
  const { t } = useTranslation();
  // Crop box in percentage (0..100) relative to displayed image
  const [cropRect, setCropRect] = useState({ x: 5, y: 5, w: 90, h: 90 });
  const [aspectPreset, setAspectPreset] = useState<'free' | '1:1' | '4:3' | '16:9'>('free');
  const containerRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const [dragMode, setDragMode] = useState<string | null>(null);
  const dragStartRef = useRef({ clientX: 0, clientY: 0, rect: { x: 5, y: 5, w: 90, h: 90 } });

  const applyAspectPreset = (preset: 'free' | '1:1' | '4:3' | '16:9') => {
    setAspectPreset(preset);
    if (preset === 'free') {
      setCropRect({ x: 5, y: 5, w: 90, h: 90 });
      return;
    }
    if (preset === '1:1') {
      setCropRect({ x: 15, y: 15, w: 70, h: 70 });
    } else if (preset === '4:3') {
      setCropRect({ x: 10, y: 15, w: 80, h: 60 });
    } else if (preset === '16:9') {
      setCropRect({ x: 10, y: 22, w: 80, h: 45 });
    }
  };

  const handlePointerDown = (e: React.PointerEvent, mode: string) => {
    e.preventDefault();
    e.stopPropagation();
    setDragMode(mode);
    dragStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      rect: { ...cropRect }
    };
  };

  useEffect(() => {
    if (!dragMode) return;

    const handlePointerMove = (e: PointerEvent) => {
      const container = containerRef.current;
      if (!container) return;
      const bounds = container.getBoundingClientRect();
      if (bounds.width <= 0 || bounds.height <= 0) return;

      const dx = ((e.clientX - dragStartRef.current.clientX) / bounds.width) * 100;
      const dy = ((e.clientY - dragStartRef.current.clientY) / bounds.height) * 100;
      const start = dragStartRef.current.rect;

      let { x, y, w, h } = start;

      if (dragMode === 'move') {
        x = Math.max(0, Math.min(100 - w, start.x + dx));
        y = Math.max(0, Math.min(100 - h, start.y + dy));
      } else {
        if (dragMode.includes('e')) {
          w = Math.max(10, Math.min(100 - start.x, start.w + dx));
        }
        if (dragMode.includes('s')) {
          h = Math.max(10, Math.min(100 - start.y, start.h + dy));
        }
        if (dragMode.includes('w')) {
          const maxDeltaX = start.w - 10;
          const clampedDx = Math.max(-start.x, Math.min(maxDeltaX, dx));
          x = start.x + clampedDx;
          w = start.w - clampedDx;
        }
        if (dragMode.includes('n')) {
          const maxDeltaY = start.h - 10;
          const clampedDy = Math.max(-start.y, Math.min(maxDeltaY, dy));
          y = start.y + clampedDy;
          h = start.h - clampedDy;
        }
      }

      setCropRect({
        x: Number(x.toFixed(1)),
        y: Number(y.toFixed(1)),
        w: Number(w.toFixed(1)),
        h: Number(h.toFixed(1))
      });
    };

    const handlePointerUp = () => {
      setDragMode(null);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [dragMode]);

  const handleConfirmCrop = () => {
    const img = imgRef.current;
    if (!img || !img.naturalWidth || !img.naturalHeight) {
      onClose();
      return;
    }

    const sx = Math.round((cropRect.x / 100) * img.naturalWidth);
    const sy = Math.round((cropRect.y / 100) * img.naturalHeight);
    const sw = Math.max(4, Math.round((cropRect.w / 100) * img.naturalWidth));
    const sh = Math.max(4, Math.round((cropRect.h / 100) * img.naturalHeight));

    const canvas = document.createElement('canvas');
    canvas.width = sw;
    canvas.height = sh;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      onClose();
      return;
    }

    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
    const croppedDataUrl = canvas.toDataURL('image/png');

    const newW = Math.max(24, Math.round(initialWidth * (cropRect.w / 100)));
    const newH = Math.max(24, Math.round(initialHeight * (cropRect.h / 100)));

    onApplyCrop(croppedDataUrl, newW, newH);
  };

  return (
    <div
      className="fixed inset-0 z-[10000] bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-800/60">
          <div className="flex items-center gap-2">
            <Crop size={18} className="text-blue-600" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {t('imageCrop.title')}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Aspect Ratio Presets */}
        <div className="px-5 py-2.5 bg-slate-100/70 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-1.5">
            {(
              [
                { id: 'free', label: t('imageCrop.presetFree') },
                { id: '1:1', label: t('imageCrop.presetSquare') },
                { id: '4:3', label: t('imageCrop.presetPhoto') },
                { id: '16:9', label: t('imageCrop.presetWide') }
              ] as const
            ).map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyAspectPreset(preset.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer transition-colors ${
                  aspectPreset === preset.id
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 hover:bg-slate-50'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setCropRect({ x: 0, y: 0, w: 100, h: 100 })}
            className="px-2.5 py-1 rounded-md text-xs font-semibold text-slate-600 hover:text-slate-900 flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw size={13} />
            <span>{t('imageCrop.reset')}</span>
          </button>
        </div>

        {/* Interactive Crop Stage */}
        <div className="p-6 bg-slate-900 flex items-center justify-center min-h-[300px] max-h-[60vh] overflow-hidden select-none">
          <div ref={containerRef} className="relative inline-block max-w-full max-h-[50vh]">
            <img
              ref={imgRef}
              src={imageUrl}
              alt={t('imageCrop.previewAlt')}
              crossOrigin="anonymous"
              className="max-w-full max-h-[50vh] block object-contain pointer-events-none select-none opacity-45"
            />

            {/* Active Crop Window */}
            <div
              onPointerDown={(e) => handlePointerDown(e, 'move')}
              style={{
                left: `${cropRect.x}%`,
                top: `${cropRect.y}%`,
                width: `${cropRect.w}%`,
                height: `${cropRect.h}%`,
                touchAction: 'none'
              }}
              className="absolute border-2 border-blue-500 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)] cursor-move z-10"
            >
              {/* Rule of thirds grid */}
              <div className="absolute inset-0 grid grid-cols-3 grid-rows-3 pointer-events-none">
                <div className="border-r border-b border-white/30" />
                <div className="border-r border-b border-white/30" />
                <div className="border-b border-white/30" />
                <div className="border-r border-b border-white/30" />
                <div className="border-r border-b border-white/30" />
                <div className="border-b border-white/30" />
                <div className="border-r border-white/30" />
                <div className="border-r border-white/30" />
                <div />
              </div>

              {/* 4 Corner Handles */}
              {[
                { mode: 'nw', cls: '-top-2 -left-2 cursor-nwse-resize' },
                { mode: 'ne', cls: '-top-2 -right-2 cursor-nesw-resize' },
                { mode: 'se', cls: '-bottom-2 -right-2 cursor-nwse-resize' },
                { mode: 'sw', cls: '-bottom-2 -left-2 cursor-nesw-resize' }
              ].map((h) => (
                <div
                  key={h.mode}
                  onPointerDown={(e) => handlePointerDown(e, h.mode)}
                  style={{ touchAction: 'none' }}
                  className={`absolute w-4 h-4 bg-white border-2 border-blue-600 rounded-xs shadow-md z-20 ${h.cls}`}
                />
              ))}

              {/* 4 Side Handles */}
              <div
                onPointerDown={(e) => handlePointerDown(e, 'n')}
                style={{ touchAction: 'none' }}
                className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-6 h-3 bg-white border border-blue-600 rounded-xs cursor-ns-resize z-20"
              />
              <div
                onPointerDown={(e) => handlePointerDown(e, 's')}
                style={{ touchAction: 'none' }}
                className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-6 h-3 bg-white border border-blue-600 rounded-xs cursor-ns-resize z-20"
              />
              <div
                onPointerDown={(e) => handlePointerDown(e, 'w')}
                style={{ touchAction: 'none' }}
                className="absolute top-1/2 -left-1.5 -translate-y-1/2 w-3 h-6 bg-white border border-blue-600 rounded-xs cursor-ew-resize z-20"
              />
              <div
                onPointerDown={(e) => handlePointerDown(e, 'e')}
                style={{ touchAction: 'none' }}
                className="absolute top-1/2 -right-1.5 -translate-y-1/2 w-3 h-6 bg-white border border-blue-600 rounded-xs cursor-ew-resize z-20"
              />
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2.5 bg-slate-50 dark:bg-slate-800/60">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-200/70 cursor-pointer"
          >
            {t('imageCrop.cancel')}
          </button>
          <button
            type="button"
            onClick={handleConfirmCrop}
            className="px-4 py-2 rounded-lg text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-sm flex items-center gap-1.5 cursor-pointer"
          >
            <Check size={14} />
            <span>{t('imageCrop.applyBtn')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
