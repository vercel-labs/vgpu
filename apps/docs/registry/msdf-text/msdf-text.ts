export interface MsdfBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
export interface MsdfAtlas {
  atlas: { width: number; height: number; yOrigin?: string };
  metrics: { lineHeight: number };
  glyphs: readonly { unicode: number; advance: number; planeBounds?: MsdfBounds; atlasBounds?: MsdfBounds }[];
  kerning?: readonly { unicode1: number; unicode2: number; advance: number }[];
}
export interface MsdfQuad {
  unicode: number;
  x: number;
  y: number;
  width: number;
  height: number;
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}
function check(ok: boolean, field: string) {
  if (!ok) throw new RangeError(`Invalid ${field}`);
}
function positive(x: number) {
  return Number.isFinite(x) && x > 0;
}
function bounds(b: MsdfBounds) {
  return (
    Number.isFinite(b.left) &&
    Number.isFinite(b.top) &&
    positive(b.right - b.left) &&
    positive(b.bottom - b.top)
  );
}
/** Top-origin atlas; position the first baseline at (0,0), then advance down for LF. */
export function msdfLayout(atlas: MsdfAtlas, text: string, size = 16): MsdfQuad[] {
  return layout(atlas, text, size).out;
}
/** Advance widths in pixels, including trailing spaces and empty lines. */
export function msdfMeasure(atlas: MsdfAtlas, text: string, size = 16): number[] {
  return layout(atlas, text, size).widths;
}
function layout(atlas: MsdfAtlas, text: string, size: number) {
  const widths: number[] = [];
  check((atlas.atlas.yOrigin ?? 'top') === 'top', 'atlas.yOrigin: expected top');
  const { width, height } = atlas.atlas;
  check(positive(size), 'size');
  check(positive(width) && positive(height), 'atlas dimensions');
  check(positive(atlas.metrics.lineHeight), 'metrics.lineHeight');
  const glyphs = new Map<number, MsdfAtlas['glyphs'][number]>();
  for (const glyph of atlas.glyphs) {
    const { unicode, advance, planeBounds: p, atlasBounds: a } = glyph;
    check(
      Number.isInteger(unicode) && unicode >= 0 && unicode <= 0x10ffff && !glyphs.has(unicode),
      'glyph.unicode',
    );
    check(Number.isFinite(advance), 'glyph.advance');
    if (a || p) {
      check(!!p && bounds(p), 'glyph.planeBounds');
      check(
        !!a && bounds(a) && a.left >= 0 && a.top >= 0 && a.right <= width && a.bottom <= height,
        'glyph.atlasBounds',
      );
    }
    glyphs.set(unicode, glyph);
  }
  const pairs = new Map<string, number>();
  for (const k of atlas.kerning ?? []) {
    check(
      Number.isFinite(k.advance) && Number.isInteger(k.unicode1) && Number.isInteger(k.unicode2),
      'kerning',
    );
    pairs.set(`${k.unicode1}:${k.unicode2}`, k.advance);
  }
  const out: MsdfQuad[] = [];
  let x = 0,
    y = 0,
    prev = -1;
  for (const char of text.replace(/\r\n?/g, '\n')) {
    if (char === '\n') {
      widths.push(x);
      prev = -1;
      x = 0;
      y += size * atlas.metrics.lineHeight;
      continue;
    }
    const unicode = char.codePointAt(0)!;
    const glyph = glyphs.get(unicode);
    if (!glyph) throw new RangeError(`Missing glyph.unicode ${unicode}`);
    x += size * (pairs.get(`${prev}:${unicode}`) ?? 0);
    const { planeBounds: p, atlasBounds: a } = glyph;
    if (p && a)
      out.push({
        unicode,
        x: x + p.left * size,
        y: y + p.top * size,
        width: (p.right - p.left) * size,
        height: (p.bottom - p.top) * size,
        u0: a.left / width,
        v0: a.top / height,
        u1: a.right / width,
        v1: a.bottom / height,
      });
    prev = unicode;
    x += size * glyph.advance;
  }
  widths.push(x);
  return { out, widths };
}
