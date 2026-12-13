import { streetLampSpace } from "../night-street.wgsl";
struct Lamp { index: u32, width: f32, near: f32 }
@group(0) @binding(0) var<uniform> light: Lamp;
struct Caster { @builtin(position) clip: vec4f, @location(0) metres: f32 }
@vertex fn vs_main(@location(0) point: vec4f) -> Caster {
  let q = streetLampSpace(point.xyz,light.index);
  let z = (q.z-light.near)/(12.0-light.near);
  return Caster(vec4f(2.0*q.xy/light.width,z,1.0),q.z);
}
@fragment fn fs_main(input: Caster) -> @location(0) vec4f {
  return vec4f(input.metres,0,0,1);
}
