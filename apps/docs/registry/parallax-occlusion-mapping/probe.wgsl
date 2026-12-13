import { parallaxOcclusionStart, parallaxOcclusionStep, parallaxOcclusionOffset,
  parallaxSelfShadowStart, parallaxSelfShadowStep, parallaxSelfShadow } from "./parallax-occlusion-mapping.wgsl";

fn heightAt(uv: vec2f) -> f32 {
  return 0.5 + 0.35 * sin(uv.x * 21.0) * cos(uv.y * 14.0);
}

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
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
