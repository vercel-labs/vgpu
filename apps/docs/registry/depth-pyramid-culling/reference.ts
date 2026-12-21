/** Exact visibility of the projected box, not the larger footprint used by the GPU. */
export function depthPyramidVisibleCpu(
  depth: ArrayLike<number>,
  width: number,
  rect: readonly number[],
  nearest: number
): boolean {
  if (!Number.isInteger(width) || width < 1 || depth.length % width) throw new RangeError('width');
  if (
    rect.length !== 4 ||
    !rect.every(Number.isInteger) ||
    rect[0]! < 0 ||
    rect[1]! < 0 ||
    rect[2]! < rect[0]! ||
    rect[3]! < rect[1]! ||
    rect[2]! >= width ||
    rect[3]! >= depth.length / width
  )
    throw new RangeError('rect');
  if (!(nearest >= 0 && nearest <= 1)) throw new RangeError('nearest');
  for (let y = rect[1]!; y <= rect[3]!; ++y)
    for (let x = rect[0]!; x <= rect[2]!; ++x) if (depth[y * width + x]! >= nearest) return true;
  return false;
}
