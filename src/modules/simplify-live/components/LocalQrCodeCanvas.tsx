/**
 * Simplify Live — 100% Local QR Code Canvas Generator (MIT `qrcode`)
 *
 * Generates QR codes purely in browser memory so temporary guest tokens
 * are NEVER leaked to third-party QR image servers.
 */

import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import QRCode from 'qrcode';

interface LocalQrCodeCanvasProps {
  value: string;
  size?: number;
}

export const LocalQrCodeCanvas: React.FC<LocalQrCodeCanvasProps> = ({
  value,
  size = 180,
}) => {
  const { t } = useTranslation();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hasQrError, setHasQrError] = useState<boolean>(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !value) return;

    QRCode.toCanvas(
      canvas,
      value,
      {
        width: size,
        margin: 2,
        color: {
          dark: '#0f172a',
          light: '#ffffff',
        },
        errorCorrectionLevel: 'M',
      },
      (err) => {
        setHasQrError(Boolean(err));
      }
    );
  }, [size, value]);

  if (hasQrError) {
    return (
      <div className="p-3 rounded-xl border border-rose-200 bg-rose-50 text-xs text-rose-700">
        {t('simplifyLive.qr.generationError')}
      </div>
    );
  }

  return (
    <canvas
      ref={canvasRef}
      width={size}
      height={size}
      aria-label={t('simplifyLive.qr.ariaLabel')}
      className="rounded-xl border border-slate-200 bg-white shadow-2xs"
    />
  );
};
