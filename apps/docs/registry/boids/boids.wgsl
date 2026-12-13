// delta points from the current agent to the neighbour.
export fn boidsSeparation(delta: vec3f, r: f32) -> vec3f {
  let d = length(delta);
  if (d == 0.0 || d >= 0.5*r) { return vec3f(0); }
  return -delta * ((1.0 - 2.0*d/r)/d);
}
export fn boidsAlignment(mean: vec3f, v: vec3f) -> vec3f { return mean - v; }
export fn boidsCohesion(mean: vec3f, p: vec3f) -> vec3f { return mean - p; }
export fn boidsGoal(p: vec3f, g: vec3f) -> vec3f {
  if (all(p == g)) { return vec3f(0); }
  return normalize(g - p);
}
export fn boidsAvoid(p: vec3f, s: vec4f, r: f32) -> vec3f {
  if (s.w == 0.0) { return vec3f(0); }
  let d = distance(p, s.xyz);
  if (d == 0.0) { return vec3f(1,0,0); }
  return (p-s.xyz)/d * clamp((s.w+r-d)/r, 0.0, 1.0);
}
export fn boidsSteer(s: vec3f, a: vec3f, c: vec3f, g: vec3f, o: vec3f) -> vec3f {
  return 8.0*s + 2.0*a + c + 0.6*g + 12.0*o;
}
