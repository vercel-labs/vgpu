import { motionBlurWeight } from "../motion-blur-reconstruction.wgsl";
@group(0) @binding(0) var image: texture_2d<f32>;
@group(0) @binding(1) var velocities: texture_2d<f32>;
@group(0) @binding(2) var depths: texture_2d<f32>;
@group(0) @binding(3) var neighbours: texture_2d<f32>;
fn radius(p: vec2i) -> f32 {
  return clamp(length(textureLoad(velocities,p,0).xy),0.5,16.0);
}
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let x = vec2i(p.xy);
  let center = textureLoad(image,x,0);
  let direction = textureLoad(neighbours,x/16,0).xy;
  if (length(direction)<=0.500001) { return center; }
  let z = textureLoad(depths,x,0).r;
  let r = radius(x);
  let noise = (f32((13*x.x+7*x.y)%16)+0.5)/16.0 - 0.5;
  let edge = vec2i(textureDimensions(image))-1;
  var weight = 1.0/r;
  var sum = center*weight;
  for (var i=0; i<15; i++) {
    if (i==7) { continue; }
    let t = (f32(i)+1.0+noise)/8.0-1.0;
    let y = clamp(vec2i(floor(p.xy+t*direction)),vec2i(0),edge);
    let a = motionBlurWeight(length(vec2f(y-x)),z,textureLoad(depths,y,0).r,r,radius(y));
    sum += a*textureLoad(image,y,0);
    weight += a;
  }
  return sum/weight;
}
