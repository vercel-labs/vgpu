@group(0) @binding(0) var source: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> pyramid: array<f32>;
@compute @workgroup_size(8,8) fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(source);
  if (all(id.xy < size)) {
    pyramid[id.y * size.x + id.x] = textureLoad(source, vec2i(id.xy), 0).r;
  }
}
