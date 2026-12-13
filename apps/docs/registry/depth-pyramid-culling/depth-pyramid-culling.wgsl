// Inclusive top-left and bottom-right pixels; nearest depth in [0,1].
export struct DepthPyramidBounds { rect: vec4f, nearest: f32 }

export fn depthPyramidVisible(bounds: DepthPyramidBounds, depths: vec4f) -> bool {
  return any(depths >= vec4f(bounds.nearest));
}

// Homogeneous clip coordinates: w is forward distance, z/w is the depth
// copied to the pyramid. The extrema of a projected convex box are corners
// unless the box intersects the near plane; in that case keep it unconditionally.
export fn depthPyramidProjectBox(viewProj: mat4x4f, lower: vec3f, upper: vec3f, size: vec2u, near: f32) -> DepthPyramidBounds {
  let limit = vec2f(size-1u);
  var lo = limit;
  var hi = vec2f(0);
  var nearest = 1.0;
  for (var i=0u; i<8u; i++) {
    let q = select(lower,upper,(vec3u(i)&vec3u(1,2,4))!=vec3u(0));
    let p = viewProj*vec4f(q,1);
    if (p.w < near || p.w <= 0.0) { return DepthPyramidBounds(vec4f(0,0,limit),0.0); }
    let pixel = (vec2f(0.5)+vec2f(0.5,-0.5)*p.xy/p.w)*vec2f(size);
    lo = min(lo,pixel);
    hi = max(hi,pixel);
    nearest = min(nearest,p.z/p.w);
  }
  return DepthPyramidBounds(vec4f(max(floor(lo),vec2f(0)),min(ceil(hi),limit)),max(nearest,0.0));
}

export fn depthPyramidLevel(rect: vec4u) -> u32 {
  let span = max(rect.z-rect.x,rect.w-rect.y)+1u;
  var level = 0u;
  while (level < 31u && (1u << level) < span) { level++; }
  return level;
}

// Four offsets into the packed, row-major array. Repeated cells are valid.
export fn depthPyramidCells(size: vec2u, rect: vec4u, level: u32) -> vec4u {
  var dim = size;
  var base = 0u;
  var r = min(rect,size.xyxy-1u);
  for (var k=0u; k<level && any(dim>vec2u(1)); k++) {
    base += dim.x*dim.y;
    dim = (dim+1u)/2u;
    r /= 2u;
  }
  return base+r.xzxz+dim.x*r.yyww;
}
