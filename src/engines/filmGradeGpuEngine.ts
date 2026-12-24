// filmGradeGpuEngine.ts — WebGPU WGSL / WebGL2 / Canvas2D Live 35mm Film Grade & Letterbox Monitor Overlay
// Mirrors /rust-crates/cina-wgpu FILM_LUT_WGSL shader with deterministic cross-browser fallbacks.

export type FilmGradePresetId = 'clean' | 'kodak5219' | 'noir' | 'bleach' | 'amber';

export interface FilmGradeParams {
  grain: number;
  halation: number;
  vignette: number;
  letterboxRatio: number; // e.g. 2.39 | 1.85 | 1.778
  contrast: number;
  warmth: number;
  saturation: number;
}

export const FILM_GRADE_PRESETS: Record<FilmGradePresetId, { label: string; params: FilmGradeParams }> = {
  clean: {
    label: 'Clean',
    params: { grain: 0, halation: 0, vignette: 0, letterboxRatio: 1.778, contrast: 1.0, warmth: 0, saturation: 1.0 },
  },
  kodak5219: {
    label: '5219',
    params: { grain: 0.24, halation: 0.34, vignette: 0.38, letterboxRatio: 2.39, contrast: 1.08, warmth: 0.14, saturation: 1.04 },
  },
  noir: {
    label: 'Noir',
    params: { grain: 0.36, halation: 0.18, vignette: 0.56, letterboxRatio: 2.39, contrast: 1.28, warmth: -0.02, saturation: 0.0 },
  },
  bleach: {
    label: 'Bleach',
    params: { grain: 0.30, halation: 0.22, vignette: 0.44, letterboxRatio: 1.85, contrast: 1.24, warmth: -0.06, saturation: 0.52 },
  },
  amber: {
    label: 'Amber',
    params: { grain: 0.20, halation: 0.46, vignette: 0.40, letterboxRatio: 2.39, contrast: 1.06, warmth: 0.28, saturation: 1.08 },
  },
};

export interface FilmGradeHandle {
  backend: 'webgpu' | 'webgl2' | 'canvas2d';
  setPreset: (preset: FilmGradePresetId) => void;
  setParams: (patch: Partial<FilmGradeParams>) => void;
  destroy: () => void;
}

const FILM_LUT_WGSL = `
struct FilmLutUniforms {
  time_sec: f32,
  grain_strength: f32,
  halation_strength: f32,
  vignette_strength: f32,
  letterbox_norm: f32,
  contrast: f32,
  warmth: f32,
  saturation: f32,
};

@group(0) @binding(0)
var<uniform> lut: FilmLutUniforms;

struct VsOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) uv: vec2<f32>,
};

@vertex
fn vs_main(@builtin(vertex_index) idx: u32) -> VsOut {
  var quad = array<vec2<f32>, 6>(
    vec2<f32>(-1.0, -1.0),
    vec2<f32>( 1.0, -1.0),
    vec2<f32>(-1.0,  1.0),
    vec2<f32>(-1.0,  1.0),
    vec2<f32>( 1.0, -1.0),
    vec2<f32>( 1.0,  1.0)
  );
  var out: VsOut;
  let p = quad[idx];
  out.pos = vec4<f32>(p, 0.0, 1.0);
  out.uv = p * 0.5 + vec2<f32>(0.5, 0.5);
  return out;
}

fn film_grain(uv: vec2<f32>, seed: f32) -> f32 {
  let d = dot(uv * 512.0 + seed, vec2<f32>(12.9898, 78.233));
  return fract(sin(d) * 43758.5453) - 0.5;
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4<f32> {
  let bar = clamp(lut.letterbox_norm, 0.0, 0.25);
  if (in.uv.y < bar || in.uv.y > 1.0 - bar) {
    return vec4<f32>(0.015, 0.015, 0.018, 1.0);
  }
  let centered = in.uv - vec2<f32>(0.5, 0.5);
  let dist = length(centered * vec2<f32>(1.15, 1.0));
  let vig = smoothstep(0.28, 0.92, dist) * clamp(lut.vignette_strength, 0.0, 1.0);
  let hal = exp(-max(0.0, 0.85 - dist) * 3.8) * clamp(lut.halation_strength, 0.0, 1.0) * 0.24;
  let warm = clamp(lut.warmth, -0.5, 0.5);
  let grain = film_grain(in.uv, floor(lut.time_sec * 24.0)) * clamp(lut.grain_strength, 0.0, 0.6) * 0.24;
  var tint = vec3<f32>(0.08 + warm * 0.25, 0.06 + warm * 0.08, 0.05 - warm * 0.16);
  tint += vec3<f32>(0.88, 0.42, 0.18) * hal;
  tint += vec3<f32>(grain, grain, grain);
  let contrast_alpha = clamp((lut.contrast - 1.0) * 0.12, 0.0, 0.16);
  let desat_alpha = clamp((1.0 - lut.saturation) * 0.22, 0.0, 0.30);
  let alpha = clamp(vig * 0.68 + hal * 0.42 + abs(grain) * 0.5 + contrast_alpha + desat_alpha, 0.0, 0.84);
  let dark = vec3<f32>(0.02, 0.018, 0.016);
  let out_col = mix(tint, dark, vig * 0.85);
  return vec4<f32>(out_col * alpha, alpha);
}
`;

function computeLetterboxNorm(width: number, height: number, ratio: number): number {
  if (!width || !height || !ratio || ratio <= 0) return 0;
  const current = width / height;
  if (current >= ratio) return 0;
  const activeH = width / ratio;
  return Math.max(0, Math.min(0.24, (height - activeH) / (2 * height)));
}

export async function mountFilmGradeGpuEngine(
  canvas: HTMLCanvasElement,
  initialPreset: FilmGradePresetId = 'clean'
): Promise<FilmGradeHandle> {
  let params: FilmGradeParams = { ...FILM_GRADE_PRESETS[initialPreset].params };
  let destroyed = false;
  let rafId = 0;
  const startMs = performance.now();

  const syncSize = () => {
    const parent = canvas.parentElement;
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    const w = parent ? parent.clientWidth : 640;
    const h = parent ? parent.clientHeight : 360;
    canvas.width = Math.max(160, Math.round(w * dpr));
    canvas.height = Math.max(90, Math.round(h * dpr));
  };
  syncSize();
  const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncSize) : null;
  if (resizeObserver && canvas.parentElement) {
    resizeObserver.observe(canvas.parentElement);
  }

  const cleanupBase = () => {
    destroyed = true;
    cancelAnimationFrame(rafId);
    resizeObserver?.disconnect();
  };

  // 1. Native WebGPU WGSL render pipeline
  try {
    interface WebGpuAdapterLike { requestDevice: () => Promise<any> }
    interface WebGpuNavigatorLike {
      requestAdapter: (opts: { powerPreference: string }) => Promise<WebGpuAdapterLike | null>;
      getPreferredCanvasFormat: () => string;
    }
    const gpu = (navigator as Navigator & { gpu?: WebGpuNavigatorLike }).gpu;
    if (gpu) {
      const adapter = await gpu.requestAdapter({ powerPreference: 'low-power' });
      const device = adapter ? await adapter.requestDevice() : null;
      const context = device ? (canvas.getContext('webgpu') as any) : null;
      if (device && context && !destroyed) {
        const format = gpu.getPreferredCanvasFormat();
        context.configure({ device, format, alphaMode: 'premultiplied' });
        const module = device.createShaderModule({ code: FILM_LUT_WGSL });
        const pipeline = device.createRenderPipeline({
          layout: 'auto',
          vertex: { module, entryPoint: 'vs_main' },
          fragment: { module, entryPoint: 'fs_main', targets: [{ format }] },
          primitive: { topology: 'triangle-list' },
        });
        const usage =
          (globalThis as unknown as { GPUBufferUsage?: { UNIFORM: number; COPY_DST: number } })
            .GPUBufferUsage ?? { UNIFORM: 0x0040, COPY_DST: 0x0008 };
        const uniformBuffer = device.createBuffer({ size: 32, usage: usage.UNIFORM | usage.COPY_DST });
        const bindGroup = device.createBindGroup({
          layout: pipeline.getBindGroupLayout(0),
          entries: [{ binding: 0, resource: { buffer: uniformBuffer } }],
        });
        const u = new Float32Array(8);

        const frame = () => {
          if (destroyed) return;
          u[0] = (performance.now() - startMs) / 1000;
          u[1] = params.grain;
          u[2] = params.halation;
          u[3] = params.vignette;
          u[4] = computeLetterboxNorm(canvas.width, canvas.height, params.letterboxRatio);
          u[5] = params.contrast;
          u[6] = params.warmth;
          u[7] = params.saturation;
          device.queue.writeBuffer(uniformBuffer, 0, u);
          const encoder = device.createCommandEncoder();
          const pass = encoder.beginRenderPass({
            colorAttachments: [{
              view: context.getCurrentTexture().createView(),
              clearValue: { r: 0, g: 0, b: 0, a: 0 },
              loadOp: 'clear',
              storeOp: 'store',
            }],
          });
          pass.setPipeline(pipeline);
          pass.setBindGroup(0, bindGroup);
          pass.draw(6);
          pass.end();
          device.queue.submit([encoder.finish()]);
          rafId = requestAnimationFrame(frame);
        };
        rafId = requestAnimationFrame(frame);
        return {
          backend: 'webgpu',
          setPreset: (id) => { params = { ...FILM_GRADE_PRESETS[id].params }; },
          setParams: (patch) => { params = { ...params, ...patch }; },
          destroy: () => { cleanupBase(); uniformBuffer.destroy(); },
        };
      }
    }
  } catch {
    // Fall through to WebGL2 / Canvas2D
  }

  // 2. WebGL2 Shader Fallback
  try {
    const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true });
    if (gl && !destroyed) {
      const vsSrc = `#version 300 es
        const vec2 quad[6] = vec2[6](
          vec2(-1.0,-1.0), vec2(1.0,-1.0), vec2(-1.0,1.0),
          vec2(-1.0,1.0), vec2(1.0,-1.0), vec2(1.0,1.0)
        );
        out vec2 vUv;
        void main(){ vUv = quad[gl_VertexID]*0.5+0.5; gl_Position = vec4(quad[gl_VertexID],0.0,1.0); }`;
      const fsSrc = `#version 300 es
        precision mediump float;
        in vec2 vUv;
        uniform float uTime, uGrain, uHal, uVig, uBar, uContrast, uWarmth, uSat;
        out vec4 fragColor;
        float n(vec2 p, float s){ return fract(sin(dot(p*512.0+s, vec2(12.9898,78.233)))*43758.5453)-0.5; }
        void main(){
          if(vUv.y < uBar || vUv.y > 1.0 - uBar){ fragColor = vec4(0.015,0.015,0.018,1.0); return; }
          float dist = length((vUv - 0.5)*vec2(1.15,1.0));
          float vig = smoothstep(0.28,0.92,dist)*uVig;
          float hal = exp(-max(0.0,0.85-dist)*3.8)*uHal*0.24;
          float g = n(vUv, floor(uTime*24.0))*uGrain*0.24;
          vec3 tint = vec3(0.08+uWarmth*0.25, 0.06+uWarmth*0.08, 0.05-uWarmth*0.16) + vec3(0.88,0.42,0.18)*hal + g;
          float alpha = clamp(vig*0.68 + hal*0.42 + abs(g)*0.5 + max(0.0,(uContrast-1.0)*0.12) + max(0.0,(1.0-uSat)*0.22), 0.0, 0.84);
          vec3 col = mix(tint, vec3(0.02,0.018,0.016), vig*0.85);
          fragColor = vec4(col*alpha, alpha);
        }`;
      const vs = gl.createShader(gl.VERTEX_SHADER)!;
      gl.shaderSource(vs, vsSrc); gl.compileShader(vs);
      const fs = gl.createShader(gl.FRAGMENT_SHADER)!;
      gl.shaderSource(fs, fsSrc); gl.compileShader(fs);
      const prog = gl.createProgram()!;
      gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
      const vao = gl.createVertexArray();
      const loc = {
        time: gl.getUniformLocation(prog, 'uTime'),
        grain: gl.getUniformLocation(prog, 'uGrain'),
        hal: gl.getUniformLocation(prog, 'uHal'),
        vig: gl.getUniformLocation(prog, 'uVig'),
        bar: gl.getUniformLocation(prog, 'uBar'),
        contrast: gl.getUniformLocation(prog, 'uContrast'),
        warmth: gl.getUniformLocation(prog, 'uWarmth'),
        sat: gl.getUniformLocation(prog, 'uSat'),
      };
      const renderGl = () => {
        if (destroyed) return;
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.useProgram(prog);
        gl.bindVertexArray(vao);
        gl.uniform1f(loc.time, (performance.now() - startMs) / 1000);
        gl.uniform1f(loc.grain, params.grain);
        gl.uniform1f(loc.hal, params.halation);
        gl.uniform1f(loc.vig, params.vignette);
        gl.uniform1f(loc.bar, computeLetterboxNorm(canvas.width, canvas.height, params.letterboxRatio));
        gl.uniform1f(loc.contrast, params.contrast);
        gl.uniform1f(loc.warmth, params.warmth);
        gl.uniform1f(loc.sat, params.saturation);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        rafId = requestAnimationFrame(renderGl);
      };
      rafId = requestAnimationFrame(renderGl);
      return {
        backend: 'webgl2',
        setPreset: (id) => { params = { ...FILM_GRADE_PRESETS[id].params }; },
        setParams: (patch) => { params = { ...params, ...patch }; },
        destroy: () => {
          cleanupBase();
          gl.deleteProgram(prog); gl.deleteShader(vs); gl.deleteShader(fs); gl.deleteVertexArray(vao);
        },
      };
    }
  } catch {
    // Fall through to Canvas2D
  }

  // 3. Deterministic Canvas2D Fallback
  const ctx = canvas.getContext('2d');
  const render2d = () => {
    if (destroyed || !ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    if (params.vignette > 0 || params.halation > 0) {
      const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.18, w * 0.5, h * 0.5, w * 0.65);
      const warm = params.warmth;
      grad.addColorStop(0, `rgba(${Math.round(220 + warm * 80)}, ${Math.round(140 + warm * 20)}, 60, ${params.halation * 0.14})`);
      grad.addColorStop(1, `rgba(8, 7, 6, ${Math.min(0.76, params.vignette * 0.72)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }

    if (params.grain > 0.02) {
      const tick = Math.floor((performance.now() - startMs) / 42);
      ctx.fillStyle = `rgba(255, 245, 224, ${params.grain * 0.16})`;
      for (let i = 0; i < 160; i++) {
        const gx = (i * 7919 + tick * 131) % w;
        const gy = (i * 6271 + tick * 97) % h;
        ctx.fillRect(gx, gy, 2, 2);
      }
    }

    const barNorm = computeLetterboxNorm(w, h, params.letterboxRatio);
    if (barNorm > 0.005) {
      const barH = Math.round(h * barNorm);
      ctx.fillStyle = '#040405';
      ctx.fillRect(0, 0, w, barH);
      ctx.fillRect(0, h - barH, w, barH);
    }

    rafId = requestAnimationFrame(render2d);
  };
  rafId = requestAnimationFrame(render2d);

  return {
    backend: 'canvas2d',
    setPreset: (id) => { params = { ...FILM_GRADE_PRESETS[id].params }; },
    setParams: (patch) => { params = { ...params, ...patch }; },
    destroy: cleanupBase,
  };
}
