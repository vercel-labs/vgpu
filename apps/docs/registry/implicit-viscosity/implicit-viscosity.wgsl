export struct ImplicitViscosityState {
  inverse: mat3x3f,
  product: vec3f,
  residual: vec3f,
  z: vec3f,
  dots: vec3f,
}

// The diagonal block is symmetric positive definite, including for an isolated point.
export fn implicitViscosityInverse(a: mat3x3f) -> mat3x3f {
  let c = cross(a[1], a[2]);
  return mat3x3f(c, cross(a[2], a[0]), cross(a[0], a[1])) * (1.0 / dot(a[0], c));
}
