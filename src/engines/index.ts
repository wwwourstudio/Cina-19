import {
  CINA_ETH_USD_RATE,
  clampInt,
  computeLetterboxBars,
  computeWaterfallSplits,
  formatEthFromUsd,
  formatRoleLabel,
  formatTimecode24,
  initCinaCoreWasm,
  removeBackgroundAlphaMatting,
  snapTimelineMs,
  usdToEth,
} from './cinaCoreWasm';
import { mountOrbGpuEngine } from './orbGpuEngine';
import { mountGallery3dEngine } from './gallery3dGpuEngine';
import { exportWebmReel } from './videoCompositorEngine';
import {
  FILM_GRADE_PRESETS,
  mountFilmGradeGpuEngine,
} from './filmGradeGpuEngine';

export interface CinaEnginesBridge {
  ethUsdRate: number;
  usdToEth: typeof usdToEth;
  formatEthFromUsd: typeof formatEthFromUsd;
  computeWaterfallSplits: typeof computeWaterfallSplits;
  snapTimelineMs: typeof snapTimelineMs;
  clampInt: typeof clampInt;
  formatTimecode24: typeof formatTimecode24;
  computeLetterboxBars: typeof computeLetterboxBars;
  formatRoleLabel: typeof formatRoleLabel;
  removeBackgroundAlphaMatting: typeof removeBackgroundAlphaMatting;
  mountOrbGpuEngine: typeof mountOrbGpuEngine;
  mountGallery3dEngine: typeof mountGallery3dEngine;
  mountFilmGradeGpuEngine: typeof mountFilmGradeGpuEngine;
  filmGradePresets: typeof FILM_GRADE_PRESETS;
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
    clampInt,
    formatTimecode24,
    computeLetterboxBars,
    formatRoleLabel,
    removeBackgroundAlphaMatting,
    mountOrbGpuEngine,
    mountGallery3dEngine,
    mountFilmGradeGpuEngine,
    filmGradePresets: FILM_GRADE_PRESETS,
    exportWebmReel,
    wasmReady: Boolean(exports),
  };

  window.CinaEngines = bridge;
  window.CINA_ETH_USD = CINA_ETH_USD_RATE;
  window.cinaUsdToEth = usdToEth;
  window.cinaFormatRole = formatRoleLabel;
  return bridge;
}
