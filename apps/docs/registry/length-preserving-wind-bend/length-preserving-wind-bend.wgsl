// Root-relative, Y up. Project the displaced point back onto its rest sphere.
export fn windBendMain(position: vec3f, wind: vec2f, bendScale: f32) -> vec3f {
  let h = max(position.y, 0.0) * bendScale;
  if (h == 0.0 || all(wind == vec2f(0))) { return position; }
  let response = h * (2.0 + h);
  let shifted = position + vec3f(wind.x, 0, wind.y) * response * response;
  return normalize(shifted) * length(position);
}

export fn windTriangleWave(cycles: f32) -> f32 {
  return 1.0 - abs(2.0 * fract(cycles) - 1.0);
}

export fn windSmoothCurve(x: f32) -> f32 {
  return x * x * (3.0 - 2.0 * x);
}

// Phases in cycles; amplitudes are peak distances, edge first and leaf second.
export fn windDetailFlutter(normal: vec3f, seconds: f32, phase: vec2f, amplitude: vec2f) -> vec3f {
  let edge = windSmoothCurve(windTriangleWave(seconds * 1.975 + phase.x))
           + windSmoothCurve(windTriangleWave(seconds * 0.793 + phase.x)) - 1.0;
  let leaf = windSmoothCurve(windTriangleWave(seconds * 0.375 + phase.y))
           + windSmoothCurve(windTriangleWave(seconds * 0.193 + phase.y)) - 1.0;
  return normal * (amplitude.x * edge) + vec3f(0, amplitude.y * leaf, 0);
}
