import { cellularNoise2 } from "../cellular-noise.wgsl";
struct View { size: vec2f, time: f32 }
@group(0) @binding(0) var<uniform> view: View;

@fragment
fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let uv = (frag.xy - 0.5 * view.size) / view.size.y;
  let cell = cellularNoise2(uv * 6.5 + vec2f(view.time * 0.12, 0.0));
  let edge = cell.f2 - cell.f1;
  let tone = f32(cell.id >> 16u) / 65536.0;
  let jewel = mix(vec3f(0.002,0.012,0.06), vec3f(0.0,0.69,0.64), tone * tone);
  let face = select(jewel, vec3f(1.0,0.29,0.08), tone > 0.925);
  let contour = 0.8 + 0.2 * cos(54.0 * edge);
  let rim = vec3f(1.0,0.85,0.52) * exp(-100.0 * edge);
  return vec4f(face * contour * exp(-1.8 * cell.f1) + rim, 1.0);
}
