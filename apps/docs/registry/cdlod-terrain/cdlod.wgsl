// Use an even cell count. Measure distance at the original sample, then fetch
// the height again at the returned grid position so collapsed vertices agree.
export fn cdlodMorph(grid: vec2u, eyeDistance: f32, band: vec2f) -> vec2f {
  if (band.y <= band.x) { return vec2f(grid); }
  let t = saturate((eyeDistance - band.x) / (band.y - band.x));
  return vec2f(grid) - vec2f(grid & vec2u(1u)) * t;
}
