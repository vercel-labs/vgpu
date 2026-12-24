// The thread that owns the engine. It builds the castle, runs a step whenever the page asks for one,
// and answers with where everything is.
import type { Vec3 } from '../bodies';
import { BALLS, createCastle } from '../castle';
import { createEngine, type Engine, type EngineShare, type EngineStats } from './engine';
import { engineSupport } from './module';

export interface Throw { readonly from: Vec3; readonly velocity: Vec3 }
export type ToPhysics =
  | { readonly kind: 'build' }
  | { readonly kind: 'team'; readonly threads: number }
  /** `poses` is a buffer to fill: eight numbers a body. */
  | { readonly kind: 'step'; readonly throws: readonly Throw[]; readonly poses: ArrayBuffer };
export type FromPhysics =
  | { readonly kind: 'built'; readonly poses: ArrayBuffer; readonly share: EngineShare | null }
  /** The step took `ms` per sixtieth of a second and covers `span` of them. */
  | { readonly kind: 'stepped'; readonly poses: ArrayBuffer; readonly span: number; readonly ms: number; readonly threads: number; readonly stats: EngineStats }
  | { readonly kind: 'failed'; readonly message: string };

const post = (message: FromPhysics, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(message, transfer);
let engine: Engine | undefined, firstBall = 0, thrown = 0;

/**
 * A step covers 1/60 s in five parts, or 1/30 s in eight. The long one looks for contacts half as
 * often and takes about 40% less work for the same time, and the castle still stands on it. Longer
 * steps, or fewer parts, bring it down by themselves.
 */
const pace = {
  span: 1, busy: 0,
  set(span: number) {
    this.busy *= span > this.span ? 0.65 : 1 / 0.65; // what the change should do to the cost
    this.span = span;
    engine!.tune({ dt: span / 60, substeps: span === 1 ? 5 : 8 });
  },
  /** `ms` for 1/60 s has to stay below 16.7. It counts quickly when it rises and slowly when it falls. */
  spent(ms: number) {
    this.busy += (ms - this.busy) * (ms > this.busy ? 0.25 : 0.05);
    if (this.span === 1 && this.busy > 11) this.set(2);
    else if (this.span === 2 && this.busy < 5) this.set(1);
  },
};

/**
 * More threads are usually faster, but not where some cores are slow or taken. So once there is real
 * work, try one more or one fewer for a few steps, and keep what helps. The result is the same to the
 * last bit on any number, so this is safe at any moment.
 */
const crew = {
  most: 1, best: 1, cost: 0, rest: 30, side: 1, trial: [] as number[], trying: false,
  spent(ms: number, awake: number) {
    if (this.most < 2 || awake < 1200) return;
    const cost = ms / awake;
    if (this.trying) {
      this.trial.push(cost);
      if (this.trial.length < 4) return;
      const mean = (this.trial[1]! + this.trial[2]! + this.trial[3]!) / 3; // the first step after a change is not typical
      if (mean < this.cost * 0.95) Object.assign(this, { best: engine!.threads, cost: mean, rest: 20 });
      else Object.assign(this, { side: -this.side, rest: 240 });
      this.trying = false;
      engine!.threads = this.best;
      return;
    }
    this.cost += (cost - this.cost) * (this.cost ? 0.2 : 1);
    if (--this.rest > 0) return;
    if (this.best + this.side < 1 || this.best + this.side > this.most) this.side = -this.side;
    engine!.threads = this.best + this.side;
    this.trial = [];
    this.trying = true;
  },
};

async function handle(data: ToPhysics) {
  if (data.kind === 'build') {
    const support = engineSupport(), first = !engine;
    engine ??= await createEngine(support);
    engine.reset();
    Object.assign(pace, { span: 1, busy: 0 });
    for (const body of createCastle().bodies) engine.add(body);
    firstBall = engine.stats.bodies;
    for (const ball of BALLS) engine.add(ball);
    thrown = 0;
    engine.settle();
    const poses = engine.poses().slice().buffer;
    post({ kind: 'built', poses, share: first && support.shared ? engine.share : null }, [poses]);
  } else if (data.kind === 'team') {
    crew.most = crew.best = engine!.threads = data.threads;
  } else {
    for (const { from, velocity } of data.throws) engine!.launch(firstBall + (thrown++ % BALLS.length), from, velocity);
    const start = performance.now(), moved = engine!.step(), ms = (performance.now() - start) / pace.span, { span } = pace, { threads, stats } = engine!;
    new Float32Array(data.poses).set(engine!.poses());
    // While everything sleeps the engine skips the step, so its counts are of an earlier one.
    post({ kind: 'stepped', poses: data.poses, span, ms, threads, stats: moved ? stats : { ...stats, awake: 0, contacts: 0, points: 0 } }, [data.poses]);
    if (moved) crew.spent(ms, stats.awake);
    pace.spent(ms);
  }
}
self.onmessage = ({ data }: MessageEvent<ToPhysics>) => {
  handle(data).catch((error: unknown) => post({ kind: 'failed', message: error instanceof Error ? error.message : String(error) }));
};
