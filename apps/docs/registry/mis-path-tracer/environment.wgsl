// A panorama around the scene. v runs from straight up to straight down.
export fn misSkyPlace(direction: vec3f, rotation: f32) -> vec2f {
  let u = atan2(direction.x,-direction.z)-rotation;
  return vec2f(fract(u/6.283185307+.5),acos(clamp(direction.y,-1.,1.))/3.14159265);
}
export fn misSkyDirection(place: vec2f, rotation: f32) -> vec3f {
  let a = (place.x-.5)*6.283185307+rotation;
  let b = place.y*3.14159265;
  return vec3f(sin(b)*sin(a),cos(b),-sin(b)*cos(a));
}

fn skySum(sums: texture_2d<f32>, x: i32, y: i32) -> f32 {
  if (x < 0) { return 0.; }
  return textureLoad(sums,vec2i(x,y),0).x;
}
fn skyFind(sums: texture_2d<f32>, row: i32, count: i32, u: f32) -> i32 {
  var low = 0;
  var high = count-1;
  while (low < high) {
    let middle = (low+high)/2;
    if (u < textureLoad(sums,vec2i(middle,row),0).x) { high = middle; } else { low = middle+1; }
  }
  return low;
}

// The density of misSkySample toward a place on the map, per steradian.
export fn misSkyPdf(sums: texture_2d<f32>, place: vec2f) -> f32 {
  let size = vec2i(textureDimensions(sums))-vec2i(0,1);
  let q = clamp(vec2i(place*vec2f(size)),vec2i(0),size-1);
  let chance = (skySum(sums,q.x,q.y)-skySum(sums,q.x-1,q.y))*(skySum(sums,q.y,size.y)-skySum(sums,q.y-1,size.y));
  return chance*f32(size.x*size.y)/(19.7392088*max(sin(place.y*3.14159265),1e-4));
}

export struct MisSkySample { place: vec2f, pdf: f32 }
export fn misSkySample(sums: texture_2d<f32>, u: vec2f) -> MisSkySample {
  let size = vec2i(textureDimensions(sums))-vec2i(0,1);
  let y = skyFind(sums,size.y,size.y,u.y);
  let y0 = skySum(sums,y-1,size.y);
  let y1 = skySum(sums,y,size.y);
  let x = skyFind(sums,y,size.x,u.x);
  let x0 = skySum(sums,x-1,y);
  let x1 = skySum(sums,x,y);
  let inside = saturate((u-vec2f(x0,y0))/max(vec2f(x1-x0,y1-y0),vec2f(1e-9)));
  let place = (vec2f(f32(x),f32(y))+min(inside,vec2f(.9999)))/vec2f(size);
  return MisSkySample(place,misSkyPdf(sums,place));
}
