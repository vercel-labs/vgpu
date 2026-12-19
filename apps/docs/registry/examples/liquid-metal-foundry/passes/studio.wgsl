import { shEquirectDirection } from "../../../sh-irradiance/sh-irradiance.wgsl";

// Rectangular diffusion panels in a dark workshop. Feathered edges and
// falloff across the silk give the chrome a gradient to reflect.
fn panel(d: vec3f, center: vec3f, extent: vec2f, softness: f32) -> f32 {
  let n = normalize(center);
  let right = normalize(cross(n,vec3f(0,1,0)));
  let uv = vec2f(dot(d,right),dot(d,cross(right,n)))/max(0.001,dot(d,n));
  let q = abs(uv)-extent;
  let edge = 1.0-smoothstep(-softness,softness,max(q.x,q.y));
  return select(0.0,edge*exp(-0.65*dot(uv,uv)),dot(d,n)>0.0);
}

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let d = shEquirectDirection(frag.xy/vec2f(512,256));
  let loft = smoothstep(-0.18,0.85,d.y);
  var c = mix(vec3f(0.012,0.014,0.018),vec3f(0.18,0.21,0.26),loft);
  c += vec3f(0.099,0.094,0.087)*smoothstep(0.08,0.84,-d.y);
  c += vec3f(3.5,3.7,4.1)*panel(d,vec3f(-0.58,0.94,0.34),vec2f(0.98,0.47),0.065);
  c += vec3f(2.2,2.5,3.0)*panel(d,vec3f(1,0.34,0.27),vec2f(0.32,1.14),0.15);
  c += vec3f(6.5,7.2,8.1)*panel(d,vec3f(0.3,0.55,-1),vec2f(1.25,0.16),0.028);
  c += vec3f(2.8,2.4,1.9)*panel(d,vec3f(-0.88,-0.19,-0.65),vec2f(0.12,1.22),0.036);
  c += vec3f(2.3,0.61,0.13)*panel(d,vec3f(0.22,-1,-0.55),vec2f(1.2,0.1),0.11);
  c += vec3f(0.41,0.35,0.28)*panel(d,vec3f(-0.14,-0.58,1),vec2f(0.8,0.24),0.22);
  let grid = panel(d,vec3f(-0.9,0.19,0.63),vec2f(0.37,0.59),0.023);
  let mullions = smoothstep(0.055,0.105,abs(fract(5.0*d.z+0.2)-0.5));
  c += vec3f(1.6,1.7,1.9)*grid*mullions*smoothstep(-0.48,0.1,d.y);
  return vec4f(c,1);
}
