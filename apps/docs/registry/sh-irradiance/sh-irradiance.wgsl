// Diffuse light from an environment in nine numbers per colour (Ramamoorthi, Hanrahan, "An Efficient
// Representation for Irradiance Environment Maps", SIGGRAPH 2001). Pure primitive module: functions
// and structs only, no uniforms, no bindings, no entry points.
//
// Conventions: directions are unit vectors in the caller's world frame; the normal points away from
// the surface. The nine real spherical harmonics up to band 2, index l (l + 1) + m:
//
//   Y00  = 0.282095                 Y1-1 = 0.488603 y   Y10 = 0.488603 z   Y11 = 0.488603 x
//   Y2-2 = 1.092548 x y             Y2-1 = 1.092548 y z Y20 = 0.315392 (3 z^2 - 1)
//   Y21  = 1.092548 x z             Y22  = 0.546274 (x^2 - y^2)
//
// The coefficients of a radiance L are L_lm = integral of L(w) Y_lm(w) dw over the sphere (radiance
// times steradians). The irradiance at normal n (watts per square metre for radiance in watts per
// square metre per steradian) is E(n) = sum A_l L_lm Y_lm(n), A_0 = pi, A_1 = 2 pi / 3, A_2 = pi / 4,
// written as in equation 13 of the paper:
//
//   E(n) = c1 L22 (x^2 - y^2) + c3 L20 z^2 + c4 L00 - c5 L20
//        + 2 c1 (L2-2 x y + L21 x z + L2-1 y z) + 2 c2 (L11 x + L1-1 y + L10 z)
//   c1 = 0.429043  c2 = 0.511664  c3 = 0.743125  c4 = 0.886227  c5 = 0.247708
//
// A diffuse surface of albedo a reflects a E(n) / pi. A constant radiance 1 gives E = pi everywhere.

// The coefficients of one environment: rgb in xyz of each entry, w unused (0). The layout is the same
// in a uniform and a storage buffer (9 x 16 bytes).
export struct ShL2 {
  coefficients: array<vec4f, 9>,
}

// The nine basis values Y_lm(direction), in index order l (l + 1) + m. `direction` must be unit.
export fn shBasis9(direction: vec3f) -> array<f32, 9> {
  let x = direction.x;
  let y = direction.y;
  let z = direction.z;
  return array<f32, 9>(
    0.28209479177387814,
    0.4886025119029199 * y,
    0.4886025119029199 * z,
    0.4886025119029199 * x,
    1.0925484305920792 * x * y,
    1.0925484305920792 * y * z,
    0.31539156525252005 * (3.0 * z * z - 1.0),
    1.0925484305920792 * x * z,
    0.5462742152960396 * (x * x - y * y),
  );
}

// The irradiance E(normal) of equation 13. `normal` must be unit. Can be slightly negative opposite a
// very bright, small light (the band limit rings); clamp with max(E, 0) when that matters.
export fn shIrradiance(sh: ShL2, normal: vec3f) -> vec3f {
  let c1 = 0.4290427654048917;
  let c2 = 0.5116633539732441;
  let c3 = 0.7431238683011272;
  let c4 = 0.8862269254527579;
  let c5 = 0.24770795610037571;
  let x = normal.x;
  let y = normal.y;
  let z = normal.z;
  let l = sh.coefficients;
  return c1 * l[8].xyz * (x * x - y * y) + c3 * l[6].xyz * z * z + c4 * l[0].xyz - c5 * l[6].xyz
    + 2.0 * c1 * (l[4].xyz * x * y + l[7].xyz * x * z + l[5].xyz * y * z)
    + 2.0 * c2 * (l[3].xyz * x + l[1].xyz * y + l[2].xyz * z);
}

// The band-limited radiance sum L_lm Y_lm(direction): the environment as nine coefficients see it
// (blurry, for drawing or debugging; not the irradiance).
export fn shRadiance(sh: ShL2, direction: vec3f) -> vec3f {
  let y = shBasis9(direction);
  var sum = vec3f(0.0);
  for (var i = 0u; i < 9u; i++) {
    sum += sh.coefficients[i].xyz * y[i];
  }
  return sum;
}

// The direction of an equirectangular texture coordinate: y up, u = 0.5 looks along -z, u grows
// towards +x, v = 0 is straight up and v = 1 straight down.
//   theta = pi v, phi = 2 pi (u - 0.5), direction = (sin theta sin phi, cos theta, -sin theta cos phi)
export fn shEquirectDirection(uv: vec2f) -> vec3f {
  let theta = 3.141592653589793 * uv.y;
  let phi = 6.283185307179586 * (uv.x - 0.5);
  return vec3f(sin(theta) * sin(phi), cos(theta), -sin(theta) * cos(phi));
}

// The equirectangular texture coordinate of a unit direction (the inverse of shEquirectDirection).
// At the poles (x = z = 0) u is 0.5. z = 0 is answered without atan2, whose result for a zero second
// argument differs between drivers.
export fn shEquirectUv(direction: vec3f) -> vec2f {
  let side = select(0.75, 0.25, direction.x < 0.0);
  let around = atan2(direction.x, -direction.z) / 6.283185307179586 + 0.5;
  let u = select(select(around, side, direction.z == 0.0), 0.5, direction.x == 0.0 && direction.z == 0.0);
  let v = acos(clamp(direction.y, -1.0, 1.0)) / 3.141592653589793;
  return vec2f(u, v);
}

// The solid angle of row `row` of an equirectangular texture `size` texels wide and high, per texel:
// (2 pi / width) (cos theta0 - cos theta1), exact for the band between the row's edges. Written as
// 2 sin(mid) sin(half) so it keeps its digits in f32 for thin rows.
export fn shEquirectTexelSolidAngle(row: u32, size: vec2u) -> f32 {
  let halfHeight = 1.5707963267948966 / f32(size.y);
  let middle = 3.141592653589793 * (f32(row) + 0.5) / f32(size.y);
  return 6.283185307179586 / f32(size.x) * 2.0 * sin(middle) * sin(halfHeight);
}
