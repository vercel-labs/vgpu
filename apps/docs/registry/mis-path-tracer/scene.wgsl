import { octEncode, octDecode } from "../octahedral-encoding/octahedral-encoding.wgsl";

export struct MisCorner { point: vec3f, u: f32, normal: vec3f, v: f32 }
export struct MisSurface {
  world: mat4x4f,
  colour: vec3f, roughness: f32,
  emission: vec3f, metal: f32,
  base: u32, count: u32, frequency: f32, slope: f32,
  // Emitters only: where the running share of this mesh's area starts, and how open
  // the mesh is, from 0 for a closed bulb to 1 for a flat panel. Negative when the
  // triangles wind inwards.
  areas: u32, openness: f32,
  // One byte each for the colour, finish and relief layer plus one, zero for none.
  // An emitter keeps its place in the list of lights here instead.
  maps: u32, tiling: f32,
  brushed: f32, spare0: f32, spare1: f32, spare2: f32,
}
export const MIS_NOTHING = 0xffffffffu;

// The same lens as misCameraRay, both ways. Positions are in pixels from the top left.
export struct MisEye { eye: vec3f, scale: f32, aim: vec3f, jitter: vec2f, size: vec2f }
fn eyeBasis(e: MisEye) -> mat3x3f {
  let f = normalize(e.aim-e.eye);
  let r = normalize(cross(f,vec3f(0.,1.,0.)));
  return mat3x3f(r,cross(r,f),f);
}
export fn misEyeRay(e: MisEye, position: vec2f) -> vec3f {
  let xy = (position-.5*e.size)*(2.*e.scale/e.size.y);
  return normalize(eyeBasis(e)*vec3f(xy.x,-xy.y,1.));
}
// The third value is the distance in front of the eye, negative behind it.
export fn misEyeProject(e: MisEye, point: vec3f) -> vec3f {
  let v = transpose(eyeBasis(e))*(point-e.eye);
  let xy = vec2f(v.x,-v.y)/max(v.z,1e-6);
  return vec3f(xy*(e.size.y/(2.*e.scale))+.5*e.size,v.z);
}
// For the rasterizer. Depth is one at a thousandth of a unit and zero at infinity.
export fn misEyeClip(e: MisEye, point: vec3f) -> vec4f {
  let v = transpose(eyeBasis(e))*(point-e.eye);
  let shift = (vec2f(1.)-2.*e.jitter)/e.size;
  let x = v.x*e.size.y/(e.scale*e.size.x)+shift.x*v.z;
  return vec4f(x,v.y/e.scale-shift.y*v.z,.001,v.z);
}

// Where a ray crosses the plane of a triangle: distance, and the weights of b and c.
// The rasterizer already decided that it is inside, so clamp what rounding leaves over.
export fn misOnTriangle(eye: vec3f, ray: vec3f, a: vec3f, b: vec3f, c: vec3f) -> vec3f {
  let e = b-a;
  let f = c-a;
  let p = cross(ray,f);
  let scale = 1./select(dot(e,p),1e-20,abs(dot(e,p)) < 1e-20);
  let t = eye-a;
  let q = cross(t,e);
  let u = clamp(dot(t,p)*scale,0.,1.);
  return vec3f(max(dot(f,q)*scale,1e-4),u,clamp(dot(ray,q)*scale,0.,1.-u));
}

// Light that reached a surface, before the surface coloured it. Matte light and
// reflections are kept apart: one stays in place, the other slides as the eye moves.
export struct MisLight { matte: vec3f, glossy: vec3f, roughness: f32 }
export fn misPackLight(l: MisLight) -> vec4u {
  let a = clamp(l.matte,vec3f(0.),vec3f(60000.));
  let b = clamp(l.glossy,vec3f(0.),vec3f(60000.));
  return vec4u(pack2x16float(a.xy),pack2x16float(vec2f(a.z,b.x)),pack2x16float(b.yz),bitcast<u32>(l.roughness));
}
export fn misUnpackLight(v: vec4u) -> MisLight {
  let a = unpack2x16float(v.y);
  return MisLight(vec3f(unpack2x16float(v.x),a.x),vec3f(a.y,unpack2x16float(v.z)),bitcast<f32>(v.w));
}
// How much a surface returns of matte light and of reflections, near enough to divide
// by when light is stored and to multiply with when it is used.
export struct MisTint { matte: vec3f, glossy: vec3f }
export fn misTint(colour: vec3f, metal: f32) -> MisTint { return MisTint(colour*(1.-metal),mix(vec3f(.04),colour,metal)); }

// Round to a half float, up or down by chance. A GPU may always round down on its own,
// and a long average would drift darker with every store. dither is random from 0 to 1.
export fn misHalf(v: vec3f, dither: f32) -> vec3f {
  let step = ldexp(vec3f(1.),max(frexp(v).exp-11,vec3i(-24)));
  return floor(v/step+dither)*step;
}

// What a traced pixel sees: distance along its ray, the part, and the normal without
// and with fine relief.
export struct MisPoint { distance: f32, id: u32, smoothNormal: vec3f, normal: vec3f }
export fn misPackPoint(p: MisPoint) -> vec4u {
  return vec4u(bitcast<u32>(p.distance),p.id,pack2x16snorm(octEncode(p.smoothNormal)),pack2x16snorm(octEncode(p.normal)));
}
export fn misUnpackPoint(v: vec4u) -> MisPoint {
  return MisPoint(bitcast<f32>(v.x),v.y,octDecode(unpack2x16snorm(v.z)),octDecode(unpack2x16snorm(v.w)));
}

// A normal carried along by a matrix that moves points. It has to stay upright on what a
// stretch or shear does to the surface, which a direction would not.
export fn misTurned(m: mat4x4f, normal: vec3f) -> vec3f {
  let x = cross(m[1].xyz,m[2].xyz);
  let n = x*normal.x+cross(m[2].xyz,m[0].xyz)*normal.y+cross(m[0].xyz,m[1].xyz)*normal.z;
  return normalize(select(n,-n,dot(x,m[0].xyz) < 0.));
}

export fn misLuma(c: vec3f) -> f32 { return dot(c,vec3f(.2126,.7152,.0722)); }
// Average what a display would show, not raw light: one bright sample would otherwise
// hold an edge jagged for as long as it stays in the average.
export fn misSqueeze(c: vec3f) -> vec3f { return c/(1.+misLuma(c)); }
export fn misExpand(c: vec3f) -> vec3f { return c/max(1.-misLuma(c),1e-4); }

export fn misDecoded(c: vec3f, encoded: bool) -> vec3f {
  if (!encoded) { return c; }
  return select(c/12.92,pow((c+.055)/1.055,vec3f(2.4)),c > vec3f(.04045));
}
