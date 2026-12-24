import { temporalReprojectionAaYCoCg, temporalReprojectionAaRgb } from "../../temporal-reprojection-aa/temporal-reprojection-aa.wgsl";
import { pcgHash, pcgHashToUnit } from "../../pcg-hash/pcg-hash.wgsl";
import { misHalf, misSqueeze, misExpand } from "../scene.wgsl";

struct Average { size: vec2f, frames: f32, known: u32, frame: u32 }
@group(0) @binding(0) var colour: texture_2d<f32>;
@group(0) @binding(1) var alone: texture_2d<f32>;
@group(0) @binding(2) var motion: texture_2d<f32>;
@group(0) @binding(3) var before: texture_2d<f32>;
@group(0) @binding(4) var between: sampler;
@group(0) @binding(5) var picture: texture_storage_2d<rgba16float,write>;
@group(0) @binding(6) var<uniform> average: Average;
@group(0) @binding(7) var softer: texture_2d<f32>;

// The last picture between its pixels, sharper than a plain blend: a cubic through
// sixteen of them, read as five blends. The four corners hardly count and are left out.
// A cubic undershoots beside something bright. Squeezed first, a lamp leaves no dark ring.
fn remembered(at: vec2f) -> vec3f {
  let corner = floor(at-.5)+.5;
  let f = at-corner;
  let w0 = f*(-.5+f*(1.-.5*f));
  let w1 = 1.+f*f*(-2.5+1.5*f);
  let w2 = f*(.5+f*(2.-1.5*f));
  let w3 = f*f*(-.5+.5*f);
  let w = array<vec2f,3>(w0,w1+w2,w3);
  let p = array<vec2f,3>((corner-1.)/average.size,(corner+w2/(w1+w2))/average.size,(corner+2.)/average.size);
  var sum = vec4f(0.);
  for (var k = 0; k < 3; k++) {
    sum += w[k].x*w[1].y*vec4f(misSqueeze(textureSampleLevel(before,between,vec2f(p[k].x,p[1].y),0.).rgb),1.);
    if (k == 1) { continue; }
    sum += w[1].x*w[k].y*vec4f(misSqueeze(textureSampleLevel(before,between,vec2f(p[1].x,p[k].y),0.).rgb),1.);
  }
  return max(sum.rgb/sum.a,vec3f(0.));
}

// Average the picture itself over a few frames. Each looks through a different point of
// every pixel, so silhouettes and thin lines come out smooth while everything moves.
@compute @workgroup_size(8,8) fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let size = vec2i(average.size);
  let pixel = vec2i(id.xy);
  if (any(pixel >= size)) { return; }
  let own = textureLoad(colour,pixel,0).xyz;
  // An edge moves with whatever is in front. The past may only hold colours between the
  // least and the most that this frame alone finds around here.
  var front = -1.;
  var step = vec2f(0.);
  var low = vec3f(1e9);
  var high = vec3f(-1e9);
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let q = clamp(pixel+vec2i(x,y),vec2i(0),size-1);
      let c = textureLoad(alone,q,0);
      if (c.w > front) { front = c.w; step = textureLoad(motion,q,0).xy; }
      let s = textureLoad(softer,q,0).xyz;
      low = min(low,min(c.xyz,s));
      high = max(high,max(c.xyz,s));
    }
  }
  var shown = own;
  let at = vec2f(pixel)+.5+step;
  if (average.known != 0u && all(at > vec2f(0.)) && all(at < average.size)) {
    var past = vec3f(0.);
    if (dot(step,step) > 1e-6) { past = remembered(at); } else { past = misSqueeze(textureLoad(before,vec2i(at),0).rgb); }
    past = clamp(temporalReprojectionAaYCoCg(past),low,high);
    shown = mix(past,own,1./average.frames);
  }
  let dither = pcgHashToUnit(pcgHash((id.x+id.y*u32(size.x)) ^ pcgHash(average.frame)));
  let linear = min(misExpand(max(temporalReprojectionAaRgb(shown),vec3f(0.))),vec3f(6e4));
  textureStore(picture,pixel,vec4f(misHalf(linear,dither),1.));
}
