import { noise } from "./noise.wgsl";
import { sunlight, viewRay } from "./wind.wgsl";
@group(0) @binding(0) var<uniform> size: vec2f;

fn sky(ray: vec3f, radius: f32) -> vec3f {
  let elevation = max(0.0,ray.y);
  let clouds = ray.xz/(0.14+elevation)*vec2f(2.2,5.2);
  let wisps = noise(clouds)*0.62+noise(clouds*2.8)*0.27+noise(clouds*8.0)*0.11;
  var c = mix(vec3f(1.44,0.68,0.31),vec3f(0.066,0.29,0.54),smoothstep(0.01,0.34,elevation));
  c = mix(c,vec3f(1.25,0.81,0.51),0.73*smoothstep(0.52,0.76,wisps));
  c += vec3f(1,0.62,0.23)*(0.013/(0.012+radius*radius)+12.0*(1.0-smoothstep(0.029,0.032,radius)));
  for(var i=0; i<4; i++) {
    let f = f32(i);
    let q = vec2f(ray.x*4.5+f*7.8,8.9+f);
    let ridge = 0.21*noise(q)+0.074*noise(q*3.4)+0.019*noise(q*11.7)+0.01*noise(q*65.0) + 0.009*noise(q*130.0);
    let horizon = ridge - 0.054 - 0.052*f;
    let line = horizon + 0.006*noise(q*65.0) + 0.004*noise(q*130.0);
    let mist = mix(vec3f(0.65,0.39,0.33),vec3f(0.044,0.092,0.141),f/3.0);
    let slope = mist + vec3f(0.29,0.17,0.145)*smoothstep(0.0,0.14,horizon-ray.y);
    c = mix(c,slope,1.0-smoothstep(line-0.006,line+0.006,ray.y));
  }
  return c;
}

@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let ndc = p.xy/size*2.0-1.0;
  let ray = viewRay(ndc,size.x/size.y);
  return vec4f(sky(ray,distance(ray,sunlight)),1);
}

@vertex fn vs_main(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(array(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3))[i],0,1);
}
