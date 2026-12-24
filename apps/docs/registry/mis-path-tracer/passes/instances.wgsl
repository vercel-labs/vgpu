import { perlinNoise3Gradient } from "../../improved-perlin-noise/improved-perlin-noise.wgsl";
import { Ray } from "../../ray-primitive-intersections/ray-primitive-intersections.wgsl";
import { InstancedBvhRecord, InstancedBvhTriangle, InstancedBvhHit, instancedBvhStart, instancedBvhNodeStep, instancedBvhInstanceStep, instancedBvhTriangleStep } from "../../instanced-bvh/instanced-bvh.wgsl";
import { SahBvhNode, SahBvhTriangle, SahBvhHit } from "../../sah-bvh/types.wgsl";
import { pcgHash2d } from "../../pcg-hash/pcg-hash.wgsl";
import { LightTreeNode, LIGHT_TREE_LEAF, lightTreeStart, lightTreeStep, lightTreeFollow } from "../../light-tree/light-tree.wgsl";
import { MisCamera, misCameraRayAt, MisMaterial, MisPathTracerOptions, misPathTracerStart, misPathTracerStep, misPathTracerShadeWeighted, misSample, MisFrame, misFrame, misDirect, misLobes, misAreaVector, misPowerHeuristic } from "../mis-path-tracer.wgsl";
import { MisCorner, MisSurface, MisLight, MisPoint, MIS_NOTHING, misPackLight, misPackPoint, misTint, misOnTriangle, misDecoded } from "../scene.wgsl";
import { misSkyPlace, misSkyDirection, misSkyPdf, misSkySample } from "../environment.wgsl";
@group(0) @binding(0) var<storage, read> topNodes: array<SahBvhNode>;
@group(0) @binding(1) var<storage, read> instances: array<InstancedBvhRecord>;
@group(0) @binding(2) var<storage, read> meshNodes: array<SahBvhNode>;
@group(0) @binding(3) var<storage, read> triangles: array<InstancedBvhTriangle>;

@group(0) @binding(4) var<storage,read> surfaces: array<MisSurface>;
@group(0) @binding(5) var<storage,read> corners: array<MisCorner>;
// Luminous part IDs, the running area shares of their meshes as float bits, then the
// light tree and the path to each light in it.
@group(0) @binding(6) var<storage,read> emitters: array<u32>;
@group(0) @binding(7) var<storage,read_write> samples: array<vec4f>;
@group(0) @binding(8) var<uniform> camera: MisCamera;
// While the view moves: what each pixel sees, and the light that falls there.
@group(0) @binding(9) var light: texture_storage_2d<rgba32uint,write>;
@group(0) @binding(10) var points: texture_storage_2d<rgba32uint,write>;
struct Scene {
  background: vec4f,
  jitter: vec2f,
  tree: u32, paths: u32, sky: f32, turn: f32,
  encoded: u32, limit: f32,
  // Moving: 1, and the number of this frame. Resting: 0, and the first row to trace.
  moving: u32, turnOrRow: u32,
}
@group(0) @binding(11) var<uniform> scene: Scene;
@group(0) @binding(12) var colours: texture_2d_array<f32>;
@group(0) @binding(13) var details: texture_2d_array<f32>;
@group(0) @binding(14) var sky: texture_2d<f32>;
@group(0) @binding(15) var skySums: texture_2d<f32>;
@group(0) @binding(16) var tiled: sampler;
@group(0) @binding(17) var around: sampler;
// Part and triangle in each pixel, from passes/visible.wgsl.
@group(0) @binding(18) var visible: texture_2d<u32>;

fn trace(ray: Ray, shadow: bool) -> InstancedBvhHit {
  var s = instancedBvhStart(ray, arrayLength(&topNodes), shadow);
  while (!s.done) {
    if (s.needsInstance) { s = instancedBvhInstanceStep(s, instances[s.index]); }
    else if (s.needsTriangle) { s = instancedBvhTriangleStep(s, triangles[s.index]); }
    else if (s.inMesh) { s = instancedBvhNodeStep(s, meshNodes[s.index]); }
    else { s = instancedBvhNodeStep(s, topNodes[s.index]); }
  }
  return s.best;
}

// The light sampler and BSDF hit must use the same current world-space area.
fn worldTriangle(world: mat4x4f, base: u32, id: u32) -> SahBvhTriangle {
  let i = 3u * (base + id);
  return SahBvhTriangle((world * vec4f(corners[i].point, 1.)).xyz,
                        (world * vec4f(corners[i+1u].point, 1.)).xyz,
                        (world * vec4f(corners[i+2u].point, 1.)).xyz);
}

fn areaShare(areas: u32, id: u32) -> vec2f {
  let i = areas+id;
  return vec2f(select(bitcast<f32>(emitters[i-1u]),0.,id == 0u),bitcast<f32>(emitters[i]));
}

fn treeNode(index: u32) -> LightTreeNode {
  let i = scene.tree+8u*index;
  return LightTreeNode(bitcast<vec3f>(vec3u(emitters[i],emitters[i+1u],emitters[i+2u])),bitcast<f32>(emitters[i+3u]),
                       bitcast<vec3f>(vec3u(emitters[i+4u],emitters[i+5u],emitters[i+6u])),emitters[i+7u]);
}
fn secondChild(node: LightTreeNode) -> u32 { return select(node.link,0u,(node.link & LIGHT_TREE_LEAF) != 0u); }

// How likely pickLight is to choose this light for a surface. A handful of lights take
// turns evenly; more than that go through the tree.
fn lightChance(slot: u32, point: vec3f, normal: vec3f) -> f32 {
  if (scene.tree == 0u) { return 1./f32(camera.lights); }
  var w = lightTreeStart(0.);
  let path = emitters[scene.paths+slot];
  for (var level = 0u; level < 33u && !w.done; level++) {
    let node = treeNode(w.index);
    w = lightTreeFollow(w,node,treeNode(w.index+1u),treeNode(secondChild(node)),point,normal,((path >> min(level,31u)) & 1u) != 0u);
  }
  return w.chance;
}

struct Pick { emission: vec3f, chance: f32, triangle: SahBvhTriangle, away: vec3f, openness: f32, uv: vec2f }
// Choose a part, a triangle and a point with a single pair of numbers. Whatever a
// choice leaves of u.x is uniform again, so neighbouring pixels with evenly spread
// pairs also share the lights evenly. Separate numbers per choice would clump.
fn pickLight(u: vec2f, point: vec3f, normal: vec3f) -> Pick {
  var slot = 0u;
  var v = 0.;
  var chance = 1./f32(camera.lights);
  if (scene.tree == 0u) {
    let x = u.x * f32(camera.lights);
    slot = min(u32(x),camera.lights-1u);
    v = x-f32(slot);
  } else {
    var w = lightTreeStart(u.x);
    for (var level = 0u; level < 33u && !w.done; level++) {
      let node = treeNode(w.index);
      w = lightTreeStep(w,node,treeNode(w.index+1u),treeNode(secondChild(node)),point,normal);
    }
    slot = w.light;
    v = w.u;
    chance = w.chance;
  }
  var pick: Pick;
  if (chance <= 0.) { return pick; }
  let id = emitters[slot];
  let areas = surfaces[id].areas;
  v = min(v,.99999994);
  var low = 0u;
  var high = surfaces[id].count-1u;
  while (low < high) {
    let middle = (low+high)/2u;
    if (v < bitcast<f32>(emitters[areas+middle])) { high = middle; } else { low = middle+1u; }
  }
  let share = areaShare(areas,low);
  let width = max(share.y-share.x,1e-12);
  let world = surfaces[id].world;
  pick.emission = surfaces[id].emission;
  pick.chance = chance*width;
  pick.triangle = worldTriangle(world,surfaces[id].base,low);
  pick.uv = vec2f(saturate((v-share.x)/width),u.y);
  // The far side of a bulb is behind the bulb. The more closed its shape, the less
  // often a ray is spent on finding out.
  let openness = surfaces[id].openness;
  let outward = sign(openness*determinant(mat3x3f(world[0].xyz,world[1].xyz,world[2].xyz)));
  pick.away = misAreaVector(pick.triangle)*outward;
  pick.openness = abs(openness);
  return pick;
}

fn skyLight(place: vec2f, level: f32) -> vec3f {
  return textureSampleLevel(sky,around,place,level).rgb*scene.sky;
}

// Where a path lands, weigh one point on each of a few lights, evenly spaced over all
// of them, and one patch of sky. Then trace a shadow ray only in proportion to what
// each would add. A moving view leans on its neighbours and gets a second ray where
// the part is too small or curved for that.
const MAX_PICKS = 4u;
// Among many lights the tree already leans toward the ones that matter. One look is
// enough where light only arrives after a detour.
fn pickCount(depth: u32) -> u32 { return min(camera.lights,select(MAX_PICKS,1u,scene.tree != 0u && depth > 0u)); }
struct Split { matte: vec3f, glossy: vec3f }
struct Shadow { ray: Ray, matte: vec3f, glossy: vec3f }
fn directLight(frame: MisFrame, m: MisMaterial, picks: u32, rays: u32, u: vec3f, onlyLights: bool) -> Split {
  var ray: array<Ray,5>;
  var matte: array<vec3f,5>;
  var glossy: array<vec3f,5>;
  var levels: array<f32,5>;
  let luma = vec3f(.2126,.7152,.0722);
  let normal = frame.basis[2];
  var count = picks;
  var total = 0.;
  for (var k = 0u; k < picks; k++) {
    let pick = pickLight(fract(u.xy + f32(k)*vec2f(1./f32(picks),.61803399)),frame.origin,normal);
    levels[k] = 0.;
    if (pick.chance <= 0.) { continue; }
    let direct = misDirect(frame,m,pick.triangle,pick.emission,pick.uv,1./(pick.chance*f32(picks)),onlyLights);
    ray[k] = direct.ray;
    matte[k] = direct.matte;
    glossy[k] = direct.glossy;
    let odds = select(1.,pick.openness,dot(pick.away,direct.ray.direction) > 0.);
    levels[k] = odds*dot(direct.matte+direct.glossy,luma);
    total += levels[k];
  }
  if (scene.sky > 0.) {
    let place = misSkySample(skySums,fract(u.xy+vec2f(.38196601,.7548777)));
    let direction = misSkyDirection(place.place,scene.turn);
    levels[count] = 0.;
    if (place.pdf > 0. && dot(direction,frame.geometric) > 0.) {
      let value = misLobes(frame.view,transpose(frame.basis)*direction,m);
      let weight = select(misPowerHeuristic(place.pdf,value.pdf),1.,onlyLights)/place.pdf;
      let sent = skyLight(place.place,0.)*weight;
      ray[count] = Ray(frame.origin,.0001,direction,1e20);
      matte[count] = value.matte*sent;
      glossy[count] = value.glossy*sent;
      levels[count] = dot(matte[count]+glossy[count],luma);
      total += levels[count];
    }
    count++;
  }
  var sum = Split(vec3f(0.),vec3f(0.));
  if (total <= 0.) { return sum; }
  // Lay the chances end to end and step through them in whole units. That picks
  // the expected number of rays, give or take one, in every pixel. Choose first and
  // trace after: neighbours then trace together instead of waiting on each other.
  var one: Shadow;
  var two: Shadow;
  var mark = u.z;
  for (var k = 0u; k < count; k++) {
    let chance = min(1.,f32(rays)*levels[k]/total);
    let next = mark+chance;
    if (floor(next) > floor(mark)) {
      let shadow = Shadow(ray[k],matte[k]/chance,glossy[k]/chance);
      if (next < 2.) { one = shadow; } else { two = shadow; }
    }
    mark = next;
  }
  // Use nothing from the lists past this point. When they were still read after a walk
  // through the scene, Metal gave slightly different results from run to run.
  if (one.ray.tMax > 0. && trace(one.ray,true).instanceId == 0xffffffffu) {
    sum.matte += one.matte;
    sum.glossy += one.glossy;
  }
  if (two.ray.tMax > 0. && trace(two.ray,true).instanceId == 0xffffffffu) {
    sum.matte += two.matte;
    sum.glossy += two.glossy;
  }
  return sum;
}

// Light that took a detour, no brighter than the limit.
fn tamed(c: vec3f) -> vec3f { return c*min(1.,scene.limit/max(dot(c,vec3f(.2126,.7152,.0722)),1e-9)); }

// The first hit, when the rasterizer has already found it.
fn drawn(ray: Ray, seen: vec2u) -> InstancedBvhHit {
  if (seen.x == 0u) { return InstancedBvhHit(1e20,0.,0.,MIS_NOTHING,0u,0u); }
  let id = seen.x-1u;
  let t = worldTriangle(surfaces[id].world,surfaces[id].base,seen.y);
  let at = misOnTriangle(ray.origin,ray.direction,t.a,t.b,t.c);
  return InstancedBvhHit(at.x,at.y,at.z,id,0u,seen.y);
}

// place is the pixel to write to, pixel the one whose random numbers to use.
fn integrate(primary: Ray, place: vec2u, pixel: vec2u, index: u32, known: vec2u) -> vec3f {
  let options = MisPathTracerOptions(camera.depth, camera.lights, camera.mode, camera.roulette != 0u);
  var s = misPathTracerStart(primary, camera.seed, index, options);
  s.together = true;
  s.pixel = pixel;
  var first = Split(vec3f(0.),vec3f(0.));
  var seen = MisPoint(1e5,MIS_NOTHING,-primary.direction,-primary.direction);
  var colour = vec3f(0.);
  var metal = 0.;
  var finish = 1.;
  var left = vec3f(0.);
  var facing = vec3f(0.);
  // How wide the path has fanned out, to read maps no sharper than it can see.
  var width = 0.;
  var fan = 2.*camera.scale/f32(camera.size.y);
  // The roughest thing the path has met. What it sees from there on is at least half
  // as rough. A mirror found by a matte bounce would otherwise throw rare, glaring
  // sparks of focused light that take thousands of samples to settle.
  var haze = 0.;
  while (!s.done) {
    var h: InstancedBvhHit;
    if (scene.moving != 0u && s.depth == 0u) { h = drawn(s.ray,known); } else { h = trace(s.ray,false); }
    if (h.instanceId == 0xffffffffu) {
      let place = misSkyPlace(s.ray.direction,scene.turn);
      if (s.depth == 0u) {
        s.radiance = select(skyLight(place,0.),scene.background.rgb,scene.background.a > 0.);
      } else if (scene.sky > 0. && s.options.mode != 1u) {
        let w = select(misPowerHeuristic(s.lastPdf,misSkyPdf(skySums,place)),1.,s.options.mode == 2u);
        let sent = s.beta*skyLight(place,0.)*w;
        s.radiance += select(sent,tamed(sent),s.depth > 1u);
      }
      break;
    }
    let part = surfaces[h.instanceId];
    // The integrator only distinguishes emitters from scattering surfaces.
    let luminous = any(part.emission > vec3f(0.));
    s = misPathTracerStep(s, SahBvhHit(h.t, h.u, h.v, select(camera.lights, 0u, luminous), 0u));
    if (s.done) { break; }
    width += fan*h.t;
    let start = s.depth == 0u;
    let triangle = worldTriangle(part.world,part.base,h.triangleId);
    let face = misAreaVector(triangle);
    let eye = -s.ray.direction;
    let i = 3u * (part.base + h.triangleId);
    // A nonuniform scale changes normal lengths by different amounts. Restore
    // unit length at each corner before the integrator blends the three.
    let inv = instances[h.instanceId].inverse;
    let na = normalize((vec4f(corners[i].normal,0.) * inv).xyz);
    let nb = normalize((vec4f(corners[i+1u].normal,0.) * inv).xyz);
    let nc = normalize((vec4f(corners[i+2u].normal,0.) * inv).xyz);
    let w = vec3f(1.-h.u-h.v,h.u,h.v);
    var n = normalize(w.x*na+w.y*nb+w.z*nc);
    var plain = n;
    var marks = vec3f(0.);
    var paint = part.colour;
    var roughness = part.roughness;
    var steel = part.metal;
    var inverseProbability = vec2f(0.);
    if (luminous) {
      if (!start) {
        let share = areaShare(part.areas,h.triangleId);
        let chance = lightChance(part.maps,left,facing)*max(share.y-share.x,1e-12);
        inverseProbability.x = 1./max(chance*f32(pickCount(s.depth-1u)),1e-20);
      }
    } else if (part.maps != 0u || part.brushed > 0.) {
      let a = vec2f(corners[i].u,corners[i].v)*part.tiling;
      let b = vec2f(corners[i+1u].u,corners[i+1u].v)*part.tiling-a;
      let c = vec2f(corners[i+2u].u,corners[i+2u].v)*part.tiling-a;
      let uv = a+h.u*b+h.v*c;
      let area = b.x*c.y-b.y*c.x;
      let stretch = .5*log2(max(.5*abs(area),1e-12)/max(length(face),1e-12))+log2(max(width,1e-9))
                  - .5*log2(max(abs(dot(n,eye)),.05))-.6;
      let edge = triangle.b-triangle.a;
      let other = triangle.c-triangle.a;
      let across = (edge*c.y-other*b.y)*sign(area);
      let along = (other*b.x-edge*c.x)*sign(area);
      if (part.brushed > 0.) { marks = across; }
      let layer = vec3i(vec3u(part.maps & 255u,(part.maps >> 8u) & 255u,(part.maps >> 16u) & 255u))-1;
      if (layer.x >= 0) {
        paint *= misDecoded(textureSampleLevel(colours,tiled,uv,layer.x,stretch+log2(f32(textureDimensions(colours).x))).rgb,scene.encoded != 0u);
      }
      let level = stretch+log2(f32(textureDimensions(details).x));
      if (layer.y >= 0) {
        let d = textureSampleLevel(details,tiled,uv,layer.y,level);
        roughness = clamp(roughness*d.g,.05,1.);
        steel *= d.b;
      }
      if (layer.z >= 0) {
        let d = textureSampleLevel(details,tiled,uv,layer.z,level).xyz*2.-1.;
        let t = normalize(across-n*dot(n,across));
        // Green points up in the image, and v runs down.
        let q = -normalize(along-n*dot(n,along));
        // Where a smaller map has averaged bumps away, the surface is rougher instead.
        let size = clamp(length(d),.1,1.);
        let spread = min(.25,(1.-size)/size);
        roughness = clamp(sqrt(sqrt(roughness*roughness*roughness*roughness+spread)),.05,1.);
        n = normalize(t*d.x+q*d.y+n*max(d.z,.05));
      }
    }
    var m = MisMaterial(paint, roughness, part.emission, 1.+steel, n,n,n);
    if (part.slope > 0.) {
      // Evaluate the height field in the part's own axes, with baked-in scale.
      // Barycentric positions keep the coating locked to an articulated mesh.
      let p = w.x*corners[i].point + w.y*corners[i+1u].point + w.z*corners[i+2u].point;
      let scale = vec3f(length(part.world[0].xyz),length(part.world[1].xyz),length(part.world[2].xyz));
      let uvw = p * scale * part.frequency;
      let footprint = width*part.frequency / max(.15,abs(dot(n,eye)));
      let peel = perlinNoise3Gradient(uvw, 43u) * (1.-smoothstep(.28,.95,footprint));
      let fine = perlinNoise3Gradient(uvw*2.73, 199u) * (1.-smoothstep(.28,.95,footprint*2.73));
      let gradient = (vec4f((peel.xyz+.66*fine.xyz)*scale,0.) * inv).xyz;
      let tangent = gradient - n*dot(n,gradient);
      n = normalize(n - part.slope*tangent);
      let variation = part.slope*(peel.w + .7*fine.w);
      m.roughness = clamp(roughness + 1.35*variation,.05,1.);
      m.colour = saturate(m.colour*mix(1.+2.*variation,1.,steel));
    }
    m.roughness = max(m.roughness,haze);
    // Near a silhouette a smooth or bumped normal can point away from the eye.
    // Such a surface reflects nothing and reads as a black speck: turn it back.
    plain *= select(1.,-1.,dot(plain,face)*dot(eye,face) < 0.);
    n *= select(1.,-1.,dot(n,face)*dot(eye,face) < 0.);
    n = normalize(n + max(0.,.02-dot(n,eye))*eye);
    m.a = n;
    m.b = marks;
    m.c = vec3f(select(0.,part.brushed,dot(marks,marks) > 0.),0.,0.);
    if (start) {
      seen = MisPoint(h.t,h.instanceId,plain,n);
      colour = paint;
      metal = steel;
      finish = m.roughness;
    }
    s.lightId = 0xffffffffu;
    if (!luminous && s.options.mode != 2u && (camera.lights > 0u || scene.sky > 0.)) {
      // A last bounce only looks for lights. On a rough surface the shadow rays
      // already found them, so let those stand alone. Polished parts need both.
      if (camera.depth == s.depth+1u && m.roughness > .25) { s.options.mode = 1u; }
      let frame = misFrame(s.ray,s.hit,triangle,m);
      if (frame.view.z > 0.) {
        let u = vec3f(s.random.xy,misSample(index,8u*s.depth+6u,camera.seed,pixel,true));
        let pixels = length(face)*pow(f32(camera.size.y)/(2.*camera.scale*h.t),2.);
        let broad = pixels > 1024. && min(dot(na,nb),dot(na,nc)) > .9999;
        let rays = select(1u,2u,start && scene.moving != 0u && !broad);
        let direct = directLight(frame,m,pickCount(s.depth),rays,u,s.options.mode == 1u);
        if (start) { first = direct; } else { s.radiance += tamed(s.beta*(direct.matte+direct.glossy)); }
      }
      left = frame.origin;
      facing = frame.basis[2];
    }
    // After a bounce the path covers more of what it sees next, the more the rougher.
    fan += .25*m.roughness*m.roughness;
    haze = max(haze,.5*m.roughness);
    let before = s.radiance;
    s = misPathTracerShadeWeighted(s, triangle, m, triangle, vec3f(0.), inverseProbability);
    if (luminous && s.depth > 1u) { s.radiance = before+tamed(s.radiance-before); }
  }
  if (scene.moving != 0u) {
    // What came after the first surface went through one of its layers too.
    let tint = misTint(colour,metal);
    let matte = first.matte+s.radiance*s.matte;
    let glossy = first.glossy+s.radiance*(1.-s.matte);
    let lit = MisLight(matte/max(tint.matte,vec3f(1e-3)),glossy/max(tint.glossy,vec3f(1e-3)),finish);
    let dark = MisLight(vec3f(0.),vec3f(0.),1.);
    var result = lit;
    if (seen.id == MIS_NOTHING || any(surfaces[seen.id].emission > vec3f(0.))) { result = dark; }
    textureStore(light,place,misPackLight(result));
    textureStore(points,place,misPackPoint(seen));
  }
  return s.radiance+first.matte+first.glossy;
}

@compute @workgroup_size(8,8) fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let moving = scene.moving != 0u;
  var q = id.xy+vec2u(0u,scene.turnOrRow);
  var pixel = q;
  var index = camera.index;
  var jitter = scene.jitter;
  var known = vec2u(0u);
  if (moving) {
    q = id.xy;
    if (any(q >= camera.size)) { return; }
    // What is uneven in one frame runs in bands. Lay them in another direction each time,
    // or a camera moving at the wrong speed keeps adding the same ones up.
    let way = pcgHash2d(vec2u(scene.turnOrRow,29u));
    pixel = select(id.xy,id.yx,(way.x & 1u) != 0u);
    if ((way.x & 2u) != 0u) { pixel.x = 16383u-pixel.x; }
    pixel += way >> vec2u(20u);
    index = scene.turnOrRow;
    known = textureLoad(visible,q,0).xy;
  } else {
    if (any(q >= camera.size)) { return; }
    jitter = vec2f(misSample(index,0u,camera.seed,q,true),misSample(index,1u,camera.seed,q,true));
  }
  // One call for both: it is long, and Metal copies it to wherever it is used.
  let result = integrate(misCameraRayAt(camera,vec2f(q)+jitter),id.xy,pixel,index,known);
  let i = id.x+id.y*camera.size.x;
  if (!moving && i < arrayLength(&samples)) { samples[i] = vec4f(result,1.); }
}
