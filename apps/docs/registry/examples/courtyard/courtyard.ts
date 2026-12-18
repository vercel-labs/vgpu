import { draw, geometry, target, sampler, effect, type Gpu, type Target, type Surface, type Frame } from 'vgpu';
import { createSkyViewLut, skyViewLutUniform } from '../../sky-view-lut/sky-view-lut';
import { createDepthPointObscurance } from '../../depth-point-obscurance/depth-point-obscurance';
import { createMomentShadowMap } from '../../moment-shadow-mapping/moment-shadow-map';
import { cameraFor, initial, type View } from './camera';
import { patioMesh } from './mesh';
import shadow from './passes/shadow.wgsl';
import surfaces from './passes/surfaces.wgsl';
import { createLumaEdgeAa } from '../../luma-edge-aa/luma-edge-aa';
import lighting from './passes/lighting.wgsl';

export async function createCourtyard(gpu: Gpu, output: Target | Surface) {
  const sky = await createSkyViewLut(gpu, { sunDirection: cameraFor(output.size, initial).sun });
  const size = 1024;
  const fine = target(gpu, { size: [2048, 2048], format: 'rgba16float', depth: true, label: 'courtyard-pcss' });
  const coarse = target(gpu, { size: [size, size], format: 'rgba16float', depth: true, label: 'courtyard-light' });
  const scene = target(gpu, {
    size: output.size,
    colors: [{ format: 'r32float' }, { format: 'rgba16float' }],
    depth: true,
    label: 'courtyard-surfaces',
  });
  const ao = createDepthPointObscurance(gpu, { size: output.size, radius: 0.6, strength: 5.5, taps: 32 });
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
  const shaded = target(gpu, { size: output.size, format: 'rgba8unorm', label: 'courtyard-lit' });
  const smooth = createLumaEdgeAa(gpu);
  const light = effect(gpu, lighting);
  const nearest = sampler(gpu, { minFilter: 'nearest', magFilter: 'nearest' });
  return {
    encode(frame: Frame, current: Target | Surface, state: View) {
      const camera = cameraFor(current.size, state);
      if (scene.size[0] !== camera.width || scene.size[1] !== camera.height) {
        shaded.resize(current.size);
        scene.resize(current.size);
        ao.resize(current.size);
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
      light.set({
        camera,
        sky: skyViewLutUniform(sky),
        transmittance: sky.transmittance,
        skyView: sky.skyView,
        linearClamp: sky.sampler,
        depth: scene.color,
        surfaces: scene.colors[1]!,
        contacts: ao.visibility,
        shadowMap: map,
        nearest,
        moments: moments.moments,
      });
      frame.pass(shaded, light);
      smooth.encode(frame, shaded, current);
    },
    dispose() {
      smooth.dispose();
      light.dispose();
      project.dispose();
      cast.dispose();
      mesh.destroy();
      moments.dispose();
      ao.dispose();
      sky.dispose();
      for (const t of [scene, shaded, coarse, fine]) {
        (t as Target & { destroy(): void }).destroy();
      }
    },
  };
}
