import { adaptiveCloudLayerTent } from "../adaptive-cloud-layer.wgsl";

// A same-frame tent in cloud space, before enlargement. Filter premultiplied
// radiance and transmission together, with no scene colour or depth involved.
@group(0) @binding(0) var samples: texture_2d<f32>;
@group(0) @binding(1) var linear: sampler;
@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  return adaptiveCloudLayerTent(samples, linear, uv);
}
