// Demo entry shader for microfacet-water: a gerstner-waves sea shaded with `microfacetWaterColor` under a
// two-colour gradient sky and a sun 10 degrees above the horizon, towards -z. Output is linear
// radiance at the scale sunLight ~ 1, no exposure or tone mapping.
//
// Two draws from this file, both without vertex buffers, onto the same target:
//   1. sky: entry { vertex: "vs_sky", fragment: "fs_sky" }, 3 vertices (full-screen triangle).
//   2. sea: entry { vertex: "vs_main", fragment: "fs_main" }, 6 * SEA_COLUMNS * SEA_ROWS vertices,
//      cull none. Cells are emitted far row first, so the sea paints back to front and needs no
//      depth buffer.
// The sea grid follows `cameraPosition.xz`: rows from SEA_FAR metres ahead (-z) to SEA_BEHIND
// metres behind the eye, so the camera should look roughly towards -z, with a far plane beyond
// SEA_FAR.
import { MicrofacetWater, MicrofacetWaterLight, microfacetWaterColor, microfacetWaterReflect } from "../microfacet-water.wgsl";
import { GerstnerWaves, gerstnerSample } from "../../gerstner-waves/gerstner.wgsl";

const SEA_COLUMNS: u32 = 256u;
const SEA_ROWS: u32 = 512u;
const SEA_FAR: f32 = 4000.0;
const SEA_BEHIND: f32 = 20.0;
const SEA_HALF_WIDTH: f32 = 40.0;
// Distances in metres between which the per-pixel normal fades to up (the shortest default wave is 3 m).
const NORMAL_FADE_START: f32 = 30.0;
const NORMAL_FADE_END: f32 = 300.0;

// Sun: 10 degrees above the horizon, towards -z. Warm, near 1 (contract: carry the scale in the
// exposure).
const SUN_DIRECTION: vec3f = vec3f(0.0, 0.17364818, -0.98480775);
const SUN_LIGHT: vec3f = vec3f(1.0, 0.80, 0.60);
// Sky radiance by elevation: mix(horizon, zenith, sqrt(y)), plus a forward-scattering halo around
// the sun. The background adds the sun disc; the water's skyReflection does not.
const SKY_HORIZON: vec3f = vec3f(0.30, 0.26, 0.24);
const SKY_ZENITH: vec3f = vec3f(0.05, 0.10, 0.22);
const SKY_HALO: f32 = 0.15;
const SKY_HALO_POWER: f32 = 24.0;
// Cosine-weighted mean of the gradient over the upper hemisphere: 2 * integral of L(y) y dy over
// 0..1 = horizon + 0.8 * (zenith - horizon). The halo is left out (it adds under 1%).
const SKY_AMBIENT: vec3f = vec3f(0.30, 0.26, 0.24) * 0.2 + vec3f(0.05, 0.10, 0.22) * 0.8;
// Sun disc of the background: angular radius 0.6 degrees (larger than the real 0.27 to be seen).
const SUN_DISC_COS: f32 = 0.99994517;
const SUN_DISC_RADIANCE: f32 = 50.0;

struct MicrofacetWaterDemoScene {
  // Column-major projection * view, clip space with z in [0, 1] (WebGPU).
  viewProjection: mat4x4f,
  // Inverse of viewProjection; the sky pass unprojects pixels with it.
  inverseViewProjection: mat4x4f,
  // Eye position in world space, metres.
  cameraPosition: vec3f,
  // Seconds, passed to gerstnerSample.
  time: f32,
  // Uniform foam amount, 0..1.
  foam: f32,
}

@group(0) @binding(0) var<uniform> waves: GerstnerWaves;
@group(0) @binding(1) var<uniform> shading: MicrofacetWater;
@group(0) @binding(2) var<uniform> scene: MicrofacetWaterDemoScene;

// Sky radiance without the sun disc. Directions below the horizon see the horizon colour.
fn skyRadiance(direction: vec3f) -> vec3f {
  let gradient = mix(SKY_HORIZON, SKY_ZENITH, sqrt(saturate(direction.y)));
  // Kept above 0 so pow never sees a zero base.
  let toward = max(dot(direction, SUN_DIRECTION), 1e-6);
  return gradient + SUN_LIGHT * (SKY_HALO * pow(toward, SKY_HALO_POWER));
}

struct SkyOut {
  @builtin(position) clip: vec4f,
  @location(0) ndc: vec2f,
}

@vertex
fn vs_sky(@builtin(vertex_index) vi: u32) -> SkyOut {
  let ndc = vec2f(f32((vi << 1u) & 2u), f32(vi & 2u)) * 2.0 - 1.0;
  var out: SkyOut;
  out.clip = vec4f(ndc, 0.0, 1.0);
  out.ndc = ndc;
  return out;
}

@fragment
fn fs_sky(@location(0) ndc: vec2f) -> @location(0) vec4f {
  let nearPoint = scene.inverseViewProjection * vec4f(ndc, 0.0, 1.0);
  let midPoint = scene.inverseViewProjection * vec4f(ndc, 0.5, 1.0);
  let direction = normalize(midPoint.xyz / midPoint.w - nearPoint.xyz / nearPoint.w);
  var color = skyRadiance(direction);
  let disc = smoothstep(SUN_DISC_COS - 2e-5, SUN_DISC_COS + 2e-5, dot(direction, SUN_DIRECTION));
  color += SUN_LIGHT * (SUN_DISC_RADIANCE * disc);
  return vec4f(color, 1.0);
}

struct SeaOut {
  @builtin(position) clip: vec4f,
  @location(0) rest: vec2f,
}

// Rest position of grid vertex (column, row); row 0 is the far edge.
fn seaRest(column: u32, row: u32) -> vec2f {
  // t: 0 at the near edge, 1 at the far edge; rows are denser near the eye.
  let t = 1.0 - f32(row) / f32(SEA_ROWS);
  let ahead = -SEA_BEHIND + (SEA_FAR + SEA_BEHIND) * t * t;
  let halfWidth = SEA_HALF_WIDTH + max(ahead, 0.0);
  let across = (f32(column) / f32(SEA_COLUMNS) * 2.0 - 1.0) * halfWidth;
  return scene.cameraPosition.xz + vec2f(across, -ahead);
}

@vertex
fn vs_main(@builtin(vertex_index) vi: u32) -> SeaOut {
  let cell = vi / 6u;
  let corner = vi % 6u;
  var offsets = array<vec2u, 6>(
    vec2u(0u, 0u), vec2u(1u, 0u), vec2u(0u, 1u),
    vec2u(0u, 1u), vec2u(1u, 0u), vec2u(1u, 1u),
  );
  let o = offsets[corner];
  let rest = seaRest(cell % SEA_COLUMNS + o.x, cell / SEA_COLUMNS + o.y);
  let s = gerstnerSample(waves, rest, scene.time);
  var out: SeaOut;
  out.clip = scene.viewProjection * vec4f(s.position, 1.0);
  out.rest = rest;
  return out;
}

@fragment
fn fs_main(@location(0) rest: vec2f) -> @location(0) vec4f {
  // Per-pixel normal and height: the grid is far coarser than a pixel in the distance.
  let s = gerstnerSample(waves, rest, scene.time);
  // Waves smaller than a pixel would turn each pixel into a front or a back face and make the horizon
  // a speckle (and a flicker once the sea moves). Past NORMAL_FADE_START the normal goes to up, so the
  // distant sea shows its mean Fresnel, which is the sky's colour at the horizon.
  let toEye = scene.cameraPosition - s.position;
  let fade = smoothstep(NORMAL_FADE_START, NORMAL_FADE_END, length(toEye));
  let normal = normalize(mix(s.normal, vec3f(0.0, 1.0, 0.0), fade));
  let view = normalize(toEye);
  let light = MicrofacetWaterLight(
    SUN_DIRECTION,
    SUN_LIGHT,
    skyRadiance(microfacetWaterReflect(normal, view)),
    SKY_AMBIENT,
  );
  // The sea is not translated, so the height above rest is the displaced y.
  let color = microfacetWaterColor(shading, light, normal, view, s.position.y, scene.foam);
  return vec4f(color, 1.0);
}
