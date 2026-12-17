import { spacing } from "../breakfast.wgsl";
@group(0) @binding(0) var<storage,read> positions: array<vec4f>;
@group(0) @binding(1) var<storage,read_write> field: array<atomic<u32>>;
@group(0) @binding(2) var<storage,read> velocities: array<vec4f>;
@compute @workgroup_size(128)
fn cs_main(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) lane: u32) {
  let particle = positions[group.x];
  if (particle.w == 0) { return; }
  let p = particle.xyz;
  let center = vec3i(round(p/spacing()));
  // Constant volume flux: cross-section scales inversely with fall speed.
  // Use the simulated velocity, not height or the current pointer position.
  let fall = max(0.0,-velocities[group.x].y);
  let stretch = clamp(fall/10.0,1.0,2.6);
  let top = (1-smoothstep(0.5,1.3,abs(p.y-6.4)))*(1-smoothstep(7,9,length(p.xz-vec2f(14))));
  let plate = 1-smoothstep(0.29,0.56,p.y);
  let flat = max(plate,top);
  // Broader, vertically overlapping support on the wall keeps a thin sheet
  // connected between particles caught on successive pancake rims.
  let side = (1-smoothstep(5.5,7,p.y))*(1-plate);
  let width = mix(mix(1.48*inverseSqrt(stretch),1.46,side),1.82,flat);
  let height = mix(mix(1.55+0.34*(stretch-1),2.7,side),0.86,flat);
  let radii = vec3f(width,height,width);
  let weight = mix(mix(0.76,0.35,smoothstep(1.2,2.2,stretch)),mix(0.76,0.27,flat),max(side,flat));
  let span = i32(ceil(width/spacing().x));
  let rise = i32(ceil(height/spacing().y));
  let row = 2*span+1;
  let slice = row*(2*rise+1);
  for (var k = i32(lane); k < slice*row; k += 128) {
    let q = center+vec3i(k%row,(k%slice)/row,k/slice)-vec3i(span,rise,span);
    let d = (vec3f(q)*spacing()-p)/radii;
    let f = 1-dot(d,d);
    if (f > 0 && all(q>=vec3i(0)) && all(q<vec3i(97,57,97))) {
      atomicAdd(&field[q.x+97*(q.y+57*q.z)],u32(65536*weight*f*f*f));
    }
  }
}
