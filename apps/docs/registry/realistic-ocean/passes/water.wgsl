// Water of the realistic-ocean example: one static disc of rings around the camera, displaced by
// the two copies of the fft-ocean field and shaded per pixel by ocean-shading, with the sky's
// reflection, sunlight and ambient, ocean-foam's whitecaps and a haze towards the horizon.
//
// Draw 6 * RINGS * SEGMENTS vertices, no vertex buffers, cull "none", reversed-z depth
// ("greater", cleared to 0). Ring i has radius RING_SCALE * (RING_GROWTH^i - 1): 0 at the centre,
// cells about as long as they are wide (2 % of their distance), 50 km at the last ring, where the
// sea is less than a tenth of a pixel below the horizon at a camera height of 4 m.
import { RealisticOceanScene, realisticOceanDetailDisplacement, realisticOceanExposure, realisticOceanDetailPosition, realisticOceanFade, realisticOceanNormal } from "../realistic-ocean.wgsl";
import { FftOceanSurface, fftOceanDisplacement } from "../../fft-ocean/fft-ocean.wgsl";
import { oceanFoamSample } from "../../ocean-foam/ocean-foam.wgsl";
import { OceanShading, OceanShadingLight, oceanShadingReflect, oceanShadingWater } from "../../ocean-shading/ocean-shading.wgsl";
import { SkyAtmosphere, skyAtmosphereAmbient, skyAtmosphereLuminance, skyAtmosphereSunLight } from "../../sky-atmosphere/sky-atmosphere.wgsl";

const RINGS: u32 = 384u;
const SEGMENTS: u32 = 512u;
const RING_GROWTH: f32 = 1.02;
const RING_SCALE: f32 = 25.0;
const TAU: f32 = 6.283185307179586;

@group(0) @binding(0) var<uniform> scene: RealisticOceanScene;
@group(0) @binding(1) var<uniform> primary: FftOceanSurface;
@group(0) @binding(2) var<uniform> detail: FftOceanSurface;
@group(0) @binding(3) var field: texture_2d<f32>;
@group(0) @binding(4) var fieldSampler: sampler;
@group(0) @binding(5) var foamMap: texture_2d<f32>;
@group(0) @binding(6) var foamSampler: sampler;
@group(0) @binding(7) var<uniform> shading: OceanShading;
@group(0) @binding(8) var<uniform> sky: SkyAtmosphere;
@group(0) @binding(9) var transmittance: texture_2d<f32>;
@group(0) @binding(10) var skyView: texture_2d<f32>;
@group(0) @binding(11) var skySampler: sampler;

struct VertexOut {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
  @location(1) rest: vec2f,
  @location(2) sunLight: vec3f,
  @location(3) ambient: vec3f,
  @location(4) @interpolate(flat) exposure: f32,
}

@vertex
fn vs_main(@builtin(vertex_index) vi: u32) -> VertexOut {
  var corners = array<vec2u, 6>(
    vec2u(0u, 0u), vec2u(1u, 0u), vec2u(0u, 1u),
    vec2u(0u, 1u), vec2u(1u, 0u), vec2u(1u, 1u),
  );
  let cell = vi / 6u;
  let corner = corners[vi % 6u];
  let segment = cell % SEGMENTS + corner.x;
  let ring = cell / SEGMENTS + corner.y;
  let radius = RING_SCALE * (pow(RING_GROWTH, f32(ring)) - 1.0);
  let angle = TAU * f32(segment) / f32(SEGMENTS);
  let rest = scene.cameraPosition.xz + radius * vec2f(cos(angle), sin(angle));

  // The detail copy is `detail.z` times smaller, so its waves alias that much sooner.
  let primaryWeight = realisticOceanFade(scene, radius);
  let detailWeight = realisticOceanFade(scene, radius / scene.detail.z);
  var displacement = vec3f(0.0);
  if (primaryWeight > 0.0) {
    displacement = primaryWeight * fftOceanDisplacement(field, fieldSampler, primary, rest)
      + detailWeight * realisticOceanDetailDisplacement(field, fieldSampler, detail, scene, rest);
  }
  let world = vec3f(rest.x, 0.0, rest.y) + displacement;

  var out: VertexOut;
  out.clip = scene.viewProjection * vec4f(world, 1.0);
  out.world = world;
  out.rest = rest;
  out.sunLight = skyAtmosphereSunLight(sky, transmittance, skySampler);
  out.ambient = skyAtmosphereAmbient(sky, skyView, skySampler);
  out.exposure = realisticOceanExposure(scene, normalize(sky.sunDirection), out.sunLight, out.ambient);
  return out;
}

// Foam of both copies at rest position p, averaged over a pixel footprint of `footprint` metres
// (four taps once a pixel covers more than one foam texel: the map has no mipmaps either).
fn foamAt(p: vec2f, footprint: f32) -> f32 {
  let texel = primary.patchSize / 256.0;
  if (footprint <= texel) {
    let q = realisticOceanDetailPosition(scene, p);
    let amount = saturate(oceanFoamSample(foamMap, foamSampler, primary.patchSize, p)
      + scene.detail.w * oceanFoamSample(foamMap, foamSampler, detail.patchSize, q));
    // The map's texels are 1 m: break each patch up with the height of the same field at 1/27 and
    // 1/71 of its size (heights in metres of the full sea, about -2..2), then let thin, old foam
    // stay translucent and only fresh, dense foam cover the water.
    let fine1 = fftOceanDisplacement(field, fieldSampler, FftOceanSurface(primary.patchSize / 27.0, 1.0, 0.0, 0.0), q.yx).y;
    let fine2 = fftOceanDisplacement(field, fieldSampler, FftOceanSurface(primary.patchSize / 71.0, 1.0, 0.0, 0.0), p.yx).y;
    let texture = saturate(0.5 + 0.12 * primary.heightScale * (fine1 + fine2));
    let broken = amount * smoothstep(0.25, 0.75, texture);
    return saturate((broken - 0.08) / 0.7);
  }
  let h = 0.25 * footprint;
  var sum = 0.0;
  for (var i = 0u; i < 4u; i++) {
    let o = vec2f(select(-h, h, (i & 1u) == 1u), select(-h, h, (i & 2u) == 2u));
    sum += saturate(oceanFoamSample(foamMap, foamSampler, primary.patchSize, p + o)
      + scene.detail.w * oceanFoamSample(foamMap, foamSampler, detail.patchSize, realisticOceanDetailPosition(scene, p + o)));
  }
  return 0.25 * sum * 0.6;
}

@fragment
fn fs_main(in: VertexOut) -> @location(0) vec4f {
  let toEye = scene.cameraPosition - in.world;
  let distance = length(toEye);
  let view = toEye / distance;
  // Rest-position metres covered by this pixel.
  let footprint = max(length(dpdx(in.rest)), length(dpdy(in.rest)));

  let surface = realisticOceanNormal(field, fieldSampler, primary, detail, scene, in.rest, footprint);
  let foam = foamAt(in.rest, footprint);

  var material = shading;
  material.roughness = surface.roughness;
  let sunDirection = normalize(sky.sunDirection);
  let reflected = skyAtmosphereLuminance(sky, skyView, skySampler, oceanShadingReflect(surface.normal, view));
  let light = OceanShadingLight(sunDirection, in.sunLight, reflected, in.ambient);
  let water = oceanShadingWater(material, light, surface.normal, view, in.world.y);
  // Foam scatters light through its depth, so a whitecap on a slope facing away from a low sun is
  // still lit (wrapped: half the sunlight at grazing); ocean-shading lights it as a flat surface.
  let wrap = saturate(0.5 + 0.5 * dot(surface.normal, sunDirection));
  let foamLit = material.foamColor * (in.ambient + in.sunLight * (wrap / 3.141592653589793));
  var color = mix(water, foamLit, foam);

  // Haze: far water fades into the sky just above the horizon in the same direction.
  let horizon = normalize(vec3f(-view.x, 0.002, -view.z));
  let haze = 1.0 - exp2(-distance / scene.hazeDistance);
  color = mix(color, skyAtmosphereLuminance(sky, skyView, skySampler, horizon), haze);

  // The glitter is not clamped (up to 26 650 times the sunlight): keep it inside rgba16float.
  return vec4f(min(color * in.exposure, vec3f(60000.0)), 1.0);
}
