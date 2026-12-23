// Half-size copy of the plume for the lighting.
import { ashGlow, ASH_EXTINCTION } from "../ashfall.wgsl";
@group(0) @binding(0) var gas: texture_3d<f32>;
@group(0) @binding(1) var medium: texture_storage_3d<rgba16float, write>;
@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id >= textureDimensions(medium))) { return; }
  var sum = vec4f(0.0);
  for (var k = 0u; k < 8u; k++) {
    let cell = textureLoad(gas, 2u * id + vec3u(k & 1u, (k >> 1u) & 1u, k >> 2u), 0);
    sum += vec4f(ashGlow(cell.x, cell.y), ASH_EXTINCTION * min(cell.y, 1.5));
  }
  textureStore(medium, id, sum * 0.125);
}
