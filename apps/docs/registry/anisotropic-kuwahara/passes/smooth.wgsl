struct KuwaharaBlur { axis: vec2i }
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var<uniform> params: KuwaharaBlur;

@fragment fn fs_main(@builtin(position) position: vec4f) -> @location(0) vec4f {
  var sum = vec4f(0);
  for (var i = -6; i <= 6; i++) {
    let p = vec2i(position.xy) + i * params.axis;
    let w = exp(-f32(i * i) / 8.0);
    sum += vec4f(textureLoad(src, clamp(p, vec2i(0), vec2i(textureDimensions(src)) - 1), 0).rgb, 1) * w;
  }
  return sum / sum.w;
}
