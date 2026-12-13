import { BlockCloudLayerBox, blockCloudLayerStart, blockCloudLayerStep, blockCloudLayerLight } from "./block-cloud-layer.wgsl";
@group(0) @binding(0) var<storage, read> boxes: array<BlockCloudLayerBox>;
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let i=i32(p.x);
  let face=u32(p.y)%6u;
  let axis=face%3u;
  var o=vec3f(0,0,-5);
  var d=vec3f(0);
  d[axis]=select(-1.0,1.0,face>=3u);
  o[axis]-=d[axis]*8.0;
  o[(axis+1u)%3u]+=f32(i%17-8)*.25;
  o[(axis+2u)%3u]+=f32((i/17)%13-6)*.25;
  d[(axis+1u)%3u]=f32(i%3-1)*.125;
  var s=blockCloudLayerStart(o,d,f32(i/221),select(20.0,5.0,i%5==0));
  for(var j=0u;j<arrayLength(&boxes);j++){s=blockCloudLayerStep(s,boxes[j]);}
  if (p.y<6.0) {return vec4f(s.normal,s.distance);}
  if (!s.hit) {return vec4f(0);}
  return vec4f(blockCloudLayerLight(s.normal,vec3f(0,.8,.6),vec3f(.125,.25,.5),vec3f(1,1,.75)),1);
}
