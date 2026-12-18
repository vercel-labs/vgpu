import { CoastCamera, coastGrid, coastGridUv, coastProject, coastVertex, coastMist } from "../rocky-coast.wgsl";
import { FftOceanSurface, fftOceanDisplacement, fftOceanSample } from "../../../fft-ocean/fft-ocean.wgsl";
import { MicrofacetWater, MicrofacetWaterLight, microfacetWaterColor } from "../../../microfacet-water/microfacet-water.wgsl";
import { JacobianFoamLace, jacobianFoamLace, jacobianFoamSample } from "../../../jacobian-foam/jacobian-foam.wgsl";
import { simplexNoise2 } from "../../../simplex-noise/simplex-noise.wgsl";
@group(0) @binding(0) var<uniform> camera: CoastCamera;
@group(0) @binding(1) var<uniform> sea: FftOceanSurface;
@group(0) @binding(2) var field: texture_2d<f32>;
@group(0) @binding(3) var repeated: sampler;
@group(0) @binding(4) var<uniform> water: MicrofacetWater;
@group(0) @binding(5) var foam: texture_2d<f32>;
@group(0) @binding(6) var<uniform> lace: JacobianFoamLace;
@group(0) @binding(7) var land: texture_2d<f32>;
@group(0) @binding(8) var linear: sampler;
struct Wave { @builtin(position) clip: vec4f, @location(0) world: vec3f, @location(1) rest: vec2f }
@vertex fn vs_main(@builtin(vertex_index) i: u32) -> Wave {
  let uv = vec2f(coastVertex(i, 320u)) / vec2f(320,384);
  let p = coastGrid(uv * vec2f(1,1.5));
  let displacement = fftOceanDisplacement(field, repeated, sea, p);
  let world = vec3f(p.x, 0, p.y) + displacement;
  return Wave(coastProject(camera, world), world, p);
}

@fragment fn fs_main(v: Wave) -> @location(0) vec4f {
  let dist = length(camera.eye - v.world);
  let view = normalize(camera.eye - v.world);
  let p = v.rest;
  let wave = fftOceanSample(field, repeated, sea, p);
  let small = fftOceanSample(field, repeated, sea, p * 6.5 + camera.time * vec2f(0.0, -17.0));
  let fine = fftOceanSample(field, repeated, sea, p * 31.0 + camera.time * vec2f(5.0, -46.0));
  let up = vec3f(0,1,0);
  let n = normalize(wave.normal + (small.normal - up) * 0.55 + (fine.normal - up) * 0.32 * (1.0 - smoothstep(30.0,120.0,dist)));
  let reflected = reflect(-view,n);
  let sun = normalize(vec3f(0.39,0.22,-0.89));
  let sky = mix(vec3f(0.43,0.54,0.62), vec3f(0.13,0.19,0.24), saturate(reflected.y * 2.6));
  let beam = vec3f(0.7,0.59,0.41) * pow(saturate(dot(reflected,sun)), 64.0);
  let light = MicrofacetWaterLight(sun,vec3f(0.48,0.42,0.34),sky + beam,vec3f(0.66,0.78,0.83));
  // A breaking wave runs out beyond the point of contact. Search the shelf
  // nearby, with less influence at larger distances and a wind-driven bias.
  let shore = coastGridUv(v.world.xz);
  var bathy = textureSampleLevel(land, linear, shore, 0).x;
  if (dist < 120.0) {
    for (var i = 0; i < 12; i++) {
      let a = f32(i) * 2.399963;
      let offset = vec2f(cos(a), sin(a)) * (0.25 + 0.083 * f32(i));
      let sampleHeight = textureSampleLevel(land, linear, shore + offset / 160.0, 0).x;
      bathy = max(bathy, min(sampleHeight, 0.95) - length(offset) * 1.7);
    }
  }
  let edge = 1.0 - smoothstep(0.0,2.1, v.world.y - bathy);
  let drift = p + 0.54 * small.normal.xz + fine.normal.xz * 0.17;
  let density = jacobianFoamSample(foam, repeated, sea.patchSize, drift);
  let turbulence = simplexNoise2(p * 0.59 + camera.time * 0.16, 8u);
  let bubbles = simplexNoise2(drift * 3.1, 2u) + 0.6 * simplexNoise2(drift * 8.7, 23u);
  let spray = saturate(edge * (0.89 + 0.31 * turbulence) + density * (0.73 + 0.23 * turbulence) + 0.18 * bubbles);
  let laceMask = jacobianFoamLace(lace, spray, drift, dist * 0.0018);
  let froth = mix(spray * spray, laceMask, 0.62) * (0.85 + 0.13 * bubbles);
  let depthTint = 0.77 + 0.22 * turbulence + 0.17 * wave.position.y;
  let color = microfacetWaterColor(water,light,n,view,v.world.y,froth) * mix(vec3f(0.76, 1.0, 1.05) * max(0.24, depthTint), vec3f(1), froth);
  return vec4f(coastMist(color + edge * vec3f(0.015,0.06,0.063), dist), 1);
}
