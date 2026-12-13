// A finite mantle above rigid bedrock, only for rendering. Never modify the
// conserved simulation buffers; keep the submerged shelf below the waves.
@group(0) @binding(0) var<storage, read> initial: array<vec4f>;
@group(0) @binding(1) var<storage, read> simulated: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> visible: array<vec4f>;
@compute @workgroup_size(64)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  let base = initial[i].x;
  let soil = smoothstep(-0.5,4.0,base);
  let s = simulated[i];
  let delta = clamp(s.x-base,-1.25,0.65);
  visible[i] = vec4f(base+delta*soil,s.y*smoothstep(-0.25,0.2,base),s.zw);
}
