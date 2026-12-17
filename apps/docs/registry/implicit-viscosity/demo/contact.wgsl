import { custard, dish } from "./dessert.wgsl";
@group(0) @binding(0) var<storage,read_write> positions: array<vec4f>;
@group(0) @binding(1) var<storage,read_write> velocities: array<vec4f>;
@group(0) @binding(2) var<uniform> emitted: u32;

@compute @workgroup_size(128)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&positions)) { return; }
  if (i >= emitted) {
    positions[i] = vec4f(f32(i%15u), 21+f32(i/225u), f32(i/15u%15u), 0);
    velocities[i] = vec4f(0);
    return;
  }
  if (positions[i].w == 0) {
    // A central drop, a square of four, then eight on the outer ring.
    let k = i%13u;
    let angle = select(f32(k)*1.5707963, (f32(k)-0.5)*0.7853982,k>4u);
    let radius = select(select(0.43,0.83,k>4u),0.0,k==0u);
    let layer = f32(i/13u);
    let sweep = vec2f(0.68*sin(layer*0.12),0.22*cos(layer*0.09));
    let xz = vec2f(7.0,10.12)+sweep+radius*vec2f(cos(angle),sin(angle));
    positions[i] = vec4f(xz.x,18.9-0.39*max(0.0,35-layer),xz.y,1);
    velocities[i] = vec4f(0,-12,0,0);
    return;
  }
  var p = positions[i].xyz-vec3f(8,0,8);
  var v = velocities[i].xyz;
  let d = custard(p);
  if (d < 0.2) {
    let e = vec3f(0.01,0,0);
    let n = normalize(vec3f(custard(p+e)-custard(p-e),custard(p+e.yxy)-custard(p-e.yxy),custard(p+e.yzx)-custard(p-e.yzx)));
    p += (0.2-d)*n;
    v -= n*min(0.0,dot(v,n));
  }
  let r = length(p.xz);
  let radial = p.xz/max(r,0.0001);
  let floorHeight = dish(r)+0.19;
  if (p.y < floorHeight) {
    p.y = floorHeight;
    let slope = (dish(r+0.01)-dish(r-0.01))*50;
    let n = normalize(vec3f(-slope*radial.x,1,-slope*radial.y));
    v -= n*min(0.0,dot(v,n));
  }
  if (r > 6.8) {
    p = vec3f(6.8*radial.x,p.y,6.8*radial.y);
    v -= vec3f(radial.x,0,radial.y)*max(0.0,dot(v.xz,radial));
  }
  let contact = 1-smoothstep(0.2,0.6,min(d,p.y-dish(r)));
  positions[i] = vec4f(p+vec3f(8,0,8),1);
  velocities[i] = vec4f(v*exp(-contact*0.065),0);
}
