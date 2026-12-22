import { sphereTracingStart, sphereTracingStep, SphereTracingOptions } from "../sphere-tracing.wgsl";
import { sdfOperatorsRoundedBox, sdfOperatorsTorus, sdfOperatorsSmoothSubtract, sdfOperatorsSmoothUnion } from "../../sdf-operators/sdf-operators.wgsl";
import { orbitEye } from "../../page-support/orbit.wgsl";
struct Image { size: vec2f, time: f32, pad: f32, orbit: vec3f }
@group(0) @binding(0) var<uniform> image: Image;

fn field(p: vec3f) -> f32 {
  let body = sdfOperatorsRoundedBox(p,vec3f(0.85),0.23);
  let hole = min(length(p.xz),min(length(p.yz),length(p.xy))) - 0.52;
  let cage = sdfOperatorsSmoothSubtract(body,hole,0.17);
  let ring = sdfOperatorsTorus(p,1.45,0.08);
  return sdfOperatorsSmoothUnion(cage,ring,0.14);
}
@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let uv = (frag.xy - image.size*0.5) / min(image.size.y, image.size.x*0.65);
  let angle = 0.57 + image.time * 0.16;
  let authored = 3.6*vec3f(cos(angle),0,sin(angle)) + vec3f(0,2.2,0);
  let eye = orbitEye(authored, vec3f(0), image.orbit);
  let right = normalize(vec3f(eye.z,0,-eye.x));
  // Zoom moves the eye along its ray: keep the authored lens and shift near/far by the same amount.
  let ray = normalize(-length(authored)*normalize(eye)+3.25*(right*uv.x-cross(normalize(eye),right)*uv.y));
  let pushed = length(eye)-length(authored);
  let opt = SphereTracingOptions(2.5+pushed,6.0+pushed,0.0001,0.35/image.size.y,1.2,96u);
  var state = sphereTracingStart(opt);
  while (!state.done) { state = sphereTracingStep(state,opt,field(eye+state.t*ray)); }
  let heat = saturate(f32(state.steps)/30.0);
  let cold = mix(vec3f(0.009,0.005,0.045),vec3f(0.33,0.04,0.48),smoothstep(0.0,0.38,heat));
  let warm = mix(cold,vec3f(1,0.22,0.05),smoothstep(0.3,0.65,heat));
  let color = mix(warm,vec3f(1,0.94,0.52),smoothstep(0.6,1.0,heat));
  return vec4f(color*select(0.09,1.0,state.hit),1);
}
