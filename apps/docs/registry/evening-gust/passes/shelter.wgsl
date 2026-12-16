import { gustBoard, gustSlat, gustHash } from "../evening-gust.wgsl";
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

@group(0) @binding(7) var shadowMap:texture_depth_2d;
@group(0) @binding(8) var compareSun:sampler_comparison;
@group(0) @binding(9) var<uniform> projection:mat4x4f;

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

// Oblate ends disappear inside the lacquered caps. Coordinates in shade radii.
fn shadeDepth(p:vec2f) -> f32 {
  let d = 1.-dot(p,p);
  return select(8.,2.-.16*sqrt(max(0.,d)),d>0. && abs(p.y)<.91);
}
fn lantern(p:vec2f, pixel:f32) -> vec4f {
  let z = shadeDepth(p);
  let brass = vec3f(.32,.092,.028);
  let ink = vec3f(.032,.011,.018);
  let cap = vec2f(p.x,abs(p.y)-.94+.042*p.x*p.x);
  if(abs(cap.x)<.435 && abs(cap.y)<.089){
    let rim = smoothstep(.034,.067,abs(cap.y));
    let bounce = exp(-6.*p.x*p.x)*select(.15,1.,p.y>0.);
    return vec4f(ink+brass*(rim+.48*bounce),1);
  }
  if(z>3.){return vec4f(0);}
  let n = normalize(vec3f(p,(2.-z)/.16));
  let level = bandedDiffuse(.5+.5*dot(n,normalize(vec3f(.35,.2,.9))),BandedDiffuseBands(vec3f(.32,.64,.87),vec4f(.06,.34,.71,1)),.065);
  let paper = warmCoolTone(level*2.-1.,vec3f(.94,.21,.061),WarmCoolToneParams(.042,.06,.38,1.));
  // Bend the ribs with the paper. Average subpixel ribs instead of letting them flicker.
  let phase = p.y*7.6-.48*n.z;
  let ring = .5+.5*cos(6.283185*phase);
  let rib = mix(ring*ring,.375,smoothstep(.28,.74,pixel*7.6));
  let core = pow(n.z,1.6)*smoothstep(.0,.52,.96-abs(p.y));
  let light = paper+mix(vec3f(1.3,.34,.056),vec3f(6.8,4.6,1.27),core);
  let edge = edgeLinesDepth(vec3f(shadeDepth(p-vec2f(pixel,0)),z,shadeDepth(p+vec2f(pixel,0))),.08);
  return vec4f(edgeLinesTint(light*(1.-.48*rib),edge,.39),1);
}
@fragment fn fs_main(@builtin(position) pixel:vec4f) -> @location(0) vec4f {
  let uv = pixel.xy/view.xy;
  let aspect = view.x/view.y;
  let q = (uv-.5)*vec2f(aspect,-1);
  let ray = vec3f(q*.9,-1);
  let sun = q-vec2f(.494,.389);
  let disc = 1.-smoothstep(.031,.034,length(sun));
  let glow = vec3f(1,.62,.23)*(6.*disc+1.27*exp(-length(sun)*12.));
  let grass = textureLoad(field,vec2i(pixel.xy),0);
  var rgb = textureSampleLevel(plate,samp,uv,0).rgb+glow;
  var depth = 30.;
  if(grass.a>0.) {
    depth=grass.a;
    let sunlit = sunlight(ray*depth,.0028);
    rgb = mix(grass.rgb*vec3f(.16,.24,.45)+vec3f(.008,.011,.026),grass.rgb,sunlit);
  }
  // At the lip of the platform the meadow starts, 2.98 m ahead.
  let distanceDeck = .67/max(.001,-ray.y);
  if(distanceDeck<2.98){
    let pos = ray*distanceDeck;
    rgb = deck(vec2f(pos.x,distanceDeck),sunlight(pos,.0011));
    let contact = vec2f(abs(q.x)-min(.76,.42*aspect),q.y+.258);
    rgb *= 1.-.6*exp(-dot(contact,contact)*360.);
    depth = distanceDeck;
  }
  let roof = 1./max(.001,ray.y);
  let board = vec2f(ray.x,1)*roof;
  if(gustSlat(board)){
    let grain = simplexNoise2(board*vec2f(95,2),23u);
    let lip = smoothstep(.735,.79,gustBoard(board.x));
    rgb = vec3f(.073,.035,.042)+grain*.022+vec3f(.37,.168,.056)*lip;
    if(board.y>7.28){rgb = vec3f(.058,.034,.043)+.019*grain;}
    depth=roof;
  }
  // Matched posts sit on the deck. Pull them inward for the portrait crop.
  let span = min(.76,.42*aspect);
  let post = abs(q.x)-span;
  let halfPost = min(.044,.05*aspect);
  // Inward distance starts at the inner face of either post. Rise one unit
  // per unit inward and cut the top flush with the underside of the beam.
  let inward = -post-halfPost;
  let beam = q.y>=.302 && q.y<.361;
  let upright = abs(post)<halfPost && q.y<.34 && q.y>-.258;
  let diagonal = inward>=0. && q.y<.302 && abs(q.y-inward-.19)<.026;
  if(beam || upright || diagonal){
    let local = select(q.yx,q,beam);
    let grainUV = select(local,vec2f(q.y+inward,q.y-inward)*.7071,diagonal)*vec2f(5.,136.);
    let stripe = simplexNoise2(grainUV,12u)+.37*simplexNoise2(grainUV*3.,52u);
    let lit = select(post<-.58*halfPost,q.y<.316,beam);
    rgb = vec3f(.066,.03,.042)+.018*stripe+vec3f(.14,.061,.021)*f32(lit);
    if(diagonal && !upright && !beam){rgb*=1.38;}
    if(upright && q.y<-.211){rgb*=.46;}
    if(upright && abs(q.y+.212)<.003){rgb+=vec3f(.14,.076,.024);}
    if(length(vec2f(post,q.y-.335))<.007){rgb=vec3f(.024,.013,.025);}
    depth = 2.88;
  }
  if(q.x<-.17 && q.y>.015 && q.y<.34){
    for(var i=0u;i<14u;i++){
      let x = -.91+.049*f32(i)+.032*gustHash(i+44u);
      let height = .055+.158*gustHash(i+64u)*smoothstep(.16,.74,-x);
      let t = (.165-q.y)/height;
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
  // Matching fixtures on one post keep the opening clear. The bracket and
  // paper share a scale so both still fit between the braces on narrow crops.
  let radius = min(.071,.102*aspect);
  let mount = span-halfPost;
  let reach = 1.94*radius;
  var warmth = 0.;
  for(var i=0u;i<2u;i++){
    let y = .19-f32(i)*.216;
    let x = mount-reach;
    let v = vec2f(q.x-x,y-q.y);
    let arm = v/radius;
    let bracket = arm.x>-.19 && q.x<mount+.012 && abs(arm.y)<.07;
    let plate = abs(q.x-mount)<.014 && abs(arm.y)<.27;
    if(bracket || plate){
      rgb = vec3f(.043,.015,.021)+vec3f(.24,.072,.016)*smoothstep(.016,.07,arm.y);
      depth = 2.56;
    }
    let angle = .018*sin(view.z*1.24+f32(i)*.48);
    let local = vec2f(v.x*cos(angle)-v.y*sin(angle),dot(v,vec2f(sin(angle),cos(angle))));
    if(abs(local.x)<.002 && local.y>0. && local.y<radius*.45){rgb=vec3f(.035,.012,.016);depth=2.5;}
    let p = local/radius-vec2f(0,1.34);
    let falloff = exp(-.45*dot(p,p));
    warmth += falloff;
    if(upright && post<0.){rgb+=vec3f(1.3,.32,.039)*falloff;}
    if(abs(p.x)<1.02 && abs(p.y)<1.06){
      let lamp = lantern(p,1.1/(view.y*radius));
      if(lamp.a>0.){rgb=lamp.rgb;depth=2.45;}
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
  let mist = sunlight(ray*1.82,.002);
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
