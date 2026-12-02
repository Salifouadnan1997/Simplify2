/**
 * Simplify Live — Client Hardware & Browser Capability Probe
 * Performs real runtime checks (SecureContext, AudioWorklet, WebGPU,
 * SharedArrayBuffer, DeviceMemory, CPU cores, Storage Quota) without
 * assuming high-end hardware. Defaults modest devices to internal_server.
 */

import i18n, { formatNumber } from '../../../i18n';
import type { DeviceCapabilityReport, EngineProcessingTarget } from '../types/liveTypes';

export interface RawDeviceSignals {
  hasSecureContext: boolean;
  hasAudioWorklet: boolean;
  hasWebGpu: boolean;
  hasSharedArrayBuffer: boolean;
  deviceMemoryGb: number | null;
  hardwareConcurrency: number;
  storageQuotaMb: number | null;
}

const MIN_LOCAL_RAM_GB = 4;
const MIN_LOCAL_CORES = 6;
const MIN_LOCAL_STORAGE_MB = 900;

export function evaluateDeviceSignals(signals: RawDeviceSignals): DeviceCapabilityReport {
  const hasEnoughMemory =
    signals.deviceMemoryGb !== null
      ? signals.deviceMemoryGb >= MIN_LOCAL_RAM_GB
      : signals.hardwareConcurrency >= MIN_LOCAL_CORES && signals.hasWebGpu;

  const hasEnoughStorage =
    signals.storageQuotaMb === null || signals.storageQuotaMb >= MIN_LOCAL_STORAGE_MB;

  const offlineEligible =
    signals.hasSecureContext &&
    signals.hasAudioWorklet &&
    hasEnoughMemory &&
    hasEnoughStorage;

  let recommendedTarget: EngineProcessingTarget = 'internal_server';
  let reason = i18n.t('simplifyLive.errors.capabilityServerRecommended');

  if (!signals.hasSecureContext) {
    reason = i18n.t('simplifyLive.errors.capabilityHttpsRequired');
  } else if (!signals.hasAudioWorklet) {
    reason = i18n.t('simplifyLive.errors.capabilityAudioWorkletMissing');
  } else if (signals.deviceMemoryGb !== null && signals.deviceMemoryGb < MIN_LOCAL_RAM_GB) {
    reason = i18n.t('simplifyLive.errors.capabilityLowRam', {
      ram: formatNumber(signals.deviceMemoryGb, i18n.language),
      minRam: formatNumber(MIN_LOCAL_RAM_GB, i18n.language),
    });
  } else if (signals.storageQuotaMb !== null && signals.storageQuotaMb < MIN_LOCAL_STORAGE_MB) {
    reason = i18n.t('simplifyLive.errors.capabilityLowStorage', {
      storage: formatNumber(Math.round(signals.storageQuotaMb), i18n.language),
      minStorage: formatNumber(MIN_LOCAL_STORAGE_MB, i18n.language),
    });
  } else if (offlineEligible && signals.hasWebGpu && signals.hardwareConcurrency >= 8) {
    recommendedTarget = 'client_local';
    reason = i18n.t('simplifyLive.errors.capabilityWebGpuEligible');
  }

  return {
    ...signals,
    recommendedTarget,
    offlineEligible,
    reason,
  };
}

async function detectWebGpuAdapter(): Promise<boolean> {
  if (typeof navigator === 'undefined') return false;
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter: () => Promise<unknown | null> } }).gpu;
  if (!gpu || typeof gpu.requestAdapter !== 'function') return false;

  try {
    const adapter = await Promise.race<unknown | null>([
      gpu.requestAdapter(),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 800)),
    ]);
    return Boolean(adapter);
  } catch {
    return false;
  }
}

async function detectRemainingStorageMb(): Promise<number | null> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) return null;
  try {
    const estimate = await navigator.storage.estimate();
    if (typeof estimate.quota !== 'number') return null;
    const used = typeof estimate.usage === 'number' ? estimate.usage : 0;
    const remainingBytes = Math.max(0, estimate.quota - used);
    return Math.round(remainingBytes / (1024 * 1024));
  } catch {
    return null;
  }
}

export async function probeDeviceCapabilities(): Promise<DeviceCapabilityReport> {
  const isBrowser = typeof window !== 'undefined' && typeof navigator !== 'undefined';
  if (!isBrowser) {
    return evaluateDeviceSignals({
      hasSecureContext: false,
      hasAudioWorklet: false,
      hasWebGpu: false,
      hasSharedArrayBuffer: false,
      deviceMemoryGb: null,
      hardwareConcurrency: 1,
      storageQuotaMb: null,
    });
  }

  const hasSecureContext = Boolean(window.isSecureContext);
  const hasAudioWorklet = typeof AudioWorkletNode !== 'undefined';
  const hasSharedArrayBuffer =
    typeof SharedArrayBuffer !== 'undefined' &&
    Boolean((globalThis as { crossOriginIsolated?: boolean }).crossOriginIsolated);

  const navExt = navigator as Navigator & { deviceMemory?: number };
  const deviceMemoryGb =
    typeof navExt.deviceMemory === 'number' && Number.isFinite(navExt.deviceMemory)
      ? navExt.deviceMemory
      : null;
  const hardwareConcurrency =
    typeof navigator.hardwareConcurrency === 'number' && navigator.hardwareConcurrency > 0
      ? navigator.hardwareConcurrency
      : 1;

  const [hasWebGpu, storageQuotaMb] = await Promise.all([
    detectWebGpuAdapter(),
    detectRemainingStorageMb(),
  ]);

  return evaluateDeviceSignals({
    hasSecureContext,
    hasAudioWorklet,
    hasWebGpu,
    hasSharedArrayBuffer,
    deviceMemoryGb,
    hardwareConcurrency,
    storageQuotaMb,
  });
}
