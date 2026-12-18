import { blockCloudLayerCluster as bank, blockCloudLayerPack } from '../../block-cloud-layer/block-cloud-layer';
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
import { createDepthPyramid } from '../../depth-pyramid-culling/depth-pyramid-culling';
import { createVarianceShadowMaps } from '../../variance-shadow-maps/variance-shadow-maps';
import { parallelSplitShadowSplits } from '../../parallel-split-shadow-maps/parallel-split-shadow-maps';
import { createMotionBlurReconstruction } from '../../motion-blur-reconstruction/motion-blur-reconstruction';
import { createDepthPointObscurance } from '../../depth-point-obscurance/depth-point-obscurance';
import { createSkyViewLut, skyViewLutUniform } from '../../sky-view-lut/sky-view-lut';
import {
  createAerialPerspectiveVolume,
  aerialPerspectiveVolumeUniform,
} from '../../aerial-perspective-volume/aerial-perspective-volume';
import { createPyramidBloom } from '../../pyramid-bloom/pyramid-bloom';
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
  const occluderSize = [320, 180] as const;
  const cull = await createDepthPyramid(gpu, { size: occluderSize, maxCount: count });
  const ao = createDepthPointObscurance(gpu, { size, radius: 4, strength: 1.7, edge: 1 });
  const motion = createMotionBlurReconstruction(gpu, { size });
  const bloom = createPyramidBloom(gpu, { size, intensity: 0.12 });
  const resolution = 768;
  const model = district();

  // Sky coordinates are relative to the viewer. Stagger the banks in depth
  // and leave the avenue's vanishing point open to the setting sun.
  const cloudData = blockCloudLayerPack([
    ...bank([-310, 169, -880], [311, 66, 128], [1.7, 0, 0]),
    ...bank([386, 207, -940], [317, 75, 167], [1.7, 0, 0]),
    ...bank([-51, 311, -965], [250, 45, 113], [2.3, 0, 0]),
    ...bank([-102, 151, -1430], [209, 42, 91], [1.1, 0, 0]),
    ...bank([314, 151, -1680], [208, 35, 92], [1.1, 0, 0]),
    ...bank([57, 367, -803], [134, 62, 96], [2.3, 0, 0]),
    ...bank([-653, 249, -915], [375, 51, 124], [1.7, 0, 0]),
    ...bank([657, 273, -881], [252, 78, 134], [1.7, 0, 0]),
    ...bank([290, 184, 960], [398, 80, 149], [1.7, 0, 0]),
    ...bank([-215, 235, 835], [266, 64, 155], [2.1, 0, 0]),
  ]);
  for (let i = 0; i < cloudData.length; i += 12) {
    const x = cloudData[i]!,
      z = cloudData[i + 2]!;
    cloudData[i] = 0.96 * x - 0.28 * z;
    cloudData[i + 2] = 0.28 * x + 0.96 * z;
  }
  const clouds = storage(gpu, cloudData.byteLength, 'read');
  clouds.write(cloudData);
  const lots = storage(gpu, model.lots.byteLength, 'read');
  lots.write(model.lots);
  const pieces = model.commands.length / 5;
  const slots = storage(gpu, pieces * model.instances * 4, 'read-write');
  const boxes = storage(gpu, count * 32, 'read-write');
  const args = storage(gpu, model.commands.byteLength, { indirect: true });
  const mesh = geometry(gpu, {
    buffers: [{ data: model.vertices, stride: 32, attributes: { vertex: 'float32x4', attributes: 'float32x4' } }],
    indices: model.indices,
  });
  const hulls = (shader: typeof depthShader, instances: number) =>
    draw(gpu, { shader, vertices: 36, cull: 'none', instances, set: { lots } });
  const cascades = Array.from({ length: 2 }, () => ({
    cast: hulls(shadowShader, count),
    depth: target(gpu, { size: [resolution, resolution], format: 'r32float', depth: true }),
    filter: createVarianceShadowMaps(gpu, { size: resolution, mipmaps: false }),
  }));
  const depth = target(gpu, { size: occluderSize, format: 'r32float', depth: true });
  const surfaces = target(gpu, {
    size,
    colors: [{ format: 'r32float' }, { format: 'rgba16float' }, { format: 'rgba16float' }],
    depth: true,
  });
  const hdr = target(gpu, { size, format: 'rgba16float' }),
    glow = target(gpu, { size, format: 'rgba16float' });
  // Test the entire four-metre rail segment once: in the anchor camera,
  // the swept buildings grow by two metres and each occluder core shrinks
  // by two. No previous-frame depth or visibility assumption on camera cuts.
  const sweep = 2;
  let visibilityKey = '';
  const prepass = hulls(depthShader, 18 * 18),
    city = draw(gpu, { shader: surfaceShader, geometry: mesh, cull: 'back', set: { lots, slots } });
  const project = compute(gpu, boundsShader, { set: { lots, boxes, size: occluderSize } });
  const indirect = compute(gpu, argumentsShader, {
    set: { args, total: cull.total, ids: cull.visible, lots, slots },
  });
  const shade = effect(gpu, lightShader);
  const finish = effect(gpu, finishShader, { set: { flags: cull.flags, image: glow } });
  return {
    async visibleCount() {
      return new Uint32Array(await cull.total.read())[0]!;
    },
    encode(f: Frame, out: Target | Surface, state: Flight) {
      const current = out.size;
      if (current.some((n, i) => n !== hdr.size[i])) {
        for (const resource of [surfaces, hdr, glow, ao, motion, bloom]) resource.resize(current);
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
      const z = Math.round(view.eye[2] / (2 * sweep)) * 2 * sweep;
      const key = [...current, state.yaw, state.pitch, state.offset, state.height, z].join('/');
      if ((state.culling || state.inspect) && key !== visibilityKey) {
        const anchor = { ...view, eye: [view.eye[0], view.eye[1], z] as [number, number, number] };
        prepass.set({ view: anchor, sweep });
        f.pass({ target: depth, clear: [0.99999, 0, 0, 1] }, prepass);
        project.set({ view: anchor, sweep });
        f.computePass({ label: 'city-bounds' }, (p) => p.dispatch(project, Math.ceil(count / 64)));
        cull.encode(f, depth, boxes);
        visibilityKey = key;
      }
      args.write(model.commands);
      indirect.set({ view, mode: [count, Number(state.culling)] });
      f.computePass({ label: 'city-count' }, (p) => p.dispatch(indirect, Math.ceil(model.instances / 64)));
      city.set({ view });
      f.pass({ target: surfaces, clear: [0, 0, 0, 0] }, (p) => {
        for (let i = 0; i < pieces; i++) p.draw(city, { indirect: { buffer: args, offset: 20 * i } });
      });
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
        coordinates: surfaces.colors[2]!,
        traffic: lots,
        clouds,
        ao: ao.visibility,
        localMap: cascades[0]!.filter.moments,
        farMap: cascades[1]!.filter.moments,
        maps: { local: splits.matrices[0]!, distant: splits.matrices[1]!, ends: [...splits.ends, 2100, 2100] },
      });
      f.pass(hdr, shade);
      motion.encode(f, hdr.color, surfaces.colors[2]!, surfaces.color);
      bloom.encode(f, motion.output, glow);
      finish.set({ source: motion.output, inspect: Number(state.inspect) });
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
        slots,
        clouds,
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
