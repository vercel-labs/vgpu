// Batcher (1968), equations (1) and (2). Compare whole records, including
// a deterministic tie-break on the payload. Neither word reserves a sentinel.
export fn bitonicSortGreater(a: vec2u, b: vec2u) -> bool {
  return a.x > b.x || (a.x == b.x && a.y > b.y);
}

// Each lane owns two wires of a 2*stride block. At the start of a merge,
// traverse the second sorted run backwards to form a bitonic sequence.
export fn bitonicSortWires(lane: u32, stride: u32, mirror: bool) -> vec2u {
  let offset = lane % stride;
  let base = (lane - offset) * 2u;
  let right = select(offset, stride - 1u - offset, mirror);
  return vec2u(base + offset, base + stride + right);
}
