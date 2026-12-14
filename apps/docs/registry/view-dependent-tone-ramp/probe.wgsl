import { BandedDiffuseBands } from "../banded-diffuse-ramp/banded-diffuse-ramp.wgsl";
import { ToneRampMap, toneRampLookup, toneRampAbstractNormal, toneRampDetailDepth, toneRampDetailOrientation, toneRampDetailHighlight } from "./view-dependent-tone-ramp.wgsl";
@fragment fn fs_main(@builtin(position) p:vec4f)->@location(0) vec4f {
  let x = floor(p.x)/128.;
  let d = toneRampDetailDepth(1.+8.*x,2.,8.);
  let cuts = vec3f(.25,.5,.75);
  let map = ToneRampMap(BandedDiffuseBands(cuts,vec4f(.2,.3,.4,.5)),BandedDiffuseBands(cuts,vec4f(1,.8,.6,.4)));
  if (p.y>3.) {
    return vec4f(toneRampAbstractNormal(vec3f(1,0,0),vec3f(-1,0,0),.5),toneRampDetailOrientation(0.,0.));
  }
  if (p.y>2.) {
    let levels = vec4f(0,1,1,1);
    let moving = ToneRampMap(BandedDiffuseBands(vec3f(.25,.8,.9),levels),BandedDiffuseBands(vec3f(.75,.8,.9),levels));
    let w = 1./64.;
    return vec4f(toneRampLookup(x,0.,moving,w),toneRampLookup(x,.5,moving,w),toneRampLookup(x,1.,moving,w),1.);
  }
  if (p.y>1.) {return vec4f(toneRampAbstractNormal(vec3f(1,0,0),vec3f(0,0,1),x),1);}
  return vec4f(d,toneRampDetailOrientation(2.*x-1.,2.),toneRampDetailHighlight(1.-2.*x,3.),toneRampLookup(x,d,map,0.));
}
