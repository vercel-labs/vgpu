export struct SpatialHashGridParams { dimensions: vec3u, cellSize: f32 }

export fn spatialHashCell(p: vec3f, d: vec3u, h: f32) -> vec3i {
  return vec3i(clamp(floor(p / h), vec3f(0), vec3f(d - 1u)));
}
export fn spatialHashIndex(c: vec3i, d: vec3u) -> u32 {
  return u32(c.x) + d.x * (u32(c.y) + d.y * u32(c.z));
}
export fn spatialHashGridStart(c: vec3i) -> vec3i { return c - 1; }
// Outside neighbours return the sentinel C rather than revisiting the edge.
export fn spatialHashGridStep(start: vec3i, i: u32, d: vec3u) -> u32 {
  let c = start + vec3i(vec3u(i % 3u, i / 3u % 3u, i / 9u));
  if (any(vec3u(c) >= d)) { return d.x * d.y * d.z; }
  return spatialHashIndex(c, d);
}
