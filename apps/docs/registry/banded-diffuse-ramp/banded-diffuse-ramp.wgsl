export struct BandedDiffuseBands {
  thresholds: vec3f,
  levels: vec4f,
}
export fn bandedDiffuseOffset(x: f32, offset: f32) -> f32 {
  return saturate(x + offset);
}
export fn bandedDiffuseSoftness(x: f32) -> f32 {
  return length(vec2f(dpdx(x), dpdy(x)));
}
export fn bandedDiffuseRamp(x: f32, row: vec4f) -> f32 {
  return row[min(3u, u32(4.0 * saturate(x)))];
}
export fn bandedDiffuse(x: f32, bands: BandedDiffuseBands, w: f32) -> f32 {
  let d = vec3f(saturate(x)) - bands.thresholds;
  var coverage = step(vec3f(0), d);
  if (w > 0.0) { coverage = saturate(d / w + 0.5); }
  return bands.levels.x + dot(coverage, bands.levels.yzw - bands.levels.xyz);
}
