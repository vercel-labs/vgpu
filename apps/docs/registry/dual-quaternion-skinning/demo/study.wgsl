import { DualQuaternion, dualQuaternionBlend, dualQuaternionTransform } from "../dual-quaternion-skinning.wgsl";
struct Study { size: vec2f, time: f32, _pad: f32 }
@group(0) @binding(0) var<uniform> study: Study;

// Each height is a circular ring. Project it analytically and recover the material azimuth
// from the transformed X axis. Its length is the radius after linear blending.
@fragment fn fs_main(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
  let uv = (pixel.xy - study.size*.5) / min(study.size.y, study.size.x*.5625);
  let p = vec2f(abs(uv.x)-.39,uv.y);
  let t = saturate(.5-p.y/.76);
  let halfAngle = radians(75.)*cos(study.time*.82);
  let a = DualQuaternion(vec4f(0,0,0,1),vec4f(0));
  let b = DualQuaternion(vec4f(0,0,sin(halfAngle),cos(halfAngle)),vec4f(0));
  let q = dualQuaternionBlend(array(a,b,a,a),vec4f(1.-t,t,0,0));
  let axis = vec3f(1,0,0);
  let linear = mix(axis,dualQuaternionTransform(b,axis),t);
  let x = select(linear,dualQuaternionTransform(q,axis),uv.x>0.);
  let radius = .235*length(x);
  let theta = asin(clamp(p.x/radius,-1.,1.));
  let phase = (theta-atan2(x.y,x.x))*24.;
  let seam = smoothstep(.65,1.,cos(phase));
  let n = theta+.105*sin(phase);
  let base = mix(vec3f(.83,.065,.014),vec3f(.96,.44,.13),.5+.5*cos(phase/3.));
  let silk = base*(.08+.88*max(0.,cos(n+.65)))*(1.-.6*seam)+.42*pow(max(0.,cos(n+.4)),48.);
  let bg = vec3f(.024,.018,.03)*(.47+max(0.,1.-length(uv)));
  let edge = max(abs(p.x)-radius,abs(p.y)-.38);
  return vec4f(mix(bg,silk,1.-smoothstep(-.001,.001,edge)),1);
}
