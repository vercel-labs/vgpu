// The pressure is solved on a stack of grids stored end to end in one buffer, finest first.
// `open` packs, per cell, how open its three lower faces are and whether the cell holds gas at all.
export struct FireSmokeLevel {
  size: vec3u, offset: u32,
  coarse: vec3u, coarseOffset: u32,
  closed: u32, colour: u32, pad0: u32, pad1: u32,
}
export fn fireSmokeCell(size: vec3u, offset: u32, q: vec3u) -> u32 {
  return offset + q.x + size.x * (q.y + size.y * q.z);
}
// Bit order of `closed`: -x, +x, -y, +y, -z, +z. An open side of the box is held at zero pressure on the
// face itself, half a cell away, so it counts twice.
export fn fireSmokeSide(closed: u32, side: u32) -> f32 {
  return select(2.0, 0.0, (closed & (1u << side)) != 0u);
}
