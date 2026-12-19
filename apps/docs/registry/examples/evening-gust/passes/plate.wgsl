import { SkyViewLut, skyViewLutLuminance } from "../../../sky-view-lut/sky-view-lut.wgsl";
import { raymarchedCloudLayerSample } from "../../../raymarched-cloud-layer/raymarched-cloud-layer.wgsl";
import { simplexNoise2 } from "../../../simplex-noise/simplex-noise.wgsl";
import { FroxelVolumetricFogGrid } from "../../../froxel-volumetric-fog/froxel-volumetric-fog.wgsl";
@group(0) @binding(5) var<uniform> grid:FroxelVolumetricFogGrid;
@group(0) @binding(6) var<uniform> light:vec4f;
@group(0) @binding(0) var<uniform> view:vec4f;
@group(0) @binding(1) var<uniform> sky:SkyViewLut;
@group(0) @binding(2) var skyView:texture_2d<f32>;
@group(0) @binding(3) var samp:sampler;
@group(0) @binding(4) var clouds:texture_2d<f32>;
@fragment fn fs_main(@builtin(position) p:vec4f) -> @location(0) vec4f {
  let uv = p.xy/view.xy;
  let xy = (uv-.5)*vec2f(grid.aspect,-1)*.9;
  let ray = grid.forward+grid.right*xy.x+grid.up*xy.y;
  let q = ray.xy/(-.9*ray.z);
  let dir = normalize(ray);
  let air = skyViewLutLuminance(sky,skyView,samp,normalize(vec3f(dir.x,max(.01,dir.y),dir.z)));
  let cloud = raymarchedCloudLayerSample(clouds,samp,uv);
  let lunar = light.w<.55;
  let distanceMoon = select(10.,length(q-light.xy/(.9*max(.001,-light.z))),lunar && light.z<0.);
  let glow = exp(-distanceMoon*3.6);
  var color = mix(vec3f(.064,.156,.32),vec3f(.005,.01,.049),smoothstep(.0,.41,q.y));
  color += .011*air+glow*vec3f(.035,.086,.19);
  let edge = smoothstep(.0,.52,cloud.a);
  let relief = simplexNoise2(q*vec2f(22,36),3u)*.054+simplexNoise2(q*vec2f(63,110),17u)*.028;
  let silver = mix(vec3f(.021,.025,.09),vec3f(.137,.226,.46),saturate(edge+cloud.r*2.1+glow*.64+relief+.09));
  color = mix(color,silver,smoothstep(.01,.65,1.-cloud.a));
  let dawn = 1.-saturate(light.w-1.);
  let morning = smoothstep(.45,1.,light.w);
  let solar = select(length(q-light.xy/.9),10.,lunar);
  if(light.w>0.){
    let peach = mix(vec3f(1.,.49,.17),vec3f(.29,.21,.48),smoothstep(.035,.28,q.y));
    let blue = mix(vec3f(.79,.94,1.),vec3f(.08,.43,.94),smoothstep(.0,.31,q.y));
    let bank = mix(vec3f(.92,.98,1.),vec3f(.68,.27,.25),dawn);
    var skyColor = mix(mix(blue,peach,dawn),bank+relief+.19*edge,.72*smoothstep(.01,.65,1.-cloud.a));
    skyColor += vec3f(1.,.69,.32)*exp(-solar*8.)+.012*air;
    color = mix(color,skyColor,morning);
  }
  // The moon exits above the camera. The sun enters from below the ridge.
  color = mix(color,vec3f(.69,.88,1.),1.-smoothstep(.029,.033,distanceMoon));
  color = mix(color,vec3f(1.,1.,.85),1.-smoothstep(.033,.037,solar));
  // Distant orchard ridges: soften the contours and fade the rows into haze.
  for(var i=0;i<4;i++) {
    let k = f32(i);
    let x = q.x + 5.61*k;
    let ridge = .017-.049*k+.059*sin(5.*x)+.029*simplexNoise2(vec2f(x*4.,1),7u)+.008*simplexNoise2(vec2f(x*29.,1),5u);
    let d = ridge-q.y;
    let rows = simplexNoise2(vec2f(x*14.,d*86.),9u);
    var paint = mix(vec3f(.036,.067,.18),vec3f(.006,.015,.047),k/3.) + vec3f(.03,.055,.098)*glow + rows*.009;
    if(light.w>0.){
      let far = mix(vec3f(.37,.64,.84),vec3f(.62,.215,.15),dawn);
      let near = mix(vec3f(.035,.194,.172),vec3f(.092,.044,.09),dawn);
      paint=mix(paint,mix(far,near,k/3.)+rows*.028+vec3f(.58,.21,.025)*exp(-solar*10.),morning);
    }
    color = mix(color,paint,smoothstep(-.002,.002,d));
  }
  return vec4f(saturate(color),1);
}
