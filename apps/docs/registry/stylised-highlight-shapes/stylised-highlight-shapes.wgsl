export struct HighlightShapeParams {
  shift:vec2f, scale:vec2f, split:vec2f, angle:f32, square:f32,
}
fn highlightProject(h:vec3f,xy:vec2f) -> vec3f {
  let v = vec3f(xy,h.z);
  if (dot(v,v)<1e-12) {return h;}
  return normalize(v);
}
export fn highlightTranslate(h:vec3f,p:vec2f) -> vec3f {
  return highlightProject(h,h.xy+p);
}
export fn highlightRotate(h:vec3f,a:f32) -> vec3f {
  let u = vec2f(cos(a),sin(a));
  return vec3f(h.x*u+h.y*vec2f(-u.y,u.x),h.z);
}
export fn highlightScale(h:vec3f,p:vec2f) -> vec3f {
  return highlightProject(h,h.xy*(1.-p));
}
export fn highlightSplit(h:vec3f,p:vec2f) -> vec3f {
  return highlightProject(h,h.xy-select(-p,p,h.xy>=vec2f(0)));
}
export fn highlightSquare(h:vec3f,k:f32) -> vec3f {
  // sin²(2 acos(m)) = 4 m² (1-m²), mirrored into all quadrants.
  let m2 = max(h.x*h.x,h.y*h.y);
  return highlightProject(h,h.xy*(1.-4.*k*m2*(1.-m2)));
}
export fn highlightHalfVector(h:vec3f,p:HighlightShapeParams) -> vec3f {
  let local = highlightRotate(highlightTranslate(h,p.shift),p.angle);
  let lobes = highlightSplit(highlightScale(local,p.scale),p.split);
  return highlightRotate(highlightSquare(lobes,p.square),-p.angle);
}
export fn highlightMask(nDotH:f32,size:f32,w:f32) -> f32 {
  let d = nDotH-(1.-size);
  if (w<=0.) {return select(0.,1.,d>0.);}
  return saturate(.5+d/w);
}
