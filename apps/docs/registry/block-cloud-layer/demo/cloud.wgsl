import { BlockCloudLayerBox, blockCloudLayerSample, blockCloudLayerStep, blockCloudLayerLight } from "../block-cloud-layer.wgsl";
@group(0) @binding(0) var<storage,read> boxes: array<BlockCloudLayerBox>;
@group(0) @binding(1) var<uniform> view: vec4f;
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let q=(p.xy-view.xy*.5)*vec2f(1,-1)/view.y;
  let ray=vec3f(q.x,q.y+.36,-1.5);
  let sky=mix(vec3f(.97,.65,.45),vec3f(.22,.22,.53),1.0-p.y/view.y);
  let dx=dpdx(ray); let dy=dpdy(ray);
  var sum=vec3f(0);
  for(var k=0u;k<4u;k++){
    var s=blockCloudLayerSample(vec3f(0),ray,dx,dy,view.z,100.0,k);
    for (var i=0u;i<arrayLength(&boxes);i++) {s=blockCloudLayerStep(s,boxes[i]);}
    let color=blockCloudLayerLight(s.normal,normalize(vec3f(-.8,.15,.55)),vec3f(.38,.3,.53),vec3f(1.24,.95,.69));
    sum+=select(sky,mix(color,sky,s.distance*.014),s.hit);
  }
  return vec4f(sum*.25,1);
}
