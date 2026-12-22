// Dawn compatibility supports MSAA on RGBA8 but not RGBA16F. Compress only RGB
// before resolve, keeping alpha linear for the foreground focus distance.
export fn encodeRadiance(c: vec3f) -> vec3f {
  return sqrt(c / (1.0 + c));
}

export fn decodeRadiance(encoded: vec3f) -> vec3f {
  let c = encoded * encoded;
  return c / max(1.0 - c, vec3f(1.0 / 255.0));
}
