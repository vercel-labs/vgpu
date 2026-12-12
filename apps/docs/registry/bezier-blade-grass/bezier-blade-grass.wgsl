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
  let alignment = 1.0 - abs(dot(safeUnit(wind), safeUnit(tip)));
  return wind * (alignment * tip.y / h);
}

export fn bezierBladeForces(tip: vec3f, h: f32, front: vec3f, wind: vec3f, stiffness: f32) -> vec3f {
  let rest = vec3f(0, h, 0);
  return stiffness * (rest - tip) - rest + front * (0.25 * h) + bezierBladeWind(tip, h, wind);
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

fn inside(p: vec4f, tolerance: f32) -> bool {
  let bound = p.w + tolerance;
  return p.w > 0.0 && all(abs(p.xy) <= vec2f(bound)) && p.z >= 0.0 && p.z <= bound;
}

export fn bezierBladeFrustumVisible(root: vec4f, mid: vec4f, tip: vec4f, tolerance: f32) -> bool {
  return inside(root, tolerance) || inside(mid, tolerance) || inside(tip, tolerance);
}

export fn bezierBladeDistanceVisible(distanceXZ: f32, range: f32, stratum: f32) -> bool {
  return distanceXZ < range * (1.0 - stratum);
}

// Decoded view of the three vec4s, not a storage-buffer layout. Only root is world space.
export struct BezierBlade {
  root: vec3f, height: f32,
  middle: vec3f, tip: vec3f, axis: vec3f,
  tint: f32, halfWidth: f32,
}

export fn bezierBladeUnpack(a: vec4f, b: vec4f, c: vec4f) -> BezierBlade {
  return BezierBlade(a.xyz, a.w, vec3f(0, c.x, 0), b.xyz, vec3f(b.w, 0, c.y), c.z, c.w);
}

// The second indirect command starts at vertex 12 and uses the second half of visible.
export fn bezierBladeSlot(vertex: u32, instance: u32, capacity: u32) -> u32 {
  return instance + select(0u, capacity, vertex >= 12u);
}

export struct BezierBladeVertex {
  position: vec3f, normal: vec3f, t: f32, side: f32,
}

export fn bezierBladeStripVertex(blade: BezierBlade, vertex: u32) -> BezierBladeVertex {
  let t = f32((vertex % 12u) / 2u) / select(5.0, 2.0, vertex >= 12u);
  let side = select(-1.0, 1.0, vertex % 2u == 1u);
  let center = blade.root + bezierBladePoint(blade.middle, blade.tip, t);
  let position = center + blade.axis * (side * blade.halfWidth * bezierBladeTaper(t));
  let tangent = bezierBladeTangent(blade.middle, blade.tip, t);
  return BezierBladeVertex(position, bezierBladeShadingNormal(tangent, blade.axis), t, side);
}
