import { windBendMain, windDetailFlutter } from "../length-preserving-wind-bend.wgsl";

export struct Plant {
  @location(0) point: vec3f,
  @location(1) tint: vec4f,
  @location(2) root: vec4f,
  @location(3) variation: vec4f,
}

// Work in the specimen's rest units, then scale the whole plant at its pivot.
export fn swaying(v: Plant, weather: vec4f) -> vec3f {
  let flex = v.variation.z;
  if (flex == 0.0) { return v.point; }
  let yaw = v.variation.xy;
  let xz = v.point.x*yaw + v.point.z*vec2f(-yaw.y, yaw.x);
  let rest = vec3f(xz.x, v.point.y, xz.y);
  if (weather.y == 0.0) { return v.root.xyz + v.root.w*rest; }
  let phase = v.variation.w;
  let t = weather.x;
  let wave = 1.72*t - v.root.x*0.98 + v.root.z*0.46 + 0.3*phase;
  let front = pow(0.5 + 0.5*sin(wave), 3.0);
  let gust = weather.y*(0.12 + front + 0.09*sin(3.4*t+4.0*phase));
  let wind = vec2f(0.24, 0.06*cos(wave))*gust*flex;
  // The taller saplings need a distinct profile: about a metre of crown travel
  // at full gust while the lower trunk stays nearly upright.
  let tree = flex < 0.5;
  let scale = select(0.54, 0.275, tree);
  var bent = windBendMain(rest, wind, scale);
  if (weather.z > 0.5) {
    let h = rest.y*scale;
    let response = h*(2.0+h);
    bent = rest + vec3f(wind.x, 0, wind.y)*response*response;
  }
  let axis = normalize(vec3f(yaw.x, 0.4, yaw.y));
  let flutter = select(vec2f(0.04,0.065), vec2f(0.092,0.084), tree);
  let speed = select(1.0, 1.52, tree);
  let delta = windDetailFlutter(axis, t*speed, vec2f(phase+rest.x, rest.y+phase), flutter*v.tint.w*gust);
  return v.root.xyz + v.root.w*(bent+delta);
}

export const sunlight = vec3f(0.343, 0.207, -0.916);
export fn lightClip(p: vec3f) -> vec4f {
  let side = normalize(vec3f(-sunlight.z, 0, sunlight.x));
  let vertical = cross(side, sunlight);
  return vec4f(dot(p,side)/8.0, (dot(p,vertical)-0.5)/4.5, 0.5-dot(p,sunlight)/32.0, 1);
}

// Shift the lens toward the tree in portrait rather than cropping out the subject.
export fn lensShift(aspect: f32) -> f32 {
  return 0.65*(1.0-smoothstep(0.45,1.3,aspect));
}

export fn viewRay(ndc: vec2f, aspect: f32) -> vec3f {
  return normalize(vec3f(ndc.x*aspect-lensShift(aspect), -ndc.y-0.15, -2.25));
}
