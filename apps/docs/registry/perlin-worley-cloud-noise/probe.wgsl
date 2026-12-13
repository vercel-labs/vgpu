import { perlinWorley3, perlinWorleyDetail, perlinWorleyGradient, perlinWorleyBand, perlinWorleyErode, perlinWorleyDilate } from "./cloud.wgsl";
@group(0) @binding(0) var<storage, read_write> errors: array<vec4f>;
@compute @workgroup_size(64)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  let w = vec3f(vec3u(i+1u,(i*7u+3u)%64u,(i*13u+5u)%64u))/64.0;
  let d = f32(i*19u%64u)/64.0;
  errors[2u*i] = vec4f(perlinWorleyErode(d,w),perlinWorleyDilate(d,w),perlinWorleyGradient(w,6),perlinWorleyBand(w,12));
  var worst = vec4f(0);
  for (var axis=0; axis<3; axis++) {
    var left = w;
    var right = w;
    left[axis] = 1.0 - 1.0/1048576.0;
    right[axis] = 1.0/1048576.0;
    let a = abs(perlinWorley3(left)-perlinWorley3(right));
    let b = abs(perlinWorleyDetail(left)-perlinWorleyDetail(right));
    worst = max(worst,max(a,vec4f(b,0)));
  }
  errors[2u*i+1u] = worst;
}
