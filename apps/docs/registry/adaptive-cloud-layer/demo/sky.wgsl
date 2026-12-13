import { SkyViewLut, skyViewLutLuminance, skyViewLutSunDisc } from "../../sky-view-lut/sky-view-lut.wgsl";
import { adaptiveCloudLayerReflect } from "../adaptive-cloud-layer.wgsl";
struct Camera { forward: vec3f, right: vec3f, up: vec3f }
@group(0) @binding(0) var<uniform> camera: Camera;
@group(0) @binding(1) var<uniform> sky: SkyViewLut;
@group(0) @binding(2) var transmittance: texture_2d<f32>;
@group(0) @binding(3) var skyView: texture_2d<f32>;
@group(0) @binding(4) var linear: sampler;
@group(0) @binding(5) var clouds: texture_2d<f32>;
@group(0) @binding(6) var reflection: texture_2d<f32>;
@group(0) @binding(7) var wrap: sampler;
@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let d = normalize(camera.forward + (2.*uv.x-1.)*camera.right + (1.-2.*uv.y)*camera.up);
  let dir = vec3f(d.x,abs(d.y),d.z);
  var cloud = textureSampleLevel(clouds, linear, uv, 0.);
  if (d.y < 0.) { cloud = adaptiveCloudLayerReflect(reflection, wrap, dir); }
  let disc = skyViewLutSunDisc(sky,transmittance,linear,dir);
  let behind = skyViewLutLuminance(sky,skyView,linear,dir) + disc*smoothstep(0.05,0.65,cloud.a);
  let c = (cloud.rgb + cloud.a*behind)*select(0.35,1.,d.y>=0.);
  return vec4f(pow(1.-exp(-8.*c),vec3f(1./2.2)),1.);
}
