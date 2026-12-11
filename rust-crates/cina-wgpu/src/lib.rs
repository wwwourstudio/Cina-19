use bytemuck::{Pod, Zeroable};
use wasm_bindgen::prelude::*;

#[repr(C)]
#[derive(Copy, Clone, Debug, Pod, Zeroable)]
pub struct OrbUniforms {
    pub time_sec: f32,
    pub audio_level: f32,
    pub state_code: f32, // 0 idle, 1 listening, 2 thinking, 3 speaking
    pub dpr: f32,
}

#[repr(C)]
#[derive(Copy, Clone, Debug, Pod, Zeroable)]
pub struct FilmLutUniforms {
    pub grain_strength: f32,
    pub halation_strength: f32,
    pub vignette_strength: f32,
    pub letterbox_ratio: f32,
}

pub const ORB_SHADER_WGSL: &str = r#"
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

  let breathe = sin(t * 1.45) * 0.028 + lvl * 0.095;
  let ripple = sin(angle * 3.0 - t * 2.4) * (0.012 + lvl * 0.035)
             + cos(angle * 5.0 + t * 1.7) * 0.008;
  let core_radius = 0.44 + breathe + ripple;

  // Warm 35mm tungsten + Kodak amber halation palette
  let deep_void = vec3<f32>(0.045, 0.038, 0.034);
  let amber = vec3<f32>(0.89, 0.56, 0.19);
  let ember = vec3<f32>(0.98, 0.78, 0.42);
  let crimson = vec3<f32>(0.76, 0.28, 0.16);

  let core = smoothstep(core_radius + 0.06, core_radius - 0.18, r);
  let halo = exp(-max(0.0, r - core_radius * 0.72) * 4.4) * (0.55 + lvl * 0.45);
  let ring = exp(-pow((r - (0.64 + sin(t * 2.1) * 0.018)) * 28.0, 2.0)) * (0.42 + u.state_code * 0.12);

  let swirl = 0.5 + 0.5 * sin(in.uv.x * 4.2 + in.uv.y * 3.4 + t * 1.9);
  var col = mix(deep_void, crimson, halo * 0.45);
  col = mix(col, amber, clamp(core * (0.72 + 0.28 * swirl) + halo * 0.55, 0.0, 1.0));
  col = mix(col, ember, smoothstep(0.24, 0.0, r) * (0.65 + 0.35 * sin(t * 2.3)));
  col += amber * ring * 0.85;

  let outer_mask = smoothstep(0.98, 0.45, r);
  let alpha = clamp(max(core * 0.96, max(halo * 0.65, ring * 0.78)) * outer_mask, 0.0, 1.0);
  return vec4<f32>(col * outer_mask, alpha);
}
"#;

pub const FILM_LUT_WGSL: &str = r#"
struct FilmLutUniforms {
  grain_strength: f32,
  halation_strength: f32,
  vignette_strength: f32,
  letterbox_ratio: f32,
};

@group(0) @binding(0)
var<uniform> lut: FilmLutUniforms;

fn film_grain(uv: vec2<f32>, seed: f32) -> f32 {
  let d = dot(uv + seed, vec2<f32>(12.9898, 78.233));
  return fract(sin(d) * 43758.5453) - 0.5;
}
"#;

#[wasm_bindgen]
pub fn orb_wgsl_source() -> String {
    ORB_SHADER_WGSL.to_string()
}

#[wasm_bindgen]
pub fn film_lut_wgsl_source() -> String {
    FILM_LUT_WGSL.to_string()
}
