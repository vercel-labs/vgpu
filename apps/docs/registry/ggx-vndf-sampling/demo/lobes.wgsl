// The picture of `ggx-vndf-sampling`'s page and card, in linear sRGB (the present pass encodes it):
// a grid of discs, each the hemisphere of light directions seen from above (x, y of L; the centre is
// straight up). Rows: the view 0, 45 and 75 degrees from the normal; columns: alpha 0.04 to 0.8. The
// colour is the density `ggxReflectionPdf` of each direction (divided by that of the mirror direction,
// to the power 0.3, through an Oklab ramp from oklab-color); the white dots are 256 directions drawn by `ggxSampleReflection` from a fixed
// low-discrepancy sequence that drifts with time. Where the colour is bright, the dots crowd. A cyan
// ring marks the mirror direction, where a perfectly smooth surface would reflect the view.
import { ggxReflectionPdf, ggxSampleReflection } from "../ggx-vndf-sampling.wgsl";
import { oklabMix } from "../../oklab-color/oklab-color.wgsl";

struct Lobes {
  size: vec2f,
  time: f32,
  _pad: f32,
}

@group(0) @binding(0) var<uniform> lobes: Lobes;

const COLUMNS: f32 = 5.0;
const ROWS: f32 = 3.0;
const SAMPLES: u32 = 256u;

fn ramp(x: f32) -> vec3f {
  // Linear sRGB stops mixed in Oklab: night blue, violet, coral, warm white.
  let t = saturate(x) * 3.0;
  let stops = array<vec3f, 4>(vec3f(0.004, 0.006, 0.03), vec3f(0.16, 0.03, 0.42), vec3f(0.95, 0.22, 0.12), vec3f(1.0, 0.92, 0.7));
  let i = min(u32(floor(t)), 2u);
  return oklabMix(stops[i], stops[i + 1u], t - f32(i));
}

fn viewOf(row: u32) -> vec3f {
  let angles = array<f32, 3>(0.0, 0.7853982, 1.3089969);
  let a = angles[row];
  return vec3f(-sin(a), 0.0, cos(a));
}

fn alphaOf(column: u32) -> f32 {
  let alphas = array<f32, 5>(0.04, 0.1, 0.2, 0.4, 0.8);
  return alphas[column];
}

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let background = vec3f(0.012, 0.013, 0.018);
  let cell = min(lobes.size.x / (COLUMNS + 0.5), lobes.size.y / (ROWS + 0.4));
  let origin = 0.5 * (lobes.size - cell * vec2f(COLUMNS, ROWS));
  let grid = (frag.xy - origin) / cell;
  if (any(grid < vec2f(0.0)) || any(grid >= vec2f(COLUMNS, ROWS))) {
    return vec4f(background, 1.0);
  }
  let index = vec2u(floor(grid));
  let radius = 0.44 * cell;
  let centre = origin + (vec2f(index) + 0.5) * cell;
  let p = (frag.xy - centre) / radius; // disc coordinates, y down on screen
  let d = length(p);
  let pixel = 1.0 / radius;
  let rim = 1.0 - smoothstep(0.0, 1.5 * pixel, abs(d - 1.0));
  if (d > 1.0) {
    return vec4f(mix(background, vec3f(0.22), rim), 1.0);
  }
  let view = viewOf(index.y);
  let alpha = vec2f(alphaOf(index.x));
  let light = vec3f(p.x, -p.y, sqrt(max(0.0, 1.0 - d * d)));
  let pdf = ggxReflectionPdf(view, light, alpha);
  // Normalised by the density of the mirror direction, the brightest of each disc.
  let peak = ggxReflectionPdf(view, reflect(-view, vec3f(0.0, 0.0, 1.0)), alpha);
  var color = ramp(pow(pdf / peak, 0.3));
  // The samples: R2 sequence (Roberts 2018), drifting with time.
  var dots = 0.0;
  for (var i = 0u; i < SAMPLES; i++) {
    let u = fract(vec2f(0.5) + f32(i) * vec2f(0.7548776662, 0.5698402910) + lobes.time * vec2f(0.013, 0.007));
    let l = ggxSampleReflection(view, alpha, min(u, vec2f(0.99999994)));
    if (l.z <= 0.0) {
      continue;
    }
    let q = vec2f(l.x, -l.y);
    let distance = length(p - q) / pixel;
    dots = max(dots, 1.0 - smoothstep(0.6, 1.6, distance));
  }
  color = mix(color, vec3f(1.0), 0.75 * dots);
  // A ring around the mirror direction reflect(-view, up): where a perfectly smooth surface reflects.
  let mirror = reflect(-view, vec3f(0.0, 0.0, 1.0));
  let ringDistance = abs(length(p - vec2f(mirror.x, -mirror.y)) - 0.06) / pixel;
  color = mix(color, vec3f(0.35, 0.95, 1.0), 0.9 * (1.0 - smoothstep(0.6, 1.4, ringDistance)));
  return vec4f(mix(color, vec3f(0.22), rim), 1.0);
}
