import { brushedGrainLinear, brushedGrainCircular } from "./brushed-grain.wgsl";

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let i = floor(frag.x);
  let p = vec3f((i-32.0)/32.0,(i-32.0)/64.0,(i-15.0)/64.0);
  let f = vec3f(13,9,1);
  if (frag.y < 1.0) { return brushedGrainCircular(p,f,27u); }
  let along = select(vec2f(3,4),vec2f(0),frag.y>2.0);
  return brushedGrainLinear(p,along,f,27u);
}
