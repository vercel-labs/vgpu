// Entry shader of the GPU tests of `ltc-area-lights.wgsl` (gpu.test.ts, through probe.ts). Renders a
// 16 x 1 rgba32float target: texel i evaluates `batch.cases[i]`. `probe.mode` picks the function:
//   0: ltcTableUv(roughness, nv) in xy             1: ltcInverseMatrix(t1) * a
//   2: ltcFrame(normal, view) * a                  3: ltcEdgeIntegral(normalize(a), normalize(b))
//   4: ltcPolygonLight(normal, view, position, ltcInverseMatrix(t1), vertices, count, twoSided) in x
//   5: ltcRectLight(normal, view, position, ltcInverseMatrix(t1), vertices[0], vertices[1], vertices[2], twoSided) in x
//   6: ltcSpecularScale(t2, a)
import { ltcEdgeIntegral, ltcFrame, ltcInverseMatrix, ltcPolygonLight, ltcRectLight, ltcSpecularScale, ltcTableUv } from "./ltc-area-lights.wgsl";

struct Case {
  normal: vec3f, roughness: f32,
  view: vec3f, nv: f32,
  position: vec3f, count: u32,
  a: vec3f, twoSided: u32,
  b: vec3f, _pad: f32,
  t1: vec4f,
  t2: vec4f,
  vertices: array<vec4f, 8>,
}
struct Batch { cases: array<Case, 16> }
struct Probe { mode: u32 }

@group(0) @binding(0) var<uniform> batch: Batch;
@group(0) @binding(1) var<uniform> probe: Probe;

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let c = batch.cases[u32(floor(frag.x))];
  var vertices: array<vec3f, 8>;
  for (var i = 0u; i < 8u; i++) {
    vertices[i] = c.vertices[i].xyz;
  }
  let minv = ltcInverseMatrix(c.t1);
  let twoSided = c.twoSided == 1u;
  switch probe.mode {
    case 0u: { return vec4f(ltcTableUv(c.roughness, c.nv), 0.0, 1.0); }
    case 1u: { return vec4f(minv * c.a, 1.0); }
    case 2u: { return vec4f(ltcFrame(c.normal, c.view) * c.a, 1.0); }
    case 3u: { return vec4f(ltcEdgeIntegral(normalize(c.a), normalize(c.b)), 1.0); }
    case 4u: { return vec4f(ltcPolygonLight(c.normal, c.view, c.position, minv, vertices, c.count, twoSided), 0.0, 0.0, 1.0); }
    case 5u: { return vec4f(ltcRectLight(c.normal, c.view, c.position, minv, vertices[0], vertices[1], vertices[2], twoSided), 0.0, 0.0, 1.0); }
    default: { return vec4f(ltcSpecularScale(c.t2, c.a), 1.0); }
  }
}
