// Copy the eroded bed to a texture: height in metres, water, net deposit, outflow.
@group(0) @binding(0) var<storage, read> initial: array<vec4f>;
@group(0) @binding(1) var<storage, read> simulated: array<vec4f>;
@group(0) @binding(2) var<storage, read> flux: array<vec4f>;
@group(0) @binding(3) var land: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let n = textureDimensions(land).x;
  if (any(id.xy >= vec2u(n))) { return; }
  let i = id.y * n + id.x;
  let metres = 6144.0 / f32(n);
  let s = simulated[i];
  textureStore(land, id.xy, vec4f(s.x * metres, s.y * metres, (s.x - initial[i].x) * metres, dot(flux[i], vec4f(1.0))));
}
