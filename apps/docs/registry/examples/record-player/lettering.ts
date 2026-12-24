/** Straight strokes on a grid four wide and six high; `|` lifts the pen. */
const glyphs: Record<string, string> = {
  A: '00 04 26 44 40|02 42',
  B: '00 06 36 45 44 33 03|33 42 41 30 00',
  C: '45 36 16 05 01 10 30 41',
  D: '00 06 26 44 42 20 00',
  E: '46 06 00 40|03 33',
  G: '45 36 16 05 01 10 30 41 43 23',
  H: '00 06|40 46|03 43',
  I: '00 06',
  L: '06 00 40',
  N: '00 06 40 46',
  O: '16 05 01 10 30 41 45 36 16',
  P: '00 06 36 45 44 33 03',
  R: '00 06 36 45 44 33 03|23 40',
  S: '45 36 16 05 04 13 33 42 41 30 10 01',
  T: '06 46|26 20',
  U: '06 01 10 30 41 46',
  V: '06 20 46',
  W: '06 10 24 30 46',
  '1': '04 16 10',
  '3': '05 16 36 45 44 33 13|33 42 41 30 10 01',
  '/': '00 46',
};
export interface Line {
  text: string;
  /** Middle of the line, in map coordinates with v downward. */
  at: readonly [number, number];
  height: number;
  /** Extra room between letters, in letter widths. */
  spacing?: number;
}

/** The strokes of some lines of text as start and end points, ready for passes/paint.wgsl. */
export function lettering(lines: readonly Line[]) {
  const strokes: number[] = [];
  for (const { text, at, height, spacing = 0.35 } of lines) {
    const unit = height / 6;
    const width = (c: string) => (c === ' ' ? 2.6 : c === 'I' ? 0 : c === '1' ? 1 : 4) * unit;
    const gap = (1 + 4 * spacing) * unit;
    const total = [...text].reduce((sum, c) => sum + width(c) + gap, -gap);
    let x = at[0] - total / 2;
    for (const c of text) {
      for (const run of glyphs[c]?.split('|') ?? []) {
        const points = run.split(' ').map((p) => [x + Number(p[0]) * unit, at[1] + height / 2 - Number(p[1]) * unit]);
        for (let i = 0; i + 1 < points.length; i++) strokes.push(...points[i]!, ...points[i + 1]!);
      }
      if (c !== ' ' && !glyphs[c]) throw new RangeError(`lettering: no glyph for ${c}`);
      x += width(c) + gap;
    }
  }
  return Float32Array.from(strokes);
}
