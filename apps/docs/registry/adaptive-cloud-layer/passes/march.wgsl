import { RaymarchedCloudLayerLayer, raymarchedCloudLayerRange, raymarchedCloudLayerDensity, raymarchedCloudLayerNoise, raymarchedCloudLayerHeightFraction, raymarchedCloudLayerOctavePhases, raymarchedCloudLayerMultiScatter } from "../../raymarched-cloud-layer/raymarched-cloud-layer.wgsl";
import { SkyViewLut, skyViewLutAmbient, skyViewLutLuminance, skyViewLutSunLight } from "../../sky-view-lut/sky-view-lut.wgsl";
import { adaptiveCloudLayerFill, adaptiveCloudLayerStep } from "../adaptive-cloud-layer.wgsl";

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

fn density(p: vec3f, t: f32, cheap: bool) -> f32 {
  return raymarchedCloudLayerDensity(layer, shapeNoise, detailNoise, weatherMap, curlNoise, tiled,
    p, length(p) - layer.groundRadius, t, cheap);
}

fn shadow(p: vec3f, t: f32) -> f32 {
  let sun = sky.sunDirection;
  if (t > 15.0) { return 9.6 * density(p + sun * 0.14, t, true); }
  return 32.0 * (0.06 * density(p + sun * 0.03, t, true)
    + 0.16 * density(p + sun * 0.14, t, true) + 0.42 * density(p + sun * 0.43, t, true));
}

@fragment fn fs_main(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
  let dir = direction(pixel.xy / view.size);
  let interval = raymarchedCloudLayerRange(layer, view.eye, dir);
  let empty = vec4f(0.,0.,0.,1.);
  if (!interval.valid || layer.coverage == 0.0 || dir.y <= 0.0) { return empty; }
  let h = (interval.end - interval.start) / mix(54.,28.,dir.y);
  let start = interval.start + h * raymarchedCloudLayerNoise(vec2i(pixel.xy));
  let sun = skyViewLutSunLight(sky, transmittance, skySampler);
  let ambient = skyViewLutAmbient(sky, skyView, skySampler);
  let phases = raymarchedCloudLayerOctavePhases(dot(dir, sky.sunDirection));
  var t = start;
  var light = vec3f(0.);
  var through = 1.0;
  var coarse = true;
  var misses = 0;
  for (var i = 0; i < 100; i++) {
    if (t >= interval.end || through < 0.015) { break; }
    let p = view.eye + dir*t;
    if (coarse) {
      if (density(p,t,true) <= 0.0) { t += 3.0*h; continue; }
      // The first nonempty coarse probe bounds the far end of the skipped interval.
      t = max(start, t - 3.0*h);
      coarse = false;
      misses = 0;
      continue;
    }
    let rho = density(p,t,false);
    if (rho > 0.0) {
      misses = 0;
      let height = raymarchedCloudLayerHeightFraction(layer, length(p)-layer.groundRadius);
      let optical = adaptiveCloudLayerStep(rho,min(h,interval.end-t));
      let depthToSun = shadow(p,t);
      let scatter = raymarchedCloudLayerMultiScatter(depthToSun, phases);
      let diffuse = ambient * adaptiveCloudLayerFill(height) + sun * (0.034 + 0.095*height + 0.125*exp(-0.14*depthToSun));
      let source = diffuse + sun * scatter * (0.65 + 0.7*optical.y);
      light += through * (1.0-optical.x) * source;
      through *= optical.x;
    } else {
      misses++;
      coarse = misses >= 5;
    }
    t += h;
  }
  let haze = 1.0 - exp(-0.023 * interval.start);
  let air = skyViewLutLuminance(sky, skyView, skySampler, dir);
  return vec4f(min(mix(light, air*(1.-through), haze), vec3f(65000.)), through);
}
