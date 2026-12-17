import { ReefView, ReefVertex, reefClip, reefShadowClip, reefShadow, reefCaustics, reefSunAt, reefAmbientAt, reefWater, reefNoise, REEF_SUN } from "../reef.wgsl";
@group(0) @binding(0) var<storage,read> view: ReefView;
@group(0) @binding(1) var<storage,read> positions: array<vec4f>;
@group(0) @binding(2) var<storage,read> velocities: array<vec4f>;
@group(0) @binding(3) var<storage,read> mesh: array<ReefVertex>;
@group(0) @binding(4) var shadowMap: texture_depth_2d;
@group(0) @binding(5) var shadowCompare: sampler_comparison;
@group(0) @binding(6) var shadowDepths: texture_2d<f32>;
struct Fish { @builtin(position) clip: vec4f, @location(0) local: vec3f, @location(1) normal: vec3f, @location(2) world: vec3f, @location(3) tint:f32, @location(4) localNormal: vec3f }
// Warp the swim volume around the banks, not the individual branches. Apply the
// same transform to a look-ahead point so the nose follows the rising path.
fn reefStream(p: vec3f) -> vec3f {
  let bank = smoothstep(0.55,4.5,abs(p.x-15.0));
  let floorHeight = (0.36+4.55*bank)*smoothstep(1.0,6.0,p.z)*(1.-smoothstep(22.,26.,p.z));
  let gap = floorHeight-p.y;
  let lift = 0.5*(gap+sqrt(gap*gap+0.72));
  return p+vec3f(0,lift,0);
}
struct Body { world: vec3f, normal: vec3f, tint: f32 }
fn body(i:u32, j:u32) -> Body {
  var p = positions[j].xyz;
  var v = velocities[j].xyz;
  let tint = fract(f32(j)*0.61803);
  var scale = 0.25+0.09*tint;
  if (view.large==1u) {
    let a = view.time*0.21+1.;
    p = view.predator.xyz;
    v = vec3f(-6.*sin(a),1.4*cos(view.time*0.7),4.*cos(a));
    scale = 3.55;
  } else {
    v = (reefStream(p+0.12*v)-reefStream(p))/0.12;
    p = reefStream(p);
  }
  let dir = normalize(v+vec3f(0.0001,0,0));
  let side = normalize(cross(dir,vec3f(0,1,0))+vec3f(0,0,0.0001));
  let basis = mat3x3f(dir,cross(side,dir),side);
  var q = mesh[i].point.xyz;
  let swim = sin(6.28*tint+q.x*7.+view.time*select(12.,3.,view.large==1u));
  q.z += swim*smoothstep(0.,0.55,-q.x)*min(0.12,length(v)*0.078);
  return Body(p+scale*(basis*q),basis*mesh[i].normal.xyz,tint);
}
@vertex fn vs_main(@builtin(vertex_index) i:u32,@builtin(instance_index) j:u32) -> Fish {
  let b = body(i,j);
  return Fish(reefClip(view,b.world),mesh[i].point.xyz,b.normal,b.world,b.tint,mesh[i].normal.xyz);
}
@vertex fn vs_shadow(@builtin(vertex_index) i:u32,@builtin(instance_index) j:u32) -> @builtin(position) vec4f {
  return reefShadowClip(body(i,j).world);
}
@fragment fn fs_shadow(@builtin(position) at: vec4f) -> @location(0) vec4f { return vec4f(at.z); }

@fragment fn fs_main(in:Fish) -> @location(0) vec4f {
  var n = normalize(in.normal);
  let p = in.world;
  let eye = normalize(view.eye-p);
  if (dot(n,eye)<0.) { n = -n; }
  let q = in.local;
  let large = view.large==1u;
  let dist = length(view.eye-p);
  // Pigment: dark back, mirror-silver flanks and belly; fusiliers carry a gold stripe and tail.
  let back = smoothstep(-0.02,0.075,q.y);
  var albedo = mix(vec3f(0.55,0.60,0.62),vec3f(0.05,0.12,0.20),back);
  var mirror = mix(0.85,0.12,back);
  var rough = 0.18;
  var eyeRadius = vec2f(0.018,0.031);
  var eyeAt = vec2f(0.306,0.024);
  if (!large) {
    let stripe = 1.-smoothstep(0.010,0.024,abs(q.y-0.027));
    let tail = 1.-smoothstep(-0.42,-0.25,q.x);
    let gold = max(stripe,tail);
    albedo = mix(albedo,vec3f(0.95,0.62,0.05),gold);
    mirror *= 1.-0.85*gold;
    // Each fish differs a little.
    albedo *= 0.9+0.2*in.tint;
  } else {
    // Grey reef shark: bronze-grey above, white below, darker fin tips, faint skin texture.
    // Only the underside of the body is pale; fins stay grey on both faces.
    let belly = smoothstep(-0.2,-0.6,in.localNormal.y)*(1.-smoothstep(0.06,0.11,abs(q.z)))*(1.-smoothstep(-0.25,-0.4,q.x));
    albedo = mix(vec3f(0.12,0.125,0.12),vec3f(0.55,0.55,0.53),belly);
    albedo *= 0.88+0.24*reefNoise(q*90.);
    albedo *= 1.-0.6*smoothstep(0.12,0.2,abs(q.z))*smoothstep(-0.1,-0.25,q.x);
    let gill = smoothstep(0.21,0.215,q.x)*(1.-smoothstep(0.265,0.27,q.x))*(0.5+0.5*sin(q.x*520.));
    albedo *= 1.-0.25*gill*smoothstep(-0.01,0.02,q.y);
    mirror = 0.03;
    rough = 0.45;
    eyeRadius = vec2f(0.007,0.011);
  }
  let pupil = distance(q.xy,eyeAt);
  let iris = smoothstep(eyeRadius.x,eyeRadius.y,pupil);
  albedo *= 0.04+0.96*iris;

  let shadow = reefShadow(shadowMap,shadowCompare,shadowDepths,p,n);
  let caustic = reefCaustics(p,view.time,smoothstep(4.,18.,dist));
  let sun = reefSunAt(p,view.light);
  let ndl = max(dot(n,REEF_SUN),0.);
  var col = albedo*(sun*ndl*shadow*caustic+reefAmbientAt(p,n,view.light));
  // Specular: the flank mirrors the water around it (bright above, dark below) and the sun.
  let r = reflect(-eye,n);
  let fres = mirror+(1.-mirror)*pow(1.-max(dot(n,eye),0.),5.)*0.6;
  // What a silver flank mirrors: bright downwelling light above the horizon, open water below it.
  let env = mix(reefWater(r,view.light),reefAmbientAt(p,r,view.light)*0.45,smoothstep(-0.25,0.7,r.y));
  col = mix(col,env,fres*iris);
  // Normalised Blinn-Phong: wet skin reflects 4 %, the silver flanks most of the light.
  let hv = normalize(REEF_SUN+eye);
  let e = mix(220.,24.,rough);
  let f0 = mix(0.04,0.9,mirror);
  let spec = pow(max(dot(n,hv),0.),e)*(e+2.)/25.1*f0;
  col += sun*spec*shadow*ndl*iris;
  return vec4f(col,dist);
}
