import { ScalableAmbientSettings, scalableAmbientEstimate } from "../obscurance.wgsl";
@group(0) @binding(0) var<uniform> settings: ScalableAmbientSettings;
@group(0) @binding(1) var depths: texture_2d<f32>;
@group(0) @binding(2) var halfDepth: texture_2d<f32>;
@group(0) @binding(3) var quarterDepth: texture_2d<f32>;
@group(0) @binding(4) var eighthDepth: texture_2d<f32>;

@fragment fn fs_main(@builtin(position) pixel: vec4f) -> @location(0) vec2f {
  return scalableAmbientEstimate(vec2i(pixel.xy), settings, depths, halfDepth, quarterDepth, eighthDepth);
}
