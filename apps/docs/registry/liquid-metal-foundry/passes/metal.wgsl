import { foundryCasting } from "../foundry.wgsl";
import { sdfOperatorsNormalTetra, sdfOperatorsSmoothUnion, sdfOperatorsSphere } from "../../sdf-operators/sdf-operators.wgsl";
import { SphereTracingOptions, sphereTracingStart, sphereTracingStep } from "../../sphere-tracing/sphere-tracing.wgsl";

struct View {
  size: vec2f, phase: f32, core: f32, open: f32, braid: f32, melt: f32,
  heat: f32, turn: f32, roll: f32, yaw: f32, pitch: f32, drops: array<vec4f,8>,
}
@group(0) @binding(0) var<uniform> view: View;

fn spin(a: f32) -> mat2x2f {
  let c = cos(a);
  let s = sin(a);
  return mat2x2f(c,s,-s,c);
}

fn field(p: vec3f) -> f32 {
  var d = 12.0;
  if (view.core>0.0 && view.melt<1.0) {
    let swell = 0.038*(1.0-view.braid)*sin(5.0*p.y+view.phase*6.0)*cos(4.0*p.x+3.0*p.z);
    d = foundryCasting(p,view.open,view.braid,view.melt)+1.01*(1.0-view.core)+swell;
  }
  if (view.drops[0].w>0.0) {
    for (var i=0; i<8; i++) {
      let bead = view.drops[i];
      let drop = sdfOperatorsSphere(p-bead.xyz,bead.w);
      d = sdfOperatorsSmoothUnion(d,drop,min(0.12+0.19*view.core*(1.0-view.melt),bead.w*1.4));
    }
  }
  return d*0.82;
}

fn normal(p: vec3f) -> vec3f {
  let e = vec2f(0.001,-0.001);
  return sdfOperatorsNormalTetra(vec4f(field(p+e.xxx),field(p+e.xyy),field(p+e.yxy),field(p+e.yyx)));
}

fn trace(o: vec3f, d: vec3f, options: SphereTracingOptions) -> f32 {
  var s = sphereTracingStart(options);
  while (!s.done) {
    s = sphereTracingStep(s,options,field(o+s.t*d));
  }
  return select(-1.0,s.t,s.hit);
}

// An overhead silk, a pair of narrow strip lights and a furnace below the work.
fn studio(d: vec3f) -> vec3f {
  let y = d.y+0.28*d.x;
  var c = vec3f(0.006,0.009,0.016);
  let silk = smoothstep(0.29,0.38,y)*(1.0-smoothstep(0.36,1.12,y));
  c += vec3f(1.55,1.83,2.05)*silk*(0.55+0.45*d.z);
  c += vec3f(0.22,0.28,0.36)*smoothstep(0.6,1.0,y);
  let strip = abs(d.x+0.31*d.y+0.62*d.z);
  c += vec3f(3.7,4.1,4.7)*(1.0-smoothstep(0.055,0.09,strip))*smoothstep(-0.72,0.29,d.y);
  let rim = abs(d.z+0.54+0.36*d.x);
  c += vec3f(1.8,2.9,4.8)*(1.0-smoothstep(0.025,0.058,rim));
  let window = abs(d.x-0.52*d.y-0.64*d.z);
  let box = (1.0-smoothstep(0.07,0.31,window))*smoothstep(-0.52,0.37,y);
  c += vec3f(1.4,1.5,1.65)*box*smoothstep(-0.8,0.2,d.x);
  let floor = smoothstep(0.04,0.44,-y)*(1.0-smoothstep(0.46,0.81,-y));
  c += vec3f(0.37,0.42,0.5)*floor*(0.64-0.35*d.x);
  let heat = abs(y+0.74+0.12*d.z);
  c += vec3f(3.6,0.37,0.022)*exp(-26.0*heat)*smoothstep(-0.86,0.7,d.x);
  c += vec3f(0.21,0.042,0.012)*smoothstep(0.68,1.0,-d.y);
  return c;
}

fn furnace(p: vec3f) -> vec3f {
  let seam = abs(length(p.xy)-view.open+0.22*sin(3.0*p.y+view.phase*5.0));
  let hot = view.heat*(0.06+exp(-10.0*seam));
  return vec3f(5.5,0.49,0.016)*hot + vec3f(3.7,1.85,0.24)*hot*hot*hot;
}

fn photograph(uv: vec2f, basis: mat3x3f) -> vec3f {
  let eye = basis*vec3f(0,0,7);
  let ray = basis*normalize(vec3f(uv,-7));
  let t = trace(eye,ray,SphereTracingOptions(4.4,10.0,0.00036,0.0,1.15,128u));
  if (t<0.0) {
    let backlight = uv-vec2f(-0.64,0.43);
    let haze = exp(-0.64*dot(backlight,backlight));
    let ember = uv-vec2f(0.97,-0.6);
    return vec3f(0.009,0.012,0.021)+vec3f(0.057,0.083,0.12)*haze
      +vec3f(0.064,0.021,0.009)*exp(-1.3*dot(ember,ember));
  }
  let p = eye+t*ray;
  let n = normal(p);
  let r = reflect(ray,n);
  let world = transpose(basis);
  var light = studio(world*r);
  let origin = p+0.004*n;
  let second = trace(origin,r,SphereTracingOptions(0.006,4.6,0.001,0.0,1.0,50u));
  if (second>0.0) {
    let q = origin+second*r;
    let bounce = 0.42*studio(world*reflect(r,normal(q)))+furnace(q);
    light = mix(bounce,light,smoothstep(0.9,2.6,second));
  }
  let fresnel = pow(1.0-saturate(dot(n,-ray)),5.0);
  let chrome = mix(vec3f(0.78,0.83,0.89),vec3f(1),fresnel);
  // Soften the sharpest reflected strips while the liquid is hot.
  let emission = furnace(p);
  light *= 1.0-0.76*smoothstep(0.4,2.5,emission.r);
  return chrome*light+emission+vec3f(0.16,0.26,0.42)*fresnel;
}

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let tilt = spin(-view.roll);
  let yaw = spin(view.turn);
  let axis = vec3f(yaw[0].x,0,yaw[0].y);
  let up = vec3f(0,1,0);
  let model = mat3x3f(axis*tilt[0].x+up*tilt[0].y,axis*tilt[1].x+up*tilt[1].y,cross(axis,up));
  // Orbit in screen space, independent of the casting's animated rotation.
  let right = vec3f(cos(view.yaw),0,-sin(view.yaw));
  let back = cross(right,up)*cos(view.pitch)+up*sin(view.pitch);
  let basis = model*mat3x3f(right,cross(back,right),back);
  let zoom = 0.65*view.core*(1.0-view.open);
  let pitch = (4.24-zoom)/min(view.size.x,view.size.y);
  let uv = (frag.xy-view.size*0.5)*vec2f(pitch,-pitch);
  var sum = vec3f(0);
  let offsets = array<vec2f,4>(vec2f(-3,1),vec2f(1,3),vec2f(3,-1),vec2f(-1,-3));
  for (var i=0; i<4; i++) {
    sum += photograph(uv+offsets[i]*(pitch/8.0),basis);
  }
  return vec4f(sum*0.25,1);
}
