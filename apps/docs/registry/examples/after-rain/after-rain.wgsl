import { raymarchedCloudLayerPcg3d } from "../../raymarched-cloud-layer/raymarched-cloud-layer.wgsl";

// The pane lives in camera space. Each cell carries one spherical cap,
// displaced inside a margin large enough to keep its rim inside the cell.
fn beadHash(cell: vec2i) -> vec3f {
  let h = raymarchedCloudLayerPcg3d(vec3u(vec3i(cell, cell.x + cell.y)));
  return vec3f(h) / 4294967296.;
}

fn bead(p: vec2f) -> vec3f {
  let seed = beadHash(vec2i(floor(p)));
  let radius = 0.035 + 0.205*pow(seed.z, 3.);
  let delta = fract(p) - mix(vec2f(radius*1.25), vec2f(1.-radius*1.25), seed.xy);
  let q = delta / vec2f(radius, radius*(0.92+0.30*seed.x));
  let warped = vec2f(q.x*(1.-0.14*q.y), q.y);
  return vec3f(warped, length(warped));
}

export fn rainBead(p: vec2f) -> vec3f {
  let a = bead(p*5.2+vec2f(3.7,0.2));
  let b = bead(p*13.7+vec2f(0.7,0.4));
  let c = bead(p*34.5);
  if (a.z < 1.) { return a; }
  return select(c,b,b.z < 1.);
}
