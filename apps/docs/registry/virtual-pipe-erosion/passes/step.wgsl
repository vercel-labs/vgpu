import { virtualPipeLimit, virtualPipeExchange, virtualPipeShare } from "../pipe.wgsl";
struct Settings { n: u32, dt: f32, rain: f32, evaporation: f32,
  capacity: f32, dissolve: f32, deposit: f32, minTilt: f32, depthRamp: f32 }
@group(0) @binding(0) var<uniform> sim: Settings;
@group(0) @binding(1) var<storage,read_write> state: array<vec4f>;
@group(0) @binding(2) var<storage,read_write> flux: array<vec4f>;
@group(0) @binding(3) var<storage,read_write> motion: array<vec4f>;
@group(0) @binding(4) var<storage,read_write> load: array<vec4f>;

// Closed boundaries point back to the center for gradients but carry no inflow.
fn neighbors(i: u32) -> vec4u {
  let n = sim.n;
  let open = vec4<bool>(i%n>0u, i%n+1u<n, i>=n, i+n<n*n);
  return select(vec4u(i),vec4u(i-1u,i+1u,i-n,i+n),open);
}
fn head(i: u32) -> f32 { return state[i].x + state[i].y; }

@compute @workgroup_size(64)
fn water(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= sim.n*sim.n) { return; }
  state[i].y += sim.dt * (sim.rain + state[i].w);
}

@compute @workgroup_size(64)
fn outflow(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= sim.n*sim.n) { return; }
  let j = neighbors(i);
  let delta = head(i) - vec4f(head(j.x),head(j.y),head(j.z),head(j.w));
  let f = max(vec4f(0),flux[i] + 9.81*sim.dt*delta);
  flux[i] = virtualPipeLimit(select(f,vec4f(0),j==vec4u(i)),state[i].y,sim.dt);
}

fn incoming(i: u32, j: vec4u) -> vec4f {
  return select(vec4f(flux[j.x].y,flux[j.y].x,flux[j.z].w,flux[j.w].z),vec4f(0),j==vec4u(i));
}

@compute @workgroup_size(64)
fn velocity(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= sim.n*sim.n) { return; }
  let net = flux[i] - incoming(i,neighbors(i));
  let d = state[i].y;
  let depth = max(0.0,d - sim.dt*dot(net,vec4f(1)));
  let v = (net.yw-net.xz)/max(0.001,d+depth);
  motion[i] = vec4f(v,depth,0);
}

@compute @workgroup_size(64)
fn exchange(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= sim.n*sim.n) { return; }
  let j = neighbors(i);
  // Wall differences span only one cell, not two.
  let span = vec2f(f32(j.y-j.x),f32((j.w-j.z)/sim.n));
  let slope = length(vec2f(state[j.y].x-state[j.x].x,state[j.w].x-state[j.z].x)/span);
  let speed = select(0.0,length(motion[i].xy),motion[i].z>0.0);
  let c = state[i];
  let delta = virtualPipeExchange(slope,speed,c.z,sim.dt,motion[i].z,
    sim.capacity,sim.dissolve,sim.deposit,sim.minTilt,sim.depthRamp);
  load[i] = vec4f(c.x-delta,motion[i].z,c.z+delta,virtualPipeShare(c.z+delta,c.y,sim.dt));
}

@compute @workgroup_size(64)
fn transport(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= sim.n*sim.n) { return; }
  let j = neighbors(i);
  let shares = vec4f(load[j.x].w,load[j.y].w,load[j.z].w,load[j.w].w);
  let change = dot(incoming(i,j),shares) - dot(flux[i],vec4f(load[i].w));
  state[i] = vec4f(load[i].xy,max(0.0,load[i].z+change),state[i].w);
}

@compute @workgroup_size(64)
fn evaporate(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= sim.n*sim.n) { return; }
  state[i].y *= 1.0-sim.evaporation*sim.dt;
}
