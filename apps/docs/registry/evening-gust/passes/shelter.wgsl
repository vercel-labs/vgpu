import { gustSlat, gustHash } from "../evening-gust.wgsl";
import { bandedDiffuse, BandedDiffuseBands } from "../../banded-diffuse-ramp/banded-diffuse-ramp.wgsl";
import { warmCoolTone, WarmCoolToneParams } from "../../warm-cool-tone-shading/warm-cool-tone-shading.wgsl";
import { edgeLinesDepth, edgeLinesTint } from "../../depth-normal-edge-lines/depth-normal-edge-lines.wgsl";
import { simplexNoise2 } from "../../simplex-noise/simplex-noise.wgsl";
import { FroxelVolumetricFogGrid, froxelVolumetricFogSample } from "../../froxel-volumetric-fog/froxel-volumetric-fog.wgsl";
import { steppedGradientFiltered } from "../../stepped-gradient/stepped-gradient.wgsl";
@group(0) @binding(0) var<uniform> view:vec4f;
@group(0) @binding(1) var plate:texture_2d<f32>;
@group(0) @binding(2) var samp:sampler;
@group(0) @binding(3) var field:texture_2d<f32>;
@group(0) @binding(4) var<uniform> grid:FroxelVolumetricFogGrid;
@group(0) @binding(5) var integrated:texture_3d<f32>;
@group(0) @binding(6) var fogSampler:sampler;

// Local distance to the cast rim, five tapered spokes, hex nut, stem and pipe collars.
fn valve(p:vec3f) -> vec2f {
  let q = vec3f(.88*p.x+.475*p.z,p.y,-.475*p.x+.88*p.z);
  let r = length(q.xy);
  let angle = atan2(q.y,q.x);
  let sector = fract(angle*.7957747+.61)-.5;
  let spoke = length(vec2f(r*sin(sector*1.256637),q.z))-(.024-.028*r);
  let rim = length(vec2f(r-.305,q.z))-.028;
  let hub = max(r-.067,abs(q.z)-.055);
  let red = min(min(rim,hub),max(spoke,r-.303));
  let hex = cos((fract(angle*.95493)-.5)*1.0472)*r;
  let nut = max(hex-.036,abs(q.z-.068)-.018);
  let shaft = max(r-.036,abs(q.z+.12)-.12);
  let pipe = length(p.xz-vec2f(.111,-.208));
  let tube = max(pipe-.079,p.y-.074);
  let joint = max(pipe-.113,min(abs(p.y+.13),abs(p.y-.055))-.024);
  let iron = min(min(nut,shaft),min(tube,joint));
  return vec2f(min(red,iron),select(0.,1.,red<iron));
}
fn hardware(ray:vec3f,aspect:f32) -> vec2f {
  let center = vec3f(-min(.656,.37*aspect),-.077,-2.14);
  var d = 1.86;
  if(abs(ray.x*2.14-center.x)<.45 && ray.y<.16){
    for(var j=0;j<52;j++){
      let hit = valve(ray*d-center);
      if(hit.x<.00068){return vec2f(d,hit.y);}
      d += hit.x*.8;
      if(d>2.57){break;}
    }
  }
  return vec2f(30,0);
}
@fragment fn fs_main(@builtin(position) pixel:vec4f) -> @location(0) vec4f {
  let uv = pixel.xy/view.xy;
  let aspect = view.x/view.y;
  let q = (uv-.5)*vec2f(aspect,-1);
  let ray = vec3f(q*.9,-1);
  let sun = q-vec2f(.37,.274);
  let disc = 1.-smoothstep(.031,.034,length(sun));
  let glow = vec3f(1,.62,.23)*(6.*disc+1.27*exp(-length(sun)*12.));
  let grass = textureLoad(field,vec2i(pixel.xy),0);
  var rgb = textureSampleLevel(plate,samp,uv,0).rgb+glow;
  var depth = 30.;
  if(grass.a>0.) {rgb=grass.rgb;depth=grass.a;}
  let roof = 1./max(.001,ray.y);
  let board = vec2f(ray.x,1)*roof;
  if(gustSlat(board)){
    let grain = simplexNoise2(board*vec2f(95,2),23u);
    let lip = select(0.,smoothstep(.54,.62,fract((board.x-.04)/.36)),board.y<4.1);
    rgb = vec3f(.045,.027,.051)+grain*.017+vec3f(.37,.168,.056)*lip;
    if((board.y>3.92 && board.y<4.15) || board.y>6.35){rgb = vec3f(.058,.034,.043)+.019*grain;}
    depth=roof;
  }
  // The cedar upright and a handful of vine tips curl over the lintel.
  let left = q.x+.755;
  if(abs(left)<.046 && q.y<.29 && depth>2.7){
    let stripe = simplexNoise2(vec2f(left*96.,q.y*3.),12u);
    rgb = vec3f(.045,.021,.039)+.013*stripe+vec3f(.14,.061,.021)*step(.029,left);
    depth = 2.7;
  }
  if(q.x<-.17 && q.y>.015 && q.y<.34){
    for(var i=0u;i<14u;i++){
      let x = -.91+.049*f32(i)+.032*gustHash(i+44u);
      let height = .055+.188*gustHash(i+64u)*smoothstep(.16,.74,-x);
      let t = (.275-q.y)/height;
      let offset = q.x-x-.014*sin(t*5.+f32(i))-.012*t*sin(1.7*view.z+x*4.);
      if(t<0. || t>1. || abs(offset)>.058){continue;}
      let node = t*7.;
      let u = offset*select(-1.,1.,fract(.5*node)<.5)/(.043-.023*t);
      let v = fract(node)-.42;
      let leaf = u>0. && u<1. && abs(v)<.42*sin(u*3.14159);
      if(abs(offset)<.0011 || leaf){
        let green = .1+.64*gustHash(17u*i+u32(node));
        rgb = mix(vec3f(.008,.02,.031),vec3f(.12,.19,.041),green*select(.47,1.,v<0.));
        rgb += vec3f(.42,.28,.054)*smoothstep(.7,1.,u);
        depth = 2.5;
      }
    }
  }
  let hit = hardware(ray,aspect);
  if(hit.x<depth){
    depth = hit.x;
    let p = ray*depth-vec3f(-min(.656,.37*aspect),-.077,-2.14);
    let e = vec2f(.001,0);
    let n = normalize(vec3f(valve(p+e.xyy).x-valve(p-e.xyy).x,valve(p+e.yxy).x-valve(p-e.yxy).x,valve(p+e.yyx).x-valve(p-e.yyx).x));
    let lit = dot(n,normalize(vec3f(.72,.58,.23)));
    let level = bandedDiffuse(.5+.5*lit,BandedDiffuseBands(vec3f(.33,.64,.89),vec4f(.04,.26,.69,1)),.028);
    let chip = simplexNoise2(p.xy*89.,12u)+.5*simplexNoise2(p.xy*230.,22u);
    let paint = select(vec3f(.095,.122,.141),vec3f(.82,.069,.023),hit.y>.5 && chip<1.05);
    rgb = warmCoolTone(2.*level-1.,paint,WarmCoolToneParams(.059,.14,.14,1.12));
    let px = .99/view.y;
    let edge = edgeLinesDepth(vec3f(hardware(ray-vec3f(px,0,0),aspect).x,depth,hardware(ray+vec3f(px,0,0),aspect).x),.024);
    rgb = edgeLinesTint(rgb,edge,.93);
  }
  let fog = froxelVolumetricFogSample(grid,integrated,fogSampler,uv,min(5.,depth*length(ray)));
  let light = dot(fog.inscatter,vec3f(.33));
  let band = steppedGradientFiltered(saturate(light*4.),.055,9u)*.25;
  let delta = (band-min(.25,light))*view.w;
  rgb = rgb*fog.transmittance + (fog.inscatter+delta)*vec3f(1.5,1.5,1.6);
  // Shape only the sunlit component, leaving the blue ambient floor continuous.
  let shaft = smoothstep(.008,.075,light);
  rgb += vec3f(.29,.21,.123)*shaft*(1.-smoothstep(.08,.42,q.y));
  // Drifting seed hulls. Each cell carries a jittered speck on a shared breeze.
  let seed = q*vec2f(9,10)-vec2f(.48*view.z,.16*sin(view.z+q.x*4.));
  let id = bitcast<u32>(i32(floor(seed.x))+97*i32(floor(seed.y)));
  let local = fract(seed)-.18-.64*vec2f(gustHash(id),gustHash(id+614u));
  let dust = 1.-smoothstep(.002,.019,length(local*vec2f(.68,1.4)));
  rgb += dust*vec3f(2.8,1.58,.68)*smoothstep(.54,.98,gustHash(id+37u));
  return vec4f(max(rgb,vec3f(0)),1);
}
