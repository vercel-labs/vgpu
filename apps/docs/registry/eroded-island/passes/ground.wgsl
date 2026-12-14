import { ShorelineOptions, shorelineMask, shorelinePhase } from "../../shoreline-mask/shoreline.wgsl";
import { perlinNoise3Gradient } from "../../improved-perlin-noise/improved-perlin-noise.wgsl";
import { IslandCamera } from "../island.wgsl";
import { ClipmapGrid, clipmapVertex } from "../../geometry-clipmaps/clipmap.wgsl";
import { cellularNoise2 } from "../../cellular-noise/cellular-noise.wgsl";
import { FftOceanSurface, fftOceanSample } from "../../fft-ocean/fft-ocean.wgsl";
import { jacobianFoamSample } from "../../jacobian-foam/jacobian-foam.wgsl";
import { MicrofacetWater, MicrofacetWaterLight, microfacetWaterColor, microfacetWaterReflect } from "../../microfacet-water/microfacet-water.wgsl";
import { SkyViewLut, skyViewLutSunLight, skyViewLutAmbient, skyViewLutLuminance } from "../../sky-view-lut/sky-view-lut.wgsl";
import { AerialPerspectiveVolume, aerialPerspectiveVolumeApply, aerialPerspectiveVolumeSample } from "../../aerial-perspective-volume/aerial-perspective-volume.wgsl";

@group(0) @binding(0) var<uniform> camera: IslandCamera;
@group(0) @binding(1) var<uniform> grid: ClipmapGrid;
@group(0) @binding(2) var cells: texture_2d<f32>;
@group(0) @binding(3) var<uniform> sky: SkyViewLut;
@group(0) @binding(4) var skyView: texture_2d<f32>;
@group(0) @binding(5) var transmittance: texture_2d<f32>;
@group(0) @binding(6) var linear: sampler;
@group(0) @binding(7) var<uniform> air: AerialPerspectiveVolume;
@group(0) @binding(8) var scatter: texture_3d<f32>;
@group(0) @binding(9) var extinction: texture_3d<f32>;
@group(0) @binding(10) var airSampler: sampler;
@group(0) @binding(11) var<uniform> ocean: FftOceanSurface;
@group(0) @binding(12) var field: texture_2d<f32>;
@group(0) @binding(13) var fieldSampler: sampler;
@group(0) @binding(14) var foamMap: texture_2d<f32>;
@group(0) @binding(15) var foamSampler: sampler;
@group(0) @binding(16) var<uniform> water: MicrofacetWater;

@group(0) @binding(17) var shade: texture_2d<f32>;

@group(0) @binding(18) var<uniform> coastline: ShorelineOptions;

fn bed(p: vec2f) -> vec4f {
  let n = f32(textureDimensions(cells).x);
  let spacing = 2048.0/n;
  let uv = (p/spacing+0.5)/n+0.5;
  return textureSampleLevel(cells,linear,uv,0.0)*vec4f(vec3f(spacing),1.0);
}
struct Vertex {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
  @location(1) sunlight: vec3f,
  @location(2) ambient: vec3f,
}
@vertex
fn vs_main(@builtin(vertex_index) i: u32) -> Vertex {
  let p = clipmapVertex(grid,i).xz*2.0;
  let h = bed(p).x;
  let wave = fftOceanSample(field,fieldSampler,ocean,p);
  let world = vec3f(p.x,max(h,wave.position.y*0.18*(1.0-smoothstep(300.0,1100.0,length(p-camera.eye.xz)))),p.y);
  let delta = world-camera.eye;
  let z = dot(delta,camera.forward);
  let x = dot(delta,camera.right)/dot(camera.right,camera.right);
  let y = dot(delta,camera.up)/dot(camera.up,camera.up);
  let sun = skyViewLutSunLight(sky,transmittance,linear);
  return Vertex(vec4f(x,y,z-0.5,z),world,sun,skyViewLutAmbient(sky,skyView,linear));
}

fn slopeNormal(p: vec2f) -> vec3f {
  let e = vec2f(3,0);
  return normalize(vec3f(bed(p-e).x-bed(p+e).x,6.0,bed(p-e.yx).x-bed(p+e.yx).x));
}

@fragment
fn fs_main(v: Vertex) -> @location(0) vec4f {
  let p = v.world.xz;
  let distance = length(camera.eye-v.world);
  let eye = (camera.eye-v.world)/distance;
  let ground = bed(p);
  let h = ground.x;
  let wave = fftOceanSample(field,fieldSampler,ocean,p);
  let depth = wave.position.y*0.18-h;
  let width = fwidth(depth);
  let pixel = max(length(dpdx(p)),length(dpdy(p)));
  let lace = jacobianFoamSample(foamMap,foamSampler,ocean.patchSize,p);
  var variation = 0.0;
  if (abs(depth)<coastline.surfDepth+width) {
    let swell = perlinNoise3Gradient(vec3f(p*0.16,camera.time*0.18),37u).w;
    let froth = perlinNoise3Gradient(vec3f(p*0.64,camera.time*0.72),87u).w;
    variation = swell + 0.76*froth*(1.0-smoothstep(0.6,3.2,pixel));
  }
  let phase = shorelinePhase(coastline,camera.time,0.28*wave.position.y+0.64*variation+0.26*lace);
  let contact = shorelineMask(coastline,depth,width+0.12*min(pixel,2.0),phase);
  var color = vec3f(0);
  // March towards the sun at increasing spacings to soften distant occluders.
  var visibility = 1.0;
  if (h > -18.0) {
    var step = 6.0;
    for (var k=0; k<12; k++) {
      let q = vec3f(p.x,max(0.0,h),p.y)+sky.sunDirection*step;
      visibility = min(visibility,smoothstep(-0.04,0.04,(q.y-bed(q.xz).x+1.5)/step));
      step *= 1.48;
    }
  }
  let projection = p - sky.sunDirection.xz * (v.world.y / sky.sunDirection.y);
  let cloud = textureSampleLevel(shade,linear,projection/4000.0+0.5,0.0).r;
  let direct = v.sunlight * visibility * mix(0.26,1.0,cloud);
  if (contact.water<1.0) {
    let n = slopeNormal(p);
    // Sample in 3D to keep cliff faces from stretching a horizontal map.
    let fracture = perlinNoise3Gradient(v.world*vec3f(0.052,0.021,0.052),11u);
    let crust = perlinNoise3Gradient(v.world*0.25,91u);
    let seed = cellularNoise2(p*0.21+0.18*crust.xz);
    let crown = saturate(1.0-1.45*seed.f1);
    let fleck = f32(seed.id>>16u)/65536.0;
    let grit = cellularNoise2(p*1.17);
    let grain = mix(1.0,0.52+0.9*grit.f1,1.0-smoothstep(200.0,920.0,distance));
    let carved = smoothstep(0.65,4.0,-ground.z);
    let settled = smoothstep(0.25,2.8,ground.z);
    let flow = smoothstep(0.3,3.0,ground.w);
    let wet = smoothstep(0.07,0.65,ground.y);
    let stream = smoothstep(0.22,1.55,ground.y+crust.w*0.38)*smoothstep(0.65,4.0,ground.w+ground.y);
    let shore = (1.0-smoothstep(1.0,6.0,h+1.2*seed.f1))*smoothstep(0.75,0.97,n.y);
    let woods = smoothstep(0.47,0.84,n.y+0.15*fracture.w+0.08*crust.w)*(1.0-smoothstep(181.0,362.0,h));
    let green = woods*(1.0-carved)*(1.0-wet)*(1.0-0.86*flow);
    let strata = 0.8+0.6*fracture.w+0.4*crust.w+0.13*(seed.f2-seed.f1);
    // Fine, irregular crown normals: dark hollows separate neighbouring trees.
    let foliage = perlinNoise3Gradient(v.world*0.63,201u);
    let detail = 1.0-smoothstep(280.0,1150.0,distance);
    let tree = 0.39*crust.xyz + 0.38*detail*foliage.xyz;
    let rough = mix(0.32*fracture.xyz + 0.22*crust.xyz,tree,green*(1.0-settled));
    let normal = normalize(n+(rough-n*dot(n,rough))*(1.0-0.95*shore));
    let basalt = vec3f(0.093,0.077,0.058)*strata*(1.0-0.56*carved);
    let leaf = mix(vec3f(0.012,0.043,0.018),vec3f(0.045,0.092,0.021),fleck);
    let forest = leaf*(0.58+0.64*crown+0.42*detail*foliage.w+0.31*crust.w);
    let sand = mix(vec3f(0.73,0.55,0.32),vec3f(0.41,0.25,0.115),settled);
    let soil = mix(mix(basalt,forest,green),sand,max(shore,settled*0.85));
    let albedo = soil*grain*(1.0-0.6*max(max(wet,flow),contact.wet));
    let dryLight = albedo*(v.ambient+direct*saturate(dot(normal,sky.sunDirection))/3.14159);
    let turbulence = smoothstep(0.05,0.6,1.0-n.y)*smoothstep(0.35,0.96,grit.f1);
    let deep = mix(vec3f(0.01,0.047,0.042),vec3f(0.048,0.075,0.061),settled);
    let river = mix(deep,vec3f(0.41),turbulence)*(v.ambient+0.23*direct)
      + vec3f(0.008,0.017,0.022)*(0.35+grit.f1);
    color = mix(dryLight,river,stream);
  }
  if (contact.water>0.0) {
    let n = normalize(mix(vec3f(0,1,0),wave.normal,0.55*(1.0-smoothstep(300.0,2400.0,distance))));
    let reflectDir = microfacetWaterReflect(n,eye);
    let env = skyViewLutLuminance(sky,skyView,linear,reflectDir);
    let light = MicrofacetWaterLight(sky.sunDirection,direct,env,v.ambient);
    let surf = min(contact.water,contact.foam*(0.79+1.12*variation+lace));
    let silt = smoothstep(0.1,2.0,ground.z)*(1.0-smoothstep(0.1,7.0,depth));
    var local = water;
    local.scatterColor = mix(mix(vec3f(0.028,0.43,0.32),vec3f(0.32,0.32,0.13),silt),water.scatterColor,smoothstep(0.0,23.0,depth));
    let sea = microfacetWaterColor(local,light,n,eye,wave.position.y,0.44*lace*exp(-distance*0.002));
    let whitewater = water.foamColor*(v.ambient+direct*max(0.0,dot(n,sky.sunDirection))/3.14159);
    color = mix(color,sea,contact.water) + saturate(surf)*(whitewater-sea);
  }
  let haze = aerialPerspectiveVolumeSample(air,scatter,extinction,airSampler,v.clip.xy/camera.size,distance*3.6);
  let opacity = 1.0-smoothstep(6000.0,12000.0,distance);
  return vec4f(aerialPerspectiveVolumeApply(max(color,vec3f(0)),haze),opacity);
}
