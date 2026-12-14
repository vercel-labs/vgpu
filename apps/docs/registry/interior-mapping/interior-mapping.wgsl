export struct InteriorMappingHit { position: vec3f, uv: vec2f, face: u32 }
export struct InteriorMappingLayer { uv: vec2f, visible: bool }

// Start on the opening at z=0. Parallel components cannot select a side,
// even when the entry is on that boundary. Back, x, y in order of priority.
export fn interiorMappingHit(entry: vec2f, slope: vec2f, depth: f32) -> InteriorMappingHit {
  let boundary = select(vec2f(0), vec2f(1), slope > vec2f(0));
  let parallel = slope == vec2f(0);
  let planes = (boundary-entry)/select(slope,vec2f(1),parallel);
  let limit = select(planes,vec2f(depth),parallel);
  let z = min(depth,min(limit.x,limit.y));
  let p = vec3f(saturate(entry+z*slope),z);
  if (z == depth) { return InteriorMappingHit(p,p.xy,0u); }
  if (z == limit.x) {
    return InteriorMappingHit(p,vec2f(z/depth,p.y),select(1u,2u,slope.x>0.0));
  }
  return InteriorMappingHit(p,vec2f(p.x,z/depth),select(3u,4u,slope.y>0.0));
}

export fn interiorMappingLayer(entry: vec2f, slope: vec2f, hit: InteriorMappingHit, depth: f32) -> InteriorMappingLayer {
  return InteriorMappingLayer(entry+depth*slope,depth<hit.position.z);
}

export fn interiorMappingSlope(ray:vec3f, tangent:vec3f, bitangent:vec3f, normal:vec3f, cellSize:vec2f) -> vec2f {
  return vec2f(dot(ray,tangent),dot(ray,bitangent))/(-dot(ray,normal)*cellSize);
}
// Offset before floor/fract so neighbouring rooms participate in coverage.
export fn interiorMappingSample(cell:vec2f, dx:vec2f, dy:vec2f, tap:u32) -> vec2f {
  let q=array<vec2f,4>(vec2f(-3,-1),vec2f(1,-3),vec2f(3,1),vec2f(-1,3))[tap];
  return cell+(dx*q.x+dy*q.y)*.125;
}
