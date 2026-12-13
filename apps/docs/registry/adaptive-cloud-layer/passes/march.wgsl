import { RaymarchedCloudLayerLayer } from "../../raymarched-cloud-layer/raymarched-cloud-layer.wgsl";
import { SkyViewLut } from "../../sky-view-lut/sky-view-lut.wgsl";
import { adaptiveCloudLayerMarch } from "../adaptive-cloud-layer.wgsl";

struct View { eye: vec3f, chart: f32, forward: vec3f, right: vec3f, up: vec3f, size: vec2f }
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<uniform> sky: SkyViewLut;
@group(0) @binding(2) var<uniform> layer: RaymarchedCloudLayerLayer;
@group(0) @binding(3) var shapeNoise: texture_3d<f32>;
@group(0) @binding(4) var detailNoise: texture_3d<f32>;
@group(0) @binding(5) var weatherMap: texture_2d<f32>;
@group(0) @binding(6) var curlNoise: texture_2d<f32>;
@group(0) @binding(7) var tiled: sampler;
@group(0) @binding(8) var skyView: texture_2d<f32>;
@group(0) @binding(9) var transmittance: texture_2d<f32>;
@group(0) @binding(10) var skySampler: sampler;

fn direction(uv: vec2f) -> vec3f {
  if (view.chart > 0.5) {
    let az = (uv.x - 0.5) * 6.28318531;
    let el = uv.y * 1.57079633;
    return vec3f(cos(az)*cos(el), sin(el), sin(az)*cos(el));
  }
  return normalize(view.forward + view.right*(2.0*uv.x-1.0) + view.up*(1.0-2.0*uv.y));
}

@fragment fn fs_main(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
  return adaptiveCloudLayerMarch(layer, shapeNoise, detailNoise, weatherMap, curlNoise, tiled,
    sky, skyView, transmittance, skySampler, view.eye, direction(pixel.xy / view.size), vec2i(pixel.xy));
}
