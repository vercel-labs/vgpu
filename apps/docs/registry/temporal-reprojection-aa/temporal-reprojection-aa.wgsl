// Karis 2014: Halton(2,3), centred in the pixel. The index is zero based.
export fn temporalReprojectionAaJitter(index: u32) -> vec2f {
  var n = index + 1u;
  var scale = 1.0 / 3.0;
  var y = 0.0;
  while (n > 0u) {
    y += scale * f32(n % 3u);
    scale /= 3.0;
    n /= 3u;
  }
  return vec2f(f32(reverseBits(index + 1u)) / 4294967296.0, y) - 0.5;
}

export fn temporalReprojectionAaYCoCg(rgb: vec3f) -> vec3f {
  let y = dot(rgb, vec3f(0.25, 0.5, 0.25));
  return vec3f(y, (rgb.r - rgb.b) * 0.5, rgb.g - y);
}

export fn temporalReprojectionAaRgb(ycc: vec3f) -> vec3f {
  let base = ycc.x - ycc.z;
  return vec3f(base + ycc.y, ycc.x + ycc.z, base - ycc.y);
}

export fn temporalReprojectionAaClampYCoCg(history: vec3f, lo: vec3f, hi: vec3f) -> vec3f {
  return temporalReprojectionAaRgb(clamp(temporalReprojectionAaYCoCg(history), lo, hi));
}
