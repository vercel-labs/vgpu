// Finishing pass. Turns the rendered scene into the picture shown inside the
// prism: sky behind the scene, depth of field, bloom, tone mapping and grade.
// The glass itself is the hero's real prism, drawn over this afterwards.

struct Glass {
  // Rounding-circle centers of the triangle's three corners, in aspect-corrected
  // UV (x scaled by width / height), origin top-left.
  cornerA: vec2f,
  cornerB: vec2f,
  cornerC: vec2f,
  resolution: vec2f,
  // Corner radius and bevel width, in the same units as the corners.
  radius: f32,
  bevel: f32,
  night: f32,
  time: f32,
  // How far the bevel bends the scene, and how far the color channels split.
  refraction: f32,
  dispersion: f32,
  // Largest depth-of-field blur radius, in the same units as the corners.
  blur: f32,
  // How much of the blurred highlights is added back.
  bloom: f32,
  // How much color is taken out, 0 to 1, and how much of it vivid accents keep.
  tone: vec2f,
}

@group(0) @binding(0) var<uniform> glass: Glass;
@group(0) @binding(1) var scene: texture_2d<f32>;
@group(0) @binding(2) var sceneSampler: sampler;
// Sharpness written by the scene pass: 1 in focus, 0 fully blurred. Empty sky is 0.
@group(0) @binding(3) var focus: texture_2d<f32>;
// Blurred highlights from the bloom passes, at a quarter of the resolution.
@group(0) @binding(4) var glow: texture_2d<f32>;

fn hash2(p: vec2f) -> f32 {
  let q = fract(p * vec2f(0.1031, 0.1030));
  let r = q + dot(q, q.yx + 33.33);
  return fract((r.x + r.y) * r.x);
}

// Signed distance to a triangle (Inigo Quilez), negative inside.
fn sdTriangle(p: vec2f, a: vec2f, b: vec2f, c: vec2f) -> f32 {
  let e0 = b - a;
  let e1 = c - b;
  let e2 = a - c;
  let v0 = p - a;
  let v1 = p - b;
  let v2 = p - c;
  let pq0 = v0 - e0 * clamp(dot(v0, e0) / dot(e0, e0), 0.0, 1.0);
  let pq1 = v1 - e1 * clamp(dot(v1, e1) / dot(e1, e1), 0.0, 1.0);
  let pq2 = v2 - e2 * clamp(dot(v2, e2) / dot(e2, e2), 0.0, 1.0);
  let s = sign(e0.x * e2.y - e0.y * e2.x);
  let d0 = vec2f(dot(pq0, pq0), s * (v0.x * e0.y - v0.y * e0.x));
  let d1 = vec2f(dot(pq1, pq1), s * (v1.x * e1.y - v1.y * e1.x));
  let d2 = vec2f(dot(pq2, pq2), s * (v2.x * e2.y - v2.y * e2.x));
  let d = min(min(d0, d1), d2);
  return -sqrt(d.x) * sign(d.y);
}

fn glassDistance(p: vec2f) -> f32 {
  return sdTriangle(p, glass.cornerA, glass.cornerB, glass.cornerC) - glass.radius;
}

fn sky(p: vec2f, uv: vec2f) -> vec3f {
  let top = min(glass.cornerC.y, 1.0);
  let bottom = max(glass.cornerA.y, glass.cornerB.y) + glass.radius;
  let h = clamp((bottom - p.y) / max(bottom - top, 0.001), 0.0, 1.0);
  // Day: a warm glow along the horizon rising into deeper blue. The horizon
  // colors match the haze in scene.wgsl so the far hills dissolve into the sky.
  var day = mix(vec3f(1.15, 0.94, 0.78), vec3f(0.5, 0.69, 0.92), smoothstep(0.3, 0.58, h));
  day = mix(day, vec3f(0.13, 0.33, 0.72), smoothstep(0.55, 1.0, h));
  // Night: deep dusk blue, lighter toward the horizon. Dark enough that the warm
  // lights carry the scene, blue enough to read as a clear winter night.
  var night = mix(vec3f(0.085, 0.125, 0.235), vec3f(0.014, 0.022, 0.06), smoothstep(0.28, 0.95, h));
  let cell = floor(uv * glass.resolution / 22.0);
  let star = step(0.94, hash2(cell)) * smoothstep(0.25, 0.6, h);
  let within = fract(uv * glass.resolution / 22.0) - 0.5 - (vec2f(hash2(cell + 3.0), hash2(cell + 9.0)) - 0.5) * 0.6;
  let twinkle = 0.6 + 0.4 * sin(glass.time * (0.8 + hash2(cell + 5.0) * 2.0) + hash2(cell) * 40.0);
  night += star * twinkle * (1.0 - smoothstep(0.02, 0.1, length(within))) * vec3f(0.9, 0.95, 1.0);
  let blended = mix(day, night, glass.night);
  // The sky is never an accent: it goes fully grey with the scene.
  return mix(blended, vec3f(dot(blended, vec3f(0.2126, 0.7152, 0.0722))), glass.tone.x);
}

fn blurRadius(uv: vec2f) -> f32 {
  return (1.0 - textureSampleLevel(focus, sceneSampler, uv, 0.0).r) * glass.blur;
}

// Depth of field as a gather: a sample only contributes when its own blur
// reaches this pixel, so sharp foreground never smears into a soft background.
fn focusedScene(uv: vec2f) -> vec4f {
  let center = textureSampleLevel(scene, sceneSampler, uv, 0.0);
  let radius = blurRadius(uv);
  let pixel = 1.0 / glass.resolution.y;
  if (radius < pixel * 0.5) {
    return center;
  }
  let toUv = vec2f(glass.resolution.y / glass.resolution.x, 1.0);
  var sum = center;
  var weight = 1.0;
  for (var i = 0; i < 14; i++) {
    let angle = f32(i) * 2.399963;
    let reach = sqrt((f32(i) + 0.5) / 14.0) * radius;
    let tap = uv + vec2f(cos(angle), sin(angle)) * reach * toUv;
    let covers = clamp((blurRadius(tap) - reach) / pixel + 1.0, 0.0, 1.0);
    sum += textureSampleLevel(scene, sceneSampler, tap, 0.0) * covers;
    weight += covers;
  }
  return sum / weight;
}

// Scene over sky. The scene target holds premultiplied color.
fn interior(uv: vec2f, p: vec2f) -> vec3f {
  let texel = focusedScene(uv);
  return sky(p, uv) * (1.0 - texel.a) + texel.rgb;
}

// AgX base tone curve (Benjamin Wrensch's minimal fit), the same family Blender
// used for the reference renders: highlights roll off softly and saturated
// colors ease toward white instead of clipping. Output is display-encoded.
fn agxContrast(x: vec3f) -> vec3f {
  let x2 = x * x;
  let x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
}

fn tonemap(color: vec3f) -> vec3f {
  let inset = mat3x3f(
    0.842479062253094, 0.0423282422610123, 0.0423756549057051,
    0.0784335999999992, 0.878468636469772, 0.0784336,
    0.0792237451477643, 0.0791661274605434, 0.879142973793104,
  );
  let outset = mat3x3f(
    1.19687900512017, -0.0528968517574562, -0.0529716355144438,
    -0.0980208811401368, 1.15190312990417, -0.0980434501171241,
    -0.0990297440797205, -0.0989611768448433, 1.15107367264116,
  );
  let minEv = -12.47393;
  let maxEv = 4.026069;
  let encoded = (clamp(log2(max(inset * color, vec3f(1e-10))), vec3f(minEv), vec3f(maxEv)) - minEv) / (maxEv - minEv);
  let display = clamp(outset * agxContrast(encoded), vec3f(0.0), vec3f(1.0));
  // A touch more contrast, like Blender's "Medium High Contrast" look.
  return pow(display, vec3f(1.12));
}

// Film-style grade on the display image: cool shadows against warm highlights,
// a gentle S-curve, and slightly richer color.
fn grade(color: vec3f, night: f32) -> vec3f {
  let luma = dot(color, vec3f(0.2126, 0.7152, 0.0722));
  var graded = mix(vec3f(luma), color, mix(1.1, 1.16, night));
  let curve = graded * graded * (3.0 - 2.0 * graded);
  graded = mix(graded, curve, mix(0.32, 0.45, night));
  let shadows = mix(vec3f(0.9, 0.97, 1.08), vec3f(0.9, 0.97, 1.07), night);
  let highlights = mix(vec3f(1.03, 1.0, 0.965), vec3f(1.08, 0.99, 0.88), night);
  return clamp(graded * mix(shadows, highlights, smoothstep(0.12, 0.8, luma)), vec3f(0.0), vec3f(1.0));
}

@fragment
fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let aspect = glass.resolution.x / glass.resolution.y;
  let p = vec2f(uv.x * aspect, uv.y);
  let d = glassDistance(p);
  var color = interior(uv, p);
  let night = glass.night;
  color += textureSampleLevel(glow, sceneSampler, uv, 0.0).rgb * glass.bloom;
  color = grade(tonemap(color), night);
  // Black and white renditions. The scene pass has already recolored the
  // surfaces, so what is still vivid here is an accent or its glow, and can
  // keep its color against the grey of the sky, shadows and haze.
  let grey = dot(color, vec3f(0.2126, 0.7152, 0.0722));
  let peak = max(color.r, max(color.g, color.b));
  let low = min(color.r, min(color.g, color.b));
  let vivid = smoothstep(0.3, 0.55, (peak - low) / max(peak, 0.001)) * smoothstep(0.15, 0.4, peak);
  color = mix(color, vec3f(grey), glass.tone.x * (1.0 - vivid * glass.tone.y));
  // Vignette: the view falls off toward the glass edge and draws the eye inward.
  color *= 1.0 - mix(0.05, 0.34, night) * (1.0 - smoothstep(0.0, 0.3, -d));
  return vec4f(color, 1.0);
}
