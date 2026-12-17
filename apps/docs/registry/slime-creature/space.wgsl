export struct View { size:vec2f, scale:f32, first:vec4f, second:vec4f, eyes:vec4f, otherLid:f32 }
export fn eye()->vec3f{return vec3f(0,0.5,0.8660254);}
export fn up()->vec3f{return vec3f(0,0.8660254,-0.5);}
// The window is on the x=-10 wall. Project both sunlight and reflections
// into the same four panes, varying the penumbra with distance to the wall.
export fn sunlight()->vec3f {return normalize(vec3f(-1.7,1,-.82));}
export fn panes(p:vec3f,dir:vec3f,soft:f32)->f32 {
  if(dir.x>=-.001){return 0.;}
  let t=(-10.-p.x)/dir.x;
  let uv=p.zy+dir.zy*t-vec2f(-5.0,6.25);
  let s=soft*(1.+.055*t);
  let border=vec2f(6.55,4.04)-abs(uv);
  let frame=smoothstep(-s,s,min(border.x,border.y));
  let bars=abs(uv+vec2f(-2.05,1.33))-vec2f(.185,.115);
  return frame*smoothstep(-s,s,min(bars.x,bars.y));
}
export fn grain(p:vec2f)->f32{
  let ring=p.y+.065*sin(1.3*p.x+sin(p.y))+.017*sin(3*p.y+2*p.x);
  let curl=sin(ring*7.+.8*sin(2.*p.x));
  return .036*curl+.035*sin(14*ring+curl)+.023*sin(47*ring+sin(21*ring))+.014*sin(93*ring+3*sin(9*ring));
}
