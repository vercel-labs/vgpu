export struct View { size:vec2f, scale:f32, first:vec4f, second:vec4f, goal:vec2f }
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
