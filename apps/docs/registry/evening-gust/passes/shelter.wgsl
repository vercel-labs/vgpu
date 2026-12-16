import { Ray, rayAt } from "../../ray-primitive-intersections/ray-primitive-intersections.wgsl";
import { gustStructure, gustLamp, gustHash } from "../evening-gust.wgsl";
import { bandedDiffuse, BandedDiffuseBands } from "../../banded-diffuse-ramp/banded-diffuse-ramp.wgsl";
import { warmCoolTone, WarmCoolToneParams } from "../../warm-cool-tone-shading/warm-cool-tone-shading.wgsl";
import { edgeLinesTint } from "../../depth-normal-edge-lines/depth-normal-edge-lines.wgsl";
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

@group(0) @binding(7) var shadowMap:texture_depth_2d;
@group(0) @binding(8) var compareSun:sampler_comparison;
@group(0) @binding(9) var<uniform> projection:mat4x4f;

@group(0) @binding(10) var<uniform> span:f32;

fn sunlight(p:vec3f,radius:f32)->f32 {
  let clip = projection*vec4f(p,1);
  let uv = .5+clip.xy*vec2f(.5,-.5);
  if(any(abs(clip.xy)>vec2f(1))){return 1.;}
  var sum=0.;
  for(var i=-2;i<=2;i++){
    sum += textureSampleCompareLevel(shadowMap,compareSun,uv+vec2f(f32(i),.27*f32(i))*radius,clip.z-.001);
  }
  return sum*.2;
}
// Weathered planks run away from the camera. Stagger butt joints and paired nails.
fn deck(p:vec2f, lit:f32) -> vec3f {
  let board = p.x/.186;
  let id = u32(512.+floor(board));
  let tint = gustHash(id);
  let u = fract(board);
  let v = fract(p.y/1.67+tint);
  let knot = vec2f(u-.25-.5*gustHash(id+73u),(v-.5)*3.);
  let r = length(knot);
  let bend = .09*exp(-r*6.)*sin(r*23.);
  let grain = simplexNoise2(vec2f(board*7.+bend,p.y*1.7),21u);
  let streak = simplexNoise2(vec2f(board*33.+bend*4.+grain*.5,p.y*3.),5u);
  let gap = min(min(u,1.-u),min(v,1.-v)*9.);
  let nail = length(vec2f(abs(u-.5)-.29,(v-.03)*9.));
  let bevel = smoothstep(.009,.024,gap);
  let wood = (.78+.28*tint+.114*grain+.066*streak-.28*exp(-r*19.))*bevel;
  let tone = mix(vec3f(.154,.105,.139),vec3f(1.09,.59,.252),lit);
  return tone*(wood+.05+.34*step(.974,u))*smoothstep(.014,.053,nail);
}

fn lantern(n:vec3f, facing:f32, pixel:f32) -> vec3f {
  let level = bandedDiffuse(.5+.5*dot(n,normalize(vec3f(.35,.2,.9))),BandedDiffuseBands(vec3f(.32,.64,.87),vec4f(.06,.34,.71,1)),.065);
  let paper = warmCoolTone(level*2.-1.,vec3f(.94,.21,.061),WarmCoolToneParams(.042,.06,.38,1.));
  // Bend the ribs with the paper. Average subpixel ribs instead of letting them flicker.
  let phase = n.y*7.6;
  let ring = .5+.5*cos(6.283185*phase);
  let rib = mix(ring*ring,.375,smoothstep(.28,.74,pixel*7.6));
  let core = pow(saturate(facing),1.6)*smoothstep(.0,.52,.96-abs(n.y));
  let light = paper+mix(vec3f(1.3,.34,.056),vec3f(6.8,4.6,1.27),core);
  let edge = 1.-smoothstep(.0,sqrt(pixel),facing);
  return edgeLinesTint(light*(1.-.48*rib),edge,.39);
}
@fragment fn fs_main(@builtin(position) pixel:vec4f) -> @location(0) vec4f {
  let uv = pixel.xy/view.xy;
  let aspect = view.x/view.y;
  let q = (uv-.5)*vec2f(aspect,-1);
  let ray = vec3f(q*.9,-1);
  let camera = Ray(grid.position,.01,ray,30.);
  let sun = q-vec2f(.494,.389);
  let disc = 1.-smoothstep(.031,.034,length(sun));
  let glow = vec3f(1,.62,.23)*(6.*disc+1.27*exp(-length(sun)*12.));
  let grass = textureLoad(field,vec2i(pixel.xy),0);
  var rgb = textureSampleLevel(plate,samp,uv,0).rgb+glow;
  var depth = 30.;
  if(grass.a>0.) {
    depth=grass.a;
    let sunlit = sunlight(rayAt(camera,depth),.0028);
    rgb = mix(grass.rgb*vec3f(.16,.24,.45)+vec3f(.008,.011,.026),grass.rgb,sunlit);
  }
  let h = gustStructure(camera,span);
  let pos = rayAt(camera,h.t);
  let visible = h.material!=0u && h.t<depth;
  if(visible){
    depth=h.t;
    let p = h.local;
    let n = h.normal;
    if(h.material==3u){
      let contact = vec2f(abs(pos.x)-span,pos.z+2.84);
      rgb = deck(vec2f(pos.x,-pos.z),sunlight(pos,.00085));
      rgb *= (1.-.7*exp(-dot(contact,contact)*48.))*(.16+.84*n.y);
    }else if(h.material==4u){
      rgb=vec3f(.012,.008,.015);
    }else if(h.material==8u){
      let radius = min(.191,.207*span);
      rgb = lantern(n,dot(n,-normalize(ray)),.9*h.t/(radius*view.y));
    }else if(h.material==7u){
      rgb = vec3f(.045,.014,.014)+vec3f(.18,.063,.018)*abs(n.y);
    }else{
      var wood = p.xy;
      if(h.material==1u){wood=p.zx;}
      if(h.material==5u){wood=vec2f(p.y,p.x+p.z);}
      if(h.material==6u){wood=p.xz;}
      let grain = simplexNoise2(wood*vec2f(2.,64.),12u)+.37*simplexNoise2(wood*vec2f(6.,193.),52u);
      let side = abs(n.x)+.57*abs(n.y);
      rgb = vec3f(.071,.029,.039)+.018*grain+vec3f(.139,.063,.016)*side;
      if(h.material==5u && pos.y<-.56){rgb*=.46;}
      if(h.material==2u && length(vec2f(abs(pos.x)-span,p.y))<.019){rgb=vec3f(.024,.013,.025);}
    }
  }
  // Cutout vines hang from the far beam at z=-7.48, behind the front posts.
  let vine = rayAt(camera,7.48).xy/(7.48*.9);
  if(depth>7.48 && vine.x<-.17 && vine.y>.015 && vine.y<.34){
    for(var i=0u;i<14u;i++){
      let x = -.91+.049*f32(i)+.032*gustHash(i+44u);
      let height = .055+.158*gustHash(i+64u)*smoothstep(.16,.74,-x);
      let t = (.165-vine.y)/height;
      let offset = vine.x-x-.014*sin(t*5.+f32(i))-.012*t*sin(1.7*view.z+x*4.);
      if(t<0. || t>1. || abs(offset)>.058){continue;}
      let node = t*7.;
      let u = offset*select(-1.,1.,fract(.5*node)<.5)/(.043-.023*t);
      let v = fract(node)-.42;
      let leaf = u>0. && u<1. && abs(v)<.42*sin(u*3.14159);
      if(abs(offset)<.0011 || leaf){
        let green = .1+.64*gustHash(17u*i+u32(node));
        rgb = mix(vec3f(.008,.02,.031),vec3f(.12,.19,.041),green*select(.47,1.,v<0.));
        rgb += vec3f(.42,.28,.054)*smoothstep(.7,1.,u);
        depth = 7.48;
      }
    }
  }
  var warmth = 0.;
  for(var i=0u;i<2u;i++){
    let toLamp = gustLamp(select(-1.,1.,i==1),span)-camera.origin;
    let closest = ray*dot(toLamp,ray)/dot(ray,ray)-toLamp;
    let radius = min(.191,.207*span);
    warmth += exp(-.45*dot(closest,closest)/(radius*radius));
    if(visible && h.material!=8u){
      let delta = camera.origin+toLamp-pos;
      let bounce = saturate(dot(h.normal,normalize(delta)))*exp(-dot(delta,delta)*6.);
      rgb += vec3f(.88,.285,.05)*bounce;
    }
  }
  let fog = froxelVolumetricFogSample(grid,integrated,fogSampler,uv,min(5.,depth*length(ray)));
  let light = dot(fog.inscatter,vec3f(.33));
  let band = steppedGradientFiltered(saturate(light*4.),.055,9u)*.25;
  let delta = (band-min(.25,light))*view.w;
  rgb = rgb*fog.transmittance + (fog.inscatter+delta)*vec3f(.96,.96,1.);
  // Shape only the sunlit component, leaving the blue ambient floor continuous.
  let shaft = smoothstep(.008,.075,light);
  rgb += vec3f(.11,.08,.04)*shaft*(1.-smoothstep(.08,.42,q.y));
  // A thin veil of pollen hanging just inside the shelter catches the same light.
  let mist = sunlight(rayAt(camera,1.82),.002);
  let weight = smoothstep(.51,.68,q.x+1.-q.y)*smoothstep(-.55,.09,q.y)*(1.-smoothstep(.12,.4,q.y));
  rgb += vec3f(.32,.235,.128)*mist*weight*smoothstep(2.4,3.4,depth);
  // Drifting seed hulls. Each cell carries a jittered speck on a shared breeze.
  let seed = q*vec2f(9,10)-vec2f(.48*view.z,.16*sin(view.z+q.x*4.));
  let id = bitcast<u32>(i32(floor(seed.x))+97*i32(floor(seed.y)));
  let local = fract(seed)-.18-.64*vec2f(gustHash(id),gustHash(id+614u));
  let dust = 1.-smoothstep(.002,.019,length(local*vec2f(.68,1.4)));
  rgb += dust*vec3f(2.8,1.58,.68)*smoothstep(.54,.98,gustHash(id+37u));
  return vec4f(max(rgb,vec3f(0)),saturate(1.75*warmth));
}
