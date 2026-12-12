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

fn shadow(p: vec3f, t: f32, rho: f32) -> f32 {
  // In the distance the light cone is subpixel. Estimate its column from the
  // current sample rather than resolving small-scale variations in more taps.
  let far = smoothstep(9., 16., t);
  if (far == 1.) { return (2.8 + 9.0 * rho); }
  let probe = density(p + sky.sunDirection * 0.18, t, true);
  return mix(14.0 * probe, (2.8 + 9.0 * rho), far);
}

@fragment fn fs_main(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
  let dir = direction(pixel.xy / view.size);
  let interval = raymarchedCloudLayerRange(layer, view.eye, dir);
  let empty = vec4f(0.,0.,0.,1.);
  if (!interval.valid || layer.coverage == 0.0 || dir.y <= 0.0) { return empty; }
  // Probe the broad envelope sparsely; spend the short steps only on its support.
  let stride = (interval.end - interval.start) / mix(11.,8.,dir.y);
  let h = stride / 4.;
  // Spread adjacent coarse probes over one stride so a grazing wisp cannot
  // fall between the same two probe planes across a whole patch of sky.
  let cell = vec2i(pixel.xy) & vec2i(1);
  let phase = f32(2 * (cell.x ^ cell.y) + cell.y);
  let start = interval.start + stride * (phase + raymarchedCloudLayerNoise(vec2i(pixel.xy))) * 0.25;
  let sun = skyViewLutSunLight(sky, transmittance, skySampler);
  let ambient = skyViewLutAmbient(sky, skyView, skySampler);
  let phases = raymarchedCloudLayerOctavePhases(dot(dir, sky.sunDirection));
  var t = start;
  var light = vec3f(0.);
  var through = 1.0;
  var coarse = true;
  var probeEnd = start;
  var shadowEnd = -1.;
  var depthToSun = 0.;
  for (var i = 0; i < 17; i++) {
    if (t >= interval.end || through < 0.015) { break; }
    let p = view.eye + dir*t;
    let rho = density(p,t,coarse);
    if (coarse) {
      if (rho <= 0.0) { t += stride; continue; }
      // The first nonempty coarse probe bounds the far end of the skipped interval.
      probeEnd = t;
      t = max(interval.start + 0.5*h, t - stride + h);
      coarse = false;
      continue;
    }
    if (rho > 0.0) {
      let height = raymarchedCloudLayerHeightFraction(layer, length(p)-layer.groundRadius);
      let optical = adaptiveCloudLayerStep(rho,min(h,interval.end-t));
      // The light cone is broader than one integration step.
      if (t > shadowEnd) {
        depthToSun = shadow(p,t,rho);
        shadowEnd = t + 1.5*h;
      }
      let scatter = raymarchedCloudLayerMultiScatter(depthToSun, phases);
      let diffuse = ambient * adaptiveCloudLayerFill(height) + sun * (0.034 + 0.095*height + 0.125*exp(-0.14*depthToSun));
      let source = diffuse + sun * scatter * (0.65 + 0.7*optical.y);
      light += through * (1.0-optical.x) * source;
      through *= optical.x;
    } else {
      // Once we have reached the triggering probe, skip the next empty span.
      if (t >= probeEnd + 0.99*h) {
        coarse = true;
        t += stride;
        continue;
      }
    }
    t += h;
  }
  let haze = 1.0 - exp(-0.023 * interval.start);
  let air = skyViewLutLuminance(sky, skyView, skySampler, dir);
  return vec4f(min(mix(light, air*(1.-through), haze), vec3f(65000.)), through);
}
