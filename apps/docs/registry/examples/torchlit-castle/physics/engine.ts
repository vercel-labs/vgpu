// The engine's TypeScript side. It fills bodies in, sets the tuning and runs steps: thread 0 calls
// each stage while helper threads run the same stages beside it. What a step does is in engine.hex.
import type { Body, Vec3 } from '../bodies';
import * as M from './layout';
import { engineBytes, engineMemory, type EngineSupport } from './module';

/** Update poses and boxes, build the tree, find contacts, colour them, prepare, solve, finish, put piles to sleep, publish. */
const STAGES = 9;

interface Exports {
  enter(thread: number): void;
  update(from: number, to: number): void;
  stage(thread: number, threads: number, stage: number): void;
  help(thread: number, threads: number): void;
  post(): void;
  publish(seat: number, from: number, to: number): void;
}
/** What a helper thread needs to join in. */
export interface EngineShare { readonly module: WebAssembly.Module; readonly memory: WebAssembly.Memory }

/** Run by a helper's worker. Never returns: it sleeps inside WASM until a step is posted, does its part, and sleeps again. */
export function helpEngine({ module, memory }: EngineShare, thread: number, ready: () => void): never {
  const wasm = new WebAssembly.Instance(module, { env: { memory } }).exports as unknown as Exports;
  wasm.enter(thread);
  ready();
  for (;;) wasm.help(thread, 0);
}

export interface EngineStats { readonly bodies: number; readonly awake: number; readonly contacts: number; readonly points: number; readonly dropped: number }
export type Engine = Awaited<ReturnType<typeof createEngine>>;

export async function createEngine(support: EngineSupport) {
  const module = await WebAssembly.compile(engineBytes(support)), memory = engineMemory(support);
  const wasm = new WebAssembly.Instance(module, { env: { memory } }).exports as unknown as Exports;
  const F = new Float32Array(memory.buffer), U = new Uint32Array(memory.buffer);
  const body = (i: number) => (M.BODY + i * 256) >> 2, solver = (i: number) => (M.SOLVER + i * 64) >> 2, count = (at: number) => U[at >> 2]!;
  let threads = 1;
  wasm.enter(0);

  /** One step covers `dt` seconds in `substeps` parts. */
  function tune({ dt = 1 / 60, substeps = 5, gravity = 9.81 } = {}) {
    // Contacts are springs of 60 Hz, damped ten times over critical, that push bodies apart at up to 3 m/s.
    const h = dt / substeps, omega = 2 * Math.PI * Math.min(60, 0.25 / h), a1 = 20 + h * omega, a2 = h * omega * a1, a3 = 1 / (1 + a2);
    F.set([dt, h, omega / a1, a2 * a3, a3, 3, 1 / (1 + h * 0.02), 1 / (1 + h * 0.6)], M.DT >> 2);
    F.set([0, -gravity * h, 0], M.GRAVITY_H >> 2);
    F.set([0.04, 0.001, 0.02, 0.5], M.MARGIN >> 2); // metres that count as touching, slack, speed^2 and seconds before sleep
    F[M.INV_H >> 2] = 1 / h;
    U[M.SUBSTEPS >> 2] = substeps;
  }
  /** Forget everything. */
  function reset() {
    const clear = (at: number, bytes: number) => U.fill(0, at >> 2, (at + bytes) >> 2);
    clear(0, 0x100);
    clear(M.MASK, M.SOLVER - M.MASK);
    clear(M.SOLVER, M.MAX_BODIES * 64);
    clear(M.BODY, M.MAX_BODIES * 256);
    tune();
  }
  /** Returns the body's index. Call `settle` after the last one. */
  function add({ at, turn = [0, 0, 0, 1], half, radius = 0, density = 1, friction = 0.6, bounce = 0, asleep = false }: Body): number {
    const i = U[0]!;
    if (i >= M.MAX_BODIES) throw new RangeError(`engine: room for ${M.MAX_BODIES} bodies`);
    U[0] = i + 1;
    const [x, y, z] = radius ? [radius, radius, radius] : half, o = body(i), mass = density * (radius ? (4 / 3) * Math.PI * radius ** 3 : 8 * x * y * z);
    const inertia = radius ? [0.4, 0.4, 0.4].map((k) => k * radius * radius) : [y * y + z * z, x * x + z * z, x * x + y * y].map((s) => s / 3);
    F.set([...at, bounce, ...turn, x, y, z, radius, ...inertia.map((k) => (density > 0 ? Math.sqrt(1 / (mass * k)) : 0)), friction], o);
    F.set([0, 0, 0, density > 0 ? 1 / mass : 0], solver(i));
    F.set([0, 0, 0], o + (M.OMEGA >> 2));
    // A sleeper still needs its box and rotation, so it falls asleep in settle.
    U[(M.ASLEEP >> 2) + i] = 0;
    F[(M.TIMER >> 2) + i] = asleep ? 1e6 : 0;
    F[(M.ISLE >> 2) + i] = 1e30;
    U[(M.PARENT >> 2) + i] = i;
    return i;
  }
  function settle() {
    wasm.update(0, U[0]!);
    for (let i = 0; i < U[0]!; i++) if (F[solver(i) + 3] === 0 || F[(M.TIMER >> 2) + i]! >= 1e6) U[(M.ASLEEP >> 2) + i] = 1;
  }
  /** Put a body somewhere new, awake and moving. */
  function launch(i: number, at: Vec3, velocity: Vec3) {
    const o = body(i), s = solver(i);
    F.set(at, o);
    F.set([0, 0, 0, 1], o + 4);
    F.set([0, 0, 0], o + (M.OMEGA >> 2));
    F.set(velocity, s);
    F.fill(0, s + 4, s + 16);
    U[(M.ASLEEP >> 2) + i] = 0;
    U[(M.PARENT >> 2) + i] = i;
    F[(M.TIMER >> 2) + i] = 0;
  }
  /** One step on all threads. False when nothing moved, because everything sleeps. */
  function step(): boolean {
    if (threads > 1) { Atomics.store(U, M.THREADS_N >> 2, threads); wasm.post(); }
    for (let stage = 0; stage < STAGES; stage++) {
      wasm.stage(0, threads, stage);
      if (!count(M.AWAKE_N)) return false;
    }
    return true;
  }
  /** Position, radius and rotation of every body, eight numbers each. The view is written over by the next call. */
  function poses(): Float32Array {
    wasm.publish(0, 0, U[0]!);
    return F.subarray(M.SEATS >> 2, (M.SEATS >> 2) + 8 * U[0]!);
  }
  reset();
  return {
    share: { module, memory } as EngineShare,
    tune, reset, add, settle, launch, step, poses,
    /** How many threads the next steps run on. It changes the time they take and nothing else. */
    get threads() { return threads; },
    set threads(n: number) { threads = n; },
    /** What the engine knows about the first `n` bodies, to the last bit. */
    snapshot: (n: number) => new Uint8Array(memory.buffer).slice(M.BODY, M.BODY + n * 256),
    /** Never let anything fall asleep, or allow it again. For tests. */
    insomnia(on: boolean) { F[M.SLEEP_TIME >> 2] = on ? 1e9 : 0.5; },
    get stats(): EngineStats {
      return { bodies: U[0]!, awake: count(M.AWAKE_N), contacts: count(M.MANIFOLDS_N), points: count(M.POINTS_N), dropped: count(M.DROPPED_N) };
    },
  };
}
