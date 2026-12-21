// Independent double precision oracle: no cells, boundaries or ordering assumptions.
export function spatialHashNeighbours(points: Float32Array, i: number, radius: number): number[] {
  const result: number[] = [];
  for (let j = 0; j < points.length / 4; j++) {
    if (j === i) continue;
    let squared = 0;
    for (let k = 0; k < 3; k++) squared += (points[4*i+k]! - points[4*j+k]!) ** 2;
    if (squared <= radius * radius) result.push(j);
  }
  return result;
}
