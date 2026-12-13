import { stableFluidsBilerp, stableFluidsDiffuse, stableFluidsDivergence, stableFluidsProject, stableFluidsCurl, stableFluidsConfinement } from "../stable-fluids.wgsl";
struct Params {
  size: i32, mode: u32, dt: f32, viscosity: f32,
  confinement: f32, radius: f32, dye: f32, pad: f32,
  position: vec2f, force: vec2f,
}
@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var<storage,read> field: array<vec4f>;
@group(0) @binding(2) var<storage,read> rhs: array<vec4f>;
@group(0) @binding(3) var<storage,read_write> result: array<vec4f>;
@group(0) @binding(4) var<storage,read_write> pressure: array<vec2f>;
fn sampleCell(q: vec2i) -> vec4f {
  let n = params.size;
  let c = (q%n+n)%n;
  return field[c.y*n+c.x];
}
fn backtrace(q: vec2i, velocity: vec2f) -> vec4f {
  let t = -params.dt*velocity;
  let a = q+vec2i(floor(t));
  return stableFluidsBilerp(sampleCell(a),sampleCell(a+vec2i(1,0)),sampleCell(a+vec2i(0,1)),sampleCell(a+1),fract(t));
}
fn force(q: vec2i) -> vec2f {
  let x = vec2i(1,0);
  let y = vec2i(0,1);
  let grad = abs(vec2f(sampleCell(q+x).w,sampleCell(q+y).w))-abs(vec2f(sampleCell(q-x).w,sampleCell(q-y).w));
  return stableFluidsConfinement(grad,sampleCell(q).w);
}
fn impulse(q: vec2f) -> f32 {
  let n = f32(params.size);
  let delta = q-params.position;
  let r = (delta-n*round(delta/n))/params.radius;
  return exp(-0.5*dot(r,r));
}
@compute @workgroup_size(8,8)
fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let q = vec2i(id.xy);
  let n = params.size;
  if (any(q >= vec2i(n))) { return; }
  let i = q.y*n+q.x;
  let x = vec2i(1,0);
  let y = vec2i(0,1);
  let f = field[i];
  let l = sampleCell(q-x);
  let r = sampleCell(q+x);
  let b = sampleCell(q-y);
  let u = sampleCell(q+y);
  switch params.mode {
    case 0u: {
      // Each backtrace is relative to its own lattice origin. Only the
      // transverse velocity needs interpolation at a face.
      let vx = vec2f(f.x,0.25*(f.y+b.y+r.y+sampleCell(q+x-y).y));
      let vy = vec2f(0.25*(f.x+l.x+u.x+sampleCell(q+y-x).x),f.y);
      let vc = 0.5*(f.xy+vec2f(l.x,b.y));
      result[i] = vec4f(backtrace(q,vx).x,backtrace(q,vy).y,backtrace(q,vc).z,0.);
    }
    case 1u, 7u: {
      let source = select(rhs[i].xy,f.xy,params.mode==7u);
      result[i] = vec4f(stableFluidsDiffuse(source,l.xy+r.xy+b.xy+u.xy,params.dt*params.viscosity),f.z,0);
    }
    case 2u: { result[i] = vec4f(f.xyz,stableFluidsCurl(r.xy-f.xy,u.xy-f.xy)); }
    case 3u: {
      let acceleration = 0.5*(force(q)+vec2f(force(q-y).x,force(q-x).y));
      result[i] = vec4f(f.xy+params.dt*params.confinement*acceleration,f.z,0);
    }
    case 4u: { pressure[i] = vec2f(0.,stableFluidsDivergence(f.xy,l.xy,b.xy)); }
    case 5u: {
      let p = vec2f(q);
      let amplitude = vec3f(impulse(p+vec2f(0.5,0)),impulse(p+vec2f(0,0.5)),impulse(p));
      result[i] = vec4f(f.xyz+amplitude*vec3f(params.force,params.dye),0);
    }
    default: {
      let right = pressure[q.y*n+(q.x+1)%n].x;
      let up = pressure[((q.y+1)%n)*n+q.x].x;
      result[i] = vec4f(stableFluidsProject(f.xy,pressure[i].x,right,up),f.z,0);
    }
  }
}
