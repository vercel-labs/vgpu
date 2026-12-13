struct Screen { size: vec2f, pad: vec2f }
@group(0) @binding(0) var<uniform> screen: Screen;
@group(0) @binding(1) var<storage,read> counts: array<u32>;
@group(0) @binding(2) var<storage,read> offsets: array<u32>;
@group(0) @binding(3) var<storage,read> indices: array<u32>;
@group(0) @binding(4) var<storage,read> positions: array<vec4f>;
@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let p = frag.xy / screen.size * vec2f(160,90);
  let query = positions[72].xy;
  let lens = (p-query)/7.;
  if (length(lens)<2.2) {
    let local = lens+1.5;
    let cell = vec2u(floor(query)+floor(local)-1.);
    let key = cell.y*160u+cell.x;
    let pixel = floor(query)-1.+local;
    var colour = vec3f(0.005,0.014,0.044);
    if (all(abs(lens)<vec2f(1.5))) {
      let grid = max(abs(fract(local).x-0.5),abs(fract(local).y-0.5));
      colour += vec3f(0.025,0.085,0.14)*smoothstep(0.475,0.5,grid);
      for (var k=0u; k<counts[key]; k++) {
        let point = positions[indices[offsets[key]+k]].xy;
        let ink = select(vec3f(0.04,0.4,0.75),vec3f(1,0.5,0.05),distance(point,query)<=1.);
        colour=max(colour,ink*(1.-smoothstep(0.033,0.06,distance(point,pixel))));
      }
    }
    let ring = abs(length(lens)-2.18);
    let d = distance(query,pixel);
    colour += vec3f(0.15,0.65,0.82)*(1.-smoothstep(0.005,0.025,min(ring,abs(d-1.))));
    return vec4f(mix(colour,vec3f(1),1.-smoothstep(0.064,0.085,d)),1);
  }
  let c = vec2u(p);
  let n = f32(counts[c.y*160u+c.x]);
  let r = length(fract(p)-0.5);
  let ink = mix(vec3f(0.012,0.15,0.8),vec3f(0.04,0.95,0.92),smoothstep(0.,7.,n));
  let lit = mix(ink,vec3f(1.,0.51,0.13),smoothstep(7.,14.,n));
  let radius = min(0.46,0.07+0.14*sqrt(n));
  let base = vec3f(0.002,0.005,0.018);
  return vec4f(base + lit * (1.-smoothstep(radius-0.09,radius+0.05,r)) * min(1.,0.04+n*0.25),1.);
}
