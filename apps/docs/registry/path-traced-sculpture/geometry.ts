import { buildSahBvh } from '../sah-bvh/sah-bvh';
type V = [number, number, number];
function sub(a: V, b: V): V {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function cross(a: V, b: V): V {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function unit(a: V): V {
  const length = Math.hypot(...a);
  if (!(length > 0)) throw new Error('fold: degenerate normal');
  return [a[0] / length, a[1] / length, a[2] / length];
}

// This asset has a single glTF triangle strip, tightly packed xyz followed by u16 indices.
export function decodeFold(bytes: ArrayBuffer) {
  const data = new DataView(bytes);
  if (
    bytes.byteLength < 28 ||
    data.getUint32(0, true) !== 0x46546c67 ||
    data.getUint32(4, true) !== 2 ||
    data.getUint32(8, true) !== bytes.byteLength
  )
    throw new Error('fold: invalid GLB');
  const length = data.getUint32(12, true);
  const asset = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, length)));
  const [pos, idx] = asset.accessors;
  const binary = 28 + length;
  if (
    asset.meshes[0].primitives[0].mode !== 5 ||
    pos.componentType !== 5126 ||
    idx.componentType !== 5123 ||
    asset.bufferViews[1].byteOffset !== pos.count * 12 ||
    binary + 12 * pos.count + 2 * idx.count !== bytes.byteLength
  )
    throw new Error('fold: unexpected strip layout');
  const points = new Float32Array(bytes, binary, pos.count * 3);
  const strip = new Uint16Array(bytes, binary + points.byteLength, idx.count);
  const vertices: V[] = [];
  const normals: V[] = [];
  const faces: V[] = [];
  if (!points.every(Number.isFinite)) throw new Error('fold: nonfinite position');
  for (let i = 0; i < points.length; i += 3) {
    vertices.push([points[i]!, points[i + 1]! + 0.799, points[i + 2]!]);
    normals.push([0, 0, 0]);
  }
  for (let i = 2; i < strip.length; i++) {
    const a = strip[i - 2 + (i & 1)]!,
      b = strip[i - 1 - (i & 1)]!,
      c = strip[i]!;
    if (a === b || b === c || c === a) continue;
    if (Math.max(a, b, c) >= vertices.length) throw new Error('fold: invalid index');
    const face: V = [a, b, c];
    faces.push(face);
    const n = cross(sub(vertices[b]!, vertices[a]!), sub(vertices[c]!, vertices[a]!));
    for (const j of face) {
      const v = normals[j]!;
      v[0] += n[0];
      v[1] += n[1];
      v[2] += n[2];
    }
  }
  return { vertices, normals: normals.map(unit), faces };
}

export function galleryGeometry(bytes: ArrayBuffer) {
  const fold = decodeFold(bytes);
  const count = fold.faces.length + 28;
  const triangles = new Float32Array(count * 12),
    materials = new Float32Array(count * 20),
    positions = new Float32Array(count * 9);
  let id = 0;
  const black: V = [0, 0, 0];
  function triangle(a: V, b: V, c: V, colour: V, roughness: number, emission: V, ns?: V[]) {
    const n = ns?.[0] ?? unit(cross(sub(b, a), sub(c, a)));
    positions.set([...a, ...b, ...c], 9 * id);
    triangles.set([...a, 0, ...b, 0, ...c, 0], 12 * id);
    materials.set([...colour, roughness, ...emission, 0, ...n, 0, ...(ns?.[1] ?? n), 0, ...(ns?.[2] ?? n), 0], 20 * id);
    id++;
  }
  function panel(origin: V, u: V, v: V, colour: V, emission: V = black) {
    const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
    const b = add(origin, u),
      c = add(b, v),
      d = add(origin, v);
    triangle(origin, b, c, colour, 0, emission);
    triangle(origin, c, d, colour, 0, emission);
  }
  // Indirect daylight from camera left and a narrow warm rim at the rear right.
  panel([-2.95, 1.65, 1.48], [0, 0, 3.6], [0, 2.65, 0], black, [6.5, 7.1, 8]);
  panel([2.65, 2.55, -1.65], [0, 0, 0.55], [0, 1.22, 0], black, [19, 9, 3.5]);
  const plaster: V = [0.53, 0.47, 0.4];
  panel([-3, 0, -2.5], [6, 0, 0], [0, 4.6, 0], plaster);
  panel([-3, 0, 6], [6, 0, 0], [0, 4.6, 0], [0.18, 0.15, 0.13]);
  panel([-3, 0, -2.5], [0, 0, 8.5], [0, 4.6, 0], [0.44, 0.52, 0.56]);
  panel([3, 0, -2.5], [0, 0, 8.5], [0, 4.6, 0], [0.42, 0.115, 0.055]);
  panel([-3, 0, -2.5], [6, 0, 0], [0, 0, 8.5], [0.21, 0.18, 0.145]);
  panel([-3, 4.6, -2.5], [6, 0, 0], [0, 0, 8.5], [0.69, 0.68, 0.62]);
  const stone: V = [0.69, 0.65, 0.56];
  for (const s of [-1, 1]) {
    panel([s * 1.04, 0, -0.86], [0, 0.8, 0], [0, 0, 1.72], stone);
    panel([-1.04, 0, 0.86 * s], [2.08, 0, 0], [0, 0.8, 0], stone);
    panel([-1.04, s > 0 ? 0.8 : 0.001, -0.86], [2.08, 0, 0], [0, 0, 1.72], stone);
  }
  for (const [a, b, c] of fold.faces)
    triangle(fold.vertices[a]!, fold.vertices[b]!, fold.vertices[c]!, [0.88, 0.54, 0.24], 0.23, black, [
      fold.normals[a]!,
      fold.normals[b]!,
      fold.normals[c]!,
    ]);
  if (id !== count) throw new Error('gallery: triangle count mismatch');
  const tree = buildSahBvh(
    positions,
    Uint32Array.from({ length: count * 3 }, (_, i) => i),
  );
  return { ...tree, triangles, materials };
}
