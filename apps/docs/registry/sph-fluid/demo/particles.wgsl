@group(0) @binding(0) var<storage, read> positions: array<vec4f>;
@group(0) @binding(1) var<storage, read> velocities: array<vec4f>;
@group(0) @binding(2) var<uniform> aspect: f32;
struct Drop {
  @builtin(position) clip: vec4f,
  @location(0) uv: vec2f,
  @location(1) colour: vec3f,
}
@vertex fn vs_main(@builtin(vertex_index) vertex: u32, @builtin(instance_index) i: u32) -> Drop {
  let uv = array<vec2f,6>(vec2f(-1,-1), vec2f(1,-1), vec2f(1,1), vec2f(-1,-1), vec2f(1,1), vec2f(-1,1))[vertex];
  let p = positions[i].xyz;
  let extent = max(9.3, 16.3/aspect) * vec2f(aspect, 1);
  let point = (p.xy - vec2f(16,9) + uv * 0.205) / extent;
  let speed = length(velocities[i].xyz);
  let water = mix(vec3f(0.006,0.07,0.51), vec3f(0.025,0.76,0.94), smoothstep(0.,13.,speed));
  let colour = mix(water, vec3f(0.89,1,1), smoothstep(13.,18.,speed));
  return Drop(vec4f(point,0,1), uv, colour * (0.42 + 0.29*p.z));
}
@fragment fn fs_main(drop: Drop) -> @location(0) vec4f {
  let r2 = dot(drop.uv, drop.uv);
  if (r2 > 1.) { discard; }
  let normal = vec3f(drop.uv, sqrt(1. - r2));
  let light = max(0., dot(normal, vec3f(-0.4,0.5,0.76)));
  return vec4f(drop.colour * (0.32 + 0.68*light) + 0.7*pow(light,24.), 1);
}
