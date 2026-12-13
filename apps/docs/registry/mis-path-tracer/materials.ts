type RGB = readonly [number, number, number];

/** A MisMaterial is five vec4 slots. Pass one normal for a flat face or three for a smooth one. */
export function misMaterialRecord(
  colour: RGB,
  roughness: number,
  a: RGB,
  b: RGB = a,
  c: RGB = a,
  emission: RGB = [0, 0, 0],
) {
  function triple(name: string, v: RGB) {
    if (!Array.isArray(v) || v.length !== 3 || !v.every((x) => Number.isFinite(Math.fround(x))))
      throw new RangeError(`misMaterialRecord: ${name}`);
  }
  triple('colour', colour);
  triple('emission', emission);
  if (colour.some((x) => x < 0 || x > 1)) throw new RangeError('misMaterialRecord: colour');
  if (emission.some((x) => x < 0)) throw new RangeError('misMaterialRecord: emission');
  if (roughness !== 0 && !(roughness >= 0.05 && roughness <= 1 && Number.isFinite(roughness)))
    throw new RangeError('misMaterialRecord: roughness');
  function normal(name: string, n: RGB) {
    triple(name, n);
    const length = Math.hypot(...n);
    if (!length) throw new RangeError(`misMaterialRecord: normal ${name}`);
    return [n[0] / length, n[1] / length, n[2] / length, 0];
  }
  return new Float32Array([
    ...colour,
    roughness,
    ...emission,
    0,
    ...normal('a', a),
    ...normal('b', b),
    ...normal('c', c),
  ]);
}
