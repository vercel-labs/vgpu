// Half the size: each pixel is the mean of four.
@group(0) @binding(0) var large: texture_2d<f32>;
@fragment fn fs_main(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let p = 2u * vec2u(at.xy);
  var sum = vec3f(0.0);
  for (var i = 0u; i < 4u; i++) {
    let c = textureLoad(large, p + vec2u(i & 1u, i >> 1u), 0).rgb;
    // Light adds up, screen values do not.
    sum += select(c / 12.92, pow((c + 0.055) / 1.055, vec3f(2.4)), c > vec3f(0.04045)) / 4.0;
  }
  return vec4f(select(12.92 * sum, 1.055 * pow(sum, vec3f(1.0 / 2.4)) - 0.055, sum > vec3f(0.0031308)), 1.0);
}
