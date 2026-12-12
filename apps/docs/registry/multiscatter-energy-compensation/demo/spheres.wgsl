// The picture of `multiscatter-energy-compensation`'s page and card, in linear radiance (the present pass
// encodes it): two rows of six spheres of the same polished-silver metal, roughness 0 to 1 from left to
// right, lit by split-sum-ibl from the studio environment of sh-irradiance's demo:
//   row 1: single scattering only, splitSumSpecular: the rough spheres lose up to 60% of their light
//   row 2: plus multiscatterCompensation: every sphere keeps its brightness
// E_avg comes from a 32-entry table computed on the CPU (`multiscatterAverageAlbedoTable`).
import { shEquirectUv } from "../../sh-irradiance/sh-irradiance.wgsl";
import { splitSumDfgUv, splitSumLevel, splitSumSpecular } from "../../split-sum-ibl/split-sum-ibl.wgsl";
import { multiscatterCompensation } from "../multiscatter-energy-compensation.wgsl";

struct Spheres {
  size: vec2f,
  levels: f32,
  _pad: f32,
  averageAlbedo: array<vec4f, 8>,
}

@group(0) @binding(0) var<uniform> spheres: Spheres;
@group(0) @binding(1) var prefiltered: texture_2d<f32>;
@group(0) @binding(2) var dfg: texture_2d<f32>;
@group(0) @binding(3) var linearSampler: sampler;
@group(0) @binding(4) var dfgSampler: sampler;

const COLUMNS: f32 = 6.0;
const ROWS: f32 = 2.0;
const SILVER: vec3f = vec3f(0.97, 0.96, 0.91);

fn tableValue(i: u32) -> f32 {
  return spheres.averageAlbedo[i / 4u][i % 4u];
}

// E_avg at a roughness: linear between the table's entries at (i + 0.5) / 32.
fn averageAlbedo(roughness: f32) -> f32 {
  let x = clamp(roughness * 32.0 - 0.5, 0.0, 31.0);
  let i = u32(floor(x));
  return mix(tableValue(i), tableValue(min(i + 1u, 31u)), fract(x));
}

fn shade(row: u32, roughness: f32, n: vec3f) -> vec3f {
  let v = vec3f(0.0, 0.0, 1.0);
  let nv = max(dot(n, v), 1e-4);
  let light = textureSampleLevel(prefiltered, linearSampler, shEquirectUv(reflect(-v, n)), splitSumLevel(roughness, u32(spheres.levels))).rgb;
  let ab = textureSampleLevel(dfg, dfgSampler, splitSumDfgUv(nv, roughness), 0.0).rg;
  var color = splitSumSpecular(light, ab, SILVER);
  if (row == 1u) {
    color += light * multiscatterCompensation(ab, averageAlbedo(roughness), SILVER);
  }
  return color;
}

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let uv = frag.xy / spheres.size;
  let aspect = spheres.size.x / spheres.size.y;
  let ray = normalize(vec3f((uv.x - 0.5) * 1.4 * aspect, (0.5 - uv.y) * 1.4, -1.0));
  var color = textureSampleLevel(prefiltered, linearSampler, shEquirectUv(ray), 2.0).rgb * 0.3;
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
      color = mix(color, shade(u32(index.y), index.x / (COLUMNS - 1.0), n), coverage);
    }
  }
  return vec4f(1.0 - exp(-color * 1.3), 1.0);
}
