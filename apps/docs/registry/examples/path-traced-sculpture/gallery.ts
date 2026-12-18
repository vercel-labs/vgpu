import { effect, storage, type Frame, type Gpu, type StorageBuffer, type Target, type Surface } from 'vgpu';
import { createMisPathTracer, type MisSettings } from '../../mis-path-tracer/mis-path-tracer';
import { galleryGeometry } from './geometry';
import shader from './passes/display.wgsl';
export const initial = { yaw: 0.51, elevation: 0.065, distance: 4.85, exposure: 0.78 };
export type View = typeof initial;
export function camera(view: View, aspect: number): MisSettings {
  const { distance, yaw, elevation } = view;
  // Keep the camera in front of the side fixtures and inside the rear wall.
  const r = Math.min(
    distance * Math.cos(elevation),
    2.58 / Math.abs(Math.sin(yaw)),
    2.38 / Math.max(0, -Math.cos(yaw)),
  );
  const target = 1.81;
  return {
    eye: [r * Math.sin(yaw), target + distance * Math.sin(elevation), r * Math.cos(yaw)],
    look: [0, target, 0],
    fov: (2 * Math.atan(0.342 * Math.max(1, 0.63 / aspect)) * 180) / Math.PI,
  };
}
export async function createGallery(gpu: Gpu, bytes: ArrayBuffer, size: [number, number], start: View = initial) {
  const scene = galleryGeometry(bytes);
  const owned: StorageBuffer[] = [];
  const upload = (data: Uint32Array<ArrayBuffer> | Float32Array<ArrayBuffer>) => {
    const b = storage(gpu, data.byteLength, 'read');
    owned.push(b);
    b.write(data);
    return b;
  };
  let view = { ...start };
  let [width, height] = size;
  const tracer = await createMisPathTracer(gpu, {
    ...camera(view, width / height),
    size,
    nodes: upload(scene.nodes),
    order: upload(scene.order),
    triangles: upload(scene.triangles),
    materials: upload(scene.materials),
    lights: 4,
    bounces: 4,
  });
  const film = effect(gpu, shader, { label: 'gallery-film' });
  return {
    get samples() {
      return tracer.samples;
    },
    get radiance() {
      return tracer.output;
    },
    set(next: View) {
      if (next.yaw !== view.yaw || next.elevation !== view.elevation || next.distance !== view.distance)
        tracer.set(camera(next, width / height));
      view = { ...next };
    },
    encode(frame: Frame, output: Target | Surface, present = true) {
      if (output.size[0] !== width || output.size[1] !== height) {
        [width, height] = output.size;
        tracer.resize([width, height]);
        tracer.set(camera(view, width / height));
      }
      tracer.encode(frame);
      if (present) {
        film.set({
          mean: tracer.output,
          display: {
            samples: tracer.samples,
            size: [width, height],
            encode: output.format.endsWith('-srgb') ? 0 : 1,
            exposure: view.exposure,
          },
        });
        frame.pass(output, film);
      }
    },
    dispose() {
      film.dispose();
      tracer.dispose();
      for (const b of owned) (b as StorageBuffer & { destroy?: () => void }).destroy?.();
    },
  };
}
