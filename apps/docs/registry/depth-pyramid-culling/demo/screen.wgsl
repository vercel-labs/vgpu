@group(0) @binding(0) var<uniform> resolution: vec2f;
@group(0) @binding(1) var<storage, read> flags: array<u32>;
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let g = (p.xy - 0.5*resolution) * (72.0/resolution.y) + vec2f(64,36);
  let tile = floor(g);
  let index = u32(tile.y)*128u + u32(fract(tile.x/128.0)*128.0);
  let r = distance(tile,vec2f(74,30));
  let edge = abs(fract(g)-0.5);
  let glow = 1.0-smoothstep(0.38,0.49,max(edge.x,edge.y));
  let sky = mix(vec3f(0.21,0.19,0.53),vec3f(1,0.39,0.24),smoothstep(0.0,41.0,tile.y));
  let lit = mix(sky,vec3f(1.0,0.92,0.57),1.0-smoothstep(13.0,17.0,r));
  let dark = vec3f(0.16,0.19,0.36)*(1.0-glow*0.55);
  return vec4f(select(dark,lit*(0.57+0.43*glow),flags[index]!=0u),1.0);
}
