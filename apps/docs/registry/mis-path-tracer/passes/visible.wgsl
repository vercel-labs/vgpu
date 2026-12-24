import { MisEye, misEyeClip } from "../scene.wgsl";
@group(0) @binding(0) var<uniform> eye: MisEye;

// Positions come from a vertex stream and poses from an instance stream, not from storage:
// many phones and software devices allow no storage buffers here.
struct Corner {
  @location(0) point: vec3f,
  @location(1) x: vec4f, @location(2) y: vec4f, @location(3) z: vec4f, @location(4) origin: vec4f,
  @location(5) part: u32,
  @builtin(vertex_index) vertex: u32,
}
struct Seen { @builtin(position) position: vec4f, @location(0) @interpolate(flat,either) id: vec2u }

// Draw which triangle of which part each pixel shows. The rasterizer finds the first hit
// of every ray in a fraction of the time that tracing them would take.
@vertex fn vs_main(corner: Corner) -> Seen {
  let point = mat4x4f(corner.x,corner.y,corner.z,corner.origin)*vec4f(corner.point,1.);
  return Seen(misEyeClip(eye,point.xyz),vec2u(corner.part+1u,corner.vertex/3u));
}
@fragment fn fs_main(seen: Seen) -> @location(0) vec4u { return vec4u(seen.id,0u,0u); }
