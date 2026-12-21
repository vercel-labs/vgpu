import { RaymarchedCloudLayerLayer, raymarchedCloudLayerDensity } from "../../../raymarched-cloud-layer/raymarched-cloud-layer.wgsl";
@group(0) @binding(0) var<uniform> layer: RaymarchedCloudLayerLayer;
@group(0) @binding(1) var shapeNoise: texture_3d<f32>;
@group(0) @binding(2) var detailNoise: texture_3d<f32>;
@group(0) @binding(3) var weatherMap: texture_2d<f32>;
@group(0) @binding(4) var curlNoise: texture_2d<f32>;
@group(0) @binding(5) var noiseSampler: sampler;
struct Sun { direction: vec3f }
@group(0) @binding(6) var<uniform> sun: Sun;

// Project the actual sky field along sunlight onto a 4 km sea-level chart.
@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let origin = (uv-0.5)*4.0;
  let dz = (layer.top-layer.bottom)/16.0;
  var optical = 0.0;
  for (var i=0; i<16; i++) {
    let h = layer.bottom+(f32(i)+0.5)*dz;
    let q = vec3f(origin.x,0,origin.y)+sun.direction*(h/sun.direction.y);
    optical += raymarchedCloudLayerDensity(layer,shapeNoise,detailNoise,weatherMap,curlNoise,noiseSampler,q,h,0.0,true);
  }
  return vec4f(exp(-optical*dz*3.0/sun.direction.y),0,0,1);
}
