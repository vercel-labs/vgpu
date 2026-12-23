// A square grid over the floor, dense in the middle and coarse towards the edge.
const REACH = 16.0;
const DENSE = 0.22;
export fn floorPoint(cell: vec2f, grid: u32) -> vec2f {
  let u = 2.0 * cell / f32(grid - 1u) - 1.0;
  return REACH * (DENSE * u + (1.0 - DENSE) * u * u * u);
}
// The inverse of the cubic above, by Newton's method from a close first guess.
export fn floorCell(point: vec2f, grid: u32) -> vec2f {
  let x = point / REACH;
  var u = sign(x) * min(abs(x) / DENSE, pow(abs(x) / (1.0 - DENSE) + 1e-9, vec2f(1.0 / 3.0)));
  for (var i = 0; i < 5; i++) {
    u -= (DENSE * u + (1.0 - DENSE) * u * u * u - x) / (DENSE + 3.0 * (1.0 - DENSE) * u * u);
  }
  return (u + 1.0) * 0.5 * f32(grid - 1u);
}
