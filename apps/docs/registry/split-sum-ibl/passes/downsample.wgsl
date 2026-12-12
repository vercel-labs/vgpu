// One level of the source mip chain of `split-sum-ibl`: each texel of `destination` (level k + 1) is the
// mean of the 2 x 2 texels of `source` (level k) it covers.
@group(0) @binding(0) var source: texture_2d<f32>;
@group(0) @binding(1) var destination: texture_storage_2d<rgba16float, write>;

@compute @workgroup_size(8, 8)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(destination);
  if (any(id.xy >= size)) {
    return;
  }
  let base = id.xy * 2u;
  let sum = textureLoad(source, base, 0) + textureLoad(source, base + vec2u(1u, 0u), 0)
    + textureLoad(source, base + vec2u(0u, 1u), 0) + textureLoad(source, base + vec2u(1u, 1u), 0);
  textureStore(destination, id.xy, vec4f(sum.rgb * 0.25, 1.0));
}
