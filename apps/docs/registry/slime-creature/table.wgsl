import { View, eye, up } from "./space.wgsl";
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<storage,read> field:array<f32>;
fn grain(p:vec2f)->f32{
  let ring=p.y+.055*sin(1.3*p.x+sin(p.y))+.017*sin(3*p.y+2*p.x);
  return .024*sin(14*ring)+.014*sin(47*ring+sin(21*ring))+.009*sin(93*ring+3*sin(9*ring));
}
@fragment fn fs_main(@builtin(position) pixel:vec4f)->@location(0) vec4f {
  let uv=(pixel.xy-view.size*.5)*vec2f(1,-1)/view.scale;
  let o=vec3f(uv.x,1,0)+up()*uv.y;
  var t=-o.y/.5;
  let p=o+t*eye();
  let wood=p.xz+vec2f(0,.19*p.x);
  var color=vec3f(.89,.68,.47)+grain(wood)+.034*sin(wood.y*2.5);
  color+=vec3f(.11,.13,.15)*exp(-.13*abs(p.z+3));
  // Sample the low layers of the same particle density field for the footprint.
  var shadow=0.;
  for(var j=0;j<16;j++){
    let a=2.39996*f32(j);
    let h=(f32(j)+.5)/16;
    let sample=p.xz+h*vec2f(-1.32,-.33)+vec2f(cos(a),sin(a))*h*1.08;
    let q=clamp(vec2i(round(sample/.16))+vec2i(64,50),vec2i(0),vec2i(128,100));
    shadow+=smoothstep(.2,3.,field[q.x+129*(5+i32(8*h)+37*q.y)])/16;
  }
  let contact=1.-exp(-2.1*shadow);
  color*=1-vec3f(.82,.54,.86)*contact;
  color+=vec3f(.04,.19,.02)*shadow;
  for(var i=0;i<3;i++){
    let c=array<vec2f,3>(vec2f(3.35,-1.65),vec2f(2.65,1.65),vec2f(-4,-2.4))[i];
    let d=p.xz-c;
    let dx=o.x-c.x;
    let shade=d-vec2f(.63,-.36);
    if(t==-o.y/.5){color*=1-.42*exp(-1.1*dot(shade,shade))-.42*exp(-4*dot(d,d));}
    if(abs(dx)>=.86){continue;}
    let z=sqrt(.86*.86-dx*dx);
    let height=select(2.1,.85,i==1);
    let hit=min((c.y+z-o.z)/.8660254,(height-o.y)/.5);
    if(hit<=t || o.z+.8660254*hit<c.y-z){continue;}
    t=hit;
    let local=o+eye()*t-vec3f(c.x,0,c.y);
    let top=local.y>height-.001;
    let radius=length(local.xz);
    let paint=array<vec3f,3>(vec3f(.92,.39,.22),vec3f(.13,.39,.48),vec3f(.95,.61,.17))[i];
    let grainLine=grain(vec2f(local.y*3,dx));
    color=(paint+grainLine)*(.77-.32*dx+.12*z)*(.63+.37*smoothstep(0.,.45,local.y));
    color+=.11*exp(-70*(dx+.48)*(dx+.48));
    if(top){color=paint*1.03+.12+grain(local.xz)+.045*smoothstep(.79,.86,radius);}
    else{
      color=mix(color,vec3f(.96,.8,.58)*(.76-.4*dx),1-smoothstep(.058,.07,abs(local.y-.32)));
      color+=.055*smoothstep(height-.08,height,local.y);
    }
  }
  return vec4f(color,t);
}
