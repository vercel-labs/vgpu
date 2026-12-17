import { expect, it } from 'vitest';
import model from './demo/bee.json';

it('keeps the shell, solid and wing ranges separate and bakes static contacts only', () => {
  const vertices = Buffer.from(model.vertices, 'base64');
  const indices = Buffer.from(model.indices, 'base64');
  const groups = [new Set<number>(), new Set<number>(), new Set<number>()];
  let contacts = 0;
  let triangleKind = -1;
  for (const end of [model.fur, model.opaque, indices.length / 2]) expect(end % 3).toBe(0);
  for (let i = 0; i < indices.length / 2; i++) {
    const offset = 16 * indices.readUInt16LE(2 * i);
    const kind = vertices.readInt16LE(offset + 6);
    if (i % 3 === 0) triangleKind = kind;
    else if (kind !== triangleKind) throw new Error('A triangle crosses materials');
    const group = i < model.fur ? 0 : i < model.opaque ? 1 : 2;
    groups[group]!.add(kind);
    const ao = vertices.readInt8(offset + 11);
    if (group === 2 && ao !== 127) throw new Error('Moving wing carries baked occlusion');
    if (group === 0 && ao < 100) contacts++;
  }
  expect(groups.map((set) => [...set])).toEqual([[0, 1], [2, 3, 4, 5, 6], [7]]);
  expect(contacts).toBeGreaterThan(0);
});
