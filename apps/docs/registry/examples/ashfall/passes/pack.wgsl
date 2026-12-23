// What the loop keeps of the eruption, squeezed into four numbers from 0 to 1.
import { ASH_FULL, SHADE_FALL } from "../ashfall.wgsl";
@group(0) @binding(0) var gas: texture_3d<f32>;
@group(0) @binding(1) var light: texture_3d<f32>;
@group(0) @binding(2) var samp: sampler;
@group(0) @binding(3) var packed_: texture_storage_3d<rgba8unorm, write>;
@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let n = textureDimensions(packed_);
  if (any(id >= n)) { return; }
  let uv = (vec3f(id) + 0.5) / vec3f(n);
  let g = textureSampleLevel(gas, samp, uv, 0.0);
  let l = textureSampleLevel(light, samp, uv, 0.0);
  // Ash, sunlight that gets through, sky that can be seen, heat of the rock.
  textureStore(packed_, id, vec4f(sqrt(clamp(g.y / ASH_FULL, 0.0, 1.0)), exp(-l.a / SHADE_FALL), clamp(l.g, 0.0, 1.0), clamp((g.x - 500.0) / 500.0, 0.0, 1.0)));
}
