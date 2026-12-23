import { Worker } from 'node:worker_threads';
import { expect, it } from 'vitest';
import { MATERIAL, type Vec3 } from './bodies';
import { BALLS, createCastle } from './castle';
import { createEngine, type Engine } from './physics/engine';
import { engineSupport } from './physics/module';

const castle = createCastle(), count = castle.bodies.length, WIDE = engineSupport().wide; // Node 22 has no 64-bit memory
function build(engine: Engine): number {
  engine.reset();
  for (const body of castle.bodies) engine.add(body);
  const ball = engine.add(BALLS[0]!);
  engine.settle();
  return ball;
}
/** Bodies that left the place they were laid in, and torches that tipped over. */
function displaced(engine: Engine) {
  const p = engine.poses(), lost: string[] = [];
  for (let i = castle.first; i < castle.first + castle.stones + castle.torches; i++) {
    const o = 8 * i, [x, y, z] = castle.bodies[i]!.at, away = Math.hypot(p[o]! - x, p[o + 2]! - z), sunk = y - p[o + 1]!;
    const upright = castle.bodies[i]!.material !== MATERIAL.torch || 1 - 2 * (p[o + 4]! ** 2 + p[o + 6]! ** 2) > 0.97;
    if (away > 0.35 || sunk > 1.2 || !upright) lost.push(`${castle.bodies[i]!.material} at ${castle.bodies[i]!.at.map((v) => v.toFixed(1))}`);
  }
  return lost;
}
/** A throw from right in front of the keep, so that no steps go into waiting for it. */
const HIT: readonly [Vec3, Vec3] = [[3.5, 19, 7], [-20.5, -7.4, -38.9]];

it('stands by its own weight, falls asleep, and falls down when hit', async () => {
  const engine = await createEngine({ shared: false, wide: WIDE }), ball = build(engine);
  engine.insomnia(true);
  for (let i = 0; i < 90; i++) engine.step();
  expect(engine.stats.awake).toBeGreaterThan(castle.stones);
  expect(displaced(engine)).toEqual([]);
  // The page takes steps twice as long under load. It has to stand on those too.
  engine.tune({ dt: 1 / 30, substeps: 8 });
  engine.insomnia(true);
  for (let i = 0; i < 60; i++) engine.step();
  expect(displaced(engine)).toEqual([]);
  engine.tune();
  for (let i = 0; i < 120 && engine.step(); i++);
  expect(engine.stats.awake).toBeLessThan(20);
  engine.launch(ball, ...HIT);
  let most = 0;
  for (let i = 0; i < 150; i++) { engine.step(); most = Math.max(most, engine.stats.awake); }
  expect(most).toBeGreaterThan(5000);
  expect(displaced(engine).length).toBeGreaterThan(1000);
  expect(engine.stats.dropped).toBe(0);
  expect(engine.poses().every(Number.isFinite)).toBe(true);
}, 120_000);

it('computes the same bytes on every kind of memory and on any number of threads', async () => {
  const helper = `const { workerData: d, parentPort } = require('node:worker_threads');
    const { exports } = new WebAssembly.Instance(d.module, { env: { memory: d.memory } });
    exports.enter(d.thread); parentPort.postMessage('ready'); for (;;) exports.help(d.thread, 0);`;
  const prints: Uint8Array[] = [], helpers: Worker[] = [];
  for (const [shared, wide, threads] of [[false, WIDE, 1], [false, false, 1], [true, WIDE, 4], [true, false, 3]] as const) {
    const engine = await createEngine({ shared, wide }), ball = build(engine);
    for (let thread = 1; thread < threads; thread++) {
      const worker = new Worker(helper, { eval: true, workerData: { ...engine.share, thread } });
      helpers.push(worker);
      await new Promise((ready, failed) => worker.once('message', ready).once('error', failed));
    }
    engine.launch(ball, ...HIT);
    for (let i = 0; i < 48; i++) {
      engine.threads = threads === 4 ? 1 + ((i >> 3) % 4) : threads; // a change on the way must not matter either
      engine.step();
    }
    prints.push(engine.snapshot(count + 1));
  }
  await Promise.all(helpers.map((worker) => worker.terminate()));
  for (const print of prints) expect(Buffer.compare(print, prints[0]!)).toBe(0);
}, 120_000);
