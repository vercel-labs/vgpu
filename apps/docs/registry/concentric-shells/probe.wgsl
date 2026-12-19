import { shellOffset, shellCoverage } from "./concentric-shells.wgsl";
@group(0) @binding(0) var strands: texture_3d<f32>;
@group(0) @binding(1) var linearSampler: sampler;

@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let layer = u32(p.y) + 1u;
  let point = shellOffset(vec3f(1,2,3), vec3f(-2,4,1), layer, 32u);
  let uv = vec2f(p.x, 11.5) / 128.0;
  return vec4f(point, shellCoverage(strands, linearSampler, uv, layer, 32u));
}
