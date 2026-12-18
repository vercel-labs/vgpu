import { shEquirectDirection } from "../../../sh-irradiance/sh-irradiance.wgsl";

// Broad bounce from the sweep and two flags. The emitters themselves are direct lights.
@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let d = shEquirectDirection(uv);
  let wall = mix(vec3f(0.13,0.044,0.036), vec3f(0.72,0.55,0.41), smoothstep(-0.2,0.9,d.y));
  let bounce = 0.08 + 0.92*smoothstep(0.36,0.52,abs(d.x));
  return vec4f(wall*bounce + vec3f(1.4,0.94,0.64)*pow(max(0.0,-d.z),6.0),1.0);
}
