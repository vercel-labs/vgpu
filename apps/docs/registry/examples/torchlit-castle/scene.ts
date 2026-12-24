import {
  bundle, compute, draw, effect, geometry, sampler, storage, target, texture, uniforms,
  type Compute, type Draw, type Effect, type Frame, type Gpu, type StorageBuffer, type Surface, type Target,
} from 'vgpu';
import { createEdgeAdaptiveUpscale } from '../../edge-adaptive-upscale/edge-adaptive-upscale';
import { filmicToneCurvesHableUniform } from '../../filmic-tone-curves/filmic-tone-curves';
import { createPyramidBloom } from '../../pyramid-bloom/pyramid-bloom';
import { createRefitBvh } from '../../refit-bvh/refit-bvh';
import { temporalReprojectionAaJitter } from '../../temporal-reprojection-aa/temporal-reprojection-aa';
import { MATERIAL, PINE, TORCH, type Body } from './bodies';
import { castleCamera, CASTLE_VIEW, type CastleCamera, type CastleView } from './camera';
import { TUFTS, type Castle } from './castle';
import { pineMesh, plainBox, roundedBox, torchMesh } from './meshes';
import airShader from './passes/air.wgsl';
import bodiesShader from './passes/bodies.wgsl';
import composeShader from './passes/compose.wgsl';
import filterShader from './passes/filter.wgsl';
import fireShader from './passes/fire.wgsl';
import flameShader from './passes/flame.wgsl';
import gatherShader from './passes/gather.wgsl';
import gradeShader from './passes/grade.wgsl';
import keepShader from './passes/keep.wgsl';
import lightShader from './passes/light.wgsl';
import marchShader from './passes/march.wgsl';
import meterShader from './passes/meter.wgsl';
import settleShader from './passes/settle.wgsl';
import surfacesShader from './passes/surfaces.wgsl';

type Size = readonly [number, number];
const HDR = 'rgba16float';
/** How many rounds of the blur soften shadows. More hide more noise and draw softer edges. */
const SHADOW_ROUNDS = 2;
/** More contrast than Hable's own numbers: a short toe and no straight part, for a night with fires in it. */
const CURVE = { shoulderStrength: 1, linearStrength: 0.44, linearAngle: 0.056, toeStrength: 0.8, toeNumerator: 0.0003, toeDenominator: 0.3, whitePoint: 12, exposureBias: 4.4 };
/** How round the edges of each material are, in metres. */
const BEVEL: Partial<Record<number, number>> = { [MATERIAL.slab]: 0.03, [MATERIAL.stone]: 0.045, [MATERIAL.grass]: 0.05, [MATERIAL.timber]: 0.014, [MATERIAL.torch]: 0, [MATERIAL.pine]: 0 };

export interface CastleSceneOptions {
  /** Pixels to draw. When there are fewer than the output has, down to half each way, the picture is scaled up. By default it follows the output. */
  readonly size?: Size;
  /** Coarser light without a traced bounce, a dust cloud that moves every other frame, and less grass. */
  readonly low?: boolean;
  /** A third of the cells of air, for phones. */
  readonly lite?: boolean;
}
export interface CastleMoment {
  readonly view?: CastleView;
  /** Seconds since the start, and since the last frame. */
  readonly time: number;
  readonly delta: number;
  /** Where between the last two snapshots of the physics, 0 to 1. Default 1. */
  readonly alpha?: number;
  /** 0 to 1 as the torches are lit one after another. Default 1. */
  readonly warmth?: number;
}
export type CastleScene = Awaited<ReturnType<typeof createCastleScene>>;

/** The buffers that light lives in. A change of resolution that leaves theirs alone passes them on. */
interface LightBuffers { readonly half: Size; readonly light: readonly [Target, Target]; readonly gather: readonly [Target, Target]; readonly smooth: readonly [Target, Target]; readonly dust: Target }

const destroy = (list: readonly unknown[]) => { for (const item of list as readonly { destroy?: () => void }[]) item.destroy?.(); };

/** Draws `castle.bodies` and then `balls`, wherever `publish` last said they are. */
export async function createCastleScene(gpu: Gpu, output: Target | Surface, castle: Castle, balls: readonly Body[], options: CastleSceneOptions = {}) {
  const { lite = false } = options, all = [...castle.bodies, ...balls], count = all.length, torches: Size = [castle.first + castle.stones, castle.torches];
  const zero = [0, 0, 0, 0], identity = new Array<number>(16).fill(0);
  const shared = uniforms(gpu, {
    viewProj: identity, prevViewProj: identity, eye: zero, right: zero, up: zero, forward: zero, moved: 0, focal: 1, size: [1, 1], jitter: [0, 0], half: [1, 1],
    alpha: 1, time: 0, dt: 1 / 60, airDt: 1 / 60, index: 0, count, torches: [...torches], fresh: 1, low: 0, warmth: 1, cell: 0.8,
  });
  const owned: unknown[] = [];
  const keep = <T,>(item: T): T => { owned.push(item); return item; };
  const buffer = (bytes: number, access: 'read' | 'read-write' = 'read-write') => keep(storage(gpu, bytes, access));

  // One record a body. The compute pass below moves it, and everything else only reads it.
  const bodies = buffer(64 * count), previous = buffer(32 * count), bounds = buffer(32 * count), lamps = buffer(32 * castle.torches), snapshots = [buffer(32 * count, 'read'), buffer(32 * count, 'read')] as const;
  const visible = buffer(6 * 4 * count), args = keep(storage(gpu, 120, { indirect: true })), tufts = buffer(16 * TUFTS, 'read');
  bodies.write(Float32Array.from(all.flatMap(({ at, turn = [0, 0, 0, 1], half, radius, lean = 0, material, tint = 0.5, bevel, bright = 1 }) =>
    [...at, 0, ...turn, ...half, radius ?? -lean, material, tint, radius ?? bevel ?? BEVEL[material] ?? 0.012, bright])));
  tufts.write(castle.tufts);
  const tree = keep(await createRefitBvh(gpu, { count, bounds }));

  const linear = sampler(gpu, { minFilter: 'linear', magFilter: 'linear' });
  const tiled = sampler(gpu, { minFilter: 'linear', magFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat', addressModeW: 'repeat' });
  const looped = sampler(gpu, { minFilter: 'linear', magFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge', addressModeW: 'repeat' });
  const volume = (label: string, size: readonly [number, number, number], format: 'rgba16float' | 'rgba8unorm' = HDR) =>
    keep(texture(gpu, { label, kind: '3d', size, format, usage: ['storage_binding', 'texture_binding'] }));

  type Bindings = Parameters<Compute['set']>[0];
  const kernels: Compute[] = [];
  const kernel = (shader: Parameters<typeof compute>[1], entry: string, set: Bindings, constants?: Record<string, number>) => {
    const made = compute(gpu, shader, { label: entry, entry, set, ...(constants ? { constants } : {}) });
    kernels.push(made);
    return made;
  };
  // The two snapshots trade places, so each direction gets a kernel of its own.
  const place = ([[0, 1], [1, 0]] as const).map(([older, newer]) => kernel(bodiesShader, 'place', { frame: shared, bodies, older: snapshots[older], newer: snapshots[newer], previous, bounds, lamps }));
  const clearArgs = kernel(bodiesShader, 'clearArgs', { args }), cull = kernel(bodiesShader, 'cull', { frame: shared, bodies, args, visible });

  // The air. One texture holds its motion and dust, and another is the far side of each step.
  const grid = lite ? [64, 28, 64] as const : [96, 40, 96] as const, cells = grid[0] * grid[1] * grid[2], groups = grid.map((n) => n / 4) as [number, number, number];
  shared.set({ cell: (0.8 * 96) / grid[0] });
  const air = volume('air', grid), scratch = volume('air scratch', grid), lightVolume = volume('light in the air', grid), grain = volume('grain', [64, 64, 64], 'rgba8unorm');
  const drops = buffer(24 * cells), pressure = buffer(4 * cells), divergence = buffer(4 * cells), lit = buffer(16 * cells);
  const mist = (entry: string, set: Bindings, more?: Record<string, number>) => kernel(airShader, entry, set, { WIDE: grid[0], TALL: grid[1], ...more });
  const clearDrops = mist('clearDrops', { drops }), drop = mist('drop', { frame: shared, bodies, previous, drops });
  const carry = mist('carry', { frame: shared, drops, air, nextAir: scratch, linear }), diverge = mist('diverge', { air: scratch, divergence, pressure });
  const relax = [0, 1].map((PARITY) => mist('relax', { pressure, divergence }, { PARITY })), project = mist('project', { air: scratch, pressure, nextAir: air });
  const illuminate = mist('illuminate', { frame: shared, bodies, nodes: tree.nodes, order: tree.order, lamps, lit, lightVolume });

  // Baked once: tileable detail for every surface, and a film of a burning torch, one moment a slice.
  const film = lite ? [64, 112, 48] as const : [112, 192, 64] as const, fire = volume('fire', film);
  const bakeGrain = mist('bakeGrain', { grain }), bakeFire = kernel(fireShader, 'bake', { grain, tiled, film: fire }, { STEPS: lite ? 24 : 40 });
  await Promise.all(kernels.map((k) => k.compile()));
  bakeGrain.dispatch(16, 16, 16);
  bakeFire.dispatch(film[0] / 4, film[1] / 4, film[2] / 4);

  // Everything solid is one bundle: six lists of bodies that `cull` fills, the ground, and the grass.
  const depth = { compare: 'greater', write: true } as const, draws: Draw[] = [];
  const paint = (options: Parameters<typeof draw>[1]) => { const made = draw(gpu, options); draws.push(made); return made; };
  const meshes = [roundedBox(2), roundedBox(1), roundedBox(5), torchMesh(TORCH), pineMesh(PINE), plainBox()];
  args.write(new Uint32Array(meshes.flatMap((m) => [m.indices.length, 0, 0, 0, 0])));
  const lists = meshes.map(({ vertices, indices }, LIST) => paint({
    label: `bodies ${LIST}`, shader: surfacesShader, entry: { vertex: 'bodyVertex', fragment: 'bodyFragment' }, constants: { LIST }, cull: 'back', depth,
    geometry: keep(geometry(gpu, { buffers: [{ data: vertices, attributes: { corner: 'float32x3', normal: 'float32x3' } }], indices })),
    set: { frame: shared, bodies, previous, visible, grain, tiled },
  }));
  const ground = paint({ label: 'ground', shader: surfacesShader, entry: { vertex: 'groundVertex', fragment: 'groundFragment' }, vertices: 6, depth, set: { frame: shared, grain, tiled } });
  const grass = paint({ label: 'grass', shader: surfacesShader, entry: { vertex: 'bladeVertex', fragment: 'bladeFragment' }, vertices: 45, depth, set: { frame: shared, tufts, grain, tiled } });

  const meters = [0, 1].map(() => keep(target(gpu, { label: 'meter', size: [1, 1], format: HDR })));
  const curve = filmicToneCurvesHableUniform(CURVE);
  let low = options.low ?? false, follow = !options.size, screen = createScreen(options.size ?? output.size, output.size);
  let upscale: ReturnType<typeof createEdgeAdaptiveUpscale> | undefined;

  /** Everything that depends on the resolution. A `past` of the same light resolution lends its buffers. */
  function createScreen(wanted: Size, shown: Size, past?: LightBuffers) {
    const size = wanted.map((n, i) => Math.max(Math.ceil(shown[i]! / 2), Math.min(shown[i]!, Math.round(n)))) as unknown as Size, [w, h] = size;
    // Light is soft, so it has a resolution of its own: half the picture's up to 2 megapixels, a third from 8 on.
    const shrink = 2 + Math.min(1, Math.max(0, (w * h) / 1e6 - 2) / 6) + (low ? 1 : 0), half: Size = [Math.round(w / shrink), Math.round(h / shrink)];
    const same = past && past.half[0] === half[0] && past.half[1] === half[1] ? past : undefined;
    const effects: (Effect | Draw)[] = [], targets: Target[] = [];
    const full = (shader: Parameters<typeof effect>[1], label: string, set: Bindings) => { const made = effect(gpu, shader, { label, set }); effects.push(made); return made; };
    const pair = (options: Parameters<typeof target>[1]) => [target(gpu, options), target(gpu, options)] as const;
    const mine = <T extends Target | readonly Target[]>(made: T): T => { targets.push(...(Array.isArray(made) ? made : [made]) as Target[]); return made; };

    const surfaces = mine(target(gpu, { label: 'surfaces', size, colors: [{ format: 'rgba8unorm' }, { format: HDR }, { format: 'rg16float' }], depth: 'depth32float' }));
    const light = same?.light ?? pair({ label: 'light', size: half, colors: [{ format: HDR }, { format: HDR }, { format: 'r16float' }] });
    const gather = same?.gather ?? pair({ label: 'gather', size: half, format: HDR });
    const smooth = same?.smooth ?? pair({ label: 'smooth', size: half, format: HDR }), dust = same?.dust ?? target(gpu, { label: 'dust', size: half, format: HDR });
    const scene = mine(target(gpu, { label: 'scene', size, format: HDR })), settled = mine(pair({ label: 'settled', size, format: HDR }));
    const small = w !== shown[0] || h !== shown[1], graded = small ? mine(target(gpu, { label: 'graded', size, format: 'rgba8unorm' })) : undefined;
    const bloom = createPyramidBloom(gpu, { size, fireflySuppression: true }), glow = [bloom.scale, 0.42 * bloom.scale, 0, 0];
    const [baseMap, normalMap, motionMap] = surfaces.colors as [Target['color'], Target['color'], Target['color']], depthMap = surfaces.depth!;
    const rays = { bodies, nodes: tree.nodes, order: tree.order };
    // Every other frame reads what the one before it wrote, so each pass comes in two.
    const turns = ([[0, 1], [1, 0]] as const).map(([now, last]) => ({
      light: full(lightShader, 'light', { frame: shared, ...rays, lamps, normalMap, depthMap, motionMap, lightVolume, linear, lastGuide: light[last].colors[1], lastLight: gather[last].color }),
      // Low quality stops after two rounds. An even number of them ends in smooth[1].
      filters: [1, 2, 4, 8].map((reach, i) => full(filterShader, `filter ${reach}`, {
        frame: shared, round_: { reach, shadows: i < SHADOW_ROUNDS ? 1 : 0 }, softMap: i ? smooth[(i + 1) % 2 as 0 | 1].color : light[now].colors[0], guideMap: light[now].colors[1],
      })),
      gather: full(gatherShader, 'gather', { frame: shared, fireMap: light[now].colors[2], softMap: smooth[1].color, guideMap: light[now].colors[1], motionMap, lastLight: gather[last].color, lastGuide: light[last].colors[1] }),
      march: full(marchShader, 'march', { frame: shared, guideMap: light[now].colors[1], air, lightVolume, grain, linear, tiled }),
      compose: full(composeShader, 'compose', { frame: shared, ...rays, baseMap, normalMap, depthMap, guideMap: light[now].colors[1], lightMap: gather[now].color, dustMap: dust.color, linear }),
      settle: full(settleShader, 'settle', { frame: shared, sceneMap: scene.color, historyMap: settled[last].color, motionMap, depthMap, linear }),
      meter: full(meterShader, 'meter', { frame: shared, glowMap: bloom.texture.color, lastMeter: meters[last]!.color, linear, glow }),
      grade: full(gradeShader, 'grade', { frame: shared, sceneMap: settled[now].color, glowMap: bloom.texture.color, linear, meterMap: meters[now]!.color, glow, curve }),
    }));
    const flames = draw(gpu, {
      label: 'flames', shader: flameShader, entry: { vertex: 'flameVertex', fragment: 'flameFragment' }, vertices: 6, blend: 'additive',
      set: { frame: shared, bodies, previous, depthMap, dustMap: dust.color, fire, linear, looped },
    });
    effects.push(flames);
    const solids = bundle(gpu, { target: surfaces, label: 'solids' }, (b) => {
      b.draw(ground);
      lists.forEach((list, i) => b.draw(list, { indirect: { buffer: args, offset: 20 * i } }));
      b.draw(grass, { instances: lite || low ? TUFTS / 2 : TUFTS });
    });
    return {
      size, shown: [shown[0], shown[1]] as const, half, surfaces, light, gather, smooth, dust, scene, settled, graded, bloom, turns, flames, solids,
      /** Free what a later screen does not borrow. */
      release(heir?: LightBuffers) {
        for (const made of effects) made.dispose();
        bloom.dispose();
        destroy(targets);
        if (heir?.light !== light) destroy([...light, ...gather, ...smooth, dust]);
      },
    };
  }

  type Screen = ReturnType<typeof createScreen>;
  let index = 0, turn: 0 | 1 = 0, last: CastleCamera | undefined, stale: (() => void)[] = [], carryOver: Screen | undefined;

  /** Hand what the last frames learned to buffers of another size, so that nobody sees the change. */
  function handOver(frame: Frame, from: Screen) {
    const now = 1 - (index & 1) as 0 | 1, made: Effect[] = [];
    const copy = (entry: string, to: Target, old: Target, sources: Bindings) => {
      const pass = effect(gpu, keepShader, { label: `keep ${entry}`, entry: { fragment: entry }, set: { sizes: { old: old.size, now: to.size }, ...sources } });
      made.push(pass);
      frame.pass(to, pass);
    };
    copy('picture', screen.settled[now], from.settled[now], { first: from.settled[now].color, linear });
    if (screen.light !== from.light) {
      const [a, b, c] = from.light[now].colors;
      copy('three', screen.light[now], from.light[now], { first: a, second: b, third: c });
      copy('one', screen.gather[now], from.gather[now], { first: from.gather[now].color });
    }
    stale.push(() => { for (const pass of made) pass.dispose(); from.release(screen); });
  }

  const equal = (a: Size, b: Size) => a[0] === b[0] && a[1] === b[1];
  function change(size: Size, next: boolean) {
    if (equal(size, screen.size) && equal(output.size, screen.shown) && next === low) return;
    const from = carryOver ?? screen, unused = carryOver ? screen : undefined;
    low = next;
    screen = createScreen(size, output.size, from);
    unused?.release(from);
    carryOver = from;
  }

  return {
    count,
    get size() { return screen.size; },
    get low() { return low; },
    /** Change how many pixels are drawn or how well. Takes effect with the next frame. */
    resize(size: Size, quality: { readonly low?: boolean } = {}) {
      follow = false;
      change(size, quality.low ?? low);
    },
    /** Where the bodies are now, eight numbers each: position, one unused, rotation. The one before becomes the past. */
    publish(poses: Float32Array<ArrayBuffer>) {
      snapshots[turn].write(poses);
      turn = turn === 0 ? 1 : 0;
    },
    /** Which slot of the ray tree each body gets. See refit-bvh. */
    arrange: tree.set,
    slots: tree.slots,
    /** Forget the past: the bodies jumped, or the camera cut. */
    reset() { last = undefined; },
    /** Add one frame of the castle to `frame`, drawn into the output. */
    encode(frame: Frame, moment: CastleMoment) {
      const { view = CASTLE_VIEW, time, delta, alpha = 1, warmth = 1 } = moment;
      for (const free of stale) free();
      stale = [];
      if (!equal(output.size, screen.shown)) change(follow ? output.size : screen.size, low);
      const { size: [w, h], half, turns, surfaces, light, gather, smooth, dust, scene, settled, graded, bloom, flames, solids } = screen;
      const now = index & 1 as 0 | 1, own = turns[now]!, camera = castleCamera(view, w / h), before = last ?? camera, fresh = !last;
      const [jx, jy] = temporalReprojectionAaJitter(index % 16), gap = (a: readonly number[], b: readonly number[]) => Math.hypot(...a.map((v, k) => v - b[k]!));
      if (carryOver) {
        const from = carryOver, heir = screen;
        if (fresh) stale.push(() => from.release(heir));
        else handOver(frame, from);
        carryOver = undefined;
      }
      shared.set({
        viewProj: camera.matrix, prevViewProj: before.matrix, eye: [...camera.eye, camera.near], right: [...camera.right, 0], up: [...camera.up, 0], forward: [...camera.forward, 0],
        moved: 1e3 * gap(camera.forward, before.forward) + 1e2 * gap(camera.eye, before.eye), focal: h / 2 / camera.tan, size: [w, h], half: [...half],
        jitter: [(2 * jx) / w, (2 * jy) / h], alpha, time, dt: delta, airDt: low ? 2 * delta : delta, index, fresh: fresh ? 1 : 0, low: low ? 1 : 0, warmth,
      });
      frame.computePass({ label: 'bodies' }, (pass) => {
        pass.dispatch(place[turn]!, Math.ceil(count / 64));
        pass.dispatch(clearArgs, 1);
        pass.dispatch(cull, Math.ceil(count / 64));
      });
      tree.encode(frame);
      if (!low || now === 0 || fresh) frame.computePass({ label: 'air' }, (pass) => {
        pass.dispatch(clearDrops, Math.ceil((6 * cells) / 64));
        pass.dispatch(drop, Math.ceil(count / 64));
        pass.dispatch(carry, ...groups);
        pass.dispatch(diverge, ...groups);
        for (let i = 0; i < 8; i++) for (const parity of relax) pass.dispatch(parity, ...groups);
        pass.dispatch(project, ...groups);
        pass.dispatch(illuminate, ...groups);
      });
      frame.pass({ target: surfaces, clear: [0, 0, 0, 0], clearDepth: 0 }, (pass) => pass.bundles(solids));
      frame.pass(light[now]!, own.light);
      own.filters.slice(0, low ? 2 : 4).forEach((filter, i) => frame.pass(smooth[i % 2 as 0 | 1], filter));
      frame.pass(gather[now]!, own.gather);
      frame.pass(dust, own.march);
      frame.pass(scene, own.compose);
      if (warmth > 0) frame.pass({ target: scene, clear: false }, (pass) => pass.draw(flames, { instances: castle.torches }));
      frame.pass(settled[now]!, own.settle);
      bloom.encodeBloom(frame, settled[now]!);
      frame.pass(meters[now]!, own.meter);
      frame.pass(graded ?? output, own.grade);
      if (graded) {
        upscale ??= createEdgeAdaptiveUpscale(gpu, { size: output.size, strength: 0.6 });
        upscale.resize(output.size);
        upscale.encode(frame, graded, output);
      }
      last = camera;
      index++;
    },
    dispose() {
      for (const free of stale) free();
      carryOver?.release(screen);
      screen.release();
      upscale?.dispose();
      for (const made of [...draws, ...kernels]) made.dispose();
      tree.dispose();
      destroy(owned.filter((item) => item !== tree));
    },
  };
}
