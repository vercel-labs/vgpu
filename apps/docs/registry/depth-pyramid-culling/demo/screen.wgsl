@group(0) @binding(0) var<uniform> resolution: vec2f;
@group(0) @binding(1) var<storage,read> flags: array<u32>;
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let uv = p.xy/resolution;
  let q = vec2f(fract(uv.x*2.0),uv.y)*vec2f(24,27);
  let cell = vec2u(q);
  let live = flags[cell.y*24u+cell.x]!=0u;
  let local = abs(fract(q)-0.5);
  let r = max(local.x,local.y);
  let backdrop = vec3f(0.018,0.047,0.095);
  let stone = mix(vec3f(0.19,0.23,0.29),vec3f(0.4,0.45,0.51),1.0-uv.y);
  var color = select(stone,backdrop,live);
  if (live) {
    color = mix(color,vec3f(0.22,0.95,0.81),1.0-smoothstep(0.025,0.085,abs(r-0.29)));
  } else if (uv.x<0.5 && r<0.32) {
    color = mix(vec3f(0.24,0.17,0.2),vec3f(1.0,0.52,0.36),1.0-smoothstep(0.04,0.11,abs(local.x-local.y)));
  }
  if (abs(uv.x-0.5)<0.006) { color=vec3f(0.02); }
  return vec4f(color,1);
}
