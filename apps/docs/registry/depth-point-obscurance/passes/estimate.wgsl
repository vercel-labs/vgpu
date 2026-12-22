import { DepthPointObscuranceSettings, depthPointObscuranceEstimate } from "../depth-point-obscurance.wgsl";
@group(0) @binding(0) var<uniform> settings: DepthPointObscuranceSettings;
@group(0) @binding(1) var depths: texture_2d<f32>;

@fragment fn fs_main(@builtin(position) pixel: vec4f) -> @location(0) vec2f {
  return depthPointObscuranceEstimate(vec2i(pixel.xy), settings, depths);
}
