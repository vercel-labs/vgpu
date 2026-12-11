// A photo studio baked once into an equirectangular map: sky, a hard dark
// horizon, a grey floor and softbox strips. Baking it lets the downsample
// chain pre-blur it for rough and grazing reflections.
struct Params {
  horizon: f32,
  horizonDark: f32,
  floorLevel: f32,
  strip: f32,
  stripWidth: f32,
  accentStrip: f32,
  sky: vec3f,
  accent: vec3f,
}
@group(0) @binding(0) var<uniform> params: Params;

const PI = 3.14159265;
const TAU = 6.2831853;

fn equirectDir(uv: vec2f) -> vec3f {
  let phi = (uv.x - 0.5) * TAU;
  let theta = uv.y * PI;
  return vec3f(sin(theta) * sin(phi), cos(theta), -sin(theta) * cos(phi));
}

fn studio(r: vec3f) -> vec3f {
  let y = r.y;
  let az = atan2(r.x, r.z);
  let w = params.stripWidth;
  let sky = mix(params.sky, vec3f(0.98, 0.99, 1.0), smoothstep(params.horizon, params.horizon + 0.55, y));
  let ground = mix(vec3f(0.02, 0.02, 0.025), vec3f(params.floorLevel), smoothstep(params.horizon - 0.1, -0.8, y));
  var col = mix(ground, sky, smoothstep(params.horizon - 0.065, params.horizon - 0.02, y));
  col *= 1.0 - params.horizonDark * exp(-pow((y - params.horizon - 0.01) / 0.05, 2.0));
  col += vec3f(params.strip) * exp(-pow((az - 0.9) / w, 2.0)) * smoothstep(-0.2, 0.3, y);
  col += params.accent * params.accentStrip * exp(-pow((az + 1.7) / (w * 1.6), 2.0));
  col += vec3f(params.strip * 0.55) * exp(-pow((y - 0.55) / (w * 0.6), 2.0));
  col *= 1.0 - 0.35 * exp(-pow((az - 2.6) / 0.5, 2.0));
  return col;
}

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  return vec4f(studio(equirectDir(uv)), 1.0);
}
