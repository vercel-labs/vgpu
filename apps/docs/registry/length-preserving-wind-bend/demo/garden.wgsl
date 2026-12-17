import { windBendMain, windDetailFlutter } from "../length-preserving-wind-bend.wgsl";

@group(0) @binding(0) var<uniform> view: vec4f;
struct Vertex { @builtin(position) clip: vec4f, @location(0) tint: vec3f }

// One branch per instance. Draw tall flowering stems first, short foliage in front.
@vertex fn vs_main(@builtin(vertex_index) i: u32, @builtin(instance_index) id: u32) -> Vertex {
  let bush = f32(id % 5u) - 2.0;
  let layer = id / 5u;
  let seed = fract((f32(id) + 1.0) * vec3f(0.7548777, 0.5698403, 0.438579));
  let flower = layer < 3u;
  let root = vec2f(bush * 0.78, -1.08);
  let lean = select((seed.x - 0.5) * 1.12, (f32(layer) - 1.0) * 0.27 + 0.13 * (seed.x - 0.5), flower);
  let height = select(1.02 - 0.035 * f32(layer) + 0.24 * seed.z + 0.12 * cos(3.0 * bush),
                      1.29 + 0.54 * seed.z, flower) - 0.52 * lean * lean;
  let axis = vec2f(lean, height);
  let light = vec3f(0.64, 0.87, 0.39);
  let dark = vec3f(0.015, 0.17, 0.2);
  var tint = mix(dark, light, 0.3);
  var local: vec2f;
  var weights = vec2f(0);
  var normal = vec3f(1, 0, 0);
  if (i < 72u) {
    // Twelve segments follow the bend rather than connecting root directly to tip.
    let corner = array(0u, 1u, 2u, 2u, 1u, 3u)[i % 6u];
    let t = f32(i / 6u + corner / 2u) / 12.0;
    local = axis * t + vec2f((f32(corner % 2u) - 0.5) * (0.021 - 0.012 * t), 0);
  } else {
    // A sixteen-triangle fan for each leaf, petal and pollen disc.
    let part = (i - 72u) / 48u;
    let j = (i - 72u) % 48u;
    let angle = 6.2831853 * f32((j / 3u + j % 3u) % 16u) / 16.0;
    let disk = select(vec2f(cos(angle), sin(angle)), vec2f(0), j % 3u == 0u);
    let reach = (disk.x + 1.0) * 0.5;
    if (part < 12u) {
      let side = select(-1.0, 1.0, part % 2u == 1u);
      let t = (2.0 + floor(f32(part) / 2.0) * select(2.0, 1.5, flower)) / 12.0;
      let direction = normalize(vec2f(side, 0.24 + seed.y + 0.3 * t));
      let across = vec2f(-direction.y, direction.x);
      let size = (0.17 + seed.z * 0.12) * select(1.0, 0.67, flower);
      local = axis * t + size * (direction * reach + across * disk.y * (0.32 - 0.16 * reach));
      normal = vec3f(across, 0);
      weights = vec2f(abs(disk.y) * 0.023, reach * 0.041);
      let green = mix(vec3f(0.055, 0.62, 0.5), light, seed.y);
      tint = mix(dark, green, (0.14 + 0.86 * reach) * (0.35 + 0.65 * t)) * (1.0 + disk.y * 0.24);
    } else if (!flower) {
      local = axis;
    } else if (part < 20u) {
      let a = f32(part) * 0.785398 + seed.x * 6.28;
      let ray = vec2f(cos(a), sin(a));
      let across = vec2f(-ray.y, ray.x);
      local = axis + (0.11 + 0.07 * seed.y) * (ray * reach + across * disk.y * 0.29);
      normal = vec3f(across, 0);
      weights = vec2f(0.014, 0.019) * reach;
      let petal = select(vec3f(1, 0.39, 0.37), vec3f(1, 0.92, 0.76), seed.z > 0.52);
      tint = mix(vec3f(0.78, 0.14, 0.29), petal, sqrt(reach));
    } else {
      local = axis + disk * 0.039;
      tint = vec3f(1, 0.74 + disk.y * 0.19, 0.12);
    }
  }
  let time = view.z;
  let pulse = 0.5 + 0.5 * sin(time * 2.1 - root.x * 1.8 + seed.z * 0.4);
  let gust = 0.22 + pulse * pulse * (0.75 + 0.22 * sin(time * 3.7));
  let wind = vec2f(0.092, 0.03) * gust;
  let bent = windBendMain(vec3f(local, 0), wind, 0.42);
  let flutter = windDetailFlutter(normal, time, seed.xy, weights * gust);
  let p = root + bent.xy + flutter.xy;
  return Vertex(vec4f(p.x * view.y / view.x, p.y, 0.5, 1), tint);
}

@fragment fn fs_main(v: Vertex) -> @location(0) vec4f {
  return vec4f(v.tint, 1);
}
