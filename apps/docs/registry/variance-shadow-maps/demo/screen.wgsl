import { varianceShadow, varianceShadowSample } from "../variance-shadow-maps.wgsl";
@group(0) @binding(0) var image: texture_2d<f32>;
@group(0) @binding(1) var<uniform> view: vec4f;
@group(0) @binding(2) var hard: texture_2d<f32>;
fn post(uv:vec2f,base:vec2f,size:vec2f,height:f32,paint:vec3f,ground:vec3f)->vec3f {
  let q = (uv-base)/size;
  let t = q.x+0.23*(uv.y-base.y)/size.x;
  if (t<0.0 || t>1.0 || q.y>1.0 || q.y< -height/size.y) { return ground; }
  if (q.y<1.0-height/size.y) {return paint*1.3+vec3f(0.22,0.16,0.11);}
  return paint*select(0.45,0.82,t<0.72)*(0.8+0.2*smoothstep(0.0,0.15,1.0-q.y));
}
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let q = p.xy/view.xy;
  let uv = vec2f(fract(q.x*2.0),q.y);
  let moments = varianceShadowSample(image,uv);
  let soft = varianceShadow(moments,0.997,0.00001,0.08);
  let direct = step(0.997,textureLoad(hard,vec2i(uv*vec2f(textureDimensions(hard))),0).r);
  let paving = abs(fract(vec2f(uv.x+0.23*uv.y,uv.y)*vec2f(5,8))-0.5);
  let light = select(direct,soft,q.x>0.5);
  var color = mix(vec3f(0.13,0.17,0.32),vec3f(0.91,0.80,0.65),light)*(1.0-0.1*step(0.493,max(paving.x,paving.y)));
  color = post(uv,vec2f(0.12,0.368),vec2f(0.14,0.184),0.29,vec3f(0.25,0.52,0.65),color);
  color = post(uv,vec2f(0.40,0.465),vec2f(0.18,0.21),0.17,vec3f(0.92,0.37,0.23),color);
  if (abs(q.x-0.5)<0.004) { color=vec3f(0.04); }
  return vec4f(color,1);
}
