import { spatialHashCell, spatialHashGridStart, spatialHashGridStep } from "../../spatial-hash-grid/spatial-hash-grid.wgsl";
import { boidsSeparation, boidsCohesion, boidsAlignment, boidsSteer, boidsAvoid, boidsGoal } from "../boids.wgsl";
struct School {
  dimensions: vec3u, radius: f32,
  goal: vec3f, dt: f32,
  obstacle: vec4f,
  maxSpeed: f32, pad0: f32, pad1: f32, pad2: f32,
}
@group(0) @binding(0) var<uniform> school: School;
@group(0) @binding(1) var<storage,read> positions: array<vec4f>;
@group(0) @binding(2) var<storage,read> velocities: array<vec4f>;
@group(0) @binding(3) var<storage,read> counts: array<u32>;
@group(0) @binding(4) var<storage,read> offsets: array<u32>;
@group(0) @binding(5) var<storage,read> indices: array<u32>;
@group(0) @binding(6) var<storage,read_write> nextP: array<vec4f>;
@group(0) @binding(7) var<storage,read_write> nextV: array<vec4f>;
@compute @workgroup_size(128)
fn cs_main(@builtin(global_invocation_id) id: vec3u, @builtin(num_workgroups) groups: vec3u) {
  let i = id.x + id.y * groups.x * 128u;
  if (i >= arrayLength(&positions)) { return; }
  let p = positions[i].xyz;
  let v = velocities[i].xyz;
  let r = school.radius;
  let d = school.dimensions;
  let start = spatialHashGridStart(spatialHashCell(p,d,r));
  var n = 0.0;
  var separation = vec3f(0);
  var centre = vec3f(0);
  var flow = vec3f(0);
  for (var b=0u; b<27u; b++) {
    let key = spatialHashGridStep(start,b,d);
    if (key >= arrayLength(&counts)) { continue; }
    let count = counts[key];
    let base = offsets[key];
    for (var k=0u; k<count; k++) {
      let j = indices[base+k];
      let q = positions[j].xyz;
      let delta = q - p;
      if (i == j || dot(delta,delta) > r*r) { continue; }
      separation += boidsSeparation(delta,r);
      centre += q;
      flow += velocities[j].xyz;
      n += 1.0;
    }
  }
  var alignment = vec3f(0);
  var cohesion = vec3f(0);
  if (n > 0.0) {
    alignment = boidsAlignment(flow/n,v);
    cohesion = boidsCohesion(centre/n,p);
  }
  let a = boidsSteer(separation,alignment,cohesion,boidsGoal(p,school.goal),boidsAvoid(p,school.obstacle,r));
  let u = v + school.dt*a;
  let velocity = u * (school.maxSpeed / max(length(u),school.maxSpeed));
  let x = p + school.dt*velocity;
  let hi = vec3f(d)*r;
  nextP[i] = vec4f(clamp(x,vec3f(0),hi),0);
  nextV[i] = vec4f(select(velocity,-velocity,(x < vec3f(0)) | (x > hi)),0);
}
