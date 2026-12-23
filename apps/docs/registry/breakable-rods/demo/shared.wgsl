import { PcssOptions, pcssShadowRotated } from "../../pcss-shadows/pcss.wgsl";
export struct View {
  eye: vec3f, focal: f32,
  right: vec3f, aspect: f32,
  up: vec3f, fade: f32,
  forward: vec3f, pad: f32,
}
export const SUN = vec3f(-0.552, 0.600, 0.579);
// The sun's own picture: a square this wide around the tower, seen from this far.
export const SPAN = 6.4;
export const AWAY = 4.2;
export fn project(view: View, world: vec3f) -> vec4f {
  let d = world - view.eye;
  let depth = dot(d, view.forward);
  return vec4f(dot(d, view.right) * view.focal / view.aspect, dot(d, view.up) * view.focal, depth - 0.05, depth);
}
// xy across the sun's picture from -1 to 1, z metres from it.
export fn sunward(world: vec3f) -> vec3f {
  let side = normalize(cross(vec3f(0.0, 1.0, 0.0), SUN));
  let d = world - vec3f(0.35, 1.0, -0.35);
  return vec3f(dot(d, side) * 2.0 / SPAN, dot(d, cross(SUN, side)) * 2.0 / SPAN, AWAY - dot(d, SUN));
}
export fn sunlight(depths: texture_2d<f32>, nearest: sampler, world: vec3f, pixel: vec2f) -> f32 {
  let p = sunward(world);
  let turn = 6.2831853 * fract(52.9829189 * fract(dot(floor(pixel), vec2f(0.06711056, 0.00583715))));
  return pcssShadowRotated(depths, nearest, p.xy * vec2f(0.5, -0.5) + 0.5, p.z, PcssOptions(1.0, SPAN, 0.075, 0.012), vec2f(cos(turn), sin(turn)));
}
export fn wall(up: f32) -> vec3f { return mix(vec3f(0.60, 0.275, 0.150), vec3f(0.050, 0.120, 0.150), smoothstep(-0.13, 0.13, up)); }
export fn finish(view: View, color: vec3f, pixel: vec2f) -> vec4f {
  let c = 1.0 - exp(-1.25 * mix(wall(0.05), color, view.fade));
  let low = c * 12.92;
  let high = 1.055 * pow(max(c, vec3f(0.0)), vec3f(1.0 / 2.4)) - 0.055;
  let grain = fract(52.9829189 * fract(dot(floor(pixel), vec2f(0.06711056, 0.00583715)))) - 0.5;
  return vec4f(select(high, low, c < vec3f(0.0031308)) + grain / 255.0, 1.0);
}
