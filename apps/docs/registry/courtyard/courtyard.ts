import { draw, geometry, target, sampler, effect, type Gpu, type Target, type Surface, type Frame } from 'vgpu';
import { createSkyViewLut, skyViewLutUniform } from '../sky-view-lut/sky-view-lut';
import { createScalableAmbientObscurance } from '../scalable-ambient-obscurance/scalable-ambient-obscurance';
import { createMomentShadowMap } from '../moment-shadow-mapping/moment-shadow-map';
import { cameraFor, initial, type View } from './camera';
import { patioMesh } from './mesh';
import shadow from './passes/shadow.wgsl';
import surfaces from './passes/surfaces.wgsl';
import visibility from './passes/visibility.wgsl';
import resolve from './passes/resolve.wgsl';
import lighting from './passes/lighting.wgsl';

// Limit supersampling on high-DPI surfaces. A 720p frame gets four coverage samples.
function drawingSize(output: Target | Surface): [number, number] {
  const [w, h] = output.size;
  const scale = Math.min(2, Math.max(1, Math.sqrt(3_686_400 / (w * h))));
  return [Math.round(w * scale), Math.round(h * scale)];
}

export async function createCourtyard(gpu: Gpu, output: Target | Surface) {
  const sky = await createSkyViewLut(gpu, { sunDirection: cameraFor(output.size, initial).sun });
  const size = 1024;
  const drawing = drawingSize(output);
  const fine = target(gpu, { size: [2048, 2048], format: 'rgba16float', depth: true, label: 'courtyard-pcss' });
  const coarse = target(gpu, { size: [size, size], format: 'rgba16float', depth: true, label: 'courtyard-light' });
  const scene = target(gpu, {
    size: drawing,
    colors: [{ format: 'r32float' }, { format: 'rgba16float' }],
    depth: true,
    label: 'courtyard-surfaces',
  });
  const ao = createScalableAmbientObscurance(gpu, { size: drawing, radius: 0.6, strength: 0.25 });
  const moments = createMomentShadowMap(gpu, { size });
  const { vertices, indices } = patioMesh();
  const mesh = geometry(gpu, {
    buffers: [
      { data: vertices, stride: 20, attributes: { point: 'float32x3', material: 'float32', normal: 'snorm8x4' } },
    ],
    indices,
  });
  const cast = draw(gpu, { shader: shadow, geometry: mesh, cull: 'none' });
  const project = draw(gpu, { shader: surfaces, geometry: mesh, cull: 'none' });
  const sunlight = target(gpu, { size: drawing, format: 'r8unorm', label: 'courtyard-visibility' });
  const color = target(gpu, { size: drawing, format: 'rgba8unorm', label: 'courtyard-color' });
  const present = effect(gpu, resolve);
  const sample = effect(gpu, visibility);
  const light = effect(gpu, lighting);
  const nearest = sampler(gpu, { minFilter: 'nearest', magFilter: 'nearest' });
  return {
    encode(frame: Frame, current: Target | Surface, state: View) {
      const size = drawingSize(current);
      const camera = cameraFor(size, state);
      if (scene.size[0] !== camera.width || scene.size[1] !== camera.height) {
        scene.resize(size);
        color.resize(size);
        sunlight.resize(size);
        ao.resize(size);
      }
      sky.set({ sunDirection: camera.sun });
      sky.encode(frame);
      const map = state.moments ? coarse : fine;
      cast.set({ camera });
      frame.pass({ target: map, clear: [1, 1, 1, 1] }, cast);
      if (state.moments) moments.encode(frame, map.color);
      project.set({ camera });
      frame.pass({ target: scene, clear: [0, 0, 0, 0] }, project);
      ao.set({ focal: camera.focal });
      if (state.ao !== 'Off') ao.encode(frame, scene.color);
      sample.set({
        camera,
        depth: scene.color,
        surfaces: scene.colors[1]!,
        shadowMap: map,
        nearest,
        moments: moments.moments,
      });
      frame.pass(sunlight, sample);
      light.set({
        camera,
        sky: skyViewLutUniform(sky),
        transmittance: sky.transmittance,
        skyView: sky.skyView,
        linearClamp: sky.sampler,
        depth: scene.color,
        surfaces: scene.colors[1]!,
        contacts: ao.visibility,
        sunlight,
      });
      frame.pass(color, light);
      present.set({ image: color, linearClamp: sky.sampler, resolution: current.size });
      frame.pass(current, present);
    },
    dispose() {
      present.dispose();
      light.dispose();
      sample.dispose();
      project.dispose();
      cast.dispose();
      mesh.destroy();
      moments.dispose();
      ao.dispose();
      sky.dispose();
      for (const t of [scene, color, sunlight, coarse, fine]) {
        (t as Target & { destroy(): void }).destroy();
      }
    },
  };
}
