/** Column-major joint × inverse bind, returned as two consecutive xyzw vectors. */
export function dualQuaternionFromMatrix(
  matrix: ArrayLike<number>,
  out: Float32Array = new Float32Array(8),
  offset = 0,
): Float32Array {
  if (!Number.isInteger(offset) || offset < 0 || offset + 8 > out.length)
    throw new RangeError('out needs eight floats at offset');
  const invalid = () => {
    throw new RangeError('matrix must be a finite rigid 4×4 transform');
  };
  if (matrix.length !== 16) invalid();
  const m = Array.from(matrix);
  const near = (x: number, y = 0) => Math.abs(x - y) <= 1e-4;
  if (
    !m.every((x) => Number.isFinite(Math.fround(x))) ||
    ![m[3], m[7], m[11], m[15] - 1].every((x) => near(x))
  )
    invalid();
  for (let i = 0; i < 12; i += 4)
    for (let j = i; j < 12; j += 4) {
      if (!near(m[i] * m[j] + m[i + 1] * m[j + 1] + m[i + 2] * m[j + 2], i === j ? 1 : 0)) invalid();
    }
  if (
    !near(
      m[0] * (m[5] * m[10] - m[6] * m[9]) +
        m[1] * (m[6] * m[8] - m[4] * m[10]) +
        m[2] * (m[4] * m[9] - m[5] * m[8]),
      1,
    )
  )
    invalid();
  // Recover the largest component first so half turns do not divide by zero.
  const trace = m[0] + m[5] + m[10];
  const squares = [0, 5, 10].map((i) => 1 + 2 * m[i] - trace).concat(1 + trace);
  const i = squares.indexOf(Math.max(...squares));
  const q = [m[6] - m[9], m[8] - m[2], m[1] - m[4], 1 + trace];
  if (i !== 3) {
    q[3] = q[i];
    for (let j = 0; j < 3; j++) q[j] = j === i ? squares[i] : m[4 * i + j] + m[4 * j + i];
  }
  const length = Math.hypot(...q);
  const [x, y, z, w] = q.map((v) => v / length);
  const [a, b, c] = m.slice(12);
  out.set(
    [
      x,
      y,
      z,
      w,
      (a * w + b * z - c * y) / 2,
      (b * w + c * x - a * z) / 2,
      (c * w + a * y - b * x) / 2,
      -(a * x + b * y + c * z) / 2,
    ],
    offset,
  );
  return out;
}
