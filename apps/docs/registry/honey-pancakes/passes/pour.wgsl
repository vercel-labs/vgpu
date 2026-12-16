import { coil, spillAngle } from "../breakfast.wgsl";
struct Flow { before:u32, after:u32, x:f32, angle:f32, dt:f32, elapsed:f32 }
@group(0) @binding(0) var<uniform> flow: Flow;
@group(0) @binding(1) var<storage,read_write> positions: array<vec4f>;
@group(0) @binding(2) var<storage,read_write> velocities: array<vec4f>;
@compute @workgroup_size(64)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  let count = arrayLength(&positions);
  if ((i+count-flow.before)%count < (flow.after+count-flow.before)%count) {
    positions[i] = vec4f(coil(flow.x,flow.angle,0)+vec3f(12,0,12),1);
    velocities[i] = vec4f(1.8*cos(flow.angle),-1,1.8*sin(flow.angle),0);
    return;
  }
  if (positions[i].w == 0) {
    positions[i] = vec4f(f32(i%20),16+f32(i/400),f32((i/20)%20),0);
    velocities[i] = vec4f(0);
    return;
  }
  var p = positions[i].xyz-vec3f(12,0,12);
  var v = velocities[i].xyz;
  // Low points in the rim draw the sheet into separate rivulets.
  let radial = normalize(p.xz+vec2f(0.0001));
  let theta = atan2(radial.x,radial.y);
  let groove = spillAngle(theta,flow.elapsed > 4.5);
  let offset = groove-theta;
  let guide = smoothstep(5.2,8.6,length(p.xz));
  if (p.y>5.9 && length(p.xz)>5.2) {
    v += vec3f(radial.y,0,-radial.x)*clamp(offset*130,-42,42)*flow.dt*guide;
    if (abs(offset)>0.045 && length(p.xz)>8.48) {
      p = vec3f(radial.x*8.48,p.y,radial.y*8.48);
    }
  }
  let r = length(p.xz);
  let top = 6.73-0.045*p.z;
  // Sticky griddle crust: project onto the sloping top, then around the rolled lip.
  if (r < 9.18 && p.y > top-0.72) {
    let channel = select(1.0,1.7,groove == -0.17)*(1-smoothstep(0.03,0.2,abs(offset)))*smoothstep(3.5,6.5,r);
    let floorY = top-0.67*smoothstep(8.45,9.18,r);
    if (p.y < floorY) {
      p.y = floorY;
      v.y = max(0.0,v.y);
      v.z += 3.4*flow.dt;
      v += vec3f(p.x,0,p.z)*flow.dt*(0.21+channel*1.75+smoothstep(8,9,r));
    }
  } else if (p.y > 0.45 && r < 9.55) {
    let edge = 9.21+0.09*cos(3.93*(p.y-0.8));
    let a = mix(theta,groove+0.023*sin(1.9*p.y+groove),0.7*flow.dt);
    p = vec3f(sin(a)*edge,p.y,cos(a)*edge);
    v = vec3f(0,v.y,0);
  }
  if (p.y < 0.65) {
    p.y = 0.43;
    let foot = vec2f(sin(groove),cos(groove))*9.87;
    let delta = p.xz-foot;
    let d = length(delta);
    if (d > 0.68) {
      let q = foot+delta*(0.68/d);
      p = vec3f(q.x,p.y,q.y);
    }
    v.y = 0;
    if (r<9.45) { p = vec3f(radial.x*9.45,p.y,radial.y*9.45); }
  }
  // Exact exponential decay for contact drag, independent of the substep size.
  v *= exp(-flow.dt*select(14.0,22.0,p.y < 6.1));
  positions[i] = vec4f(p+vec3f(12,0,12),1);
  velocities[i] = vec4f(v,0);
}
