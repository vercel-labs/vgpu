import { sdfOperatorsSphere, sdfOperatorsTorus, sdfOperatorsSmoothUnion, sdfOperatorsSmoothSubtract } from "../sdf-operators/sdf-operators.wgsl";

// A round-ended punch advances from +Z. The displaced lip relaxes into a torus.
fn drop(q: vec3f, punch: f32) -> f32 {
  let sphere = sdfOperatorsSphere(q,0.82);
  let tool = length(vec3f(q.xy,min(0.0,q.z-1.5+3.0*punch)))-0.27;
  let cut = sdfOperatorsSmoothSubtract(sphere,tool,0.28);
  let ring = sdfOperatorsTorus(q.xzy,0.62,0.31);
  return mix(cut,ring,smoothstep(0.58,1.0,punch));
}

export fn foundryMetal(p: vec3f, spacing: f32, punch: f32) -> f32 {
  let offset = vec3f(spacing,0,0);
  return sdfOperatorsSmoothUnion(drop(p-offset,punch),drop(p+offset,punch),0.38);
}
