// (-1,-1) represents a missing class. Keep the first candidate on ties.
export fn jumpFloodNearest(p: vec2f, a: vec2f, b: vec2f) -> vec2f {
  if (b.x < 0.0) { return a; }
  if (a.x < 0.0 || dot(p-b,p-b) < dot(p-a,p-a)) { return b; }
  return a;
}

export fn jumpFloodDistance(p: vec2f, seeds: vec4f, fallback: f32) -> vec2f {
  let inside = select(fallback, distance(p, seeds.xy), seeds.x >= 0.0);
  let outside = select(fallback, distance(p, seeds.zw), seeds.z >= 0.0);
  return vec2f(inside, inside - outside);
}
