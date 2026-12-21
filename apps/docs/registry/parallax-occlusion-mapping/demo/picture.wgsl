import { parallaxOcclusionStart, parallaxOcclusionStep, parallaxOcclusionOffset,
  parallaxSelfShadowStart, parallaxSelfShadowStep, parallaxSelfShadow } from "../parallax-occlusion-mapping.wgsl";
struct View { size: vec2f, time: f32 }
@group(0) @binding(0) var<uniform> view: View;

// Nested contours cut into a flat slab. The colour is the refined depth times visibility.
fn heightAt(p: vec2f) -> f32 {
  let q = p + 0.11 * sin(2.9 * p.yx + sin(p * 2.5));
  let base = sin(q.x * 2.1 + q.y) + 0.68 * cos(3.3 * q.y) + 0.44 * sin(q.x * 4.2 - q.y);
  let layer = base * 3.4;
  return 0.5 + 0.06 * (floor(layer) + smoothstep(0.25, 0.54, fract(layer)));
}

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let uv = (frag.xy - view.size * 0.5) * vec2f(3.1, 5.1) / view.size.y;
  let eye = normalize(vec3f(0.45 * sin(view.time * 0.42), 1, 0.61));
  var ray = parallaxOcclusionStart(eye, 0.55, 12u, 48u);
  while (!ray.done) {
    ray = parallaxOcclusionStep(ray, heightAt(uv + ray.offset));
  }
  let hit = uv + parallaxOcclusionOffset(ray);
  var shadow = parallaxSelfShadowStart(normalize(vec3f(-1, -0.6, 0.4)), ray.depth, 0.55, 16u);
  while (!shadow.done) {
    shadow = parallaxSelfShadowStep(shadow, heightAt(hit + shadow.offset));
  }
  let ink = mix(vec3f(0.035, 0.09, 0.15), vec3f(0.22, 0.68, 0.69), smoothstep(0.0, 0.6, 1.0 - ray.depth));
  let paper = mix(ink, vec3f(1, 0.82, 0.49), smoothstep(0.54, 0.88, 1.0 - ray.depth));
  return vec4f(paper * (0.35 + 0.65 * parallaxSelfShadow(shadow)), 1);
}
