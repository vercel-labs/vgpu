import { strandShiftTangent, strandSpecular, strandDiffuse } from "../strand-anisotropic-highlights.wgsl";

struct View { size: vec2f, time: f32 }
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var shifts: texture_2d<f32>;

@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let uv = (p.xy - 0.5 * view.size) / view.size.y;
  // Track fibres across the bend so their texture stays put as the light swings.
  let x = uv.x - 0.12 * sin(4.0 * uv.y + 0.5);
  let bundle = floor(2.6 * x + 0.5);
  let side = 2.0 * (2.6 * x - bundle);
  let fibre = textureLoad(shifts, vec2i(i32(floor(x * 270.0)) & 511, 0), 0).rgb;
  let slope = 0.48 * cos(4.0 * uv.y + 0.5);
  let down = normalize(vec3f(slope, 1, 0));
  let bend = 1.85 * uv.y + 0.24 * sin(5.0 * x) + 0.16 * side * side;
  let front = vec3f(0, 0, 1);
  let t = cos(bend) * down - sin(bend) * front;
  let n = sin(bend) * down + cos(bend) * front;
  let light = normalize(vec3f(-0.32, 0.48 * sin(view.time), 1));
  let h = normalize(light + front);
  let jitter = (fibre.r - 0.5) * 0.13;
  let tip = strandSpecular(strandShiftTangent(t, n, 0.23 + jitter), h, 110.0);
  let root = strandSpecular(strandShiftTangent(t, n, -0.28 + jitter), h, 44.0);
  let diffuse = strandDiffuse(t, light);
  let copper = vec3f(0.38, 0.12, 0.07) * diffuse;
  let sheen = vec3f(0.95, 0.91, 0.83) * tip + vec3f(1, 0.39, 0.15) * root * fibre.b;
  let relief = (1.0 - 0.88 * side * side) * (0.54 + 0.46 * fibre.g);
  return vec4f(vec3f(0.035, 0.012, 0.026) + relief * (copper + sheen), 1);
}
