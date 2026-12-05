// Demo entry shader for the preview: a 256 x 256 cell grid covering 400 m x 400 m (centred on the
// origin, xz plane), displaced by the fft-ocean field with `fftOceanSample`, lit by one directional
// light, with the foam of `jacobian-foam` drawn on it: the map's density worn into lace by
// `jacobianFoamLace`. The foam is read at the rest position, the same p given to `fftOceanSample`. No sky: the background is the clear colour. Output is linear RGB; write
// it to an sRGB target.
//
// Draw 6 * 256 * 256 vertices, no vertex buffers, cull "none", with a depth buffer.
import { FftOceanSurface, fftOceanSample } from "../../fft-ocean/fft-ocean.wgsl";
import { JacobianFoamLace, jacobianFoamLace, jacobianFoamSample } from "../jacobian-foam.wgsl";

const GRID: u32 = 256u;
const EXTENT: f32 = 400.0;
const LIGHT_DIR: vec3f = vec3f(-0.35, 0.55, -0.75);
const LIGHT_COLOR: vec3f = vec3f(1.0, 0.94, 0.85);
const AMBIENT: vec3f = vec3f(0.16, 0.24, 0.30);
const SKY_TINT: vec3f = vec3f(0.34, 0.48, 0.60);
const DEEP: vec3f = vec3f(0.01, 0.07, 0.12);
const SHALLOW: vec3f = vec3f(0.05, 0.28, 0.32);
const FOAM: vec3f = vec3f(0.95, 0.97, 0.98);

struct FoamSurfaceUniforms {
  // Column-major projection * view, clip space with z in [0, 1] (WebGPU).
  viewProjection: mat4x4f,
  // Eye position in world space, metres.
  cameraPosition: vec3f,
  // Multiplier on the foam map's value before the lace: on the default sea the map peaks near 0.5.
  foamGain: f32,
}

@group(0) @binding(0) var<uniform> ocean: FftOceanSurface;
@group(0) @binding(1) var field: texture_2d<f32>;
@group(0) @binding(2) var fieldSampler: sampler;
@group(0) @binding(3) var foamMap: texture_2d<f32>;
// Linear, repeat (the item's `sampler`).
@group(0) @binding(4) var foamSampler: sampler;
@group(0) @binding(5) var<uniform> scene: FoamSurfaceUniforms;
// `jacobianFoamLaceUniform()` of the item.
@group(0) @binding(6) var<uniform> lace: JacobianFoamLace;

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
  let s = fftOceanSample(field, fieldSampler, ocean, rest);
  let n = s.normal;
  let l = normalize(LIGHT_DIR);
  let v = normalize(scene.cameraPosition - world);
  let h = normalize(l + v);

  let facing = max(dot(n, v), 0.0);
  let albedo = mix(DEEP, SHALLOW, sqrt(facing));
  let diffuse = albedo * (AMBIENT + LIGHT_COLOR * max(dot(n, l), 0.0));
  let fresnel = 0.02 + 0.98 * pow(1.0 - facing, 5.0);
  let specular = LIGHT_COLOR * pow(max(dot(n, h), 0.0), 256.0) * 0.5;
  var color = mix(diffuse, SKY_TINT, fresnel) + specular;

  // Rest-position metres one pixel covers, grown at grazing angles: sqrt(sqrt(area) * long axis).
  let ax = length(dpdx(rest));
  let ay = length(dpdy(rest));
  let footprint = sqrt(sqrt(max(ax * ay, 1e-8)) * max(ax, ay));
  let density = saturate(scene.foamGain * jacobianFoamSample(foamMap, foamSampler, ocean.patchSize, rest));
  let foam = jacobianFoamLace(lace, density, rest, footprint);
  color = mix(color, FOAM * (0.55 + 0.45 * max(dot(n, l), 0.0)), foam);
  return vec4f(color, 1.0);
}
