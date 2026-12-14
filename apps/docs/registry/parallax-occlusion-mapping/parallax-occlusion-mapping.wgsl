export struct ParallaxRay {
  offset: vec2f, travel: vec2f, depth: f32, gap: f32, index: u32, count: u32, done: bool,
}

export fn parallaxOcclusionStart(view: vec3f, scale: f32, minimum: u32, maximum: u32) -> ParallaxRay {
  let lo = clamp(minimum, 1u, 128u);
  let hi = clamp(maximum, lo, 128u);
  let count = u32(floor(mix(f32(hi), f32(lo), saturate(view.z)) + 0.5));
  let travel = -view.xy * max(scale, 0.0) / max(view.z, 0.05);
  return ParallaxRay(vec2f(0), travel, 0, 0, 0u, count, view.z <= 0.0);
}

export fn parallaxOcclusionStep(ray: ParallaxRay, height: f32) -> ParallaxRay {
  if (ray.done) { return ray; }
  var r = ray;
  let gap = 1.0 - ray.depth - saturate(height);
  if (gap <= 0.0) {
    // Subtract the fraction of the last interval beyond the intersection.
    if (ray.index > 0u) {
      r.depth += gap / ((ray.gap - gap) * f32(ray.count));
    }
    r.done = true;
  } else {
    r.gap = gap;
    r.index++;
    r.depth = f32(r.index) / f32(r.count);
  }
  r.offset = r.travel * r.depth;
  return r;
}

export fn parallaxOcclusionOffset(ray: ParallaxRay) -> vec2f { return ray.offset; }

export struct ParallaxShadow {
  offset: vec2f, travel: vec2f, depth: f32, visibility: f32, index: u32, count: u32, done: bool,
}

export fn parallaxSelfShadowStart(light: vec3f, depth: f32, scale: f32, count: u32) -> ParallaxShadow {
  let n = clamp(count, 1u, 128u);
  let d = saturate(depth);
  let travel = light.xy * max(scale, 0.0) * d / max(light.z, 0.05);
  let visible = light.z > 0.0;
  return ParallaxShadow(travel / f32(n), travel, d, select(0.0, 1.0, visible), 1u, n, !visible || d == 0.0);
}

export fn parallaxSelfShadowStep(ray: ParallaxShadow, height: f32) -> ParallaxShadow {
  if (ray.done) { return ray; }
  var r = ray;
  let f = f32(ray.index) / f32(ray.count);
  let excess = saturate(height) - 1.0 + ray.depth * (1.0 - f);
  r.visibility = min(ray.visibility, 1.0 - saturate(excess / f));
  r.done = ray.index == ray.count || r.visibility == 0.0;
  if (!r.done) {
    r.index++;
    r.offset = r.travel * (f32(r.index) / f32(r.count));
  }
  return r;
}

export fn parallaxSelfShadow(ray: ParallaxShadow) -> f32 { return ray.visibility; }
