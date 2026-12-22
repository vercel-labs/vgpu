// The raw output of `jacobian-foam`: the foam map (foam = r + g) as grey, 0 black, `FOAM_WHITE` white,
// seen from above. The patch covers the shorter side of the output and repeats along the longer one (the map
// and its sampler repeat). Image x is world x, image rows (downwards) are world z.
import { jacobianFoamSample } from "../jacobian-foam.wgsl";

struct Settings {
  // Patches across the output: (width, height) / min(width, height).
  tiles: vec2f,
  // 1: the output is an `-srgb` format, which encodes on write, so the grey is decoded first.
  decode: f32,
  _pad: f32,
}

@group(0) @binding(0) var<uniform> settings: Settings;
@group(0) @binding(1) var map: texture_2d<f32>;
// Linear, repeat (the item's `sampler`).
@group(0) @binding(2) var mapSampler: sampler;

// The foam value drawn as white. On the default sea the lowest Jacobian is about 0.745, so with the
// item's defaults the foam peaks at (0.9 - 0.745) / 0.325 = 0.48 (see `meta.ts`); a fixed 0.5 puts the
// brightest foam at white without following the frame, so the picture does not pump.
const FOAM_WHITE: f32 = 0.5;

@fragment
fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  // patchSize 1: the rest position is expressed in patches, so uv * tiles is the map uv.
  var grey = saturate(jacobianFoamSample(map, mapSampler, 1.0, uv * settings.tiles) / FOAM_WHITE);
  if (settings.decode > 0.5) {
    grey = select(pow((grey + 0.055) / 1.055, 2.4), grey / 12.92, grey <= 0.04045);
  }
  return vec4f(vec3f(grey), 1.0);
}
