import { interiorMappingHit, interiorMappingLayer } from "./interior-mapping.wgsl";
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let i=u32(p.x);
  let entry=vec2f(f32(i%9u),f32((i/9u)%9u))/8.0;
  let slope=(vec2f(f32(i%17u),f32((i/17u)%17u))-8.0)/4.0;
  let depth=array<f32,3>(0.5,1.0,2.0)[i%3u];
  let h=interiorMappingHit(entry,slope,depth);
  let layer=interiorMappingLayer(entry,slope,h,depth*0.5);
  if (p.y<1.0) { return vec4f(h.position,f32(h.face)); }
  if (p.y<2.0) { return vec4f(h.uv,layer.uv); }
  return vec4f(select(0.0,1.0,layer.visible));
}
