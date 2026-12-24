// The page's side of the physics: it starts the threads, keeps a few steps in hand, and turns the
// time that passes into snapshots to draw.
import { boundBodies, type Vec3 } from './bodies';
import { BALLS, type Castle } from './castle';
import type { CastleScene } from './scene';
import type { EngineStats } from './physics/engine';
import type { FromPhysics, Throw, ToPhysics } from './physics/physics.worker';

/** Steps asked for before they are needed, so that a slow one doesn't hold up the picture. */
const AHEAD = 3;
/** Milliseconds between two arrangements of the ray tree while things move. */
const REARRANGE = 250;

export type CastleSimulation = ReturnType<typeof createCastleSimulation>;

/** Runs the castle's physics in workers and publishes where everything is to `scene`. */
export function createCastleSimulation(castle: Castle, scene: CastleScene, onError: (error: Error) => void) {
  const all = [...castle.bodies, ...BALLS], workers: Worker[] = [], throws: Throw[] = [], pool: ArrayBuffer[] = [];
  const physics = new Worker(new URL('./physics/physics.worker.ts', import.meta.url), { type: 'module' });
  const arranger = new Worker(new URL('./physics/arrange.worker.ts', import.meta.url), { type: 'module' });
  workers.push(physics, arranger);
  const send = (message: ToPhysics, transfer: Transferable[] = []) => physics.postMessage(message, transfer);
  let latest = new Float32Array(8 * all.length), ready: { poses: ArrayBuffer; span: number }[] = [], waiting = 0, build = 0, building = true, again = false, slow = false;
  // The clock counts sixtieths of a second into the newest snapshot, which covers `span` of them.
  let clock = 0, span = 1, rate = 1, threads = 1, ms = 0, stats: EngineStats = { bodies: all.length, awake: 0, contacts: 0, points: 0, dropped: 0 };
  let arranging = false, stale = false, arranged = 0;

  function ask() {
    // In slow motion a step lasts much longer, and a throw should not have to wait behind three of them.
    while (!building && waiting + ready.length < (slow ? 1 : AHEAD)) {
      const poses = pool.pop() ?? new ArrayBuffer(32 * all.length);
      waiting++;
      send({ kind: 'step', throws: throws.splice(0), poses }, [poses]);
    }
  }
  function show(poses: ArrayBuffer) {
    latest = new Float32Array(poses);
    scene.publish(latest);
  }
  /** While things move, the ray tree slowly gets worse. Improve it now and then, and once more after they came to rest. */
  function rearrange() {
    const now = performance.now();
    if (stats.awake) stale = true;
    if (!stale || arranging || now - arranged < REARRANGE) return;
    [arranging, stale, arranged] = [true, stats.awake > 0, now];
    const boxes = boundBodies(all, latest);
    arranger.postMessage({ boxes, slots: scene.slots, build }, [boxes.buffer]);
  }
  arranger.onmessage = ({ data }: MessageEvent<{ order: Uint32Array<ArrayBuffer>; build: number }>) => {
    arranging = false;
    if (data.build === build) scene.arrange({ order: data.order });
  };
  arranger.onerror = () => { arranging = true; }; // the old arrangement stays right, only slower

  /** More threads, if the page may share memory with them. Without them everything still works. */
  async function recruit(share: NonNullable<Extract<FromPhysics, { kind: 'built' }>['share']>) {
    const wanted = Math.min(4, (navigator.hardwareConcurrency || 1) - 1), team: Worker[] = [];
    if (wanted < 2) return;
    try {
      await Promise.all(Array.from({ length: wanted - 1 }, (_, i) => new Promise<void>((done, failed) => {
        const helper = new Worker(new URL('./physics/helper.worker.ts', import.meta.url), { type: 'module' });
        team.push(helper);
        workers.push(helper);
        helper.onmessage = () => done();
        helper.onerror = () => failed(new Error('a physics thread did not start'));
        setTimeout(() => failed(new Error('a physics thread took too long to start')), 10_000);
        helper.postMessage({ share, thread: i + 1 });
      })));
      send({ kind: 'team', threads: wanted });
    } catch (error) {
      for (const helper of team) helper.terminate();
      console.warn(`Torchlit castle: the physics stays on one thread, because ${(error as Error).message}.`);
    }
  }

  physics.onerror = (event) => onError(new Error(`Torchlit castle: the physics did not start. ${event.message ?? ''}`));
  physics.onmessage = ({ data }: MessageEvent<FromPhysics>) => {
    if (data.kind === 'failed') onError(new Error(`Torchlit castle: ${data.message}`));
    else if (data.kind === 'built') {
      if (data.share) void recruit(data.share);
      if (again) { again = false; send({ kind: 'build' }); return; }
      build++;
      [ready, clock, span, rate, building, stale, throws.length] = [[], 0, 1, 1, false, false, 0];
      show(data.poses);
      scene.publish(latest); // both snapshots, so that nothing seems to move
      scene.arrange({ boxes: boundBodies(all, latest) });
      scene.reset();
      ask();
    } else {
      waiting--;
      if (building) { pool.push(data.poses); return; } // it comes too late
      ready.push(data);
      ({ stats, ms, threads } = data);
      ask();
    }
  };
  send({ kind: 'build' });

  return {
    get stats() { return stats; },
    /** What a sixtieth of a second costs the physics, and on how many threads. */
    get cost() { return { ms, threads }; },
    get building() { return building; },
    /** How many times the castle has been built. */
    get builds() { return build; },
    throwBall(from: Vec3, velocity: Vec3) { throws.push({ from, velocity }); },
    /** Put every stone back. */
    rebuild() {
      if (building) again = true;
      else send({ kind: 'build' });
      building = true;
    },
    /** `seconds` have passed. Returns where between the last two snapshots to draw. */
    advance(seconds: number, speed = 1): number {
      if (building) return 1;
      slow = speed < 1;
      // When the physics can't keep up and the steps in hand run low, time eases down to the speed
      // it does manage. Running dry instead would make everything stop and go.
      const hand = ready.reduce((sum, step) => sum + step.span, span - clock);
      rate += (Math.min(1, Math.max(0.4, hand / 1.6)) - rate) * (1 - Math.exp(-8 * seconds));
      clock += 60 * seconds * speed * rate;
      while (clock >= span && ready.length) {
        const next = ready.shift()!, old = latest.buffer;
        show(next.poses);
        pool.push(old);
        clock -= span;
        span = next.span;
        rearrange();
      }
      ask();
      clock = Math.min(clock, span);
      return clock / span;
    },
    dispose() { for (const worker of workers) worker.terminate(); },
  };
}
