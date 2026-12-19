import { Tide, Rig, reefSkin, reefLight } from "../undertow.wgsl";
@group(0) @binding(0) var<uniform> tide:Tide;
@group(0) @binding(1) var<uniform> rig:Rig;
struct Shadow { @builtin(position) clip:vec4f, @location(0) distance:f32 }
@vertex fn vs_main(@location(0) position:vec4f,@location(1) normal:vec4f,@location(2) ids:vec4f,@location(3) weights:vec4f)->Shadow {
  let loc=reefLight(reefSkin(tide,rig,position,normal,ids,weights).p);
  return Shadow(vec4f((loc.xy-.5)*vec2f(2,-2),loc.z/12.,1.),loc.z);
}
@fragment fn fs_main(v:Shadow)->@location(0) vec4f {return vec4f(v.distance,0,0,1);}
