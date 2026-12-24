// Bake a burning torch once, from the side: a film of it, one slice of a 3D texture per frame.
// The noise it burns in repeats every 1, so if it rises by a whole number over the film, the last
// frame runs into the first. Sampling with a repeating third axis then plays it forever, and
// blends between frames on the way.
import { TALL, WIDE, BELOW, ABOVE, limit } from "../shared.wgsl";

@group(0) @binding(0) var grain: texture_3d<f32>;
@group(0) @binding(1) var tiled: sampler;
@group(0) @binding(2) var film: texture_storage_3d<rgba16float, write>;
override STEPS: i32 = 40;

// Light and cover of the flame along one ray through it, from the front.
fn burn(at: vec2f, phase: f32) -> vec4f {
  let y = at.y;
  if (y < -0.09 || y > 1.0) { return vec4f(0.0); }
  let h = clamp(y, 0.0, 1.0);
  let stride = 2.0 * WIDE / f32(STEPS);
  var sum = vec3f(0.0);
  var cover = 0.0;
  for (var i = 0; i < STEPS; i++) {
    let p = vec3f(at.x, y * TALL, -WIDE + (f32(i) + 0.5) * stride);
    // Tongues of fire: the higher, the further they swing, and the more they tear apart.
    let slow = p * 0.80 - vec3f(0.0, 4.0 * phase, 0.0);
    let swirl = vec3f(textureSampleLevel(grain, tiled, slow, 0.0).x, 0.5, textureSampleLevel(grain, tiled, slow + 0.37, 0.0).x) - 0.5;
    let q = vec3f(p.x, 0.0, p.z) + swirl * (0.10 + 0.95 * max(y, 0.0)) * 0.62;
    let quick = vec3f(p.x, p.y, p.z) * 1.9 - vec3f(0.31, 7.0 * phase, 0.17);
    let torn = textureSampleLevel(grain, tiled, quick, 0.0).x - 0.5;
    let wide = 0.185 * sqrt(saturate(y * 4.0 + 0.34)) * pow(1.0 - h, 0.75) + 0.004;
    let d = 1.0 - length(q) / wide + torn * (0.8 + 2.4 * h);
    let body = smoothstep(0.0, 0.50, d) * smoothstep(-0.09, 0.02, y);
    let hot = saturate(d * 0.80 + 0.42 - 0.62 * h);
    let color = mix(mix(vec3f(1.0, 0.085, 0.008), vec3f(1.0, 0.30, 0.035), smoothstep(0.05, 0.45, hot)), vec3f(1.0, 0.60, 0.20), smoothstep(0.45, 1.0, hot));
    sum += color * (0.35 + 3.1 * hot * hot) * body;
    cover += body;
  }
  return vec4f(sum * stride * 8.5, saturate(cover * stride * 9.0));
}

@compute @workgroup_size(4, 4, 4) fn bake(@builtin(global_invocation_id) id: vec3u) {
  let size = vec3f(textureDimensions(film));
  var sum = vec4f(0.0);
  for (var k = 0; k < 4; k++) { // four rays a texel, so it has no jagged edges to begin with
    let spot = (vec2f(id.xy) + vec2f(0.25) + 0.5 * vec2f(f32(k & 1), f32(k >> 1u))) / size.xy;
    let c = burn(vec2f((spot.x * 2.0 - 1.0) * WIDE, mix(-BELOW, ABOVE, 1.0 - spot.y)), f32(id.z) / size.z);
    sum += vec4f(limit(c.rgb, 5.0), c.a) * 0.25;
  }
  textureStore(film, id, sum);
}
