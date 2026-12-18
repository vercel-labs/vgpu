import { GerstnerWaves, gerstnerSample } from "../../../gerstner-waves/gerstner.wgsl";
import { MicrofacetWater, MicrofacetWaterLight, microfacetWaterColor, microfacetWaterReflect } from "../../../microfacet-water/microfacet-water.wgsl";
import { SkyViewLut, skyViewLutAmbient, skyViewLutSunLight, skyViewLutSunDisc, skyViewLutLuminance } from "../../../sky-view-lut/sky-view-lut.wgsl";
import { adaptiveCloudLayerReflect } from "../../../adaptive-cloud-layer/adaptive-cloud-layer.wgsl";
struct Camera { forward: vec3f, time: f32, right: vec3f, up: vec3f }
@group(0) @binding(0) var<uniform> camera: Camera;
@group(0) @binding(1) var<uniform> sky: SkyViewLut;
@group(0) @binding(2) var<uniform> waves: GerstnerWaves;
@group(0) @binding(3) var<uniform> water: MicrofacetWater;
@group(0) @binding(4) var skyView: texture_2d<f32>;
@group(0) @binding(5) var transmittance: texture_2d<f32>;
@group(0) @binding(6) var linear: sampler;
@group(0) @binding(7) var clouds: texture_2d<f32>;
@group(0) @binding(8) var reflection: texture_2d<f32>;
@group(0) @binding(9) var wrap: sampler;

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let d = normalize(camera.forward + (2.*uv.x-1.)*camera.right + (1.-2.*uv.y)*camera.up);
  if (d.y >= 0.) {
    let cloud = textureSampleLevel(clouds,linear,uv,0.);
    let disc = skyViewLutSunDisc(sky,transmittance,linear,d);
    let air = skyViewLutLuminance(sky,skyView,linear,d);
    return vec4f(cloud.rgb + cloud.a*(air + min(disc,vec3f(8.))*smoothstep(0.1,0.7,cloud.a)),1.);
  }
  let t = 4./max(-d.y,0.0001);
  let p = d.xz*t;
  let swell = gerstnerSample(waves,p,camera.time);
  let ripples = gerstnerSample(waves, p.yx*6.1, camera.time*1.8);
  let fade = 1.-smoothstep(30.,180.,t);
  let slopes = swell.normal.xz*0.24 + ripples.normal.zx*0.18*fade;
  let n = normalize(vec3f(slopes.x,1.,slopes.y));
  let r = microfacetWaterReflect(n,-d);
  let chart = adaptiveCloudLayerReflect(reflection,wrap,r);
  let environment = chart.rgb + chart.a*skyViewLutLuminance(sky,skyView,linear,r);
  let sun = skyViewLutSunLight(sky,transmittance,linear);
  let light = MicrofacetWaterLight(sky.sunDirection,sun,environment,skyViewLutAmbient(sky,skyView,linear));
  let sea = microfacetWaterColor(water,light,n,-d,swell.position.y,0.);
  let horizon = skyViewLutLuminance(sky,skyView,linear,normalize(vec3f(d.x,0.,d.z)));
  return vec4f(mix(min(sea,vec3f(5.)),horizon,0.68*smoothstep(80.,1400.,t)),1.);
}
