import { perlinWorleyDetail } from "../cloud.wgsl";
@group(0) @binding(0) var volume: texture_storage_3d<rgba8unorm, write>;
@compute @workgroup_size(4,4,4)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let p = (vec3f(id) + 0.5) / vec3f(textureDimensions(volume));
  textureStore(volume, id, vec4f(perlinWorleyDetail(p), 1.0));
}
