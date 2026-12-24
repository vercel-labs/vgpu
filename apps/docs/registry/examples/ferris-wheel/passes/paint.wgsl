import { perlinNoise3, perlinFbm3 } from "../../../improved-perlin-noise/improved-perlin-noise.wgsl";

// Paints one layer of the maps, once. The ground and the boards repeat, so each fades
// into itself at its edges.
struct Paint { layer: u32, kind: u32 }
@group(0) @binding(0) var map: texture_storage_2d_array<rgba8unorm,write>;
@group(0) @binding(1) var<uniform> paint: Paint;

// x: how low the ground lies, so where rain collects. y: grit. z: stains. w: fine pores.
fn patchOf(uv: vec2f) -> vec4f {
  let p = uv*6.;
  return vec4f(perlinFbm3(vec3f(p*.62,1.7),7u,4u,2.05,.48),
               perlinNoise3(vec3f(p*31.,2.),11u)*.6+perlinNoise3(vec3f(p*67.,5.),13u)*.4,
               perlinFbm3(vec3f(p*1.4,9.),17u,5u,2.1,.55),
               perlinNoise3(vec3f(p*44.,8.),37u));
}
// Concrete poured in slabs, an hour after rain. A few low spots still hold water, the
// ground around them is damp, and the rest has begun to dry.
struct Ground { water: f32, damp: f32, joint: f32, grit: f32, stain: f32, pore: f32, slab: f32 }
fn ground(at: vec2f) -> Ground {
  let uv = fract(at);
  let w = smoothstep(vec2f(0.),vec2f(1.),uv);
  let v = mix(mix(patchOf(uv),patchOf(uv-vec2f(1.,0.)),w.x),mix(patchOf(uv-vec2f(0.,1.)),patchOf(uv-1.),w.x),w.y);
  let cell = uv*6.;
  let edge = min(fract(cell),1.-fract(cell));
  let joint = 1.-smoothstep(.004,.012,min(edge.x,edge.y));
  // Slabs settle by different amounts, and water finds the joints.
  let id = floor(cell);
  let slab = fract(sin(dot(id,vec2f(12.9898,78.233)))*43758.5453);
  let low = v.x+.05*(slab-.5)+.035*exp(-min(edge.x,edge.y)*16.);
  return Ground(smoothstep(.118,.138,low+.003*v.y),smoothstep(-.24,.13,low+.03*v.z),joint,v.y,v.z,smoothstep(.38,.56,v.w),slab);
}
// A breath of wind on the water; grit, pores and joints where it has run off.
fn groundHeight(uv: vec2f) -> f32 {
  let g = ground(uv);
  let q = uv*6.2831853;
  let ripple = sin(9.*q.x+3.*q.y+2.*sin(4.*q.y))+sin(5.*q.x-11.*q.y+2.*sin(3.*q.x));
  return (.45*g.grit-.9*g.pore-14.*g.joint)*(1.-g.water)+.045*ripple*g.water;
}

struct Board { gap: f32, grain: f32, tone: f32 }
fn boards(uv: vec2f) -> Board {
  let row = floor(uv.y*8.);
  let y = fract(uv.y*8.);
  let end = abs(fract(uv.x+row*.37)-.5);
  let gap = max(1.-smoothstep(.015,.045,min(y,1.-y)),1.-smoothstep(.002,.006,end));
  return Board(gap,perlinFbm3(vec3f(uv.x*6.+row*3.1,uv.y*110.,row),19u,3u,2.1,.55),fract(sin(row*12.9898)*43758.5453));
}
fn encode(c: vec3f) -> vec3f { return select(12.92*c,1.055*pow(max(c,vec3f(0.)),vec3f(1./2.4))-.055,c > vec3f(.0031308)); }

fn shade(uv: vec2f, texel: f32) -> vec4f {
  switch paint.kind {
    // concrete
    case 0u: {
      let g = ground(uv);
      let dry = vec3f(.30,.292,.28)*(1.+.13*(g.slab-.5))*(1.+.30*g.stain+.10*g.grit)*(1.-.35*g.pore);
      let c = mix(dry,dry*vec3f(.40,.41,.43),g.damp)*(1.-.75*g.joint);
      return vec4f(encode(mix(c,vec3f(.040,.040,.041)*(1.+.4*g.stain),g.water)),1.);
    }
    // awning, one stripe of each colour
    case 1u: {
      let edge = smoothstep(.5-texel,.5+texel,uv.x)*(1.-smoothstep(1.-texel,1.,uv.x))+smoothstep(-texel,0.,-uv.x);
      return vec4f(encode(mix(vec3f(.50,.035,.022),vec3f(.80,.71,.55),edge)),1.);
    }
    // boards
    case 2u: {
      let b = boards(uv);
      return vec4f(encode(vec3f(.155,.085,.045)*(.75+.5*b.tone)*(1.+.5*b.grain)*(1.-.85*b.gap)),1.);
    }
    // concrete finish
    case 3u: {
      let g = ground(uv);
      return vec4f(1.,mix(mix(.92,.52,g.damp)+.10*g.grit,.055,g.water),1.,1.);
    }
    // concrete relief
    case 4u: {
      let slope = vec2f(groundHeight(uv+vec2f(texel,0.))-groundHeight(uv-vec2f(texel,0.)),groundHeight(uv+vec2f(0.,texel))-groundHeight(uv-vec2f(0.,texel)));
      return vec4f(normalize(vec3f(-slope.x*.30,slope.y*.30,1.))*.5+.5,1.);
    }
    // boards finish
    default: {
      let b = boards(uv);
      return vec4f(1.,saturate(.62+.25*b.grain+.3*b.gap),1.,1.);
    }
  }
}

@compute @workgroup_size(8,8) fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(map);
  if (any(id.xy >= size)) { return; }
  let texel = 1./f32(size.x);
  var c = vec4f(0.);
  for (var k = 0u; k < 4u; k++) {
    c += .25*shade((vec2f(id.xy)+vec2f(.25)+.5*vec2f(f32(k & 1u),f32(k >> 1u)))*texel,texel);
  }
  textureStore(map,id.xy,paint.layer,c);
}
