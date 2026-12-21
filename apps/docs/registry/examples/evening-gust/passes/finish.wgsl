import { brushedGrainLinear } from "../../../brushed-grain/brushed-grain.wgsl";
import { filmicToneCurvesPbrNeutral } from "../../../filmic-tone-curves/filmic-tone-curves.wgsl";
@group(0) @binding(2) var<uniform> exposure:f32;
@group(0) @binding(0) var picture:texture_2d<f32>;
@group(0) @binding(1) var original:texture_2d<f32>;
@fragment fn fs_main(@builtin(position) p:vec4f) -> @location(0) vec4f {
  let uv = p.xy/vec2f(textureDimensions(picture));
  let grain = brushedGrainLinear(vec3f(p.xy,0),vec2f(1,.21),vec3f(.61,.4,.17),51u).w;
  // Roll off the outer frame without changing exposure in the central opening.
  let r2 = dot(uv-.5,uv-.5);
  let vignette = (1.-.67*r2)*(1.-.60*smoothstep(.19,.51,r2));
  // Localise the stronger bloom to the lamps without softening the grass.
  let base = textureLoad(original,vec2i(p.xy),0);
  let bloom = textureLoad(picture,vec2i(p.xy),0).rgb;
  let color = filmicToneCurvesPbrNeutral(mix(base.rgb,bloom,mix(.14,.84,base.a))*vignette*exposure);
  return vec4f(pow(max(color,vec3f(0)),vec3f(.4545))+.012*grain,1);
}
