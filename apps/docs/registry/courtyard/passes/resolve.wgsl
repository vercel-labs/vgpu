@group(0) @binding(0) var image: texture_2d<f32>;
@group(0) @binding(1) var linearClamp: sampler;
@group(0) @binding(2) var<uniform> resolution: vec2f;

@fragment fn fs_main(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
  // At 2x, the output centre is exactly between the four high resolution texels.
  return textureSampleLevel(image, linearClamp, pixel.xy / resolution, 0.0);
}
