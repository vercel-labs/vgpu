import { orbitEye, orbitRay } from "../../page-support/orbit.wgsl";
import { BlockCloudLayerBox, blockCloudLayerSample, blockCloudLayerStep, blockCloudLayerLight } from "../block-cloud-layer.wgsl";
@group(0) @binding(0) var<storage,read> boxes: array<BlockCloudLayerBox>;
@group(0) @binding(1) var<uniform> view: vec4f;
// The page's orbit (yaw, pitch, zoom) around the clusters; (0, 0, 1) is the card's view.
@group(0) @binding(2) var<uniform> orbit: vec3f;
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let q=(p.xy-view.xy*.5)*vec2f(1,-1)/view.y;
  // The card's camera stands at the origin; the page orbits it around the point 23 units up its centre ray.
  let pivot=vec3f(0,5.37,-22.37);
  let eye=orbitEye(vec3f(0),pivot,orbit);
  let ray=orbitRay(vec3f(q.x,q.y+.36,-1.5),vec3f(0),pivot,orbit);
  // The gradient follows the view's tilt, so it stays on the sky as the eye climbs. It ignores the yaw:
  // the sky is the same all round, and at rest this is the card's plain vertical gradient.
  let level=orbitRay(vec3f(q.x,q.y+.36,-1.5),vec3f(0),pivot,vec3f(0,orbit.yz));
  let rise=level.y/-level.z*1.5-.36;
  let sky=mix(vec3f(.97,.65,.45),vec3f(.22,.22,.53),saturate(rise+.5));
  let dx=dpdx(ray); let dy=dpdy(ray);
  var sum=vec3f(0);
  for(var k=0u;k<4u;k++){
    var s=blockCloudLayerSample(eye,ray,dx,dy,view.z,100.0,k);
    for (var i=0u;i<arrayLength(&boxes);i++) {s=blockCloudLayerStep(s,boxes[i]);}
    let color=blockCloudLayerLight(s.normal,normalize(vec3f(-.8,.15,.55)),vec3f(.38,.3,.53),vec3f(1.24,.95,.69));
    sum+=select(sky,mix(color,sky,s.distance*.014),s.hit);
  }
  return vec4f(sum*.25,1);
}
