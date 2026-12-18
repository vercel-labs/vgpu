import { ReefView, ReefVertex, reefClip, reefShadowClip, reefShadow, reefCaustics, reefDiffuse, reefNoise, reefSunAt, REEF_SUN } from "../reef.wgsl";
@group(0) @binding(0) var<storage,read> view: ReefView;
@group(0) @binding(1) var<storage,read> mesh: array<ReefVertex>;
@group(0) @binding(2) var shadowMap: texture_depth_2d;
@group(0) @binding(3) var shadowCompare: sampler_comparison;
@group(0) @binding(4) var shadowDepths: texture_2d<f32>;
struct Sprig { @builtin(position) clip:vec4f, @location(0) world:vec4f, @location(1) normal:vec4f }
@vertex fn vs_main(@builtin(vertex_index) i:u32) -> Sprig {
  let v = mesh[i];
  return Sprig(reefClip(view,v.point.xyz),v.point,v.normal);
}
@vertex fn vs_shadow(@builtin(vertex_index) i:u32) -> @builtin(position) vec4f {
  return reefShadowClip(mesh[i].point.xyz);
}
@fragment fn fs_shadow(@builtin(position) at: vec4f) -> @location(0) vec4f { return vec4f(at.z); }

// Natural reef pigments: muted rose, ochre, lilac, olive and a few saturated tips.
fn coralPigment(h: f32) -> vec3f {
  let a = vec3f(0.62,0.20,0.24);
  let b = vec3f(0.70,0.45,0.16);
  let c = vec3f(0.42,0.28,0.50);
  let d = vec3f(0.36,0.42,0.20);
  let e = vec3f(0.85,0.32,0.12);
  let k = fract(h*4.999);
  let s = floor(h*4.999);
  var col = a;
  if (s<1.) { col=mix(a,b,smoothstep(0.7,1.,k)); }
  else if (s<2.) { col=mix(b,c,smoothstep(0.7,1.,k)); }
  else if (s<3.) { col=mix(c,d,smoothstep(0.7,1.,k)); }
  else if (s<4.) { col=mix(d,e,smoothstep(0.7,1.,k)); }
  else { col=e; }
  return col;
}

@fragment fn fs_main(in:Sprig, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  let h = in.world.w;
  let p = in.world.xyz;
  var n = normalize(in.normal.xyz);
  let eyeDir = normalize(view.eye-p);
  if (dot(n,eyeDir)<0.) { n=-n; }
  // Polyp texture: a cellular bump field gives every surface fine, light-catching detail.
  let cells = reefNoise(p*38.)*0.6+reefNoise(p*91.)*0.4;
  let grain = reefNoise(p*7.)*0.5+reefNoise(p*15.)*0.3;
  n = normalize(n+0.35*(vec3f(reefNoise(p*41.+3.1),reefNoise(p*41.+7.7),reefNoise(p*41.+1.3))-0.5));
  var albedo = coralPigment(h)*(0.75+0.5*cells);
  albedo = mix(vec3f(dot(albedo,vec3f(0.3,0.5,0.2))),albedo,1.35);
  var wrap = 0.35;
  if (h<0.) {
    // Base rock: limestone under turf algae and coralline crust.
    let turf = smoothstep(0.35,0.75,reefNoise(p*3.1)+0.3*n.y);
    albedo = mix(vec3f(0.34,0.30,0.27),vec3f(0.24,0.22,0.13),turf*0.7)*(0.7+0.6*grain);
    albedo = mix(albedo,vec3f(0.55,0.30,0.36),0.5*smoothstep(0.5,0.8,reefNoise(p*5.3+9.)));
    wrap = 0.1;
  }
  // Crevices and the lower parts of a colony see less of the sky.
  let ao = clamp(exp(-0.64*in.normal.w)*(0.55+0.45*smoothstep(-0.2,1.6,p.y))*(0.7+0.3*cells),0.,1.);
  let dist = length(view.eye-p);
  let shadow = reefShadow(shadowMap,shadowCompare,shadowDepths,p,n);
  let caustic = reefCaustics(p,view.time,smoothstep(6.,26.,dist));
  var col = reefDiffuse(p,n,albedo,shadow*caustic,ao,wrap,view.light);
  // Light through thin tips (fake subsurface): strongest looking towards the sun.
  let back = pow(max(dot(-eyeDir,REEF_SUN),0.),3.)*0.25*select(1.,0.,h<0.);
  col += albedo*albedo*reefSunAt(p,view.light)*back*shadow;
  return vec4f(col,dist);
}
