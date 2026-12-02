import React, { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { InteractiveZonePin } from '../types/evaluationTypes';

interface VisualBoardCanvasProps {
  presetId?: string;
  mediaUrl?: string | null;
  mediaCaption?: string | null;
  zones?: InteractiveZonePin[];
  activeZoneId?: string | null;
  zoneAnswers?: Record<string, string>;
  onSelectZone?: (zoneId: string) => void;
  onAddOrMovePin?: (xPercent: number, yPercent: number) => void;
  interactivePinMode?: boolean;
}

export const VisualBoardCanvas: React.FC<VisualBoardCanvasProps> = ({
  presetId,
  mediaUrl,
  mediaCaption,
  zones = [],
  activeZoneId,
  zoneAnswers = {},
  onSelectZone,
  onAddOrMovePin,
  interactivePinMode = false,
}) => {
  const { t, i18n } = useTranslation();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (mediaUrl) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Clean crisp slate background
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(0, 0, w, h);

    // Subtle grid
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    for (let x = 40; x < w; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 40; y < h; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    if (presetId === 'benin_departments') {
      // Stylized geometric silhouette of Benin (North wider -> South narrower coastal corridor)
      ctx.fillStyle = '#DCFCE7';
      ctx.strokeStyle = '#047857';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(w * 0.42, h * 0.08);
      ctx.lineTo(w * 0.68, h * 0.14);
      ctx.lineTo(w * 0.64, h * 0.45);
      ctx.lineTo(w * 0.6, h * 0.9);
      ctx.lineTo(w * 0.45, h * 0.9);
      ctx.lineTo(w * 0.44, h * 0.56);
      ctx.lineTo(w * 0.34, h * 0.3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Regional divider lines
      ctx.setLineDash([6, 4]);
      ctx.strokeStyle = '#059669';
      ctx.beginPath();
      ctx.moveTo(w * 0.36, h * 0.38);
      ctx.lineTo(w * 0.65, h * 0.38);
      ctx.moveTo(w * 0.44, h * 0.68);
      ctx.lineTo(w * 0.62, h * 0.68);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#065F46';
      ctx.font = 'bold 13px sans-serif';
      ctx.fillText(t('simplifyEvaluation.canvas.beninTitle'), 18, 26);
    } else if (presetId === 'africa_regions') {
      ctx.fillStyle = '#FEF3C7';
      ctx.strokeStyle = '#B45309';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(w * 0.25, h * 0.14);
      ctx.lineTo(w * 0.66, h * 0.12);
      ctx.lineTo(w * 0.82, h * 0.42);
      ctx.lineTo(w * 0.66, h * 0.88);
      ctx.lineTo(w * 0.46, h * 0.9);
      ctx.lineTo(w * 0.4, h * 0.56);
      ctx.lineTo(w * 0.18, h * 0.45);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#92400E';
      ctx.font = 'bold 13px sans-serif';
      ctx.fillText(t('simplifyEvaluation.canvas.africaTitle'), 18, 26);
    } else if (presetId === 'plant_cell') {
      // Cell wall outer polygon
      ctx.fillStyle = '#ECFDF5';
      ctx.strokeStyle = '#047857';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.roundRect(w * 0.14, h * 0.14, w * 0.72, h * 0.72, 28);
      ctx.fill();
      ctx.stroke();

      // Nucleus
      ctx.fillStyle = '#C7D2FE';
      ctx.strokeStyle = '#3730A3';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.32, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Vacuole
      ctx.fillStyle = '#BAE6FD';
      ctx.strokeStyle = '#0284C7';
      ctx.beginPath();
      ctx.ellipse(w * 0.68, h * 0.56, 56, 36, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Chloroplast
      ctx.fillStyle = '#86EFAC';
      ctx.strokeStyle = '#15803D';
      ctx.beginPath();
      ctx.ellipse(w * 0.28, h * 0.64, 34, 18, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#065F46';
      ctx.font = 'bold 13px sans-serif';
      ctx.fillText(t('simplifyEvaluation.canvas.plantCellTitle'), 18, 26);
    } else if (presetId === 'electrical_circuit') {
      // Closed circuit rectangle
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 3;
      ctx.strokeRect(w * 0.22, h * 0.22, w * 0.56, h * 0.56);

      // Generator circle on left
      ctx.fillStyle = '#DBEAFE';
      ctx.beginPath();
      ctx.arc(w * 0.22, h * 0.5, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#1E3A8A';
      ctx.font = 'bold 14px sans-serif';
      ctx.fillText('G', w * 0.22 - 5, h * 0.5 + 5);

      // Switch box at top
      ctx.fillStyle = '#FEF3C7';
      ctx.fillRect(w * 0.46, h * 0.17, w * 0.12, 24);
      ctx.strokeRect(w * 0.46, h * 0.17, w * 0.12, 24);

      // Lamp circle on right
      ctx.fillStyle = '#FEF08A';
      ctx.beginPath();
      ctx.arc(w * 0.78, h * 0.5, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#0F172A';
      ctx.font = 'bold 13px sans-serif';
      ctx.fillText(t('simplifyEvaluation.canvas.circuitTitle'), 18, 26);
    } else {
      ctx.fillStyle = '#334155';
      ctx.font = 'bold 14px sans-serif';
      ctx.fillText(t('simplifyEvaluation.canvas.defaultBoardTitle'), 20, 32);
    }
  }, [presetId, mediaUrl, i18n.language, t]);

  const handleBoardClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!interactivePinMode || !onAddOrMovePin) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const xPercent = Math.round(((e.clientX - rect.left) / rect.width) * 100);
    const yPercent = Math.round(((e.clientY - rect.top) / rect.height) * 100);
    onAddOrMovePin(Math.max(4, Math.min(96, xPercent)), Math.max(4, Math.min(96, yPercent)));
  };

  return (
    <div className="space-y-2">
      <div
        onClick={handleBoardClick}
        className={`relative w-full max-w-xl mx-auto overflow-hidden rounded-xl border border-slate-200 bg-slate-50 ${
          interactivePinMode ? 'cursor-crosshair ring-2 ring-blue-300' : ''
        }`}
      >
        {mediaUrl ? (
          <img
            src={mediaUrl}
            alt={mediaCaption || t('simplifyEvaluation.canvas.defaultAlt')}
            className="w-full max-h-80 object-contain bg-white"
          />
        ) : (
          <canvas
            ref={canvasRef}
            width={640}
            height={360}
            className="w-full h-auto block"
          />
        )}

        {zones.map((z, idx) => {
          const isSelected = activeZoneId === z.id;
          const hasAnswer = Boolean(zoneAnswers[z.id]?.trim());
          return (
            <button
              key={z.id}
              type="button"
              onClick={(ev) => {
                ev.stopPropagation();
                onSelectZone?.(z.id);
              }}
              style={{ left: `${z.xPercent}%`, top: `${z.yPercent}%` }}
              className={`-translate-x-1/2 -translate-y-1/2 absolute px-2.5 py-1 rounded-full text-xs font-bold shadow-md border transition-transform hover:scale-105 cursor-pointer ${
                isSelected
                  ? 'bg-blue-600 text-white border-white ring-2 ring-blue-300 z-20'
                  : hasAnswer
                  ? 'bg-emerald-600 text-white border-white z-10'
                  : 'bg-slate-900 text-white border-white z-10'
              }`}
              title={z.label}
            >
              {idx + 1}. {z.label}
            </button>
          );
        })}
      </div>
      {mediaCaption && (
        <p className="text-xs text-slate-500 text-center italic">{mediaCaption}</p>
      )}
    </div>
  );
};
