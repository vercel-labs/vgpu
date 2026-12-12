import { thicknessTranslucency, ThicknessTranslucencyParams } from "../thickness-translucency.wgsl";
@group(0) @binding(0) var<uniform> size: vec2f;

@fragment fn fs_main(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
  let uv = pixel.xy / size;
  let right = uv.x >= 0.5;
  let scale = min(size.x / 1.78, size.y);
  let local = (vec2f(fract(uv.x * 2.0), uv.y) - 0.5) * vec2f(size.x * 0.5, size.y) / scale;
  let p = mat2x2f(0.91, 0.4146, -0.4146, 0.91) * local;
  let y = 0.47 - p.y;
  let x = p.x - 0.054 * sin(y * 4.2);
  let envelope = pow(max(0.0, sin(3.14159 * saturate(y))), 0.82) * (0.29 - 0.12 * y);
  let w = envelope * (1.0 + 0.019 * sin(172.0*y + sign(x)));
  let edge = max(abs(x)-w, max(y-1.0, -y));
  let stem = abs(x) - max(0.0, 0.009 * (1.0-y));
  let ribs = y * 11.0 - abs(x) * (5.0 + 9.0*y) + 0.14*sin(24.0*y) + 0.21*sign(x);
  let vein = abs(fract(ribs)-0.5);
  let detail = sin(ribs * 51.0 + sin(171.0*x)) * sin(x * 246.0 + 6.0 * sin(y*43.0));
  let rough = fract(52.982 * fract(dot(pixel.xy, vec2f(0.06711, 0.00584))));
  let mask = (0.64 + 0.13*detail + 0.18*rough) * mix(0.32, 1.0, smoothstep(0.0, 0.06, vein)) * mix(0.13, 1.0, smoothstep(-0.002,0.004,stem));
  let normal = normalize(vec3f(2.1*x + 0.32*sign(x), 0.15*cos(6.28*ribs), 1.0));
  let light = normalize(vec3f(0.28, 0.23, -1));
  let tr = thicknessTranslucency(normal,light,vec3f(0,0,1),mask,ThicknessTranslucencyParams(0.12,4,2.7,0.015));
  let base = vec3f(0.035,0.115,0.037) * (0.43+0.53*normal.x+0.38*mask);
  let color = base + select(0.0,tr,right) * mix(vec3f(0.15,0.39,0.013), vec3f(0.95,0.76,0.04), saturate(y*y+0.35*normal.x));
  let bg = vec3f(0.007,0.017,0.012) * (1.8-length(local));
  let aa = 1.0/scale;
  let coverage = 1.0 - smoothstep(-aa,aa,min(edge,max(stem,y-0.8)));
  return vec4f(mix(bg,color,coverage),1);
}
