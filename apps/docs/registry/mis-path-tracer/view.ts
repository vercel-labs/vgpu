import { effect, sampler, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { composeMatrix, orbitRig, rigPose } from 'vgpu/scene';
import {
  createMisInstancedPathTracer,
  fittingSize,
  misDecodeMesh,
  movingSize,
  type MisInstanceOptions,
  type MisMesh,
  type MisPart,
  type MisMotion,
} from './instances';
import { createPyramidBloom } from '../pyramid-bloom/pyramid-bloom';
import shader from './passes/view.wgsl';
import copyShader from './passes/copy.wgsl';
import glowShader from './passes/view-glow.wgsl';

type Point = [number, number, number];
type Size = [number, number];
interface Model {
  /** Decoded meshes, or the base64 pairs that misDecodeMesh reads. */
  meshes: readonly (MisMesh | { vertices: string; indices: string; uv?: boolean })[];
  parts: readonly MisPart[];
  eye: readonly number[];
  aim: readonly number[];
  fov: number;
  /** Aspect ratio below which the horizontal framing is preserved. */
  fitAspect?: number;
}
export interface MisPanel {
  center: Point;
  halfSize: Size;
  rotation?: Point;
  color?: Point;
  emission?: Point;
}

/** A Y-up, XZ rectangle for a softbox or a studio wall. */
function panel(mesh: number, { center, halfSize, rotation, color, emission }: MisPanel): MisPart {
  const world = composeMatrix(
    { position: center, rotation, scale: [halfSize[0], 1, halfSize[1]] },
    new Float32Array(16),
  );
  return { mesh, world, color: color ?? [1, 1, 1], emission, roughness: 0.68, metal: 0 };
}

/** Produce a progressive view without owning the target, frame or animation clock. */
export async function createMisView(
  gpu: Gpu,
  model: Model,
  panels: readonly MisPanel[],
  /** What it will draw to, or just a size. */
  output: Size | Surface | Target,
  {
    glow,
    density = 1,
    ...options
  }: Pick<MisInstanceOptions, 'textures' | 'environment' | 'bounces' | 'indirectLimit'> & {
    motion?: MisMotion;
    /**
     * Pixels to draw per CSS pixel and side while things move, on displays that have more. The picture is
     * scaled up from there. Costs grow with its square. A resting view, or one drawn to a target,
     * gets every pixel that the device can trace. Default 1.
     */
    density?: number;
    /** Let bright lights spill over like in a camera: how much of the picture to blur, and how far. */
    glow?: { intensity?: number; radius?: number };
  } = {},
) {
  const meshes: MisMesh[] = model.meshes.map((mesh) => ('vertices' in mesh ? misDecodeMesh(mesh) : mesh));
  const parts = [...model.parts, ...panels.map((p) => panel(meshes.length, p))];
  meshes.push({
    positions: Float32Array.of(-1, 0, -1, -1, 0, 1, 1, 0, 1, 1, 0, -1),
    normals: Float32Array.of(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0),
    indices: Uint32Array.of(0, 1, 2, 2, 3, 0),
  });
  const [x, y, z] = model.eye.map((v, i) => v - model.aim[i]!) as Point;
  const rig = orbitRig({
    target: model.aim,
    yaw: Math.atan2(x, z),
    pitch: Math.atan2(y, Math.hypot(x, z)),
    distance: Math.hypot(x, y, z),
  });
  const pose = { position: new Float32Array(3), quaternion: new Float32Array(4) };
  /** The size of the exact picture, which the display scales up if the device can trace no more, and the share to draw while things move. */
  function plan(output: Size | Surface | Target) {
    const size: Size = 'size' in output ? [output.size[0], output.size[1]] : output;
    const fitting = fittingSize(gpu, size);
    const share = (('dpr' in output ? density / output.dpr : 1) * size[0]) / fitting[0];
    return { size, fitting, resolution: Math.max(0.25, Math.min(1, share)) };
  }
  let {
    size: [width, height],
    fitting,
    resolution,
  } = plan(output);
  function camera() {
    rigPose(rig, pose);
    const tangent = Math.tan((model.fov * Math.PI) / 360) * Math.max(1, ((model.fitAspect ?? 16 / 9) * height) / width);
    return {
      eye: Array.from(pose.position) as Point,
      look: Array.from(rig.target, (v, i) => v + rig.pan[i]!) as Point,
      fov: (Math.atan(tangent) * 360) / Math.PI,
    };
  }
  const tracer = await createMisInstancedPathTracer(gpu, {
    meshes,
    parts,
    size: fitting,
    ...camera(),
    bounces: 3,
    ...options,
    resolution,
    motion: options.motion ?? true,
  });
  const undo = [() => tracer.dispose()];
  function dispose() {
    for (const step of undo.splice(0).reverse()) step();
  }
  function pass(source: Parameters<typeof effect>[1], label: string) {
    const made = effect(gpu, source, { label });
    undo.push(() => made.dispose());
    return made;
  }
  let film: ReturnType<typeof effect>;
  let lens: { copy: ReturnType<typeof effect>; bloom: ReturnType<typeof createPyramidBloom>; sharp: Target; soft: Target } | undefined;
  try {
    const between = sampler(gpu, { magFilter: 'linear', minFilter: 'linear' });
    film = pass(glow ? glowShader : shader, 'mis-view').set({ between });
    if (glow) {
      const small = movingSize(fitting, resolution);
      const [sharp, soft] = [0, 1].map(() => target(gpu, { size: small, format: 'rgba16float' })) as [Target, Target];
      const bloom = createPyramidBloom(gpu, { size: small, intensity: 0.06, ...glow, fireflySuppression: true });
      // The public Target type has no destroy; offscreen targets implement it.
      undo.push(() => {
        bloom.dispose();
        for (const t of [sharp, soft]) (t as Target & { destroy?: () => void }).destroy?.();
      });
      lens = { copy: pass(copyShader, 'mis-view-copy').set({ between }), bloom, sharp, soft };
    }
  } catch (error) {
    dispose();
    throw error;
  }
  return {
    tracer,
    rig,
    updateCamera() {
      tracer.set(camera());
    },
    /** Primary ray at a normalized viewport coordinate, without sample jitter. */
    ray(u: number, v: number) {
      const { eye, fov } = camera();
      const scale = Math.tan((fov * Math.PI) / 360);
      const dx = ((2 * u - 1) * scale * width) / height,
        dy = (1 - 2 * v) * scale;
      const { yaw, pitch } = rig;
      const horizontal = -Math.cos(pitch) - dy * Math.sin(pitch);
      const direction = [
        horizontal * Math.sin(yaw) + dx * Math.cos(yaw),
        -Math.sin(pitch) + dy * Math.cos(pitch),
        horizontal * Math.cos(yaw) - dx * Math.sin(yaw),
      ];
      const length = Math.hypot(...direction);
      return Float32Array.of(...eye, 0.0001, ...direction.map((t) => t / length), 1e20);
    },
    /** Whether more frames would no longer change the picture visibly, once nothing moves. */
    settled: () => tracer.samples >= 1024,
    encode(frame: Frame, output: Target | Surface, exposure: number, present = true) {
      const next = plan(output);
      if (next.size[0] !== width || next.size[1] !== height || next.resolution !== resolution) {
        ({
          size: [width, height],
          fitting,
          resolution,
        } = next);
        tracer.resize(fitting, resolution);
        tracer.set(camera());
        if (lens) {
          const small = movingSize(fitting, resolution);
          lens.sharp.resize(small);
          lens.soft.resize(small);
          lens.bloom.resize(small);
        }
      }
      const picture = tracer.encodePreview(frame);
      if (!present) return;
      const settings = { size: [width, height], exposure, srgb: Number(!output.format.endsWith('-srgb')) };
      if (lens) {
        lens.copy.set({ picture, copy: { size: lens.sharp.size } });
        frame.pass(lens.sharp, lens.copy);
        lens.bloom.encode(frame, lens.sharp, lens.soft);
        film.set({ picture, plain: lens.sharp, glowing: lens.soft, film: settings });
      } else film.set({ picture, film: settings });
      frame.pass(output, film);
    },
    dispose,
  };
}
