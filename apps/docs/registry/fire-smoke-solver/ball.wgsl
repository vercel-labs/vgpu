// A ball of solid cells, for the tests and the demo. Centre and radius in cells.
struct Ball { center: vec3f, radius: f32 }
@group(0) @binding(0) var<uniform> ball: Ball;
@group(0) @binding(1) var solid: texture_storage_3d<rgba8unorm, write>;
@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id >= textureDimensions(solid))) { return; }
  textureStore(solid, id, vec4f(f32(length(vec3f(id) + 0.5 - ball.center) < ball.radius), 0.0, 0.0, 1.0));
}
