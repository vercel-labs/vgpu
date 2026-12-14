export fn motionBlurVelocity(v: vec2f) -> vec2f {
  let speed = length(v);
  if (speed == 0.0) { return vec2f(0); }
  return v * (clamp(speed, 0.5, 16.0) / speed);
}

export fn motionBlurWeightExtent(d: f32, zX: f32, zY: f32, rX: f32, rY: f32, extent: f32) -> f32 {
  let radii = vec2f(rY, rX);
  let front = saturate(1.0 + vec2f(zX-zY,zY-zX) / extent);
  let cones = saturate(1.0 - d / radii);
  let cylinders = 1.0 - smoothstep(0.95*radii, 1.05*radii, vec2f(d));
  return dot(front,cones) + 2.0 * cylinders.x * cylinders.y;
}

export fn motionBlurWeight(d: f32, zX: f32, zY: f32, rX: f32, rY: f32) -> f32 {
  return motionBlurWeightExtent(d,zX,zY,rX,rY,0.05);
}

export struct MotionBlurReconstructionState {
  center: vec2i, edge: vec2i, direction: vec2f, jitter: f32, extent: f32,
  depth: f32, radius: f32, sum: vec4f, weight: f32,
  tap: i32, pixel: vec2i, done: bool,
}

// The caller decodes its own colour, positive depth and radius at state.pixel.
export fn motionBlurReconstructionNext(s: MotionBlurReconstructionState) -> vec2i {
  let t = (f32(s.tap)+1.0+s.jitter)/8.0-1.0;
  return clamp(vec2i(floor(vec2f(s.center)+0.5+t*s.direction)),vec2i(0),s.edge);
}

export fn motionBlurReconstructionStart(x: vec2i, edge: vec2i, color: vec4f, depth: f32,
  radius: f32, direction: vec2f, jitter: f32, extent: f32) -> MotionBlurReconstructionState {
  let r = clamp(radius,0.5,16.0);
  let w = 1.0/r;
  var s = MotionBlurReconstructionState(x,edge,direction,jitter,extent,depth,r,color*w,w,0,x,length(direction)<=0.500001);
  s.pixel = motionBlurReconstructionNext(s);
  return s;
}

export fn motionBlurReconstructionStep(state: MotionBlurReconstructionState, color: vec4f,
  depth: f32, radius: f32) -> MotionBlurReconstructionState {
  var s = state;
  if (s.done) { return s; }
  let d = length(vec2f(s.pixel-s.center));
  let a = motionBlurWeightExtent(d,s.depth,depth,s.radius,clamp(radius,0.5,16.0),s.extent);
  s.sum += a*color;
  s.weight += a;
  s.tap += select(1,2,s.tap==6);
  s.done = s.tap>=15;
  s.pixel = motionBlurReconstructionNext(s);
  return s;
}
