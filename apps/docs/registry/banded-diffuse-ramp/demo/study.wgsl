import { BandedDiffuseBands, bandedDiffuse, bandedDiffuseSoftness } from "../banded-diffuse-ramp.wgsl";
struct View { size: vec2f, time: f32 }
@group(0) @binding(0) var<uniform> view: View;

@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let uv = (p.xy - .5 * view.size) / min(view.size.x / 3., view.size.y);
  let k = clamp(round(uv.x), -1., 1.);
  let q = (uv - vec2f(k,0)) / .456;
  let n = vec3f(q, sqrt(saturate(1. - dot(q,q))));
  let x = dot(n,normalize(vec3f(-.68+.35*sin(view.time),-.68,.49)));
  let levels = select(vec4f(0,.52,1,1),vec4f(0,.33,.66,1),k>0.);
  let bands = BandedDiffuseBands(vec3f(.16,.54,.84),select(levels,vec4f(0,1,1,1),k<0.));
  let light = bandedDiffuse(x,bands,bandedDiffuseSoftness(x));
  let pigment = mix(vec3f(.13,.014,.082),vec3f(1.,.46,.18),light);
  let alpha = saturate(.5+(1.-length(q))*.456*min(view.size.x/3.,view.size.y));
  return vec4f(mix(vec3f(.018,.009,.044),pigment,alpha),1);
}
