// The timber: pale where fresh, black and glowing in its cracks where the fire has been.
import { fireSpreadTexel, fireSpreadChar } from "../fire-spread.wgsl";
import { VolumeLamp, volumeLampIrradiance } from "../../volume-lighting/volume-lighting.wgsl";
import { blackbodyColor } from "../../blackbody-color/blackbody-color.wgsl";
import { simplexNoise3 } from "../../simplex-noise/simplex-noise.wgsl";
import { View, project } from "./view-shared.wgsl";
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var state: texture_2d<f32>;
@group(0) @binding(2) var<storage, read> lamp: VolumeLamp;
struct Vertex { @builtin(position) clip: vec4f, @location(0) world: vec3f, @location(1) normal: vec3f, @location(2) state: vec4f }
@vertex fn vs_main(@location(0) point: vec3f, @location(1) normal: vec3f, @location(2) nearest: u32) -> Vertex {
  return Vertex(project(view, point), point, normal, textureLoad(state, fireSpreadTexel(nearest), 0));
}
@fragment fn fs_main(in: Vertex) -> @location(0) vec4f {
  let n = normalize(in.normal);
  let v = normalize(view.eye - in.world);
  let grain = simplexNoise3(in.world * vec3f(38, 38, 38), 3u);
  let fine = simplexNoise3(in.world * 130.0, 4u);
  // Charred timber splits along a net of cracks, and glows there longest.
  let crack = 1.0 - smoothstep(0.03, 0.30, abs(simplexNoise3(in.world * 30.0 + 0.25 * fine, 5u)));
  let edge = 0.22 * grain + 0.10 * fine;
  let char = smoothstep(0.25, 0.75, fireSpreadChar(in.state) + edge * f32(in.state.y < 0.999));
  let wood = mix(vec3f(0.30, 0.175, 0.085), vec3f(0.44, 0.285, 0.155), 0.5 + 0.5 * grain) * (1.0 - 0.12 * fine);
  var albedo = mix(wood, vec3f(0.016, 0.014, 0.013) * (1.0 + 0.6 * fine), char);
  let hot = clamp(in.state.x / 900.0, 0.0, 1.0);
  let ember = char * hot * (0.42 + 0.58 * crack);
  var c = blackbodyColor(800.0 + 480.0 * ember, 1500.0) * 11.0 * ember;
  c += albedo / 3.14159265 * volumeLampIrradiance(lamp, in.world, n);
  let key = vec3f(-0.42, 0.72, 0.55);
  let h = normalize(key + v);
  c += (albedo * max(dot(n, key), 0.0) * 0.9 + 0.06 * pow(max(dot(n, h), 0.0), 40.0)) * vec3f(0.62, 0.74, 1.0);
  c += albedo * vec3f(0.055, 0.065, 0.085) * (0.6 + 0.4 * n.y);
  return vec4f(c, dot(in.world - view.eye, view.forward));
}
