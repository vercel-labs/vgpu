import { adaptiveCloudLayerUv, adaptiveCloudLayerStep, adaptiveCloudLayerFill } from "./adaptive-cloud-layer.wgsl";
struct Probe { direction: vec3f, height: f32 }
@group(0) @binding(0) var<uniform> params: Probe;
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  if (p.x > 1.0) { let short = adaptiveCloudLayerStep(0.5,0.01,0.69314718);
    let long = adaptiveCloudLayerStep(0.5,0.2,0.69314718);
    return vec4f(adaptiveCloudLayerFill(params.height),short.y,long.y,1.); }
  return vec4f(adaptiveCloudLayerUv(params.direction), adaptiveCloudLayerStep(0.5,0.043321699,0.69314718));
}
