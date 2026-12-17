import { ReefView, reefRay, reefGroundOcclusion, reefShadow, reefCaustics, reefDiffuse, reefSunAt, reefAmbientAt, reefWater, reefNoise, reefSurfaceNormal, REEF_SURFACE, REEF_SUN, REEF_SKY_COLOUR, REEF_SUN_COLOUR } from "../reef.wgsl";
@group(0) @binding(0) var<storage,read> view: ReefView;
@group(0) @binding(1) var<storage,read> sediment: array<vec4f>;
@group(0) @binding(2) var shadowMap: texture_depth_2d;
@group(0) @binding(3) var shadowCompare: sampler_comparison;
@group(0) @binding(4) var shadowDepths: texture_2d<f32>;
fn sandAt(p:vec2u) -> f32 { return sediment[128u*p.y+p.x].z; }
fn suspendedSand(p:vec2f) -> f32 {
  let uv = (p-vec2f(7,6))*8.;
  if (any(uv<vec2f(0)) || any(uv>=vec2f(127))) { return 0.; }
  let a = vec2u(uv);
  let t = fract(uv);
  return mix(mix(sandAt(a),sandAt(a+vec2u(1,0)),t.x),mix(sandAt(a+vec2u(0,1)),sandAt(a+1u),t.x),t.y);
}
// Height of the sand ripples (metres): wind-free wave ripples, crests across the channel, plus mounds.
fn sandHeight(x: vec2f) -> f32 {
  let warp = x+0.6*vec2f(reefNoise(vec3f(x*0.35,1.)),reefNoise(vec3f(x*0.35,7.)));
  let crest = 1.-abs(sin(warp.y*5.2+0.8*sin(warp.x*0.9)));
  return 0.028*crest*crest+0.09*reefNoise(vec3f(x*0.6,3.))+0.006*reefNoise(vec3f(x*9.,5.));
}
@vertex fn vs_main(@builtin(vertex_index) i:u32) -> @builtin(position) vec4f {
  return vec4f(array<vec2f,3>(vec2f(-1,-1),vec2f(-1,3),vec2f(3,-1))[i],0.999,1);
}
@fragment fn fs_main(@builtin(position) frag:vec4f) -> @location(0) vec4f {
  let d = reefRay(view,frag.xy);
  if (d.y < -0.002 && view.eye.y > 0.) {
    let t = -view.eye.y/d.y;
    let p = view.eye+d*t;
    let e = 0.02;
    let h0 = sandHeight(p.xz);
    let n = normalize(vec3f(h0-sandHeight(p.xz+vec2f(e,0)),e,h0-sandHeight(p.xz+vec2f(0,e))));
    let channel = 1.-smoothstep(1.,6.,abs(p.x-15.+sin(p.z)));
    // Coral sand in the channel, darker rubble and turf towards the reef banks.
    let speck = reefNoise(vec3f(p.xz*55.,0.))*0.5+reefNoise(vec3f(p.xz*13.,2.))*0.5;
    let sand = vec3f(0.66,0.61,0.50)*(0.82+0.3*speck);
    let rubble = mix(vec3f(0.25,0.24,0.20),vec3f(0.14,0.17,0.10),reefNoise(vec3f(p.xz*1.7,4.)))*(0.7+0.6*speck);
    let albedo = mix(rubble,sand,channel);
    let shadow = reefShadow(shadowMap,shadowCompare,shadowDepths,vec3f(p.x,h0,p.z),n);
    let caustic = reefCaustics(p,view.time,smoothstep(10.,40.,t)+0.25*smoothstep(0.98,0.3,abs(d.y)*3.));
    // Ambient occlusion near the banks: the reef walls hide part of the sky.
    let ao = (0.6+0.4*channel)*reefGroundOcclusion(shadowDepths,vec3f(p.x,h0,p.z));
    var col = reefDiffuse(p,n,albedo,shadow*caustic*mix(1.,ao,0.5),ao,0.,view.light);
    // Sand stirred up by the shark: a lit, scattering cloud over the bed.
    var density = 0.;
    for (var layer=1; layer<=12; layer++) {
      let q = p+d*(0.235*f32(layer)/d.y);
      density += 0.25*suspendedSand(q.xz)*(1.-smoothstep(1.5,5.,distance(q.xz,view.predator.xz)));
    }
    let cloudAt = p+vec3f(0,0.8,0);
    let cloud = vec3f(0.85,0.78,0.62)*(reefSunAt(cloudAt,view.light)*0.45+reefAmbientAt(cloudAt,vec3f(0,1,0),view.light));
    col = mix(col,cloud,0.9*(1.-exp(-1.4*density)));
    return vec4f(col,t);
  }
  if (d.y > 0.002) {
    // The surface from below: Snell's window inside 48.6 degrees, total internal reflection outside.
    let t = (REEF_SURFACE-view.eye.y)/d.y;
    let p = view.eye+d*t;
    let n = reefSurfaceNormal(p.xz*0.5,view.time);
    let cosI = dot(d,n);
    let k = 1.-1.333*1.333*(1.-cosI*cosI);
    var col: vec3f;
    if (k>0.) {
      let out = normalize(1.333*d-(1.333*cosI-sqrt(k))*n);
      let sky = mix(vec3f(0.55,0.75,0.95),vec3f(1.1,1.2,1.25),out.y);
      let sun = pow(max(dot(out,normalize(vec3f(REEF_SUN.x*0.6,1.,REEF_SUN.z*0.6))),0.),400.)*40.;
      let edge = smoothstep(0.,0.25,k);
      col = mix(reefWater(reflect(d,n),view.light),(sky+sun)*view.light*1.6,edge);
    } else {
      col = reefWater(reflect(d,n),view.light)*0.6;
    }
    return vec4f(col,t);
  }
  return vec4f(0,0,0,1e4);
}
