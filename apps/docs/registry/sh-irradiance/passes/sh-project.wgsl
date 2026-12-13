// The projection pass of `sh-irradiance`: one workgroup of 128 threads (the largest x size the CI
// device grants; 256 is the core default, compatibility devices give 128) reads every texel of an
// equirectangular environment (mip 0, any size), weights it by its solid angle and the nine basis
// values at its centre, and writes the sums L_lm to `result` (rgb in xyz, w = 0). Each thread sums a
// strided share of the texels, then the workgroup adds the 128 partial sums one coefficient at a time.
import { ShL2, shBasis9, shEquirectDirection, shEquirectTexelSolidAngle } from "../sh-irradiance.wgsl";

@group(0) @binding(0) var environment: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> result: ShL2;

const SH_PROJECT_THREADS: u32 = 128u;

var<workgroup> partial: array<vec4f, 128>;

@compute @workgroup_size(128)
fn cs_main(@builtin(local_invocation_index) thread: u32) {
  let size = textureDimensions(environment, 0);
  let count = size.x * size.y;
  var sums: array<vec3f, 9>;
  for (var i = 0u; i < 9u; i++) {
    sums[i] = vec3f(0.0);
  }
  for (var index = thread; index < count; index += SH_PROJECT_THREADS) {
    let texel = vec2u(index % size.x, index / size.x);
    let uv = (vec2f(texel) + 0.5) / vec2f(size);
    let radiance = textureLoad(environment, texel, 0).rgb * shEquirectTexelSolidAngle(texel.y, size);
    let y = shBasis9(shEquirectDirection(uv));
    for (var i = 0u; i < 9u; i++) {
      sums[i] += radiance * y[i];
    }
  }
  for (var i = 0u; i < 9u; i++) {
    partial[thread] = vec4f(sums[i], 0.0);
    workgroupBarrier();
    for (var stride = SH_PROJECT_THREADS / 2u; stride > 0u; stride /= 2u) {
      if (thread < stride) {
        partial[thread] += partial[thread + stride];
      }
      workgroupBarrier();
    }
    if (thread == 0u) {
      result.coefficients[i] = vec4f(partial[0].xyz, 0.0);
    }
    workgroupBarrier();
  }
}
