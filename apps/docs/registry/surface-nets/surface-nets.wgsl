// size is the number of cells, not samples. All coordinates are x-fastest.
export fn surfaceNetsCell(i: u32, size: vec3u) -> vec3u {
  return vec3u(i % size.x, (i / size.x) % size.y, i / (size.x * size.y));
}

// Bits 0..2 mark the three outgoing crossing edges with four incident cells.
// Corner bit numbers are x + 2y + 4z.
export fn surfaceNetsEdges(p: vec3u, corners: u32) -> u32 {
  let changes = select(corners, ~corners, (corners & 1u) != 0u);
  var edges = 0u;
  if (p.y > 0u && p.z > 0u && (changes & 2u) != 0u) { edges |= 1u; }
  if (p.z > 0u && p.x > 0u && (changes & 4u) != 0u) { edges |= 2u; }
  if (p.x > 0u && p.y > 0u && (changes & 16u) != 0u) { edges |= 4u; }
  return edges;
}

export fn surfaceNetsRelax(p: vec3u, sum: vec3f, degree: u32) -> vec3f {
  let lo = vec3f(p);
  if (degree == 0u) { return lo + 0.5; }
  return clamp(sum / f32(degree), lo, lo + 1.0);
}
