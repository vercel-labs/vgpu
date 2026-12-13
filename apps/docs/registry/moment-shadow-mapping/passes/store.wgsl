// Compatibility mode forbids binding different mip views of one image together.
// Copy the upper-left rectangle of the blur scratch into a single destination view.
@group(0) @binding(0) var scratch: texture_2d<f32>;
@group(0) @binding(1) var level: texture_storage_2d<rgba32float, write>;

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(level))) { return; }
  textureStore(level, id.xy, textureLoad(scratch, id.xy, 0));
}
