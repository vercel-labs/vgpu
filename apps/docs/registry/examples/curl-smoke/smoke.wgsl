import { pcgHash4d, pcgHashToUnit } from "../../pcg-hash/pcg-hash.wgsl";

export struct Step { dt: f32, time: f32, generation: u32, turbulence: f32 }

// A thin ring of hot gas, viewed edge-on. Most of the dust hugs the rim.
export fn smokeBirth(index: u32, generation: u32, age: f32) -> vec4f {
  let h = pcgHash4d(vec4u(index, generation, 75u, 201u));
  let a = 6.283185 * pcgHashToUnit(h.x);
  let radius = 0.24 + 0.035 * pcgHashToUnit(h.y) + 0.7 * pow(pcgHashToUnit(h.z), 80.0);
  return vec4f(-2.65 + 0.9 * age, vec2f(cos(a), sin(a)) * radius, age);
}
