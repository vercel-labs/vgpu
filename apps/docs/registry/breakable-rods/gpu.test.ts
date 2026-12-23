import { frame, init, type Gpu } from 'vgpu/node';
import { expect, it, type TestContext } from 'vitest';
import { sawn, tower } from './demo/tower';
import { breakableRodsPlan, breakableRodsSkin, createBreakableRods, type BreakableRods } from './breakable-rods';

const STEP = 1 / 60;
async function open(ctx: TestContext) {
  return init().catch((error) => {
    if (process.env.VGPU_DOCKER_TEST) throw error;
    return ctx.skip(String(error));
  });
}
/** A straight rod from a to b, points 5 cm apart. */
function rod(a: readonly number[], b: readonly number[], radius = 0.01) {
  const n = Math.round(Math.hypot(...a.map((v, i) => v - b[i]!)) / 0.05) + 1;
  return Array.from({ length: n }, (_, k) => [...a.map((v, i) => v + ((b[i]! - v) * k) / (n - 1)), radius]);
}
const build = (...rods: number[][][]) => ({ points: Float32Array.from(rods.flat(2)), counts: rods.map((r) => r.length) });
/** Two posts with a beam laid across their tops. */
const gate = () => build(rod([-0.5, 0, 0], [-0.5, 1, 0]), rod([0.5, 0, 0], [0.5, 1, 0]), rod([-0.7, 1, 0.025], [0.7, 1, 0.025]));
async function run(gpu: Gpu, rods: BreakableRods, steps: number) {
  for (let i = 1; i <= steps; i++) {
    frame(gpu, (f) => rods.encode(f, STEP));
    if (i % 10 === 0) await gpu.settled();
  }
}
const read = async (buffer: { read(): Promise<ArrayBuffer> }) => new Float32Array(await buffer.read());
const joined = async (rods: BreakableRods) => {
  const texels = await rods.shown.readFloats({ mipLevel: 0, region: 'all' });
  return Array.from({ length: rods.count }, (_, i) => texels[4 * (512 * Math.floor(i / 256) + (i % 256)) + 3]!);
};

it('ties rods where they touch, both ways, and counts the way down', () => {
  const { points, counts } = gate(), plan = breakableRodsPlan(points, counts);
  expect(plan.spacing).toBeCloseTo(0.05, 5);
  expect(plan.loose).toBe(0);
  let ties = 0;
  for (let i = 0; i < plan.count; i++) for (let k = 2; k < 8; k++) {
    const j = plan.links[8 * i + k]!;
    if (j === 0xffffffff) continue;
    ties++;
    expect([...plan.links.subarray(8 * j + 2, 8 * j + 8)]).toContain(i);
    expect(Math.hypot(...[0, 1, 2].map((a) => points[4 * i + a]! - points[4 * j + a]!))).toBeLessThanOrEqual(0.04001);
  }
  expect(ties).toBeGreaterThanOrEqual(4);
  // The foot of a post, and its top twenty points up.
  expect([plan.steps[0], plan.steps[2 * 20]]).toEqual([0, 20]);
  const floating = build(rod([0, 0, 0], [0, 1, 0]), rod([1, 0.5, 0], [1, 1, 0]));
  expect(breakableRodsPlan(floating.points, floating.counts).loose).toBe(11);
  expect(() => breakableRodsPlan(points, [3])).toThrow(/counts must be whole numbers that add up/);
  expect(() => breakableRodsPlan(points.map((v, i) => (i === 5 ? NaN : v)), counts)).toThrow(/points must be finite/);
});

it('wraps rods in a skin whose rings meet halfway', () => {
  const { points, counts } = gate(), skin = breakableRodsSkin(points, counts, { sides: 5 });
  expect(skin.pieces.length).toBe(3 * 5 * points.length / 4);
  const at = (v: number) => [...skin.positions.subarray(3 * v, 3 * v + 3)];
  // Last ring of the first point, first ring of the second.
  for (let k = 0; k < 5; k++) at(10 + k).forEach((v, a) => expect(v).toBeCloseTo(at(15 + k)[a]!, 6));
  expect(Math.max(...skin.indices)).toBeLessThan(skin.pieces.length);
  expect(() => breakableRodsSkin(points, counts, { sides: 2 })).toThrow(/sides must be/);
});

it('stands exactly still, holds on through one post, and falls with gravity once both are cut', async (ctx) => {
  const gpu = await open(ctx);
  try {
    const { points, counts } = gate(), rods = await createBreakableRods(gpu, { points, counts, drag: 0, gap: 0.001 });
    await run(gpu, rods, 30);
    const still = await read(rods.places);
    for (let i = 0; i < still.length; i++) expect(still[i]).toBe(i % 4 === 3 ? -1 : points[i]);
    const strength = new Float32Array(rods.count).fill(1);
    strength[8] = 0;
    rods.strength.write(strength);
    await run(gpu, rods, 60);
    // Cut 0.4 m up, the rest of that post hangs from the beam.
    expect((await read(rods.places)).filter((_, i) => i % 4 === 3).every((w) => w === -1)).toBe(true);
    strength[21 + 8] = 0;
    rods.strength.write(strength);
    // Until it lets go, then a fifth of a second of flight: too short to land.
    let speed = 0, places = still;
    for (let i = 0; i < 60 && speed < 1.9; i++) {
      await run(gpu, rods, 1);
      speed = -(await read(rods.speeds))[4 * 50 + 1]!;
      places = await read(rods.places);
    }
    const fallen = points[4 * 50 + 1]! - places[4 * 50 + 1]!;
    expect(speed).toBeGreaterThan(1.9);
    // The gap is tiny here, so nothing lands on the stumps. v² = 2 g s, within what four steps a frame can do.
    expect(speed ** 2 / (2 * 9.81 * fallen)).toBeGreaterThan(0.93);
    expect(speed ** 2 / (2 * 9.81 * fallen)).toBeLessThan(1.07);
    // Below the cuts the posts still stand.
    for (const i of [0, 8, 21, 29]) expect(places[4 * i + 3]).toBe(-1);
    rods.dispose();
  } finally { gpu.dispose(); }
}, 60_000);

it('swings a beam from one tie and turns height into speed', async (ctx) => {
  const gpu = await open(ctx);
  try {
    // With no overhang allowed the beam comes loose at once, but its end stays tied to the top of the post.
    const { points, counts } = build(rod([0, 0, 0], [0, 1.2, 0]), rod([0, 1.2, 0.02], [0.6, 1.2, 0.02]));
    const rods = await createBreakableRods(gpu, { points, counts, overhang: 0, drag: 0 });
    let speeds = new Float32Array(), places = points;
    const mean = (f: (i: number) => number) => { let sum = 0; for (let i = 25; i < rods.count; i++) sum += f(i); return sum / (rods.count - 25); };
    const fallen = () => mean((i) => points[4 * i + 1]! - places[4 * i + 1]!);
    for (let i = 0; i < 40 && fallen() < 0.2; i++) { await run(gpu, rods, 1); places = await read(rods.places); speeds = await read(rods.speeds); }
    expect(fallen()).toBeGreaterThan(0.2);
    // Still hanging by its end, which turns around the post 2 cm away; whole, and turned past 35 degrees.
    expect(Math.hypot(...[0, 1, 2].map((a) => places[4 * 25 + a]! - points[4 * 25 + a]!))).toBeLessThan(0.05);
    expect((await joined(rods)).filter((w) => w < 1)).toHaveLength(2);
    expect((places[4 * 25 + 1]! - places[4 * rods.count - 3]!) / 0.6).toBeGreaterThan(0.58);
    // ½ v² against g h. The tie's damper takes a little.
    const energy = mean((i) => 0.5 * (speeds[4 * i]! ** 2 + speeds[4 * i + 1]! ** 2 + speeds[4 * i + 2]! ** 2)) / (9.81 * fallen());
    expect(energy).toBeGreaterThan(0.85);
    expect(energy).toBeLessThan(1.05);
    rods.dispose();
  } finally { gpu.dispose(); }
}, 60_000);

it('finds what is cut off exactly as a walk up from the ground does', async (ctx) => {
  const gpu = await open(ctx);
  try {
    // A thicket: random rods through a small space, some of them on the ground.
    let seed = 7;
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const thicket = build(...Array.from({ length: 60 }, (_, i) => {
      const a = [random(), i % 4 ? random() : 0, random()], d = [random() - 0.5, random(), random() - 0.5], l = Math.hypot(...d);
      return rod(a, a.map((v, k) => v + (0.6 * d[k]!) / l), 0.02);
    }));
    const { points, counts } = thicket, plan = breakableRodsPlan(points, counts);
    const rods = await createBreakableRods(gpu, { points, counts, gravity: [0, 0, 0] });
    const strength = Float32Array.from({ length: rods.count }, () => (random() < 0.12 ? 0 : 1));
    rods.strength.write(strength);
    await run(gpu, rods, 80);
    const next = new Array<boolean>(rods.count).fill(false), front: number[] = [];
    for (let i = 0; i < rods.count; i++) if (plan.steps[2 * i] === 0) { next[i] = true; front.push(i); }
    for (let i; (i = front.pop()) !== undefined;) {
      const around: number[] = [];
      if (i < plan.links[8 * i + 1]! && strength[i]! > 0) around.push(i + 1);
      if (i > plan.links[8 * i]! && strength[i - 1]! > 0) around.push(i - 1);
      for (let k = 2; k < 8; k++) { const j = plan.links[8 * i + k]!; if (j !== 0xffffffff && strength[i]! > 0 && strength[j]! > 0) around.push(j); }
      for (const j of around) if (!next[j]) { next[j] = true; front.push(j); }
    }
    const places = await read(rods.places), stands = next.map((_, i) => places[4 * i + 3] === -1);
    expect(stands).toEqual(next);
    const count = next.filter(Boolean).length;
    expect(count).toBeGreaterThan(0.2 * rods.count);
    expect(count).toBeLessThan(0.9 * rods.count);
    rods.dispose();
  } finally { gpu.dispose(); }
}, 60_000);

it('lands, comes to rest in a pile, keeps its lengths, and can be rebuilt', async (ctx) => {
  const gpu = await open(ctx);
  try {
    // Crossed layers of loose rods in the air.
    const stack = build(...Array.from({ length: 48 }, (_, i) => {
      const layer = Math.floor(i / 6), x = 0.09 * (i % 6) - 0.22, y = 0.3 + 0.06 * layer;
      return layer % 2 ? rod([x, y, -0.25], [x, y, 0.25]) : rod([-0.25, y, x], [0.25, y, x]);
    }));
    const { points, counts } = stack, rods = await createBreakableRods(gpu, { points, counts, tie: 0, span: 1000 });
    await run(gpu, rods, 240);
    const places = await read(rods.places), speeds = await read(rods.speeds), whole = await joined(rods);
    let low = Infinity, high = 0, quick = 0, most = 0;
    for (let i = 0; i < rods.count; i++) {
      low = Math.min(low, places[4 * i + 1]!);
      high = Math.max(high, places[4 * i + 1]!);
      if (Math.hypot(speeds[4 * i]!, speeds[4 * i + 1]!, speeds[4 * i + 2]!) > 0.1) quick++;
      if (whole[i]! < 1) continue;
      const far = (q: Float32Array) => Math.hypot(...[0, 1, 2].map((a) => q[4 * i + a]! - q[4 * i + 4 + a]!));
      const stretch = Math.abs(far(places) / far(points) - 1);
      most = Math.max(most, stretch);
    }
    // Rigid: not a joint is longer or shorter than it was built.
    expect(most).toBeLessThan(1e-3);
    expect(low).toBeGreaterThan(0.008);
    expect(quick / rods.count).toBeLessThan(0.02);
    // Nearly all of it lies perfectly still, not trembling.
    let still = 0;
    for (let i = 0; i < rods.count; i++) if (Math.hypot(speeds[4 * i]!, speeds[4 * i + 1]!, speeds[4 * i + 2]!) === 0) still++;
    expect(still / rods.count).toBeGreaterThan(0.9);
    // At rest it stays put: nothing crawls out of the pile.
    await run(gpu, rods, 240);
    const later = await read(rods.places);
    let crept = 0;
    for (let i = 0; i < rods.count; i++) crept = Math.max(crept, Math.hypot(...[0, 1, 2].map((a) => later[4 * i + a]! - places[4 * i + a]!)));
    expect(crept).toBeLessThan(0.05);
    // Eight layers do not end up flat on the ground.
    expect(high).toBeGreaterThan(0.12);
    rods.reset();
    await run(gpu, rods, 1);
    const again = await read(rods.places);
    for (let i = 0; i < again.length; i += 4) expect(Math.abs(again[i + 1]! - points[i + 1]!)).toBeLessThan(0.01);
    rods.dispose();
  } finally { gpu.dispose(); }
}, 60_000);

it('brings a whole tower down once it is sawn through, with nothing left hanging', async (ctx) => {
  const gpu = await open(ctx);
  try {
    const { points, counts } = tower(), rods = await createBreakableRods(gpu, { points, counts, tie: 0.028, overhang: 1.3, span: 14, gap: 0.045 });
    expect(breakableRodsPlan(points, counts, { tie: 0.028 }).loose).toBe(0);
    await run(gpu, rods, 10);
    expect((await read(rods.places)).filter((_, i) => i % 4 === 3).every((w) => w === -1)).toBe(true);
    // A quarter at a time, as on its page.
    for (const quarters of [1, 2, 3, 4]) {
      rods.strength.write(sawn(points, quarters));
      await run(gpu, rods, quarters < 4 ? 45 : 260);
    }
    const places = await read(rods.places);
    let high = 0, sum = 0, was = 0, loose = 0;
    for (let i = 0; i < rods.count; i++) if (places[4 * i + 3]! >= 0) { high = Math.max(high, places[4 * i + 1]!); sum += places[4 * i + 1]!; was += points[4 * i + 1]!; loose++; }
    expect(loose).toBeGreaterThan(0.8 * rods.count);
    // It stood 3.6 m tall.
    expect(high).toBeLessThan(1.7);
    expect(sum / was).toBeLessThan(0.35);
    rods.dispose();
  } finally { gpu.dispose(); }
}, 120_000);

it('drops what reaches out too far, and snaps weak wood where sound wood holds', async (ctx) => {
  const gpu = await open(ctx);
  try {
    const crane = build(rod([0, 0, 0], [0, 1, 0]), rod([0, 1, 0.02], [1.5, 1, 0.02]));
    const rods = await createBreakableRods(gpu, { ...crane, overhang: 0.82, span: 1000 });
    await run(gpu, rods, 40);
    const places = await read(rods.places);
    for (let i = 21; i < rods.count; i++) expect(places[4 * i + 3] === -1).toBe(crane.points[4 * i]! <= 0.82);
    expect(places[4 * rods.count - 3]!).toBeLessThan(0.97);
    rods.dispose();
    // A low post under the end of the beam, for it to land on.
    const anvil = build(rod([0, 0, 0], [0, 1, 0]), rod([0, 1, 0.02], [1.5, 1, 0.02]), rod([1.3, 0, 0.02], [1.3, 0.5, 0.02]));
    /** The same crane with other wood or other joints: how far out it still stands, and how many joints broke. */
    const after = async (level: number, span: number) => {
      const r = await createBreakableRods(gpu, { ...anvil, overhang: 0.82, span });
      r.strength.write(new Float32Array(r.count).fill(level));
      await run(gpu, r, 90);
      const held = await read(r.places), cut = (await joined(r)).filter((w) => w < 1).length - 3;
      r.dispose();
      return { cut, reach: Math.max(...Array.from({ length: 52 }, (_, i) => (held[4 * i + 3] === -1 ? anvil.points[4 * i]! : 0))) };
    };
    const sound = await after(1, 1000), weak = await after(0.05, 1000), brittle = await after(1, 0.5);
    // Sound wood breaks once, where its support ends. Brittle wood breaks again on the post it lands on.
    expect(sound.cut).toBe(1);
    expect(sound.reach).toBeCloseTo(0.8, 5);
    // 0.82 (0.4 + 0.6 · 0.05) = 0.353 m, so the last point that stands is the one at 0.35.
    expect(weak.reach).toBeCloseTo(0.35, 5);
    expect(brittle.cut).toBeGreaterThan(1);
  } finally { gpu.dispose(); }
}, 60_000);

it('falls in weak gravity too, instead of taking a slow start for rest', async (ctx) => {
  const gpu = await open(ctx);
  try {
    const { points, counts } = build(rod([0, 1, 0], [0.5, 1, 0]));
    const rods = await createBreakableRods(gpu, { points, counts, drag: 0, gravity: [0, -1, 0] });
    await run(gpu, rods, 60);
    // Half a metre in the first second, and it is still in the air.
    expect(1 - (await read(rods.places))[1]!).toBeCloseTo(0.5, 1);
    rods.dispose();
  } finally { gpu.dispose(); }
}, 60_000);

it('comes back whole when it is reset in the middle of a frame', async (ctx) => {
  const gpu = await open(ctx);
  try {
    const { points, counts } = gate(), rods = await createBreakableRods(gpu, { points, counts });
    const cut = new Float32Array(rods.count).fill(1);
    cut[8] = cut[21 + 8] = 0;
    rods.strength.write(cut);
    await run(gpu, rods, 90);
    expect((await read(rods.places)).some((w, i) => i % 4 === 3 && w === 0)).toBe(true);
    // Steps encoded before the reset reach the GPU after everything the reset writes.
    frame(gpu, (f) => { rods.encode(f, STEP); rods.reset(); });
    await run(gpu, rods, 40);
    const again = await read(rods.places);
    for (let i = 0; i < again.length; i++) expect(again[i]).toBe(i % 4 === 3 ? -1 : points[i]);
    expect((await joined(rods)).filter((w) => w < 1)).toHaveLength(counts.length);
    rods.dispose();
  } finally { gpu.dispose(); }
}, 60_000);

it('refuses numbers it cannot use', async (ctx) => {
  const gpu = await open(ctx);
  try {
    const { points, counts } = gate();
    await expect(createBreakableRods(gpu, { points, counts, gap: 0 })).rejects.toThrow(/gap must be/);
    const rods = await createBreakableRods(gpu, { points, counts });
    expect(() => rods.set({ span: -1 })).toThrow(/span must be/);
    expect(() => frame(gpu, (f) => rods.encode(f, 0))).toThrow(/dt must be/);
    rods.dispose();
    expect(() => rods.reset()).toThrow(/after dispose/);
  } finally { gpu.dispose(); }
}, 60_000);
