import { steppedGradientFiltered, steppedGradientBoxFiltered } from "../stepped-gradient.wgsl";
@group(0) @binding(0) var<uniform> view: vec4f;
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let q = (p.xy-view.xy*0.5)/view.y;
  let tint = mix(vec3f(.14,.11,.34),vec3f(1,.43,.34),steppedGradientFiltered(q.y+.5,1.0/view.y,8u));
  let flare = steppedGradientBoxFiltered(q-vec2f(.18*sin(view.z*.65),0),vec2f(.115),.36,1.0/view.y,6u);
  return vec4f(mix(tint,vec3f(1,.94,.65),flare*flare),1);
}
