// N includes both endpoints. Midpoints go to the brighter scalar level.
export fn steppedGradient(value: f32, levels: u32) -> f32 {
  let intervals = f32(levels-1u);
  return floor(saturate(value)*intervals+0.5)/intervals;
}
export fn steppedGradientRamp(low: vec3f, high: vec3f, value: f32, levels: u32) -> vec3f {
  return mix(low,high,steppedGradient(value,levels));
}
export fn steppedGradientBox(offset: vec2f, halfSize: vec2f, falloff: f32, levels: u32) -> f32 {
  let d = abs(offset)-halfSize;
  let outside = max(d.x,d.y);
  if (falloff==0.0) { return select(0.0,1.0,outside<=0.0); }
  return steppedGradient(1.0-outside/falloff,levels);
}
