// A plaster floor that runs into the wall behind it.
import { View, SUN, sunlight, wall, finish } from "./shared.wgsl";
import { simplexNoise2 } from "../../simplex-noise/simplex-noise.wgsl";
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var depths: texture_2d<f32>;
@group(0) @binding(2) var nearest: sampler;
struct Vertex { @builtin(position) clip: vec4f, @location(0) at: vec2f }
@vertex fn vs_main(@builtin(vertex_index) i: u32) -> Vertex {
  let at = vec2f(f32(i & 1u), f32(i >> 1u)) * 4.0 - 1.0;
  return Vertex(vec4f(at, 0.0, 1.0), at);
}
@fragment fn fs_main(in: Vertex) -> @location(0) vec4f {
  let d = normalize(view.forward + view.right * in.at.x * view.aspect / view.focal + view.up * in.at.y / view.focal);
  let back = wall(d.y);
  if (d.y > -0.001) { return finish(view, back, in.clip.xy); }
  let t = -view.eye.y / d.y;
  let p = view.eye + d * t;
  let far = smoothstep(5.0, 17.0, length(p.xz));
  let mottle = simplexNoise2(p.xz * 1.3, 11u) + 0.5 * simplexNoise2(p.xz * 5.1, 12u) + 0.25 * simplexNoise2(p.xz * 21.0, 13u);
  let albedo = vec3f(0.315, 0.150, 0.088) * (1.0 + 0.045 * mottle);
  let c = albedo * (SUN.y * sunlight(depths, nearest, p, in.clip.xy) * vec3f(3.1, 2.55, 1.95) + vec3f(0.20, 0.27, 0.40));
  return finish(view, mix(c, back, far), in.clip.xy);
}
