import { pcgHash3d, pcgHashToUnit } from "../../pcg-hash/pcg-hash.wgsl";
@group(0) @binding(0) var strands: texture_storage_3d<rgba8unorm, write>;

// Each 4x4 cell owns one straight strand. The same root is used at every depth.
@compute @workgroup_size(8,8,1)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let hash = pcgHash3d(vec3u(id.xy / 4u, 0u));
  let root = 1.0 + 2.0 * vec2f(pcgHashToUnit(hash.x), pcgHashToUnit(hash.y));
  let height = 16.0 + 17.0 * pcgHashToUnit(hash.z);
  let t = f32(id.z + 1u) / height;
  let d = distance(vec2f(id.xy % 4u) + 0.5, root);
  let coverage = select(0.0, saturate(2.0 - 1.5*t - d), t <= 1.0);
  textureStore(strands, id, vec4f(coverage, 0, 0, 1));
}
