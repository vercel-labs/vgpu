// A round cloud with a coal inside it, as the medium: rgb light per metre, a extinction per metre.
import { VolumeLightingBox } from "../volume-lighting.wgsl";
import { simplexNoise3 } from "../../simplex-noise/simplex-noise.wgsl";
struct Puff { time: f32, glow: f32, pad0: f32, pad1: f32 }
@group(0) @binding(0) var<uniform> puff: Puff;
@group(0) @binding(1) var<uniform> box: VolumeLightingBox;
@group(0) @binding(2) var medium: texture_storage_3d<rgba16float, write>;
fn billow(p: vec3f) -> f32 {
  return 0.55 * abs(simplexNoise3(p * 1.7, 1u)) + 0.28 * abs(simplexNoise3(p * 3.9, 2u)) + 0.14 * abs(simplexNoise3(p * 8.5, 3u));
}
@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let n = textureDimensions(medium);
  if (any(id >= n)) { return; }
  let p = box.origin + (vec3f(id) + 0.5) / vec3f(n) * box.extent;
  let d = length(p * vec3f(0.92, 1.08, 1.0)) - 0.60 - 0.62 * billow(p + vec3f(0.05 * puff.time, 0.02 * puff.time, 0.0));
  let cloud = 1.0 - smoothstep(-0.05, 0.05, d);
  // The coal wanders, so the light it sheds through the folds moves with it.
  let coal = vec3f(0.30 * sin(0.5 * puff.time), -0.16 + 0.12 * sin(0.8 * puff.time), 0.30 * cos(0.5 * puff.time));
  let hot = exp(-pow(length(p - coal) / 0.10, 2.0));
  textureStore(medium, id, vec4f(vec3f(1.0, 0.30, 0.06) * 210.0 * puff.glow * hot, 17.0 * cloud));
}
