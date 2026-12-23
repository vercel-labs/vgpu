import { filmicToneCurvesPbrNeutral } from "../filmic-tone-curves/filmic-tone-curves.wgsl";
import { pcgHash3d } from "../pcg-hash/pcg-hash.wgsl";
import { misSqueeze, misExpand } from "./scene.wgsl";

export struct MisFilm { size: vec2u, exposure: f32, srgb: u32 }

// Linear light to a displayable colour: tone curve, a touch of falloff toward the corners,
// and noise too fine to see that keeps slow gradients from breaking into rings.
export fn misFilm(radiance: vec3f, position: vec2f, film: MisFilm) -> vec4f {
  let uv = position/vec2f(film.size)-.5;
  let linear = saturate(filmicToneCurvesPbrNeutral(max(radiance,vec3f(0.))*film.exposure))*(1.-.36*dot(uv,uv));
  let encoded = select(12.92*linear,1.055*pow(linear,vec3f(1./2.4))-.055,linear>vec3f(.0031308));
  let noise = (vec3f(pcgHash3d(vec3u(vec2u(position),7u)) >> vec3u(8u))/16777216.-.5)/255.;
  if (film.srgb != 0u) { return vec4f(encoded+noise,1.); }
  let slope = 1.055/2.4*pow(max(linear,vec3f(.0031308)),vec3f(1./2.4-1.));
  return vec4f(linear+noise/slope,1.);
}

// The picture at this place on the display. One of the same size is read as it is. A
// smaller one is scaled with a cubic through sixteen pixels, read as five blends, which
// keeps edges crisper than a plain blend. Squeezed first, a lamp leaves no dark ring.
export fn misPicture(picture: texture_2d<f32>, between: sampler, position: vec2f, shown: vec2u) -> vec3f {
  let size = vec2f(textureDimensions(picture));
  if (all(size == vec2f(shown))) { return textureLoad(picture,vec2i(position),0).rgb; }
  let at = position*size/vec2f(shown);
  let corner = floor(at-.5)+.5;
  let f = at-corner;
  let w0 = f*(-.5+f*(1.-.5*f));
  let w1 = 1.+f*f*(-2.5+1.5*f);
  let w2 = f*(.5+f*(2.-1.5*f));
  let w3 = f*f*(-.5+.5*f);
  let w = array<vec2f,3>(w0,w1+w2,w3);
  let p = array<vec2f,3>((corner-1.)/size,(corner+w2/(w1+w2))/size,(corner+2.)/size);
  var sum = vec4f(0.);
  for (var k = 0; k < 3; k++) {
    sum += w[k].x*w[1].y*vec4f(misSqueeze(textureSampleLevel(picture,between,vec2f(p[k].x,p[1].y),0.).rgb),1.);
    if (k == 1) { continue; }
    sum += w[1].x*w[k].y*vec4f(misSqueeze(textureSampleLevel(picture,between,vec2f(p[1].x,p[k].y),0.).rgb),1.);
  }
  return misExpand(max(sum.rgb/sum.a,vec3f(0.)));
}
