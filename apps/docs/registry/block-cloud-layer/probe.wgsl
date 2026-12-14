import { BlockCloudLayerBox, blockCloudLayerStart, blockCloudLayerSample, blockCloudLayerStep, blockCloudLayerLight } from "./block-cloud-layer.wgsl";
@group(0) @binding(0) var<storage, read> boxes: array<BlockCloudLayerBox>;
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let i=i32(p.x);
  if(p.y>=13.0){
    let ray=vec3f(.5+f32(i%64-32)/512.0,f32((i/64)*7%17-8)/64.0,-1);
    var result=vec4f(0);
    for(var k=0u;k<4u;k++){
      let start=blockCloudLayerSample(vec3f(0),ray,vec3f(.04,0,0),vec3f(0,.04,0),0.0,20.0,k);
      let sampleHit=blockCloudLayerStep(start,boxes[0]);
      result[k]=select(0.0,sampleHit.distance,sampleHit.hit);
    }
    return result;
  }
  if(p.y>=12.0){
    var tie=blockCloudLayerStart(vec3f(0),vec3f(1,0,-1),0.0,20.0);
    tie=blockCloudLayerStep(tie,BlockCloudLayerBox(vec3f(4,0,-5),vec3f(1),vec3f(0)));
    tie=blockCloudLayerStep(tie,BlockCloudLayerBox(vec3f(5,0,-4),vec3f(1),vec3f(0)));
    return vec4f(tie.normal,tie.distance);
  }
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
