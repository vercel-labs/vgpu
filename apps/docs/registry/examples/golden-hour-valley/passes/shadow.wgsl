import { FroxelVolumetricFogShadow } from "../../../froxel-volumetric-fog/froxel-volumetric-fog.wgsl";
@group(0) @binding(0) var<uniform> shadow: FroxelVolumetricFogShadow;
@vertex fn vs_main(@location(0) point: vec3f, @location(1) normal: vec3f) -> @builtin(position) vec4f {
  return shadow.viewProjection*vec4f(point,1);
}
@fragment fn fs_main() -> @location(0) f32 { return 0.0; }
