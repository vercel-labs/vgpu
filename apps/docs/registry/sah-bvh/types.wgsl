export struct SahBvhNode { lo: vec3f, first: u32, hi: vec3f, end: u32 }
export struct SahBvhTriangle { a: vec3f, b: vec3f, c: vec3f }
// A miss preserves ray.tMax in t and sets id to 0xffffffffu.
export struct SahBvhHit { t: f32, u: f32, v: f32, id: u32, steps: u32 }
