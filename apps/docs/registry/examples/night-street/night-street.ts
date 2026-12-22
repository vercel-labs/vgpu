import { draw, sampler, effect, geometry, target, type Frame, type Gpu, type Surface, type Target } from 'vgpu';
import { createSkyViewLut } from '../../sky-view-lut/sky-view-lut';
import { createFroxelVolumetricFog, froxelVolumetricFogUniform } from '../../froxel-volumetric-fog/froxel-volumetric-fog';
import { createBokehGatherDof } from '../../bokeh-gather-dof/bokeh-gather-dof';
import { createPyramidBloom } from '../../pyramid-bloom/pyramid-bloom';
import { createLumaEdgeAa } from '../../luma-edge-aa/luma-edge-aa';
import { createSubpixelMorphologicalAa } from '../../subpixel-morphological-aa/subpixel-morphological-aa';
import { temporalReprojectionAaJitter } from '../../temporal-reprojection-aa/temporal-reprojection-aa';
import { createEdgeAdaptiveUpscale } from '../../edge-adaptive-upscale/edge-adaptive-upscale';
import { streetGeometry } from './geometry';
import { pcssUniform } from '../../pcss-shadows/pcss';
import lampShader from './passes/lamp.wgsl';
import street from './passes/street.wgsl';
import depthShader from './passes/depth.wgsl';
import gradeShader from './passes/grade.wgsl';
import presentShader from './passes/display.wgsl';

export const modes = ['None','Luma','Morphological','Temporal'] as const;
export const initial = { mode: 'Temporal' as typeof modes[number], half:false, shadows:true, yaw:0.037, pitch:-0.005, slide:-0.84, zoom:1 };
type Size = readonly [number,number];
function camera([w,h]: Size, state: typeof initial) {
  const aspect = w/h;
  const { slide, pitch, zoom } = state;
  const yaw = state.yaw - 0.285*Math.max(0,1-aspect);
  const c = Math.cos(pitch);
  return {
    position:[slide,1.28,0], forward:[Math.sin(yaw)*c,Math.sin(pitch),-Math.cos(yaw)*c], up:[0,1,0],
    aspect, verticalFov:2*Math.atan(0.445/zoom/Math.min(1,aspect**0.7)),
  } as const;
}

export async function createNightStreet(gpu: Gpu,size: Size) {
  const sky = await createSkyViewLut(gpu,{ sunDirection:[0.5,0.17,-0.6], sunIlluminance:[0.36,0.85,1.65] });
  const fog = await createFroxelVolumetricFog(gpu,{
    sky, camera:camera(size,initial), maxDistance:60, size:[48,32,40],
    medium:{ density:0.039, falloff:9, anisotropy:0.4, sun:0.32, ambient:0.55 },
  });
  const { vertices,indices } = streetGeometry();
  const mesh = geometry(gpu,{ buffers:[{ data:vertices, stride:16, attributes:{ point:'float32x4' } }],indices });
  const make = (depth = false) => target(gpu,{ size, format:'rgba16float',depth });
  const mirror = make(true);
  const scene = make(true);
  const depth = make();
  const focus = make();
  const glow = make();
  const graded = make();
  const samples = [graded, ...Array.from({ length:7 }, () => make())];
  const resolved = make();
  const images = [mirror,scene,depth,focus,glow,graded];
  const targets = [...images,...samples.slice(1),resolved];
  const dummy = target(gpu,{ size:[1,1],format:'rgba16float' });
  const shadow = pcssUniform({ width:7.5,near:0.9,lightRadius:0.083,bias:0.014 });
  const nearestDepth = sampler(gpu,{ minFilter:'nearest',magFilter:'nearest',addressModeU:'clamp-to-edge',addressModeV:'clamp-to-edge' });
  const lamps = [0,1].map(() => target(gpu,{ size:[512,512],format:'rgba16float',depth:true }));
  const casters = lamps.map((_,index) => draw(gpu,{ geometry:mesh,shader:lampShader,
    set:{ light:{ index,width:shadow.width,near:shadow.near } } }));
  let baked = false;
  const createDraw = (reflected: Target) => draw(gpu,{ geometry:mesh, shader:street,
    set:{ integrated:fog.integrated, linearClamp:fog.sampler, reflected, shadow, nearestDepth, warmMap:lamps[0]!,coolMap:lamps[1]! } });
  const reflection = createDraw(dummy);
  const main = createDraw(mirror);
  // Resolve validation before recording the first frame: otherwise an invalid
  // pipeline can silently invalidate every thumbnail submission.
  try {
    await Promise.all([reflection.compile(mirror), main.compile(scene), ...casters.map((pass,i) => pass.compile(lamps[i]!))]);
  } catch (error) {
    const cause = (error as { cause?: { message?: string } })?.cause;
    for (const pass of casters) pass.dispose();
    reflection.dispose();
    main.dispose();
    mesh.destroy();
    fog.dispose();
    sky.dispose();
    for (const t of [...targets,...lamps,dummy]) (t as Target & { destroy():void }).destroy();
    throw new Error(`Night street pipeline: ${cause?.message ?? String(error)}`, { cause:error });
  }
  const distance = effect(gpu,depthShader,{ set:{ src:scene } });
  const grade = effect(gpu,gradeShader,{ set:{ src:glow } });
  const display = effect(gpu,presentShader,{ set:{
    src:graded, s1:samples[1]!, s2:samples[2]!, s3:samples[3]!, s4:samples[4]!,
    s5:samples[5]!, s6:samples[6]!, s7:samples[7]!,
  } });
  const lens = createBokehGatherDof(gpu,{ size,focusDistance:7.8,focalLength:53,aperture:1.12,maxRadius:7 });
  const bloom = createPyramidBloom(gpu,{ size,intensity:0.14,levels:5 });
  const luma = createLumaEdgeAa(gpu);
  const morph = createSubpixelMorphologicalAa(gpu,{ size });
  const upscale = createEdgeAdaptiveUpscale(gpu,{ size });
  let index = 0;
  let previous = '';
  const reset = () => { index = 0; previous = ''; };
  return {
    images, lamps, reset,
    encode(f: Frame,output: Target | Surface,time: number,state = initial) {
      const [w,h] = output.size;
      const renderSize: Size = state.half ? [Math.ceil(w/2),Math.ceil(h/2)] : [w,h];
      if (Math.min(...renderSize) < 4) return;
      const key = [w,h,state.half,state.shadows,state.mode,state.yaw,state.pitch,state.slide,state.zoom].join(':');
      const moving = previous !== '' && previous !== key;
      if (moving) reset();
      previous = key;
      if (scene.size[0] !== renderSize[0] || scene.size[1] !== renderSize[1]) {
        for (const t of targets) t.resize(renderSize);
        for (const pass of [lens,bloom,morph]) pass.resize(renderSize);
      }
      // A changing view has no matching samples. Use spatial AA rather than
      // displaying a single jittered frame while the camera is moving.
      const spatial = state.mode === 'Temporal' && moving;
      const taa = state.mode === 'Temporal' && !spatial;
      const slot = index % samples.length;
      const jitter = taa ? temporalReprojectionAaJitter(slot) : [0,0];
      fog.set({ camera:camera(renderSize,state) });
      sky.encode(f);
      fog.encode(f);
      const grid = froxelVolumetricFogUniform(fog);
      // The lamp and caster transforms do not move when the viewer moves.
      if (!baked) {
        lamps.forEach((map,i) => f.pass({ target:map,clear:[12,0,0,1] },casters[i]!));
        baked = true;
      }
      const optics = { size:renderSize, jitter, time, shadows:Number(state.shadows) };
      reflection.set({ grid,lens:{ ...optics,mirror:-1 } });
      main.set({ grid,lens:{ ...optics,mirror:1 } });
      const clear = [0.014,0.05,0.11,60] as const;
      f.pass({ target:mirror,clear },reflection);
      f.pass({ target:scene,clear },main);
      f.pass(depth,distance);
      lens.encode(f,scene,depth,focus);
      bloom.encode(f,focus,glow);
      grade.set({ grade:{ linear:Number(taa) } });
      f.pass(taa ? samples[slot]! : graded,grade);
      const dest = state.half ? resolved : output;
      if (spatial || state.mode === 'Luma') luma.encode(f,graded,dest);
      else if (state.mode === 'Morphological') morph.encode(f,graded,dest);
      else {
        // Each phase replaces only itself. A still pixel has constant weight
        // across the cycle, but animated reflections keep updating every frame.
        if (taa) index++;
        display.set({ display:{ count:Math.min(index,samples.length) } });
        f.pass(dest,display);
      }
      if (state.half) {
        upscale.resize(output.size);
        upscale.encode(f,resolved,output);
      }
    },
    dispose() {
      for (const pass of [...casters,upscale,morph,luma,bloom,lens,display,grade,distance,main,reflection,fog,sky]) pass.dispose();
      mesh.destroy();
      for (const t of [...targets,...lamps,dummy]) (t as Target & { destroy():void }).destroy();
    },
  };
}
