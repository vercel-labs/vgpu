import { DualQuaternion, dualQuaternionBlend, dualQuaternionTransform, dualQuaternionNormal } from "./dual-quaternion-skinning.wgsl";
struct Data { joints: array<DualQuaternion,4>, weights: vec4f, point: vec4f }
@group(0) @binding(0) var<uniform> data: Data;
@fragment fn fs_main(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
  let q = dualQuaternionBlend(data.joints, data.weights);
  switch u32(pixel.x) {
    case 0u: { return vec4f(dualQuaternionTransform(q,data.point.xyz),1); }
    case 1u: { return vec4f(dualQuaternionNormal(q,data.point.xyz),1); }
    case 2u: { return q.real; }
    default: { return q.dual; }
  }
}
