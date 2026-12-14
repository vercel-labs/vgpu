import { compute, texture, storage, draw, effect, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { createGeometryClipmaps } from '../geometry-clipmaps/clipmap';
import { createVirtualPipeErosion } from '../virtual-pipe-erosion/erosion';
import { createFftOcean, fftOceanSurfaceUniform } from '../fft-ocean/fft-ocean';
import { shorelineUniform } from '../shoreline-mask/shoreline';
import { createJacobianFoam } from '../jacobian-foam/jacobian-foam';
import { microfacetWaterUniform } from '../microfacet-water/microfacet-water';
import { createSkyViewLut, skyViewLutUniform } from '../sky-view-lut/sky-view-lut';
import { createAerialPerspectiveVolume, aerialPerspectiveVolumeUniform } from '../aerial-perspective-volume/aerial-perspective-volume';
import { islandField, SIZE, BAKE_STEPS } from './terrain';
import { makeClouds } from './clouds';
import soilShader from './passes/soil.wgsl';
import groundShader from './passes/ground.wgsl';
import displayShader from './passes/display.wgsl';

export const initial = {yaw:0.48, pitch:0.237, range:1330, height:332, rain:0, fly:true};
type Vec = [number,number,number];
export async function createIsland(gpu: Gpu, size: readonly [number,number]) {
  const mesh = createGeometryClipmaps(gpu,{levels:8,size:192});
  const field = islandField();
  const sim = await createVirtualPipeErosion(gpu,{size:SIZE,initial:field});
  const original = storage(gpu,field.byteLength,'read');
  original.write(field);
  const visible = texture(gpu,{kind:'2d',size:[SIZE,SIZE],format:'rgba16float',usage:['texture_binding','storage_binding','copy_src']});
  const soil = compute(gpu,soilShader,{set:{initial:original,simulated:sim.state,flux:sim.flux,visible}});
  const sky = await createSkyViewLut(gpu,{sunDirection:[0.84,0.46,0.23],altitude:initial.height});
  const clouds = await makeClouds(gpu,sky);
  const fov = 0.87;
  const air = await createAerialPerspectiveVolume(gpu,{sky,maxDistance:18000,
    camera:{forward:[0,0,-1],up:[0,1,0],verticalFov:fov,aspect:size[0]/size[1]}});
  const sea = await createFftOcean(gpu);
  const foam = await createJacobianFoam(gpu,{displacement:sea.texture,patchSize:sea.patchSize,scale:[-14,34,-14]});
  const landscape = target(gpu,{size,format:'rgba16float',depth:true});
  const common = {skyView:sky.skyView,transmittance:sky.transmittance,linear:sky.sampler};
  const ground = draw(gpu,{shader:groundShader,vertices:mesh.vertices,set:{...common,cells:visible,shade:clouds.shade,
    field:sea.texture, fieldSampler:sea.sampler, ocean:fftOceanSurfaceUniform(sea), foamSampler:foam.sampler,
    coastline:shorelineUniform({wetHeight:1.25,surfDepth:4.8,spacing:1.65,speed:0.46}),
    water:microfacetWaterUniform({roughness:0.25,scatterColor:[0.002,0.055,0.09]}),
    scatter:air.inscatter, extinction:air.transmittance,airSampler:air.sampler}});
  const display = effect(gpu,displayShader,{set:{...common,landscape,clouds:clouds.image}});
  let baked = false, previous = 0;
  return {
    landscape, clouds:clouds.image, shade:clouds.shade, state:sim.state, visible,
    encode(frame: Frame, output: Target | Surface, time: number, options=initial) {
      const [w,h] = output.size;
      if (w!==landscape.size[0] || h!==landscape.size[1]) landscape.resize(output.size);
      const angle = options.yaw + (options.fly ? 0.032*time : 0);
      const s = Math.sin(angle), c = Math.cos(angle), a = Math.sin(options.pitch), b = Math.cos(options.pitch);
      const eye: Vec = [s*options.range,options.height,c*options.range];
      const forward: Vec = [-s*b,-a,-c*b];
      const t = Math.tan(fov/2), r = t*w/h;
      const right: Vec = [c*r,0,-s*r], up: Vec = [-a*s*t,b*t,-a*c*t];
      const camera = {eye,time,forward,_pad0:0,right,_pad1:0,up,_pad2:0,size:[w,h],_pad3:[0,0]};
      const changed = !baked || (options.rain>0 && time>previous);
      if (!baked) {
        sim.set({rain:0.009,evaporation:0.08,capacity:0.09,dissolve:0.65,deposit:0.37,minTilt:0.012,depthRamp:0.56});
        for (let i=0;i<BAKE_STEPS;i++) sim.encode(frame,0.025);
        baked = true;
      }
      const dt = Math.min(0.05,Math.max(0,time-previous));
      if (options.rain>0 && dt>0) { sim.set({rain:options.rain}); sim.encode(frame,dt); }
      if (changed) frame.computePass({label:'island-soil'},p => p.dispatch(soil,SIZE/8,SIZE/8));
      sky.set({altitude:eye[1]});
      air.set({camera:{forward,up:[0,1,0],verticalFov:fov,aspect:w/h}});
      sky.encode(frame); air.encode(frame);
      clouds.encode(frame,time,eye,forward,right,up);
      sea.encode(frame,time);
      if (time<=previous) foam.reset();
      foam.encode(frame,dt);
      previous = time;
      const uniform = {camera,sky:skyViewLutUniform(sky)};
      ground.set({...uniform,grid:mesh.uniform([eye[0]/2,eye[2]/2]),air:aerialPerspectiveVolumeUniform(air),foamMap:foam.texture});
      frame.pass({target:landscape,clear:[0,0,0,0]},ground);
      display.set(uniform);
      frame.pass(output,display);
    },
    dispose() {
      soil.dispose();
      visible.destroy();
      (original as {destroy?:()=>void}).destroy?.();
      ground.dispose(); display.dispose(); foam.dispose(); sea.dispose(); clouds.dispose(); air.dispose(); sky.dispose(); sim.dispose(); mesh.dispose();
      (landscape as {destroy?:()=>void}).destroy?.();
    },
  };
}
