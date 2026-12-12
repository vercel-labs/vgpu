// The picture of `ggx-microfacet-brdf`'s page and card, in linear radiance (the present pass encodes it):
// three rows of six spheres, roughness 0.1 to 1 from left to right, seen from the front with an
// orthographic camera and lit by three directional lights (a key light that circles with time, a cool
// rim light from behind, a weak fill). Each pixel is the BRDF of the item times nl times each light:
//   row 1: red plastic, Burley diffuse + GGX specular with f0 = 0.04
//   row 2: gold, GGX specular with a coloured f0, no diffuse
//   row 3: brushed metal, anisotropic GGX (tangents along the latitude lines, ay = ax / 6)
// plus a small constant ambient term on the diffuse, so the unlit side is not pure black. Tone mapped
// with 1 - exp(-x) so highlights saturate smoothly.
import {
  ggxAlphaFromRoughness,
  ggxAnisotropicDistribution,
  ggxAnisotropicVisibility,
  ggxBurleyDiffuse,
  ggxSchlickFresnelRgb,
  ggxSpecular,
} from "../ggx-microfacet-brdf.wgsl";

struct Spheres {
  size: vec2f,
  time: f32,
  _pad: f32,
}

@group(0) @binding(0) var<uniform> spheres: Spheres;

const COLUMNS: f32 = 6.0;
const ROWS: f32 = 3.0;

struct Light { direction: vec3f, color: vec3f }

fn lights(index: u32) -> Light {
  let angle = 2.35 + 0.35 * sin(spheres.time * 0.5);
  switch index {
    case 0u: { return Light(normalize(vec3f(cos(angle), 0.65, sin(angle) + 1.2)), vec3f(1.0, 0.96, 0.9) * 3.2); }
    case 1u: { return Light(normalize(vec3f(0.75, 0.35, -0.55)), vec3f(0.55, 0.7, 1.0) * 2.6); }
    default: { return Light(normalize(vec3f(0.5, -0.4, 0.75)), vec3f(1.0, 1.0, 1.0) * 0.18); }
  }
}

fn background(uv: vec2f) -> vec3f {
  let glow = exp(-6.0 * dot(uv - vec2f(0.5, 0.45), uv - vec2f(0.5, 0.45)));
  return mix(vec3f(0.004, 0.0045, 0.006), vec3f(0.018, 0.02, 0.026), glow);
}

fn shade(row: u32, roughness: f32, n: vec3f) -> vec3f {
  let v = vec3f(0.0, 0.0, 1.0);
  let alpha = ggxAlphaFromRoughness(roughness);
  // Tangent frame along the latitude lines, for the anisotropic row.
  let t = normalize(cross(vec3f(0.0, 1.0, 0.0), n) + vec3f(1e-6, 0.0, 0.0));
  let b = cross(n, t);
  let nv = max(dot(n, v), 1e-4);
  var color = vec3f(0.0);
  let albedo = vec3f(0.55, 0.045, 0.03);
  if (row == 0u) {
    color += albedo * 0.025;
  }
  for (var i = 0u; i < 3u; i++) {
    let light = lights(i);
    let l = light.direction;
    let nl = dot(n, l);
    if (nl <= 0.0) {
      continue;
    }
    let h = normalize(v + l);
    if (row == 0u) {
      let diffuse = albedo * ggxBurleyDiffuse(nv, nl, dot(l, h), roughness);
      color += (diffuse + ggxSpecular(n, v, l, alpha, vec3f(0.04))) * nl * light.color;
    } else if (row == 1u) {
      color += ggxSpecular(n, v, l, alpha, vec3f(1.0, 0.766, 0.336)) * nl * light.color;
    } else {
      let ax = max(alpha, 0.01);
      let a2 = vec2f(ax, max(ax / 6.0, 0.004));
      let toLocal = transpose(mat3x3f(t, b, n));
      let hl = toLocal * h;
      let vl = toLocal * v;
      let ll = toLocal * l;
      let specular = ggxAnisotropicDistribution(hl, a2) * ggxAnisotropicVisibility(vec3f(vl.xy, max(vl.z, 1e-4)), ll, a2)
        * ggxSchlickFresnelRgb(dot(v, h), vec3f(0.91, 0.92, 0.92));
      color += specular * nl * light.color;
    }
  }
  return color;
}

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let uv = frag.xy / spheres.size;
  // A grid of COLUMNS x ROWS cells centred in the picture, square cells.
  let cell = min(spheres.size.x / (COLUMNS + 0.6), spheres.size.y / (ROWS + 0.5));
  let origin = 0.5 * (spheres.size - cell * vec2f(COLUMNS, ROWS));
  let grid = (frag.xy - origin) / cell;
  var color = background(uv);
  if (all(grid >= vec2f(0.0)) && all(grid < vec2f(COLUMNS, ROWS))) {
    let index = floor(grid);
    let local = (fract(grid) - 0.5) * 2.0 / 0.84; // sphere radius 0.42 of a cell
    let r2 = dot(local, local);
    let pixel = 2.0 / (0.84 * cell);
    let coverage = saturate((1.0 - sqrt(r2)) / pixel + 0.5);
    if (coverage > 0.0) {
      let p = local * min(1.0, inverseSqrt(max(r2, 1e-8)));
      let n = normalize(vec3f(p.x, -p.y, sqrt(max(1.0 - dot(p, p), 0.0))));
      let roughness = mix(0.1, 1.0, index.x / (COLUMNS - 1.0));
      let lit = shade(u32(index.y), roughness, n);
      color = mix(color, lit, coverage);
    }
  }
  return vec4f(1.0 - exp(-color), 1.0);
}
