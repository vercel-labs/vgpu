import { pcgHash2d, pcgHashToUnit } from "../../pcg-hash/pcg-hash.wgsl";
@group(0) @binding(0) var<uniform> view: vec4f;
@group(0) @binding(1) var<uniform> seconds: f32;

fn hash(p:vec2f) -> f32 {
  return pcgHashToUnit(pcgHash2d(vec2u(vec2i(p)))[0]);
}
fn noise(p:vec2f) -> f32 {
  let i = floor(p);
  let u = smoothstep(vec2f(0),vec2f(1),fract(p));
  return mix(mix(hash(i),hash(i+vec2f(1,0)),u.x),mix(hash(i+vec2f(0,1)),hash(i+1),u.x),u.y);
}

// A shallow-focus garden behind the cut edge of a cedar rail.
fn garden(p:vec2f) -> vec3f {
  let sunward = exp(-0.3*dot(p+vec2f(1.7,-1.6),p+vec2f(1.7,-1.6)));
  let foliage = noise(p*1.8+9) + .45*noise(p*4.5) + .13*noise(p*11);
  var col = mix(vec3f(.014,.077,.085),vec3f(.32,.51,.12),smoothstep(.4,1.32,foliage));
  col = mix(col,vec3f(.53,.82,.84),smoothstep(.64,2.25,p.y+.55*foliage));
  for(var i=0; i<3; i++) {
    let q = p*(2.0+f32(i)) + f32(i)*14.1 + seconds*.018;
    let id = floor(q);
    let d = length(fract(q)-.5);
    let light = hash(id);
    col += vec3f(1,.82,.4)*smoothstep(.71,1.,light)*(1.-smoothstep(.12,.36,d))*.46;
  }
  col += vec3f(1.1,.72,.25)*sunward;
  let edge = p.y+.62-.055*p.x;
  if(edge<.05){
    let uv=vec2f(p.x,edge*7.);
    let rings=uv.y+.38*noise(uv)+.13*noise(uv*3.);
    let wood=vec2f(uv.x*3.,rings*12.);
    let grain = .42*noise(wood)+.36*noise(wood*vec2f(6,3))+.22*hash(floor(wood*9.));
    let occlusion = exp(-1.26*p.x*p.x-17.*(edge+.38)*(edge+.38));
    let shadow = exp(-1.35*pow(abs(p.x-.53),4.)-13.*pow(abs(edge+.47),2.));
    let rail=mix(vec3f(.25,.074,.025),vec3f(1.23,.68,.27),grain)*(1.-.56*shadow)*(1.-(.52-.07*sin(3.*seconds))*occlusion);
    col=mix(col,rail,1.-smoothstep(-.05,.05,edge));
  }
  return col;
}

@vertex fn vs_main(@builtin(vertex_index) i:u32) -> @builtin(position) vec4f {
  return vec4f(vec2f(f32((i<<1u)&2u),f32(i&2u))*2.-1.,0.,1.);
}

@fragment fn fs_main(@builtin(position) pixel:vec4f) -> @location(0) vec4f {
  let p=(pixel.xy-.5*view.xy)*vec2f(2.97,-2.97)/min(view.y,view.x*.93)+vec2f(0,.14);
  let uv=pixel.xy/view.xy-.5;
  return vec4f(garden(p)*(1.-.27*dot(uv,uv)),1);
}
