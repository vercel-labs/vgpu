import { stableFluidsBilerp, stableFluidsDiffuse, stableFluidsDivergence, stableFluidsPressure, stableFluidsProject, stableFluidsCurl, stableFluidsConfinement } from "../stable-fluids.wgsl";
struct Params { size: i32, mode: u32, dt: f32, viscosity: f32, confinement: f32, first: u32, pad0: u32, pad1: u32 }
@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage,read> field: array<vec4f>;
@group(0) @binding(2) var<storage,read> rhs: array<vec4f>;
@group(0) @binding(3) var<storage,read_write> result: array<vec4f>;
fn sampleCell(q: vec2i) -> vec4f {
  let n = params.size;
  let c = (q%n+n)%n;
  return field[c.y*n+c.x];
}
@compute @workgroup_size(8,8)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let q = vec2i(id.xy);
  if (any(q >= vec2i(params.size))) { return; }
  let i = q.y*params.size+q.x;
  let x = vec2i(1,0);
  let y = vec2i(0,1);
  let f = field[i];
  if (params.mode == 0u) {
    let t = vec2f(q)-params.dt*f.xy;
    let a = vec2i(floor(t));
    result[i] = stableFluidsBilerp(sampleCell(a),sampleCell(a+x),sampleCell(a+y),sampleCell(a+x+y),fract(t));
    return;
  }
  let l = sampleCell(q-x);
  let r = sampleCell(q+x);
  let b = sampleCell(q-y);
  let u = sampleCell(q+y);
  switch params.mode {
    case 1u: {
      let source = select(rhs[i].xy,f.xy,params.first==1u);
      result[i] = vec4f(stableFluidsDiffuse(source,l.xy+r.xy+b.xy+u.xy,params.dt*params.viscosity),f.z,0);
    }
    case 2u: { result[i] = vec4f(f.xyz,stableFluidsCurl(0.5*(r.xy-l.xy),0.5*(u.xy-b.xy))); }
    case 3u: {
      let grad = abs(vec2f(r.w,u.w))-abs(vec2f(l.w,b.w));
      result[i] = vec4f(f.xy+params.dt*params.confinement*stableFluidsConfinement(grad,f.w),f.z,0);
    }
    case 4u: { result[i] = vec4f(f.xyz,stableFluidsDivergence(f.xy,l.xy,b.xy)); }
    case 5u: {
      var p = -f.w/6.0;
      if (params.first==0u) { p = stableFluidsPressure(f.w,l.w+r.w+b.w+u.w,rhs[i].w); }
      result[i] = vec4f(f.xyz,p);
    }
    default: { result[i] = vec4f(stableFluidsProject(f.xy,f.w,r.w,u.w),f.z,0); }
  }
}
