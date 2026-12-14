import { BandedDiffuseBands, bandedDiffuseSoftness } from "../../banded-diffuse-ramp/banded-diffuse-ramp.wgsl";
import { ToneRampMap, toneRampLookup, toneRampDetailOrientation } from "../view-dependent-tone-ramp.wgsl";
struct View { size: vec2f, time: f32 }
@group(0) @binding(0) var<uniform> view: View;

@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let scale = min(view.size.x*.55,view.size.y);
  let q = (p.xy-.5*view.size)/scale;
  let radial = length(q);
  let axis = vec2f(radial-.31,q.y*.37+.04*sin(view.time));
  let z = sqrt(saturate(1.-dot(axis,axis)/.034));
  let d = toneRampDetailOrientation(z,.42);
  let x = saturate(.33-.54*axis.x/.184-.44*axis.y/.184);
  let map = ToneRampMap(BandedDiffuseBands(vec3f(.1,.4,.65),vec4f(1.,.96,.86,.79)),
                        BandedDiffuseBands(vec3f(.25,.5,.75),vec4f(.01,.12,.34,.66)));
  let tone = toneRampLookup(x,d,map,bandedDiffuseSoftness(x)+.15*bandedDiffuseSoftness(d));
  let colour = mix(vec3f(.02,.016,.105),vec3f(.23,1.,.96),tone);
  let mask = saturate(.5+(.18439-length(axis))*scale);
  return vec4f(mix(vec3f(.006,.004,.025),colour,mask),1);
}
