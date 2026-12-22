// The picture of `split-sum-ibl`'s page and card, in linear radiance (the present pass encodes it): two
// rows of six spheres lit only by the studio environment, roughness 0 to 1 from left to right,
//   row 1: gold, splitSumSpecular with a coloured f0 and no diffuse
//   row 2: white plastic, splitSumSpecular with f0 = 0.04 over a diffuse lit by sh-irradiance
// seen by an orthographic camera looking along -z (V = +z), in front of the environment (level 1.5 of the prefiltered one, dimmed).
// Tone mapped with 1 - exp(-x).
import { ShL2, shEquirectUv, shIrradiance } from "../../sh-irradiance/sh-irradiance.wgsl";
import { splitSumDfgUv, splitSumLevel, splitSumSpecular } from "../split-sum-ibl.wgsl";

struct Spheres {
  size: vec2f,
  levels: f32,
  _pad: f32,
}

@group(0) @binding(0) var<uniform> spheres: Spheres;
@group(0) @binding(1) var prefiltered: texture_2d<f32>;
@group(0) @binding(2) var dfg: texture_2d<f32>;
@group(0) @binding(3) var linearSampler: sampler;
@group(0) @binding(4) var<storage, read> sh: ShL2;
@group(0) @binding(5) var dfgSampler: sampler;

const COLUMNS: f32 = 6.0;
const ROWS: f32 = 2.0;

fn shade(row: u32, roughness: f32, n: vec3f) -> vec3f {
  let v = vec3f(0.0, 0.0, 1.0);
  let nv = max(dot(n, v), 1e-4);
  let r = reflect(-v, n);
  let level = splitSumLevel(roughness, u32(spheres.levels));
  let light = textureSampleLevel(prefiltered, linearSampler, shEquirectUv(r), level).rgb;
  let ab = textureSampleLevel(dfg, dfgSampler, splitSumDfgUv(nv, roughness), 0.0).rg;
  if (row == 0u) {
    return splitSumSpecular(light, ab, vec3f(1.0, 0.766, 0.336));
  }
  let diffuse = vec3f(0.82, 0.8, 0.78) * max(shIrradiance(sh, n), vec3f(0.0)) / 3.141592653589793;
  return diffuse * (1.0 - (0.04 * ab.x + ab.y)) + splitSumSpecular(light, ab, vec3f(0.04));
}

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let uv = frag.xy / spheres.size;
  // The background: the environment seen along -z with a 70 degree wide view, dimmed.
  let aspect = spheres.size.x / spheres.size.y;
  let ray = normalize(vec3f((uv.x - 0.5) * 1.4 * aspect, (0.5 - uv.y) * 1.4, -1.0));
  var color = textureSampleLevel(prefiltered, linearSampler, shEquirectUv(ray), 1.5).rgb * 0.35;
  let cell = min(spheres.size.x / (COLUMNS + 0.5), spheres.size.y / (ROWS + 0.45));
  let origin = 0.5 * (spheres.size - cell * vec2f(COLUMNS, ROWS));
  let grid = (frag.xy - origin) / cell;
  if (all(grid >= vec2f(0.0)) && all(grid < vec2f(COLUMNS, ROWS))) {
    let index = floor(grid);
    let local = (fract(grid) - 0.5) * 2.0 / 0.88;
    let r2 = dot(local, local);
    let pixel = 2.0 / (0.88 * cell);
    let coverage = saturate((1.0 - sqrt(r2)) / pixel + 0.5);
    if (coverage > 0.0) {
      let p = local * min(1.0, inverseSqrt(max(r2, 1e-8)));
      let n = normalize(vec3f(p.x, -p.y, sqrt(max(1.0 - dot(p, p), 0.0))));
      let roughness = index.x / (COLUMNS - 1.0);
      color = mix(color, shade(u32(index.y), roughness, n), coverage);
    }
  }
  return vec4f(1.0 - exp(-color * 1.2), 1.0);
}
