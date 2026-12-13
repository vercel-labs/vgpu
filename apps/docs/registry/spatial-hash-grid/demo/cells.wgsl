struct Screen { size: vec2f, pad: vec2f }
@group(0) @binding(0) var<uniform> screen: Screen;
@group(0) @binding(1) var<storage,read> counts: array<u32>;
@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let p = frag.xy / screen.size * vec2f(160,90);
  let c = vec2u(p);
  let n = f32(counts[c.y*160u+c.x]);
  let r = length(fract(p)-0.5);
  let ink = mix(vec3f(0.012,0.15,0.8),vec3f(0.04,0.95,0.92),smoothstep(0.,7.,n));
  let lit = mix(ink,vec3f(1.,0.51,0.13),smoothstep(7.,14.,n));
  let radius = min(0.46,0.07+0.14*sqrt(n));
  let base = vec3f(0.002,0.005,0.018);
  return vec4f(base + lit * (1.-smoothstep(radius-0.09,radius+0.05,r)) * min(1.,0.04+n*0.25),1.);
}
