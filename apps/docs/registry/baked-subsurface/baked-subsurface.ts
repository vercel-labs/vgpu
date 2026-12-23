import { compute, storage, type Compute, type Frame, type Gpu, type StorageBuffer } from 'vgpu';
import { subsurfaceReflectance, type SubsurfaceMedium } from '../random-walk-subsurface/random-walk-subsurface';
import { check, prepareBakedSubsurface, type BakedSubsurfaceMesh, type PreparedSubsurface } from './prepare';
import calibrateShader from './passes/calibrate.wgsl';
import walkShader from './passes/walk.wgsl';
import keepShader from './passes/keep.wgsl';
import sketchShader from './passes/sketch.wgsl';
import easeShader from './passes/ease.wgsl';
import collectShader from './passes/collect.wgsl';
import gatherShader from './passes/gather.wgsl';
import reliefShader from './passes/relief.wgsl';
import carveShader from './passes/carve.wgsl';
import smoothShader from './passes/smooth.wgsl';
import spreadShader from './passes/spread.wgsl';

/** A mesh, or what `prepareBakedSubsurface` made of one: large meshes are better prepared in a worker. */
export type BakedSubsurfaceOptions = (BakedSubsurfaceMesh | { prepared: PreparedSubsurface }) & {
  medium: SubsurfaceMedium;
  /** Random walks per baked vertex, 1024 by default. */
  walks?: number;
  /** Links kept per baked vertex, 128 by default. */
  links?: number;
};
export interface BakedSubsurface {
  /** Write the light arriving at each vertex you draw here: a vec4f each, rgb. */
  readonly irradiance: StorageBuffer;
  /** Read the light leaving each vertex you draw here: a vec4f each, rgb, in the units of `irradiance`. */
  readonly scattered: StorageBuffer;
  /** The ray tracing tree of the mesh you draw, for your own `sah-bvh` rays: shadows, bounced light. */
  readonly tree: { readonly nodes: StorageBuffer; readonly order: StorageBuffer; readonly triangles: StorageBuffer };
  /** Bytes of the baked links. */
  readonly bytes: number;
  /** False until a first, rough bake is in use; `scattered` is black before that. */
  readonly ready: boolean;
  /** False while the bake in use is of an earlier material: a rough one of the current material is on its way. */
  readonly fresh: boolean;
  /** 0 to 1. The bake is finished at exactly 1. */
  readonly progress: number;
  /** Bakes another material, or the same one with more or fewer walks. The last bake stays in use until a rough one of the new material is done. */
  set(changes: { medium?: SubsurfaceMedium; walks?: number }): void;
  /** Adds the next part of the bake to the frame; does nothing once finished. `parts` trades speed for frame time. */
  encodeBake(frame: Frame, parts?: number): void;
  /** Counts the bakes that came into use, rough ones too: when it changes, the material on show did. */
  readonly version: number;
  /**
   * Turns `irradiance` into `scattered`. `blend` moves `scattered` only part of the way, 0 to 1: use it for a few
   * frames after `version` changed to fade from one material to the next instead of cutting.
   */
  encode(frame: Frame, blend?: number): void;
  dispose(): void;
}

function checkMedium(medium: SubsurfaceMedium) {
  const triple = (v: readonly number[]) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite);
  check(!!medium && triple(medium.extinction) && medium.extinction.every((s) => s > 0), 'medium.extinction');
  check(triple(medium.albedo) && medium.albedo.every((a) => a >= 0 && a <= 1), 'medium.albedo');
  check(Math.abs(medium.anisotropy) <= 0.95, 'medium.anisotropy');
  return structuredClone(medium);
}

function checkWalks(walks: number) {
  check(Number.isInteger(walks) && walks >= 64 && walks <= 65536, 'walks');
  return walks;
}
export async function createBakedSubsurface(gpu: Gpu, options: BakedSubsurfaceOptions): Promise<BakedSubsurface> {
  const { links = 128 } = options;
  let walks = checkWalks(options.walks ?? 1024);
  let medium = checkMedium(options.medium);
  check(Number.isInteger(links) && links >= 8 && links <= 1024, 'links');
  const mesh = 'prepared' in options ? options.prepared : prepareBakedSubsurface(options);
  const { vertices, spacing, columns, patches, detail } = mesh;
  const drawn = detail ? detail.vertices : vertices;

  const limit = Math.min(gpu.device.limits.maxStorageBufferBindingSize ?? 134217728, 134217728);
  const stride = 12 * (columns + 1) + 4 * Math.ceil(columns / 32);
  check(stride <= limit && 8 * links * vertices <= limit, 'positions (too many vertices for this many links)');
  const rows = Math.max(1, Math.min(vertices, 256, Math.floor(limit / stride)));
  const owned: StorageBuffer[] = [];
  const buffer = (bytes: number, access: 'read' | 'read-write' = 'read-write') => {
    const b = storage(gpu, bytes, access);
    owned.push(b);
    return b;
  };
  const upload = (data: Uint32Array | Float32Array) => {
    const b = buffer(data.byteLength, 'read');
    b.write(data as Uint32Array<ArrayBuffer>);
    return b;
  };
  const kernels: Compute[] = [];
  let disposed = false;
  function dispose() {
    disposed = true;
    for (const k of kernels.splice(0)) k.dispose();
    for (const b of owned.splice(0)) (b as StorageBuffer & { destroy?: () => void }).destroy?.();
  }
  function live() {
    if (disposed) throw new Error('baked-subsurface: disposed');
  }
  try {
    const irradiance = buffer(16 * drawn);
    const scattered = buffer(16 * drawn);
    // The result of the bake in use; `scattered` follows it at the pace the caller sets.
    const latest = buffer(16 * drawn);
    const coarseLight = detail ? buffer(16 * vertices) : irradiance;
    const coarse = detail ? buffer(16 * vertices) : latest;
    const pooled = buffer(16 * (columns - vertices));
    // The bake in use and the one being made.
    const table = () => ({ links: buffer(8 * links * vertices), shares: buffer(32 * vertices) });
    let front = table();
    let back = table();
    // Relief outlives a change of material: a rough bake borrows it from the last full one.
    const carvings = detail ? [buffer(16 * drawn), buffer(16 * drawn)] : [];
    carvings[0]?.write(new Float32Array(4 * drawn).fill(1));
    const sums = buffer(stride * rows);
    const make = (source: typeof walkShader, set: Record<string, unknown>) => {
      const k = compute(gpu, source, { set });
      kernels.push(k);
      return k;
    };
    const faceBuffer = upload(mesh.faces);
    const uploadTree = ({ nodes, order, triangles }: PreparedSubsurface['tree']) => ({
      nodes: upload(nodes),
      order: upload(order),
      triangles: upload(triangles),
    });
    const coarseTree = uploadTree(mesh.tree);
    let drawnTree = coarseTree;
    const coarseFans = { fanStart: upload(mesh.fans.start), fans: upload(mesh.fans.fans) };
    const walk = make(walkShader, {
      ...coarseTree,
      faces: faceBuffer,
      ...coarseFans,
      sums,
    });
    const sketch = make(sketchShader, {
      ...coarseTree,
      faces: faceBuffer,
      ...coarseFans,
      links: back.links,
      shares: back.shares,
    });
    const ease = make(easeShader, { latest, shown: scattered });
    const tone = buffer(24);
    const calibrate = make(calibrateShader, { tone });
    const starts = [0, ...patches.map(({ first }) => vertices + first), columns, 0];
    const levelStarts = [starts.slice(0, 4), starts.slice(4)];
    const keep = make(keepShader, {
      sums,
      links: back.links,
      shares: back.shares,
      tone,
      places: upload(mesh.places),
      levels: { starts: levelStarts },
    });
    const pool = make(collectShader, {
      light: coarseLight,
      listStart: upload(mesh.members.start),
      members: upload(mesh.members.members),
      average: pooled,
    });
    const gather = make(gatherShader, {
      irradiance: coarseLight,
      pooled,
      links: front.links,
      scattered: coarse,
      gather: { vertices, links },
    });
    // Rounds of smoothing go back and forth between `coarse` and a spare buffer, and end in `coarse`.
    const spare = buffer(16 * vertices);
    const rounds = [0, 1, 2, 3].map((i) =>
      make(smoothShader, {
        faces: faceBuffer,
        ...coarseFans,
        shares: front.shares,
        light: coarseLight,
        source: i % 2 ? spare : coarse,
        result: i % 2 ? coarse : spare,
        smoothing: { vertices, first: Number(i === 0), last: Number(i === 3) },
      })
    );
    let collect: Compute | undefined;
    let spread: Compute | undefined;
    let relief: Compute | undefined;
    let carve: Compute | undefined;
    if (detail) {
      drawnTree = uploadTree(detail.tree);
      relief = make(reliefShader, {
        ...drawnTree,
        fanStart: upload(detail.fans.start),
        fans: upload(detail.fans.fans),
        tone,
      });
      collect = make(collectShader, {
        light: irradiance,
        listStart: upload(detail.members.start),
        members: upload(detail.members.members),
        average: coarseLight,
        collect: { first: 0, count: vertices, sources: drawn },
      });
      const anchorBuffer = upload(detail.anchors);
      carve = make(carveShader, { anchors: anchorBuffer, faces: faceBuffer });
      spread = make(spreadShader, {
        anchors: anchorBuffer,
        faces: faceBuffer,
        coarse,
        coarseLight,
        shares: front.shares,
        relief: carvings[0],
        borrowed: 0,
        light: irradiance,
        scattered: latest,
      });
    }
    await Promise.all(kernels.map((k) => k.compile()));

    // Every material is baked twice. A sketch follows one walk per link, soon enough to keep up with someone
    // dragging a slider; the full bake then takes its place. That one goes over the coarse vertices block by block
    // and then, for a detailed mesh, over the relief of its vertices.
    const sketchRows = 1024;
    const reliefStep = 8;
    const slice = 32768;
    const slices = Math.ceil(drawn / slice);
    let reliefWalks = 0;
    let costs = [0, 0];
    function plan() {
      // Relief needs fewer walks: it only corrects the coarse result. Rounded up to whole steps.
      reliefWalks = reliefStep * Math.ceil(Math.min(256, walks / 8) / reliefStep);
      costs = [links * vertices, walks * vertices + (detail ? reliefWalks * drawn : 0)];
    }
    plan();
    let stage: 'sketch' | 'full' | 'done' = 'sketch';
    let row = 0;
    let done = 0;
    let part = 0;
    // Rows of `sums` that a bake cut short has left something in.
    let stale = 0;
    let version = 0;
    let shown = 0;
    let grainy = false;
    let waiting: { medium: SubsurfaceMedium; walks: number } | undefined;
    function restart(next: { medium: SubsurfaceMedium; walks: number }) {
      if (done > 0) stale = Math.max(stale, Math.min(rows, vertices - row));
      ({ medium, walks } = next);
      waiting = undefined;
      stage = 'sketch';
      row = done = part = 0;
      plan();
    }
    // What a material looks like, colour and proportions of its radius: relief is only as reusable as these match.
    const lookOf = ({ albedo, anisotropy: g, extinction }: SubsurfaceMedium) => {
      const shortest = Math.min(...extinction);
      return [
        ...albedo.map((a) => subsurfaceReflectance((a * (1 - g)) / (1 - a * g))),
        ...extinction.map((s) => shortest / s),
      ];
    };
    let carvedLook = lookOf(medium);
    function use(next: 'full' | 'done') {
      grainy = next === 'full';
      row = part = 0;
      stage = next;
      version++;
      [front, back] = [back, front];
      gather.set({ links: front.links });
      for (const round of rounds) round.set({ shares: front.shares });
      const now = lookOf(medium);
      if (!grainy) carvedLook = now;
      const change = Math.max(...now.map((x, i) => Math.abs(x - carvedLook[i]!)));
      spread?.set({ shares: front.shares, relief: carvings[0], borrowed: Math.min(1, 5 * change) });
      if (waiting) restart(waiting);
    }
    function encodeSketch(frame: Frame) {
      const count = Math.min(sketchRows, vertices - row);
      sketch.set({
        links: back.links,
        shares: back.shares,
        bake: { ...medium, spacing, firstRow: row, vertices, links },
      });
      frame.computePass({ label: 'baked-subsurface-sketch' }, (p) => p.dispatch(sketch, count));
      row += count;
      if (row === vertices) use('full');
    }
    function encodeCalibration(frame: Frame) {
      tone.write(new Uint32Array(6));
      const { anisotropy: g } = medium;
      // The share of light a thick block sends back, for bounces that go every way and lose as much light.
      const exact = medium.albedo.map((a) => subsurfaceReflectance((a * (1 - g)) / (1 - a * g)));
      calibrate.set({ bake: { ...medium, walks, relief: reliefWalks, inset: spacing * 1e-3 } });
      keep.set({ exact: { reflectance: exact } });
      relief?.set({ exact: { reflectance: exact } });
      frame.computePass({ label: 'baked-subsurface-calibrate' }, (p) => p.dispatch(calibrate, Math.ceil(walks / 64)));
    }
    function encodeRows(frame: Frame) {
      const block = Math.min(rows, vertices - row);
      const walksPerThread = 4;
      const amount = Math.min(512, walks - done);
      const bake = {
        ...medium,
        vertices,
        columns,
        firstRow: row,
        rows: block,
        walks,
        firstWalk: done,
        walksPerThread,
        links,
        spacing,
      };
      if (stale) {
        // Keeping links clears their sums. What it writes is replaced when these rows are baked.
        const count = stale;
        keep.set({ bake: { ...bake, firstRow: 0, rows: count }, links: back.links, shares: back.shares });
        frame.computePass({ label: 'baked-subsurface-clear' }, (p) => p.dispatch(keep, count));
        stale = 0;
      }
      walk.set({ bake });
      frame.computePass({ label: 'baked-subsurface-walk' }, (p) =>
        p.dispatch(walk, Math.ceil(amount / (64 * walksPerThread)), block)
      );
      done += amount;
      if (done < walks) return;
      keep.set({ bake, links: back.links, shares: back.shares });
      frame.computePass({ label: 'baked-subsurface-keep' }, (p) => p.dispatch(keep, block));
      row += block;
      done = 0;
    }
    function encodeRelief(frame: Frame) {
      const first = (part % slices) * slice;
      const count = Math.min(slice, drawn - first);
      const firstWalk = Math.floor(part / slices) * reliefStep;
      relief!.set({
        relief: carvings[1],
        bake: { ...medium, inset: spacing * 1e-3, first, count, firstWalk, walks: reliefStep },
      });
      frame.computePass({ label: 'baked-subsurface-relief' }, (p) => p.dispatch(relief!, Math.ceil(count / 64)));
      part++;
    }
    return {
      irradiance,
      scattered,
      tree: drawnTree,
      bytes: front.links.size,
      get ready() {
        return version > 0;
      },
      get fresh() {
        return stage !== 'sketch' && !waiting;
      },
      get version() {
        return version;
      },
      get progress() {
        if (stage === 'done') return 1;
        const all = costs[0]! + costs[1]!;
        if (stage === 'sketch') return (links * row) / all;
        const walked = walks * row + done * Math.min(rows, vertices - row) + part * slice * reliefStep;
        return Math.min(1 - 1e-6, (costs[0]! + walked) / all);
      },
      set(changes) {
        live();
        const last = waiting ?? { medium, walks };
        const next = {
          medium: changes.medium ? checkMedium(changes.medium) : last.medium,
          walks: checkWalks(changes.walks ?? last.walks),
        };
        // Let a sketch finish, so a dragged slider always has something new to show.
        if (stage === 'sketch' && row > 0) waiting = next;
        else restart(next);
      },
      encodeBake(frame, parts = 1) {
        live();
        for (let k = 0; k < parts && stage !== 'done'; k++) {
          if (stage === 'sketch') {
            encodeSketch(frame);
            continue;
          }
          if (row === 0 && done === 0 && part === 0) encodeCalibration(frame);
          if (row < vertices) encodeRows(frame);
          else encodeRelief(frame);
          if (row < vertices || (detail && part * reliefStep < reliefWalks * slices)) continue;
          if (carve) {
            carve.set({ shares: back.shares, relief: carvings[1] });
            frame.computePass({ label: 'baked-subsurface-carve' }, (p) => p.dispatch(carve!, Math.ceil(drawn / 64)));
            carvings.reverse();
          }
          use('done');
          // A waiting material starts in the next frame: this one's calibration is still being read.
          break;
        }
      },
      encode(frame, blend = 1) {
        live();
        check(blend >= 0 && blend <= 1, 'blend');
        if (!version) return;
        // Nothing to fade from the first time.
        ease.set({ ease: { count: drawn, blend: shown ? blend : 1 } });
        shown = version;
        frame.computePass({ label: 'baked-subsurface' }, (p) => {
          if (collect) p.dispatch(collect, Math.ceil(vertices / 64));
          for (const { first, count } of patches) {
            pool.set({ collect: { first, count, sources: vertices } });
            p.dispatch(pool, Math.ceil(count / 64));
          }
          p.dispatch(gather, Math.ceil(vertices / 64));
          if (grainy) for (const round of rounds) p.dispatch(round, Math.ceil(vertices / 64));
          if (spread) p.dispatch(spread, Math.ceil(drawn / 64));
          p.dispatch(ease, Math.ceil(drawn / 64));
        });
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
