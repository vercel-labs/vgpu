// Opaque scene pass. One merged mesh, written by scripts/snow-globe/build-scene.py.
// Lighting is baked in Cycles per vertex, once for day and once for night; this
// shader multiplies it by the surface color and adds only what depends on the
// view or on time: glitter, gloss, emissive glow and twinkle.

import { sharpness } from "./focus.wgsl";

struct Camera {
  viewProjection: mat4x4f,
  position: vec3f,
  time: f32,
}

struct Lighting {
  sunDirection: vec3f,
  // 0 = day, 1 = night.
  night: f32,
  windowLight: vec3f,
  // Time quantized to the stop-motion frame rate.
  stepTime: f32,
  // Eye offset from its rest position, in world X and Z.
  eyeOffset: vec2f,
  // World Y of the eye and of the front face of the glass.
  eyeDepth: f32,
  glassDepth: f32,
  // Bounding box the packed vertex positions are fractions of.
  positionMin: vec3f,
  positionSize: vec3f,
  // Meters that a needle's packed half-width is a fraction of.
  needleWidthRange: f32,
  // Scales that turn stored light back into 0..1: brightness, then the color
  // differences of day and of night.
  lightScale: vec3f,
  // Color differences the steps count from: day's two, then night's.
  chromaCenter: vec4f,
  // How surfaces are recolored: 0 as authored, 1 black and white with gold
  // accents, 2 black and white with accents from the Geist palette.
  palette: f32,
  // How much the snow's glitter shows: 1 with the view still or drifting, 0
  // while it turns quickly, when the flecks would only flicker.
  glitter: f32,
}

@group(0) @binding(0) var<uniform> camera: Camera;
@group(0) @binding(1) var<uniform> lighting: Lighting;

const KIND_SNOW = 0u;
const KIND_MATTE = 1u;
const KIND_WOOD = 2u;
const KIND_GLOSSY = 3u;
const KIND_WINDOW = 4u;
const KIND_TOPPER = 5u;
const KIND_BULB = 6u;

// Baked light is stored as sqrt(value / BAKE_RANGE). Keep in sync with build-scene.py.
const BAKE_RANGE = 8.0;

struct VertexOut {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
  @location(1) normal: vec3f,
  @location(2) color: vec3f,
  @location(3) @interpolate(flat) kind: u32,
  @location(4) light: vec3f,
  @location(5) @interpolate(flat) fire: f32,
}

struct FragmentOut {
  @location(0) color: vec4f,
  // Sharpness for the depth of field in the glass pass.
  @location(1) focus: vec4f,
}

// Warm firelight with unit brightness, so the baked scalar scales it directly.
const FIRE_COLOR = vec3f(1.72, 0.86, 0.31);

// A hearth fire seen through a window: slow swells with quick, uneven flutter.
// 1 is the level the lighting was baked at.
fn fireFlicker(time: f32) -> f32 {
  let swell = sin(time * 2.3) * 0.5 + sin(time * 3.7 + 1.3) * 0.5;
  let flutter = sin(time * 11.0 + sin(time * 4.1) * 2.0) * 0.5 + sin(time * 17.3 + 0.7) * 0.5;
  return clamp(1.0 + swell * 0.16 + flutter * 0.11, 0.6, 1.35);
}

fn decodeNormal(packed: vec2f) -> vec3f {
  var normal = vec3f(packed, 1.0 - abs(packed.x) - abs(packed.y));
  if (normal.z < 0.0) {
    normal = vec3f((1.0 - abs(normal.yx)) * sign(normal.xy), normal.z);
  }
  return normalize(normal);
}

fn hash3(p: vec3f) -> f32 {
  let q = fract(p * vec3f(0.1031, 0.1030, 0.0973));
  let r = q + dot(q, q.yxz + 33.33);
  return fract((r.x + r.y) * r.z);
}

// Baked light is stored as brightness and two color differences, the differences
// in coarser steps counted from a center the theme's light has. Keep in sync with encodeLight in scripts/snow-globe/pack-mesh.mjs.
fn decodeLight(packed: vec3f, step: f32, center: vec2f) -> vec3f {
  let luma = packed.x * lighting.lightScale.x;
  let chroma = (packed.yz - 128.0 / 255.0) * step + center;
  let encoded = max(vec3f(luma - chroma.y + chroma.x, luma + chroma.y, luma - chroma.y - chroma.x), vec3f(0.0));
  return encoded * encoded * BAKE_RANGE;
}

// Everything after a vertex has its position and normal, shared by both entries.
fn shade(position: vec3f, normal: vec3f, color: vec4f, lightDay: vec4f, lightNight: vec4f) -> VertexOut {
  var out: VertexOut;
  // Anything nearer than the glass would swing against it as the eye moves. Shift
  // it with the eye, in proportion to how far in front it is, so the foreground
  // snow stays put behind the glass and only the scene beyond it shows parallax.
  let ahead = clamp(1.0 - (position.y - lighting.eyeDepth) / (lighting.glassDepth - lighting.eyeDepth), 0.0, 1.0);
  let world = position + vec3f(lighting.eyeOffset.x, 0.0, lighting.eyeOffset.y) * ahead;
  out.clip = camera.viewProjection * vec4f(world, 1.0);
  out.world = position;
  out.normal = normal;
  out.color = color.rgb;
  out.kind = u32(round(color.a * 255.0));
  let day = decodeLight(lightDay.rgb, lighting.lightScale.y, lighting.chromaCenter.xy);
  let night = decodeLight(lightNight.rgb, lighting.lightScale.z, lighting.chromaCenter.zw);
  // The cabin's firelight is baked into the night light and also on its own, so
  // just that part can rise and fall.
  let fire = fireFlicker(camera.time);
  let fireLevel = lightNight.a * lighting.lightScale.x;
  let firelight = FIRE_COLOR * (fireLevel * fireLevel * BAKE_RANGE) * (fire - 1.0);
  out.light = mix(day, max(night + firelight, vec3f(0.0)), lighting.night);
  out.fire = fire;
  return out;
}

@vertex
fn vs_main(
  // A fraction of the scene's bounding box, as 16-bit values. Only xyz is the
  // position; the fourth component overlaps the normal's two bytes.
  @location(0) packedPosition: vec4f,
  // Octahedral encoding of the unit normal.
  @location(1) packedNormal: vec2f,
  @location(2) color: vec4f,
  @location(3) lightDay: vec4f,
  @location(4) lightNight: vec4f,
) -> VertexOut {
  let position = lighting.positionMin + packedPosition.xyz * lighting.positionSize;
  return shade(position, decodeNormal(packedNormal), color, lightDay, lightNight);
}

// Tree needles: one instance each, drawn as a single flat triangle from its base
// to its tip. The mesh carries no needle geometry.
@vertex
fn vs_needle(
  @builtin(vertex_index) corner: u32,
  @builtin(instance_index) instance: u32,
  // xyz: the base as a fraction of the bounding box. w: half-width as a fraction
  // of needleWidthRange.
  @location(0) packedBase: vec4f,
  @location(1) packedTip: vec4f,
  @location(2) color: vec4f,
  @location(3) lightDay: vec4f,
  @location(4) lightNight: vec4f,
) -> VertexOut {
  let base = lighting.positionMin + packedBase.xyz * lighting.positionSize;
  let tip = lighting.positionMin + packedTip.xyz * lighting.positionSize;
  let axis = normalize(tip - base);
  // Each needle is rolled differently about its axis, so a bough reads as full
  // from any side.
  let seed = f32(instance);
  let roll = normalize(vec3f(hash3(vec3f(seed, 1.0, 7.0)), hash3(vec3f(seed, 3.0, 11.0)), hash3(vec3f(seed, 5.0, 13.0))) * 2.0 - 1.0);
  let across = normalize(cross(axis, roll)) * packedBase.w * lighting.needleWidthRange;
  var position = tip;
  if (corner == 0u) {
    position = base - across;
  } else if (corner == 1u) {
    position = base + across;
  }
  return shade(position, normalize(cross(axis, across)), color, lightDay, lightNight);
}

const GOLD = vec3f(1.0, 0.56, 0.1);

// Geist's 700 shades in linear light: red, amber, blue, pink, purple, teal.
const GEIST = array<vec3f, 6>(
  vec3f(0.85, 0.022, 0.047),
  vec3f(1.0, 0.445, 0.018),
  vec3f(0.0, 0.162, 0.9),
  vec3f(0.82, 0.048, 0.23),
  vec3f(0.27, 0.076, 0.56),
  vec3f(0.006, 0.376, 0.296),
);

// The Geist shade closest in hue to a color.
fn nearestGeist(color: vec3f) -> vec3f {
  let hue = normalize(color - vec3f(dot(color, vec3f(0.3333))) + vec3f(0.00001));
  var best = GEIST[0];
  var score = -2.0;
  for (var i = 0; i < 6; i++) {
    let shade = GEIST[i];
    let closeness = dot(hue, normalize(shade - vec3f(dot(shade, vec3f(0.3333)))));
    if (closeness > score) {
      score = closeness;
      best = shade;
    }
  }
  return best;
}

// The black and white renditions: everything loses its color except the
// accents, which are all turned gold or moved to the nearest Geist shade.
fn recolor(albedo: vec3f, kind: u32) -> vec3f {
  if (lighting.palette < 0.5) {
    return albedo;
  }
  let geist = lighting.palette > 1.5;
  let luma = dot(albedo, vec3f(0.2126, 0.7152, 0.0722));
  let peak = max(albedo.r, max(albedo.g, albedo.b));
  let low = min(albedo.r, min(albedo.g, albedo.b));
  let vivid = (peak - low) / max(peak, 0.0001) > 0.35;
  if (kind == KIND_WOOD) {
    // Dark stained timber.
    return vec3f(0.2, 0.15, 0.135) * luma;
  }
  if (kind == KIND_WINDOW || kind == KIND_TOPPER) {
    return select(albedo, GEIST[1] * peak, geist);
  }
  if (kind == KIND_GLOSSY || kind == KIND_BULB) {
    if (!vivid) {
      return vec3f(luma);
    }
    return select(GOLD, nearestGeist(albedo), geist) * peak;
  }
  // Cloth and paint keep an accent only in the Geist rendition, and never the
  // green of the trees.
  if (geist && kind == KIND_MATTE && vivid && albedo.g < peak) {
    return nearestGeist(albedo) * peak;
  }
  return vec3f(luma);
}

@fragment
fn fs_main(in: VertexOut) -> FragmentOut {
  let view = normalize(camera.position - in.world);
  // Snow carries no normal in the mesh; the surface's own slope gives one.
  // Derivatives must be taken here, outside any branch.
  let facet = normalize(cross(dpdx(in.world), dpdy(in.world)));
  var normal = normalize(in.normal + vec3f(0.0, 0.0, 0.0001));
  if (in.kind == KIND_SNOW) {
    normal = facet * sign(dot(facet, view));
  }
  let night = lighting.night;
  var albedo = recolor(pow(in.color, vec3f(2.2)), in.kind);
  var light = in.light;

  if (in.kind == KIND_SNOW || in.kind == KIND_MATTE) {
    // Flocked grain: tiny value variation, like fibers catching light.
    albedo *= 0.94 + 0.12 * hash3(floor(in.world * 420.0));
  } else if (in.kind == KIND_WOOD) {
    // Painted-wood streaks along the grain.
    albedo *= 0.84 + 0.3 * hash3(floor(in.world * vec3f(70.0, 70.0, 260.0)));
  } else if (in.kind == KIND_GLOSSY) {
    // Metallic surfaces bake almost no diffuse light; lift them with the sky.
    light = light * 0.6 + mix(vec3f(0.55, 0.65, 0.9) * 0.9, vec3f(0.07, 0.08, 0.11), night);
  }

  var color = albedo * light;

  if (in.kind == KIND_SNOW) {
    // Glitter: flecks with their own facing, so they catch the light as the
    // camera moves. Kept broad and faint: tight, bright flecks are smaller than
    // a pixel here and flicker as the view turns, most of all at night.
    let cell = floor(in.world * 300.0);
    let fleck = normalize(vec3f(hash3(cell), hash3(cell + 17.0), hash3(cell + 43.0)) * 2.0 - 1.0 + normal * 1.1);
    let source = mix(lighting.sunDirection, normalize(lighting.windowLight - in.world), night);
    let flash = pow(max(dot(fleck, normalize(view + source)), 0.0), 60.0) * step(0.8, hash3(cell + 91.0));
    // Flecks only fire where the baked light says the snow is lit.
    let lit = clamp(dot(in.light, vec3f(0.3333)) * mix(0.6, 5.0, night), 0.0, 1.0);
    color += flash * lit * lighting.glitter * mix(vec3f(1.0, 0.96, 0.88) * 2.0, vec3f(0.92, 0.94, 1.0) * 0.5, night);
  } else if (in.kind == KIND_GLOSSY) {
    let highlight = pow(max(dot(normal, normalize(view + lighting.sunDirection)), 0.0), 70.0);
    let rim = pow(1.0 - max(dot(normal, view), 0.0), 3.0);
    color += highlight * mix(vec3f(2.2), vec3f(0.7, 0.72, 0.8), night) + albedo * rim * 0.35;
  } else if (in.kind == KIND_WINDOW) {
    color = albedo * mix(1.0, 6.0 * in.fire, night);
  } else if (in.kind == KIND_TOPPER) {
    let pulse = 0.9 + 0.1 * sin(camera.time * 1.6);
    color = albedo * mix(1.6, 6.0 * pulse, night);
  } else if (in.kind == KIND_BULB) {
    // Each bulb breathes at its own pace and now and then sparkles, on stepped
    // time. Bright enough at night to drive the bloom pass.
    let phase = hash3(floor(in.world * 28.0));
    let breathe = 0.5 + 0.5 * sin(lighting.stepTime * (1.2 + phase * 2.4) + phase * 40.0);
    let sparkle = pow(max(sin(lighting.stepTime * (0.7 + phase * 1.3) + phase * 90.0), 0.0), 24.0);
    let twinkle = 0.35 + 0.65 * breathe + sparkle * 0.9;
    color = albedo * mix(0.9, 12.0 * twinkle, night);
  }

  // Exposure, then haze that fades the far hills into the horizon sky.
  color *= mix(2.05, 1.5, night);
  let haze = smoothstep(0.9, 3.4, in.world.y) * 0.82;
  // Matches the horizon colors of the sky in glass.wgsl.
  let horizon = mix(vec3f(1.15, 0.94, 0.78), vec3f(0.085, 0.125, 0.235), night);
  color = mix(color, horizon, haze);

  // Black and white renditions: anything that is not an accent may keep the
  // warmth of firelight falling on it, but not the blue of sky light and haze,
  // which would otherwise tint the shaded snow and the far trees.
  let accentPeak = max(albedo.r, max(albedo.g, albedo.b));
  let accentLow = min(albedo.r, min(albedo.g, albedo.b));
  if (lighting.palette > 0.5 && (accentPeak - accentLow) / max(accentPeak, 0.0001) < 0.3) {
    let peak = max(color.r, max(color.g, color.b));
    let warmth = smoothstep(0.0, 0.2, (color.r - color.b) / max(peak, 0.0001));
    color = mix(vec3f(dot(color, vec3f(0.2126, 0.7152, 0.0722))), color, warmth);
  }

  var out: FragmentOut;
  out.color = vec4f(color, 1.0);
  out.focus = vec4f(sharpness(in.world.y), 0.0, 0.0, 1.0);
  return out;
}
