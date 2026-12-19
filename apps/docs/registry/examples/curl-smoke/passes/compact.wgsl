import { Step, smokeBirth } from "../smoke.wgsl";

@group(0) @binding(0) var<uniform> stepInfo: Step;
@group(0) @binding(1) var<storage, read> moved: array<vec4f>;
@group(0) @binding(2) var<storage, read> flags: array<u32>;
@group(0) @binding(3) var<storage, read> ranks: array<u32>;
@group(0) @binding(4) var<storage, read> total: array<u32>;
@group(0) @binding(5) var<storage, read_write> particles: array<vec4f>;

@compute @workgroup_size(128)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (flags[i] != 0u) {
    particles[ranks[i]] = moved[i];
  } else {
    // i - rank is the number of deaths before i. Refill the tail without a CPU read.
    particles[total[0] + i - ranks[i]] = smokeBirth(i, stepInfo.generation, moved[i].w - 6.0);
  }
}
