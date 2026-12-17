import { View, up } from "./space.wgsl";
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var gel:texture_2d<f32>;
@group(0) @binding(2) var table:texture_2d<f32>;
fn point(p:vec2f)->vec2i{return clamp(vec2i(p),vec2i(0),vec2i(view.size)-1);}
@fragment fn fs_main(@builtin(position) pixel:vec4f)->@location(0) vec4f {
  let xy=vec2i(pixel.xy);
  let g=textureLoad(gel,xy,0);
  let bg=textureLoad(table,xy,0);
  var color=select(bg.rgb,g.rgb,g.a>0);
  // Blend only silhouettes, leaving the interior reflections sharp.
  for(var i=0;i<4;i++){
    let step=array<vec2i,4>(vec2i(-1,0),vec2i(1,0),vec2i(0,1),vec2i(0,-1))[i];
    let neighbor=clamp(xy+step,vec2i(0),vec2i(view.size)-1);
    let sample=textureLoad(gel,neighbor,0);
    if((sample.a>0)!=(g.a>0)){
      color=mix(color,select(textureLoad(table,neighbor,0).rgb,sample.rgb,sample.a>0),.16);
    }
  }
  let uv=(pixel.xy-view.size*.5)*vec2f(1,-1)/view.scale;
  let focus=view.first.z*.8;
  let blur=view.scale*.105*smoothstep(1.,6.,abs(bg.a-focus));
  if(g.a==0 && blur>.5){
    for(var j=0;j<16;j++){
      let a=2.39996*f32(j);
      let disk=vec2f(cos(a),sin(a))*sqrt((f32(j)+.5)/16);
      color+=textureLoad(table,point(pixel.xy+disk*blur),0).rgb;
    }
    color/=17;
  }
  // Keep a single face while the two pieces share a visible neck.
  var first=view.first;
  var second=view.second;
  if(second.w>0.){
    var gap=false;
    for(var j=3;j<=9;j++){
      let m=mix(first.xyz,second.xyz,f32(j)/12.);
      let axis=vec2f(m.x,-dot(m-vec3f(0,1,0),up()));
      if(textureLoad(gel,point(view.size*.5+view.scale*axis),0).a==0.){gap=true;}
    }
    if(!gap){
      first=vec4f(mix(first.xyz,second.xyz,.5),1);
      second=vec4f(0);
    }
  }
  // Place each lens at the actual front intersection of the particle mesh.
  for(var i=0;i<2;i++){
    let c=select(first,second,i==1);
    if(c.w<=0){continue;}
    let other=select(second,first,i==1);
    let delta=other.xz-c.xz;
    let gaze=select(view.eyes.xy,delta/sqrt(1+dot(delta,delta)),other.w>0)*vec2f(1,-.6);
    let center=vec2f(c.x,dot(c.xyz-vec3f(0,1,0),up()))+c.w*(vec2f(0,.24)+gaze*.41);
    let lens=center+vec2f(sign(uv.x-center.x)*.57*c.w,0);
    let q=(uv-lens)/(.375*c.w*view.eyes.w*vec2f(1,select(view.eyes.z,view.otherLid,i==1)));
    if(dot(q,q)>2.){continue;}
    let anchor=textureLoad(gel,point(view.size*.5+lens*vec2f(1,-1)*view.scale),0).a;
    if(anchor==0 || anchor-10<bg.a){continue;}
    let d=length(q);
    color*=.67+.33*smoothstep(.82,1.37,length(q+vec2f(-.09,.12)));
    let iris=q-gaze*.41;
    let depth=sqrt(max(0.,1-dot(q,q)));
    let pupil=length(iris);
    let white=vec3f(1,.98,.84)*(.77+.25*depth+.13*q.y-.05*q.x);
    let ink=mix(vec3f(.018,.041,.063),vec3f(.05,.34,.29),smoothstep(.43,.64,pupil)*saturate(.38-iris.y));
    var lensColor=mix(ink,white,smoothstep(.64,.68,pupil));
    lensColor+=1-smoothstep(.14,.18,length(iris-vec2f(-.2,.26)));
    lensColor+=.8*(1-smoothstep(.05,.09,length(iris-vec2f(.18,-.16))));
    color=mix(color,lensColor,1-smoothstep(.96,1.,d));
  }
  let vignette=pixel.xy/view.size-.5;
  return vec4f(color*(1-.48*dot(vignette,vignette)),1);
}
