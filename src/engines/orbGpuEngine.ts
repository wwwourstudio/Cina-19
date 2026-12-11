// orbGpuEngine.ts — WebGPU WGSL / WebGL2 / Canvas2D Warm 35mm Optical Projection Orb

export type OrbEngineState = 'idle' | 'connecting' | 'listening' | 'thinking' | 'speaking' | 'error';

export interface OrbEngineHandle {
  backend: 'webgpu' | 'webgl2' | 'canvas2d';
  setState: (state: OrbEngineState, audioLevel: number) => void;
  destroy: () => void;
}

const ORB_WGSL = `
struct OrbUniforms {
  time_sec: f32,
  audio_level: f32,
  state_code: f32,
  dpr: f32,
};

@group(0) @binding(0)
var<uniform> u: OrbUniforms;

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
  out.uv = p;
  return out;
}

@fragment
fn fs_main(in: VsOut) -> @location(0) vec4<f32> {
  let t = u.time_sec;
  let lvl = clamp(u.audio_level, 0.0, 1.0);
  let r = length(in.uv);
  let angle = atan2(in.uv.y, in.uv.x);

  let breathe = sin(t * 1.45) * 0.03 + lvl * 0.095;
  let ripple = sin(angle * 3.0 - t * 2.4) * (0.012 + lvl * 0.035)
             + cos(angle * 5.0 + t * 1.7) * 0.008;
  let core_radius = 0.43 + breathe + ripple;

  let deep_void = vec3<f32>(0.045, 0.038, 0.034);
  let amber = vec3<f32>(0.88, 0.56, 0.19);
  let ember = vec3<f32>(0.99, 0.81, 0.46);
  let crimson = vec3<f32>(0.76, 0.28, 0.16);

  let core = smoothstep(core_radius + 0.06, core_radius - 0.18, r);
  let halo = exp(-max(0.0, r - core_radius * 0.72) * 4.4) * (0.55 + lvl * 0.45);
  let ring = exp(-pow((r - (0.64 + sin(t * 2.1) * 0.018)) * 28.0, 2.0)) * (0.42 + u.state_code * 0.14);

  let swirl = 0.5 + 0.5 * sin(in.uv.x * 4.2 + in.uv.y * 3.4 + t * 1.9);
  var col = mix(deep_void, crimson, halo * 0.42);
  col = mix(col, amber, clamp(core * (0.72 + 0.28 * swirl) + halo * 0.55, 0.0, 1.0));
  col = mix(col, ember, smoothstep(0.24, 0.0, r) * (0.65 + 0.35 * sin(t * 2.3)));
  col += amber * ring * 0.85;

  let outer_mask = smoothstep(0.98, 0.45, r);
  let alpha = clamp(max(core * 0.96, max(halo * 0.65, ring * 0.78)) * outer_mask, 0.0, 1.0);
  return vec4<f32>(col * outer_mask, alpha);
}
`;

function stateToCode(state: OrbEngineState): number {
  switch (state) {
    case 'listening':
      return 1;
    case 'thinking':
    case 'connecting':
      return 2;
    case 'speaking':
      return 3;
    case 'error':
      return 4;
    default:
      return 0;
  }
}

export async function mountOrbGpuEngine(canvas: HTMLCanvasElement): Promise<OrbEngineHandle> {
  let activeState: OrbEngineState = 'idle';
  let activeLevel = 0;
  let rafId = 0;
  let destroyed = false;
  const startMs = performance.now();

  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const sizeCss = 68;
  canvas.width = Math.round(sizeCss * dpr);
  canvas.height = Math.round(sizeCss * dpr);

  // Attempt native WebGPU WGSL pipeline first
  try {
    interface WebGpuTextureLike {
      createView: () => any;
    }
    interface WebGpuCanvasContextLike {
      configure: (opts: { device: unknown; format: unknown; alphaMode: string }) => void;
      getCurrentTexture: () => WebGpuTextureLike;
    }
    interface WebGpuAdapterLike {
      requestDevice: () => Promise<any>;
    }
    interface WebGpuNavigatorLike {
      requestAdapter: (opts: { powerPreference: string }) => Promise<WebGpuAdapterLike | null>;
      getPreferredCanvasFormat: () => string;
    }
    const gpu = (navigator as Navigator & { gpu?: WebGpuNavigatorLike }).gpu;
    if (gpu) {
      const adapter = await gpu.requestAdapter({ powerPreference: 'low-power' });
      const device = adapter ? await adapter.requestDevice() : null;
      const context = device
        ? (canvas.getContext('webgpu') as unknown as WebGpuCanvasContextLike | null)
        : null;
      if (device && context && !destroyed) {
        const format = gpu.getPreferredCanvasFormat();
        context.configure({
          device,
          format,
          alphaMode: 'premultiplied',
        });

        const module = device.createShaderModule({ code: ORB_WGSL });
        const pipeline = device.createRenderPipeline({
          layout: 'auto',
          vertex: { module, entryPoint: 'vs_main' },
          fragment: {
            module,
            entryPoint: 'fs_main',
            targets: [{ format }],
          },
          primitive: { topology: 'triangle-list' },
        });

        const gpuBufferUsage =
          (globalThis as unknown as { GPUBufferUsage?: { UNIFORM: number; COPY_DST: number } })
            .GPUBufferUsage ?? { UNIFORM: 0x0040, COPY_DST: 0x0008 };
        const uniformBuffer = device.createBuffer({
          size: 16,
          usage: gpuBufferUsage.UNIFORM | gpuBufferUsage.COPY_DST,
        });
        const bindGroup = device.createBindGroup({
          layout: pipeline.getBindGroupLayout(0),
          entries: [{ binding: 0, resource: { buffer: uniformBuffer } }],
        });
        const uniformArray = new Float32Array(4);

        const renderWebGpu = () => {
          if (destroyed) return;
          const elapsed = (performance.now() - startMs) / 1000;
          uniformArray[0] = elapsed;
          uniformArray[1] = activeLevel;
          uniformArray[2] = stateToCode(activeState);
          uniformArray[3] = dpr;
          device.queue.writeBuffer(uniformBuffer, 0, uniformArray);

          const encoder = device.createCommandEncoder();
          const pass = encoder.beginRenderPass({
            colorAttachments: [
              {
                view: context.getCurrentTexture().createView(),
                clearValue: { r: 0, g: 0, b: 0, a: 0 },
                loadOp: 'clear',
                storeOp: 'store',
              },
            ],
          });
          pass.setPipeline(pipeline);
          pass.setBindGroup(0, bindGroup);
          pass.draw(6);
          pass.end();
          device.queue.submit([encoder.finish()]);
          rafId = requestAnimationFrame(renderWebGpu);
        };
        rafId = requestAnimationFrame(renderWebGpu);
        return {
          backend: 'webgpu',
          setState: (s, lvl) => {
            activeState = s;
            activeLevel = lvl;
          },
          destroy: () => {
            destroyed = true;
            cancelAnimationFrame(rafId);
            uniformBuffer.destroy();
          },
        };
      }
    }
  } catch {
    // Fall through cleanly to WebGL2 / Canvas2D
  }

  // Fallback to WebGL2 shader
  try {
    const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true });
    if (gl && !destroyed) {
      const vsSrc = `#version 300 es
        const vec2 quad[6] = vec2[6](
          vec2(-1.0, -1.0), vec2(1.0, -1.0), vec2(-1.0, 1.0),
          vec2(-1.0, 1.0), vec2(1.0, -1.0), vec2(1.0, 1.0)
        );
        out vec2 vUv;
        void main() {
          vUv = quad[gl_VertexID];
          gl_Position = vec4(vUv, 0.0, 1.0);
        }`;
      const fsSrc = `#version 300 es
        precision highp float;
        in vec2 vUv;
        uniform float uTime;
        uniform float uLevel;
        uniform float uState;
        out vec4 fragColor;
        void main() {
          float r = length(vUv);
          float angle = atan(vUv.y, vUv.x);
          float breathe = sin(uTime * 1.45) * 0.03 + uLevel * 0.095;
          float ripple = sin(angle * 3.0 - uTime * 2.4) * (0.012 + uLevel * 0.035)
                       + cos(angle * 5.0 + uTime * 1.7) * 0.008;
          float coreRadius = 0.43 + breathe + ripple;
          vec3 deepVoid = vec3(0.045, 0.038, 0.034);
          vec3 amber = vec3(0.88, 0.56, 0.19);
          vec3 ember = vec3(0.99, 0.81, 0.46);
          vec3 crimson = vec3(0.76, 0.28, 0.16);
          float core = smoothstep(coreRadius + 0.06, coreRadius - 0.18, r);
          float halo = exp(-max(0.0, r - coreRadius * 0.72) * 4.4) * (0.55 + uLevel * 0.45);
          float ring = exp(-pow((r - (0.64 + sin(uTime * 2.1) * 0.018)) * 28.0, 2.0)) * (0.42 + uState * 0.14);
          float swirl = 0.5 + 0.5 * sin(vUv.x * 4.2 + vUv.y * 3.4 + uTime * 1.9);
          vec3 col = mix(deepVoid, crimson, halo * 0.42);
          col = mix(col, amber, clamp(core * (0.72 + 0.28 * swirl) + halo * 0.55, 0.0, 1.0));
          col = mix(col, ember, smoothstep(0.24, 0.0, r) * (0.65 + 0.35 * sin(uTime * 2.3)));
          col += amber * ring * 0.85;
          float outerMask = smoothstep(0.98, 0.45, r);
          float alpha = clamp(max(core * 0.96, max(halo * 0.65, ring * 0.78)) * outerMask, 0.0, 1.0);
          fragColor = vec4(col * outerMask, alpha);
        }`;

      const vs = gl.createShader(gl.VERTEX_SHADER)!;
      gl.shaderSource(vs, vsSrc);
      gl.compileShader(vs);
      const fs = gl.createShader(gl.FRAGMENT_SHADER)!;
      gl.shaderSource(fs, fsSrc);
      gl.compileShader(fs);
      const prog = gl.createProgram()!;
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      const vao = gl.createVertexArray();

      const uTimeLoc = gl.getUniformLocation(prog, 'uTime');
      const uLevelLoc = gl.getUniformLocation(prog, 'uLevel');
      const uStateLoc = gl.getUniformLocation(prog, 'uState');

      const renderWebGl2 = () => {
        if (destroyed) return;
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.useProgram(prog);
        gl.bindVertexArray(vao);
        gl.uniform1f(uTimeLoc, (performance.now() - startMs) / 1000);
        gl.uniform1f(uLevelLoc, activeLevel);
        gl.uniform1f(uStateLoc, stateToCode(activeState));
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        rafId = requestAnimationFrame(renderWebGl2);
      };
      rafId = requestAnimationFrame(renderWebGl2);
      return {
        backend: 'webgl2',
        setState: (s, lvl) => {
          activeState = s;
          activeLevel = lvl;
        },
        destroy: () => {
          destroyed = true;
          cancelAnimationFrame(rafId);
          gl.deleteProgram(prog);
          gl.deleteShader(vs);
          gl.deleteShader(fs);
          gl.deleteVertexArray(vao);
        },
      };
    }
  } catch {
    // Fall through to Canvas2D
  }

  // Deterministic Canvas2D warm 35mm optical orb fallback
  const ctx = canvas.getContext('2d');
  const render2d = () => {
    if (destroyed || !ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const t = (performance.now() - startMs) / 1000;
    const boost = Math.min(1, Math.max(0, activeLevel));

    ctx.clearRect(0, 0, w, h);

    const haloR = w * (0.44 + Math.sin(t * 1.4) * 0.02 + boost * 0.05);
    const halo = ctx.createRadialGradient(cx, cy, w * 0.06, cx, cy, haloR);
    halo.addColorStop(0, 'rgba(255, 206, 118, 0.92)');
    halo.addColorStop(0.42, 'rgba(220, 128, 42, 0.62)');
    halo.addColorStop(0.75, 'rgba(182, 62, 32, 0.24)');
    halo.addColorStop(1, 'rgba(12, 10, 8, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, haloR, 0, Math.PI * 2);
    ctx.fill();

    // Precision lens ring
    ctx.strokeStyle =
      activeState === 'error'
        ? 'rgba(225, 86, 72, 0.72)'
        : `rgba(232, 163, 61, ${0.42 + boost * 0.4})`;
    ctx.lineWidth = Math.max(1, dpr * 1.15);
    ctx.beginPath();
    ctx.arc(cx, cy, w * (0.33 + Math.sin(t * 2.1) * 0.012), 0, Math.PI * 2);
    ctx.stroke();

    // Inner emulsion core
    const coreR = w * (0.18 + Math.sin(t * 1.8) * 0.018 + boost * 0.05);
    const core = ctx.createRadialGradient(cx - coreR * 0.2, cy - coreR * 0.2, 0, cx, cy, coreR);
    core.addColorStop(0, '#fff2d2');
    core.addColorStop(0.55, '#e89d3c');
    core.addColorStop(1, 'rgba(201, 78, 38, 0.85)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
    ctx.fill();

    rafId = requestAnimationFrame(render2d);
  };
  rafId = requestAnimationFrame(render2d);

  return {
    backend: 'canvas2d',
    setState: (s, lvl) => {
      activeState = s;
      activeLevel = lvl;
    },
    destroy: () => {
      destroyed = true;
      cancelAnimationFrame(rafId);
    },
  };
}
