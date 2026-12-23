// Flame, heat, smoke and nothing, from 0 to 1.
@group(0) @binding(0) var gas: texture_3d<f32>;
@group(0) @binding(1) var packed_: texture_storage_3d<rgba8unorm, write>;
@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id >= textureDimensions(packed_))) { return; }
  let g = textureLoad(gas, id, 0);
  textureStore(packed_, id, clamp(vec4f(sqrt(g.w * 2.5), g.x / 1500.0, g.y * 0.6, 0.0), vec4f(0.0), vec4f(1.0)));
}
