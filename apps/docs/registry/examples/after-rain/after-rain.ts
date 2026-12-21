import { effect, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { createAdaptiveCloudLayer } from '../../adaptive-cloud-layer/adaptive-cloud-layer';
import { createBokehGatherDof } from '../../bokeh-gather-dof/bokeh-gather-dof';
import { createSkyViewLut, skyViewLutUniform } from '../../sky-view-lut/sky-view-lut';
import { createPyramidBloom } from '../../pyramid-bloom/pyramid-bloom';
import { gerstnerUniform, DEFAULT_WAVES } from '../../gerstner-waves/gerstner';
import { microfacetWaterUniform } from '../../microfacet-water/microfacet-water';
import horizon from './passes/coast.wgsl';
import glass from './passes/glass.wgsl';
import grade from './passes/grade.wgsl';

export const initial = { yaw: 0.61, pitch: 0.115, zoom: 1, aperture: 3.2, focus: 0.55, automatic: true };
export async function createAfterRain(gpu: Gpu, size: readonly [number,number]) {
  const sky = await createSkyViewLut(gpu, { altitude: 4, sunDirection: [0.92,0.11,0.31], sunAngularRadius: 0.017 });
  const clouds = await createAdaptiveCloudLayer(gpu, { sky, size, coverage: 0.82 });
  const make = () => target(gpu, { size, format: 'rgba16float' });
  const coast = make(), color = make(), depth = make(), focused = make(), glow = make();
  const dof = createBokehGatherDof(gpu, { size, focalLength: 38, maxRadius: 12, blades: 0 });
  const bloom = createPyramidBloom(gpu, { size, intensity: 0.075, levels: 5 });
  const background = effect(gpu, horizon, { set: {
    waves: gerstnerUniform({ waves: DEFAULT_WAVES }), water: microfacetWaterUniform({ roughness: 0.27, crestStrength: 0 }),
    sky: skyViewLutUniform(sky), skyView: sky.skyView, transmittance: sky.transmittance, linear: sky.sampler,
    reflection: clouds.reflection, wrap: clouds.reflectionSampler,
  } });
  const wet = effect(gpu, glass), distances = effect(gpu, glass), film = effect(gpu,grade);
  const images = [coast, color, depth, focused, glow];
  return {
    images,
    encode(f: Frame, output: Target | Surface, time: number, state = initial) {
      const [w,h] = output.size;
      if (w < 4 || h < 4) return;
      if (w !== coast.size[0] || h !== coast.size[1]) {
        for (const image of images) image.resize(output.size);
        for (const pass of [clouds,dof,bloom]) pass.resize(output.size);
      }
      const { pitch, yaw, zoom, aperture } = state;
      const x = Math.cos(yaw), z = Math.sin(yaw), s = Math.sin(pitch), c = Math.cos(pitch);
      const aspect = w/h, extent = 0.42 / Math.min(aspect,1);
      const forward = [x*c,s,z*c] as const;
      const right = [-z*aspect*extent,0,x*aspect*extent] as const;
      const up = [-x*s*extent,c*extent,-z*s*extent] as const;
      sky.encode(f);
      clouds.encode(f, { time, camera: { position: [5000,4,2800], rayForward: forward, rayRight: right, rayUp: up } });
      background.set({ clouds: clouds.view, camera: { forward, right, up, time } });
      f.pass(coast,background);
      wet.set({ coast, linear: sky.sampler, pane: { aspect, zoom, depthOnly: 0 } });
      distances.set({ coast, linear: sky.sampler, pane: { aspect, zoom, depthOnly: 1 } });
      f.pass(color,wet);
      f.pass(depth,distances);
      // Interpolate in dioptres so the blur grows at a uniform rate.
      const rack = Math.min(1,Math.max(0,0.5 - 0.7*Math.cos(time*Math.PI/5)));
      const focusDistance = state.automatic ? 1/((1-rack)/0.55 + rack/200) : state.focus;
      dof.set({ focusDistance, aperture });
      dof.encode(f,color,depth,focused);
      bloom.encode(f,focused,glow);
      film.set({ image: glow });
      f.pass(output,film);
    },
    dispose() {
      for (const pass of [film,bloom,dof,distances,wet,background,clouds,sky]) pass.dispose();
      for (const image of images) (image as Target & { destroy(): void }).destroy();
    },
  };
}
