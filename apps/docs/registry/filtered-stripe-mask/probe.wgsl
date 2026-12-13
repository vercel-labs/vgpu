import { stripeMaskPoint, stripeMaskCoverage, stripeMaskFootprint } from "./filtered-stripe-mask.wgsl";
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let widths = array(0., .03125, .125, .8, 1., 1.25, 4.5, 63.25);
  let phase = (floor(p.x) - 64.) / 32. + floor(p.y) / 16.;
  let duty = f32(u32(p.x) % 9u) / 8.;
  let span = stripeMaskFootprint(phase);
  return vec4f(stripeMaskPoint(phase, duty), stripeMaskCoverage(phase, duty, widths[u32(p.y)]),
    span, stripeMaskCoverage(phase, .375, span));
}
