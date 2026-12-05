// Entry shader of the one jacobian-foam pass (fullscreen effect over the size x size rg16float map).
// For each texel: Jacobian of the displacement at the texel's rest position, coverage of this
// instant, fade of the previous map, max of the two, packed into (r, g).
import { jacobianFoamCoverage, jacobianFoamFade, jacobianFoamJacobian, jacobianFoamPack, jacobianFoamUnpack } from "../jacobian-foam.wgsl";

struct JacobianFoamAccumulate {
  // Multiplier of the displacement texture to metres; only x and z are used (fft-ocean: -choppy, height, -choppy).
  scale: vec3f,
  // Side of the repeating patch, in metres.
  patchSize: f32,
  // Jacobian below which foam starts.
  threshold: f32,
  // Width of the ramp from 0 to full coverage, in Jacobian units; > 0.
  softness: f32,
  // Seconds for the foam to fall to 1/e; > 0.
  lifetime: f32,
  // Seconds since the previous pass; >= 0.
  deltaSeconds: f32,
  // Non-zero: the previous map is treated as 0 (first pass after reset()).
  discardPrevious: u32,
}

@group(0) @binding(0) var<uniform> params: JacobianFoamAccumulate;
// rgb = unscaled displacement of the patch; square; filterable.
@group(0) @binding(1) var displacement: texture_2d<f32>;
// Linear, repeat in both directions.
@group(0) @binding(2) var displacementSampler: sampler;
// The map written by the previous pass (same size as the target), read with textureLoad.
@group(0) @binding(3) var previous: texture_2d<f32>;

@fragment
fn fs_main(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let size = f32(textureDimensions(previous).x);
  // Texel (i, j) centre: position.xy = (i + 0.5, j + 0.5), rest position in metres.
  let p = position.xy * params.patchSize / size;
  let texelMetres = params.patchSize / f32(textureDimensions(displacement).x);
  let jacobian = jacobianFoamJacobian(displacement, displacementSampler, params.scale, params.patchSize, texelMetres, p);
  let coverage = jacobianFoamCoverage(jacobian, params.threshold, params.softness);
  var before = 0.0;
  if (params.discardPrevious == 0u) {
    before = jacobianFoamUnpack(textureLoad(previous, vec2i(position.xy), 0).rg);
  }
  let foam = jacobianFoamFade(before, coverage, params.deltaSeconds, params.lifetime);
  return vec4f(jacobianFoamPack(foam), 0.0, 1.0);
}
