import { IslandCamera } from "../island.wgsl";
import { SkyViewLut, skyViewLutLuminance, skyViewLutSunDisc } from "../../../sky-view-lut/sky-view-lut.wgsl";
import { raymarchedCloudLayerOver, raymarchedCloudLayerSample } from "../../../raymarched-cloud-layer/raymarched-cloud-layer.wgsl";
@group(0) @binding(0) var<uniform> camera: IslandCamera;
@group(0) @binding(1) var<uniform> sky: SkyViewLut;
@group(0) @binding(2) var skyView: texture_2d<f32>;
@group(0) @binding(3) var transmittance: texture_2d<f32>;
@group(0) @binding(4) var linear: sampler;
@group(0) @binding(5) var clouds: texture_2d<f32>;
@group(0) @binding(6) var landscape: texture_2d<f32>;
@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let d = normalize(camera.forward + (2.0*uv.x-1.0)*camera.right + (1.0-2.0*uv.y)*camera.up);
  let cloud = raymarchedCloudLayerSample(clouds,linear,uv);
  let skyDir = normalize(vec3f(d.x,max(d.y,0.0001),d.z));
  let behind = skyViewLutLuminance(sky,skyView,linear,skyDir)+skyViewLutSunDisc(sky,transmittance,linear,d);
  let land = textureSampleLevel(landscape,linear,uv,0.0);
  let color = mix(raymarchedCloudLayerOver(cloud,behind),land.rgb,land.a);
  return vec4f(pow(1.0-exp(-max(color,vec3f(0))*vec3f(10.4,9.5,8.6)),vec3f(0.45455)),1.0);
}
