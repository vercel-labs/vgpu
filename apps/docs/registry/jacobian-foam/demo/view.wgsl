// Entry shader of the demo: a packed jacobian-foam map (foam = r + g) shown as greyscale, top-down.
// Image x = world x, image rows (downwards) = world z; the view covers `tiles` repeats of the patch.
// Linear output: render to an rgba8unorm target so the PNG byte is 255 * value.
import { jacobianFoamSample } from "../jacobian-foam.wgsl";

struct JacobianFoamView {
  // Number of patch repeats across the view (1 = exactly one patch).
  tiles: f32,
  // Multiplier on the foam value before display (1 = as is).
  gain: f32,
  _pad: vec2f,
}

@group(0) @binding(0) var<uniform> view: JacobianFoamView;
@group(0) @binding(1) var map: texture_2d<f32>;
// Linear, repeat (the item's `sampler`).
@group(0) @binding(2) var mapSampler: sampler;

@fragment
fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  // patchSize 1: the rest position is expressed in patches, so uv * tiles is the map uv.
  let v = saturate(view.gain * jacobianFoamSample(map, mapSampler, 1.0, uv * view.tiles));
  return vec4f(v, v, v, 1.0);
}
