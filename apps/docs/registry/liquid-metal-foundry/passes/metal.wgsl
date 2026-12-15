import { foundryMetal } from "../foundry.wgsl";
import { sdfOperatorsNormalTetra } from "../../sdf-operators/sdf-operators.wgsl";
import { SphereTracingOptions, sphereTracingStart, sphereTracingStep } from "../../sphere-tracing/sphere-tracing.wgsl";

struct View { size: vec2f, phase: f32, spacing: f32, punch: f32, turn: f32 }
@group(0) @binding(0) var<uniform> view: View;

fn spin(a: f32) -> mat2x2f {
  let c = cos(a);
  let s = sin(a);
  return mat2x2f(c,s,-s,c);
}

// Bend the two sides in opposite directions so the strip lights cross the neck.
fn bent(p: vec3f) -> vec3f {
  let angle = 0.38*p.x+0.19*sin(view.phase*2.0);
  let twist = spin(angle)*p.yz;
  let flow = 0.017*sin(5.0*p.y+3.0*p.x+2.0*view.phase)*cos(4.0*p.z+view.phase);
  return vec3f(p.x+flow,twist.x,twist.y+flow);
}

fn field(p: vec3f) -> f32 {
  let q = bent(p);
  let metal = foundryMetal(q,view.spacing,view.punch);
  let u = abs(p.x)-view.spacing;
  let floatY = 0.08*sin(view.phase*3.0);
  let a = length(vec3f(u-0.84,p.y-0.76-floatY,p.z-0.15))-select(0.123,0.075,p.x<0.0);
  let b = length(vec3f(u-1.04,p.y+0.35+floatY,p.z+0.24))-select(0.041,0.071,p.x<0.0);
  let c = length(p-vec3f(-0.42,1.0+floatY,0.47))-0.051;
  let d = length(p-vec3f(0.56,-1.1+floatY,0.12))-0.092;
  let e = length(p-vec3f(0.87,-1.19+floatY,-0.14))-0.027;
  let f = length(p-vec3f(-view.spacing-0.65,0.88-floatY,0.32))-0.035;
  return min(min(0.68*metal,min(e,f)),min(min(a,b),min(c,d)));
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
  let q = bent(p);
  let radius = length(vec2f(abs(q.x)-view.spacing,q.y));
  let front = max(0.0,1.5-3.0*view.punch);
  let r = length(vec2f(radius,min(0.0,q.z-front)));
  let hot = smoothstep(0.04,0.32,view.punch)*exp(-23.0*max(0.0,r-0.29));
  return vec3f(5.5,0.49,0.016)*hot + vec3f(3.7,1.85,0.24)*hot*hot*hot;
}

fn photograph(uv: vec2f, basis: mat3x3f) -> vec3f {
  let eye = basis*vec3f(0,0,7);
  let ray = basis*normalize(vec3f(uv,-7));
  let t = trace(eye,ray,SphereTracingOptions(4.4,10.0,0.00036,0.0,1.1,90u));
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
  let second = trace(origin,r,SphereTracingOptions(0.006,4.6,0.001,0.0,1.0,36u));
  if (second>0.0) {
    let q = origin+second*r;
    let bounce = 0.42*studio(world*reflect(r,normal(q)))+furnace(q);
    light = mix(bounce,light,smoothstep(0.9,2.6,second));
  }
  let fresnel = pow(1.0-saturate(dot(n,-ray)),5.0);
  let chrome = mix(vec3f(0.78,0.83,0.89),vec3f(1),fresnel);
  // Soften the sharpest reflected strips across the hot, rougher inside walls.
  let emission = furnace(p);
  light *= 1.0-0.76*smoothstep(0.4,2.5,emission.r);
  return chrome*light+emission+vec3f(0.16,0.26,0.42)*fresnel;
}

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  // Roll the composition toward the long axis of a portrait canvas.
  let portrait = smoothstep(1.0,1.55,view.size.y/view.size.x);
  let tilt = spin(-0.39-0.84*portrait-0.1*sin(view.phase));
  let yaw = spin(view.turn);
  let axis = vec3f(yaw[0].x,0,yaw[0].y);
  let up = vec3f(0,1,0);
  let basis = mat3x3f(axis*tilt[0].x+up*tilt[0].y,axis*tilt[1].x+up*tilt[1].y,cross(axis,up));
  let span = mix(vec2f(5.1,3.25),vec2f(3.6,5.15),portrait);
  let pitch = max(span.x/view.size.x,span.y/view.size.y);
  let uv = (frag.xy-view.size*0.5)*vec2f(pitch,-pitch);
  var sum = vec3f(0);
  let offsets = array<vec2f,4>(vec2f(-3,1),vec2f(1,3),vec2f(3,-1),vec2f(-1,-3));
  for (var i=0; i<4; i++) {
    sum += photograph(uv+offsets[i]*(pitch/8.0),basis);
  }
  return vec4f(sum*0.25,1);
}
