// The picture of `thin-film-iridescence`'s page and card, in linear radiance (the present pass encodes
// it), lit by the studio environment of sh-irradiance's demo through split-sum-ibl's prefiltered map:
//   row 1: polished metal under an oxide film of index 2.2, thickness 60 to 460 nm from left to right
//          (the colours of anodised titanium); base index roughly that of titanium
//   row 2: soap bubbles, a film of index 1.33 in air, thinner at the top (drained) and swirling with time,
//          mean thickness 250 to 750 nm from left to right; the background shows through
// Each sphere reflects the environment along R with the thin-film reflectance at nv as its Fresnel term.
// Tone mapped with 1 - exp(-x).
import { shEquirectUv } from "../../sh-irradiance/sh-irradiance.wgsl";
import { thinFilmFresnel } from "../thin-film-iridescence.wgsl";

struct Spheres {
  size: vec2f,
  time: f32,
  _pad: f32,
}

@group(0) @binding(0) var<uniform> spheres: Spheres;
@group(0) @binding(1) var prefiltered: texture_2d<f32>;
@group(0) @binding(2) var linearSampler: sampler;

const COLUMNS: f32 = 6.0;
const ROWS: f32 = 2.0;

fn environment(d: vec3f, level: f32) -> vec3f {
  return textureSampleLevel(prefiltered, linearSampler, shEquirectUv(d), level).rgb;
}

fn shade(row: u32, column: f32, n: vec3f, behind: vec3f) -> vec3f {
  let v = vec3f(0.0, 0.0, 1.0);
  let nv = max(dot(n, v), 1e-3);
  let light = environment(reflect(-v, n), 0.4);
  if (row == 0u) {
    let thickness = mix(60.0, 460.0, column / (COLUMNS - 1.0));
    let film = thinFilmFresnel(nv, thickness, 2.2, vec3f(2.74, 2.54, 2.16), vec3f(3.8, 3.43, 2.93));
    return light * film;
  }
  let swirl = sin(6.0 * n.x + 3.0 * n.y + spheres.time * 0.7) * cos(5.0 * n.y - 2.0 * n.x - spheres.time * 0.5);
  let mean = mix(250.0, 750.0, column / (COLUMNS - 1.0));
  let thickness = max(mean * (0.55 + 0.45 * (1.0 - n.y)) + 90.0 * swirl, 0.0);
  let film = thinFilmFresnel(nv, thickness, 1.33, vec3f(1.0), vec3f(0.0));
  return light * film * 1.6 + behind * (1.0 - film);
}

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let uv = frag.xy / spheres.size;
  let aspect = spheres.size.x / spheres.size.y;
  let ray = normalize(vec3f((uv.x - 0.5) * 1.4 * aspect, (0.5 - uv.y) * 1.4, -1.0));
  let background = environment(ray, 2.0) * 0.3;
  var color = background;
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
      color = mix(color, shade(u32(index.y), index.x, n, background), coverage);
    }
  }
  return vec4f(1.0 - exp(-color * 1.3), 1.0);
}
