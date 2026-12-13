import { perlinWorleyErode } from "../cloud.wgsl";
struct View { size: vec2f, time: f32 }
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var base: texture_3d<f32>;
@group(0) @binding(2) var detail: texture_3d<f32>;
@group(0) @binding(3) var repeat: sampler;

fn density(p: vec3f) -> f32 {
  let b = textureSampleLevel(base,repeat,p,0.0).r;
  let w = textureSampleLevel(detail,repeat,p*3.0,0.0).rgb;
  return perlinWorleyErode(smoothstep(0.72,0.95,b),w);
}

@fragment
fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let uv = (frag.xy-view.size*0.5) / max(view.size.x,view.size.y);
  let sky = mix(vec3f(0.021,0.081,0.24),vec3f(0.4,0.67,0.93),frag.y/view.size.y);
  var color = vec3f(0);
  var trans = 1.0;
  for (var i=0; i<32; i++) {
    let z = f32(i)/32.0;
    let p = vec3f(uv*0.68+0.5,0.14*z+view.time*0.015);
    let alpha = density(p) * 0.46;
    let shadow = density(p+vec3f(-0.014,-0.017,-0.012));
    let light = mix(vec3f(1.02,0.91,0.83),vec3f(0.15,0.23,0.42),shadow);
    color += trans*alpha*light;
    trans *= 1.0-alpha;
  }
  return vec4f(color+trans*sky,1.0);
}
