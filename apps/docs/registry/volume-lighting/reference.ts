/** What the light grid should hold, summed cell by cell in doubles from the definitions in meta.ts. */
type V3 = [number, number, number];
export interface ReferenceLamp { position: number[]; radius: number; power: number[] }

/** The glow as one lamp. `glow` gives radiance per metre at a cell. */
export function lampReference(size: V3, origin: V3, extent: V3, glow: (q: V3) => V3): ReferenceLamp {
  const cell = extent.map((e, i) => e / size[i]!);
  let weight = 0, second = 0;
  const first = [0, 0, 0], power = [0, 0, 0];
  for (let z = 0; z < size[2]; z++) for (let y = 0; y < size[1]; y++) for (let x = 0; x < size[0]; x++) {
    const light = glow([x, y, z]);
    const w = 0.2126 * light[0] + 0.7152 * light[1] + 0.0722 * light[2];
    weight += w;
    [x, y, z].forEach((v, i) => {
      const at = (v + 0.5) * cell[i]!;
      first[i]! += w * at;
      second += w * at * at;
      power[i]! += light[i]! * cell[0]! * cell[1]! * cell[2]!;
    });
  }
  const middle = first.map((v) => v / weight);
  return { position: middle.map((v, i) => v + origin[i]!), radius: Math.sqrt(second / weight - middle.reduce((s, v) => s + v * v, 0)), power };
}
