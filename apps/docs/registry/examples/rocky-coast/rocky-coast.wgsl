export struct CoastCamera {
  eye: vec3f, time: f32,
  forward: vec3f, aspect: f32,
  right: vec3f, tanY: f32,
  up: vec3f, pad: f32,
}

export fn coastProject(c: CoastCamera, world: vec3f) -> vec4f {
  let p = world - c.eye;
  return vec4f(dot(p, c.right) / (c.tanY * c.aspect), dot(p, c.up) / c.tanY, 0.15, dot(p, c.forward));
}

// A fixed fan, denser close to the camera; distance is positive toward -Z.
export fn coastGrid(uv: vec2f) -> vec2f {
  let d = 2.0 * exp2(uv.y * 8.0) - 1.0 - 2.0 * (1.0 - smoothstep(0.0,0.26,uv.y));
  return vec2f((uv.x - 0.5) * 2.8 * max(4.0,d + 1.0), -d);
}

export fn coastGridUv(p: vec2f) -> vec2f {
  return vec2f(0.5 + p.x / 160.0, -p.y / 160.0);
}

export struct CoastVertex { position: vec4f, surface: vec4f }

export fn coastVertex(i: u32, columns: u32) -> vec2u {
  let cell = i / 6u;
  let corners = array<vec2u, 6>(vec2u(0,0), vec2u(1,0), vec2u(0,1), vec2u(0,1), vec2u(1,0), vec2u(1,1));
  return vec2u(cell % columns, cell / columns) + corners[i % 6u];
}

export fn coastMist(color: vec3f, distance: f32) -> vec3f {
  return mix(color, vec3f(0.49, 0.575, 0.62), 1.0 - exp(-distance * 0.0046));
}
