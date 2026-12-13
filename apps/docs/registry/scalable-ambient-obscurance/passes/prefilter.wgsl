@group(0) @binding(0) var image: texture_2d<f32>;
@group(0) @binding(1) var<uniform> edge: f32;

// Explicit quad rather than derivatives so that every tap can reject depth edges.
@fragment fn fs_main(@builtin(position) pixel: vec4f) -> @location(0) vec2f {
  let p = vec2i(pixel.xy);
  let d = textureLoad(image, p, 0).y;
  if (d == 0.0) { return vec2f(1, 0); }
  var pair = vec2f(0.0);
  for (var i = 0; i < 4; i++) {
    let q = (p / 2) * 2 + vec2i(i % 2, i / 2);
    if (any(q >= vec2i(textureDimensions(image)))) { continue; }
    let sample = textureLoad(image, q, 0).rg;
    if (sample.y > 0.0) {
      pair += vec2f(sample.x, 1.0) * saturate(1.0 - abs(sample.y - d) / edge);
    }
  }
  return vec2f(pair.x / pair.y, d);
}
