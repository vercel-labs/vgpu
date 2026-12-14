import { interiorMappingHit, interiorMappingLayer, interiorMappingSlope, interiorMappingSample } from "./interior-mapping.wgsl";
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let i=u32(p.x);
  let entry=vec2f(f32(i%9u),f32((i/9u)%9u))/8.0;
  let slope=(vec2f(f32(i%17u),f32((i/17u)%17u))-8.0)/4.0;
  let depth=array<f32,3>(0.5,1.0,2.0)[(i/2601u)%3u];
  let h=interiorMappingHit(entry,slope,depth);
  let layer=interiorMappingLayer(entry,slope,h,depth*0.5);
  if (p.y<1.0) { return vec4f(h.position,f32(h.face)); }
  if (p.y<2.0) { return vec4f(h.uv,layer.uv); }
  if(p.y>=3.0){
    let v=interiorMappingSlope(vec3f(2,-1,f32(i%7u)-3.0),vec3f(0,0,1),vec3f(0,1,0),vec3f(-1,0,0),vec2f(2,4));
    return vec4f(v,interiorMappingSample(vec2f(1,.5),vec2f(.5,.125),vec2f(.25,.5),i%4u));
  }
  return vec4f(select(0.0,1.0,layer.visible));
}
