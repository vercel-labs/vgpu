// Water of the realistic-ocean example: one static disc of rings around the camera, displaced by
// the swell and wave cascades of fft-ocean and shaded per pixel with all three cascades by
// ocean-shading, plus a subsurface glow through backlit crests, ocean-foam's whitecaps worn into
// lace, bubbles under the foam, the sky's (and its clouds') reflection and a haze to the horizon.
//
// Draw 6 * RINGS * SEGMENTS vertices, no vertex buffers, cull "none", reversed-z depth
// ("greater", cleared to 0). Ring i has radius RING_SCALE * (RING_GROWTH^i - 1): 0 at the centre,
// cells about as long as they are wide (2 % of their distance), 50 km at the last ring, where the
// sea is less than a tenth of a pixel below the horizon at a camera height of 4 m.
import { RealisticOceanScene, realisticOceanClouds, realisticOceanExposure, realisticOceanGlow, realisticOceanSurface } from "../realistic-ocean.wgsl";
import { FftOceanCascades, fftOceanCascadesDisplacement, fftOceanCascadesFadeRange, fftOceanCascadesSample } from "../../fft-ocean/fft-ocean.wgsl";
import { OceanFoamLace, oceanFoamLace, oceanFoamSample } from "../../ocean-foam/ocean-foam.wgsl";
import { OceanShading, OceanShadingLight, oceanShadingFresnel, oceanShadingReflect, oceanShadingWater } from "../../ocean-shading/ocean-shading.wgsl";
import { SkyAtmosphere, skyAtmosphereAmbient, skyAtmosphereLuminance, skyAtmosphereSunLight } from "../../sky-atmosphere/sky-atmosphere.wgsl";

const RINGS: u32 = 384u;
const SEGMENTS: u32 = 512u;
const RING_GROWTH: f32 = 1.02;
const RING_SCALE: f32 = 25.0;
const TAU: f32 = 6.283185307179586;
const PI: f32 = 3.141592653589793;
// Length of a whitecap along the view, metres.
const WHITECAP: f32 = 6.0;

@group(0) @binding(0) var<uniform> scene: RealisticOceanScene;
@group(0) @binding(1) var<uniform> sea: FftOceanCascades;
@group(0) @binding(2) var field0: texture_2d<f32>;
@group(0) @binding(3) var field1: texture_2d<f32>;
@group(0) @binding(4) var field2: texture_2d<f32>;
@group(0) @binding(5) var fieldSampler: sampler;
@group(0) @binding(6) var foamMap: texture_2d<f32>;
@group(0) @binding(7) var foamSampler: sampler;
@group(0) @binding(8) var<uniform> shading: OceanShading;
@group(0) @binding(9) var<uniform> sky: SkyAtmosphere;
@group(0) @binding(10) var transmittance: texture_2d<f32>;
@group(0) @binding(11) var skyView: texture_2d<f32>;
@group(0) @binding(12) var skySampler: sampler;
@group(0) @binding(13) var<uniform> lace: OceanFoamLace;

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

  // A cascade is displaced while a mesh cell spans fewer than 2 of its texels, gone at 6: the mesh
  // would only sample it into moving moire beyond that.
  let cellMetres = (RING_GROWTH - 1.0) * (radius + RING_SCALE);
  var s = sea;
  s.weights = sea.weights * fftOceanCascadesFadeRange(sea, cellMetres, 2.0, 6.0);
  let displacement = fftOceanCascadesDisplacement(field0, field1, field2, fieldSampler, s, rest);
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

@fragment
fn fs_main(in: VertexOut) -> @location(0) vec4f {
  let toEye = scene.cameraPosition - in.world;
  let distance = length(toEye);
  let view = toEye / distance;
  // Rest-position metres covered by this pixel: the square root of its area, and its long axis.
  let ax = length(dpdx(in.rest));
  let ay = length(dpdy(in.rest));
  let footprint = sqrt(max(ax * ay, 1e-8));
  let long = max(ax, ay);

  let surface = realisticOceanSurface(field0, field1, field2, fieldSampler, sea, scene, in.rest, footprint, long);
  let n = surface.normal;
  let sunDirection = normalize(sky.sunDirection);

  // Foam density: the ocean-foam map (swell breaking and its trail) and this instant's compression
  // of all drawn cascades (the shorter waves cresting).
  let mapFoam = oceanFoamSample(foamMap, foamSampler, sea.patchSizes.x, in.rest);
  // The compression of the swell and waves only: the amplified ripples would fold everywhere.
  let crests = fftOceanCascadesSample(field0, field1, field2, fieldSampler, sea, vec3f(surface.weights.xy, 0.0), in.rest);
  let instant = saturate((0.9 - crests.foam) / 0.14);
  let density = saturate(max(mapFoam, instant));
  // The density is read at one point, but a grazing pixel spans `long` metres of sea and a whitecap
  // is only a few metres long: it covers at most WHITECAP / long of the pixel. Without this the far
  // crests turn into bright dashes along the horizon. The long axis is the flat sea's (across times
  // distance over eye height): a far crest's face tilted to the eye shortens the derivatives' one,
  // but the foam behind it is still squeezed into a pixel row.
  let flatLong = ax * distance / max(scene.cameraPosition.y, 1.0);
  let spread = min(1.0, WHITECAP / max(long, flatLong));
  let foam = oceanFoamLace(lace, density, in.rest, sqrt(footprint * long)) * spread * (1.0 - smoothstep(800.0, 3000.0, distance));

  var material = shading;
  material.roughness = surface.roughness;
  // Bubbles under and around the foam scatter light back: a paler blue-green halo.
  let halo = saturate(density * 1.6) * (1.0 - foam);
  material.scatterColor = shading.scatterColor + scene.bubbles.rgb * halo;

  let fresnel = oceanShadingFresnel(max(dot(n, view), 1e-4), shading.f0);
  let ns = surface.skyNormal;
  let r = oceanShadingReflect(ns, view);
  // The sky is reflected by the pixel's mean normal (`skyNormal`), and the waves it leaves out
  // scatter it: average the Fresnel-weighted sky over four facets tilted by their slope deviation, each weighted by how
  // much of it faces the eye (facets turned away are hidden). Without this the far water mirrors
  // the sky in smooth, glossy bands.
  let sigma = sqrt(surface.skyLost);
  var skySum = vec3f(0.0);
  var weightSum = 0.0;
  for (var i = 0; i < 4; i++) {
    let a = f32(i) * (0.5 * PI);
    let ni = normalize(ns - sigma * vec3f(cos(a), 0.0, sin(a)));
    let nv = dot(ni, view);
    let ri = oceanShadingReflect(ni, view);
    let ri2 = normalize(vec3f(ri.x, max(ri.y, 0.01), ri.z));
    // A floor, so a pixel whose facets all turn away (steep ripples at grazing) reflects the
    // horizon at grazing Fresnel instead of nothing.
    let wi = max(nv, 0.0) + 1e-3;
    skySum += wi * oceanShadingFresnel(max(nv, 1e-4), shading.f0) * skyAtmosphereLuminance(sky, skyView, skySampler, ri2);
    weightSum += wi;
  }
  let skyR = skySum / (max(weightSum, 1e-4) * fresnel);
  let blur = 0.03 + 4.0 * max(length(dpdx(r)), length(dpdy(r))) + 2.0 * sigma;
  let reflected = realisticOceanClouds(scene, r, blur, sunDirection, in.sunLight, in.ambient, skyR);
  let light = OceanShadingLight(sunDirection, in.sunLight, reflected, in.ambient);
  var water = oceanShadingWater(material, light, n, view, in.world.y);
  // The glow of crests near the camera; far crests have lost the detail that shapes it.
  let glowNear = 1.0 - smoothstep(150.0, 600.0, distance);
  water += (1.0 - fresnel) * glowNear * realisticOceanGlow(scene, n, view, sunDirection, in.sunLight, in.world.y, 0.9, crests.foam);

  // Foam scatters light through its depth, so a whitecap on a slope facing away from a low sun is
  // still lit (wrapped: half the sunlight at grazing); ocean-shading lights it as a flat surface.
  let wrap = saturate(0.5 + 0.5 * dot(n, sunDirection));
  let foamLit = shading.foamColor * (in.ambient * 1.2 + in.sunLight * (wrap / PI));
  var color = mix(water, foamLit, foam);

  // Haze: far water fades into the sky just above the horizon in the same direction.
  let horizon = normalize(vec3f(-view.x, 0.003, -view.z));
  let haze = 1.0 - exp2(-distance / scene.hazeDistance);
  color = mix(color, skyAtmosphereLuminance(sky, skyView, skySampler, horizon), haze);

  // The glitter is not clamped (up to 26 650 times the sunlight): keep it inside rgba16float.
  return vec4f(min(color * in.exposure, vec3f(60000.0)), 1.0);
}
