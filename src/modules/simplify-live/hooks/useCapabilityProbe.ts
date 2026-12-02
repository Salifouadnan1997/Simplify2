import { useCallback, useEffect, useState } from 'react';
import type { DeviceCapabilityReport } from '../types/liveTypes';
import { probeDeviceCapabilities } from '../utils/deviceCapabilityProbe';

export interface UseCapabilityProbeResult {
  report: DeviceCapabilityReport | null;
  isProbing: boolean;
  reprobe: () => Promise<void>;
}

export function useCapabilityProbe(): UseCapabilityProbeResult {
  const [report, setReport] = useState<DeviceCapabilityReport | null>(null);
  const [isProbing, setIsProbing] = useState<boolean>(true);

  const reprobe = useCallback(async () => {
    setIsProbing(true);
    try {
      const nextReport = await probeDeviceCapabilities();
      setReport(nextReport);
    } finally {
      setIsProbing(false);
    }
  }, []);

  useEffect(() => {
    void reprobe();
  }, [reprobe]);

  return { report, isProbing, reprobe };
}
