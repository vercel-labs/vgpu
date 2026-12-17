import { stochasticDensityKeep } from "../stochastic-density-lod.wgsl";
import { pcgHash3d, pcgHashToUnit } from "../../pcg-hash/pcg-hash.wgsl";

struct View { aspect: f32, retreat: f32, enabled: f32, columns: f32, near: f32, far: f32 }
@group(0) @binding(0) var<uniform> view: View;
struct Vertex { @builtin(position) clip: vec4f, @location(0) color: vec4f }

// A stationary observer looks across the rows as the selection camera retreats.
// Use a different hash stream for placement so surviving stalks don't line up.
@vertex fn vs_main(@builtin(vertex_index) i: u32, @location(0) plant: f32) -> Vertex {
  let id = u32(plant);
  let row = floor(plant / view.columns);
  let d = 4.0 + row * 0.25 + view.retreat;
  let weight = select(1.0, stochasticDensityKeep(id, d, view.near, view.far), view.enabled > 0.0);
  let bits = pcgHash3d(vec3u(id, 71u, 39u));
  let r = vec3f(pcgHashToUnit(bits.x), pcgHashToUnit(bits.y), pcgHashToUnit(bits.z));
  let depth = (row + r.y) / 96.0;
  let x = 2.0 * (plant % view.columns + r.x) / view.columns - 1.0;
  let wave = sin(5.0 * x + 6.0 * depth) + 0.45 * sin(11.0 * x - 8.0 * depth);
  let root = vec2f(x * (1.5 - 0.45 * depth), -1.15 + 2.16 * depth + 0.065 * wave);
  let scale = (1.0 - 0.65 * depth) * (0.66 + 0.62 * r.z);
  let lean = 0.034 * wave + 0.042 * (r.y - 0.5);
  // A tapered stem and a two-tone, diamond-shaped grain head.
  let shape = array(vec2f(-0.003,0), vec2f(0.003,0), vec2f(0,0.19),
                    vec2f(0,0.145), vec2f(-0.015,0.19), vec2f(0,0.25),
                    vec2f(0,0.145), vec2f(0.015,0.19), vec2f(0,0.25));
  let p = shape[i];
  let offset = vec2f((p.x + lean * p.y * 4.0) / view.aspect, p.y) * scale;
  let sun = smoothstep(-0.8, 1.1, wave + r.x - 0.5);
  let wheat = mix(vec3f(0.77,0.32,0.11), vec3f(1.0,0.9,0.46), sun);
  let stem = mix(vec3f(0.036,0.16,0.17), vec3f(0.53,0.61,0.29), p.y * 5.0);
  let grain = wheat * select(0.74, 1.0, i < 6u) * (0.7 + 0.4 * r.z);
  return Vertex(vec4f(root + offset, 0.5, 1.0), vec4f(select(grain, stem, i < 3u), weight));
}

@fragment fn fs_main(v: Vertex) -> @location(0) vec4f { return v.color; }
