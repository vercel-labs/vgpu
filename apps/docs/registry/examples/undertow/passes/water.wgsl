import { stripeMaskFiltered, stripeMaskFootprint } from "../../../filtered-stripe-mask/filtered-stripe-mask.wgsl";
import { edgeLinesResolve, EdgeLinesParams } from "../../../depth-normal-edge-lines/depth-normal-edge-lines.wgsl";
import { Tide } from "../undertow.wgsl";
@group(0) @binding(0) var<uniform> tide:Tide;
@group(0) @binding(1) var scene:texture_2d<f32>;
@group(0) @binding(2) var guide:texture_2d<f32>;

fn printed(p:vec2i,water:vec3f,width:f32)->vec3f {
  let z = textureLoad(guide,p,0).w;
  if (z>=29.) {return water;}
  let strength = .88*(1.-.8*smoothstep(9.,15.,z));
  let opt = EdgeLinesParams(width,.04,.22,.25,8.,strength);
  let ink = edgeLinesResolve(guide,scene,p,opt);
  return mix(ink,water,smoothstep(10.,16.,z));
}
@fragment fn fs_main(@builtin(position) pixel:vec4f)->@location(0) vec4f {
  let uv=pixel.xy/tide.size;
  let t=tide.time*1.04719755;
  let a=(uv.x-.35*uv.y+.016*sin(t))/(1.+.38*uv.y);
  let theta=a*32.+1.5*sin(12.*a)+.52*sin(77.*a);
  let ray=pow(.5+.5*sin(theta),3.);
  let light=exp(-uv.y*4.2)*(.53+.36*ray+.09*cos(111.*a));
  let deep=vec3f(.085,.362,.451);
  let base=vec2i(pixel.xy);
  if (tide.cel>.5) {
    let water = mix(vec3f(.027,.19,.34),vec3f(.18,.81,.79),exp(-uv.y*4.5));
    // Align both stripes with the peak of the soft shaft. Filter before wrapping.
    let cycle = theta/6.2831853-.25;
    let width = stripeMaskFootprint(cycle);
    let glow = stripeMaskFiltered(cycle+.145,.29,width)+.36*stripeMaskFiltered(cycle+.075,.15,width);
    let shaft = water+vec3f(.12,.18,.13)*glow*exp(-uv.y*5.);
    if (textureDimensions(scene).x>u32(tide.size.x)) {
      let p = base*2;
      let c = printed(p,shaft,3.)+printed(p+vec2i(1,0),shaft,3.)+
              printed(p+vec2i(0,1),shaft,3.)+printed(p+vec2i(1,1),shaft,3.);
      return vec4f(c*.25,1);
    }
    return vec4f(printed(base,shaft,1.5),1);
  }
  var body=textureLoad(scene,base,0);
  if(textureDimensions(scene).x>u32(tide.size.x)){
    let p=base*2;
    body=.25*(textureLoad(scene,p,0)+textureLoad(scene,p+vec2i(1,0),0)+textureLoad(scene,p+vec2i(0,1),0)+textureLoad(scene,p+vec2i(1,1),0));
  }
  var color=body.rgb;
  let blur=saturate((1.-body.a)*1.25);
  if(blur>.045){
    // Reject the near layer so its orange silhouette cannot bleed into the water.
    let dim=vec2i(textureDimensions(scene));
    var sum=vec3f(0);var weight=0.;
    for(var i=0;i<16;i++){
      let angle=2.39996*f32(i);
      let delta=vec2f(cos(angle),sin(angle))*sqrt(f32(i))*.0035*blur*f32(dim.y);
      let sampleAt=clamp(vec2i(uv*vec2f(dim)+delta),vec2i(0),dim-1);
      let tap=textureLoad(scene,sampleAt,0);
      let w=1.-smoothstep(.75,1.,tap.a);
      sum+=w*select(deep,tap.rgb,tap.a>0.);weight+=w;
    }
    color=mix(select(deep,color,body.a>0.),sum/max(.001,weight),smoothstep(.045,.43,blur));
  }
  color+=vec3f(.095,.37,.34)*light*(1.-smoothstep(.38,.68,body.r));
  let cell=uv*tide.size.y/27.+vec2f(sin(t+uv.y*4.)*.32,cos(t+uv.x*5.)*.48);
  let seed=fract(52.982*fract(dot(floor(cell),vec2f(.06711,.00583))));
  let mote=(1.-smoothstep(.004,.052,length(fract(cell)-.5)))*smoothstep(.87,1.,seed);
  color+=vec3f(.38,.84,1.)*mote*.45;
  let vignette=1.-.57*smoothstep(.28,.76,length((uv-.5)*vec2f(1.11,.88)));
  return vec4f(pow(max(color,vec3f(0)),vec3f(1.09,1.06,1.02))*vignette,1.);
}
