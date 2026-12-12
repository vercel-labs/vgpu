// The picture of `froxel-volumetric-fog`: standing stones between the camera and a low sun, in ground
// fog. The sun's light reaches the fog between the stones and not behind them, so shafts fan out
// towards the camera. Surfaces and sky are seen through the fog (surface * transmittance + inscatter).
// Tone mapped as 1 - exp(-exposure * L); writes linear display values.
import {
  FroxelVolumetricFogGrid,
  FroxelVolumetricFogShadow,
  froxelVolumetricFogApply,
  froxelVolumetricFogRay,
  froxelVolumetricFogSample,
  froxelVolumetricFogShadowAt,
} from "../froxel-volumetric-fog.wgsl";
import { SkyViewLut, skyViewLutAmbient, skyViewLutLuminance, skyViewLutSunDisc, skyViewLutSunLight } from "../../sky-view-lut/sky-view-lut.wgsl";
import { demoHash, demoMarch, demoNormal } from "./scene.wgsl";

struct View { size: vec2f, exposure: f32, _pad0: f32 }

@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<uniform> grid: FroxelVolumetricFogGrid;
@group(0) @binding(2) var<uniform> shadow: FroxelVolumetricFogShadow;
@group(0) @binding(3) var<uniform> sky: SkyViewLut;
@group(0) @binding(4) var transmittance: texture_2d<f32>;
@group(0) @binding(5) var skyView: texture_2d<f32>;
@group(0) @binding(6) var samp: sampler;
@group(0) @binding(7) var integrated: texture_3d<f32>;
@group(0) @binding(8) var fogSampler: sampler;
@group(0) @binding(9) var shadowMap: texture_depth_2d;
@group(0) @binding(10) var shadowCompare: sampler_comparison;

@fragment fn fs_main(@builtin(position) position: vec4f) -> @location(0) vec4f {
  let uv = position.xy / view.size;
  let direction = froxelVolumetricFogRay(grid, uv);
  let t = demoMarch(grid.position, direction, 400.0);
  var radiance: vec3f;
  var distance: f32;
  if (t < 0.0) {
    let lifted = normalize(vec3f(direction.x, max(direction.y, 0.0), direction.z));
    radiance = skyViewLutLuminance(sky, skyView, samp, lifted) + skyViewLutSunDisc(sky, transmittance, samp, direction);
    distance = 1e6;
  } else {
    let p = grid.position + direction * t;
    let n = demoNormal(p);
    let ground = p.y < 0.01;
    let albedo = select(vec3f(0.30, 0.28, 0.25), vec3f(0.12, 0.13, 0.09), ground) * (0.85 + 0.3 * demoHash(floor(p.xz * 2.0)));
    // Pushed off the surface: at an 11 degree sun one texel of the map spans 0.4 m of depth on the ground.
    let lit = froxelVolumetricFogShadowAt(shadow, shadowMap, shadowCompare, p + n * 0.4);
    let sunLight = skyViewLutSunLight(sky, transmittance, samp);
    radiance = albedo / 3.14159265 * sunLight * max(dot(n, sky.sunDirection), 0.0) * lit + albedo * skyViewLutAmbient(sky, skyView, samp) * (0.5 + 0.5 * n.y);
    distance = t;
  }
  let fog = froxelVolumetricFogSample(grid, integrated, fogSampler, uv, distance);
  return vec4f(1.0 - exp(-view.exposure * froxelVolumetricFogApply(radiance, fog)), 1.0);
}
