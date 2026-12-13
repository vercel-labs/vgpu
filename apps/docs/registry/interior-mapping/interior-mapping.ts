/** Aperture coordinates, right/up positive. Depth is measured into the opening. */
type Pair = readonly [number, number];
function validate(name: string, p: Pair) {
  if (p?.length !== 2 || !p.every(Number.isFinite))
    throw new RangeError(`${name} must contain two finite coordinates`);
}

/** Independent half-space oracle: test each outward-facing plane in tie order. */
export function interiorMappingHitCpu(entry: Pair, slope: Pair, depth = 1) {
  validate('entry', entry);
  validate('slope', slope);
  if (entry.some((x) => x < 0 || x > 1)) throw new RangeError('entry outside [0,1]');
  if (!Number.isFinite(depth) || depth <= 0) throw new RangeError('depth must be positive');
  let t = depth,
    face = 0;
  const planes = [
    [0, -1, 0],
    [0, 1, 1],
    [1, -1, 0],
    [1, 1, 1],
  ] as const;
  for (const [i, [axis, normal, offset]] of planes.entries()) {
    const speed = normal * slope[axis];
    if (speed <= 0) continue;
    const distance = offset - normal * entry[axis];
    if (distance < t * speed) {
      t = distance / speed;
      face = i + 1;
    }
  }
  const x = entry[0] + t * slope[0],
    y = entry[1] + t * slope[1];
  const uv: Pair = face === 0 ? [x, y] : face <= 2 ? [t / depth, y] : [x, t / depth];
  return { position: [x, y, t] as const, face, uv };
}
export function interiorMappingLayerCpu(entry: Pair, slope: Pair, depth: number, roomDepth = 1) {
  const wall = interiorMappingHitCpu(entry, slope, roomDepth);
  if (!Number.isFinite(depth) || depth < 0 || depth > roomDepth) throw new RangeError('layer depth outside room');
  return {
    uv: [entry[0] + depth * slope[0], entry[1] + depth * slope[1]] as const,
    visible: depth < wall.position[2],
  };
}
