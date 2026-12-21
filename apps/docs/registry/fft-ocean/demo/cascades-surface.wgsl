// Demo entry shader for the cascades: a square grid of `gridCells` x `gridCells` cells, `gridExtent`
// metres a side, centred on `gridCentre` (xz plane), displaced by the three fields with
// `fftOceanCascadesDisplacement` and lit like `surface.wgsl` (one directional light, diffuse plus
// Blinn-Phong specular, foam where the Jacobian drops below `foamThreshold`). No sky: the
// background is the clear colour. Output is linear RGB; write it to an sRGB target.
//
// Draw 6 * gridCells * gridCells vertices, no vertex buffers, cull "none", with a depth buffer (the
// camera may stand inside the grid, so the draw order is not back to front).
//
// The single field through this shader: bind its texture to field0, field1 and field2, set
// sea.patchSizes to (patchSize, patchSize, patchSize), sea.weights and shadeWeights to (1, 0, 0) and
// fade to 0; the result is `fftOceanSample` of that field (within 1e-5), as `surface.wgsl` shades it.
import { FftOceanCascades, fftOceanCascadesDisplacement, fftOceanCascadesFade, fftOceanCascadesSample } from "../fft-ocean.wgsl";

const LIGHT_DIR: vec3f = vec3f(-0.35, 0.45, -0.82);
const LIGHT_COLOR: vec3f = vec3f(1.0, 0.92, 0.8);
const AMBIENT: vec3f = vec3f(0.10, 0.14, 0.18);
const SKY_TINT: vec3f = vec3f(0.30, 0.42, 0.55);
const DEEP: vec3f = vec3f(0.004, 0.035, 0.065);
const SHALLOW: vec3f = vec3f(0.03, 0.16, 0.19);
const FOAM: vec3f = vec3f(0.92, 0.94, 0.95);

struct CascadesScene {
  // Column-major projection * view, clip space with z in [0, 1] (WebGPU).
  viewProjection: mat4x4f,
  // Eye position in world space, metres.
  cameraPosition: vec3f,
  // Jacobian at which foam starts; full foam at 0.35 * foamThreshold. 1.05 in the demo.
  foamThreshold: f32,
  // Weights of the three fields for the normal and foam, before the fade.
  shadeWeights: vec3f,
  // Side of the square grid, metres.
  gridExtent: f32,
  // Centre of the grid in the xz plane, metres.
  gridCentre: vec2f,
  // Cells per side.
  gridCells: u32,
  // 1: multiply shadeWeights of fields 1 and 2 by fftOceanCascadesFade for the pixel's footprint; 0: do not.
  fade: u32,
}

@group(0) @binding(0) var<uniform> sea: FftOceanCascades;
@group(0) @binding(1) var field0: texture_2d<f32>;
@group(0) @binding(2) var field1: texture_2d<f32>;
@group(0) @binding(3) var field2: texture_2d<f32>;
@group(0) @binding(4) var fieldSampler: sampler;
@group(0) @binding(5) var<uniform> scene: CascadesScene;

struct VertexOut {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
  @location(1) rest: vec2f,
}

@vertex
fn vs_main(@builtin(vertex_index) vi: u32) -> VertexOut {
  let cells = scene.gridCells;
  let cell = vi / 6u;
  let corner = vi % 6u;
  var offsets = array<vec2u, 6>(
    vec2u(0u, 0u), vec2u(1u, 0u), vec2u(0u, 1u),
    vec2u(0u, 1u), vec2u(1u, 0u), vec2u(1u, 1u),
  );
  let o = offsets[corner];
  let g = vec2f(f32(cell % cells + o.x), f32(cell / cells + o.y)) / f32(cells);
  let rest = scene.gridCentre + (g - 0.5) * scene.gridExtent;

  // A mesh cannot carry a field finer than its cells: fade the two small fields of sea.weights by the
  // cell size. Field 0 keeps its weight: it holds the long swell, and its shortest wave (6 m) is
  // still resolved by a cell that is a few texels wide.
  var displaced = sea;
  let cellFade = fftOceanCascadesFade(sea, scene.gridExtent / f32(cells));
  displaced.weights = sea.weights * vec3f(1.0, cellFade.yz);
  let world = vec3f(rest.x, 0.0, rest.y) + fftOceanCascadesDisplacement(field0, field1, field2, fieldSampler, displaced, rest);

  var out: VertexOut;
  out.clip = scene.viewProjection * vec4f(world, 1.0);
  out.world = world;
  out.rest = rest;
  return out;
}

@fragment
fn fs_main(@location(0) world: vec3f, @location(1) rest: vec2f) -> @location(0) vec4f {
  // Metres of rest plane one pixel covers: square root of the area of its footprint, so a pixel at
  // a grazing angle keeps the detail across the view direction.
  let footprint = sqrt(abs(dpdx(rest).x * dpdy(rest).y - dpdx(rest).y * dpdy(rest).x));
  var weights = scene.shadeWeights;
  // Field 0 is not faded, here or in the vertex stage: fading it flattens the swell far away.
  if (scene.fade == 1u) { weights *= vec3f(1.0, fftOceanCascadesFade(sea, footprint).yz); }

  let s = fftOceanCascadesSample(field0, field1, field2, fieldSampler, sea, weights, rest);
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
