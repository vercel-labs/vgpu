// Expose the simulated bed to devices without vertex storage buffers.
// R: elevation, G: depth, B: signed net deposition, A: total outgoing flux.
@group(0) @binding(0) var<storage, read> initial: array<vec4f>;
@group(0) @binding(1) var<storage, read> simulated: array<vec4f>;
@group(0) @binding(2) var<storage, read> flux: array<vec4f>;
@group(0) @binding(3) var visible: texture_storage_2d<rgba16float,write>;
@compute @workgroup_size(8,8)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.y*textureDimensions(visible).x+id.x;
  let s = simulated[i];
  textureStore(visible,id.xy,vec4f(s.xy,s.x-initial[i].x,dot(flux[i],vec4f(1))));
}
