export struct CardGrassVertex { position: vec3f, uv: vec2f }

// Three vertical planes occupy [0, pi); disable face culling.
export fn cardGrassVertex(i:u32, root:vec3f, size:vec2f, yaw:f32, wind:vec2f) -> CardGrassVertex {
  let corner = array<u32,6>(0,1,2,2,1,3)[i%6u];
  let uv = vec2f(f32(corner&1u),f32(corner>>1u));
  let angle = yaw + f32(i/6u)*1.0471975512;
  let lateral = vec2f(cos(angle),sin(angle)) * (uv.x-.5)*size.x + wind*uv.y;
  return CardGrassVertex(root+vec3f(lateral.x,size.y*uv.y,lateral.y),uv);
}

// Positive inside the tuft. Fan seven blades out from a narrow root.
export fn cardGrassMask(uv:vec2f, seed:f32) -> f32 {
  let x = (uv.x-.5)*7.0/(.64+.36*uv.y*uv.y);
  let id = round(x);
  let height = .98-.24*fract(seed+id*.618)-.055*abs(id);
  return min(3.5-abs(id),.54*(1.0-uv.y/height)-abs(x-id));
}
