// Bake the land past the mountain once: five layers of noise are too dear to repeat for every look at the sun.
import { FAR, farLand } from "../ashfall.wgsl";
@group(0) @binding(0) var ridges: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let n = textureDimensions(ridges);
  if (any(id.xy >= n)) { return; }
  let p = ((vec2f(id.xy) + 0.5) / vec2f(n) - 0.5) * FAR;
  textureStore(ridges, id.xy, vec4f(farLand(p), 0.0, 0.0, 1.0));
}
