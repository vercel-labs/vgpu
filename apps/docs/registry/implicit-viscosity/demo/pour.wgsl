@group(0) @binding(0) var<storage, read> left: array<vec4f>;
@group(0) @binding(1) var<storage, read> right: array<vec4f>;
@group(0) @binding(2) var<uniform> aspect: f32;
struct Drop {
  @builtin(position) clip: vec4f,
  @location(0) uv: vec2f,
  @location(1) colour: vec3f,
}
@vertex fn vs_main(@builtin(vertex_index) vertex: u32, @builtin(instance_index) i: u32) -> Drop {
  let uv = array<vec2f,6>(vec2f(-1,-1), vec2f(1,-1), vec2f(1,1), vec2f(-1,-1), vec2f(1,1), vec2f(-1,1))[vertex];
  let n = arrayLength(&left);
  let thick = i >= n;
  let p = select(left[i%n],right[i%n],thick).xyz;
  let extent = max(9.8, 16.8/aspect) * vec2f(aspect, 1);
  let center = p.xy - vec2f(8,8.4) + vec2f(select(-8.35,8.35,thick),0);
  let point = (center + uv*0.235) / extent;
  let colour = select(vec3f(0.025,0.52,0.94),vec3f(1,0.34,0.028),thick);
  return Drop(vec4f(point,0,1), uv, colour * (0.4 + 0.18*p.z));
}
@fragment fn fs_main(drop: Drop) -> @location(0) vec4f {
  let r2 = dot(drop.uv, drop.uv);
  if (r2 > 1.) { discard; }
  let normal = vec3f(drop.uv, sqrt(1. - r2));
  let light = max(0., dot(normal, vec3f(-0.4,0.5,0.76)));
  return vec4f(drop.colour * (0.32 + 0.68*light) + 0.7*pow(light,24.), 1);
}
