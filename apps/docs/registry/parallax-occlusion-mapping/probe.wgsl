import { parallaxOcclusionStart, parallaxOcclusionStep, parallaxOcclusionOffset,
  parallaxSelfShadowStart, parallaxSelfShadowStep, parallaxSelfShadow } from "./parallax-occlusion-mapping.wgsl";

fn heightAt(uv: vec2f) -> f32 {
  return 0.5 + 0.35 * sin(uv.x * 21.0) * cos(uv.y * 14.0);
}

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  if (frag.y >= 128.0) {
    let z = select(0.02, 0.3125, frag.x >= 64.0);
    let direction = vec3f(sqrt(1.0 - z * z), 0, z);
    var r = parallaxOcclusionStart(direction, 0.1, 8u, 16u);
    let h = select(0.37, select(-0.5, 1.5, frag.y >= 130.0), frag.y >= 129.0);
    for (var i = 0u; i <= 16u && !r.done; i++) { r = parallaxOcclusionStep(r, h); }
    var shadow = parallaxSelfShadowStart(direction, 0.6, 0.1, 2u);
    shadow = parallaxSelfShadowStep(shadow, 0.95);
    return vec4f(r.offset.x, r.depth, f32(r.count), shadow.offset.x);
  }
  let uv = frag.xy / 128.0;
  let view = vec3f(0.8, 0.48, 0.36);
  let light = vec3f(-0.96, 0, 0.28);
  let steps = select(16u, 32u, frag.y > 64.0);
  var ray = parallaxOcclusionStart(view, 0.1, 8u, steps);
  while (!ray.done) {
    ray = parallaxOcclusionStep(ray, heightAt(uv + ray.offset));
  }
  let hit = uv + parallaxOcclusionOffset(ray);
  var lightRay = parallaxSelfShadowStart(light, ray.depth, 0.1, 8u);
  while (!lightRay.done) {
    lightRay = parallaxSelfShadowStep(lightRay, heightAt(hit + lightRay.offset));
  }
  return vec4f(hit, ray.depth, parallaxSelfShadow(lightRay));
}
