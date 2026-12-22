// The WGSL side of `./orbit.ts` for views that build their camera in a shader. `orbit` is the page's
// eased offset as (yaw, pitch, zoom): radians around +Y, radians of elevation, a factor on distance.
// (0, 0, 1) returns the authored camera exactly, which is what the cards draw.

/** The authored `eye` turned around `pivot` by `orbit`; elevation stays within ±1.5 rad. */
export fn orbitEye(eye: vec3f, pivot: vec3f, orbit: vec3f) -> vec3f {
  if (all(orbit == vec3f(0.0, 0.0, 1.0))) { return eye; }
  let offset = eye - pivot;
  let distance = length(offset);
  let yaw = atan2(offset.x, offset.z) + orbit.x;
  let pitch = clamp(asin(offset.y / distance) + orbit.y, -1.5, 1.5);
  return pivot + distance * orbit.z * vec3f(cos(pitch) * sin(yaw), sin(pitch), cos(pitch) * cos(yaw));
}

/** The authored view `direction` turned by `orbit`'s yaw and pitch, for cameras that stand still. */
export fn lookDirection(direction: vec3f, orbit: vec3f) -> vec3f {
  if (orbit.x == 0.0 && orbit.y == 0.0) { return direction; }
  let length = length(direction);
  let yaw = atan2(direction.x, direction.z) + orbit.x;
  let pitch = clamp(asin(direction.y / length) + orbit.y, -1.5, 1.5);
  return length * vec3f(cos(pitch) * sin(yaw), sin(pitch), cos(pitch) * cos(yaw));
}

fn lookFrame(eye: vec3f, pivot: vec3f) -> mat3x3f {
  let forward = normalize(pivot - eye);
  let right = normalize(cross(forward, vec3f(0.0, 1.0, 0.0)));
  return mat3x3f(right, cross(right, forward), forward);
}

/** A view `ray` of the camera at `eye` looking at `pivot`, turned to match `orbitEye(eye, pivot, orbit)`. */
export fn orbitRay(ray: vec3f, eye: vec3f, pivot: vec3f, orbit: vec3f) -> vec3f {
  if (all(orbit == vec3f(0.0, 0.0, 1.0))) { return ray; }
  return lookFrame(orbitEye(eye, pivot, orbit), pivot) * (ray * lookFrame(eye, pivot));
}
