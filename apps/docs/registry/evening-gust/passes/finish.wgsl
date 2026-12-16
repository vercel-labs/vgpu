import { brushedGrainLinear } from "../../brushed-grain/brushed-grain.wgsl";
import { filmicToneCurvesPbrNeutral } from "../../filmic-tone-curves/filmic-tone-curves.wgsl";
@group(0) @binding(0) var picture:texture_2d<f32>;
@fragment fn fs_main(@builtin(position) p:vec4f) -> @location(0) vec4f {
  let uv = p.xy/vec2f(textureDimensions(picture));
  let grain = brushedGrainLinear(vec3f(p.xy,0),vec2f(1,.21),vec3f(.61,.4,.17),51u).w;
  let vignette = 1.-.67*dot(uv-.5,uv-.5);
  let color = filmicToneCurvesPbrNeutral(textureLoad(picture,vec2i(p.xy),0).rgb*vignette);
  return vec4f(pow(color,vec3f(.4545))+.018*grain,1);
}
