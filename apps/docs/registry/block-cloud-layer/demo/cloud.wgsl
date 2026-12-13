import { BlockCloudLayerBox, blockCloudLayerStart, blockCloudLayerStep, blockCloudLayerLight } from "../block-cloud-layer.wgsl";
@group(0) @binding(0) var<storage,read> boxes: array<BlockCloudLayerBox>;
@group(0) @binding(1) var<uniform> view: vec4f;
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let q=(p.xy-view.xy*.5)*vec2f(1,-1)/view.y;
  let ray=vec3f(q.x,q.y+.36,-1.5);
  var s=blockCloudLayerStart(vec3f(0),ray,view.z,100.0);
  for (var i=0u;i<arrayLength(&boxes);i++) {s=blockCloudLayerStep(s,boxes[i]);}
  let sky=mix(vec3f(.97,.65,.45),vec3f(.22,.22,.53),1.0-p.y/view.y);
  if (!s.hit) {return vec4f(sky,1);}
  let color=blockCloudLayerLight(s.normal,normalize(vec3f(-.8,.15,.55)),vec3f(.38,.3,.53),vec3f(1.24,.95,.69));
  return vec4f(mix(color,sky,s.distance*.014),1);
}
