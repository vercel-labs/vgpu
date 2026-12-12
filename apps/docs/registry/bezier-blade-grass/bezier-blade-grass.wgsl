// Root-relative quadratic, Y up. Jahrmann & Wimmer (2017), sections 5 and 6.
export struct BezierBladeCurve {
  middle: vec3f,
  tip: vec3f,
}

fn safeUnit(v: vec3f) -> vec3f {
  let l = length(v);
  return select(vec3f(0, 1, 0), v / max(l, 1e-7), l > 1e-7);
}

export fn bezierBladeWind(tip: vec3f, h: f32, wind: vec3f) -> vec3f {
  let alignment = 1.0 - dot(safeUnit(wind), safeUnit(tip));
  return wind * (alignment * tip.y / h);
}

export fn bezierBladeForces(tip: vec3f, h: f32, front: vec3f, wind: vec3f) -> vec3f {
  let rest = vec3f(0, h, 0);
  return 4.0 * (rest - tip) - rest + front * (0.25 * h) + bezierBladeWind(tip, h, wind);
}

export fn bezierBladeValidate(tip: vec3f, h: f32) -> BezierBladeCurve {
  let end = vec3f(tip.x, max(0.0, tip.y), tip.z);
  let q = length(end.xz) / h;
  let m = vec3f(0, h * max(1.0 - q, 0.05 * max(q, 1.0)), 0);
  let estimate = (2.0 * length(end) + m.y + length(end - m)) / 3.0;
  return BezierBladeCurve(m * (h / estimate), end * (h / estimate));
}

export fn bezierBladePoint(middle: vec3f, tip: vec3f, t: f32) -> vec3f {
  return mix(t * middle, mix(middle, tip, t), t);
}

export fn bezierBladeTangent(middle: vec3f, tip: vec3f, t: f32) -> vec3f {
  return safeUnit(mix(middle, tip - middle, t));
}

export fn bezierBladeShadingNormal(tangent: vec3f, width: vec3f) -> vec3f {
  return safeUnit(cross(tangent, width));
}

export fn bezierBladeTaper(t: f32) -> f32 { return 1.0 - t * t; }
export fn bezierBladeRootOcclusion(t: f32) -> f32 { return 0.15 + 0.85 * t; }

export fn bezierBladeOrientationVisible(view: vec3f, width: vec3f) -> bool {
  return abs(dot(view, width)) <= 0.9;
}

fn inside(p: vec4f) -> bool {
  return p.w > 0.0 && all(abs(p.xy) <= vec2f(p.w)) && p.z >= 0.0 && p.z <= p.w;
}

export fn bezierBladeFrustumVisible(root: vec4f, mid: vec4f, tip: vec4f) -> bool {
  return inside(root) || inside(mid) || inside(tip);
}

export fn bezierBladeDistanceVisible(distanceXZ: f32, range: f32, stratum: f32) -> bool {
  return distanceXZ < range * (1.0 - stratum);
}
