import { valleySky } from "../golden-hour-valley.wgsl";
import { SkyViewLut, skyViewLutSunDisc, skyViewLutSunLight } from "../../../sky-view-lut/sky-view-lut.wgsl";
import { HosekWilkieSkyState } from "../../../hosek-wilkie-sky/hosek-wilkie-sky.wgsl";
import { ShL2, shIrradiance } from "../../../sh-irradiance/sh-irradiance.wgsl";
import { simplexNoise2 } from "../../../simplex-noise/simplex-noise.wgsl";
import { AerialPerspectiveVolume, aerialPerspectiveVolumeSample, aerialPerspectiveVolumeApply } from "../../../aerial-perspective-volume/aerial-perspective-volume.wgsl";
import { FroxelVolumetricFogGrid, FroxelVolumetricFogShadow, froxelVolumetricFogRay, froxelVolumetricFogShadowAt, froxelVolumetricFogSample, froxelVolumetricFogApply } from "../../../froxel-volumetric-fog/froxel-volumetric-fog.wgsl";
import { filmicToneCurvesReinhard } from "../../../filmic-tone-curves/filmic-tone-curves.wgsl";
@group(0) @binding(0) var<uniform> sky: SkyViewLut;
@group(0) @binding(1) var<uniform> fit: HosekWilkieSkyState;
@group(0) @binding(2) var table: texture_2d<f32>;
@group(0) @binding(3) var samp: sampler;
@group(0) @binding(4) var<uniform> analytic: f32;
@group(0) @binding(5) var<uniform> grid: FroxelVolumetricFogGrid;
@group(0) @binding(6) var<uniform> shadow: FroxelVolumetricFogShadow;
@group(0) @binding(7) var sunMap: texture_depth_2d;
@group(0) @binding(8) var compare: sampler_comparison;
@group(0) @binding(9) var integrated: texture_3d<f32>;
@group(0) @binding(10) var<uniform> air: AerialPerspectiveVolume;
@group(0) @binding(11) var scatter: texture_3d<f32>;
@group(0) @binding(12) var through: texture_3d<f32>;
@group(0) @binding(13) var transmission: texture_2d<f32>;
@group(0) @binding(14) var<storage,read> sh: ShL2;
@group(0) @binding(15) var land: texture_2d<f32>;
@group(0) @binding(16) var<uniform> encodeSrgb: f32;

@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let uv = pos.xy / vec2f(textureDimensions(land));
  let ray = froxelVolumetricFogRay(grid,uv);
  let surface = textureLoad(land,vec2i(pos.xy),0);
  var distance = 1e6;
  var light = vec3f(0);
  if (surface.a>0) {
    distance = surface.a;
    let p = grid.position+distance*ray;
    let n = normalize(surface.rgb);
    let vis = froxelVolumetricFogShadowAt(shadow,sunMap,compare,p+n*3.0);
    let sun = skyViewLutSunLight(sky,transmission,samp);
    let grain = simplexNoise2(p.xz/27.0,32u)+0.55*simplexNoise2(p.xz/7.6,13u);
    let rock = smoothstep(0.48,0.89,1.0-n.y+grain*0.18+p.y*0.00035);
    let base = mix(vec3f(0.115,0.13,0.065),vec3f(0.35,0.25,0.17),rock)*(1.0+grain*0.29);
    let ambient = max(shIrradiance(sh,n),vec3f(0.001));
    let radiance = base*(ambient+sun*vis*max(0.0,dot(n,sky.sunDirection)))/3.141593;
    let haze = aerialPerspectiveVolumeSample(air,scatter,through,samp,uv,distance);
    light = aerialPerspectiveVolumeApply(radiance,haze);
  } else {
    light = valleySky(ray,analytic,fit,sky,table,samp)+skyViewLutSunDisc(sky,transmission,samp,ray);
  }
  let fog = froxelVolumetricFogSample(grid,integrated,samp,uv,distance);
  let hdr = froxelVolumetricFogApply(light,fog);
  // Cool the shaded side without neutralising the sunlit mist.
  let shade = 1.0-smoothstep(0.002,0.053,hdr.g);
  let balanced = hdr*mix(vec3f(15.0,8.2,4.8),vec3f(2.2,5.8,11.0),shade);
  var mapped = filmicToneCurvesReinhard(balanced+vec3f(0.002,0.005,0.014)*shade);
  if (encodeSrgb>0) { mapped=select(mapped*12.92,1.055*pow(mapped,vec3f(1.0/2.4))-0.055,mapped>vec3f(0.0031308)); }
  return vec4f(mapped,1);
}
