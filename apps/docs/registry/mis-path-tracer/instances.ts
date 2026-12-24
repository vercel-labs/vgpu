import { compute, sampler, storage, texture, type Frame, type Gpu, type StorageBuffer, type Texture } from 'vgpu';
import { invertAffine, multiplyMatrices } from 'vgpu/scene';
import { createInstancedBvh, type InstancedBvhBatch, type InstancedBvhUpdate } from '../instanced-bvh/instanced-bvh';
import { buildLightTree } from '../light-tree/light-tree';
import { environmentLight, type MisEnvironment } from './environment';
import { check, release, settings, type MisSettings } from './mis-path-tracer';
import { createMotion, type MisMotion, type Size } from './motion';
import settleShader from './passes/settle.wgsl';
import showShader from './passes/show.wgsl';
import shader from './passes/instances.wgsl';

export type { MisEnvironment } from './environment';
export type { MisMotion } from './motion';

export interface MisMesh {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array;
  /** Two per vertex, needed by parts with maps. v runs down the image. */
  uvs?: Float32Array;
}
export interface MisPart {
  mesh: number;
  world: ArrayLike<number>;
  color: readonly number[];
  roughness: number;
  metal: number;
  emission?: readonly number[];
  /** Fine surface relief. Size is the grain spacing in scene units, slope is dimensionless. */
  grain?: { readonly size: number; readonly slope: number };
  /**
   * From 0 to 1, how far grooves or brush marks stretch reflections. Marks run along the mesh's u
   * coordinate, so give a turned part an angle there.
   */
  brushed?: number;
  /**
   * Layers of the tracer's `textures`. `color` multiplies the part's color. `finish` multiplies its
   * roughness by green and its metal by blue. `relief` is a tangent-space normal map, green up.
   * `tiling` repeats all three; default 1.
   */
  maps?: { readonly color?: number; readonly finish?: number; readonly relief?: number; readonly tiling?: number };
}
export interface MisTextures {
  /** A 2d-array of colors. Formats without -srgb are taken to hold sRGB-encoded values. */
  color?: Texture;
  /** A 2d-array of finish and relief layers, in rgba8unorm or another linear format. */
  detail?: Texture;
}
export interface MisInstanceOptions extends MisSettings {
  /**
   * Prepare encodePreview, which keeps a moving view clean. Costs 188 bytes per pixel of the
   * moving picture. `true` takes the defaults.
   */
  motion?: boolean | MisMotion;
  size: [number, number];
  /**
   * How large the picture of a moving view is along each side, as a share of `size` from 0.25 to 1. The
   * exact picture of a resting view is always full size. Default 1.
   */
  resolution?: number;
  meshes: readonly MisMesh[];
  parts: readonly MisPart[];
  /** Maps for the parts. The caller keeps and disposes them, and fills their smaller mip levels. */
  textures?: MisTextures;
  /**
   * The brightest that light may be after bouncing off a second surface. Without a limit, sun focused
   * by a shiny part adds rare sparks that take thousands of samples to settle. Direct light and
   * plain reflections are never limited. Default 12; Infinity turns it off.
   */
  indirectLimit?: number;
  /** Light from all around. Without it the surroundings are black. */
  environment?: MisEnvironment;
}

/** From this many lights on, each point looks for the ones that matter to it. */
const manyLights = 5;
const stride = 36;

/**
 * The running share of the surface up to and including each triangle, ending at one, and how
 * open the shape is. Outward area vectors cancel on a closed solid and add up on a flat panel.
 */
function emitterShape({ positions, indices }: MisMesh) {
  const point = (i: number) => {
    const at = 3 * indices[i]!;
    return [positions[at]!, positions[at + 1]!, positions[at + 2]!] as const;
  };
  const origin = point(0);
  const net = [0, 0, 0];
  let total = 0,
    volume = 0;
  const sums = Array.from({ length: indices.length / 3 }, (_, i) => {
    const [a, b, c] = [0, 1, 2].map((k) => point(3 * i + k).map((v, axis) => v - origin[axis]!)) as [
      number[],
      number[],
      number[],
    ];
    const u = b.map((v, axis) => v - a[axis]!),
      v = c.map((v, axis) => v - a[axis]!);
    const area = [0, 1, 2].map((k) => u[(k + 1) % 3]! * v[(k + 2) % 3]! - u[(k + 2) % 3]! * v[(k + 1) % 3]!);
    area.forEach((value, axis) => {
      net[axis] = net[axis]! + value;
      volume += value * a[axis]!;
    });
    total += Math.hypot(...area);
    return total;
  });
  check(total > 0, 'emitter area');
  const openness = Math.min(1, Math.max(0.02, Math.hypot(...net) / total));
  const low = [Infinity, Infinity, Infinity],
    high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < indices.length; i++)
    point(i).forEach((v, k) => {
      low[k] = Math.min(low[k]!, v);
      high[k] = Math.max(high[k]!, v);
    });
  return {
    shares: Float32Array.from(sums, (sum) => sum / total),
    openness: volume < 0 ? -openness : openness,
    area: total / 2,
    low,
    high,
  };
}
type Shape = ReturnType<typeof emitterShape>;

/** The box of a mesh in the world, and what its light amounts to. */
function treeLight({ low, high, area }: Shape, world: ArrayLike<number>, emission: ArrayLike<number>) {
  const centre = [0, 1, 2].map(
    (row) => world[12 + row]! + [0, 1, 2].reduce((sum, k) => sum + (world[4 * k + row]! * (low[k]! + high[k]!)) / 2, 0),
  );
  const half = [0, 1, 2].map((row) =>
    [0, 1, 2].reduce((sum, k) => sum + (Math.abs(world[4 * k + row]!) * (high[k]! - low[k]!)) / 2, 0),
  );
  const [a, b, c] = [0, 4, 8].map((k) => [world[k]!, world[k + 1]!, world[k + 2]!]) as [number[], number[], number[]];
  const volume = Math.abs(
    a[0]! * (b[1]! * c[2]! - b[2]! * c[1]!) - a[1]! * (b[0]! * c[2]! - b[2]! * c[0]!) + a[2]! * (b[0]! * c[1]! - b[1]! * c[0]!),
  );
  const luma = 0.2126 * emission[0]! + 0.7152 * emission[1]! + 0.0722 * emission[2]!;
  return {
    low: centre.map((v, k) => v - half[k]!),
    high: centre.map((v, k) => v + half[k]!),
    power: luma * area * volume ** (2 / 3),
  };
}

/** Frames after the last change before the exact average starts. */
const pause = 24;
/**
 * Samples the exact average needs to replace the preview. A preview that was scaled up gains most from
 * an early change, and the grain that is left falls on smaller pixels.
 */
const ready = (resolution: number) => (resolution < 1 ? 128 : 256);

/** How large the picture of a moving view is that will be shown at this size. */
export function movingSize(size: Size, resolution: number): Size {
  check(resolution >= 0.25 && resolution <= 1, 'resolution');
  return [Math.max(1, Math.round(size[0] * resolution)), Math.max(1, Math.round(size[1] * resolution))];
}

/** The most pixels, in all and along one side, that this device can average. */
function most(gpu: Gpu) {
  const { maxStorageBufferBindingSize, maxBufferSize, maxTextureDimension2D } = gpu.gpu.limits;
  return { pixels: Math.floor(Math.min(maxStorageBufferBindingSize, maxBufferSize) / 16), side: Math.min(8192, maxTextureDimension2D) };
}

/** The same shape, made smaller where this device could not trace that many pixels. */
export function fittingSize(gpu: Gpu, [width, height]: Size): Size {
  const { pixels, side } = most(gpu);
  const share = Math.min(1, Math.sqrt(pixels / (width * height)), side / Math.max(width, height));
  return share === 1 ? [width, height] : [Math.max(1, Math.floor(width * share)), Math.max(1, Math.floor(height * share))];
}

function plainImages(gpu: Gpu, size: Size) {
  const { pixels, side } = most(gpu);
  check(
    Array.isArray(size) &&
      size.length === 2 &&
      size.every((x) => Number.isInteger(x) && x > 0 && x <= side) &&
      size[0] * size[1] <= pixels,
    'size',
  );
  const bytes = size[0] * size[1] * 16;
  const [samples, mean] = [storage(gpu, bytes), storage(gpu, bytes)];
  let still: Texture | undefined;
  return {
    size: [...size] as Size,
    samples,
    mean,
    still: () =>
      (still ??= texture(gpu, {
        kind: '2d',
        size,
        format: 'rgba16float',
        usage: ['storage_binding', 'texture_binding', 'copy_src'],
        label: 'mis-still',
      })),
    dispose() {
      release(samples);
      release(mean);
      still?.destroy();
    },
  };
}

/** Input order is the public instance ID. The tracer owns the BVH and all shading data. */
export async function createMisInstancedPathTracer(gpu: Gpu, options: MisInstanceOptions) {
  const { parts, meshes, textures = {}, indirectLimit = 12 } = options;
  check(indirectLimit > 0, 'indirectLimit');
  const limits = gpu.gpu.limits;
  check(limits.maxStorageBuffersPerShaderStage >= 8, 'storage binding count');
  const limit = Math.min(limits.maxStorageBufferBindingSize, limits.maxBufferSize);
  let count = 0;
  const bases = meshes.map(({ indices }) => {
    const base = count;
    count += indices.length / 3;
    return base;
  });
  check(count > 0 && count * 96 <= limit && parts.length > 0 && parts.length * stride * 4 <= limit, 'scene size');
  for (const name of ['color', 'detail'] as const) {
    const map = textures[name];
    check(!map || map.kind === '2d-array', `textures.${name}`);
  }
  const bvh = await createInstancedBvh(gpu, {
    meshes: meshes.map(({ positions, indices }, meshId) => ({ positions, indices, meshId })),
    instances: parts.map(({ mesh, world }, instanceId) => ({ instanceId, meshId: mesh, world })),
  });
  const undo: (() => void)[] = [() => bvh.dispose()];
  function cleanup() {
    for (const step of undo.splice(0).reverse()) step();
  }
  function upload(data: Float32Array<ArrayBuffer> | Uint32Array<ArrayBuffer>) {
    const b = storage(gpu, data.byteLength, 'read');
    undo.push(() => release(b));
    b.write(data);
    return b;
  }
  // A shader names every image it might use. One texel stands in for the ones that are not there.
  function blank(kind: '2d' | '2d-array' | 'seen') {
    const shape = kind === '2d-array' ? ({ kind, layers: 1 } as const) : ({ kind: '2d' } as const);
    const t = texture(gpu, {
      ...shape,
      size: [1, 1],
      format: kind === '2d-array' ? 'rgba8unorm' : 'rgba32uint',
      usage: kind === '2d' ? ['storage_binding'] : ['texture_binding'],
      label: 'mis-blank',
    });
    undo.push(() => t.destroy());
    return t;
  }
  try {
    // Shading follows original triangle IDs, not the BVH's leaf permutation.
    const corners = new Float32Array(count * 24);
    meshes.forEach(({ positions, normals, indices, uvs }, mesh) => {
      check(normals.length === positions.length, 'normals');
      check(!uvs || uvs.length === (positions.length / 3) * 2, 'uvs');
      indices.forEach((index, i) => {
        const offset = bases[mesh]! * 24 + i * 8;
        const start = index * 3;
        const n = normals.subarray(start, start + 3);
        const length = Math.hypot(...n);
        check(length > 0 && Number.isFinite(length), 'normal');
        corners.set(positions.subarray(start, start + 3), offset);
        for (let j = 0; j < 3; j++) corners[offset + 4 + j] = n[j]! / length;
        if (uvs) {
          corners[offset + 3] = uvs[2 * index]!;
          corners[offset + 7] = uvs[2 * index + 1]!;
        }
      });
    });
    const data = new Float32Array(parts.length * stride);
    const ids = new Uint32Array(data.buffer);
    const lights: number[] = [];
    function layer(map: number | undefined, source: Texture | undefined) {
      if (map === undefined) return 0;
      check(!!source && Number.isInteger(map) && map >= 0 && map < Math.min(255, source.layers), 'maps');
      return map + 1;
    }
    parts.forEach(({ world, color, roughness, metal, mesh, grain, maps, brushed = 0, emission = [0, 0, 0] }, id) => {
      check(color.length === 3 && color.every((v) => v >= 0 && v <= 1), 'color');
      check(emission.length === 3 && emission.every((v) => v >= 0 && Number.isFinite(Math.fround(v))), 'emission');
      check(roughness >= 0.05 && roughness <= 1 && metal >= 0 && metal <= 1, 'finish');
      const offset = stride * id;
      data.set(world, offset);
      data.set([...color, roughness, ...emission, metal], offset + 16);
      ids[offset + 24] = bases[mesh]!;
      ids[offset + 25] = meshes[mesh]!.indices.length / 3;
      if (grain) {
        check(
          grain.size > 0 && Number.isFinite(grain.size) && Number.isFinite(Math.fround(1 / grain.size)),
          'grain size',
        );
        check(grain.slope >= 0 && grain.slope <= 1, 'grain slope');
        data[offset + 26] = 1 / grain.size;
        data[offset + 27] = grain.slope;
      }
      check(brushed >= 0 && brushed <= 1, 'brushed');
      check(!brushed || !!meshes[mesh]!.uvs, 'uvs of a brushed part');
      data[offset + 32] = brushed;
      // Brush marks take their direction from the scaled coordinates, also without maps.
      data[offset + 31] = 1;
      if (emission.some((v) => v > 0)) {
        ids[offset + 30] = lights.length;
        lights.push(id);
      } else if (maps) {
        const { tiling = 1 } = maps;
        check(!!meshes[mesh]!.uvs, 'uvs of a part with maps');
        check(tiling > 0 && Number.isFinite(tiling), 'maps.tiling');
        ids[offset + 30] =
          layer(maps.color, textures.color) |
          (layer(maps.finish, textures.detail) << 8) |
          (layer(maps.relief, textures.detail) << 16);
        data[offset + 31] = tiling;
      }
    });
    // Pick luminous triangles by area. A nonuniform scale only makes that choice
    // less even: the integrator divides by the world area of what it got.
    const list: number[] = [...lights];
    const shapes = new Map<number, Shape & { start: number }>();
    for (const id of lights) {
      const { mesh } = parts[id]!;
      let shape = shapes.get(mesh);
      if (!shape) {
        shape = { ...emitterShape(meshes[mesh]!), start: list.length };
        shapes.set(mesh, shape);
        for (const bits of new Uint32Array(shape.shares.buffer)) list.push(bits);
      }
      ids[stride * id + 28] = shape.start;
      data[stride * id + 29] = shape.openness;
    }
    const tree = lights.length >= manyLights ? list.length : 0;
    const table = new Uint32Array(tree ? tree + (2 * lights.length - 1) * 8 + lights.length : Math.max(1, list.length));
    table.set(list);
    const paths = table.length - lights.length;
    function plantTree() {
      if (!tree) return;
      const built = buildLightTree(
        lights.map((id) => {
          const at = stride * id;
          return treeLight(shapes.get(parts[id]!.mesh)!, data.subarray(at, at + 16), data.subarray(at + 20, at + 23));
        }),
      );
      table.set(new Uint32Array(built.nodes), tree);
      table.set(built.paths, paths);
    }
    plantTree();
    const sky = await environmentLight(gpu, options.environment);
    undo.push(() => sky.dispose());
    const surfaces = upload(data);
    const emitters = upload(table);
    const wrap = { addressModeU: 'repeat', magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' } as const;
    const shared = {
      surfaces,
      corners: upload(corners),
      colours: textures.color ?? blank('2d-array'),
      details: textures.detail ?? blank('2d-array'),
      sky: sky.map,
      tiled: sampler(gpu, { ...wrap, addressModeV: 'repeat', maxAnisotropy: 1 }),
      around: sampler(gpu, wrap),
    };
    const encoded = Number(!textures.color?.format.endsWith('-srgb'));
    // Where every part was in the last frame that encodePreview drew.
    const shown = new Float32Array(parts.length * 16);
    parts.forEach(({ world }, id) => shown.set(world, 16 * id));
    let { resolution = 1 } = options;
    let camera = settings(options);
    let image = plainImages(gpu, options.size);
    undo.push(() => image.dispose());
    const motion = options.motion
      ? createMotion(
          gpu,
          movingSize(image.size, resolution),
          {
            ...shared,
            background: sky.background,
            strength: sky.strength,
            rotation: sky.rotation,
            encoded,
            poses: shown,
            meshes: meshes.map(({ positions, indices }, mesh) => ({
              corners: Float32Array.from({ length: 3 * indices.length }, (_, i) => positions[3 * indices[Math.floor(i / 3)]! + (i % 3)]!),
              parts: parts.flatMap((part, id) => (part.mesh === mesh ? [id] : [])),
            })),
          },
          options.motion === true ? {} : options.motion,
        )
      : undefined;
    if (motion) undo.push(() => motion.dispose());
    const unused = { light: blank('2d'), points: blank('2d'), visible: blank('seen') };
    function kernel(source: Parameters<typeof compute>[1], label: string) {
      const k = compute(gpu, source, { label });
      undo.push(() => k.dispose());
      return k;
    }
    const trace = kernel(shader, 'mis-trace').set({ ...bvh.tables, ...shared, emitters, skySums: sky.sums });
    const settle = kernel(settleShader, 'mis-settle');
    const show = kernel(showShader, 'mis-show');
    await Promise.all([trace, settle, show, motion].map((k) => k?.compile()));
    // Samples of the plain average that are complete, the next row to trace of the one after,
    // and frames since anything changed.
    let samples = 0,
      row = 0,
      quiet = 0,
      disposed = false;
    let preview: Texture | undefined;
    function live() {
      if (disposed) throw new Error('mis-path-tracer: disposed');
    }
    function restart() {
      samples = row = quiet = 0;
    }
    const groups = (n: number) => Math.ceil(n / 8);
    function traceSet(size: Size, index: number, frameScene: Record<string, unknown>, images: Record<string, unknown>) {
      const { eye, look, fov, bounces, mode, seed } = camera;
      trace.set({
        ...images,
        samples: image.samples,
        camera: {
          eye,
          aim: look,
          scale: Math.tan((fov * Math.PI) / 360),
          depth: bounces,
          roulette: Number(camera.roulette),
          size,
          lights: lights.length,
          mode: ['both', 'light', 'bsdf'].indexOf(mode),
          index,
          seed,
        },
        scene: {
          background: sky.background,
          tree,
          paths,
          sky: sky.strength,
          turn: sky.rotation,
          encoded,
          limit: Math.min(indirectLimit, 1e20),
          ...frameScene,
        },
      });
    }
    /** Add rows of one more sample to the plain average. */
    function settleRows(frame: Frame, rows: number) {
      check(samples < 0xffffffff, 'samples');
      const [width, height] = image.size;
      const count = Math.min(rows, height - row);
      traceSet(image.size, samples, { jitter: [0, 0], moving: 0, turnOrRow: row }, unused);
      settle.set({ samples: image.samples, mean: image.mean, settle: { width, rows: count, first: row, count: samples } });
      frame.computePass({ label: 'mis-trace' }, (p) => p.dispatch(trace, groups(width), groups(count)));
      frame.computePass({ label: 'mis-settle' }, (p) => p.dispatch(settle, groups(width), groups(count)));
      row += count;
      if (row < height) return false;
      row = 0;
      samples++;
      return true;
    }
    // Poses as of the last frame that light was carried from.
    const moved = new Set<number>();
    let relit = false;
    const back = new Float32Array(16);
    function moves() {
      const matrices = new Float32Array(parts.length * 16);
      for (let i = 0; i < matrices.length; i++) matrices[i] = Number((i % 16) % 5 === 0);
      for (const id of moved) {
        const now = data.subarray(stride * id, stride * id + 16);
        const before = shown.subarray(16 * id, 16 * id + 16);
        multiplyMatrices(before, invertAffine(now, back), matrices.subarray(16 * id, 16 * id + 16));
        before.set(now);
      }
      moved.clear();
      return matrices;
    }
    let stale = false,
      wilted = false;
    // Several changes may come before one frame. Write them, and plant the tree, once.
    function changed(light: boolean) {
      stale = true;
      wilted ||= light;
      restart();
    }
    function flush() {
      if (wilted && tree) {
        plantTree();
        emitters.write(table);
      }
      if (stale) surfaces.write(data);
      stale = wilted = false;
    }
    const isLight = new Set(lights);
    return {
      /** Complete samples of the plain average since the last change. */
      get samples() {
        return samples;
      },
      /** The plain average, untouched by anything encodePreview does to keep motion clean. */
      get output() {
        live();
        return image.mean;
      },
      /** Add one sample per pixel to `output`, or finish one that encodePreview began. */
      encode(frame: Frame) {
        live();
        flush();
        settleRows(frame, image.size[1] - row);
      },
      /**
       * Instead of encode: draw the view for display, in linear light. While things move, light comes
       * from this frame and the ones before. Soon after they stop, the plain average builds up out of
       * sight and then takes over, or right away if encode came first. Call it again for every frame, and
       * bind what it returns in that frame.
       * With a `resolution` below 1 a moving picture is smaller than a resting one: sample it, scaled.
       */
      encodePreview(frame: Frame): Texture {
        live();
        check(!!motion, 'encodePreview without the motion option');
        flush();
        // Samples from encode with nothing drawn yet: show those at once.
        const exact = samples > 0 && !preview;
        if (!exact && (quiet < pause || !preview)) {
          const posed = moved.size > 0;
          // moves() also brings the shown poses up to date and forgets which parts moved.
          const matrices = posed || relit ? moves() : undefined;
          motion.move(matrices, posed ? shown : undefined, relit);
          relit = false;
          const { light, points, visible, jitter, size, sequence } = motion.trace;
          motion.encodeSurfaces(frame, camera);
          traceSet(size, 0, { jitter, moving: 1, turnOrRow: sequence }, { light, points, visible });
          frame.computePass({ label: 'mis-trace' }, (p) => p.dispatch(trace, groups(size[0]), groups(size[1])));
          preview = motion.encodePicture(frame, camera);
          quiet++;
          return preview;
        }
        // With nothing to react to, a frame may take twice the rays of a moving one.
        const done = settleRows(frame, Math.max(8, 8 * Math.ceil((image.size[1] * Math.min(1, 2 * resolution ** 2)) / 8)));
        if (!exact && samples < ready(resolution) && preview) return preview;
        const still = image.still();
        // Each row is an average of its own, so an unfinished sample can be shown too.
        if (done || exact) {
          show.set({ mean: image.mean, picture: still, show: { width: image.size[0] } });
          frame.computePass({ label: 'mis-show' }, (p) => p.dispatch(show, groups(image.size[0]), groups(image.size[1])));
        }
        return still;
      },
      set(changes: MisSettings) {
        live();
        camera = settings({ ...camera, ...changes });
        restart();
      },
      resize(size: [number, number], share = resolution) {
        live();
        const moving = movingSize(size, share);
        const previous = image;
        image = plainImages(gpu, size);
        previous.dispose();
        resolution = share;
        motion?.resize(moving);
        preview = undefined;
        restart();
      },
      /** Forget everything, for a cut to another view or after a frame that was never submitted. */
      reset() {
        live();
        motion?.forget();
        preview = undefined;
        restart();
      },
      query(frame: Frame, batch: InstancedBvhBatch) {
        bvh.encode(frame, batch);
      },
      /**
       * Move parts. When a move changes no light, like a record that spins in place, pass
       * `{ relights: false }` so the preview can keep all it knows.
       */
      setTransforms(update: InstancedBvhUpdate, { relights = true } = {}) {
        bvh.set(update);
        if (!update.transforms.length) return;
        let light = false;
        for (const { instanceId, world } of update.transforms) {
          data.set(world, stride * instanceId);
          moved.add(instanceId);
          light ||= isLight.has(instanceId);
        }
        relit ||= relights;
        changed(light);
      },
      /** Dim, brighten or recolor parts that had an emission from the start. Black turns one off. */
      setEmission(changes: readonly { instanceId: number; emission: readonly number[] }[]) {
        for (const { instanceId, emission } of changes) {
          check(isLight.has(instanceId), 'instanceId of a light');
          check(emission.length === 3 && emission.every((v) => v >= 0 && Number.isFinite(Math.fround(v))), 'emission');
        }
        if (!changes.length) return;
        // A light that is off still has to be told apart from a surface that never was one.
        for (const { instanceId, emission } of changes)
          data.set(
            emission.map((v) => Math.max(v, 1e-12)),
            stride * instanceId + 20,
          );
        relit = true;
        changed(true);
      },
      dispose() {
        disposed = true;
        cleanup();
      },
    };
  } catch (error) {
    cleanup();
    throw error;
  }
}

/** Blender export: little-endian float32 xyz + normal, or xyz + normal + uv, then separate uint16 indices. */
export function misDecodeMesh(mesh: { vertices: string; indices: string; uv?: boolean }): MisMesh {
  function bytes(text: string) {
    return Uint8Array.from(atob(text), (ch) => ch.charCodeAt(0)).buffer;
  }
  const size = mesh.uv ? 8 : 6;
  const data = new Float32Array(bytes(mesh.vertices));
  check(data.length % size === 0, 'vertex stride');
  const count = data.length / size;
  const positions = new Float32Array(3 * count);
  const normals = new Float32Array(3 * count);
  const uvs = mesh.uv ? new Float32Array(2 * count) : undefined;
  for (let i = 0; i < count; i++) {
    positions.set(data.subarray(size * i, size * i + 3), 3 * i);
    normals.set(data.subarray(size * i + 3, size * i + 6), 3 * i);
    uvs?.set(data.subarray(size * i + 6, size * i + 8), 2 * i);
  }
  return { positions, normals, indices: new Uint32Array(new Uint16Array(bytes(mesh.indices))), ...(uvs && { uvs }) };
}
