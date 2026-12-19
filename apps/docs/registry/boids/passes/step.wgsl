import { spatialHashCell, spatialHashGridStart, spatialHashGridStep } from "../../spatial-hash-grid/spatial-hash-grid.wgsl";
import { BoidsParams, boidsSeparation, boidsCohesion, boidsAlignment, boidsSteer, boidsAvoid, boidsGoal } from "../boids.wgsl";
@group(0) @binding(0) var<uniform> school: BoidsParams;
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
      separation += boidsSeparation(delta,r,i,j);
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
  let a = boidsSteer(separation,alignment,cohesion,boidsGoal(p,school.goal),boidsAvoid(p,school.obstacle,r),school);
  let u = v + school.dt*a;
  let steered = u * (school.maxSpeed / max(length(u), school.maxSpeed));
  // The band is common to all agents. A quarter-width cap keeps the two
  // bands disjoint even when maxSpeed is large relative to the box.
  let limit = min(vec3f(school.maxSpeed), 0.25 * school.size / school.dt);
  let bounded = clamp(steered, -limit, limit);
  let band = limit * school.dt * 1.000001; // Allow for f32 rounding of the speed cap.
  let outward = ((p <= band) & (bounded < vec3f(0))) |
                ((p >= school.size - band) & (bounded > vec3f(0)));
  let velocity = select(bounded, -bounded, outward);
  nextV[i] = vec4f(velocity, 0);
  nextP[i] = vec4f(p + school.dt * velocity, 0);
}
