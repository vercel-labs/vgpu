import { Step, smokeBirth } from "../smoke.wgsl";
import { curlNoise3 } from "../../../curl-noise/curl-noise.wgsl";
import { pcgHash, pcgHashToUnit } from "../../../pcg-hash/pcg-hash.wgsl";

@group(0) @binding(0) var<uniform> stepInfo: Step;
@group(0) @binding(1) var<storage, read> particles: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> moved: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> flags: array<u32>;

// Six seconds from left to right. Follow a rising draft plus the local curl.
fn advance(p: vec4f, dt: f32, t: f32) -> vec4f {
  let v = curlNoise3(p.xyz * 0.94 + vec3f(3.7, 9.2, 4.1), t * 0.29, 7u);
  let wind = vec3f(0.9, 0.16 + 0.35 * cos(p.x * 2.1), 0.0);
  return p + dt * vec4f(wind + stepInfo.turbulence * v * 0.49, 1.0);
}

@compute @workgroup_size(128)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  var p = particles[i];
  if (stepInfo.generation == 0u) {
    // Spread ages on reset, integrating the same field from each particle's birth.
    let age = 6.0 * pcgHashToUnit(pcgHash(i));
    p = smokeBirth(i, 0u, 0.0);
    for (var k = 0; k < 20; k++) {
      p = advance(p, age / 20.0, p.w - age);
    }
  }
  p = advance(p, stepInfo.dt, stepInfo.time);
  moved[i] = p;
  flags[i] = select(0u, 1u, p.w < 6.0);
}
