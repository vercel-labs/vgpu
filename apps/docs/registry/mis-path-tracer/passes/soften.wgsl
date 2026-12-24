import { ggxAlphaFromRoughness } from "../../ggx-microfacet-brdf/ggx-microfacet-brdf.wgsl";
import { MisEye, MIS_NOTHING, MisLight, misUnpackLight, misPackLight, misUnpackPoint, misEyeRay } from "../scene.wgsl";

override spacing: i32 = 1;
@group(0) @binding(0) var source: texture_2d<u32>;
@group(0) @binding(1) var points: texture_2d<u32>;
@group(0) @binding(2) var result: texture_storage_2d<rgba32uint,write>;
@group(0) @binding(3) var<uniform> eye: MisEye;

fn place(q: vec2i, distance: f32) -> vec3f { return misEyeRay(eye,vec2f(q)+eye.jitter)*distance; }

// Share the light of this one frame between neighbours on the same surface, always by
// the same amount. Averages over time are never blurred, so detail in them is safe.
@compute @workgroup_size(8,8) fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let size = vec2i(eye.size);
  let pixel = vec2i(id.xy);
  if (any(pixel >= size)) { return; }
  let own = misUnpackLight(textureLoad(source,pixel,0));
  let point = misUnpackPoint(textureLoad(points,pixel,0));
  if (point.id == MIS_NOTHING) {
    textureStore(result,pixel,misPackLight(own));
    return;
  }
  let position = place(pixel,point.distance);
  // A finish blurs what it reflects across a cone. Stay inside it: closely for grain,
  // which should survive, more loosely for the bend of the part itself.
  let alpha = ggxAlphaFromRoughness(max(.05,own.roughness));
  let sharp = clamp(vec2f(7.,2.)/(alpha*alpha),vec2f(40.,20.),vec2f(20000.,8000.));
  // One ray already finds what a mirror shows. Blurring it would only lose the picture.
  let share = smoothstep(.004*f32(spacing),.02*f32(spacing),alpha);
  var matte = own.matte;
  var glossy = own.glossy;
  var weights = vec2f(1.);
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      if (x == 0 && y == 0) { continue; }
      let q = pixel+vec2i(x,y)*spacing;
      if (any(q < vec2i(0)) || any(q >= size)) { continue; }
      let other = misUnpackPoint(textureLoad(points,q,0));
      if (other.id == MIS_NOTHING) { continue; }
      let l = misUnpackLight(textureLoad(source,q,0));
      let near = select(.35,.59,x == 0 || y == 0);
      let plane = abs(dot(place(q,other.distance)-position,point.smoothNormal))/(.001*point.distance*(1.+.25*f32(spacing)));
      let bend = other.smoothNormal-point.smoothNormal;
      let w = near*exp2(-plane*plane-24.*dot(bend,bend));
      matte += w*l.matte;
      weights.x += w;
      if (other.id == point.id) {
        let relief = (other.normal-other.smoothNormal)-(point.normal-point.smoothNormal);
        let g = share*near*exp2(-plane*plane-sharp.x*dot(relief,relief)-sharp.y*dot(bend,bend));
        glossy += g*l.glossy;
        weights.y += g;
      }
    }
  }
  textureStore(result,pixel,misPackLight(MisLight(matte/weights.x,glossy/weights.y,own.roughness)));
}
