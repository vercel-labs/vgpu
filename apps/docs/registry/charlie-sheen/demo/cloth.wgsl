// The picture of `charlie-sheen`'s page and card, in linear radiance (the present pass encodes it): two
// rows of five cloth balls, sheen roughness alpha 0.15 to 1 from left to right, seen from the front and
// lit by a warm key light, a strong cool rim light from behind and a weak fill:
//   row 1: deep blue velvet: a dark base under a pale blue sheen
//   row 2: velvet, a deep base colour under a tinted sheen, the base dimmed by charlieSheenBaseScale
// Lambda and the albedo come from the item's table. Tone mapped with 1 - exp(-x).
import { charlieSheen, charlieSheenBaseScale, charlieSheenTableUv } from "../charlie-sheen.wgsl";

struct Cloth {
  size: vec2f,
  time: f32,
  _pad: f32,
}

@group(0) @binding(0) var<uniform> cloth: Cloth;
@group(0) @binding(1) var table: texture_2d<f32>;
@group(0) @binding(2) var tableSampler: sampler;

const COLUMNS: f32 = 5.0;
const ROWS: f32 = 2.0;

struct Light { direction: vec3f, color: vec3f }

fn lights(index: u32) -> Light {
  let swing = 0.35 * sin(cloth.time * 0.5);
  switch index {
    case 0u: { return Light(normalize(vec3f(0.7 + swing, 0.6, 0.8)), vec3f(1.0, 0.9, 0.8) * 1.6); }
    case 1u: { return Light(normalize(vec3f(-0.55, 0.45, -0.7)), vec3f(0.6, 0.75, 1.0) * 4.0); }
    default: { return Light(normalize(vec3f(-0.4, -0.3, 0.85)), vec3f(1.0) * 0.25); }
  }
}

fn lookup(cosTheta: f32, alpha: f32) -> vec2f {
  return textureSampleLevel(table, tableSampler, charlieSheenTableUv(cosTheta, alpha), 0.0).rg;
}

fn shade(row: u32, alpha: f32, n: vec3f) -> vec3f {
  let v = vec3f(0.0, 0.0, 1.0);
  // Kept above 0.05: at the silhouette the visibility grows without bound and the edge would sparkle.
  let nv = max(dot(n, v), 0.05);
  let view = lookup(nv, alpha);
  let base = select(vec3f(0.012, 0.03, 0.12), vec3f(0.22, 0.01, 0.05), row == 1u);
  let sheenColor = select(vec3f(0.35, 0.45, 0.7), vec3f(0.62, 0.3, 0.42), row == 1u);
  let baseScale = charlieSheenBaseScale(view.y, sheenColor);
  var color = base * 0.08 * baseScale;
  for (var i = 0u; i < 3u; i++) {
    let light = lights(i);
    let l = light.direction;
    let nl = dot(n, l);
    if (nl <= 0.0) {
      continue;
    }
    let h = normalize(v + l);
    let nlc = max(nl, 0.05);
    let sheen = charlieSheen(saturate(dot(n, h)), nv, nlc, alpha, view.x, lookup(nlc, alpha).x);
    color += (sheenColor * sheen + base / 3.141592653589793 * baseScale) * nl * light.color;
  }
  return color;
}

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let uv = frag.xy / cloth.size;
  let glow = exp(-5.0 * dot(uv - vec2f(0.5, 0.42), uv - vec2f(0.5, 0.42)));
  var color = mix(vec3f(0.004, 0.004, 0.006), vec3f(0.02, 0.022, 0.03), glow);
  let cell = min(cloth.size.x / (COLUMNS + 0.5), cloth.size.y / (ROWS + 0.45));
  let origin = 0.5 * (cloth.size - cell * vec2f(COLUMNS, ROWS));
  let grid = (frag.xy - origin) / cell;
  if (all(grid >= vec2f(0.0)) && all(grid < vec2f(COLUMNS, ROWS))) {
    let index = floor(grid);
    let local = (fract(grid) - 0.5) * 2.0 / 0.86;
    let r2 = dot(local, local);
    let pixel = 2.0 / (0.86 * cell);
    let coverage = saturate((1.0 - sqrt(r2)) / (1.5 * pixel) + 0.5);
    if (coverage > 0.0) {
      let p = local * min(1.0, inverseSqrt(max(r2, 1e-8)));
      let n = normalize(vec3f(p.x, -p.y, sqrt(max(1.0 - dot(p, p), 0.0))));
      let alpha = mix(0.15, 1.0, index.x / (COLUMNS - 1.0));
      color = mix(color, shade(u32(index.y), alpha, n), coverage);
    }
  }
  return vec4f(1.0 - exp(-color * 1.4), 1.0);
}
