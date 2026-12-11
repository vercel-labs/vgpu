// The burst's silhouette, drawn once into a square texture. Everything after
// this pass only reads coverage from the red channel, so any white-on-black
// shape (a logo, a glyph, an uploaded mask) can take its place.

const SPIKES = 8.0;
const LONG = 0.42;
const SHORT = 0.27;
const BASE = 0.075;
const CORE = 0.11;
const TAU = 6.2831853;

// Signed distance to one spike: an isosceles triangle with its base centred on
// the origin and its tip `len` out along +x.
fn spike(p: vec2f, len: f32) -> f32 {
  let side = normalize(vec2f(BASE, len));
  let edge = (abs(p.y) - BASE * (1.0 - p.x / len)) * side.y;
  return max(-p.x, edge);
}

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let p = uv - 0.5;
  var d = length(p) - CORE;
  // Long and short spikes alternate around the core.
  for (var i = 0.0; i < SPIKES * 2.0; i += 1.0) {
    let a = (i + 0.5) / (SPIKES * 2.0) * TAU;
    let local = vec2f(cos(a) * p.x + sin(a) * p.y, -sin(a) * p.x + cos(a) * p.y);
    let len = select(SHORT, LONG, i % 2.0 < 0.5);
    d = min(d, spike(local, len));
  }
  // One texel of the 1024² mask on either side of the outline.
  let pixel = 1.0 / 1024.0;
  let coverage = 1.0 - smoothstep(-pixel, pixel, d);
  return vec4f(coverage, coverage, coverage, 1.0);
}
