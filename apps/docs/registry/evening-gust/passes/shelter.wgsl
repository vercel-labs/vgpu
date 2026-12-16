import { Ray, rayAt } from "../../ray-primitive-intersections/ray-primitive-intersections.wgsl";
import { gustSlatLight, gustPostLight, gustPlankWidth, gustVineAnchor, gustDeckHeight, gustStructure, gustLamp, gustHash, gustRoofLight, gustRoofAmbient } from "../evening-gust.wgsl";
import { bandedDiffuse, BandedDiffuseBands } from "../../banded-diffuse-ramp/banded-diffuse-ramp.wgsl";
import { warmCoolTone, WarmCoolToneParams } from "../../warm-cool-tone-shading/warm-cool-tone-shading.wgsl";
import { edgeLinesTint } from "../../depth-normal-edge-lines/depth-normal-edge-lines.wgsl";
import { simplexNoise2 } from "../../simplex-noise/simplex-noise.wgsl";
import { FroxelVolumetricFogGrid, froxelVolumetricFogSample } from "../../froxel-volumetric-fog/froxel-volumetric-fog.wgsl";
import { steppedGradientFiltered } from "../../stepped-gradient/stepped-gradient.wgsl";
@group(0) @binding(13) var<uniform> source:vec4f;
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

@group(0) @binding(11) var visibility:texture_2d<f32>;
@group(0) @binding(12) var<uniform> aoEnabled:f32;

fn ambientScale(pixel:vec2f, depth:f32) -> f32 {
  if(aoEnabled==0.){return 1.;}
  let center = vec2f(textureDimensions(visibility))*.5;
  let uv = center+(pixel-.5*view.xy)*.5-.5;
  var sum = 0.;
  var total = 0.;
  // Depth-aware reconstruction keeps a far rafter from staining a near post.
  for(var i=0u;i<4u;i++){
    let tap = floor(uv)+vec2f(f32(i&1u),f32(i>>1u));
    let sample = textureLoad(visibility,vec2i(tap),0).rg;
    let w = 1.-abs(uv-tap);
    let weight = w.x*w.y*(1.-smoothstep(.03,.12,abs(sample.y-depth)));
    sum += weight*sample.x;
    total += weight;
  }
  return mix(1.,sum/max(total,.0001),.91*smoothstep(0.,.2,total));
}

@group(0) @binding(14) var<uniform> power:f32;
fn morning()->f32 {return smoothstep(.45,1.,source.w);}
fn dawn()->f32 {return 1.-saturate(source.w-1.);}
fn lamps()->f32 {return 1.-smoothstep(.35,.92,source.w);}

fn directLight(p:vec3f,radius:f32)->f32 {return power*shadowVisibility(p,radius);}
fn shadowVisibility(p:vec3f,radius:f32)->f32 {
  let clip = projection*vec4f(p,1);
  let uv = .5+clip.xy*vec2f(.5,-.5);
  if(any(abs(clip.xy)>vec2f(1))){return 1.;}
  var sum=0.;
  let blend = smoothstep(1.35,1.65,source.w)*select(0.,1.,p.y<.3);
  if(blend>0.){
    // Blend into a wider filter as the rising sun casts fine slat shadows.
    for(var y=-1;y<=1;y++){
      for(var x=-1;x<=1;x++){
        sum += textureSampleCompareLevel(shadowMap,compareSun,uv+vec2f(f32(x),f32(y))*.0018,clip.z-.001);
      }
    }
    if(blend==1.){return sum/9.;}
  }
  let filtered=sum/9.;
  sum=0.;
  for(var i=-2;i<=2;i++){
    sum += textureSampleCompareLevel(shadowMap,compareSun,uv+vec2f(f32(i),.27*f32(i))*radius,clip.z-.001);
  }
  return mix(sum*.2,filtered,blend);
}
// Weathered planks run away from the camera. Stagger butt joints and paired nails.
fn deck(p:vec2f, lit:f32, ambient:f32) -> vec3f {
  let plank = p/gustPlankWidth();
  let board = plank.x;
  let id = u32(512.+floor(board));
  let tint = gustHash(id);
  let u = fract(board);
  let v = fract(plank.y/9.+tint);
  let knot = vec2f(u-.25-.5*gustHash(id+73u),(v-.5)*3.);
  let r = length(knot);
  let bend = .09*exp(-r*6.)*sin(r*23.);
  let grain = simplexNoise2(vec2f(board*7.+bend,plank.y*.316),21u);
  let streak = simplexNoise2(vec2f(board*33.+bend*4.+grain*.5,plank.y*.56),5u);
  let gap = min(min(u,1.-u),min(v,1.-v)*9.);
  let nail = length(vec2f(abs(u-.5)-.29,(v-.03)*9.));
  let bevel = smoothstep(.009,.024,gap);
  let wood = (.78+.28*tint+.114*grain+.066*streak-.28*exp(-r*19.))*bevel;
  var tone = vec3f(.016,.018,.044)*ambient+vec3f(.1,.212,.382)*lit;
  if(source.w>0.){
    tone = mix(tone,vec3f(.18,.105,.082)*ambient+mix(vec3f(1.17,.76,.39),vec3f(1.08,.38,.09),dawn())*lit,morning());
  }
  return tone*(wood+.05+.34*step(.974,u))*smoothstep(.014,.053,nail);
}

fn lantern(n:vec3f, facing:f32, pixel:f32) -> vec3f {
  let level = bandedDiffuse(.5+.5*dot(n,normalize(vec3f(.35,.2,.9))),BandedDiffuseBands(vec3f(.32,.64,.87),vec4f(.06,.34,.71,1)),.065);
  let paper = warmCoolTone(level*2.-1.,vec3f(.94,.21,.061),WarmCoolToneParams(.042,.06,.38,1.));
  // Bend the ribs with the paper. Average subpixel ribs instead of letting them flicker.
  let phase = n.y*7.6;
  let ring = .5+.5*cos(6.283185*phase);
  let rib = mix(ring*ring,.375,smoothstep(.28,.74,pixel*7.6));
  // Paint the unlit paper in broad tones rather than shading it like a sphere.
  // Keep a shallow shadow at the hem and a sun-facing strip along the edge.
  let hem = smoothstep(-.65,-.48,n.y);
  let rim = smoothstep(.32,.55,n.y*.48+n.x*source.x);
  let unlit = (vec3f(.31,.126,.06)+vec3f(.066,.039,.016)*hem+vec3f(.105,.073,.037)*rim)*(1.-.19*rib);
  let core = pow(saturate(facing),1.6)*smoothstep(.0,.52,.96-abs(n.y));
  let light = paper+mix(vec3f(1.3,.34,.056),vec3f(6.8,4.6,1.27),core);
  let edge = 1.-smoothstep(.0,sqrt(pixel),facing);
  return mix(unlit,edgeLinesTint(light*(1.-.48*rib),edge,.39),lamps());
}
// Advect three layers in world space. Each mote stays inside its moving cell,
// so the identity never jumps at a boundary, even when the camera shifts.
fn motes(camera:Ray, surfaceDepth:f32) -> vec3f {
  var result = vec3f(0);
  for(var layer=0u;layer<3u;layer++){
    let z = (-array<f32,3>(2.45,3.17,4.56)[layer]-camera.origin.z)/camera.direction.z;
    if(surfaceDepth<=z){continue;}
    let size = .29+.028*f32(layer);
    let wind = vec2f(.083+.016*f32(layer),.018)*view.z;
    let point = rayAt(camera,z);
    let cell = (point.xy-wind)/size;
    let id = bitcast<u32>(i32(floor(cell.x))+971*i32(floor(cell.y)))+layer*7321u;
    let phase = gustHash(id+137u);
    let age = fract(phase+view.z*(.112+.081*gustHash(id+908u)));
    let fade = smoothstep(0.,.32,age)*(1.-smoothstep(.58,1.,age));
    let sway = view.z*(.61+.47*phase)+phase*6.283185;
    let center = .17+.66*vec2f(gustHash(id),gustHash(id+614u))+.09*vec2f(sin(sway),cos(1.3*sway));
    let offset = (fract(cell)-center)*size;
    let px = .9*z/view.y;
    let radius = mix(.0016,.0061,gustHash(id+37u));
    let width = sqrt(radius*radius+.42*px*px);
    if(dot(offset,offset)>9.*width*width){continue;}
    let pos = point-vec3f(offset,0);
    let deltaEye = pos-camera.origin;
    let uv = .5+vec2f(dot(deltaEye,grid.right)/grid.aspect,-dot(deltaEye,grid.up))/(.9*dot(deltaEye,grid.forward));
    let fog = froxelVolumetricFogSample(grid,integrated,fogSampler,uv,distance(pos,camera.origin));
    // Spread the shadow edge across the mote’s path, rather than switching
    // its light on a single shadow-map texel as it drifts between slats.
    var beam = 0.;
    for(var tap=-2;tap<=2;tap++){
      beam += (3.-abs(f32(tap)))*directLight(pos+vec3f(.0195*f32(tap),0,0),.00195);
    }
    let shaft = (beam/9.)*smoothstep(.002,.042,fog.inscatter.g);
    var light = vec3f(.225,.24,.26)*shaft;
    for(var i=0u;i<2u && lamps()>0.;i++){
      let delta = pos-gustLamp(select(-1.,1.,i==1),span,view.z);
      let d2 = dot(delta,delta);
      light += lamps()*vec3f(.38,.19,.064)*exp(-2.4*d2)/(.14+d2);
    }
    let visibility = smoothstep(0.,.21,surfaceDepth-z)*(1.-smoothstep(.46,.83,abs(pos.y)));
    let footprint = exp(-dot(offset,offset)/(width*width))*radius*radius/(width*width);
    result += light*visibility*fade*footprint*fog.transmittance;
  }
  return result;
}

@fragment fn fs_main(@builtin(position) pixel:vec4f) -> @location(0) vec4f {
  let uv = pixel.xy/view.xy;
  let xy = (uv-.5)*vec2f(grid.aspect,-1)*.9;
  let ray = grid.forward+grid.right*xy.x+grid.up*xy.y;
  let q = ray.xy/(-.9*ray.z);
  let camera = Ray(grid.position,.01,ray,30.);
  let moon = length(q-source.xy/(.9*max(.001,-source.z)));
  let glow = select(vec3f(0),vec3f(.47,.72,1.)*.24*exp(-moon*12.),source.w<.55 && source.z<0.);
  let grass = textureLoad(field,vec2i(pixel.xy),0);
  var rgb = textureSampleLevel(plate,samp,uv,0).rgb+glow*(1.-morning());
  var depth = 30.;
  if(grass.a>0.) {
    depth=grass.a;
    let moonlit = directLight(rayAt(camera,depth),.0028);
    rgb = mix(grass.rgb*vec3f(.16,.24,.45)+vec3f(.008,.011,.026),grass.rgb,moonlit);
    if(source.w>0.){rgb=mix(rgb,grass.rgb*mix(vec3f(.37,.44,.58),vec3f(1),moonlit),morning());}
  }
  // Stars are behind the roofs and distant ridge, not an overlay on the timbers.
  if(source.w<1. && depth==30. && q.y>.084){
    let cell = q*37.;
    let star = bitcast<u32>(i32(floor(cell.x))+137*i32(floor(cell.y)));
    let offset = fract(cell)-.15-.7*vec2f(gustHash(star),gustHash(star+81u));
    let flux = pow(gustHash(star+9u),9.);
    rgb += (1.-morning())*vec3f(.49,.73,1.)*flux*exp(-dot(offset,offset)*460.);
  }
  let h = gustStructure(camera,span,view.z);
  let pos = rayAt(camera,h.t);
  let visible = h.material!=0u && h.t<depth;
  if(visible){
    depth=h.t;
    var ambient = ambientScale(pixel.xy,h.t);
    if(h.material==1u && aoEnabled>0.){
      // Cap rather than multiply: the depth pass already sees part of the beam.
      ambient = min(ambient,gustRoofAmbient(pos.z));
    }
    let p = h.local;
    let n = h.normal;
    if(h.material==3u){
      // Skip the post in the depth map, then filter its exact footprint separately.
      let advance = 1.4/max(.5,-source.z);
      let posts = gustPostLight(pos,span,.9*h.t/view.y,source.x/max(.5,-source.z));
      let farLight = directLight(pos+advance*source.xyz,.00085)*posts;
      // Once overhead, the ray can hit a slat before it clears the posts.
      let overhead = smoothstep(.65,1.15,advance*source.y);
      var lit = mix(farLight,directLight(pos,.00085),overhead);
      // At high sun the visible deck projects between the two beams.
      // Preserve post and hanging shade silhouettes inside each light strip.
      if(source.w>1.7){
        var strips = gustSlatLight(pos,source.xyz,.9*h.t/view.y)*posts;
        let sun = normalize(source.xyz);
        let radius = min(.191,.207*span);
        for(var i=0;i<2;i++){
          let lamp = gustLamp(select(-1.,1.,i==1),span,view.z)-pos;
          let d = length(cross(lamp,sun));
          strips *= smoothstep(radius-.012,radius+.012,d);
        }
        lit = mix(lit,strips,smoothstep(.61,.7,source.y));
      }
      rgb = deck(vec2f(pos.x,-pos.z),lit,ambient);
      rgb *= .16+.84*n.y;
    }else if(h.material==4u){
      rgb=vec3f(.012,.008,.015);
    }else if(h.material==8u){
      let radius = min(.191,.207*span);
      rgb = lantern(h.local,dot(n,-normalize(ray)),.9*h.t/(radius*view.y));
    }else if(h.material==7u){
      rgb = vec3f(.018,.009,.012)*ambient+vec3f(.053,.024,.021)*abs(n.y);
    }else{
      var wood = p.xy;
      if(h.material==1u){wood=p.zx;}
      if(h.material==5u){wood=vec2f(p.y,p.x+p.z);}
      if(h.material==6u){wood=p.xz;}
      let grain = simplexNoise2(wood*vec2f(2.,64.),12u)+.37*simplexNoise2(wood*vec2f(6.,193.),52u);
      let incidence = saturate(dot(n,normalize(source.xyz)));
      let sky = vec3f(.016,.019,.043)*(.65+.5*abs(n.x)+.21*n.y);
      rgb = (sky*ambient+vec3f(.093,.165,.34)*incidence*directLight(pos,.001))*(1.+.24*grain);
      if(source.w>0.){
        let bounce = mix(vec3f(.195,.106,.062),vec3f(.104,.046,.046),dawn());
        let sun = mix(vec3f(1.,.58,.31),vec3f(1.,.35,.1),dawn());
        rgb=mix(rgb,(bounce*ambient*(.62+.65*abs(n.x)+.31*n.y)+sun*incidence*directLight(pos,.001))*(1.+.3*grain),morning());
      }
      if(h.material==5u && pos.y<gustDeckHeight()+.11){rgb*=.46;}
      if(h.material==2u && length(vec2f(abs(pos.x)-span,p.y))<.019){rgb=vec3f(.024,.013,.025);}
    }
  }
  // Keep the vines anchored to the meadow-side beam.
  let anchor = gustVineAnchor();
  let vineDepth = (-anchor.x-camera.origin.z)/ray.z;
  let vine = rayAt(camera,vineDepth).xy/(anchor.x*.9);
  if(depth>vineDepth && vine.x<-.17 && vine.y>.015 && vine.y<.34){
    for(var i=0u;i<14u;i++){
      let x = -.91+.049*f32(i)+.032*gustHash(i+44u);
      let height = .055+.158*gustHash(i+64u)*smoothstep(.16,.74,-x);
      let t = (anchor.y/(anchor.x*.9)-vine.y)/height;
      let offset = vine.x-x-.014*sin(t*5.+f32(i))-.012*t*sin(1.7*view.z+x*4.);
      if(t<0. || t>1. || abs(offset)>.058){continue;}
      let node = t*7.;
      let u = offset*select(-1.,1.,fract(.5*node)<.5)/(.043-.023*t);
      let v = fract(node)-.42;
      let leaf = u>0. && u<1. && abs(v)<.42*sin(u*3.14159);
      if(abs(offset)<.0011 || leaf){
        let green = .1+.64*gustHash(17u*i+u32(node));
        rgb = mix(vec3f(.008,.02,.031),vec3f(.018,.054,.092),green*select(.47,1.,v<0.));
        rgb += vec3f(.085,.151,.199)*smoothstep(.7,1.,u);
        // The low sun is behind the vine. Only sky fill reaches this face.
        let backlit = 1.-smoothstep(.04,.38,source.y);
        let foliage = mix(vec3f(.045,.105,.026),vec3f(.009,.006,.008),backlit);
        rgb = mix(rgb,foliage*(.4+green),morning());
        depth = vineDepth;
      }
    }
  }
  let direction = normalize(ray);
  let path = min(depth*length(ray),7.);
  var warmth = 0.;
  var scatter = vec3f(0);
  let amber = lamps()*vec3f(1.,.312,.074);
  for(var i=0u;i<2u && lamps()>0.;i++){
    let toLamp = gustLamp(select(-1.,1.,i==1),span,view.z)-camera.origin;
    let along = dot(toLamp,direction);
    let closest = direction*along-toLamp;
    let radius = min(.191,.207*span);
    let radial2 = dot(closest,closest);
    warmth += lamps()*exp(-.45*radial2/(radius*radius));
    // Integrate inverse-square scattering in a uniform mist, softened by
    // the paper globe radius. Never integrate through the first surface.
    let d = sqrt(radial2+radius*radius);
    let integral = (atan((path-along)/d)+atan(along/d))/d;
    scatter += amber*.009*integral*exp(-.73*radial2);
    if(visible && h.material!=8u && h.material!=4u){
      let delta = camera.origin+toLamp-pos;
      let dist2 = dot(delta,delta);
      let l = normalize(delta);
      let diffuse = saturate(dot(h.normal,l));
      let spec = pow(saturate(dot(h.normal,normalize(l-direction))),22.);
      let gloss = select(.16,.65,h.material==3u || h.material==7u);
      let wood = .8+.2*simplexNoise2(vec2f(pos.x*84.+pos.z*25.,pos.y*4.+pos.z),27u);
      let falloff = exp(-.59*dist2)/(.16+dist2);
      let contact = 1.-.68*exp(-length(vec2f(abs(pos.x)-span,pos.z+2.84))*12.);
      var lit = 1.;
      if(h.material==1u){lit = gustRoofLight(pos,camera.origin+toLamp,radius);}
      rgb += amber*(.34*wood*diffuse+.21*gloss*spec+.018)*falloff*contact*lit;
    }else if(!visible && grass.a>0.){
      let delta = toLamp-ray*depth;
      rgb += amber*.135*exp(-dot(delta,delta)*1.9)*(.14+grass.g*3.);
    }
  }
  let fog = froxelVolumetricFogSample(grid,integrated,fogSampler,uv,min(5.,depth*length(ray)));
  let light = dot(fog.inscatter,vec3f(.33));
  let band = steppedGradientFiltered(saturate(light*4.),.055,9u)*.25;
  let delta = (band-min(.25,light))*view.w;
  let solarTint = mix(vec3f(.64,.64,.56),vec3f(1.2,.58,.27),dawn());
  let tint = mix(vec3f(.082,.205,.513),solarTint,morning());
  let sun = length(q-source.xy/.9);
  let halo = power*vec3f(1.,.48,.14)*exp(-sun*9.)*smoothstep(3.,12.,depth);
  rgb = rgb*fog.transmittance + (fog.inscatter+delta)*tint+scatter+halo*morning();
  // Shape only the moonlit component, leaving the blue ambient floor continuous.
  let shaft = smoothstep(.008,.075,light);
  rgb += (1.-morning())*vec3f(.004,.012,.032)*shaft*(1.-smoothstep(.08,.42,q.y));
  // A thin veil of pollen hanging just inside the shelter catches the same light.
  let mist = select(directLight(rayAt(camera,(-1.82-camera.origin.z)/ray.z),.002),0.,visible);
  let weight = smoothstep(.51,.68,q.x+1.-q.y)*smoothstep(-.55,.09,q.y)*(1.-smoothstep(.12,.4,q.y));
  rgb += (1.-morning())*vec3f(.037,.093,.166)*mist*weight*smoothstep(2.4,3.4,depth);
  // A denser pocket of dust inside the shelter resolves the narrow gaps
  // between slats that the coarse fog grid averages together.
  if(source.w>1.5){
    var beams = 0.;
    for(var i=0;i<12;i++){
      let t = 1.55+.075*f32(i);
      let samplePos = rayAt(camera,t);
      let roofZ = samplePos.z-(1.-samplePos.y)/source.y;
      let inside = smoothstep(-6.32,-6.16,roofZ)*(1.-smoothstep(-1.77,-1.6,roofZ));
      let weight = exp(-52.*(t-1.96)*(t-1.96))*smoothstep(0.,.18,depth-t);
      let air = smoothstep(-.86,-.38,samplePos.y)*(1.-smoothstep(.36,.83,samplePos.y));
      let dust = .74+.26*sin(samplePos.x*4.+samplePos.y*2.+view.z*.28);
      beams += weight*inside*air*dust*gustSlatLight(samplePos,source.xyz,.026);
    }
    rgb += vec3f(1.,.85,.52)*beams*.068*smoothstep(1.5,2.,source.w);
  }
  rgb += motes(camera,depth);
  return vec4f(max(rgb,vec3f(0)),saturate(1.75*warmth));
}
