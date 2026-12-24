// Three vertex numbers, then the group of triangles this one belongs to at each coarser level.
export struct BakedSubsurfaceFace { corners: vec3u, near: u32, wider: vec4u }
export struct BakedSubsurfaceSettings {
  extinction: vec3f, vertices: u32,
  albedo: vec3f, columns: u32,
  // Rows baked by this dispatch, then the walks of the whole bake and those of this dispatch.
  firstRow: u32, rows: u32, walks: u32, firstWalk: u32,
  walksPerThread: u32, links: u32, spacing: f32, anisotropy: f32,
}

// A row of the table being baked: three sums per column, one more column for the light right beside the vertex,
// and one bit per column that has anything, so that nobody has to look through the many that do not.
export fn bakedSubsurfaceRow(row: u32, columns: u32) -> u32 {
  return row * (3u * (columns + 1u) + (columns + 31u) / 32u);
}

// What an endless flat surface of the material reflects. In a struct because Safari cannot compile a bare
// `vec3f` uniform that a function reads.
export struct BakedSubsurfaceExact { reflectance: vec3f }

// Which list a walk that came out `distance` away belongs to: 0 for the vertices of the triangle it hit, 1 to 4
// for groups of triangles around it, each about eight times the last. Nearby light needs the detail; farther away
// a walk cannot tell neighbours apart. The random `u` hides the change from one to the next.
export fn bakedSubsurfaceLevel(distance: f32, spacing: f32, u: f32) -> u32 {
  let level = log(max(distance, 1e-9) / (3.2 * spacing)) / log(2.828) + (u - 0.5) * 0.7;
  return u32(clamp(floor(level + 1.0), 0.0, 4.0));
}
// The group of a face at level 1 to 4, as a column of the table.
export fn bakedSubsurfaceGroup(face: BakedSubsurfaceFace, level: u32) -> u32 {
  if (level == 1u) { return face.near; }
  return face.wider[level - 2u];
}
// The share of a walk that counts as coming out right beside where it started. A detailed surface replaces it
// with the light that falls on the detail itself.
export fn bakedSubsurfaceBeside(distance: f32, spacing: f32) -> f32 {
  return 1.0 - smoothstep(0.8, 1.8, distance / spacing);
}

// Shared-exponent colour in 32 bits: nine bits per channel and five for the exponent. Link weights stay
// below about one, so the range runs from 2^-32 to 256 and the smallest links keep their colour.
export fn bakedSubsurfacePack(c: vec3f) -> u32 {
  let v = clamp(c, vec3f(0.0), vec3f(255.0));
  let top = max(v.r, max(v.g, v.b));
  if (top < 1.2e-7) { return 0u; }
  var e = i32(floor(log2(top))) + 1;
  // log2 may round across a power of two, and rounding up may need one more bit.
  if (top >= exp2(f32(e))) { e++; }
  if (floor(top * exp2(f32(9 - e)) + 0.5) >= 512.0) { e++; }
  let m = vec3u(floor(v * exp2(f32(9 - e)) + 0.5));
  return m.r | (m.g << 9u) | (m.b << 18u) | (u32(e + 23) << 27u);
}
export fn bakedSubsurfaceUnpack(bits: u32) -> vec3f {
  let m = vec3f(f32(bits & 511u), f32((bits >> 9u) & 511u), f32((bits >> 18u) & 511u));
  return m * exp2(f32(bits >> 27u) - 32.0);
}
