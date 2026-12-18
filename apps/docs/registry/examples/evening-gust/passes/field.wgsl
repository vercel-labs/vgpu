import { gustHash, gustDeckHeight } from "../evening-gust.wgsl";
import { cardGrassVertex, cardGrassMask } from "../../../card-grass/card-grass.wgsl";
import { bezierBladePoint, bezierBladeTaper } from "../../../bezier-blade-grass/bezier-blade-grass.wgsl";
import { thicknessTranslucency, ThicknessTranslucencyParams } from "../../../thickness-translucency/thickness-translucency.wgsl";
import { FroxelVolumetricFogGrid } from "../../../froxel-volumetric-fog/froxel-volumetric-fog.wgsl";
@group(0) @binding(1) var<uniform> grid:FroxelVolumetricFogGrid;
@group(0) @binding(2) var<uniform> light:vec4f;
@group(0) @binding(0) var<uniform> view:vec4f;
struct V { @builtin(position) clip:vec4f, @location(0) uv:vec2f, @location(1) light:vec4f, @location(2) style:vec2f }
@vertex fn vs_main(@builtin(vertex_index) i:u32,@builtin(instance_index) id:u32) -> V {
  let card = view.w>0.;
  let a = gustHash(id*3u);
  let b = gustHash(id*3u+1u);
  let c = gustHash(id*3u+2u);
  let depth = select(2.98+2.72*b,5.18+12.*b,card);
  let x = (a-.5)*(view.x*.94*depth+1.4);
  let hill = gustDeckHeight()-.31+.14*sin(x*.76+.31*depth)+.07*sin(x*1.3-depth*.6)-.026*x;
  let root = vec3f(x,hill,-depth);
  let phase = 1.2*x+.94*depth-1.65*view.y+.85*sin(.8*x-.41*depth)+.32*sin(4.*x+depth*2.);
  let gust = smoothstep(.18,.98,sin(phase));
  let h = .18+.23*c;
  let wind = h*(.13+.57*gust+.12*sin(phase*4.+7.*c));
  var pos:vec3f;
  var uv:vec2f;
  if(card){
    let v = cardGrassVertex(i,root,vec2f(.38,h),a*28.,vec2f(wind,.04*gust));
    pos=v.position;
    uv=v.uv;
  }else{
    let j = (i/6u)*2u+array<u32,6>(0,1,2,2,1,3)[i%6u];
    let t = f32(j/2u)/3.;
    let side = f32(j%2u)-.5;
    let tip = vec3f(wind+.22*(gustHash(id+71761u)-.5),h*(1.-.18*gust),0);
    pos = root+bezierBladePoint(vec3f(0,h*.69,0),tip,t);
    pos.x += side*(.009+.015*c)*bezierBladeTaper(t);
    uv=vec2f(side+.5,t);
  }
  let through = thicknessTranslucency(vec3f(0,1,0),normalize(light.xyz),normalize(grid.position-root),.7,ThicknessTranslucencyParams(.09,6,1.,.06));
  let exposure = smoothstep(-.66,.39,x/depth+.28*sin(depth*.67)+.22);
  let delta = pos-grid.position;
  let axial = dot(delta,grid.forward);
  let xy = vec2f(dot(delta,grid.right)/grid.aspect,dot(delta,grid.up))/grid.tanHalfFov;
  return V(vec4f(xy,axial-.1,axial),uv,vec4f(gust,through,exposure,c),vec2f(view.w,axial));
}
@fragment fn fs_main(v:V) -> @location(0) vec4f {
  if(v.style.x>0. && cardGrassMask(v.uv,v.light.w)<0.){ discard; }
  let t = v.uv.y;
  let silver = v.light.x*.72+v.light.w*.18;
  let teal = mix(vec3f(.006,.016,.042),vec3f(.012,.078,.114),v.light.z);
  let lit = mix(teal,vec3f(.052,.266,.344),silver)*(.38+.62*v.light.z);
  let rim = t*t*t*(.18+v.light.y)*(.06+silver)*vec3f(.2,.64,.97);
  let rgb = lit*(.18+1.04*t)+rim;
  if(light.w>0.){
    let dawn = 1.-saturate(light.w-1.);
    let base = mix(vec3f(.043,.128,.054),vec3f(.043,.032,.043),dawn);
    let tip = mix(vec3f(.69,1.04,.217),vec3f(1.05,.49,.075),dawn);
    let sunlit = mix(base,tip,(.18+.82*silver)*t)*(.45+.78*v.light.z);
    let haze = mix(vec3f(.42,.68,.75),vec3f(.86,.38,.19),dawn);
    let night = mix(rgb,vec3f(.042,.096,.18),.34*smoothstep(4.,18.,v.style.y));
    return vec4f(mix(night,mix(sunlit,haze,.47*smoothstep(4.,18.,v.style.y)),smoothstep(.45,1.,light.w)),v.style.y);
  }
  return vec4f(mix(rgb,vec3f(.042,.096,.18),.34*smoothstep(4.,18.,v.style.y)),v.style.y);
}
