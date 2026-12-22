// Pass 2: how much lamp light and sky light reach each texel of the height
// field, at the field's resolution (one texel per CSS px).
//
// r = soft shadow: a short march from the surface toward the lamp, keeping the
//     narrowest clearance over the field per distance travelled, compared
//     with the lamp's angular size (inside that cone is penumbra, a ray that
//     dips under the field is umbra).
// g = ambient occlusion: how much the surroundings rise above this texel.

import { pcg2d } from "@vgpu/wgsl-std/hash";

const SHADOW_STEPS = 24;
const MAX_RELIEF = 48.0;
const MAX_REACH = 160.0;

struct Light {
  /** Lamp position in canvas CSS px; z is its height above the tabletop. */
  position: vec3f,
  /** Lamp radius in CSS px: a bigger lamp casts softer shadows. */
  radius: f32,
  /** Field size in CSS px. */
  size: vec2f,
  /** Content-space position of the canvas's top-left corner, to anchor noise. */
  origin: vec2f,
  shadows: f32,
  occlusion: f32,
}

@group(0) @binding(0) var field: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var<uniform> light: Light;

fn heightAt(p: vec2f) -> f32 {
  return textureSampleLevel(field, samp, p / light.size, 0.0).r;
}

fn softShadow(p: vec2f, h: f32, jitter: f32) -> f32 {
  let toLight = light.position - vec3f(p, h);
  let run = length(toLight.xy);
  if (run < 1.0) {
    return 1.0;
  }
  let dir = toLight.xy / run;
  let rise = toLight.z / run;
  // The lamp's angular radius seen from here: the penumbra cone.
  let spread = light.radius / length(toLight);
  // Past MAX_RELIEF nothing can block the ray any more.
  let reach = min(min(MAX_REACH, run), (MAX_RELIEF - h) / max(rise, 1e-3));
  if (reach <= 1.0) {
    return 1.0;
  }
  var lit = 1.0;
  for (var i = 0; i < SHADOW_STEPS; i++) {
    let s = (f32(i) + jitter) / f32(SHADOW_STEPS);
    // Denser samples near the surface, where contact shadows are sharp.
    let t = 1.0 + reach * s * s;
    let clearance = h + 0.35 + rise * t - heightAt(p + dir * t);
    // Occluders fade out toward the end of the march instead of cutting the shadow off.
    lit = min(lit, clearance / (spread * t) + t * t / (MAX_REACH * MAX_REACH));
  }
  return smoothstep(0.0, 1.0, clamp(lit, 0.0, 1.0));
}

fn occlusion(p: vec2f, h: f32) -> f32 {
  var blocked = 0.0;
  for (var i = 0; i < 8; i++) {
    let a = f32(i) * 0.7853982 + 0.39;
    let dir = vec2f(cos(a), sin(a));
    blocked += clamp((heightAt(p + dir * 5.0) - h) / 5.0, 0.0, 1.0) * 0.6;
    blocked += clamp((heightAt(p + dir * 16.0) - h) / 16.0, 0.0, 1.0);
  }
  return clamp(1.0 - blocked / 8.0, 0.0, 1.0);
}

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let p = uv * light.size;
  let h = heightAt(p);
  // Jitter anchored to the content, so it does not crawl when the canvas moves.
  let noise = pcg2d(bitcast<vec2u>(vec2i(floor(p + light.origin))));
  let jitter = f32(noise.x & 0xffffu) / 65535.0;
  let shadow = select(1.0, softShadow(p, h, jitter), light.shadows > 0.5);
  let ao = select(1.0, occlusion(p, h), light.occlusion > 0.5);
  return vec4f(shadow, ao, 0.0, 1.0);
}
