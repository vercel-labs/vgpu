import { msdfCoverage } from "../msdf-text.wgsl";
struct Study { size: vec2f, time:f32, span:f32, bounds:vec4f, uv:vec4f }
@group(0) @binding(0) var<uniform> study: Study;
@group(0) @binding(1) var atlas: texture_2d<f32>;
@group(0) @binding(2) var linearSampler: sampler;
@fragment fn fs_main(@builtin(position) pixel:vec4f) -> @location(0) vec4f {
  let left = pixel.x < study.size.x*.5;
  let scale = min(study.size.y,study.size.x*.5625)*(1.0+.42*(1.-cos(study.time*.7)));
  let origin = study.size*vec2f(select(.75,.25,left),.5);
  let em = (pixel.xy-origin)/scale+vec2f(.359,-.355);
  let p = (em-study.bounds.xy)/study.bounds.zw;
  let s = textureSampleLevel(atlas,linearSampler,mix(study.uv.xy,study.uv.zw,saturate(p)),0.);
  let ink = msdfCoverage(select(s.rgb,s.aaa,left),scale*study.span);
  let paper = vec3f(.97,.86,.64);
  let red = vec3f(.78,.025,.008);
  return vec4f(mix(red,paper,select(ink,1.-ink,left)),1);
}
