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
@group(0) @binding(2) var<storage,read> cells: array<vec4f>;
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

fn bed(p: vec2f) -> vec2f {
  let q = clamp(p*0.25+256.0,vec2f(0),vec2f(510.99));
  let i = u32(q.y)*512u+u32(q.x);
  let f = fract(q);
  return 4.0*mix(mix(cells[i].xy,cells[i+1u].xy,f.x),mix(cells[i+512u].xy,cells[i+513u].xy,f.x),f.y);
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
  var color: vec3f;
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
  let direct = v.sunlight * visibility;
  if (depth<0.0) {
    let cell = cellularNoise2(p*0.39);
    let rock = 0.55+0.65*saturate(cell.f2-cell.f1);
    let n = slopeNormal(p);
    let basalt = vec3f(0.12,0.087,0.065)*rock;
    let grove = cellularNoise2(p*0.036);
    let canopy = smoothstep(0.1,0.9,grove.f1+0.18*cell.f1+0.22*sin(p.x*0.036+sin(p.y*0.079)));
    let grass = mix(vec3f(0.018,0.059,0.023),vec3f(0.081,0.134,0.032),canopy)*(0.83+0.31*cell.f1);
    let green = smoothstep(0.62,0.92,n.y)*smoothstep(1.0,5.5,h);
    let sand = vec3f(0.83,0.64,0.38)*(0.82+0.27*cell.f1);
    let shore = smoothstep(0.0,4.0,h)*smoothstep(0.65,0.98,n.y);
    let soil = mix(mix(sand,basalt,saturate(2.0-2.0*n.y)),mix(basalt,grass,green),max(shore,smoothstep(2.0,4.5,h)));
    let stream = smoothstep(0.55,1.5,ground.y);
    let albedo = mix(soil,vec3f(0.014,0.108,0.107),stream);
    color = albedo*(v.ambient+direct*saturate(dot(n,sky.sunDirection))/3.14159);
  } else {
    let n = normalize(mix(vec3f(0,1,0),wave.normal,0.32*(1.0-smoothstep(300.0,2400.0,distance))));
    let reflectDir = microfacetWaterReflect(n,eye);
    let env = skyViewLutLuminance(sky,skyView,linear,reflectDir);
    let light = MicrofacetWaterLight(sky.sunDirection,direct,env,v.ambient);
    let lace = jacobianFoamSample(foamMap,foamSampler,ocean.patchSize,p);
    let surf = (1.0-smoothstep(0.0,1.6,depth))*(0.62+0.36*sin(depth*11.0-camera.time*2.0)+lace);
    var local = water;
    local.scatterColor = mix(vec3f(0.035,0.56,0.41),water.scatterColor,smoothstep(0.0,18.0,depth));
    color = microfacetWaterColor(local,light,n,eye,wave.position.y,0.12*lace*exp(-distance*0.002)+surf);
  }
  let haze = aerialPerspectiveVolumeSample(air,scatter,extinction,airSampler,v.clip.xy/camera.size,distance);
  return vec4f(aerialPerspectiveVolumeApply(max(color,vec3f(0)),haze),1.0);
}
