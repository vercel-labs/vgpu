export fn wettingHistoryStep(previous: vec2f, height: f32, rates: vec2f, deltaSeconds: f32) -> vec2f {
  return max(vec2f(height), previous - rates * deltaSeconds);
}

export fn wettingHistoryCoverage(marks: vec2f, elevation: f32, width: f32) -> vec2f {
  return smoothstep(vec2f(elevation - width), vec2f(elevation + width), marks);
}
