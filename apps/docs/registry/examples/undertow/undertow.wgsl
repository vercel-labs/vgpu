import { DualQuaternion, dualQuaternionBlend, dualQuaternionTransform, dualQuaternionNormal } from "../../dual-quaternion-skinning/dual-quaternion-skinning.wgsl";
export struct Tide { size:vec2f, time:f32, linear:f32, cel:f32 }
export struct Rig { joints:array<DualQuaternion,42> }
export struct SurfacePoint { p:vec3f, n:vec3f }
export fn reefSkin(tide:Tide, rig:Rig, position:vec4f, normal:vec4f, ids:vec4f, weights:vec4f) -> SurfacePoint {
  if(position.w>=8.) { return SurfacePoint(position.xyz,normal.xyz); }
  let j = vec4u(ids);
  let joints = array(rig.joints[j.x],rig.joints[j.y],rig.joints[j.z],rig.joints[j.w]);
  var p = vec3f(0); var n = vec3f(0);
  if (tide.linear>.5) {
    for(var k=0u;k<4u;k++) {
      p += weights[k]*dualQuaternionTransform(joints[k],position.xyz);
      n += weights[k]*dualQuaternionNormal(joints[k],normal.xyz);
    }
  } else {
    let q = dualQuaternionBlend(joints,weights);
    p = dualQuaternionTransform(q,position.xyz);
    n = dualQuaternionNormal(q,normal.xyz);
  }
  return SurfacePoint(p+vec3f(0,.16+.08*sin(tide.time*1.04719755),0),n);
}
export fn reefSun() -> vec3f {return normalize(vec3f(-.58,1.,.32));}
export fn reefLight(p:vec3f)->vec3f {
  let key = reefSun();
  let right = normalize(cross(vec3f(0,1,0),key));
  let up = cross(key,right);
  let d=p-vec3f(0,1,0);
  return vec3f(.5+dot(d,right)/8.,.5-dot(d,up)/8.,6.-dot(d,key));
}
