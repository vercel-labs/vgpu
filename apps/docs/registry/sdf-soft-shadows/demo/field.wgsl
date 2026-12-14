import { SdfSoftShadowsOptions, sdfSoftShadowsStart, sdfSoftShadowsStep, sdfSoftShadowsVisibility } from "../sdf-soft-shadows.wgsl";
import { sdfOperatorsTorus, sdfOperatorsCapsule } from "../../sdf-operators/sdf-operators.wgsl";
struct Image { size: vec2f, time: f32, pad: f32 }
@group(0) @binding(0) var<uniform> image: Image;

// A suspended mobile: height changes the softness while the wire stays sharp near the floor.
fn mobile(p: vec3f) -> f32 {
  let ring = sdfOperatorsTorus(p-vec3f(0,0.9,0),0.71,0.077);
  let inner = sdfOperatorsTorus(p-vec3f(-0.11,0.43,0.1),0.36,0.052);
  let rod = sdfOperatorsCapsule(p,vec3f(-1.26,0.08,0.62),vec3f(1.1,1.5,-0.61),0.045);
  let bead = length(p-vec3f(-0.5,0.53,0.25))-0.17;
  return min(min(ring,inner),min(rod,bead));
}
@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let uv = (frag.xy - image.size*0.5) / min(image.size.y, image.size.x*0.68);
  let start = vec3f(uv.x*2.2-0.23,0,uv.y*2.2);
  let sun = normalize(vec3f(0.32+0.24*sin(image.time*0.43),1,0.11));
  // Resolve the thin rod crossing both rings. Scaling distance and disc slope
  // together shortens the stride without changing signed angular clearance.
  let stride = 0.125;
  let options = SdfSoftShadowsOptions(0.005, 2.4, 0.084 * stride, 0.002, 512u);
  var s = sdfSoftShadowsStart(options);
  while (!s.done) {
    s = sdfSoftShadowsStep(s, options, stride * mobile(start + s.t * sun));
  }
  let v = sdfSoftShadowsVisibility(s);
  return vec4f(mix(vec3f(0.018,0.023,0.058),vec3f(1,0.77,0.48),v),1);
}
