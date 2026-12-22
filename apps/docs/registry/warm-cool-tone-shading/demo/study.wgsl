import { WarmCoolToneParams, warmCoolTone } from "../warm-cool-tone-shading.wgsl";

struct View { size: vec2f, time: f32 }
@group(0) @binding(0) var<uniform> view: View;

// A straight length of tube with hemispherical caps, seen orthographically.
fn tube(p: vec2f, base: vec3f, light: vec3f, pixel: f32, paper: vec3f) -> vec3f {
  let radius = 0.164;
  let offset = p - vec2f(clamp(p.x, -0.32, 0.32), 0);
  let inset = radius - length(offset);
  if (inset <= 0.0) { return paper; }
  let xy = offset / radius;
  let normal = vec3f(xy, sqrt(saturate(1.0 - dot(xy, xy))));
  let params = WarmCoolToneParams(0.55, 0.3, 0.25, 0.5);
  let tone = warmCoolTone(dot(normal, light), base, params);
  let ink = vec3f(0.012, 0.009, 0.023);
  let fill = mix(ink, tone, smoothstep(0.005, 0.005 + pixel, inset));
  return mix(paper, fill, smoothstep(0.0, pixel, inset));
}

@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let pixel = 1.0 / min(view.size.x / 2.04, view.size.y);
  let q = (p.xy - view.size * 0.5) * pixel;
  let axis = vec2f(0.8, -0.6);
  let local = vec2f(dot(q, axis), dot(q, vec2f(-axis.y, axis.x)));
  let angle = 0.63 + 0.95 * sin(view.time * 0.65);
  let light = vec3f(cos(angle), -sin(angle), 0);
  let paper = vec3f(0.97, 0.955, 0.92);
  var color = tube(local + vec2f(0.34, 0.38), vec3f(0.18, 0.88, 0.74), light, pixel, paper);
  color = tube(local, vec3f(1, 0.26, 0.11), light, pixel, color);
  color = tube(local - vec2f(0.34, 0.38), vec3f(0.97, 0.87, 0.68), light, pixel, color);
  return vec4f(color, 1);
}
