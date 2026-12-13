import {
  compute,
  draw,
  effect,
  geometry,
  storage,
  target,
  type Frame,
  type Gpu,
  type Target,
  type Surface,
} from 'vgpu';
import { createDepthPyramid } from '../depth-pyramid-culling/depth-pyramid-culling';
import { createVarianceShadowMaps } from '../variance-shadow-maps/variance-shadow-maps';
import { parallelSplitShadowSplits } from '../parallel-split-shadow-maps/parallel-split-shadow-maps';
import { createMotionBlurReconstruction } from '../motion-blur-reconstruction/motion-blur-reconstruction';
import { createScalableAmbientObscurance } from '../scalable-ambient-obscurance/scalable-ambient-obscurance';
import { createSkyViewLut, skyViewLutUniform } from '../sky-view-lut/sky-view-lut';
import {
  createAerialPerspectiveVolume,
  aerialPerspectiveVolumeUniform,
} from '../aerial-perspective-volume/aerial-perspective-volume';
import { createPyramidBloom } from '../pyramid-bloom/pyramid-bloom';
import { district, count, cameraFor, initial, sun, type Flight } from './district';
import shadowShader from './passes/shadow.wgsl';
import depthShader from './passes/depth.wgsl';
import boundsShader from './passes/bounds.wgsl';
import argumentsShader from './passes/arguments.wgsl';
import surfaceShader from './passes/surfaces.wgsl';
import lightShader from './passes/light.wgsl';
import finishShader from './passes/finish.wgsl';

export async function createCity(gpu: Gpu, output: Target | Surface) {
  const size = output.size;
  const sky = await createSkyViewLut(gpu, {
    sunDirection: sun,
    altitude: initial.height,
    sunAngularRadius: 0.018,
  });
  const air = await createAerialPerspectiveVolume(gpu, {
    sky,
    camera: cameraFor(size, initial).air,
    maxDistance: 4800,
  });
  const cull = await createDepthPyramid(gpu, { size, maxCount: count });
  const ao = createScalableAmbientObscurance(gpu, { size, radius: 4, strength: 1.2, edge: 1 });
  const motion = createMotionBlurReconstruction(gpu, { size });
  const bloom = createPyramidBloom(gpu, { size, intensity: 0.12 });
  const resolution = 1024;
  const model = district();
  const kit = storage(gpu, model.kit.byteLength, 'read');
  kit.write(model.kit);
  const lots = storage(gpu, model.lots.byteLength, 'read');
  lots.write(model.lots);
  const all = storage(gpu, count * 4, 'read');
  all.write(Uint32Array.from({ length: count }, (_, i) => i));
  const boxes = storage(gpu, count * 32, 'read-write');
  const args = storage(gpu, 20, { indirect: true });
  const mesh = geometry(gpu, {
    buffers: [{ data: model.vertices, stride: 16, attributes: { vertex: 'float32x4' } }],
    indices: model.indices,
  });
  const makeDraw = (shader: typeof depthShader) =>
    draw(gpu, { shader, geometry: mesh, cull: 'back', instances: count, set: { lots, kit } });
  const cascades = Array.from({ length: 2 }, () => ({
    cast: makeDraw(shadowShader),
    depth: target(gpu, { size: [resolution, resolution], format: 'r32float', depth: true }),
    filter: createVarianceShadowMaps(gpu, { size: resolution }),
  }));
  const depth = target(gpu, { size, format: 'r32float', depth: true });
  const surfaces = target(gpu, {
    size,
    colors: [{ format: 'r32float' }, { format: 'rgba16float' }, { format: 'rg16float' }],
    depth: true,
  });
  const hdr = target(gpu, { size, format: 'rgba16float' }),
    glow = target(gpu, { size, format: 'rgba16float' });
  const prepass = makeDraw(depthShader),
    city = makeDraw(surfaceShader);
  const project = compute(gpu, boundsShader, { set: { lots, boxes } });
  const indirect = compute(gpu, argumentsShader, { set: { args, total: cull.total } });
  const shade = effect(gpu, lightShader);
  const finish = effect(gpu, finishShader, { set: { flags: cull.flags, image: glow } });
  return {
    async visibleCount() {
      return new Uint32Array(await cull.total.read())[0]!;
    },
    encode(f: Frame, out: Target | Surface, state: Flight) {
      const current = out.size;
      if (current.some((n, i) => n !== depth.size[i])) {
        for (const resource of [depth, surfaces, hdr, glow, cull, ao, motion, bloom]) resource.resize(current);
      }
      const camera = cameraFor(current, state),
        view = camera.view;
      sky.set({ altitude: state.height });
      air.set({ camera: camera.air });
      sky.encode(f);
      air.encode(f);
      const splits = parallelSplitShadowSplits(
        {
          position: camera.eye,
          forward: view.forward,
          up: view.up,
          near: 1,
          far: 2100,
          aspect: camera.air.aspect,
          fovY: camera.air.verticalFov,
        },
        { direction: [-sun[0], -sun[1], -sun[2]], resolution, casterPadding: 2400 },
        2
      );
      cascades.forEach(({ cast, depth, filter }, i) => {
        cast.set({ light: splits.matrices[i]! });
        f.pass({ target: depth, clear: [1, 1, 1, 1] }, cast);
        filter.encode(f, depth.color);
      });
      if (state.culling || state.inspect) {
        prepass.set({ view });
        f.pass({ target: depth, clear: [0.99, 0, 0, 1] }, prepass);
        project.set({ view });
        f.computePass({ label: 'city-bounds' }, (p) => p.dispatch(project, Math.ceil(count / 64)));
        cull.encode(f, depth, boxes);
        f.computePass({ label: 'city-count' }, (p) => p.dispatch(indirect, 1));
      }
      city.set({ view, ids: state.culling ? cull.visible : all });
      f.pass({ target: surfaces, clear: [0, 0, 0, 0] }, (p) =>
        p.draw(city, state.culling ? { indirect: args } : { instances: count })
      );
      ao.set({ focal: view.focal });
      ao.encode(f, surfaces.color);
      shade.set({
        view,
        sky: skyViewLutUniform(sky),
        skyView: sky.skyView,
        trans: sky.transmittance,
        linearClamp: sky.sampler,
        air: aerialPerspectiveVolumeUniform(air),
        scatter: air.inscatter,
        extinction: air.transmittance,
        depths: surfaces.color,
        surfaces: surfaces.colors[1]!,
        ao: ao.visibility,
        localMap: cascades[0]!.filter.moments,
        farMap: cascades[1]!.filter.moments,
        maps: { local: splits.matrices[0]!, distant: splits.matrices[1]!, ends: [...splits.ends, 2100, 2100] },
      });
      f.pass(hdr, shade);
      motion.encode(f, hdr.color, surfaces.colors[2]!, surfaces.color);
      bloom.encode(f, motion.output, glow);
      finish.set({ inspect: Number(state.inspect) });
      f.pass(out, finish);
    },
    dispose() {
      for (const resource of [finish, shade, indirect, project, prepass, city, bloom, motion, ao, cull, air, sky])
        resource.dispose();
      for (const { cast, filter } of cascades) {
        cast.dispose();
        filter.dispose();
      }
      mesh.destroy();
      for (const resource of [
        args,
        boxes,
        all,
        kit,
        lots,
        depth,
        surfaces,
        hdr,
        glow,
        ...cascades.map((c) => c.depth),
      ])
        (resource as { destroy?: () => void }).destroy?.();
    },
  };
}
