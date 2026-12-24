import { temporalReprojectionAaYCoCg } from "../../temporal-reprojection-aa/temporal-reprojection-aa.wgsl";
import { misSkyPlace } from "../environment.wgsl";
import { MisCorner, MisSurface, MisEye, misUnpackLight, misEyeRay, misEyeProject, misOnTriangle, misTint, misSqueeze, misDecoded } from "../scene.wgsl";

struct Compose { now: MisEye, before: MisEye, background: vec4f, sky: f32, turn: f32, encoded: u32 }
@group(0) @binding(0) var visible: texture_2d<u32>;
@group(0) @binding(1) var average: texture_2d<u32>;
@group(0) @binding(2) var narrow: texture_2d<u32>;
@group(0) @binding(15) var wide: texture_2d<u32>;
@group(0) @binding(3) var<storage,read> surfaces: array<MisSurface>;
@group(0) @binding(4) var<storage,read> corners: array<MisCorner>;
@group(0) @binding(5) var<storage,read> moves: array<mat4x4f>;
@group(0) @binding(6) var colours: texture_2d_array<f32>;
@group(0) @binding(7) var details: texture_2d_array<f32>;
@group(0) @binding(8) var sky: texture_2d<f32>;
@group(0) @binding(9) var tiled: sampler;
@group(0) @binding(10) var around: sampler;
@group(0) @binding(11) var<uniform> compose: Compose;
// The colour with averaged light, the colour with this frame's light alone, lightly and
// fully softened, and how far the surface moved on screen since the last frame.
@group(0) @binding(12) var colour: texture_storage_2d<rgba16float,write>;
@group(0) @binding(13) var alone: texture_storage_2d<rgba16float,write>;
@group(0) @binding(16) var softer: texture_storage_2d<rgba16float,write>;
@group(0) @binding(14) var motion: texture_storage_2d<rgba16float,write>;

fn shown(c: vec3f) -> vec3f { return temporalReprojectionAaYCoCg(misSqueeze(c)); }

// Averaged light holds no print and no edges, so it stays clean where they move. Find what
// is on every pixel's surface in this very frame and lay the light over that.
@compute @workgroup_size(8,8) fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let size = vec2i(compose.now.size);
  let pixel = vec2i(id.xy);
  if (any(pixel >= size)) { return; }
  let here = vec2f(pixel)+compose.now.jitter;
  let ray = misEyeRay(compose.now,here);
  let seen = textureLoad(visible,pixel,0).xy;
  if (seen.x == 0u) {
    let place = misSkyPlace(ray,compose.turn);
    let c = select(textureSampleLevel(sky,around,place,0.).rgb*compose.sky,compose.background.rgb,compose.background.a > 0.);
    let was = misEyeProject(compose.before,compose.before.eye+ray*1e5);
    textureStore(colour,pixel,vec4f(shown(c),0.));
    textureStore(alone,pixel,vec4f(shown(c),0.));
    textureStore(softer,pixel,vec4f(shown(c),0.));
    textureStore(motion,pixel,vec4f(was.xy-here,0.,0.));
    return;
  }
  let part = seen.x-1u;
  let surface = surfaces[part];
  let i = 3u*(surface.base+seen.y);
  let a = (surface.world*vec4f(corners[i].point,1.)).xyz;
  let b = (surface.world*vec4f(corners[i+1u].point,1.)).xyz;
  let c = (surface.world*vec4f(corners[i+2u].point,1.)).xyz;
  let hit = misOnTriangle(compose.now.eye,ray,a,b,c);
  let position = compose.now.eye+ray*hit.x;
  let was = misEyeProject(compose.before,(moves[part]*vec4f(position,1.)).xyz);
  textureStore(motion,pixel,vec4f(was.xy-here,0.,0.));
  let near = 1./(1.+hit.x);
  if (any(surface.emission > vec3f(0.))) {
    textureStore(colour,pixel,vec4f(shown(surface.emission),near));
    textureStore(alone,pixel,vec4f(shown(surface.emission),near));
    textureStore(softer,pixel,vec4f(shown(surface.emission),near));
    return;
  }

  let face = cross(b-a,c-a);
  var paint = surface.colour;
  var metal = surface.metal;
  if (surface.maps != 0u) {
    let u0 = vec2f(corners[i].u,corners[i].v)*surface.tiling;
    let u1 = vec2f(corners[i+1u].u,corners[i+1u].v)*surface.tiling-u0;
    let u2 = vec2f(corners[i+2u].u,corners[i+2u].v)*surface.tiling-u0;
    let uv = u0+hit.y*u1+hit.z*u2;
    let width = hit.x*2.*compose.now.scale/compose.now.size.y;
    let level = .5*log2(max(abs(u1.x*u2.y-u1.y*u2.x),1e-12)/max(length(face),1e-12))+log2(width)
              - .5*log2(max(abs(dot(normalize(face),ray)),.05))-.6;
    let layer = vec2i(vec2u(surface.maps & 255u,(surface.maps >> 8u) & 255u))-1;
    if (layer.x >= 0) {
      paint *= misDecoded(textureSampleLevel(colours,tiled,uv,layer.x,level+log2(f32(textureDimensions(colours).x))).rgb,compose.encoded != 0u);
    }
    if (layer.y >= 0) { metal *= textureSampleLevel(details,tiled,uv,layer.y,level+log2(f32(textureDimensions(details).x))).b; }
  }
  let tint = misTint(paint,metal);

  // Every pixel has light of its own. Borrowing from others here would blur the averages.
  let steady = misUnpackLight(textureLoad(average,pixel,0));
  let now = misUnpackLight(textureLoad(narrow,pixel,0));
  let soft = misUnpackLight(textureLoad(wide,pixel,0));
  textureStore(colour,pixel,vec4f(shown(tint.matte*steady.matte+tint.glossy*steady.glossy),near));
  textureStore(alone,pixel,vec4f(shown(tint.matte*now.matte+tint.glossy*now.glossy),near));
  textureStore(softer,pixel,vec4f(shown(tint.matte*soft.matte+tint.glossy*soft.glossy),near));
}
