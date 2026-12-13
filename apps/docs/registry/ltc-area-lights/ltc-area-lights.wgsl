// Polygonal area lights on GGX surfaces with linearly transformed cosines (Heitz, Dupuy, Hill, Neubelt,
// "Real-Time Polygonal-Light Shading with Linearly Transformed Cosines", SIGGRAPH 2016). Pure primitive
// module: functions only, no uniforms, no bindings, no entry points. Written from the paper; the fitted
// tables it reads come from the authors' repository (see ltc-tables.ts for their notice).
//
// Conventions: world-space positions; `normal` and `view` unit, view pointing away from the surface;
// `roughness` perceptual (alpha = roughness^2, as in ggx-microfacet-brdf). A light is a planar convex
// polygon of 3 to 8 vertices; it emits on the side from which its vertices run counter-clockwise, or on
// both sides when `twoSided`. The functions return the polygon's integral of the transformed cosine
// distribution D_o: the cosine-weighted form factor for the identity matrix (diffuse), or the GGX lobe's
// share for the table's matrix (specular).
//
//   frame:       T1 = normalize(V - N (V.N)), T2 = N x T1;  local = (T1.x, T2.x, N.x) for x = p_i - P
//   transform:   L_i = Minv local_i,  Minv columns (t1.x, 0, t1.y), (0, 1, 0), (t1.z, 0, t1.w) from the table
//   clip:        the polygon L_i against the horizon z = 0 (convex: at most one more vertex)
//   integral:    E = (1 / 2 pi) sum_i acos(l_i . l_j) (l_i x l_j / |l_i x l_j|).z,  l = L / |L|, j = i + 1
//                (taken with the sign that makes the lit side positive)
//   radiance:    L_light (albedo E_identity + (f0 t2.x + (1 - f0) t2.y) E_Minv)
//
// Table lookups: uv = ltcTableUv(roughness, nv); t1 from the matrix table, t2 from the amplitude table,
// with a linear, clamped sampler.

const LTC_PI: f32 = 3.141592653589793;

// Texels per side of the fitted tables.
export const LTC_TABLE_SIZE: f32 = 64.0;

// The most vertices a light may have.
export const LTC_MAX_VERTICES: u32 = 8u;

// The identity transform: pass it as `inverseMatrix` for the diffuse (cosine) integral.
export const LTC_IDENTITY: mat3x3f = mat3x3f(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 1.0, 0.0), vec3f(0.0, 0.0, 1.0));

// Where the tables are sampled: (roughness, sqrt(1 - nv)) mapped onto the texel centres.
export fn ltcTableUv(roughness: f32, nv: f32) -> vec2f {
  let at = vec2f(saturate(roughness), sqrt(1.0 - saturate(nv)));
  return at * (LTC_TABLE_SIZE - 1.0) / LTC_TABLE_SIZE + 0.5 / LTC_TABLE_SIZE;
}

// The inverse transform from a matrix-table texel t1: its columns are (t1.x, 0, t1.y), (0, 1, 0) and
// (t1.z, 0, t1.w) (the table stores column 0 row 0, column 0 row 2, column 2 row 0, column 2 row 2).
export fn ltcInverseMatrix(t1: vec4f) -> mat3x3f {
  return mat3x3f(vec3f(t1.x, 0.0, t1.y), vec3f(0.0, 1.0, 0.0), vec3f(t1.z, 0.0, t1.w));
}

// The rows (T1, T2, N) of the shading frame: T1 is the view projected on the surface (any tangent when
// the view is along the normal).
export fn ltcFrame(normal: vec3f, view: vec3f) -> mat3x3f {
  let projected = view - normal * dot(view, normal);
  let fallback = select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 1.0, 0.0), abs(normal.x) > 0.9);
  let t1 = normalize(select(projected, fallback - normal * dot(fallback, normal), dot(projected, projected) < 1e-12));
  return transpose(mat3x3f(t1, cross(normal, t1), normal));
}

// The integral of one edge between unit vectors a and b: acos(a.b) (a x b) / |a x b|. The angle is
// taken as 2 atan(|a - b| / |a + b|), which keeps its digits for nearly equal and nearly perpendicular
// vectors, where acos does not on every GPU. For nearly equal vectors (|a x b| < 1e-6) the ratio
// theta / sin(theta) is 1 to f32 precision.
export fn ltcEdgeIntegral(a: vec3f, b: vec3f) -> vec3f {
  let c = cross(a, b);
  let s = length(c);
  let sum = length(a + b);
  let theta = select(LTC_PI, 2.0 * atan(length(a - b) / sum), sum > 1e-7);
  return c * select(theta / s, 1.0, s < 1e-6);
}

// The polygon `count` vertices (already in the transformed local frame) clipped against z = 0 and
// integrated: 0 below the horizon. `twoSided` folds the back side onto the front.
export fn ltcClippedIntegral(vertices: array<vec3f, 8>, count: u32, twoSided: bool) -> f32 {
  var clipped: array<vec3f, 9>;
  var n = 0u;
  for (var i = 0u; i < count; i++) {
    let a = vertices[i];
    let b = vertices[(i + 1u) % count];
    if (a.z >= 0.0) {
      clipped[n] = a;
      n += 1u;
    }
    if ((a.z >= 0.0) != (b.z >= 0.0)) {
      clipped[n] = mix(a, b, a.z / (a.z - b.z));
      n += 1u;
    }
  }
  if (n < 3u) {
    return 0.0;
  }
  var sum = 0.0;
  for (var i = 0u; i < n; i++) {
    sum += ltcEdgeIntegral(normalize(clipped[i]), normalize(clipped[(i + 1u) % n])).z;
  }
  let e = -sum / (2.0 * LTC_PI);
  return select(max(e, 0.0), abs(e), twoSided);
}

// The integral of D_o over a convex polygon light of `count` (3 to 8) world-space vertices, seen from
// `position` with `normal` and `view`; `inverseMatrix` is ltcInverseMatrix(t1) for the specular lobe or
// the identity for diffuse.
export fn ltcPolygonLight(normal: vec3f, view: vec3f, position: vec3f, inverseMatrix: mat3x3f, vertices: array<vec3f, 8>, count: u32, twoSided: bool) -> f32 {
  let toLocal = inverseMatrix * ltcFrame(normal, view);
  var local: array<vec3f, 8>;
  let n = min(count, LTC_MAX_VERTICES);
  for (var i = 0u; i < n; i++) {
    local[i] = toLocal * (vertices[i] - position);
  }
  return ltcClippedIntegral(local, n, twoSided);
}

// A rectangle light given by its centre, its half-extent vectors (perpendicular) and two-sidedness. It
// emits towards halfX x halfY.
export fn ltcRectLight(normal: vec3f, view: vec3f, position: vec3f, inverseMatrix: mat3x3f, centre: vec3f, halfX: vec3f, halfY: vec3f, twoSided: bool) -> f32 {
  var corners: array<vec3f, 8>;
  corners[0] = centre - halfX - halfY;
  corners[1] = centre + halfX - halfY;
  corners[2] = centre + halfX + halfY;
  corners[3] = centre - halfX + halfY;
  return ltcPolygonLight(normal, view, position, inverseMatrix, corners, 4u, twoSided);
}

// The specular colour of the GGX lobe for f0: f0 magnitude + (1 - f0) Fresnel term, from an
// amplitude-table texel t2.
export fn ltcSpecularScale(t2: vec4f, f0: vec3f) -> vec3f {
  return f0 * t2.x + (1.0 - f0) * t2.y;
}
