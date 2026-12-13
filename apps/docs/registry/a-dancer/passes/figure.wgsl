import { Stage, stageOrigin, stageScale } from "../a-dancer.wgsl";
import { DualQuaternion, dualQuaternionBlend, dualQuaternionTransform, dualQuaternionNormal } from "../../dual-quaternion-skinning/dual-quaternion-skinning.wgsl";
import { ggxSpecular } from "../../ggx-microfacet-brdf/ggx-microfacet-brdf.wgsl";
import { charlieSheenDistribution } from "../../charlie-sheen/charlie-sheen.wgsl";
struct Vertex { p:vec4f, n:vec4f, ids:vec4f, weights:vec4f }
struct Varying { @builtin(position) clip:vec4f, @location(0) n:vec3f, @location(1) material:f32, @location(2) height:f32 }
@group(0) @binding(0) var<uniform> stage:Stage;
struct Palette { joints: array<DualQuaternion,8> }
@group(0) @binding(1) var<uniform> palette: Palette;
fn orbit(v:vec3f)->vec3f {
  let c = cos(stage.yaw); let s = sin(stage.yaw);
  return vec3f(v.x*c-v.z*s,v.y,v.x*s+v.z*c);
}
@vertex fn vs_main(@location(0) position:vec4f, @location(1) normal:vec4f, @location(2) jointsIn:vec4f, @location(3) weights:vec4f)->Varying {
  let v = Vertex(position, normal, jointsIn, weights);
  let bones = palette.joints;
  let ids = vec4u(v.ids);
  let joints = array(bones[ids.x],bones[ids.y],bones[ids.z],bones[ids.w]);
  var p = vec3f(0); var n = vec3f(0);
  if (stage.linear>.5) {
    for(var k=0u;k<4u;k++) {
      p += v.weights[k]*dualQuaternionTransform(joints[k],v.p.xyz);
      n += v.weights[k]*dualQuaternionNormal(joints[k],v.n.xyz);
    }
  } else {
    let q = dualQuaternionBlend(joints,v.weights);
    p = dualQuaternionTransform(q,v.p.xyz);
    n = dualQuaternionNormal(q,v.n.xyz);
  }
  let height = p.y;
  if(stage.shadow>.5){p=vec3f(p.x+.72*p.y,0.,p.z-.6*p.y);}
  p = orbit(p);
  let screen = vec2f(p.x,p.y-.145*p.z);
  let pixels = (screen-vec2f(0.,1.2))*stage.zoom+vec2f(0.,1.2);
  let uv = stageOrigin(stage.size)+pixels*vec2f(1.,-1.)*stageScale(stage.size)/stage.size;
  return Varying(vec4f(uv*vec2f(2,-2)+vec2f(-1,1),.5-.18*p.z,1.),orbit(n),v.p.w,height);
}
@fragment fn fs_main(v:Varying)->@location(0) vec4f {
  if(stage.shadow>.5){return vec4f(1.,v.height,0.,1.);}
  let eye = normalize(vec3f(0,.145,1));
  let normal = normalize(v.n);
  let n = select(-normal,normal,dot(normal,eye)>0.);
  let key = normalize(vec3f(-.72,1.,.6));
  let rim = normalize(vec3f(.6,.54,-.65));
  let id = i32(round(v.material));
  let fabric = id==1;
  var base = vec3f(.105,.025,.018);
  if(fabric){base=vec3f(.65,.012,.01);}
  if(id==2){base=vec3f(.88,.36,.05);}
  if(id==3){base=vec3f(.012,.004,.008);}
  let f0 = select(vec3f(.043),base,id==2);
  let nl = saturate(dot(n,key));
  let edge = saturate(dot(n,rim));
  let shine = ggxSpecular(n,eye,key,select(.28,.48,fabric),f0)*nl;
  let silk = charlieSheenDistribution(saturate(dot(n,normalize(rim+eye))),.42);
  let color = base*(.062+1.24*nl+.32*edge)+shine+vec3f(1.,.44,.18)*(edge*edge*.84+select(0.,silk*edge*.65,fabric));
  return vec4f(color/(1.+color*.65),1.);
}
