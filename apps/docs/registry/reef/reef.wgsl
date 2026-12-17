export struct ReefView { eye: vec3f, time: f32, predator: vec4f, size: vec2f, light: f32, large: u32, focus: vec3f, pad: f32 }
export struct ReefVertex { point: vec4f, normal: vec4f }
export fn reefBasis(view: ReefView) -> mat3x3f {
  let forward = normalize(view.focus-view.eye);
  let right = normalize(cross(forward,vec3f(0,1,0)));
  return mat3x3f(right,cross(right,forward),forward);
}
export fn reefLens(view: ReefView) -> vec2f {
  return vec2f(view.size.x/view.size.y,1.)*0.455;
}
export fn reefClip(view: ReefView, p: vec3f) -> vec4f {
  let q = transpose(reefBasis(view))*(p-view.eye);
  return vec4f(q.xy/reefLens(view),q.z-0.08,q.z);
}
// Direction through a pixel, `frag` in framebuffer pixels.
export fn reefRay(view: ReefView, frag: vec2f) -> vec3f {
  let uv = frag/view.size*2.-1.;
  return normalize(reefBasis(view)*vec3f(uv*vec2f(1,-1)*reefLens(view),1));
}

// ---- One sun, seen through the water surface ------------------------------------------
// Direction towards the (refracted) sun. Light travels along -REEF_SUN, towards the default camera.
export const REEF_SUN = vec3f(-0.5038, 0.8263, -0.2519);
// Height of the water surface, metres above the sand.
export const REEF_SURFACE = 16.0;
// Extinction per metre of clear tropical water: red goes first.
export const REEF_EXTINCTION = vec3f(0.105, 0.052, 0.040);
// The sunlight path down is mostly through the clear upper layer: less loss per metre.
export const REEF_DOWN_EXTINCTION = vec3f(0.045, 0.024, 0.019);
// Radiance of the sun just under the surface and of the diffuse sky light at the surface.
export const REEF_SUN_COLOUR = vec3f(5.2, 4.9, 4.3);
export const REEF_SKY_COLOUR = vec3f(0.80, 1.05, 1.20);

// Sun radiance arriving at `p` after the path down from the surface.
export fn reefSunAt(p: vec3f, light: f32) -> vec3f {
  let path = max(REEF_SURFACE-p.y,0.)/REEF_SUN.y;
  return light*REEF_SUN_COLOUR*exp(-REEF_DOWN_EXTINCTION*path);
}
// Diffuse light from the bright water above and the dark water below, for a normal `n` at `p`.
export fn reefAmbientAt(p: vec3f, n: vec3f, light: f32) -> vec3f {
  let depth = max(REEF_SURFACE-p.y,0.);
  let down = REEF_SKY_COLOUR*exp(-REEF_DOWN_EXTINCTION*depth*1.3);
  let up = vec3f(0.012,0.06,0.075);
  return light*mix(up,down,0.5+0.5*n.y);
}
// Radiance of open water seen along `d` (what the fog converges to), around the eye depth.
export fn reefWater(d: vec3f, light: f32) -> vec3f {
  let height = smoothstep(-0.6,0.75,d.y);
  let deep = mix(vec3f(0.0004,0.005,0.024),vec3f(0.002,0.05,0.15),height);
  let glow = pow(max(dot(REEF_SUN,d),0.),5.)*vec3f(0.03,0.14,0.16);
  return light*(deep+glow);
}

// ---- Surface waves and the caustics they focus --------------------------------------
// A small sum of travelling waves. Returns the slope (xy) and the Hessian (zw: xx,yy; and
// the cross term in the third output) at a point of the surface plane.
struct ReefWaves { slope: vec2f, hxx: f32, hyy: f32, hxy: f32 }
export fn reefWaves(x: vec2f, t: f32) -> ReefWaves {
  var w = ReefWaves(vec2f(0),0.,0.,0.);
  var a = 0.30;
  var k = 1.1;
  var angle = 0.4;
  for (var i=0; i<9; i++) {
    let dir = vec2f(cos(angle),sin(angle));
    let kv = dir*k;
    // Deep-water dispersion: omega = sqrt(g k).
    let phase = dot(kv,x)-sqrt(9.81*k)*t*0.55+f32(i)*1.7;
    let s = sin(phase);
    let c = cos(phase);
    let amp = a/k;
    w.slope += amp*c*kv;
    w.hxx -= amp*s*kv.x*kv.x;
    w.hyy -= amp*s*kv.y*kv.y;
    w.hxy -= amp*s*kv.x*kv.y;
    a *= 0.83;
    k *= 1.37;
    angle += 2.399;
  }
  return w;
}
// Normal of the surface seen from below at `x`.
export fn reefSurfaceNormal(x: vec2f, t: f32) -> vec3f {
  let w = reefWaves(x,t);
  return normalize(vec3f(w.slope.x*0.35,1.,w.slope.y*0.35));
}
// Caustic irradiance factor (mean about 1) at `p`, from the waves the sun crossed on its way.
// The focusing is the Jacobian of the refracted ray map: 1 / |det(I + D H)|, D the depth below.
// `blur` (0..1) fades towards the mean where the pattern is finer than a pixel.
export fn reefCaustics(p: vec3f, t: f32, blur: f32) -> f32 {
  let depth = max(REEF_SURFACE-p.y,0.);
  let x = p.xz+REEF_SUN.xz/REEF_SUN.y*depth;
  let w = reefWaves(x,t);
  let focus = 0.065*depth;
  let jxx = 1.+focus*w.hxx;
  let jyy = 1.+focus*w.hyy;
  let jxy = focus*w.hxy;
  let det = abs(jxx*jyy-jxy*jxy);
  let c = min(1./max(det,0.06),5.);
  return mix(c,1.,clamp(blur,0.,1.));
}

// ---- Shadow map: orthographic, along the sun, over the whole patch --------------------
export const REEF_SHADOW_CENTRE = vec3f(15.,3.5,14.);
export const REEF_SHADOW_HALF = 17.5;
export const REEF_SHADOW_DEPTH = 26.;
fn reefShadowBasis() -> mat3x3f {
  let forward = -REEF_SUN;
  let right = normalize(cross(forward,vec3f(0,1,0)));
  return mat3x3f(right,cross(right,forward),forward);
}
// Light-space position: xy in [-1,1] over the map, z in [0,1] along the light.
export fn reefShadowSpace(p: vec3f) -> vec3f {
  let q = transpose(reefShadowBasis())*(p-REEF_SHADOW_CENTRE);
  return vec3f(q.xy/REEF_SHADOW_HALF,0.5+q.z/(2.*REEF_SHADOW_DEPTH));
}
export fn reefShadowClip(p: vec3f) -> vec4f {
  return vec4f(reefShadowSpace(p),1.);
}
// Texture coordinate and receiver depth of `p` in the shadow map.
export fn reefShadowCoord(p: vec3f) -> vec3f {
  let s = reefShadowSpace(p);
  return vec3f(s.x*0.5+0.5,0.5-s.y*0.5,s.z);
}

// ---- Shared hash ----------------------------------------------------------------------
export fn reefIgn(frag: vec2f) -> f32 {
  return fract(52.9829189*fract(dot(frag,vec2f(0.06711056,0.00583715))));
}
// Value noise in 3D, smooth, roughly in [0,1].
fn reefHash3(p: vec3f) -> f32 {
  let q = fract(p*0.3183099+vec3f(0.1,0.2,0.3))*17.;
  return fract(q.x*q.y*q.z*(q.x+q.y+q.z));
}
export fn reefNoise(p: vec3f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f*f*(3.-2.*f);
  return mix(mix(mix(reefHash3(i),reefHash3(i+vec3f(1,0,0)),u.x),mix(reefHash3(i+vec3f(0,1,0)),reefHash3(i+vec3f(1,1,0)),u.x),u.y),
             mix(mix(reefHash3(i+vec3f(0,0,1)),reefHash3(i+vec3f(1,0,1)),u.x),mix(reefHash3(i+vec3f(0,1,1)),reefHash3(i+vec3f(1,1,1)),u.x),u.y),u.z);
}

// ---- Lighting a surface -----------------------------------------------------------------
// Fraction of sunlight reaching `p`. The penumbra widens with the distance to the blocker (the sun's
// disc plus forward scattering in the water), so a school high above throws dappled shade, not dots.
// `depths` holds the same depths as `map` in a colour texture: compatibility-mode devices cannot
// textureLoad a depth texture, so the blocker search reads this copy.
export fn reefShadow(map: texture_depth_2d, cmp: sampler_comparison, depths: texture_2d<f32>, p: vec3f, n: vec3f) -> f32 {
  // Normal offset grows at grazing angles, where one texel spans more depth.
  let slope = 1.-abs(dot(n,REEF_SUN));
  let c = reefShadowCoord(p+n*(0.025+0.06*slope));
  if (any(c.xy<vec2f(0)) || any(c.xy>vec2f(1)) || c.z>1.) { return 1.; }
  let texel = 1./vec2f(textureDimensions(map));
  // Blocker search on a coarse ring.
  var blocker = 0.;
  var hits = 0.;
  for (var i=0; i<16; i++) {
    let a = f32(i)*2.39996+0.4;
    let uv = c.xy+vec2f(cos(a),sin(a))*texel*(2.+22.*sqrt((f32(i)+0.5)/16.));
    let z = textureLoad(depths,vec2i(clamp(uv,vec2f(0),vec2f(0.9999))*vec2f(textureDimensions(depths))),0).r;
    if (z<c.z-0.001) { blocker += z; hits += 1.; }
  }
  if (hits<0.5) { return 1.; }
  let gap = (c.z-blocker/hits)*2.*REEF_SHADOW_DEPTH;
  let radius = clamp(1.+gap*2.2,1.,14.);
  let z = c.z-0.0008;
  var lit = 0.;
  for (var i=0; i<12; i++) {
    let r = sqrt((f32(i)+0.5)/12.)*radius;
    let a = f32(i)*2.39996;
    lit += textureSampleCompareLevel(map,cmp,c.xy+vec2f(cos(a),sin(a))*r*texel,z);
  }
  return lit/12.;
}
// Sky occlusion near the ground, read from the shadow map as a height field: casters a little above
// the receiver, close by, hide part of the sky. The school is high and does not count.
export fn reefGroundOcclusion(depths: texture_2d<f32>, p: vec3f) -> f32 {
  let c = reefShadowCoord(p);
  if (any(c.xy<vec2f(0)) || any(c.xy>vec2f(1))) { return 1.; }
  let dims = vec2f(textureDimensions(depths));
  var hidden = 0.;
  for (var i=0; i<12; i++) {
    let r = 0.15+0.9*sqrt((f32(i)+0.5)/12.);
    let a = f32(i)*2.39996;
    let uv = c.xy+vec2f(cos(a),sin(a))*r/(2.*REEF_SHADOW_HALF);
    let z = textureLoad(depths,vec2i(clamp(uv,vec2f(0),vec2f(0.9999))*dims),0).r;
    let above = (c.z-z)*2.*REEF_SHADOW_DEPTH;
    hidden += smoothstep(0.05,0.5,above)*(1.-smoothstep(1.5,3.5,above))/(1.+r*1.5);
  }
  return clamp(1.-hidden*0.16,0.25,1.);
}
// Sun (with its visibility: shadow times caustics) plus sky light, on a diffuse surface.
export fn reefDiffuse(p: vec3f, n: vec3f, albedo: vec3f, sunVisible: f32, ao: f32, wrap: f32, light: f32) -> vec3f {
  let lambert = max((dot(n,REEF_SUN)+wrap)/(1.+wrap),0.);
  return albedo*(reefSunAt(p,light)*lambert*sunVisible+reefAmbientAt(p,n,light)*ao);
}
