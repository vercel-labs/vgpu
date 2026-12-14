import { interiorMappingHit, interiorMappingLayer } from "../../interior-mapping/interior-mapping.wgsl";
import { steppedGradient, steppedGradientBox, steppedGradientRamp } from "../../stepped-gradient/stepped-gradient.wgsl";
import { BlockCloudLayerBox, blockCloudLayerStart, blockCloudLayerStep, blockCloudLayerLight } from "../../block-cloud-layer/block-cloud-layer.wgsl";
import { View, Lot, cityOrigin } from "../city.wgsl";
import { SkyViewLut, skyViewLutLuminance, skyViewLutSunLight } from "../../sky-view-lut/sky-view-lut.wgsl";
import { AerialPerspectiveVolume, aerialPerspectiveVolumeSample, aerialPerspectiveVolumeApply } from "../../aerial-perspective-volume/aerial-perspective-volume.wgsl";
import { parallelSplitShadowSelect, parallelSplitShadowBlend, parallelSplitShadowCoord, parallelSplitShadowInside } from "../../parallel-split-shadow-maps/parallel-split-shadow-maps.wgsl";
import { varianceShadow, varianceShadowSample } from "../../variance-shadow-maps/variance-shadow-maps.wgsl";
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<uniform> sky: SkyViewLut;
@group(0) @binding(2) var skyView: texture_2d<f32>;
@group(0) @binding(3) var trans: texture_2d<f32>;
@group(0) @binding(4) var linearClamp: sampler;
@group(0) @binding(5) var<uniform> air: AerialPerspectiveVolume;
@group(0) @binding(6) var scatter: texture_3d<f32>;
@group(0) @binding(7) var extinction: texture_3d<f32>;
@group(0) @binding(8) var depths: texture_2d<f32>;
@group(0) @binding(9) var surfaces: texture_2d<f32>;
@group(0) @binding(10) var ao: texture_2d<f32>;
@group(0) @binding(11) var localMap: texture_2d<f32>;
@group(0) @binding(12) var farMap: texture_2d<f32>;
struct Shadows { local: mat4x4f, distant: mat4x4f, ends: vec4f }
@group(0) @binding(13) var<uniform> maps: Shadows;

@group(0) @binding(14) var coordinates: texture_2d<f32>;
@group(0) @binding(15) var<storage,read> traffic: array<Lot>;
@group(0) @binding(16) var<storage,read> clouds: array<BlockCloudLayerBox>;
fn visibility(map: texture_2d<f32>, coord: vec3f) -> f32 {
  if (!parallelSplitShadowInside(coord)) { return 1.0; }
  return varianceShadow(varianceShadowSample(map,coord.xy),coord.z-0.0008,0.0000002,0.38);
}
fn hash(p: vec2f) -> f32 {
  var v = fract(vec3f(p.xyx)*vec3f(0.131,0.079,0.143));
  v += dot(v,v.yzx+19.91);
  return fract((v.x+v.y)*v.z);
}
// Midnight blue, oxidised copper and limestone. Values are linear albedos.
const palette = array<vec3f,32>(
  vec3f(.06,.10,.19),vec3f(.72,.49,.31),vec3f(.13,.21,.32),vec3f(.34,.108,.06),
  vec3f(.61,.29,.105),vec3f(.045,.064,.106),vec3f(.92,.54,.25),vec3f(.09,.34,.32),
  vec3f(.63,.064,.04),vec3f(.88,.76,.51),vec3f(.28,.45,.52),vec3f(.94,.42,.06),
  vec3f(.046,.058,.091),vec3f(.073,.17,.084),vec3f(.036,.126,.062),vec3f(.23,.34,.088),
  vec3f(.16,.065,.038),vec3f(.49,.411,.374),vec3f(.85,.41,.14),vec3f(1,.055,.012),
  vec3f(1,.8,.51),vec3f(.021,.026,.044),vec3f(.02,.055,.12),vec3f(.76,.06,.025),
  vec3f(.88,.76,.5),vec3f(.057,.39,.48),vec3f(.04,.079,.10),vec3f(1,.55,.17),
  vec3f(.34,.42,.46),vec3f(.64,.28,.095),vec3f(.092,.17,.28),vec3f(.58,.38,.056));

fn stripe(d:f32,width:f32,aa:f32)->f32 {return 1.0-smoothstep(width-aa,width+aa,abs(d));}
fn road(world:vec3f, sun:vec3f, depth:f32, occlusion:f32) -> vec3f {
  let x = abs(world.x);
  let z = world.z;
  let crossZ = abs(fract((z-117.0)/92.0+0.5)-0.5)*92.0;
  let crossX = abs(fract((x-70.0)/43.0+0.5)-0.5)*43.0;
  let aa = clamp(depth/view.focal*.6,.025,1.4);
  let asphalt = vec3f(.021,.029,.051)*(0.78+0.22*hash(floor(world.xz*5.0)));
  var result = asphalt*(occlusion+.26)+sun*.34;
  if (x>29.0 && crossX>6.0 && crossZ>7.5) {return result*1.85;}
  var paint=0.0;
  var yellow=0.0;
  if (x<16.0 && crossZ>8.0) {
    let dash=step(.42,fract(z/7.0));
    paint=max(stripe(x-6.31,.108,aa),stripe(x-9.63,.108,aa))*dash;
    paint=max(paint,stripe(x-13.0,.103,aa));
    yellow=stripe(x-3.13,.15,aa);
    if (crossZ<12.3) { paint=step(.42,fract(x/1.36))*step(2.9,x); }
    paint=max(paint,stripe(crossZ-13.2,.19,aa));
  } else if (crossZ<7.5 && x>16.0) {
    paint=stripe(crossZ-3.55,.13,aa)*step(.4,fract(x/7.0));
    yellow=stripe(crossZ,.11,aa);
    if (x<20.0) { paint=step(.47,fract(z/1.28)); }
  } else if (x>29.0 && crossX<5.3) {
    paint=stripe(crossX,.11,aa)*step(.48,fract(z/6.0));
  }
  let markings=paint*vec3f(.59,.53,.43)+yellow*vec3f(.93,.44,.057);
  result+=markings*(sun*.46+vec3f(.27,.25,.28))*occlusion;
  // Pools under the actual twin-arm and footway lamps, clipped at junctions.
  let grid=vec2f(3,2);
  let tile=floor(world.xz*grid);
  let centre=(tile+.5)/grid;
  let a=abs(fract((centre.y-117.0)/92.0)-.5)*92.0;
  let outside=vec2f(abs(centre.x)-14.1,min(abs(a-10.0),abs(a-30.0)));
  let median=vec2f(abs(centre.x)-3.0,min(a,abs(a-22.0)));
  let light=steppedGradientBox(outside*vec2f(1,.58),vec2f(.3),5.5,7u)
           +steppedGradientBox(median*vec2f(1,.58),vec2f(.3),5.5,7u);
  result+=(asphalt*3.8+markings*.75)*vec3f(2.7,1.16,.36)*light;
  let roughness=steppedGradient(hash(tile),5u);
  let gleam=min(abs(abs(centre.x)-13.1),abs(abs(centre.x)-3.5));
  result+=vec3f(.43,.19,.045)*(.16+.84*roughness)*steppedGradient(1.0-gleam/1.45,5u)*light;
  if (x>2.65 && x<13.25 && depth<650.0) {
    // The six lane streams are consecutive, ordered along -z at a fixed
    // cadence with small offsets. Resolve the nearest slot without a search.
    let signX=sign(world.x);
    let lane=clamp(i32(round((x-4.65)/3.32)),0,2);
    let speed=-signX*f32(17-3*lane);
    let row=i32(round((569.0+speed*view.time-z)/32.0));
    let index = (row%112+112)%112;
    let first = arrayLength(&traffic)-3u-672u;
    let car = traffic[first+u32(112*(lane+select(0,3,signX>0.0))+index)];
    let delta=world.xz-cityOrigin(car,view.time).xz;
    let halfLength=select(2.5,5.4,car.origin.w==39.0);
    let q=max(vec2f(0),abs(delta)-vec2f(.94,halfLength));
    result*=1.0-.93*exp(-dot(q,q)*3.7);
    let tileDelta=centre-cityOrigin(car,view.time).xz;
    let ahead=-tileDelta.y*signX-halfLength;
    let behind=tileDelta.y*signX-halfLength;
    let dx=abs(abs(tileDelta.x)-.66);
    let head=steppedGradient(1.0-max(dx/(.52+.042*max(ahead,0.0)),ahead/8.0),6u)*step(0.0,ahead);
    let tail=steppedGradient(1.0-max(dx/.56,behind/4.0),5u)*step(0.0,behind);
    let fade=(1.0-smoothstep(1.05,1.65,abs(delta.x)))*(1.0-smoothstep(10.0,16.0,abs(569.0+speed*view.time-z-32.0*f32(row))));
    result+=fade*(vec3f(.69,.65,.46)*head+vec3f(.84,.024,.003)*tail)*(.23+roughness*.77);
  }
  return result;
}

// Intersect the refracted sightline with the back and four side planes of
// each room in bay coordinates. Room lighting is behind, not on the pane.
fn room(local:vec2f, normal:vec3f, ray:vec3f, seed:f32, depth:f32, store:bool)->vec3f {
  let grid=select(vec2f(local.x/2.75,(local.y-7.0)/3.5),vec2f(local.x/2.4,local.y/5.8),store);
  let id=floor(grid);
  let f=fract(grid);
  let suite=hash(vec2f(floor(id.x*.333)+31.0*seed,id.y));
  let tenant=hash(id+seed*83.0);
  let open=select(step(0.66,suite*.67+tenant*.33+seed*.06),.83,store);
  let temp=mix(vec3f(.19,.62,.88),vec3f(1,.46,.155),step(.22,hash(vec2f(seed,id.y))));
  let v=vec2f(select(ray.x,ray.z,abs(normal.x)>.5),ray.y)/max(.07,-dot(normal,ray));
  let wall=interiorMappingHit(f,v,.94);
  let reach=wall.position.z;
  let hit=wall.position.xy;
  let back=select(0.0,1.0,wall.face==0u);
  let ceiling=select(0.0,1.0,wall.face==4u);
  let lightPanel=ceiling*step(.26,hit.x)*step(hit.x,.76)*step(.25,reach)*step(reach,.65);
  // An intermediate plane gives the desk and reading lamp their own parallax.
  let layer=interiorMappingLayer(f,v,wall,.39);
  let desk=layer.uv;
  let layoutKey=hash(id.yx+vec2f(seed*53.0,4.7));
  let offset=mix(.19,.82,layoutKey);
  let furnishing=select(0.0,1.0,layer.visible)*step(.24,tenant);
  let top=.17+.27*hash(id+vec2f(17.3,seed));
  let shelf=step(desk.y,top)*step(abs(desk.x-.5),.39)*furnishing;
  let lamp=step(.47,layoutKey)*furnishing;
  let screen=(1.0-step(.34,layoutKey))*furnishing*step(abs(desk.x-.43),.17)*step(abs(desk.y-top-.14),.118);
  let lampShade=lamp*step(abs(desk.x-offset),.08+.5*(top+.31-desk.y))*step(top+.21,desk.y)*step(desk.y,top+.32)*furnishing;
  let stem=lamp*step(abs(desk.x-offset),.012)*step(top,desk.y)*step(desk.y,top+.22)*furnishing;
  let pool=lamp*exp(-8.0*length((hit-vec2f(offset,top+.28))*vec2f(.65,1.0)))*back;
  let art=step(abs(hit.y-.62),.17)*step(abs(hit.x-.39),.19)*back*step(.66,tenant);
  let blinds=step(.7,tenant)*step(.45+suite*.44,f.y);
  let curtain=step(tenant,.47)*step(f.x,.12+tenant*.44);
  let transmission=(1.0-curtain*.85)*(1.0-blinds*(.44+.46*step(.5,fract(f.y*21.0))));
  let frame=step(.054,min(f.x,1.0-f.x))*step(.17,f.y)*step(f.y,.94)*step(.018,abs(f.x-.5));
  let trim=smoothstep(0.0,.09,min(hit.x,1.0-hit.x));
  let interior=(.19+.43*back+.29*ceiling+2.5*lightPanel+pool)*(.54+.46*hit.y)*(.63+.37*trim);
  let walls=interior*(1.0-.86*shelf)*(1.0-.67*stem)*(1.0-.56*art)+lampShade*1.45;
  let radiance=mix(temp*open*(.35+tenant*1.88)*walls,vec3f(.045,.113,.22)*(.14+tenant*tenant),screen)*transmission;
  let reflected=reflect(ray,normal);
  let skyRay=normalize(vec3f(reflected.x,max(.012,reflected.y),reflected.z));
  let skyTint=skyViewLutLuminance(sky,skyView,linearClamp,skyRay);
  let glint=pow(max(0.0,dot(reflected,sky.sunDirection)),55.0);
  let sheen=vec3f(.012,.031,.074)+skyTint*.65+glint*vec3f(1.4,.52,.12);
  let fresnel=pow(1.0-saturate(abs(dot(normal,ray))),3.0);
  let reflectedLot=floor((reflected.x+reflected.z)*20.0);
  let skyline=step(-.11+.31*hash(vec2f(reflectedLot,seed)),reflected.y);
  let glass=sheen*(.14+.64*fresnel+.06*tenant+.31*skyline)*(.7+.3*f.y);
  return mix(mix(vec3f(.015,.022,.035),glass+radiance,frame),glass+vec3f(.045,.024,.013),smoothstep(290.0,820.0,depth));
}

fn facade(world: vec3f, normal: vec3f, finish: f32, local:vec2f, ray: vec3f, depth: f32, occlusion: f32) -> vec3f {
  let seed=fract(finish);
  let mat=u32(finish);
  let s = parallelSplitShadowSelect(depth,1.0,maps.ends,2u);
  let point = world+normal*0.42;
  let far = visibility(farMap,parallelSplitShadowCoord(maps.distant,point));
  let shadow = select(parallelSplitShadowBlend(s,visibility(localMap,parallelSplitShadowCoord(maps.local,point)),far),far,s.index==1u);
  let sun = vec3f(1.0,0.39,0.13)*shadow*max(0.0,dot(normal,sky.sunDirection));
  if (mat==12u && world.y<.1) {return road(world,sun,depth,occlusion);}
  let base=palette[min(mat,31u)];
  let bounce=vec3f(.082,.119,.208)*(.78+.46*normal.y+.29*normal.x+.002*min(world.y,140.0));
  let street=exp(-world.y*.21);
  let fill=(bounce+vec3f(.16,.055,.021)*street)*occlusion;
  if ((mat==0u || mat==6u) && abs(normal.y)<.2 && abs(normal.x*normal.z)<.02) {
    return room(local,normal,ray,seed,depth,mat==6u)+fill*.08+sun*.09;
  }
  if (mat==27u || mat==19u || mat==20u) {return base*select(6.0,16.0,mat==27u);}
  if (mat==11u && world.y>4.0) {return base*1.28;}
  if (mat==17u || mat==9u) {
    let joint=step(.975,max(fract(world.x*.68),fract(world.z*.68)));
    return base*(fill+sun*.72)*(1.0-.24*joint);
  }
  let bronze=select(0.0,1.0,mat==4u || mat==1u);
  let rim=pow(1.0-abs(dot(normal,ray)),4.0);
  return base*(fill+sun*.77)*(1.0+seed*.35)+bronze*vec3f(.18,.074,.021)*rim;

}
// The square and its glow lie in the same sun-centred tangent plane as the
// light used by the tower projections, so they stay aligned as the camera turns.
fn evening(ray:vec3f, skyColor:vec3f) -> vec3f {
  let sun=sky.sunDirection;
  let east=normalize(cross(sun,vec3f(0,1,0)));
  let north=cross(east,sun);
  let alignment=dot(ray,sun);
  let q=vec2f(dot(ray,east),dot(ray,north))/max(alignment,.001);
  let halo=steppedGradientBox(q,vec2f(.028),.112,6u)*step(0.0,alignment);
  let core=steppedGradientBox(q,vec2f(.029),0.0,2u)*step(0.0,alignment);
  let beam=skyViewLutSunLight(sky,trans,linearClamp);
  var color=skyColor+vec3f(1.1,.37,.065)*halo*halo+core*(vec3f(6,3,1)+beam*10.0);
  if(ray.y>.015){
    let turn=mat3x3f(vec3f(.96,0,.28),vec3f(0,1,0),vec3f(-.28,0,.96));
    var s=blockCloudLayerStart(vec3f(0),turn*ray,22.0*sin(view.time*.045),3000.0);
    for(var i=0u;i<arrayLength(&clouds);i++){s=blockCloudLayerStep(s,clouds[i]);}
    if(s.hit){
      let side=select(vec3f(.46,.14,.235),vec3f(1.42,.50,.29),abs(s.normal.x)>.5);
      let shade=select(side,vec3f(.063,.042,.146),s.normal.y<-.5);
      let lit=blockCloudLayerLight(s.normal,turn*sun,shade,vec3f(4.8,1.5,.41));
      color=mix(lit,skyColor,steppedGradient(s.distance/4700.0,9u));
    }
  }
  return color;
}
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let uv = p.xy/view.size;
  let xy = (p.xy-view.size*0.5)/view.focal;
  let dir = view.forward+view.right*xy.x-view.up*xy.y;
  let ray = normalize(dir);
  let z = textureLoad(depths,vec2i(p.xy),0).r;
  let angle=length(ray-sky.sunDirection);
  let lookout=normalize(vec3f(ray.x,max(.002,ray.y),ray.z));
  let atmosphere=skyViewLutLuminance(sky,skyView,linearClamp,lookout);
  let haze=vec3f(1.0,.31,.09)*exp(-angle*7.5);
  let skyColor=atmosphere*vec3f(5.6,3.6,4.2)+haze+vec3f(.08,.075,.17);
  if(z<=0.0 || view.skyOnly!=0u){
    let band=steppedGradientRamp(vec3f(1.85,.45,.18),vec3f(.085,.055,.195),ray.y/.49,11u);
    return vec4f(evening(ray,band+atmosphere*.67),1.0);
  }
  let surface = textureLoad(surfaces,vec2i(p.xy),0);
  let ambient = textureLoad(ao,vec2i(p.xy),0).r;
  let base = facade(view.eye+dir*z,surface.xyz,surface.w,textureLoad(coordinates,vec2i(p.xy),0).zw,ray,z,ambient);
  let medium = aerialPerspectiveVolumeSample(air,scatter,extinction,linearClamp,uv,length(dir)*z);
  let color = aerialPerspectiveVolumeApply(base,medium);
  return vec4f(mix(color,skyColor,1.0-exp(-0.0011*z*smoothstep(0.0,1000.0,z))),1);
}
