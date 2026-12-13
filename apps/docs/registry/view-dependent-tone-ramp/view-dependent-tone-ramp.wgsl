import { bandedDiffuseRamp } from "../banded-diffuse-ramp/banded-diffuse-ramp.wgsl";

export struct ToneRampMap { low: vec4f, high: vec4f }
export fn toneRampLookup(x:f32,d:f32,map:ToneRampMap) -> f32 {
  return mix(bandedDiffuseRamp(x,map.low),bandedDiffuseRamp(x,map.high),saturate(d));
}
export fn toneRampDetailDepth(z:f32,nearZ:f32,farZ:f32) -> f32 {
  return saturate(1.-log(z/nearZ)/log(farZ/nearZ));
}
export fn toneRampDetailOrientation(nDotV:f32,r:f32) -> f32 {
  if (r==0.) {return 1.;}
  return pow(saturate(abs(nDotV)),r);
}
export fn toneRampDetailHighlight(rDotV:f32,s:f32) -> f32 {
  return pow(saturate(abs(rDotV)),s);
}
export fn toneRampAbstractNormal(n:vec3f,simple:vec3f,d:f32) -> vec3f {
  let v = mix(simple,n,saturate(d));
  if (dot(v,v)<1e-12) {return n;}
  return normalize(v);
}
