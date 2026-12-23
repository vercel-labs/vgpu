import { perlinNoise3, perlinFbm3 } from "../../../improved-perlin-noise/improved-perlin-noise.wgsl";

// Paints one layer of the maps. Nothing is downloaded: every map is a function of its coordinates.
struct Paint { layer: u32, kind: u32, marks: u32 }
@group(0) @binding(0) var map: texture_storage_2d_array<rgba8unorm,write>;
@group(0) @binding(1) var<uniform> paint: Paint;
// Strokes of the lettering: two ends, in map coordinates.
@group(0) @binding(2) var<storage,read> strokes: array<vec4f>;


const CREAM = vec3f(.88,.77,.56);
const MUSTARD = vec3f(.76,.37,.045);
const ORANGE = vec3f(.70,.145,.025);
const BRICK = vec3f(.37,.040,.022);
const TEAL = vec3f(.008,.055,.070);

struct Wood { tone: f32, late: f32, pore: f32, sheen: f32 }
// A plain-sawn board: growth rings cut lengthwise, so they close into long arches.
fn wood(uv: vec2f) -> Wood {
  let p = uv*5.;
  let sway = perlinFbm3(vec3f(p.x*.32,p.y*.75,3.1),11u,3u,2.,.5);
  let depth = .55+.42*perlinNoise3(vec3f(p.x*.22,p.y*.12,8.),5u);
  let across = p.y+.25+.55*sway;
  let ring = length(vec2f(across,depth+.05*p.x))*8.5+.35*perlinNoise3(vec3f(p.x*1.2,p.y*5.,2.),17u);
  let phase = fract(ring);
  let late = smoothstep(.45,.93,phase)*(1.-smoothstep(.93,1.,phase));
  let year = perlinNoise3(vec3f(floor(ring)*.73,.5,.5),23u);
  let fibre = perlinFbm3(vec3f(p.x*2.2,p.y*70.,1.),31u,3u,2.1,.55);
  let dash = perlinNoise3(vec3f(p.x*9.,p.y*150.,4.),41u)+.35*(1.-phase)-.1;
  let pore = smoothstep(.30,.52,dash);
  let figure = perlinNoise3(vec3f(p.x*1.6+2.*sway,p.y*.9,9.),53u);
  return Wood(.5+.30*year+.42*fibre+.18*figure,late,pore,figure);
}
fn woodHeight(uv: vec2f) -> f32 { let w = wood(uv); return -.55*w.pore+.10*w.late; }

// The table repeats this one, so its opposite edges fade into each other.
struct Plaster { tone: f32, speck: f32, height: f32 }
fn plasterPatch(uv: vec2f) -> vec3f {
  let p = uv*9.;
  let broad = perlinFbm3(vec3f(p,1.3),61u,4u,2.,.5);
  return vec3f(perlinFbm3(vec3f(p*.55,7.),83u,5u,2.,.55),perlinNoise3(vec3f(p*13.,3.),89u),
               .8*broad+.12*perlinNoise3(vec3f(p.x*9.,p.y*11.,2.),67u));
}
fn plaster(at: vec2f) -> Plaster {
  let uv = fract(at);
  let w = smoothstep(vec2f(0.),vec2f(1.),uv);
  let v = mix(mix(plasterPatch(uv),plasterPatch(uv-vec2f(1.,0.)),w.x),
              mix(plasterPatch(uv-vec2f(0.,1.)),plasterPatch(uv-1.),w.x),w.y);
  return Plaster(v.x,v.y,v.z);
}

// Where the record is silent: the lead-in, the gaps between songs, and the run-out.
fn silence(r: f32) -> f32 {
  var gaps = array<f32,5>(.965,.80,.655,.49,.335);
  var quiet = smoothstep(.955,.985,r)+1.-smoothstep(.10,.13,r);
  for (var i = 1; i < 5; i++) { quiet += 1.-smoothstep(.004,.0085,abs(r-gaps[i])); }
  return saturate(quiet);
}
fn grooveHeight(r: f32) -> f32 {
  let run = .6*(1.-smoothstep(.10,.13,r))*smoothstep(.8,.95,fract(r*160.));
  return (1.-silence(r))*(.5*perlinNoise3(vec3f(r*420.,.5,.5),71u)+.5*perlinNoise3(vec3f(r*170.,1.5,.5),73u))-run;
}

fn lettering(uv: vec2f, first: u32, count: u32, weight: f32, blur: f32) -> f32 {
  var d = 1e9;
  for (var i = first; i < first+count; i++) {
    let s = strokes[i];
    let a = uv-s.xy;
    let b = s.zw-s.xy;
    d = min(d,length(a-b*saturate(dot(a,b)/max(dot(b,b),1e-9))));
  }
  return 1.-smoothstep(weight-blur,weight+blur,d);
}

// A low sun in four bands. The label and the sleeve share it.
fn bands(d: f32, blur: f32) -> vec4f {
  var c = vec4f(0.);
  var edge = array<f32,4>(1.,.80,.60,.40);
  var ink = array<vec3f,4>(BRICK,ORANGE,MUSTARD,CREAM);
  for (var i = 0; i < 4; i++) {
    let inside = 1.-smoothstep(edge[i]-blur,edge[i]+blur,d);
    c = vec4f(mix(c.rgb,ink[i],inside),max(c.a,inside));
  }
  return c;
}

fn encode(c: vec3f) -> vec3f { return select(12.92*c,1.055*pow(max(c,vec3f(0.)),vec3f(1./2.4))-.055,c > vec3f(.0031308)); }

fn shade(uv: vec2f, texel: f32) -> vec4f {
  switch paint.kind {
    // walnut
    case 0u: {
      let w = wood(uv);
      let light = vec3f(.245,.118,.052);
      let deep = vec3f(.062,.026,.012);
      var c = mix(deep,light,saturate(w.tone));
      c = mix(c,deep*.8,.62*w.late);
      return vec4f(encode(c*(1.-.60*w.pore)),1.);
    }
    // label
    case 1u: {
      let q = uv-.5;
      let r = length(q)*2.;
      var c = CREAM;
      let sun = bands(length(q-vec2f(0.,-.035))/.30,texel*3.);
      let sky = 1.-smoothstep(-texel,texel,q.y+.035);
      c = mix(c,mix(TEAL,sun.rgb,sun.a),sky);
      c = mix(c,TEAL,lettering(uv,0u,paint.marks,.0050,texel));
      c = mix(c,TEAL,smoothstep(.945-texel,.945+texel,r));
      c = mix(c,CREAM,smoothstep(.972-texel,.972+texel,r));
      let paper = perlinNoise3(vec3f(uv*260.,1.),3u);
      return vec4f(encode(c*(1.+.05*paper)),1.);
    }
    // sleeve
    case 2u: {
      let centre = vec2f(.5,.70);
      let above = 1.-smoothstep(-texel,texel,uv.y-centre.y);
      let sun = bands(length(uv-centre)/.36,texel*2.);
      var c = mix(CREAM,mix(TEAL,sun.rgb,sun.a),above);
      // The same sun again below the horizon, broken into waves.
      let below = uv-vec2f(centre.x,2.*centre.y);
      let depth = (uv.y-centre.y)/.30;
      let wave = smoothstep(.0,.06,abs(fract(depth*6.)-.5)-.16-.20*depth);
      let mirror = bands(length(vec2f(uv.x-centre.x,centre.y-uv.y))/.36,texel*2.);
      c = mix(c,mirror.rgb,(1.-above)*mirror.a*wave);
      c = mix(c,mix(TEAL,CREAM,above),lettering(uv,0u,paint.marks,.0042,texel));
      let wear = perlinFbm3(vec3f(uv*7.,4.),9u,4u,2.,.5);
      let border = max(abs(uv.x-.5),abs(uv.y-.5))*2.;
      c = mix(c,vec3f(.72,.66,.55),.55*smoothstep(.965,1.,border+.05*wear));
      return vec4f(encode(c*(1.+.10*wear)),1.);
    }
    // strobe
    case 3u: {
      // Four rows of polished dots. Under a mains-fed lamp one of them stands still.
      var c = vec3f(.035);
      let row = floor(uv.y*4.);
      let count = array<f32,4>(6.,7.,8.,9.)[u32(clamp(row,0.,3.))];
      let q = (fract(vec2f(uv.x*count,uv.y*4.))-.5)*vec2f(4./count*2.2,1.);
      c = mix(c,vec3f(.86),1.-smoothstep(.29,.33,length(q)));
      return vec4f(encode(c),1.);
    }
    // plaster
    case 4u: {
      let p = plaster(uv);
      let c = vec3f(.62,.54,.44)*(1.+.16*p.tone)*(1.-.10*smoothstep(.42,.62,p.speck));
      return vec4f(encode(c),1.);
    }
    // walnut finish
    case 5u: {
      let w = wood(uv);
      return vec4f(1.,saturate(.70+.24*w.pore-.10*w.late+.05*w.sheen),1.,1.);
    }
    // walnut relief
    case 6u: {
      let e = texel;
      let slope = vec2f(woodHeight(uv+vec2f(e,0.))-woodHeight(uv-vec2f(e,0.)),woodHeight(uv+vec2f(0.,e))-woodHeight(uv-vec2f(0.,e)));
      return vec4f(normalize(vec3f(-slope.x*.09,slope.y*.09,1.))*.5+.5,1.);
    }
    // vinyl finish
    case 7u: {
      let r = 1.-uv.y;
      let loud = perlinFbm3(vec3f(r*38.,.5,.5),97u,4u,2.,.6);
      return vec4f(1.,mix(saturate(.66+.34*loud),.30,silence(r)),1.,1.);
    }
    // vinyl relief
    case 8u: {
      let slope = grooveHeight(1.-uv.y-texel)-grooveHeight(1.-uv.y+texel);
      return vec4f(normalize(vec3f(0.,slope*.07,1.))*.5+.5,1.);
    }
    // spun finish
    case 9u: {
      let ring = perlinFbm3(vec3f(uv.y*160.,uv.x*1.5,.5),101u,4u,2.2,.6);
      return vec4f(1.,saturate(.72+.42*ring),1.,1.);
    }
    // plaster relief
    case 10u: {
      let e = texel;
      let slope = vec2f(plaster(uv+vec2f(e,0.)).height-plaster(uv-vec2f(e,0.)).height,plaster(uv+vec2f(0.,e)).height-plaster(uv-vec2f(0.,e)).height);
      return vec4f(normalize(vec3f(-slope.x*2.2,slope.y*2.2,1.))*.5+.5,1.);
    }
    // card finish
    default: {
      let wear = perlinFbm3(vec3f(uv*11.,2.),103u,5u,2.,.55);
      return vec4f(1.,saturate(.80+.45*wear),1.,1.);
    }
  }
}

@compute @workgroup_size(8,8) fn cs_main(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(map);
  if (any(id.xy >= size)) { return; }
  let texel = 1./f32(size.x);
  // Four looks per texel keep thin rings and letters from breaking up.
  var c = vec4f(0.);
  for (var k = 0u; k < 4u; k++) {
    c += .25*shade((vec2f(id.xy)+vec2f(.25)+.5*vec2f(f32(k & 1u),f32(k >> 1u)))*texel,texel);
  }
  textureStore(map,id.xy,paint.layer,c);
}
