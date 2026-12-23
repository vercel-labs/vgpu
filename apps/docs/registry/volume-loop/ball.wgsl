// A soft ball, for the tests: centre and radius in volume widths, and a colour.
struct Ball { center: vec3f, radius: f32, colour: vec4f }
@group(0) @binding(0) var<uniform> ball: Ball;
@group(0) @binding(1) var volume: texture_storage_3d<rgba8unorm, write>;
@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let n = textureDimensions(volume);
  if (any(id >= n)) { return; }
  let d = length((vec3f(id) + 0.5) / vec3f(n) - ball.center) / ball.radius;
  textureStore(volume, id, ball.colour * exp(-d * d));
}
