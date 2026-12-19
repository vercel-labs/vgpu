import { galleryFilm } from "../film.wgsl";
struct Display { size: vec2u, encode: u32, exposure: f32, samples: u32 }
@group(0) @binding(0) var<storage,read> mean: array<vec4f>;
@group(0) @binding(1) var<uniform> display: Display;
fn colour(p: vec2i) -> vec3f {
  let i = vec2u(clamp(p,vec2i(0),vec2i(display.size)-1));
  return galleryFilm(mean[i.x+i.y*display.size.x].rgb * display.exposure);
}
fn earlyEstimate(p: vec2i) -> vec3f {
  // Use a local pilot estimate so a single bright path cannot isolate itself.
  var center = vec3f(0.);
  for (var j=-1; j<=1; j++) {
    for (var i=-1; i<=1; i++) { center += colour(p+vec2i(i,j))/9.; }
  }
  var sum = vec3f(0.);
  var weights = 0.;
  for(var y=-3; y<=3; y++) {
    for(var x=-3; x<=3; x++) {
      let sample = colour(p+vec2i(x,y));
      let d = sample-center;
      let w = exp(-9.*dot(d,d)-.095*f32(x*x+y*y));
      sum += sample*w;
      weights += w;
    }
  }
  return sum/weights;
}

@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = vec2i(pos.xy);
  var pixel = colour(p);
  // No spatial filtering at convergence, including no pilot estimate.
  if (display.samples < 64u) {
    pixel = mix(earlyEstimate(p),pixel,smoothstep(4.,64.,f32(display.samples)));
  }
  let uv = pos.xy/vec2f(display.size)-.5;
  let c = pixel*(1.-.54*dot(uv,uv));
  let srgb = select(c*12.92,1.055*pow(c,vec3f(1./2.4))-.055,c>vec3f(.0031308));
  return vec4f(select(c,srgb,display.encode==1u),1.);
}
