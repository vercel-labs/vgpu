// Demo entry shader: a 256 x 256 cell grid covering 400 m x 400 m (centred on the origin, xz plane),
// displaced by the fft-ocean field with `fftOceanSample`, lit by one directional light (diffuse plus
// Blinn-Phong specular), foam blended in where the Jacobian drops below `foamThreshold`. No sky:
// the background is the clear colour. Output is linear RGB; write it to an sRGB target.
//
// Draw 6 * 256 * 256 vertices, no vertex buffers, cull "none". Cells run from the far row
// (z = -200) to the near row (z = +200), so with the camera at +z the draw order is back to front
// and the demo needs no depth buffer (a depth buffer does no harm).
import { FftOceanSurface, fftOceanSample } from "../fft-ocean.wgsl";

const GRID: u32 = 256u;
const EXTENT: f32 = 400.0;
// Direction towards the light (normalized below): low, behind the waves, so the camera at +z sees
// its glints on the slopes facing it.
const LIGHT_DIR: vec3f = vec3f(-0.35, 0.45, -0.82);
const LIGHT_COLOR: vec3f = vec3f(1.0, 0.92, 0.8);
const AMBIENT: vec3f = vec3f(0.10, 0.14, 0.18);
const SKY_TINT: vec3f = vec3f(0.30, 0.42, 0.55);
const DEEP: vec3f = vec3f(0.004, 0.035, 0.065);
const SHALLOW: vec3f = vec3f(0.03, 0.16, 0.19);
const FOAM: vec3f = vec3f(0.92, 0.94, 0.95);

struct SurfaceUniforms {
  // Column-major projection * view, clip space with z in [0, 1] (WebGPU).
  viewProjection: mat4x4f,
  // Eye position in world space, metres.
  cameraPosition: vec3f,
  // Jacobian at which foam starts; full foam at 0.35 * foamThreshold. 1.05 in the demo.
  foamThreshold: f32,
}

@group(0) @binding(0) var<uniform> ocean: FftOceanSurface;
@group(0) @binding(1) var field: texture_2d<f32>;
@group(0) @binding(2) var fieldSampler: sampler;
@group(0) @binding(3) var<uniform> scene: SurfaceUniforms;

struct VertexOut {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
  @location(1) rest: vec2f,
}

@vertex
fn vs_main(@builtin(vertex_index) vi: u32) -> VertexOut {
  let cell = vi / 6u;
  let corner = vi % 6u;
  var offsets = array<vec2u, 6>(
    vec2u(0u, 0u), vec2u(1u, 0u), vec2u(0u, 1u),
    vec2u(0u, 1u), vec2u(1u, 0u), vec2u(1u, 1u),
  );
  let o = offsets[corner];
  let g = vec2f(f32(cell % GRID + o.x), f32(cell / GRID + o.y)) / f32(GRID);
  let rest = (g - 0.5) * EXTENT;

  let s = fftOceanSample(field, fieldSampler, ocean, rest);
  var out: VertexOut;
  out.clip = scene.viewProjection * vec4f(s.position, 1.0);
  out.world = s.position;
  out.rest = rest;
  return out;
}

@fragment
fn fs_main(@location(0) world: vec3f, @location(1) rest: vec2f) -> @location(0) vec4f {
  // Per-pixel normal and foam: the vertex grid (1.56 m) is coarser than the field (1.04 m).
  let s = fftOceanSample(field, fieldSampler, ocean, rest);
  let n = s.normal;
  let l = normalize(LIGHT_DIR);
  let v = normalize(scene.cameraPosition - world);
  let h = normalize(l + v);

  let facing = max(dot(n, v), 0.0);
  let albedo = mix(DEEP, SHALLOW, sqrt(facing));
  let diffuse = albedo * (AMBIENT + LIGHT_COLOR * max(dot(n, l), 0.0));
  let fresnel = 0.02 + 0.98 * pow(1.0 - facing, 5.0);
  let specular = LIGHT_COLOR * pow(max(dot(n, h), 0.0), 256.0) * 3.0;
  var color = mix(diffuse, SKY_TINT, fresnel) + specular;

  let t = scene.foamThreshold;
  let foam = smoothstep(t, t * 0.35, s.foam);
  color = mix(color, FOAM * (0.35 + 0.65 * max(dot(n, l), 0.0)), foam);
  return vec4f(color, 1.0);
}
