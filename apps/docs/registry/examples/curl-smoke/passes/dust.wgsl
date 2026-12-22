import { oklabMix } from "../../../oklab-color/oklab-color.wgsl";

struct Camera { size: vec2f, yaw: f32, zoom: f32 }
@group(0) @binding(0) var<uniform> camera: Camera;
@group(0) @binding(1) var<storage, read> particles: array<vec4f>;
struct Dust {
  @builtin(position) clip: vec4f,
  @location(0) uv: vec2f,
  @location(1) light: vec3f,
}

@vertex fn vs_main(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Dust {
  let uv = array(vec2f(-1,-1), vec2f(1,-1), vec2f(-1,1), vec2f(-1,1), vec2f(1,-1), vec2f(1,1))[v];
  let p = particles[i];
  let axis = vec2f(cos(camera.yaw), sin(camera.yaw));
  let depth = dot(p.xz, vec2f(-axis.y, axis.x));
  let perspective = 6.0 / max(2.0, 6.0 - depth);
  // Turn the long axis of the plume upright on a phone.
  let portrait = camera.size.y > 1.2 * camera.size.x;
  let bounds = select(camera.size, camera.size.yx, portrait);
  let scale = min(bounds.y * select(1.0, 1.18, portrait), bounds.x / 1.32) * camera.zoom;
  let plane = vec2f(dot(p.xz, axis), p.y - 0.48);
  let center = select(plane, vec2f(-plane.y, plane.x), portrait) * 0.29 * perspective * scale;
  let radius = max(1.25, (2.45 + 1.7 * abs(depth)) * scale / 720.0);
  let fade = smoothstep(0.0, 0.85, p.w) * (1.0 - smoothstep(3.4, 6.0, p.w));
  let rim = exp(-3.0 * abs(depth + 0.35));
  let tint = oklabMix(vec3f(1.0, 0.21, 0.038), vec3f(0.07, 0.46, 0.92), smoothstep(0.9, 3.8, p.w + depth));
  let energy = fade * (0.16 + rim) * pow(scale / (720.0 * radius), 2.0);
  return Dust(vec4f(2.0 * (center + radius * uv) / camera.size, 0.5, 1), uv, tint * energy);
}

@fragment fn fs_main(dust: Dust) -> @location(0) vec4f {
  let kernel = saturate(1.0 - dot(dust.uv, dust.uv));
  return vec4f(dust.light * kernel * kernel, 0.0);
}
