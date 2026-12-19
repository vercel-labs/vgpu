// Entry shader of the transmittance pass (fullscreen effect into the 256 x 64 rgba16float target).
// Texel (i, j) holds exp(-optical depth) from its (height, zenith cosine) to the top of the
// atmosphere, integrated with 40 midpoint steps. Extracted from
// apps/docs/registry/examples/atmosphere/transmittance-lut.wgsl.
import { SkyViewLut, skyViewLutMedium, skyViewLutRaySphere, skyViewLutTransmittanceParams } from "../sky-view-lut.wgsl";

@group(0) @binding(0) var<uniform> sky: SkyViewLut;

const STEPS: u32 = 40u;

@fragment
fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let p = sky;
  let params = skyViewLutTransmittanceParams(p, uv);
  let origin = vec3f(0.0, params.viewHeight, 0.0);
  let dir = vec3f(sqrt(max(0.0, 1.0 - params.viewZenithCos * params.viewZenithCos)), params.viewZenithCos, 0.0);
  let tTop = skyViewLutRaySphere(origin, dir, p.atmosphereRadius);
  if (tTop <= 0.0) { return vec4f(1.0); }
  let dt = tTop / f32(STEPS);
  var opticalDepth = vec3f(0.0);
  for (var i = 0u; i < STEPS; i++) {
    let position = origin + (f32(i) + 0.5) * dt * dir;
    opticalDepth += skyViewLutMedium(p, position).extinction * dt;
  }
  return vec4f(exp(-opticalDepth), 1.0);
}
