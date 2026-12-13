import { msdfMedian, msdfCoverage } from "./msdf-text.wgsl";
struct Params { bounds:vec4f, uv:vec4f, span:f32 }
@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var atlas: texture_2d<f32>;
@group(0) @binding(2) var linearSampler: sampler;
@fragment fn fs_main(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
  let p = (pixel.xy-params.bounds.xy)/params.bounds.zw;
  let s = textureSampleLevel(atlas,linearSampler,mix(params.uv.xy,params.uv.zw,saturate(p)),0.);
  let a = msdfCoverage(s.rgb,params.span);
  return vec4f(select(0.,a,all(p>=vec2f(0)) && all(p<=vec2f(1))),msdfMedian(s.rgb),msdfCoverage(vec3f(.8,.2,.6),4.),msdfCoverage(vec3f(.5,.1,.25),2.));
}
