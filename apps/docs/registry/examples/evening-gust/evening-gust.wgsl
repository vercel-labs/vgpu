import { Ray, rayAabb, rayAt, raySphere } from "../../ray-primitive-intersections/ray-primitive-intersections.wgsl";

// World metres, +Y up, -Z into the orchard. Local coordinates follow the grain.
// Keep the roof one metre above the lens. Raising both 23 cm above the
// meadow moves the ground down by the same amount in camera-relative metres.
export fn gustPlankWidth() -> f32 { return .125; }
export fn gustDeckHeight() -> f32 { return -.90; }
export struct GustHit { t:f32, material:u32, local:vec3f, normal:vec3f }

fn timber(hit:GustHit, ray:Ray, center:vec3f, halfSize:vec3f, material:u32) -> GustHit {
  let bounds = rayAabb(ray,center-halfSize,center+halfSize);
  if(bounds.x>bounds.y || bounds.x>=hit.t){return hit;}
  let p = rayAt(ray,bounds.x)-center;
  let d = abs(p/halfSize);
  let n = select(vec3f(0,0,1),select(vec3f(0,1,0),vec3f(1,0,0),d.x>d.y),max(d.x,d.y)>d.z);
  return GustHit(bounds.x,material,p,n*sign(p));
}

// A local orthonormal basis gives diagonal braces and receding iron arms true end faces.
fn oriented(hit:GustHit, ray:Ray, a:vec3f, b:vec3f, across:vec3f, halfSize:vec2f, material:u32) -> GustHit {
  let axis = normalize(b-a);
  let basis = mat3x3f(axis,across,cross(axis,across));
  let local = Ray((ray.origin-.5*(a+b))*basis,ray.tMin,ray.direction*basis,ray.tMax);
  var h = timber(hit,local,vec3f(0),vec3f(.5*length(b-a),halfSize),material);
  if(h.t<hit.t){h.normal=basis*h.normal;}
  return h;
}

fn restingLamp(side:f32, span:f32) -> vec3f {
  return vec3f(side*(span-.26*min(1.,span)),.16,-3.28);
}

// A shared breeze with slightly different periods, at most 2.5 degrees either way.
fn swing(side:f32, time:f32) -> mat3x3f {
  let angle = .034*sin(time*(1.26+.09*side))+.009*sin(time*.59);
  let c = cos(angle);
  let s = sin(angle);
  return mat3x3f(vec3f(c,s,0),vec3f(-s,c,0),vec3f(0,0,1));
}

export fn gustLamp(side:f32, span:f32, time:f32) -> vec3f {
  let arm = vec3f(0,-.384,0);
  return restingLamp(side,span)+(swing(side,time)*arm-arm);
}

// Both crossbeams span the roof. Their lower corners define the horizon
// seen from a slat, including the part hidden from the camera.
const frontBeam = vec3f(0,.9,-2.84);
const frontHalf = vec3f(5,.1,.083);
const farBeam = vec3f(0,.953,-6.52);
const farHalf = vec3f(5,.047,.2);

export fn gustVineAnchor() -> vec2f {
  return vec2f(-farBeam.z,farBeam.y);
}

fn beamGap(z:f32, center:vec3f, halfSize:vec3f) -> f32 {
  return max(0.,abs(z-center.z)-halfSize.z);
}

export fn gustRoofAmbient(z:f32) -> f32 {
  // Cosine-weighted sky visibility beside a long vertical face of height h.
  let gap = vec2f(beamGap(z,frontBeam,frontHalf),beamGap(z,farBeam,farHalf));
  let height = 2.*vec2f(frontHalf.y,farHalf.y);
  let open = gap / sqrt(gap*gap + height*height);
  return .5*(open.x+open.y);
}

export fn gustRoofLight(pos:vec3f, lamp:vec3f, radius:f32) -> f32 {
  // Both lamps hang between the beams. Outside that bay, project the
  // lantern onto the normal of the plane grazing the beam's lower edge.
  let front = pos.z>frontBeam.z;
  if(!front && pos.z>=farBeam.z){return 1.;}
  let center = select(farBeam,frontBeam,front);
  let halfSize = select(farHalf,frontHalf,front);
  let gap = beamGap(pos.z,center,halfSize);
  let height = pos.y-(center.y-halfSize.y);
  let normal = normalize(vec2f(-gap,select(-height,height,front)));
  let clearance = dot(lamp.yz-pos.yz,normal);
  return smoothstep(-radius,radius,clearance);
}

fn postWidth(span:f32) -> f32 { return min(.062,.081*span); }

// A box projected onto the deck sweeps a rectangle along the light slope.
// Clip against its bounds and both tangent edges, even for rear moonlight.
fn boxLight(p:vec3f, slope:vec2f, center:vec3f, halfSize:vec3f, blur:f32) -> f32 {
  let d = p.xz+(center.y-p.y)*slope-center.xz;
  let bounds = abs(d)-halfSize.xz-halfSize.y*abs(slope);
  let tangent = vec2f(-slope.y,slope.x)/max(.0001,length(slope));
  let side = abs(dot(d,tangent))-dot(halfSize.xz,abs(tangent));
  return smoothstep(-blur,blur,max(side,max(bounds.x,bounds.y)));
}

const roofStart = -1.6;
const slatPitch = .236;
const slatHalf = vec2f(.093,.008);
const firstSlat = vec2f(.003,1.008);

// Intersect the sun ray with the slat midplane. The board thickness
// widens its projected footprint; a small penumbra softens either edge.
export fn gustSlatLight(pos:vec3f, sun:vec3f, pixel:f32) -> f32 {
  let slope = sun.x/sun.y;
  let x = pos.x+(firstSlat.y-pos.y)*slope-firstSlat.x;
  let offset = abs(x-slatPitch*round(x/slatPitch));
  let edge = offset-slatHalf.x-slatHalf.y*abs(slope);
  let blur = max(pixel,.014);
  return smoothstep(-blur,blur,edge);
}

// Evaluate the same silhouettes at every pixel, independent of the preset.
export fn gustDeckLight(p:vec3f, light:vec3f, span:f32, time:f32, pixel:f32) -> f32 {
  if(light.y<=0.){return 0.;}
  let slope = light.xz/light.y;
  let blur = max(.014,pixel);
  let roof = p.xz+(firstSlat.y-p.y)*slope;
  let margin = min(5.-abs(roof.x),min(roofStart-roof.y,roof.y-farBeam.z+farHalf.z));
  let cover = smoothstep(-blur,blur,margin);
  var lit = mix(1.,gustSlatLight(p,light,pixel),cover);
  lit *= boxLight(p,slope,frontBeam,frontHalf,blur)*boxLight(p,slope,farBeam,farHalf,blur);
  let width = postWidth(span);
  let height = (.82-gustDeckHeight())*.5;
  let radius = min(.191,.207*span);
  let sun = normalize(light);
  for(var i=0;i<2;i++){
    let side = select(-1.,1.,i==1);
    let post = vec3f(side*span,.82-height,-2.84);
    let penumbra = max(pixel,.003+.02*abs(p.z-post.z));
    lit *= boxLight(p,slope,post,vec3f(width,height,width),penumbra);
    let lamp = gustLamp(side,span,time)-p;
    if(dot(lamp,sun)>0.){
      lit *= smoothstep(radius-blur,radius+blur,length(cross(lamp,sun)));
    }
  }
  return lit*smoothstep(0.,.025,light.y);
}

export fn gustStructure(ray:Ray, span:f32, time:f32) -> GustHit {
  var h = GustHit(ray.tMax,0u,vec3f(0),vec3f(0));
  // Only the board at the slab entry and its neighbour can be visible through a gap.
  let end = farBeam.z-farHalf.z;
  let start = roofStart;
  let roof = rayAabb(ray,vec3f(-5,1,end),vec3f(5,1.016,start));
  if(roof.x<=roof.y){
    let index = floor((rayAt(ray,roof.x).x+slatHalf.x-firstSlat.x)/slatPitch);
    for(var k=0;k<2;k++){
      let x = (index+f32(k)*sign(ray.direction.x))*slatPitch+firstSlat.x;
      h = timber(h,ray,vec3f(x,firstSlat.y,(start+end)*.5),vec3f(slatHalf,(start-end)*.5),1u);
    }
  }
  h = timber(h,ray,farBeam,farHalf,2u);
  h = timber(h,ray,frontBeam,frontHalf,2u);
  let floorY = gustDeckHeight();
  let deckRun = 2.98;
  let tolerance = .006;
  let deck = rayAabb(ray,vec3f(-5,floorY-.06,-deckRun-tolerance),vec3f(5,floorY,0));
  if(deck.x<=deck.y){
    let pitch = gustPlankWidth();
    let index = floor(rayAt(ray,deck.x).x/pitch);
    for(var k=0;k<2;k++){
      let board = index+f32(k)*sign(ray.direction.x);
      let x = (board+.5)*pitch;
      // Keep the near ends flush. Each cut stays within 6 mm of the line.
      let halfRun = .5*deckRun+tolerance*(gustHash(u32(board+701.))-.5);
      h = timber(h,ray,vec3f(x,floorY-.03,-halfRun),vec3f(.49*pitch,.03,halfRun),3u);
    }
    h = timber(h,ray,vec3f(0,floorY-.08,-deckRun*.5),vec3f(5,.02,deckRun*.5),4u);
    // Keep the end joist behind even the shortest plank.
    h = timber(h,ray,vec3f(0,floorY-.042,-deckRun+tolerance+.016),vec3f(5,.04,.016),4u);
  }
  for(var i=0;i<2;i++){
    let side = select(-1.,1.,i==1);
    let x = side*span;
    let width = postWidth(span);
    h = timber(h,ray,vec3f(x,(.82+floorY)*.5,-2.84),vec3f(width,(.82-floorY)*.5,width),5u);
    // Extend into the beam and post so neither square end is exposed.
    let run = min(.39,.44*span);
    h = oriented(h,ray,vec3f(x,.8-run,-2.84),vec3f(x-side*(run+.046),.846,-2.84),vec3f(0,0,1),vec2f(width*.79,.034),6u);
    let lamp = restingLamp(side,span);
    let radius = min(.191,.207*span);
    let mount = vec3f(x,.544,-2.84-width);
    let hook = vec3f(lamp.x,mount.y,lamp.z);
    h = timber(h,ray,mount,vec3f(width*.76,.068,.042),7u);
    h = oriented(h,ray,mount,hook,vec3f(0,1,0),vec2f(.016,.021),7u);
    // Transform the ray into the hanging assembly’s rest frame. The bracket stays fixed.
    let rot = swing(side,time);
    let offset = ray.origin-hook;
    let local = Ray(ray.origin+(offset*rot-offset),ray.tMin,ray.direction*rot,ray.tMax);
    let before = h.t;
    h = timber(h,local,vec3f(lamp.x,.352,lamp.z),vec3f(.006,.192,.006),7u);
    let globe = raySphere(local,lamp,radius);
    if(globe.hit && globe.t<h.t){
      let n = (rayAt(local,globe.t)-lamp)/radius;
      h = GustHit(globe.t,8u,n,n);
    }
    for(var j=0;j<2;j++){
      let center = lamp+vec3f(0,select(-.94,.94,j==1)*radius,0);
      h = timber(h,local,center,radius*vec3f(.408,.092,.408),7u);
    }
    if(h.t<before){h.normal=rot*h.normal;}
  }
  return h;
}
export fn gustHash(x:u32) -> f32 {
  var n = x*747796405u+2891336453u;
  n = ((n >> ((n>>28u)+4u)) ^ n)*277803737u;
  return f32((n>>22u)^n)/4294967296.0;
}
