import { RaymarchedCloudLayerLayer, raymarchedCloudLayerRange, raymarchedCloudLayerDensity, raymarchedCloudLayerNoise, raymarchedCloudLayerHeightFraction, raymarchedCloudLayerOctavePhases, raymarchedCloudLayerMultiScatter } from "../raymarched-cloud-layer/raymarched-cloud-layer.wgsl";
import { SkyViewLut, skyViewLutAmbient, skyViewLutLuminance, skyViewLutSunLight } from "../sky-view-lut/sky-view-lut.wgsl";

/** Longitude repeats at -X. Table rows start at the horizon. */
export fn adaptiveCloudLayerUv(dir: vec3f) -> vec2f {
  var longitude = 0.0;
  if (dot(dir.xz,dir.xz) > 0.0) { longitude = atan2(dir.z, dir.x); }
  return vec2f(0.5 + longitude / 6.28318531, asin(saturate(dir.y)) / 1.57079633);
}

export fn adaptiveCloudLayerReflect(table: texture_2d<f32>, samp: sampler, dir: vec3f) -> vec4f {
  return adaptiveCloudLayerTent(table, samp, adaptiveCloudLayerUv(dir));
}

/** Bilinear taps at half-texel offsets form a separable 1:2:1 tent at texel centres. */
export fn adaptiveCloudLayerTent(table: texture_2d<f32>, samp: sampler, uv: vec2f) -> vec4f {
  let d = 0.5 / vec2f(textureDimensions(table));
  let e = vec2f(d.x, -d.y);
  return 0.25 * (textureSampleLevel(table, samp, uv+d, 0.) + textureSampleLevel(table, samp, uv-d, 0.)
    + textureSampleLevel(table, samp, uv+e, 0.) + textureSampleLevel(table, samp, uv-e, 0.));
}

export fn adaptiveCloudLayerStep(density: f32, stepKm: f32, lightDepth: f32) -> vec2f {
  let tau = 32.0 * density * stepKm;
  return vec2f(exp(-tau), 1.0 - exp(-2.0 * lightDepth));
}

/** Broad indirect fill is independent of the direct beam's shadow. */
export fn adaptiveCloudLayerFill(height: f32) -> f32 {
  return mix(0.8, 1.0, saturate(height));
}

fn adaptiveDensity(
  layer: RaymarchedCloudLayerLayer, shapeNoise: texture_3d<f32>, detailNoise: texture_3d<f32>,
  weatherMap: texture_2d<f32>, curlNoise: texture_2d<f32>, tiled: sampler, p: vec3f, t: f32, cheap: bool) -> f32 {
  return raymarchedCloudLayerDensity(layer, shapeNoise, detailNoise, weatherMap, curlNoise, tiled,
    p, length(p) - layer.groundRadius, t, cheap);
}

fn adaptiveShadow(
  layer: RaymarchedCloudLayerLayer, shapeNoise: texture_3d<f32>, detailNoise: texture_3d<f32>,
  weatherMap: texture_2d<f32>, curlNoise: texture_2d<f32>, tiled: sampler, sunDirection: vec3f, p: vec3f, t: f32, rho: f32) -> f32 {
  // In the distance the light cone is subpixel. Estimate its column from the
  // current sample rather than resolving small-scale variations in more taps.
  let far = smoothstep(9., 16., t);
  if (far == 1.) { return (2.8 + 9.0 * rho); }
  let probe = adaptiveDensity(layer, shapeNoise, detailNoise, weatherMap, curlNoise, tiled, p + sunDirection * 0.18, t, true);
  return mix(14.0 * probe, (2.8 + 9.0 * rho), far);
}

/** Unit ray from the planet-centred eye (km). Returns radiance and transmission. */
export fn adaptiveCloudLayerMarch(
  layer: RaymarchedCloudLayerLayer, shapeNoise: texture_3d<f32>, detailNoise: texture_3d<f32>,
  weatherMap: texture_2d<f32>, curlNoise: texture_2d<f32>, tiled: sampler,
  sky: SkyViewLut, skyView: texture_2d<f32>, transmittance: texture_2d<f32>, skySampler: sampler,
  eye: vec3f, dir: vec3f, texel: vec2i,
) -> vec4f {
  let interval = raymarchedCloudLayerRange(layer, eye, dir);
  let empty = vec4f(0.,0.,0.,1.);
  if (!interval.valid || layer.coverage == 0.0 || dir.y <= 0.0) { return empty; }
  // Probe the broad envelope sparsely; spend the short steps only on its support.
  let stride = (interval.end - interval.start) / mix(11.,8.,dir.y);
  let h = stride / 4.;
  // Spread adjacent coarse probes over one stride so a grazing wisp cannot
  // fall between the same two probe planes across a whole patch of sky.
  let cell = texel & vec2i(1);
  let phase = f32(2 * (cell.x ^ cell.y) + cell.y);
  let start = interval.start + stride * (phase + raymarchedCloudLayerNoise(texel)) * 0.25;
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
    let p = eye + dir*t;
    let rho = adaptiveDensity(layer, shapeNoise, detailNoise, weatherMap, curlNoise, tiled, p, t, coarse);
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
      // The light cone is broader than one integration step.
      if (t > shadowEnd) {
        depthToSun = adaptiveShadow(layer, shapeNoise, detailNoise, weatherMap, curlNoise, tiled, sky.sunDirection, p, t, rho);
        shadowEnd = t + 1.5*h;
      }
      let optical = adaptiveCloudLayerStep(rho, min(h,interval.end-t), depthToSun);
      let scatter = raymarchedCloudLayerMultiScatter(depthToSun, phases);
      // Approximate the broad return of intercepted sunlight. No DC sun
      // floor: it vanishes with no incident light, no column or deep shadow.
      let intercepted = 1.0 - exp(-depthToSun);
      let bounce = 0.18 * intercepted * exp(-0.13 * depthToSun);
      let diffuse = ambient * adaptiveCloudLayerFill(height) + sun * bounce;
      // Artistic powder on the sun column, not the thickness of the integration step.
      // This attenuates the octave result; neither this nor the fill can amplify it.
      let source = diffuse + sun * scatter * (0.75 + 0.25*optical.y);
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
