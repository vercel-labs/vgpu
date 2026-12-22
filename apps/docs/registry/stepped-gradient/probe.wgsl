import { steppedGradientRamp, steppedGradientBox, steppedGradientFiltered, steppedGradientBoxFiltered } from "./stepped-gradient.wgsl";
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let q = vec2f(floor(p.x),f32(u32(p.y)%255u));
  let levels = u32(q.y)+2u;
  if(p.y>=255.0){
    let span=array<f32,4>(0.0,1.0/128.0,.0625,2.0)[u32(q.x)%4u];
    let t=(q.x-16.0)/128.0;
    let b=steppedGradientBoxFiltered(q-vec2f(80,127),vec2f(20,60),select(32.0,0.0,u32(q.y)%3u==0u),2.5,levels);
    return vec4f(steppedGradientFiltered(t,span,levels),b,steppedGradientFiltered(.5,1.0/1024.0,2u),steppedGradientFiltered(t,3.0,levels));
  }
  let c = steppedGradientRamp(vec3f(-.5,.25,3),vec3f(2,1,.5),(q.x-16.0)/128.0,levels);
  let mask = steppedGradientBox(q-vec2f(80,127),vec2f(20,60),select(32.0,0.0,u32(q.y)%3u==0u),levels);
  return vec4f(c,mask);
}
