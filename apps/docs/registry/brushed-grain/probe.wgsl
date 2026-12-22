import { ggxAlphaFromRoughness, ggxSpecular } from "../ggx-microfacet-brdf/ggx-microfacet-brdf.wgsl";
import { brushedGrainFrequency, brushedGrainLinear, brushedGrainCircular } from "./brushed-grain.wgsl";

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let i = floor(frag.x);
  let p = vec3f((i-32.0)/32.0,(i-32.0)/64.0,(i-15.0)/64.0);
  if (frag.y > 5.0) {
    let grain = brushedGrainLinear(p, vec2f(1,0), brushedGrainFrequency(2.0), 27u);
    let normal = normalize(vec3f(0,0,1) + 0.004 * grain.xyz);
    let roughness = clamp(0.3 + 0.04 * grain.w, 0.05, 1.0);
    let steel = vec3f(0.55,0.53,0.49);
    let l = normalize(vec3f(0.2,0.3,1));
    let specular = ggxSpecular(normal, vec3f(0,0,1), l, ggxAlphaFromRoughness(roughness), steel);
    return vec4f(specular * saturate(dot(normal, l)),roughness);
  }
  if (frag.y > 3.0) {
    let scale = select(1.0,1000.0,frag.y>4.0);
    return brushedGrainCircular(p*scale/32.0,brushedGrainFrequency(2.0*scale),27u);
  }
  let f = vec3f(13,9,1);
  if (frag.y < 1.0) { return brushedGrainCircular(p,f,27u); }
  let along = select(vec2f(3,4),vec2f(0),frag.y>2.0);
  return brushedGrainLinear(p,along,f,27u);
}
