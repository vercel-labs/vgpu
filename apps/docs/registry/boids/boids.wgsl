export struct BoidsParams {
  dimensions: vec3u, radius: f32,
  goal: vec3f, dt: f32,
  obstacle: vec4f,
  size: vec3f, maxSpeed: f32,
  social: vec3f, seek: f32,
  avoid: f32, pad0: f32, pad1: f32, pad2: f32,
}
// delta points from the current agent to the neighbour.
export fn boidsSeparation(delta: vec3f, r: f32, i: u32, j: u32) -> vec3f {
  let d = length(delta);
  // Coincident neighbours choose the same axis but opposite directions.
  if (d == 0.0) {
    var axis = vec3f(0);
    axis[(min(i,j)*31u + max(i,j)) % 3u] = select(-1.,1.,i<j);
    return axis;
  }
  if (d >= 0.5*r) { return vec3f(0); }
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
export fn boidsSteer(s: vec3f, a: vec3f, c: vec3f, g: vec3f, o: vec3f, params: BoidsParams) -> vec3f {
  return params.social.x*s + params.social.y*a + params.social.z*c + params.seek*g + params.avoid*o;
}
