import { coil, spillAngle } from "../breakfast.wgsl";
struct Rope { x:f32, landing:f32, turns:f32, angle:f32, activeCount:u32 }
@group(0) @binding(0) var<uniform> rope: Rope;
@group(0) @binding(1) var<storage,read> positions: array<vec4f>;
@group(0) @binding(2) var<storage,read_write> field: array<atomic<u32>>;
@compute @workgroup_size(128)
fn cs_main(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) lane: u32) {
  let count = arrayLength(&positions);
  var p: vec3f;
  var weight = 0.62;
  var width = 1.0;
  var vertical = 1.0;
  var span = 9u;
  if (group.x < count) {
    if (positions[group.x].w == 0) { return; }
    p = positions[group.x].xyz;
    // Pool samples overlap in a broad footprint along the hot surface. Keep
    // the vertical support short so the meniscus does not swell into foam.
    if (p.y >= 5.96) {
      p.y = mix(6.42-0.045*(p.z-12),p.y,0.24);
      span = 17u;
      width = mix(1.94,1.06,smoothstep(7.65,9.1,length(p.xz-vec2f(12))));
      vertical = 0.97;
      weight = 0.19*1.94/width;
    } else if (p.y <= 0.55) {
      // A landing drop wets the plate instead of forming a second rope.
      let angle = atan2(p.x-12,p.z-12);
      let channel = spillAngle(angle,true);
      let foot = vec2f(12)+vec2f(sin(channel),cos(channel))*9.87;
      let pool = mix(foot,p.xz,0.33);
      p = vec3f(pool.x,0.24,pool.y);
      span = 15u;
      width = 1.72;
      vertical = 0.36;
      weight = 0.32;
    } else {
      width = mix(0.66,0.84,smoothstep(0.5,1.6,p.y));
      weight = 0.85;
    }
  } else {
    if (group.x-count >= rope.activeCount) { return; }
    let t = f32(group.x-count)/48;
    // The top of the rope follows the spout before the oldest loops move.
    let x = mix(rope.landing,rope.x,smoothstep(0.0,4.0,t));
    let turns = max(0.1,rope.turns-0.85*abs(rope.x-rope.landing));
    let u = min(t,turns);
    let w = smoothstep(turns-0.36,turns+0.18,t);
    let turn = coil(x,rope.angle,u);
    let stem = vec3f(x,7.06+0.77*turns+max(t-turns,0.0)*3.1,2.9);
    p = mix(turn,stem,w)+vec3f(12,0,12);
    width = mix(0.61,0.56,smoothstep(0.0,3.8,t))+0.22*smoothstep(4.0,5.35,t);
    vertical = width;
    weight = mix(0.99,0.27,smoothstep(0.0,turns+0.25,t));
  }
  let center = 4*p;
  for (var k = lane; k < span*span*9; k += 128) {
    let q = vec3i(round(center))+vec3i(i32(k%span),i32(k/span%9),i32(k/(9*span)))-vec3i(i32(span/2),4,i32(span/2));
    let d = (vec3f(q)-center)*0.25/vec3f(width,vertical,width);
    let f = 1-dot(d,d);
    if (f > 0 && all(q>=vec3i(0)) && all(q<vec3i(97,57,97))) {
      // Fixed-point sums avoid order-dependent rounding. The next pass converts to float.
      atomicAdd(&field[q.x+97*(q.y+57*q.z)],u32(65536*weight*f*f*f));
    }
  }
}
