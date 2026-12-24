import {
  compute,
  draw,
  geometry,
  sampler,
  storage,
  target,
  texture,
  type Compute,
  type Frame,
  type Gpu,
  type StorageBuffer,
  type Target,
  type Texture,
} from 'vgpu';
import visibleShader from './passes/visible.wgsl';
import softenShader from './passes/soften.wgsl';
import carryShader from './passes/carry.wgsl';
import composeShader from './passes/compose.wgsl';
import averageShader from './passes/average.wgsl';

type Point = [number, number, number];
export type Size = [number, number];
export interface Eye {
  eye: Point;
  look: Point;
  fov: number;
}
export interface MisMotion {
  /** Frames of matte light to average while things move. Higher is smoother. Default 32. */
  matte?: number;
  /** The same for reflections, on polished and on rough parts. Default [6, 32]. */
  glossy?: readonly [number, number];
  /** At most this many for both while lights or shadows move. Lower follows them faster. Default 12. */
  relit?: number;
  /** Frames of the finished picture to average, which smooths edges. Default 8. */
  picture?: number;
}
/** What the passes need to know about the scene. */
export interface MotionScene {
  surfaces: StorageBuffer;
  corners: StorageBuffer;
  colours: Texture;
  details: Texture;
  sky: Texture;
  tiled: GPUSampler;
  around: GPUSampler;
  background: readonly number[];
  strength: number;
  rotation: number;
  encoded: number;
  /** For each mesh, the corners of its triangles one after another and the parts that show it. */
  meshes: readonly { corners: Float32Array<ArrayBuffer>; parts: readonly number[] }[];
  /** 16 numbers for each part. */
  poses: Float32Array;
}

/** Subpixel positions that fill a pixel evenly (Halton 2,3), the same one for the whole image. */
export function pixelOffset(index: number): [number, number] {
  function inverse(base: number) {
    let value = 0,
      scale = 1 / base;
    for (let n = index; n > 0; n = Math.floor(n / base)) {
      value += scale * (n % base);
      scale /= base;
    }
    return value;
  }
  return [inverse(2), inverse(3)];
}

function images(gpu: Gpu, size: Size) {
  const made: (() => void)[] = [];
  function image(format: GPUTextureFormat, label: string) {
    const usage = ['storage_binding', 'texture_binding', 'copy_src'] as const;
    const t = texture(gpu, { kind: '2d', size, format, usage, label });
    made.push(() => t.destroy());
    return t;
  }
  const light = (label: string) => image('rgba32uint', label);
  const visible = target(gpu, { size, format: 'rg32uint', depth: 'depth32float', label: 'mis-visible' });
  // The public Target type has no destroy; offscreen targets implement it.
  made.push(() => (visible as Target & { destroy?: () => void }).destroy?.());
  return {
    size,
    visible,
    light: light('mis-light'),
    soft: [light('mis-soft-a'), light('mis-soft-b'), light('mis-soft-c')] as [Texture, Texture, Texture],
    points: [light('mis-points-a'), light('mis-points-b')] as [Texture, Texture],
    averages: [light('mis-average-a'), light('mis-average-b')] as [Texture, Texture],
    colour: image('rgba16float', 'mis-colour'),
    alone: image('rgba16float', 'mis-alone'),
    softer: image('rgba16float', 'mis-softer'),
    motion: image('rgba16float', 'mis-motion'),
    pictures: [image('rgba16float', 'mis-picture-a'), image('rgba16float', 'mis-picture-b')] as [Texture, Texture],
    dispose() {
      for (const undo of made) undo();
    },
  };
}

/**
 * Draws a view that moves. Surfaces, print and edges are found anew in every frame. Only light is
 * averaged over time, along the surfaces it fell on.
 */
export function createMotion(gpu: Gpu, initial: Size, scene: MotionScene, options: MisMotion) {
  const { matte = 32, glossy = [6, 32], relit = 12, picture = 8 } = options;
  for (const [name, value] of Object.entries({ matte, polished: glossy[0], rough: glossy[1], relit, picture }))
    if (!(value >= 1 && value <= 1000)) throw new RangeError(`mis-path-tracer: invalid motion.${name}`);
  let image = images(gpu, initial);
  const order = scene.meshes.flatMap(({ parts }) => parts);
  // One stream per mesh for the corners, one for all parts in the order they are drawn.
  const stride = 17;
  const placed = new Float32Array(stride * order.length);
  const ids = new Uint32Array(placed.buffer);
  function place(poses: Float32Array) {
    order.forEach((part, i) => {
      placed.set(poses.subarray(16 * part, 16 * part + 16), stride * i);
      ids[stride * i + 16] = part;
    });
  }
  place(scene.poses);
  let first = 0;
  const shapes = scene.meshes.flatMap(({ corners, parts }) => {
    if (!parts.length) return [];
    const start = first;
    first += parts.length;
    const rows = Object.fromEntries(['x', 'y', 'z', 'origin'].map((name, i) => [name, { format: 'float32x4', offset: 16 * i } as const]));
    const shape = geometry(gpu, {
      label: 'mis-shape',
      vertexCount: corners.length / 3,
      instanceCount: parts.length,
      buffers: [
        { data: corners, attributes: { point: 'float32x3' } },
        {
          data: placed.slice(stride * start, stride * first),
          stepMode: 'instance',
          stride: 4 * stride,
          attributes: { ...rows, part: { format: 'uint32', offset: 64 } },
        },
      ],
    });
    return [{ shape, start, count: parts.length }];
  });
  const identity = Float32Array.from({ length: order.length * 16 }, (_, i) => Number((i % 16) % 5 === 0));
  const moves = storage(gpu, identity.byteLength, 'read');
  moves.write(identity);
  const { surfaces, corners } = scene;
  const drawings = shapes.map(({ shape }) =>
    draw(gpu, {
      shader: visibleShader,
      label: 'mis-visible',
      geometry: shape,
      // Depth falls toward zero with distance, which keeps far surfaces apart.
      depth: { compare: 'greater' },
    }),
  );
  const kernels: Compute[] = [];
  function kernel(shader: Parameters<typeof compute>[1], label: string, constants?: Record<string, number>) {
    const k = compute(gpu, shader, { label, constants });
    kernels.push(k);
    return k;
  }
  const soften = [1, 2, 4, 8].map((spacing) => kernel(softenShader, `mis-soften-${spacing}`, { spacing }));
  const carry = kernel(carryShader, 'mis-carry').set({ moves });
  const { colours, details, sky, tiled, around } = scene;
  const compose = kernel(composeShader, 'mis-compose').set({ surfaces, corners, moves, colours, details, sky, tiled, around });
  const average = kernel(averageShader, 'mis-average').set({
    between: sampler(gpu, { magFilter: 'linear', minFilter: 'linear' }),
  });
  let turn = 0,
    sequence = 0,
    known = 0,
    moved = false,
    relight = false;
  let before: ReturnType<typeof lens> | undefined;
  function lens({ eye, look, fov }: Eye) {
    return { eye, scale: Math.tan((fov * Math.PI) / 360), aim: look, jitter: pixelOffset(1 + (sequence % 64)), size: image.size };
  }
  return {
    compile: () => Promise.all([...drawings.map((d) => d.compile(image.visible)), ...kernels.map((k) => k.compile())]),
    /** What passes/instances.wgsl writes and reads in this frame. */
    get trace() {
      return {
        light: image.light,
        points: image.points[turn]!,
        visible: image.visible,
        jitter: pixelOffset(1 + (sequence % 64)),
        size: image.size,
        sequence,
      };
    },
    /**
     * Pass where each part was in the last encoded frame, relative to now, and where it is, or nothing
     * if all stayed. Say whether that changed any light.
     */
    move(matrices?: Float32Array<ArrayBuffer>, poses?: Float32Array, changedLight = !!matrices) {
      if (poses) {
        place(poses);
        for (const { shape, start, count } of shapes)
          shape.buffers[1]!.write(placed.subarray(stride * start, stride * (start + count)));
      }
      if (matrices) moves.write(matrices);
      else if (moved) moves.write(identity);
      moved = !!matrices;
      relight = changedLight;
    },
    forget() {
      known = 0;
    },
    resize(size: Size) {
      const previous = image;
      image = images(gpu, size);
      previous.dispose();
      known = 0;
    },
    /** Before tracing: find what every pixel shows. */
    encodeSurfaces(frame: Frame, camera: Eye) {
      const eye = lens(camera);
      for (const d of drawings) d.set({ eye });
      frame.pass({ target: image.visible, clear: [0, 0, 0, 0], clearDepth: 0 }, (pass) => {
        for (const d of drawings) pass.draw(d);
      });
    },
    /** After tracing: average its light and lay it over the surfaces. */
    encodePicture(frame: Frame, camera: Eye) {
      const now = lens(camera);
      const last = known && before ? before : now;
      const { light, soft, points, averages, colour, alone, softer, motion, pictures, size } = image;
      const other = 1 - turn;
      function run(k: Compute, label: string) {
        frame.computePass({ label }, (p) => p.dispatch(k, Math.ceil(size[0] / 8), Math.ceil(size[1] / 8)));
      }
      const steps = [light, soft[0], soft[1], soft[2], soft[0]];
      soften.forEach((k, i) => {
        k.set({ source: steps[i], points: points[turn], result: steps[i + 1], eye: now });
        run(k, 'mis-soften');
      });
      const narrow = soft[1],
        wide = soft[0];
      // Right after a cut there is less to average, so the first frames count for more.
      const frames = (most: number) => Math.min(known + 1, relight ? Math.min(relit, most) : most);
      carry.set({
        narrow,
        wide,
        points: points[turn],
        pointsBefore: points[other],
        averageBefore: averages[other],
        average: averages[turn],
        carry: {
          now,
          before: last,
          frame: sequence,
          known: Number(known > 0),
          matte: frames(matte),
          polished: frames(glossy[0]),
          rough: frames(glossy[1]),
        },
      });
      run(carry, 'mis-carry');
      compose.set({
        visible: image.visible,
        average: averages[turn],
        narrow,
        wide,
        colour,
        alone,
        softer,
        motion,
        compose: {
          now,
          before: last,
          background: scene.background,
          sky: scene.strength,
          turn: scene.rotation,
          encoded: scene.encoded,
        },
      });
      run(compose, 'mis-compose');
      average.set({
        colour,
        alone,
        softer,
        motion,
        before: pictures[other],
        picture: pictures[turn],
        average: { size, frames: Math.min(known + 1, picture), known: Number(known > 0), frame: sequence },
      });
      run(average, 'mis-average');
      const result = pictures[turn]!;
      before = now;
      known++;
      sequence++;
      turn = other;
      return result;
    },
    dispose() {
      for (const d of drawings) d.dispose();
      for (const { shape } of shapes) shape.destroy();
      for (const k of kernels) k.dispose();
      image.dispose();
      (moves as StorageBuffer & { destroy?: () => void }).destroy?.();
    },
  };
}
