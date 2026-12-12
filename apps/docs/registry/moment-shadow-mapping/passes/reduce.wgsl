@group(0) @binding(0) var image: texture_2d<f32>;
@group(0) @binding(1) var reduced: texture_storage_2d<rgba32float, write>;

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(image) / 2u)) { return; }
  let p = 2u * id.xy;
  let top = textureLoad(image, p, 0) + textureLoad(image, p + vec2u(1, 0), 0);
  let bottom = textureLoad(image, p + vec2u(0, 1), 0) + textureLoad(image, p + vec2u(1, 1), 0);
  textureStore(reduced, id.xy, (top + bottom) * 0.25);
}
