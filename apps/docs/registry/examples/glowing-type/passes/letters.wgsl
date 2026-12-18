import { glyphBand, glyphCoverageStart, glyphCoverageStep, glyphCoverage } from "../../../quadratic-glyph-coverage/quadratic-glyph-coverage.wgsl";

struct LetterView { bounds: vec4f, centre: vec2f, size: vec2f, scale: f32, count: u32 }
@group(0) @binding(0) var<uniform> view: LetterView;
@group(0) @binding(1) var<storage,read> curves: array<vec2f>;
@group(0) @binding(2) var<storage,read> bands: array<u32>;

@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = (pos.xy-0.5*view.size)*vec2f(1.0,-1.0)/view.scale+view.centre;
  let margin = 0.5/view.scale;
  if (any(p < view.bounds.xy-margin) || any(p > view.bounds.zw+margin)) { return vec4f(0.0); }
  var sum = glyphCoverageStart();
  for (var axis = 0u; axis < 2u; axis++) {
    let h = glyphBand(p,view.bounds,view.count,axis);
    for (var i = 0u; i < bands[h+1u]; i++) {
      let j = 3u*bands[bands[h]+i];
      sum = glyphCoverageStep(sum,axis,p,vec2f(view.scale),curves[j],curves[j+1u],curves[j+2u]);
    }
  }
  return vec4f(glyphCoverage(sum));
}
