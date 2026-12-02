// Entry shader of the sky-view pass (fullscreen effect into the 192 x 108 rgba16float target).
// The sky seen by the observer at `sky.observerHeight`, latitude folded at the horizon (v = 0.5),
// the sun in the +x, y plane of the table. rgb: luminance (single scattering with phases plus the
// multi-scatter term, 30 steps); alpha: mean transmittance along the ray.
// Extracted from apps/docs/examples/atmosphere/sky-view-lut.wgsl; the observer comes from the uniform
// instead of the example's Camera.
import { SkyAtmosphere, skyAtmosphereIntegrate, skyAtmosphereSkyViewParams } from "../sky-atmosphere.wgsl";

@group(0) @binding(0) var<uniform> sky: SkyAtmosphere;
@group(0) @binding(1) var transmittance: texture_2d<f32>;
@group(0) @binding(2) var multiScatter: texture_2d<f32>;
@group(0) @binding(3) var samp: sampler;

@fragment
fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let p = sky;
  let viewHeight = p.observerHeight;
  let params = skyAtmosphereSkyViewParams(p, viewHeight, uv);
  // The observer's up is +y, so the sun's zenith cosine is sunDirection.y.
  let sunZenithCos = p.sunDirection.y;
  let sunDir = normalize(vec3f(sqrt(saturate(1.0 - sunZenithCos * sunZenithCos)), sunZenithCos, 0.0));
  let viewZenithSin = sqrt(saturate(1.0 - params.viewZenithCos * params.viewZenithCos));
  let lightViewSin = sqrt(saturate(1.0 - params.lightViewCos * params.lightViewCos));
  let dir = vec3f(viewZenithSin * params.lightViewCos, params.viewZenithCos, viewZenithSin * lightViewSin);
  let origin = vec3f(0.0, viewHeight, 0.0);
  let result = skyAtmosphereIntegrate(p, origin, dir, sunDir, 30u, true, false, true, transmittance, multiScatter, samp);
  return vec4f(result.luminance, dot(result.transmittance, vec3f(1.0 / 3.0)));
}
