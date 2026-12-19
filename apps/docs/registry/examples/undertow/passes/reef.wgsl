import { edgeLinesGuide } from "../../../depth-normal-edge-lines/depth-normal-edge-lines.wgsl";
import { BandedDiffuseBands, bandedDiffuse } from "../../../banded-diffuse-ramp/banded-diffuse-ramp.wgsl";
import { ToneRampMap, toneRampLookup, toneRampDetailOrientation, toneRampDetailDepth } from "../../../view-dependent-tone-ramp/view-dependent-tone-ramp.wgsl";
import { highlightLocalAuto, HighlightShapeParams, highlightHalfVector, highlightMask } from "../../../stylised-highlight-shapes/stylised-highlight-shapes.wgsl";
import { Tide, Rig, reefSkin, reefLight, reefSun } from "../undertow.wgsl";
import { ggxSpecular } from "../../../ggx-microfacet-brdf/ggx-microfacet-brdf.wgsl";
import { ThicknessTranslucencyParams, thicknessTranslucency } from "../../../thickness-translucency/thickness-translucency.wgsl";
import { PcssOptions, pcssShadowRotated } from "../../../pcss-shadows/pcss.wgsl";
import { FroxelVolumetricFogGrid, froxelVolumetricFogSample, froxelVolumetricFogApply } from "../../../froxel-volumetric-fog/froxel-volumetric-fog.wgsl";
import { perlinNoise3 } from "../../../improved-perlin-noise/improved-perlin-noise.wgsl";
@group(0) @binding(0) var<uniform> tide:Tide;
@group(0) @binding(1) var<uniform> rig:Rig;
@group(0) @binding(2) var<uniform> grid:FroxelVolumetricFogGrid;
@group(0) @binding(3) var map:texture_2d<f32>;
@group(0) @binding(4) var nearest:sampler;
@group(0) @binding(5) var<uniform> settings:PcssOptions;
@group(0) @binding(6) var integrated:texture_3d<f32>;
@group(0) @binding(7) var filterFog:sampler;
struct Varying { @builtin(position) clip:vec4f, @location(0) p:vec3f, @location(1) n:vec3f, @location(2) finish:f32, @location(3) rest:vec3f }
@vertex fn vs_main(@location(0) position:vec4f,@location(1) normal:vec4f,@location(2) ids:vec4f,@location(3) weights:vec4f)->Varying {
  let v=reefSkin(tide,rig,position,normal,ids,weights);
  let d=v.p-grid.position;
  let z=dot(d,grid.forward);
  let xy=vec2f(dot(d,grid.right)/grid.aspect,dot(d,grid.up))/grid.tanHalfFov;
  return Varying(vec4f(xy,1.003*z-.1,z),v.p,v.n,position.w,position.xyz);
}
fn visibility(p:vec3f,n:vec3f,noise:f32)->f32 {
  let loc=reefLight(p+.014*n);
  let angle=6.283185*noise;
  return pcssShadowRotated(map,nearest,loc.xy,loc.z,settings,vec2f(cos(angle),sin(angle)));
}
struct Reef { @location(0) colour:vec4f, @location(1) guide:vec4f }

fn enamel(v:Varying,n:vec3f,eye:vec3f,id:i32,lit:f32) -> vec3f {
  let bands = BandedDiffuseBands(vec3f(.29,.68,.93),vec4f(0,.54,1,1));
  let key = .25+.75*dot(n,reefSun());
  // Stable angular footprint for the moving rig; the resolve integrates four subpixels.
  let footprint = clamp(9./tide.size.y,.004,.03);
  let light = bandedDiffuse(key,bands,footprint);
  // Keep the middle of the shadow hard but cover several discrete visibility steps.
  let shadow = smoothstep(.34,.66,lit);
  let tone = light*shadow;
  let rim = normalize(vec3f(.52,.74,-.9));
  let thin = thicknessTranslucency(n,rim,eye,select(.3,.95,v.rest.y<1.1),ThicknessTranslucencyParams(.29,3.,.92,.025));
  let glow = bandedDiffuse(thin,bands,footprint);
  // The lit side carries a broader rim. Move the cut rather than re-thresholding a crossfade.
  let levels = vec4f(1,0,0,0);
  let rimRamp = ToneRampMap(BandedDiffuseBands(vec3f(.46,.8,.9),levels),
                            BandedDiffuseBands(vec3f(.66,.8,.9),levels));
  let facing = toneRampDetailOrientation(dot(n,eye),.36);
  let back = toneRampLookup(facing,tone,rimRamp,.06)*smoothstep(.12,.22,dot(n,rim));

  // Put the long axis of the wet glint across the skin, with tighter twin lobes on the eyes.
  let local = highlightLocalAuto(n,normalize(vec3f(-.44,.68,.63)),eye);
  let glass = id==4 || id==5;
  let params = HighlightShapeParams(vec2f(0),vec2f(.47,.06),select(vec2f(0),vec2f(.071,0),glass),-.53,.38);
  let z = highlightHalfVector(local,params).z;
  let spot = highlightMask(z,select(.003,.002,glass),footprint*.07);
  if (id<8) {
    let dark = array(vec3f(.46,.055,.19),vec3f(.76,.21,.29),vec3f(.9,.39,.27),vec3f(.19,.036,.14),
      vec3f(.73,.21,.055),vec3f(.045,.024,.115),vec3f(1),vec3f(.79,.16,.09));
    let bright = array(vec3f(1,.32,.14),vec3f(1,.62,.39),vec3f(1,.87,.6),vec3f(.48,.12,.16),
      vec3f(1,.85,.27),vec3f(.065,.074,.19),vec3f(1),vec3f(1,.67,.21));
    var pigment = mix(dark[id],bright[id],tone);
    if (id==0) {pigment += vec3f(.24,.025,0)*glow;}
    pigment = mix(pigment,vec3f(1.,.79,.49),back*.78);
    let wet = select(0.,spot,glass || id==0 || id==1);
    return mix(pigment,vec3f(1,.95,.76),wet*shadow);
  }
  let rock = mix(vec3f(.074,.14,.25),vec3f(.21,.46,.5),tone);
  var base = rock;
  if (id==8) {base=mix(vec3f(.16,.32,.42),vec3f(.57,.76,.69),tone);}
  if (id==10) {base=mix(vec3f(.38,.17,.28),vec3f(.94,.53,.32),tone);}
  if (id>=11) {base=mix(vec3f(.026,.17,.25),select(vec3f(.04,.52,.48),vec3f(.17,.78,.62),id==12),tone);}
  let detail = toneRampDetailDepth(1./v.clip.w,7.,18.);
  return mix(vec3f(.07,.42,.52),base,detail);
}

@fragment fn fs_main(v:Varying)->Reef {
  let eye=normalize(grid.position-v.p);
  var n=normalize(v.n);
  n=select(-n,n,dot(n,eye)>0.);
  let sun=reefSun();
  let rim=normalize(vec3f(.52,.74,-.9));
  let grain=fract(52.982*fract(dot(floor(v.clip.xy),vec2f(.06711,.00583))));
  let guide = edgeLinesGuide(n,1./v.clip.w);
  if (tide.cel>.5) {
    let paint = enamel(v,n,eye,i32(round(v.finish)),visibility(v.p,n,0.));
    return Reef(vec4f(paint,1),guide);
  }
  let lit=visibility(v.p,n,grain);
  let nl=saturate(dot(n,sun));
  let edge=pow(1.-saturate(dot(n,eye)),3.);
  let id=i32(round(v.finish));
  let caustic=perlinNoise3(vec3f(v.p.xz*1.35+v.p.y*vec2f(.58,-.32),sin(tide.time*1.0472)*.28),42u);
  let lace=pow(1.-saturate(abs(caustic)*5.),3.);
  var colour=vec3f(0.);
  if(id<8){
    let skin=vec3f(1.12,.071,.011);
    let finishes=array(skin,vec3f(1.,.36,.17),vec3f(1.,.76,.42),vec3f(.29,.025,.011),vec3f(1.,.47,.026),vec3f(.007,.002,.014),vec3f(1.),vec3f(1.,.29,.05));
    let base=finishes[id];
    let wrap=saturate((dot(n,sun)+.44)/1.44);
    let sheen=normalize(vec3f(-.38,.67,.68));
    let spec=ggxSpecular(n,eye,sheen,.126,vec3f(.067))*saturate(dot(n,sheen));
    let light=vec3f(1.48,1.39,1.18)*(.23+.77*lit)*(1.+.23*lace);
    let transmitted=thicknessTranslucency(n,rim,eye,select(.3,.95,v.rest.y<1.1),ThicknessTranslucencyParams(.29,3.,.92,.025));
    colour=base*(vec3f(.22,.14,.21)+light*wrap)+spec*vec3f(1.6,1.62,1.57);
    colour+=vec3f(.8,.105,.022)*transmitted+vec3f(.42,.91,1.)*(.22+edge*1.8)*pow(saturate(dot(n,rim)),2.);
    if(id==5){colour=base+vec3f(.04,.09,.17)*edge+spec*.13;}
    if(id==6){colour=vec3f(2.);}
  }else{
    let rough=perlinNoise3(v.p*5.,5u)+.36*perlinNoise3(v.p*24.,8u);
    var base=mix(vec3f(.024,.055,.098),vec3f(.22,.365,.31),saturate(n.y*.77+rough*.38));
    if(id==8){base=vec3f(.49,.44,.29)*(.81+.14*sin(v.p.z*19.+caustic*4.)+.16*rough+.16*grain);}
    if(id==10){base=vec3f(.84,.33,.19);}
    if(id==11){base=vec3f(.013,.27,.18);}
    if(id==12){base=vec3f(.035,.51,.41);}
    colour=base*(vec3f(.12,.27,.39)+nl*lit*vec3f(.87,1.16,1.)*(.8+1.75*lace));
  }
  let dist=length(grid.position-v.p);
  let fog=froxelVolumetricFogSample(grid,integrated,filterFog,v.clip.xy/tide.size,dist);
  let depth=smoothstep(8.,17.,dist);
  colour=mix(colour,froxelVolumetricFogApply(colour,fog),select(1.,.28,id<8));
  colour=mix(colour,vec3f(.003,.081,.135),depth);
  // Alpha encodes the background lens blur, leaving the arms in focus.
  let blur=select(smoothstep(8.6,14.,dist),0.,id<8);
  return Reef(vec4f(pow(colour/(.7+colour*.66),vec3f(1./2.2)),1.-blur*.8),guide);
}
