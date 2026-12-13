import { it, expect } from 'vitest';
import { init, effect, target } from 'vgpu/node';
import { dualQuaternionFromMatrix as convert } from './dual-quaternion-skinning';
import { reference } from './reference';
import probe from './probe.wgsl';

function joint(angle: number, x = 0, y = 0, z = 0) {
  const c = Math.cos(angle),
    s = Math.sin(angle);
  return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, x, y, z, 1];
}
it('converts translations, quarter and half turns; rejects non-rigid matrices', () => {
  expect([...convert(joint(0, 2))].map((x) => x + 0)).toEqual([0, 0, 0, 1, 1, 0, 0, 0]);
  for (const a of [Math.PI / 2, Math.PI, -2.4]) {
    const q = [...convert(joint(a, 1, 2, 3))];
    const [p] = reference([q], [1], [1, 0, 0]);
    [1 + Math.cos(a), 2 + Math.sin(a), 3].forEach((x, i) => expect(p[i]).toBeCloseTo(x, 5));
  }
  for (const [i, v] of [
    [0, -1],
    [4, 0.3],
    [5, 2],
    [15, 0],
    [13, NaN],
  ]) {
    const m = joint(0);
    m[i] = v;
    expect(() => convert(Object.freeze(m))).toThrow(/matrix/);
  }
  expect(() => convert([])).toThrow(/matrix/);
});

it('recovers arbitrary rigid rotations, including half turns about each principal axis', () => {
  // Rodrigues' formula gives an independent matrix, including the cases where
  // any one of x, y, z or w is the largest quaternion component.
  for (const axis of [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
    [2, -3, 4],
    [-7, 2, 1],
  ]) {
    const [x, y, z] = axis.map((a) => a / Math.hypot(...axis));
    for (const angle of [0, 0.42, -1.9, Math.PI - 1e-7, Math.PI]) {
      const c = Math.cos(angle),
        s = Math.sin(angle),
        d = 1 - c;
      const matrix = [
        c + x * x * d,
        y * x * d + z * s,
        z * x * d - y * s,
        0,
        x * y * d - z * s,
        c + y * y * d,
        z * y * d + x * s,
        0,
        x * z * d + y * s,
        y * z * d - x * s,
        c + z * z * d,
        0,
        3,
        -2,
        7,
        1,
      ];
      const q = [...convert(matrix)];
      for (let i = 0; i < 3; i++) {
        const [point, normal] = reference(
          [q],
          [1],
          [0, 1, 2].map((k) => Number(k === i)),
        );
        for (let k = 0; k < 3; k++) {
          expect(normal[k]).toBeCloseTo(matrix[i * 4 + k], 5);
          expect(point[k]).toBeCloseTo(matrix[i * 4 + k] + matrix[12 + k], 5);
        }
      }
    }
  }
});

it('matches Hamilton products for antipodes, translations and normals; integrates ring areas', async (ctx) => {
  const gpu = await init().catch((e) => {
    if (process.env.VGPU_DOCKER_TEST) throw e;
    ctx.skip(String(e));
  });
  if (!gpu) return;
  try {
    const output = target(gpu, { size: [4, 1], format: 'rgba32float' });
    const pass = effect(gpu, probe);
    async function sample(joints: number[][], weights: number[], point: number[]) {
      pass.set({
        data: {
          joints: joints.map((q) => ({ real: q.slice(0, 4), dual: q.slice(4) })),
          weights,
          point: [...point, 0],
        },
      });
      pass.draw({ target: output });
      const values = await output.color.readFloats({ mipLevel: 0, region: 'all' });
      reference(joints, weights, point).forEach((row, i) =>
        row.forEach((x, k) => expect(values[4 * i + k]).toBeCloseTo(x, 4)),
      );
      return values[0] ** 2 + values[1] ** 2;
    }
    const joints = [joint(0), joint(1, 2, 3, 4), joint(-2, 1, 0, 3), joint(2.8, -2, 5, 1)].map((m) => [
      ...convert(m),
    ]);
    joints[1] = joints[1].map((x) => -x);
    for (const weights of [
      [0, 0, 0, 0],
      [0, 1, 0, 0],
      [0.1, 0.2, 0.3, 0.4],
      [0.5, 0.5, 0, 0],
      [-1, 0, 1, 0],
    ])
      await sample(joints, weights, [0.5, -1, 2]);
    const twist = [...convert(joint((5 * Math.PI) / 6))];
    let dq = 0,
      linear = 0;
    for (let i = 0; i <= 64; i++) {
      const t = i / 64,
        w = (i === 0 || i === 64 ? 0.5 : 1) / 64;
      dq += w * (await sample([joints[0], twist, twist, twist], [1 - t, t, 0, 0], [1, 0, t]));
      linear += w * ((1 - t + t * Math.cos((5 * Math.PI) / 6)) ** 2 + (t * 0.5) ** 2);
    }
    console.log({ dq, linear });
    expect(Math.abs(dq - 1)).toBeLessThan(1e-5);
    expect(linear).toBeLessThan(0.38);
    pass.dispose();
  } finally {
    gpu.dispose();
  }
});

it('writes only the requested joint and leaves the palette intact on errors', () => {
  const out = new Float32Array(16).fill(2);
  const matrix = joint(0.8, 1, 2, 3);
  expect(convert(matrix, out, 8)).toBe(out);
  expect(out.slice(8)).toEqual(convert(matrix));
  expect(out.slice(0, 8).every((x) => x === 2)).toBe(true);
  const before = out.slice();
  expect(() => convert(matrix, out, 9)).toThrow(/offset/);
  expect(() => convert([], out)).toThrow(/matrix/);
  expect(out).toEqual(before);
});
