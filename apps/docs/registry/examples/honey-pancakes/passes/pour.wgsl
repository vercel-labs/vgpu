import { stackDistance } from "../breakfast.wgsl";
struct Flow { before:u32, after:u32, x:f32, speed:f32, dt:f32, melt:f32, z:f32, vz:f32 }
@group(0) @binding(0) var<uniform> flow: Flow;
@group(0) @binding(1) var<storage,read_write> positions: array<vec4f>;
@group(0) @binding(2) var<storage,read_write> velocities: array<vec4f>;

@compute @workgroup_size(64)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= flow.after) {
    positions[i] = vec4f(f32(i%28),27+f32(i/784),f32((i/28)%28),0);
    velocities[i] = vec4f(0);
    return;
  }
  if (i >= flow.before) {
    // Sample a round aperture; the pointer affects only newly emitted drops.
    let offset = array(vec2f(0,0.34),vec2f(-0.294,-0.17),vec2f(0.294,-0.17))[i%3];
    positions[i] = vec4f(14+flow.x+offset.x,22,20.25+flow.z+offset.y,1);
    velocities[i] = vec4f(flow.speed*0.25,-9.5,flow.vz*0.25,0);
    return;
  }
  var p = positions[i].xyz-vec3f(14,0,14);
  var v = velocities[i].xyz;
  let distance = stackDistance(p,flow.melt);
  if (distance < 0.31) {
    let e = vec3f(0.01,0,0);
    let n = normalize(vec3f(
      stackDistance(p+e,flow.melt)-stackDistance(p-e,flow.melt),
      stackDistance(p+e.yxy,flow.melt)-stackDistance(p-e.yxy,flow.melt),
      stackDistance(p+e.yyx,flow.melt)-stackDistance(p-e.yyx,flow.melt)));
    p += n*(0.31-distance);
    v -= n*min(dot(v,n),0.0);
  }
  // Tangential drag at solid contacts, not in the falling stream.
  let drag = 1-smoothstep(0.31,1.25,min(distance,p.y));
  v *= exp(-flow.dt*drag*mix(6.8,27.0,smoothstep(5.6,6.5,p.y)));
  if (p.y < 0.29) { p.y = 0.29; v.y = max(v.y,0.0); }
  let r = length(p.xz);
  // A wetting film loses lateral momentum against the rough crust.
  let wall = drag*(1-smoothstep(5.3,6.3,p.y))*smoothstep(0.3,1.0,p.y);
  let tangent = vec3f(-p.z,0,p.x)/max(r,0.001);
  v -= tangent*dot(v,tangent)*(1-exp(-flow.dt*wall*48));
  if (r>13.1) {
    let n = vec3f(p.x,0,p.z)/r;
    p -= n*(r-13.1);
    v -= n*max(dot(v,n),0.0);
  }
  positions[i] = vec4f(p+vec3f(14,0,14),1);
  velocities[i] = vec4f(v,0);
}
