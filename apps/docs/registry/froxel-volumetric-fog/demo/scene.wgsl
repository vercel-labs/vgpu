// The demo's occluders: a field of standing stones on flat ground, as a distance field in metres,
// y up. Shared by the shadow-map pass and the view. Demo code, not installed.

export fn demoHash(p: vec2f) -> f32 {
  let q = fract(p * vec2f(0.1031, 0.1030));
  let r = q + dot(q, q.yx + 33.33);
  return fract((r.x + r.y) * r.x);
}

fn box(p: vec3f, half: vec3f) -> f32 {
  let q = abs(p) - half;
  return length(max(q, vec3f(0.0))) + min(max(q.x, max(q.y, q.z)), 0.0);
}

// Stones on a 5 m grid from x = 10 to 60 and z = -25 to 25, about half the cells filled.
export fn demoStones(p: vec3f) -> f32 {
  let cell = clamp(floor(vec2f(p.x - 10.0, p.z + 25.0) / 5.0), vec2f(0.0), vec2f(9.0));
  var d = 1e9;
  for (var dx = -1; dx <= 1; dx++) {
    for (var dz = -1; dz <= 1; dz++) {
      let c = clamp(cell + vec2f(f32(dx), f32(dz)), vec2f(0.0), vec2f(9.0));
      let h = demoHash(c + 7.0);
      if (h < 0.45) { continue; }
      let centre = vec2f(10.0 + c.x * 5.0 + 2.5 + (demoHash(c) - 0.5) * 2.0, -25.0 + c.y * 5.0 + 2.5 + (demoHash(c + 3.0) - 0.5) * 2.0);
      let height = 4.0 + 9.0 * demoHash(c + 11.0);
      let width = 0.5 + 0.5 * demoHash(c + 5.0);
      d = min(d, box(p - vec3f(centre.x, 0.5 * height, centre.y), vec3f(width, 0.5 * height, width * 0.7)));
    }
  }
  return d;
}

export fn demoScene(p: vec3f) -> f32 {
  return min(demoStones(p), p.y);
}

// Distance along unit `d` from `o` to the scene, or -1 within `far` metres.
export fn demoMarch(o: vec3f, d: vec3f, far: f32) -> f32 {
  var t = 0.0;
  for (var i = 0; i < 160; i++) {
    let h = demoScene(o + d * t);
    if (h < 0.002 * (1.0 + t)) { return t; }
    t += h;
    if (t > far) { break; }
  }
  return -1.0;
}

export fn demoNormal(p: vec3f) -> vec3f {
  let e = vec2f(0.01, 0.0);
  return normalize(vec3f(demoScene(p + e.xyy) - demoScene(p - e.xyy), demoScene(p + e.yxy) - demoScene(p - e.yxy), demoScene(p + e.yyx) - demoScene(p - e.yyx)));
}
