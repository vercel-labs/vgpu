import { ToneRampMap, toneRampLookup, toneRampAbstractNormal, toneRampDetailDepth, toneRampDetailOrientation, toneRampDetailHighlight } from "./view-dependent-tone-ramp.wgsl";
@fragment fn fs_main(@builtin(position) p:vec4f)->@location(0) vec4f {
  let x = floor(p.x)/128.;
  let d = toneRampDetailDepth(1.+8.*x,2.,8.);
  let map = ToneRampMap(vec4f(.2,.3,.4,.5),vec4f(1,.8,.6,.4));
  if (p.y>1.) {return vec4f(toneRampAbstractNormal(vec3f(1,0,0),vec3f(0,0,1),x),1);}
  return vec4f(d,toneRampDetailOrientation(2.*x-1.,2.),toneRampDetailHighlight(1.-2.*x,3.),toneRampLookup(x,d,map));
}
