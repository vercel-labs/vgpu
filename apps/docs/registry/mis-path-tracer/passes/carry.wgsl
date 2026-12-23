import { pcgHash, pcgHashToUnit } from "../../pcg-hash/pcg-hash.wgsl";
import { MisEye, MisLight, MIS_NOTHING, misUnpackLight, misPackLight, misUnpackPoint, misEyeRay, misEyeProject, misHalf } from "../scene.wgsl";

struct Carry {
  now: MisEye, before: MisEye,
  frame: u32, known: u32,
  // How many frames to average of matte light, and of reflections on polished and on
  // rough parts.
  matte: f32, polished: f32, rough: f32,
}
@group(0) @binding(0) var narrow: texture_2d<u32>;
@group(0) @binding(1) var wide: texture_2d<u32>;
@group(0) @binding(2) var points: texture_2d<u32>;
@group(0) @binding(3) var pointsBefore: texture_2d<u32>;
@group(0) @binding(4) var averageBefore: texture_2d<u32>;
@group(0) @binding(5) var average: texture_storage_2d<rgba32uint,write>;
// Where each part was in the last frame, relative to where it is now.
@group(0) @binding(6) var<storage,read> moves: array<mat4x4f>;
@group(0) @binding(7) var<uniform> carry: Carry;

fn spot(q: vec2i, distance: f32) -> vec3f {
  return carry.before.eye+misEyeRay(carry.before,vec2f(q)+carry.before.jitter)*distance;
}

// Find each visible point where it was in the last frame and add this frame's light to
// what is known about it. Only the averaged light goes on to later passes.
@compute @workgroup_size(8,8) fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let size = vec2i(carry.now.size);
  let pixel = vec2i(id.xy);
  if (any(pixel >= size)) { return; }
  let fresh = misUnpackLight(textureLoad(narrow,pixel,0));
  let point = misUnpackPoint(textureLoad(points,pixel,0));
  if (point.id == MIS_NOTHING) {
    textureStore(average,pixel,misPackLight(fresh));
    return;
  }
  let here = vec2f(pixel)+carry.now.jitter;
  let position = carry.now.eye+misEyeRay(carry.now,here)*point.distance;
  let shift = moves[point.id];
  var was = (shift*vec4f(position,1.)).xyz;
  var turn = mat3x3f(shift[0].xyz,shift[1].xyz,shift[2].xyz);
  // Light depends on the place and the way a surface faces, not on what is printed
  // there. If the same surface was here before, like that of a spinning record, its
  // light is still here and did not turn with it.
  if (carry.known != 0u && distance(was,position) > 0.) {
    let q = pixel+vec2i(round(misEyeProject(carry.before,position).xy-here));
    if (all(q >= vec2i(0)) && all(q < size)) {
      let old = misUnpackPoint(textureLoad(pointsBefore,q,0));
      if (old.id == point.id && abs(dot(spot(q,old.distance)-position,point.smoothNormal)) < .002*old.distance && dot(old.smoothNormal,point.smoothNormal) > .998) {
        was = position;
        turn = mat3x3f(1.,0.,0.,0.,1.,0.,0.,0.,1.);
      }
    }
  }
  let normalWas = normalize(turn*point.smoothNormal);
  let reliefWas = normalize(turn*point.normal);
  let there = misEyeProject(carry.before,was);

  // Blend the four pixels around that spot, but only those that saw this surface.
  var matte = vec3f(0.);
  var glossy = vec3f(0.);
  var weights = vec2f(0.);
  let source = vec2f(pixel)+there.xy-here;
  let corner = floor(source);
  let part = source-corner;
  if (carry.known != 0u && there.z > 0.) {
    // On an edge none of the four may match, because their rays met the other side.
    // Look one pixel further out before giving up.
    for (var k = 0; k < 13 && (k < 4 || weights.x <= .01); k++) {
      var q = vec2i(corner)+vec2i(k & 1,k >> 1);
      var w = select(1.-part.x,part.x,(k & 1) == 1)*select(1.-part.y,part.y,(k >> 1) == 1);
      if (k >= 4) {
        q = vec2i(round(source))+vec2i((k-4)%3,(k-4)/3)-1;
        w = 1.;
      }
      if (w < .001 || any(q < vec2i(0)) || any(q >= size)) { continue; }
      let old = misUnpackPoint(textureLoad(pointsBefore,q,0));
      if (old.id == MIS_NOTHING || dot(old.smoothNormal,normalWas) < .85) { continue; }
      if (abs(dot(spot(q,old.distance)-was,normalWas)) > .004*old.distance) { continue; }
      let l = misUnpackLight(textureLoad(averageBefore,q,0));
      matte += w*l.matte;
      weights.x += w;
      if (old.id == point.id) {
        // Grain on the paint only carries over to the same grain.
        let relief = w*exp2(-40.*dot(old.normal-reliefWas,old.normal-reliefWas));
        glossy += relief*l.glossy;
        weights.y += relief;
      }
    }
  }

  // Move what was known a fixed step toward what this frame found. A surface that just
  // came into view starts from this frame's fully softened light.
  let first = misUnpackLight(textureLoad(wide,pixel,0));
  if (weights.x > .01) { matte = mix(matte/weights.x,fresh.matte,1./carry.matte); } else { matte = first.matte; }
  if (weights.y > .01) {
    // Reflections slide over a surface as the eye moves, and sharp ones show it. So a
    // polished finish gets a shorter average than a rough one.
    let frames = mix(carry.polished,carry.rough,smoothstep(.08,.4,fresh.roughness));
    glossy = mix(glossy/weights.y,fresh.glossy,1./frames);
  } else {
    glossy = first.glossy;
  }
  let dither = pcgHashToUnit(pcgHash((id.x+id.y*u32(size.x)) ^ pcgHash(carry.frame)));
  textureStore(average,pixel,misPackLight(MisLight(misHalf(matte,dither),misHalf(glossy,dither),fresh.roughness)));
}
