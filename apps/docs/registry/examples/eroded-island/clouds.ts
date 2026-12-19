import { compute, effect, sampler, target, texture, type Frame, type Gpu } from 'vgpu';
import { createCloudNoise } from '../../perlin-worley-cloud-noise/cloud';
import { skyViewLutUniform, type SkyViewLut } from '../../sky-view-lut/sky-view-lut';
import weatherShader from '../../raymarched-cloud-layer/passes/weather-map.wgsl';
import curlShader from '../../raymarched-cloud-layer/passes/curl-noise.wgsl';
import shadowShader from './passes/shadow.wgsl';
import marchShader from '../../raymarched-cloud-layer/passes/march.wgsl';

type Vec = readonly [number,number,number];
// Use the primitive's march pass directly: its convenience factory owns a
// different pair of volumes and deliberately has no noise injection hook.
export async function makeClouds(gpu: Gpu, sky: SkyViewLut) {
  const noise = await createCloudNoise(gpu);
  const map = (n: number) => texture(gpu,{kind:'2d',size:[n,n],format:'rgba8unorm',usage:['storage_binding','texture_binding']});
  const weatherMap = map(1024), curlNoise = map(128);
  const weather = compute(gpu,weatherShader,{set:{weatherMap}});
  const curl = compute(gpu,curlShader,{set:{curlNoise}});
  const image = target(gpu,{size:[640,360],format:'rgba16float'});
  const noiseSampler = sampler(gpu,{minFilter:'linear',magFilter:'linear',addressModeU:'repeat',addressModeV:'repeat',addressModeW:'repeat'});
  const march = effect(gpu,marchShader,{set:{shapeNoise:noise.base,detailNoise:noise.detail,weatherMap,curlNoise,noiseSampler,
    transmittance:sky.transmittance, skyView:sky.skyView, skySampler:sky.sampler}});
  const shade = target(gpu,{size:[192,192],format:'r8unorm'});
  const shadow = effect(gpu,shadowShader,{set:{shapeNoise:noise.base,detailNoise:noise.detail,weatherMap,curlNoise,noiseSampler}});
  let baked = false;
  return {
    image, shade,
    encode(frame: Frame, time: number, eye: Vec, rayForward: Vec, rayRight: Vec, rayUp: Vec) {
      if (!baked) {
        noise.encode(frame);
        frame.computePass({label:'island-weather'},p => {p.dispatch(weather,128,128); p.dispatch(curl,16,16);});
        baked = true;
      }
      const atmosphere = skyViewLutUniform(sky);
      const groundRadius = atmosphere.groundRadius;
      const layer = {bottom:1.6,top:4.2,coverage:0.48,density:1,shapeScale:7,detailScale:1.1,weatherScale:80,
          wind:0.018*time,detailStrength:1,groundRadius,curlStrength:0.25,detailLodDistance:32,typeBias:0.15,seed:0,
          offsetX:2.6,offsetZ:-1.2};
      shadow.set({layer,sun:{direction:atmosphere.sunDirection}});
      frame.pass(shade,shadow);
      march.set({sky:atmosphere,layer:{...layer,offsetX:layer.offsetX+eye[0]/1000,offsetZ:layer.offsetZ+eye[2]/1000},
        ray:{origin:[0,groundRadius+eye[1]/1000,0],_pad0:0,rayForward,_pad1:0,rayRight,_pad2:0,rayUp,_pad3:0,size:image.size,_pad4:[0,0]},
      });
      frame.pass(image,march);
    },
    dispose() {
      shadow.dispose(); (shade as {destroy?:()=>void}).destroy?.();
      march.dispose(); weather.dispose(); curl.dispose(); weatherMap.destroy(); curlNoise.destroy(); noise.dispose();
      (image as {destroy?:()=>void}).destroy?.();
    },
  };
}
