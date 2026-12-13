import { ReefView, ReefVertex, reefClip, reefMist, reefPattern } from "../reef.wgsl";
@group(0) @binding(0) var<storage,read> view: ReefView;
@group(0) @binding(1) var<storage,read> positions: array<vec4f>;
@group(0) @binding(2) var<storage,read> velocities: array<vec4f>;
@group(0) @binding(3) var<storage,read> mesh: array<ReefVertex>;
struct Fish { @builtin(position) clip: vec4f, @location(0) local: vec3f, @location(1) normal: vec3f, @location(2) world: vec3f, @location(3) tint:f32 }
// Warp the swim volume around the banks, not the individual branches. Apply the
// same transform to a look-ahead point so the nose follows the rising path.
fn reefStream(p: vec3f) -> vec3f {
  let bank = smoothstep(0.55,4.5,abs(p.x-15.0));
  let floorHeight = (0.36+4.55*bank)*smoothstep(1.0,6.0,p.z)*(1.-smoothstep(22.,26.,p.z));
  let gap = floorHeight-p.y;
  let lift = 0.5*(gap+sqrt(gap*gap+0.72));
  return p+vec3f(0,lift,0);
}
@vertex fn vs_main(@builtin(vertex_index) i:u32,@builtin(instance_index) j:u32) -> Fish {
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
  let world = p+scale*(basis*q);
  return Fish(reefClip(view,world),mesh[i].point.xyz,basis*mesh[i].normal.xyz,world,tint);
}
@fragment fn fs_main(in:Fish) -> @location(0) vec4f {
  let n = normalize(in.normal);
  let eye = normalize(view.eye-in.world);
  let l = normalize(vec3f(-0.32,0.83,0.44));
  let q = in.local;
  let gleam = pow(max(0.,dot(n,normalize(l+eye))),22.);
  let belly = vec3f(0.75,0.91,0.89);
  var pigment = mix(belly,vec3f(0.018,0.065,0.1),smoothstep(-0.04,0.1,q.y));
  if (view.large==0u) {
    let gold = max(1.-smoothstep(0.012,0.029,abs(q.y-0.027)),1.-smoothstep(-0.4,-0.23,q.x));
    pigment = mix(pigment,vec3f(2.4,0.84,0.033),gold);
  } else { pigment *= 0.36; }
  let pupil = distance(q.xy,vec2f(0.306,0.024));
  pigment *= 0.055+0.945*smoothstep(0.018,0.031,pupil);
  let lit = pigment*(0.15+0.9*max(0.,dot(n,l)))+vec3f(2.5*gleam);
  let col = reefMist(in.world,lit*view.light*(0.65+0.48*reefPattern(in.world,view.time)),view);
  return vec4f(col,1);
}
