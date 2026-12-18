import { View, up } from "./space.wgsl";
@group(0) @binding(0) var<uniform> view:View;
@group(0) @binding(1) var gel:texture_2d<f32>;
@group(0) @binding(2) var<storage,read_write> faces:array<vec4f>;

// Gel alpha is the visible surface depth plus ten. Pegs and empty pixels
// both have zero alpha, so an occluded lens is never a valid anchor.
fn surface(uv:vec2f)->f32 {
  let p=vec2i(view.size*.5+view.scale*uv*vec2f(1,-1));
  if(any(p<vec2i(0))||any(p>=vec2i(view.size))){return 0.;}
  return textureLoad(gel,p,0).a;
}
fn project(p:vec3f)->vec2f {return vec2f(p.x,dot(p-vec3f(0,1,0),up()));}
var<workgroup> scores:array<f32,128>;
var<workgroup> choices:array<vec4f,128>;

// One workgroup per connected creature. Search for a continuous patch for
// both eyes, rather than moving or hiding the two lenses independently.
@compute @workgroup_size(128)
fn cs_main(@builtin(workgroup_id) group:vec3u,@builtin(local_invocation_index) lane:u32){
  var first=view.first;
  var second=view.second;
  if(second.w>0.){
    var gap=false;
    for(var j=3;j<=9;j++){
      if(surface(project(mix(first.xyz,second.xyz,f32(j)/12.)))==0.){gap=true;}
    }
    if(!gap){first=vec4f(mix(first.xyz,second.xyz,.5),1);second=vec4f(0);}
  }
  let c=select(first,second,group.x==1u);
  let other=select(second,first,group.x==1u);
  let delta=other.xz-c.xz;
  let gaze=select(view.eyes.xy,delta/sqrt(1+dot(delta,delta)),other.w>0)*vec2f(1,-.6);
  let preferred=project(c.xyz)+c.w*(vec2f(0,.24)+gaze*.41);
  // If the peg hides the bridge, keep the face on the approach side
  // until the bond graph actually separates. Re-evaluate from the current
  // view so seeking, resizing and thumbnail renders need no previous frame.
  let obscured=surface(preferred)==0. || surface(preferred-vec2f(.57*c.w,0))==0. || surface(preferred+vec2f(.57*c.w,0))==0.;
  let column=i32(lane%25u)-12;
  let row=i32(lane/25u)-2;
  let shift=vec2f(f32(column)*.22,f32(row)*.29);
  let center=preferred+shift*c.w;
  let size=c.w*select(1.,.82,abs(column)>4);
  var score=-dot(shift,shift);
  var closest=0.;
  var farthest=100.;
  for(var j=-4;j<=4;j++){
    let depth=surface(center+vec2f(f32(j)*.22*size,0));
    closest=max(closest,depth);
    farthest=min(farthest,depth);
  }
  // Prefer the leading, broad side of a stretched lobe when displaced.
  if(farthest==0. || lane>=125u || c.w==0.){score=-1000.;}
  else {
    score+=.23*farthest-.18*(closest-farthest);
    if(obscured && other.w==0.){
      if(shift.x*gaze.x>0.){score-=5.;}
      let clearance=vec2f(1.15*size,0);
      if(surface(center-clearance)==0. || surface(center+clearance)==0.){score-=1.;}
    }
    for(var side=-1;side<=1;side+=2){
      let lens=center+vec2f(.57*f32(side)*size,0);
      let vertical=vec2f(0,.3*size);
      if(surface(lens+vertical)==0. || surface(lens-vertical)==0.){score-=2.;}
    }
  }
  scores[lane]=score;
  choices[lane]=vec4f(center,size,other.w);
  workgroupBarrier();
  for(var stride=64u;stride>0u;stride/=2u){
    if(lane<stride && scores[lane+stride]>scores[lane]){
      scores[lane]=scores[lane+stride];choices[lane]=choices[lane+stride];
    }
    workgroupBarrier();
  }
  if(lane==0u){faces[group.x]=select(vec4f(0),choices[0],scores[0]>-1000.);}
}
