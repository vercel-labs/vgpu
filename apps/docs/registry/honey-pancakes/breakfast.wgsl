export struct View { size: vec2f, scale: f32, melt: f32 }
export fn eye() -> vec3f { return vec3f(0,0.395,0.9186811); }
export fn up() -> vec3f { return vec3f(0,0.9186811,-0.395); }
export fn coil(x: f32, angle: f32, t: f32) -> vec3f {
  // A turn moves down towards the handoff at t=0. Each older loop
  // widens as its weight settles, with a slight eccentricity at the fold.
  let a = angle + t*6.283185;
  let radius = (1.79-0.18*t+0.17*sin(2*a+t+angle))*(1-smoothstep(3.55,4.15,t));
  let y = 7.06+0.77*t+0.055*sin(a+1.3*t);
  let sway = 0.22*sin(1.8*t+angle)*smoothstep(0.0,1.0,t)*(1-smoothstep(3.6,4.4,t));
  return vec3f(x+radius*cos(a)+sway, y, 2.9+radius*sin(a));
}

export fn spillAngle(theta: f32, fourth: bool) -> f32 {
  if (fourth && theta > -0.37 && theta < 0.01) { return -0.17; }
  return select(select(-0.57,0.19,theta > -0.19),0.83,theta > 0.51);
}
