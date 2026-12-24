// cinaCoreWasm.ts — Real compiled WebAssembly runtime kernel mirroring /rust-crates/cina-core
// plus deterministic cinema helpers exposed via window.CinaEngines.

export const CINA_ETH_USD_RATE = 3200;

export interface WaterfallSplitResult {
  totalCents: number;
  creatorCents: number;
  investorsCents: number;
  castCents: number;
  platformCents: number;
}

export interface LetterboxBarsResult {
  barPx: number;
  activeHeightPx: number;
  ratio: number;
}

interface CoreWasmExports {
  usd_to_eth_x10000: (usdCents: number) => number;
  snap_ms: (rawMs: number, anchorMs: number, thresholdMs: number) => number;
  clamp_i32: (val: number, minVal: number, maxVal: number) => number;
}

/**
 * Valid WebAssembly binary (version 1) encoding:
 *   func 0: usd_to_eth_x10000(usd_cents: i32) -> i32  // (usd_cents * 100 + 1600) / 3200
 *   func 1: snap_ms(raw_ms: i32, anchor_ms: i32, threshold_ms: i32) -> i32
 *   func 2: clamp_i32(val: i32, min_val: i32, max_val: i32) -> i32
 */
function u32Leb(n: number): number[] {
  const out: number[] = [];
  let v = n >>> 0;
  do {
    let b = v & 0x7f;
    v >>>= 7;
    if (v !== 0) b |= 0x80;
    out.push(b);
  } while (v !== 0);
  return out;
}

function section(id: number, payload: number[]): number[] {
  return [id, ...u32Leb(payload.length), ...payload];
}

function encodeString(s: string): number[] {
  const bytes = Array.from(s, (c) => c.charCodeAt(0));
  return [...u32Leb(bytes.length), ...bytes];
}

function encodeFuncBody(locals: number[], instrs: number[]): number[] {
  const body = [...locals, ...instrs, 0x0b];
  return [...u32Leb(body.length), ...body];
}

function buildCoreWasmBytes(): Uint8Array {
  const typeSection = section(0x01, [
    0x02, // 2 function signatures
    0x60, 0x01, 0x7f, 0x01, 0x7f, // type 0: (i32) -> i32
    0x60, 0x03, 0x7f, 0x7f, 0x7f, 0x01, 0x7f, // type 1: (i32, i32, i32) -> i32
  ]);

  const funcSection = section(0x03, [
    0x03, // 3 functions
    0x00, // func 0 -> type 0
    0x01, // func 1 -> type 1
    0x01, // func 2 -> type 1
  ]);

  const exportSection = section(0x07, [
    0x03, // 3 exports
    ...encodeString('usd_to_eth_x10000'), 0x00, 0x00,
    ...encodeString('snap_ms'), 0x00, 0x01,
    ...encodeString('clamp_i32'), 0x00, 0x02,
  ]);

  // func 0: (p0 * 100 + 1600) / 3200
  const func0 = encodeFuncBody(
    [0x00],
    [
      0x20, 0x00,
      0x41, 0xe4, 0x00, // i32.const 100 (signed LEB128)
      0x6c,
      0x41, 0xc0, 0x0c, // i32.const 1600
      0x6a,
      0x41, 0x80, 0x19, // i32.const 3200
      0x6d,
    ]
  );

  // func 1: abs(p0 - p1) <= p2 ? p1 : p0
  const func1 = encodeFuncBody(
    [0x01, 0x01, 0x7f], // 1 local (idx 3): i32
    [
      0x20, 0x00,
      0x20, 0x01,
      0x6b,
      0x22, 0x03, // local.tee 3 (p0 - p1)
      0x41, 0x00,
      0x48, // i32.lt_s
      0x04, 0x7f, // if (result i32)
      0x41, 0x00,
      0x20, 0x03,
      0x6b, // 0 - diff
      0x05, // else
      0x20, 0x03,
      0x0b, // end
      0x20, 0x02,
      0x4c, // i32.le_s
      0x04, 0x7f, // if (result i32)
      0x20, 0x01,
      0x05, // else
      0x20, 0x00,
      0x0b, // end
    ]
  );

  // func 2: clamp(p0, p1, p2) -> p0 < p1 ? p1 : (p0 > p2 ? p2 : p0)
  const func2 = encodeFuncBody(
    [0x00],
    [
      0x20, 0x00,
      0x20, 0x01,
      0x48, // i32.lt_s
      0x04, 0x7f,
      0x20, 0x01,
      0x05,
      0x20, 0x00,
      0x20, 0x02,
      0x4a, // i32.gt_s
      0x04, 0x7f,
      0x20, 0x02,
      0x05,
      0x20, 0x00,
      0x0b,
      0x0b,
    ]
  );

  const codeSection = section(0x0a, [0x03, ...func0, ...func1, ...func2]);

  return new Uint8Array([
    0x00, 0x61, 0x73, 0x6d, // magic \0asm
    0x01, 0x00, 0x00, 0x00, // version 1
    ...typeSection,
    ...funcSection,
    ...exportSection,
    ...codeSection,
  ]);
}

let wasmExportsPromise: Promise<CoreWasmExports | null> | null = null;
let cachedExports: CoreWasmExports | null = null;

export async function initCinaCoreWasm(): Promise<CoreWasmExports | null> {
  if (cachedExports) return cachedExports;
  if (!wasmExportsPromise) {
    wasmExportsPromise = (async () => {
      try {
        if (typeof WebAssembly === 'undefined') return null;
        const bytes = buildCoreWasmBytes();
        const mod = await WebAssembly.instantiate(bytes.buffer as ArrayBuffer);
        const exports = mod.instance.exports as unknown as CoreWasmExports;
        if (typeof exports?.usd_to_eth_x10000 === 'function') {
          cachedExports = exports;
          return exports;
        }
      } catch {
        // Fallback to pure JS parity below
      }
      return null;
    })();
  }
  return wasmExportsPromise;
}

export function clampInt(val: number, minVal: number, maxVal: number): number {
  const v = Math.round(Number.isFinite(val) ? val : minVal);
  const lo = Math.round(minVal);
  const hi = Math.round(maxVal);
  if (cachedExports && typeof cachedExports.clamp_i32 === 'function') {
    return cachedExports.clamp_i32(v, lo, hi);
  }
  return Math.max(lo, Math.min(hi, v));
}

export function formatTimecode24(ms: number): string {
  const safeMs = Math.max(0, Math.round(Number.isFinite(ms) ? ms : 0));
  const totalFrames = Math.floor((safeMs * 24) / 1000);
  const frames = totalFrames % 24;
  const totalSecs = Math.floor(totalFrames / 24);
  const secs = totalSecs % 60;
  const totalMins = Math.floor(totalSecs / 60);
  const mins = totalMins % 60;
  const hours = Math.floor(totalMins / 60);
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}:${String(frames).padStart(2, '0')}`;
}

export function computeLetterboxBars(widthPx: number, heightPx: number, targetRatio = 2.39): LetterboxBarsResult {
  if (!widthPx || !heightPx || !Number.isFinite(targetRatio) || targetRatio <= 0) {
    return { barPx: 0, activeHeightPx: Math.max(0, Math.round(heightPx || 0)), ratio: 16 / 9 };
  }
  const currentRatio = widthPx / heightPx;
  if (currentRatio >= targetRatio) {
    return { barPx: 0, activeHeightPx: Math.round(heightPx), ratio: targetRatio };
  }
  const activeH = Math.max(1, Math.round(widthPx / targetRatio));
  const barPx = Math.floor(Math.max(0, heightPx - activeH) / 2);
  return { barPx, activeHeightPx: Math.max(1, Math.round(heightPx) - barPx * 2), ratio: targetRatio };
}

export function usdToEth(usd: number): number {
  const cleanUsd = Number.isFinite(usd) && usd > 0 ? usd : 0;
  if (cleanUsd <= 0) return 0;
  if (cachedExports && cleanUsd < 200000) {
    const cents = Math.round(cleanUsd * 100);
    const x10000 = cachedExports.usd_to_eth_x10000(cents);
    return Math.max(0, x10000 / 10000);
  }
  return Math.round((cleanUsd / CINA_ETH_USD_RATE) * 10000) / 10000;
}

export function formatEthFromUsd(usd: number, decimals = 3): string {
  return usdToEth(usd).toFixed(decimals);
}

export function computeWaterfallSplits(
  totalCents: number,
  creatorBps = 5500,
  investorsBps = 2500,
  castBps = 1200,
  platformBps = 800
): WaterfallSplitResult {
  const safeTotal = Math.max(0, Math.round(totalCents));
  const sumBps = Math.max(1, creatorBps + investorsBps + castBps + platformBps);
  const creatorCents = Math.floor((safeTotal * creatorBps) / sumBps);
  const investorsCents = Math.floor((safeTotal * investorsBps) / sumBps);
  const castCents = Math.floor((safeTotal * castBps) / sumBps);
  const platformCents = Math.max(0, safeTotal - creatorCents - investorsCents - castCents);
  return {
    totalCents: safeTotal,
    creatorCents,
    investorsCents,
    castCents,
    platformCents,
  };
}

export function snapTimelineMs(rawMs: number, anchorsMs: number[], thresholdMs = 140): number {
  const base = Math.max(0, Math.round(rawMs));
  let best = base;
  let bestDist = thresholdMs + 1;
  for (const anchor of anchorsMs) {
    const cleanAnchor = Math.max(0, Math.round(anchor));
    const dist = Math.abs(base - cleanAnchor);
    if (dist <= thresholdMs && dist < bestDist) {
      best = cleanAnchor;
      bestDist = dist;
    }
    if (cachedExports) {
      const snapped = cachedExports.snap_ms(base, cleanAnchor, thresholdMs);
      if (snapped === cleanAnchor && dist < bestDist) {
        best = cleanAnchor;
        bestDist = dist;
      }
    }
  }
  return best;
}

export function formatRoleLabel(role: unknown, actor?: { role?: unknown; archetype?: string }): string {
  if (typeof role === 'string' && role.trim()) {
    return role.trim();
  }
  if (role && typeof role === 'object') {
    const r = role as { as?: unknown; lead?: unknown; title?: unknown };
    if (typeof r.as === 'string' && r.as.trim()) return r.as.trim();
    if (typeof r.title === 'string' && r.title.trim()) return r.title.trim();
    if (r.lead === true) return actor?.archetype || 'Lead Performer';
    if (r.lead === false) return actor?.archetype || 'Featured Performer';
  }
  if (actor) {
    if (typeof actor.role === 'string' && actor.role.trim()) return actor.role.trim();
    if (actor.role && typeof actor.role === 'object') {
      const ar = actor.role as { as?: unknown; lead?: unknown };
      if (typeof ar.as === 'string' && ar.as.trim()) return ar.as.trim();
      if (ar.lead === true) return actor.archetype || 'Lead Performer';
    }
    if (typeof actor.archetype === 'string' && actor.archetype.trim()) return actor.archetype.trim();
  }
  return 'Featured Performer';
}

export async function removeBackgroundAlphaMatting(
  srcDataUrl: string,
  tolerance = 36
): Promise<string> {
  if (!srcDataUrl) return srcDataUrl;
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const w = Math.min(1024, Math.max(64, img.naturalWidth || 512));
        const h = Math.min(1024, Math.max(64, img.naturalHeight || 512));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          resolve(srcDataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const imageData = ctx.getImageData(0, 0, w, h);
        const data = imageData.data;

        const corners = [
          0,
          (w - 1) * 4,
          (h - 1) * w * 4,
          ((h - 1) * w + (w - 1)) * 4,
        ];
        let bgR = 0;
        let bgG = 0;
        let bgB = 0;
        let cornerAlphaSum = 0;
        for (const cIdx of corners) {
          bgR += data[cIdx];
          bgG += data[cIdx + 1];
          bgB += data[cIdx + 2];
          cornerAlphaSum += data[cIdx + 3];
        }
        bgR /= 4;
        bgG /= 4;
        bgB /= 4;

        if (cornerAlphaSum / 4 > 16) {
          const innerTol = Math.max(10, tolerance);
          const feather = innerTol * 1.55;
          for (let i = 0; i < data.length; i += 4) {
            const dr = data[i] - bgR;
            const dg = data[i + 1] - bgG;
            const db = data[i + 2] - bgB;
            const dist = Math.sqrt(dr * dr + dg * dg + db * db);
            if (dist <= innerTol) {
              data[i + 3] = 0;
            } else if (dist < feather) {
              const t = (dist - innerTol) / (feather - innerTol);
              data[i + 3] = Math.round(data[i + 3] * t);
            }
          }
          ctx.putImageData(imageData, 0, 0);
        }
        resolve(canvas.toDataURL('image/png'));
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => resolve(srcDataUrl);
    img.src = srcDataUrl;
  });
}
