struct Display { width: u32, encode: u32 }
@group(0) @binding(0) var<storage,read> mean: array<vec4f>;
@group(0) @binding(1) var<uniform> display: Display;
@fragment fn fs_main(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let c = mean[u32(pos.x)+u32(pos.y)*display.width].rgb;
  let x = c/(1.+c);
  let srgb = select(12.92*x,1.055*pow(x,vec3f(1./2.4))-.055,x>vec3f(.0031308));
  return vec4f(select(x,srgb,display.encode==1u),1.);
}
