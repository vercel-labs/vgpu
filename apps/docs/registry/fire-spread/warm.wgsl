// Gas that is hot on one side of a height, for the tests. x: kelvin above the air.
struct Warm { below: f32, above: f32, level: f32, pad: f32 }
@group(0) @binding(0) var<uniform> warm: Warm;
@group(0) @binding(1) var gas: texture_storage_3d<rgba16float, write>;
@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id >= textureDimensions(gas))) { return; }
  textureStore(gas, id, vec4f(select(warm.above, warm.below, f32(id.y) < warm.level), 0.0, 0.0, 0.0));
}
