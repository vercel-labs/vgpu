// Play back a recorded volume as an endless loop. Pure module: a struct and functions.
// The recording is one 3D texture: frames stacked along z, and when those run out, in more rows along y.

export struct VolumeLoop {
  size: vec3f, frames: f32,
  atlas: vec3f, stack: f32,
  seconds: f32, pad0: f32, pad1: f32, pad2: f32,
}

// Where a point of the volume (0 to 1 on each axis) lies in the recording at a whole frame. Half a cell inside
// the frame's own walls, so nothing leaks in from the frames beside it.
export fn volumeLoopUv(loop_: VolumeLoop, uv: vec3f, frame: f32) -> vec3f {
  let cell = clamp(uv * loop_.size, vec3f(0.5), loop_.size - 0.5);
  let row = floor(frame / loop_.stack);
  return (cell + vec3f(0.0, row, frame - row * loop_.stack) * loop_.size) / loop_.atlas;
}

// The volume at a time in seconds, which wraps. `motion` is how fast its contents move here, in volume widths
// per second on each axis: both neighbouring frames are read where the thing now here was, or will be, so
// what moves glides between frames instead of fading out in one place and in at another. Zero just fades.
export fn volumeLoopSample(loop_: VolumeLoop, recording: texture_3d<f32>, samp: sampler, uv: vec3f, time: f32, motion: vec3f) -> vec4f {
  let at = fract(time / loop_.seconds) * loop_.frames;
  let a = min(floor(at), loop_.frames - 1.0);
  let f = at - a;
  let b = select(a + 1.0, 0.0, a + 1.0 >= loop_.frames);
  let step = motion * loop_.seconds / loop_.frames;
  let before = textureSampleLevel(recording, samp, volumeLoopUv(loop_, uv - step * f, a), 0.0);
  let after = textureSampleLevel(recording, samp, volumeLoopUv(loop_, uv + step * (1.0 - f), b), 0.0);
  return mix(before, after, f);
}

// Share of the first take at a place while the end of the recording is laid over its start: 0 just as the loop
// begins, 1 once the change is over. With `fade` under 1 the change crosses the volume as a front: `order` is
// when it gets here, 0 first, 1 last.
export fn volumeLoopMix(progress: f32, order: f32, fade: f32) -> f32 {
  return smoothstep(0.0, 1.0, (progress - order * (1.0 - fade)) / max(fade, 1e-4));
}
