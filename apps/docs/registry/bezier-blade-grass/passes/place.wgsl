import { pcgHash, pcgHashToUnit } from "../../pcg-hash/pcg-hash.wgsl";
import { perlinNoise2 } from "../../improved-perlin-noise/improved-perlin-noise.wgsl";

struct Field { size: f32, height: f32, side: u32 }
@group(0) @binding(0) var<uniform> field: Field;
@group(0) @binding(1) var<storage, read> ground: array<f32>;
// Three lanes per blade: root.xyz/height, tip.xyz/width.x, middle.y/width.z/hue/half-width.
@group(0) @binding(2) var<storage, read_write> blades: array<vec4f>;

@compute @workgroup_size(128)
fn place(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x * 3u;
  if (i >= arrayLength(&blades)) { return; }
  let seed = pcgHash(id.x);
  let uv = vec2f(pcgHashToUnit(seed), pcgHashToUnit(pcgHash(seed)));
  let p = (uv - 0.5) * field.size;
  let clump = perlinNoise2(p * 1.7, 42u);
  let xz = mix(p, round(p * 6.0) / 6.0, 0.25 + 0.22 * clump);
  let g = saturate(xz / field.size + 0.5) * f32(field.side - 1u);
  let cell = min(vec2u(g), vec2u(field.side - 2u));
  let f = g - vec2f(cell);
  let a = cell.y * field.side + cell.x;
  let b = a + field.side;
  let y = mix(mix(ground[a], ground[a+1u], f.x), mix(ground[b], ground[b+1u], f.x), f.y);
  let angle = pcgHashToUnit(pcgHash(seed + 1u)) * 6.2831853;
  let tint = pcgHashToUnit(pcgHash(seed + 2u));
  let h = field.height * (0.7 + 0.45 * tint + 0.44 * clump);
  blades[i] = vec4f(xz.x, y, xz.y, h);
  blades[i+1u] = vec4f(0, h, 0, cos(angle));
  blades[i+2u] = vec4f(h, sin(angle), saturate(tint + clump * 0.36), h * 0.027);
}
