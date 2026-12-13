import { msdfCoverage } from "../../msdf-text/msdf-text.wgsl";
import { loopBlinnCoverage } from "../../loop-blinn-curves/loop-blinn-curves.wgsl";
struct Varying { @builtin(position) clip:vec4f, @location(0) field:vec4f }
@group(0) @binding(0) var atlas:texture_2d<f32>;
@group(0) @binding(1) var linearSampler:sampler;
@vertex fn vs_main(@location(0) xy:vec2f, @location(1) field:vec4f)->Varying {
  return Varying(vec4f((xy-.5)*vec2f(2,-2),0,1),field);
}
@fragment fn fs_main(v:Varying)->@location(0) vec4f {
  let s = textureSampleLevel(atlas,linearSampler,v.field.xy,0.);
  let glyph = msdfCoverage(s.rgb,v.field.z);
  let curve = loopBlinnCoverage(v.field.xyz,round(v.field.w));
  let isGlyph = v.field.w>5.;
  return vec4f(select(vec3f(1.,.55,.21),vec3f(1.,.887,.693),isGlyph),select(curve,glyph,isGlyph));
}
