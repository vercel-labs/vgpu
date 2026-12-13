/** Endpoints with their quadratic control between them, in em, y up. */
export type GlyphCurve = readonly [number, number, number, number, number, number];

/** Headers (absolute word offset, length) precede the curve index lists. */
export function glyphBuffers(curves: readonly GlyphCurve[], count = 16, pad = 0) {
  if (!Number.isFinite(pad) || pad < 0) throw new RangeError('pad must be finite and nonnegative');
  if (!Number.isInteger(count) || count < 1 || count > 16) throw new RangeError('count must be 1–16');
  if (!curves.length) throw new RangeError('curves cannot be empty');
  const bounds: [number,number,number,number] = [Infinity,Infinity,-Infinity,-Infinity];
  const data = new Float32Array(curves.length*6);
  for (const [i, curve] of curves.entries()) {
    if (curve?.length !== 6) throw new RangeError(`curves[${i}] needs three points`);
    for (let j = 0; j < 6; j++) {
      const v = curve[j]!;
      if (!Number.isFinite(v) || Math.abs(v)>16384) throw new RangeError(`curves[${i}][${j}] out of range`);
      const f = Math.fround(v);
      data[6*i+j] = f;
      const axis = j%2;
      bounds[axis] = Math.min(bounds[axis]!, f);
      bounds[axis+2] = Math.max(bounds[axis+2]!, f);
    }
  }
  if (bounds[0] === bounds[2] || bounds[1] === bounds[3]) throw new RangeError('curves require 2D extent');
  const words = Array<number>(count*4).fill(0);
  for (let band = 0; band < count*2; band++) {
    const axis = band < count ? 1 : 0;
    const origin = bounds[axis];
    const width = (bounds[axis+2]!-origin)/count;
    const lo = origin + (band%count)*width;
    const start = words.length;
    // Control hull bounds are conservative. Include both sides at a join.
    for (let i = 0; i < curves.length; i++) {
      const j = i*6+axis;
      const a = data[j]!, b = data[j+2]!, c = data[j+4]!;
      if (Math.max(a,b,c) >= lo-pad && Math.min(a,b,c) <= lo+width+pad) words.push(i);
    }
    words[band*2] = start;
    words[band*2+1] = words.length-start;
  }
  return {curves:data, bands:new Uint32Array(words), bounds, count};
}
