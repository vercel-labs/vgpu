export struct MarchingCubesGrid {
  size: vec3u,
  isoLevel: f32,
}

export fn marchingCubesCorner(bits: u32) -> vec3u {
  return (vec3u(bits) >> vec3u(0, 1, 2)) & vec3u(1);
}

export fn marchingCubesCell(i: u32, size: vec3u) -> vec3u {
  let n = size - 1u;
  return vec3u(i % n.x, (i / n.x) % n.y, i / (n.x * n.y));
}

export fn marchingCubesIndex(p: vec3u, size: vec3u) -> u32 {
  return p.x + size.x * (p.y + size.y * p.z);
}

// Precondition: the endpoints straddle the level (equality belongs inside).
export fn marchingCubesFraction(a: f32, b: f32, level: f32) -> f32 {
  return (level - a) / (b - a);
}
