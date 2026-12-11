import {
  CINA_ETH_USD_RATE,
  computeWaterfallSplits,
  formatEthFromUsd,
  formatRoleLabel,
  initCinaCoreWasm,
  removeBackgroundAlphaMatting,
  snapTimelineMs,
  usdToEth,
} from './cinaCoreWasm';
import { mountOrbGpuEngine } from './orbGpuEngine';
import { mountGallery3dEngine } from './gallery3dGpuEngine';
import { exportWebmReel } from './videoCompositorEngine';

export interface CinaEnginesBridge {
  ethUsdRate: number;
  usdToEth: typeof usdToEth;
  formatEthFromUsd: typeof formatEthFromUsd;
  computeWaterfallSplits: typeof computeWaterfallSplits;
  snapTimelineMs: typeof snapTimelineMs;
  formatRoleLabel: typeof formatRoleLabel;
  removeBackgroundAlphaMatting: typeof removeBackgroundAlphaMatting;
  mountOrbGpuEngine: typeof mountOrbGpuEngine;
  mountGallery3dEngine: typeof mountGallery3dEngine;
  exportWebmReel: typeof exportWebmReel;
  wasmReady: boolean;
}

declare global {
  interface Window {
    CinaEngines?: CinaEnginesBridge;
    CINA_ETH_USD?: number;
    cinaUsdToEth?: (usd: number) => number;
    cinaFormatRole?: (role: unknown, actor?: { role?: unknown; archetype?: string }) => string;
  }
}

export async function bootCinaEngines(): Promise<CinaEnginesBridge> {
  const exports = await initCinaCoreWasm();
  const bridge: CinaEnginesBridge = {
    ethUsdRate: CINA_ETH_USD_RATE,
    usdToEth,
    formatEthFromUsd,
    computeWaterfallSplits,
    snapTimelineMs,
    formatRoleLabel,
    removeBackgroundAlphaMatting,
    mountOrbGpuEngine,
    mountGallery3dEngine,
    exportWebmReel,
    wasmReady: Boolean(exports),
  };

  window.CinaEngines = bridge;
  window.CINA_ETH_USD = CINA_ETH_USD_RATE;
  window.cinaUsdToEth = usdToEth;
  window.cinaFormatRole = formatRoleLabel;
  return bridge;
}
