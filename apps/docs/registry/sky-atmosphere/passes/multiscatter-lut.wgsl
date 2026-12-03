// Entry shader of the multi-scattering pass (compute, writes the 32 x 32 rgba16float storage texture).
// Dispatch (32, 32, 1): one workgroup per texel, each of its 64 threads integrates one direction of
// an 8 x 8 grid on the sphere. Psi = L / (1 - F), the geometric series of scattering orders (paper,
// eq. 5 to 10). Psi is a property of the medium alone: it is integrated for a unit sun whatever
// `sky.sunIlluminance` holds, and the sky-view pass applies the illuminance once.
// Extracted from apps/docs/examples/atmosphere/multiscatter-lut.wgsl.
import {
  SKY_ATMOSPHERE_MULTI_SCATTER_SIZE, SKY_ATMOSPHERE_PI, SKY_ATMOSPHERE_PLANET_RADIUS_OFFSET,
  SkyAtmosphere, skyAtmosphereFromSubUv, skyAtmosphereIntegrate,
} from "../sky-atmosphere.wgsl";

@group(0) @binding(0) var<uniform> sky: SkyAtmosphere;
@group(0) @binding(1) var transmittance: texture_2d<f32>;
@group(0) @binding(2) var samp: sampler;
@group(0) @binding(3) var multiScatter: texture_storage_2d<rgba16float, write>;

const DIRECTIONS: u32 = 64u;
const SQRT_DIRECTIONS: f32 = 8.0;

var<workgroup> sharedLuminance: array<vec3f, 64>;
var<workgroup> sharedFraction: array<vec3f, 64>;

@compute @workgroup_size(1, 1, 64)
fn main(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_id) local: vec3u) {
  var p = sky;
  p.sunIlluminance = vec3f(1.0);
  let uv = vec2f(
    skyAtmosphereFromSubUv((f32(id.x) + 0.5) / SKY_ATMOSPHERE_MULTI_SCATTER_SIZE, SKY_ATMOSPHERE_MULTI_SCATTER_SIZE),
    skyAtmosphereFromSubUv((f32(id.y) + 0.5) / SKY_ATMOSPHERE_MULTI_SCATTER_SIZE, SKY_ATMOSPHERE_MULTI_SCATTER_SIZE),
  );
  let sunZenithCos = clamp(uv.x * 2.0 - 1.0, -1.0, 1.0);
  let viewHeight = p.groundRadius + saturate(uv.y + SKY_ATMOSPHERE_PLANET_RADIUS_OFFSET) * (p.atmosphereRadius - p.groundRadius);
  let sunDir = normalize(vec3f(0.0, sunZenithCos, -sqrt(saturate(1.0 - sunZenithCos * sunZenithCos))));
  let origin = vec3f(0.0, viewHeight, 0.0);

  let i = f32(local.z % 8u);
  let j = f32(local.z / 8u);
  let theta = 2.0 * SKY_ATMOSPHERE_PI * (i + 0.5) / SQRT_DIRECTIONS;
  let phi = acos(1.0 - 2.0 * (j + 0.5) / SQRT_DIRECTIONS);
  let dir = vec3f(cos(theta) * sin(phi), cos(phi), sin(theta) * sin(phi));

  // No multi-scatter input yet: the transmittance texture stands in for the unused argument.
  let result = skyAtmosphereIntegrate(p, origin, dir, sunDir, 20u, false, true, false, transmittance, transmittance, samp);
  // Sphere solid angle (4 pi) / 64 directions times the isotropic phase 1 / (4 pi): net 1 / 64.
  sharedLuminance[local.z] = result.luminance / f32(DIRECTIONS);
  sharedFraction[local.z] = result.scatteredFraction / f32(DIRECTIONS);
  workgroupBarrier();

  if (local.z != 0u) { return; }
  var luminance = vec3f(0.0);
  var fraction = vec3f(0.0);
  for (var k = 0u; k < DIRECTIONS; k++) {
    luminance += sharedLuminance[k];
    fraction += sharedFraction[k];
  }
  // L * (1 + F + F^2 + ...) = L / (1 - F).
  let series = 1.0 / max(vec3f(1e-4), 1.0 - fraction);
  textureStore(multiScatter, id.xy, vec4f(luminance * series, 1.0));
}
