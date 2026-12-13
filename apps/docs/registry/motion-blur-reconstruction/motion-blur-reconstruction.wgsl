export fn motionBlurVelocity(v: vec2f) -> vec2f {
  let speed = length(v);
  if (speed == 0.0) { return vec2f(0); }
  return v * (clamp(speed, 0.5, 16.0) / speed);
}

export fn motionBlurWeight(d: f32, zX: f32, zY: f32, rX: f32, rY: f32) -> f32 {
  let radii = vec2f(rY, rX);
  let front = saturate(1.0 + vec2f(zX-zY,zY-zX) / 0.05);
  let cones = saturate(1.0 - d / radii);
  let cylinders = 1.0 - smoothstep(0.95*radii, 1.05*radii, vec2f(d));
  return dot(front,cones) + 2.0 * cylinders.x * cylinders.y;
}
