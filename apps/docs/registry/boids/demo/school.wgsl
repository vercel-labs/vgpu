@group(0) @binding(0) var<storage,read> positions: array<vec4f>;
@group(0) @binding(1) var<storage,read> velocities: array<vec4f>;
struct Arrow { @builtin(position) clip: vec4f, @location(0) colour: vec3f }
@vertex fn vs_main(@builtin(vertex_index) v: u32,@builtin(instance_index) i: u32) -> Arrow {
  let p = positions[i].xyz;
  let u = velocities[i].xy;
  let dir = u / max(0.001,length(u));
  let wing = vec2f(-dir.y,dir.x);
  let xy = array<vec2f,3>(vec2f(0.35,0),vec2f(-0.2,0.085),vec2f(-0.2,-0.085))[v];
  let point = p.xy + (dir*xy.x + wing*xy.y)*(0.6+p.z*0.13);
  let tint = mix(vec3f(0.12,0.43,1.0),vec3f(1,0.31,0.035),smoothstep(-0.3,0.7,dir.x));
  return Arrow(vec4f(point/vec2f(24,13.5)-1.,0,1),mix(tint,vec3f(1,0.95,0.7),smoothstep(3.8,5.,p.z))*(0.15+p.z*0.2));
}
@fragment fn fs_main(in: Arrow) -> @location(0) vec4f { return vec4f(in.colour,1); }
