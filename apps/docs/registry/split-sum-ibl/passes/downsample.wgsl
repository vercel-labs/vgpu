// One level of the source mip chain of `split-sum-ibl`: each texel of `destination` (level k) is the mean
// of the scale x scale texels of `base` (the resampled environment, one mip level) it covers, scale = 2^k.
// Every level reads the base directly, so no pass samples a single mip of a texture it also writes:
// compatibility-mode devices allow sampled views of whole textures only.
struct Downsample {
  scale: u32,
  _pad0: u32,
  _pad1: u32,
  _pad2: u32,
}

@group(0) @binding(0) var<uniform> downsample: Downsample;
@group(0) @binding(1) var base: texture_2d<f32>;
@group(0) @binding(2) var destination: texture_storage_2d<rgba16float, write>;

@compute @workgroup_size(8, 8)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(destination);
  if (any(id.xy >= size)) {
    return;
  }
  let s = downsample.scale;
  var sum = vec3f(0.0);
  for (var y = 0u; y < s; y++) {
    for (var x = 0u; x < s; x++) {
      sum += textureLoad(base, id.xy * s + vec2u(x, y), 0).rgb;
    }
  }
  textureStore(destination, id.xy, vec4f(sum / f32(s * s), 1.0));
}
