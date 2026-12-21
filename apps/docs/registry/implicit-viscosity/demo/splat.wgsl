import { index3 } from "./dessert.wgsl";
@group(0) @binding(0) var<storage,read> left: array<vec4f>;
@group(0) @binding(1) var<storage,read> right: array<vec4f>;
@group(0) @binding(2) var<storage,read_write> field: array<atomic<u32>>;

// Both pours occupy one scalar field. The rims keep the two supports disjoint.
@compute @workgroup_size(128)
fn cs_main(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) lane: u32) {
  let i = group.x;
  let n = arrayLength(&left);
  let drop = select(left[i%n],right[i%n],i>=n);
  if (drop.w == 0) { return; }
  let center = drop.xyz*vec3f(4,3.25,4)+vec3f(select(0.0,64.0,i>=n),2,0);
  for (var j = i32(lane); j < 729; j+=128) {
    let q = vec3i(round(center))+vec3i(j%9,j/9%9,j/81)-4;
    if (any(q<vec3i(0)) || any(q>vec3i(128,64,64))) { continue; }
    let d = (vec3f(q)-center)/vec3f(4,3.25,4);
    let a = 1-dot(d,d);
    if (a>0) { atomicAdd(&field[index3(q)],u32(65536*a*a*a)); }
  }
}
