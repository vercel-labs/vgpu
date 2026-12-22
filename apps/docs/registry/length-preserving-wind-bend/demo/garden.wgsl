import { encodeRadiance } from "./radiance.wgsl";
import { Plant, swaying, lightClip, sunlight, lensShift, eye, orbitedEye, authoredFrame } from "./wind.wgsl";
import { noise } from "./noise.wgsl";
import { ThicknessTranslucencyParams, thicknessTranslucency } from "../../thickness-translucency/thickness-translucency.wgsl";

@group(0) @binding(0) var<uniform> weather: vec4f;
@group(0) @binding(1) var shadows: texture_2d<f32>;
@group(0) @binding(2) var<uniform> orbit: vec4f;
struct Vertex {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
  @location(1) color: vec3f,
  @location(2) material: vec3f,
}
@vertex fn vs_main(v: Plant) -> Vertex {
  let p = swaying(v, weather);
  let c = authoredFrame(p, orbit);
  let d = eye.z-c.z;
  let clip = vec4f((c.x*2.25 + d*lensShift(weather.w))/weather.w, (c.y-eye.y)*2.25+0.15*d, d-0.1, d);
  return Vertex(clip, p, v.tint.rgb, vec3f(v.variation.zw, v.point.y));
}

fn visibility(p: vec3f) -> f32 {
  let q = lightClip(p);
  let uv = q.xy*vec2f(0.5,-0.5)+0.5;
  if (any(abs(q.xy)>vec2f(0.99))) {return 1.0;}
  let texel = uv*vec2f(textureDimensions(shadows))-0.5;
  var sum = 0.0;
  for (var y = -1; y <= 2; y++) {
    for (var x = -1; x <= 2; x++) {
      let o = vec2i(x,y);
      let weight = clamp(2.0-abs(vec2f(o)-fract(texel)),vec2f(0),vec2f(1));
      let z = textureLoad(shadows, vec2i(texel)+o, 0).r;
      sum += weight.x*weight.y*smoothstep(-0.001,0.001,z-q.z+0.0014);
    }
  }
  return sum/9.0;
}

@fragment fn fs_main(v: Vertex) -> @location(0) vec4f {
  let p = v.world;
  let toEye = normalize(orbitedEye(orbit)-p);
  let n = normalize(cross(dpdy(p),dpdx(p)));
  let sun = visibility(p);
  var color = v.color;
  var wrapped = max(0.0,dot(n,sunlight));
  var transmission = 0.0;
  var ao = 1.0;
  if(v.material.x == 0.0) {
    let grit = noise(p.xz*33.0);
    let dist = abs(p.x - 0.78 - 0.91*sin(p.z*0.94-0.5)) + 0.22*noise(p.xz*4.0);
    let turf = smoothstep(0.38,0.72,dist);
    color = mix(vec3f(0.54,0.29,0.116),vec3f(0.14,0.21,0.032),turf)*(0.42+grit*0.52+noise(p.xz*5.0)*0.35);
    wrapped = max(0.08,wrapped+0.21*(grit-0.5));
    ao = 1.0-0.52*turf;
  } else {
    let tint = v.material.y;
    color *= vec3f(0.62+0.86*tint,0.79+0.26*tint,0.94);
    if(v.color.r>0.48 && v.color.g<0.14 && tint<0.28){color=vec3f(0.99,0.84,0.54);}
    let leaf = select(0.0,1.0,v.color.g>v.color.r*0.5 || v.color.r>0.45);
    let scatter = thicknessTranslucency(n,sunlight,toEye,leaf,ThicknessTranslucencyParams(0.22,5,0.55,0.085));
    transmission = scatter*(1.0-wrapped*0.55);
    ao = 0.32+0.68*smoothstep(0.0,0.55,v.material.z);
    if(v.material.x>1.3){
      color = mix(color,vec3f(0.78,0.54,0.11),smoothstep(0.16,0.46,v.material.z)*tint);
    }
  }
  let sky = vec3f(0.125,0.225,0.38)*(0.7+0.3*n.y);
  let light = sky*ao + vec3f(2.75,1.72,0.74)*sun*(wrapped+transmission);
  let d = eye.z-authoredFrame(p, orbit).z;
  let fog = 1.0-exp(-0.0027*max(0.0,d-3.0)*max(0.0,d-3.0));
  let radiance = mix(color*light,vec3f(0.46,0.36,0.31),fog);
  return vec4f(encodeRadiance(radiance),d/24.0);
}
