import { steppedGradientRamp, steppedGradientBox } from "./stepped-gradient.wgsl";
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let q = floor(p.xy);
  let levels = u32(q.y)+2u;
  let c = steppedGradientRamp(vec3f(-.5,.25,3),vec3f(2,1,.5),(q.x-16.0)/128.0,levels);
  let mask = steppedGradientBox(q-vec2f(80,127),vec2f(20,60),select(32.0,0.0,u32(q.y)%3u==0u),levels);
  return vec4f(c,mask);
}
