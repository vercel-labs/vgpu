type Pair = readonly [number, number];

export interface CdlodPatch {
  /** Minimum X and Z, and side length, in world units. */
  readonly x: number;
  readonly z: number;
  readonly size: number;
  /** Zero is finest. [0,0] disables morphing on the root. */
  readonly level: number;
  readonly band: Pair;
}

/** Cover a square centered at XZ = (0,0). Heights must bound every sampled elevation. */
export function selectCdlod(
  camera: readonly [number, number, number],
  size: number,
  depth: number,
  heights: Pair
): CdlodPatch[] {
  if (!camera.every(Number.isFinite)) throw new RangeError('Expected a finite camera');
  if (!(size > 0 && Number.isFinite(4 * size))) throw new RangeError('Expected a positive finite size');
  if (!Number.isInteger(depth) || depth < 0 || depth > 20) throw new RangeError('Expected depth 0–20');
  const [low, high] = heights;
  // A split replaces all four siblings together. At distance R the last fine vertex
  // has collapsed. The next ramp starts at 0.75 * 2R, so even the far corner of
  // this box must be within R/2 of the nearest point. Check the smallest split box.
  const parent = size / 2 ** (depth - 1);
  if (
    !heights.every(Number.isFinite) ||
    low > high ||
    (depth > 1 && Math.hypot(parent, parent, high - low) >= 2 * parent)
  ) {
    throw new RangeError('Invalid height bounds or too much relief: reduce depth');
  }
  const [cx, cy, cz] = camera;
  const dy = Math.max(low - cy, 0, cy - high);
  const patches: CdlodPatch[] = [];
  function visit(x: number, z: number, side: number, level: number) {
    const dx = Math.max(x - cx, 0, cx - x - side);
    const dz = Math.max(z - cz, 0, cz - z - side);
    if (level > 0 && Math.hypot(dx, dy, dz) <= 4 * side) {
      const half = side / 2;
      visit(x, z, half, level - 1);
      visit(x + half, z, half, level - 1);
      visit(x, z + half, half, level - 1);
      visit(x + half, z + half, half, level - 1);
    } else {
      // The parent splits at eight times this side length.
      patches.push({ x, z, size: side, level, band: level === depth ? [0, 0] : [6 * side, 8 * side] });
    }
  }
  visit(-size / 2, -size / 2, size, depth);
  return patches;
}

/** Local integer grid coordinates in, fractional grid coordinates out. */
export function cdlodMorphCpu(grid: Pair, distance: number, [start, end]: Pair): Pair {
  const t = end > start ? Math.min(1, Math.max(0, (distance - start) / (end - start))) : 0;
  return [grid[0] - (grid[0] % 2) * t, grid[1] - (grid[1] % 2) * t];
}
