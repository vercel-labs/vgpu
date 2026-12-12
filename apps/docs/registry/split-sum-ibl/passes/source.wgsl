// The first pass of `split-sum-ibl`'s prefilter: resamples the caller's equirectangular environment into
// the item's base texture (one mip level; bilinear, wrapping in u), from which the next passes build the
// source mip chain for filtered importance sampling.
@group(0) @binding(0) var environment: texture_2d<f32>;
@group(0) @binding(1) var linearSampler: sampler;
@group(0) @binding(2) var destination: texture_storage_2d<rgba16float, write>;

@compute @workgroup_size(8, 8)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(destination);
  if (any(id.xy >= size)) {
    return;
  }
  let uv = (vec2f(id.xy) + 0.5) / vec2f(size);
  textureStore(destination, id.xy, vec4f(textureSampleLevel(environment, linearSampler, uv, 0.0).rgb, 1.0));
}
