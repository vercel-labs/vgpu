import { wettingHistoryCoverage, wettingHistoryStep } from "../wetting-history.wgsl";
struct View { size: vec2f, time: f32 }
@group(0) @binding(0) var<uniform> view: View;

fn surface(x: f32, t: f32) -> f32 {
  return 0.38 * sin(4.2*x + 2.0*t) + 0.15 * sin(9.3*x - 3.1*t) + 0.06 * sin(22*x + 5.6*t);
}
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let uv = (p.xy - view.size * 0.5) * 1.78 / view.size.y;
  var marks = vec2f(-1);
  var level = 0.0;
  for (var i = 48; i >= 0; i--) {
    level = surface(uv.x, view.time - f32(i) / 24.0);
    marks = wettingHistoryStep(marks, level, vec2f(0.45,0.08), 1.0/24.0);
  }
  let width = 2.0 / view.size.y;
  let zones = wettingHistoryCoverage(marks, -uv.y, width);
  let base = mix(vec3f(0.94,0.83,0.63),vec3f(0.73,0.36,0.19),zones.y);
  let film = mix(base,vec3f(0.15,0.72,0.72),zones.x);
  let water = mix(vec3f(0.02,0.08,0.19),vec3f(0.06,0.39,0.51),saturate(1.0-uv.y));
  let color = mix(film, water, smoothstep(-width,width,level+uv.y));
  return vec4f(mix(vec3f(1),color,smoothstep(width,3.0*width,abs(level+uv.y))),1);
}
