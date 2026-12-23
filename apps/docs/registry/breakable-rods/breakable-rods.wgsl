// What drawing and simulating the rods share. Pure module: structs and functions.

export struct RodRules {
  gravity: vec3f, dt: f32,
  count: u32, limit: u32, overhang: f32, bend: f32,
  ground: f32, gap: f32, grip: f32, drag: f32,
  slack: f32, spacing: f32, pad0: f32, pad1: f32,
}

// One point of a rod in motion. All points of an unbroken piece share its turn and spin.
export struct RodState {
  // w: -1 while it stands, else 0.
  place: vec4f,
  // Metres per second. w: 1 while its piece lies still.
  speed: vec4f,
  // From where it was at rest to how it lies now, a unit quaternion.
  turn: vec4f,
  // Radians per second about each axis. w: how many others it touched.
  spin: vec4f,
}

// Two texels a point, one above the other, 256 points a row:
// where it is and whether it still holds on to the next point of its rod, then how it has turned.
export fn rodTexel(index: u32) -> vec2u { return vec2u(index % 256u, 2u * (index / 256u)); }

struct RodPoint { place: vec3f, joined: f32, turn: vec4f }
export fn rodPoint(shown: texture_2d<f32>, index: u32) -> RodPoint {
  let at = rodTexel(index);
  let a = textureLoad(shown, at, 0);
  return RodPoint(a.xyz, a.w, textureLoad(shown, at + vec2u(0u, 1u), 0));
}

// Turn v by the unit quaternion q.
export fn rodTurn(q: vec4f, v: vec3f) -> vec3f { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
// Something fixed to a point of a rod, `offset` away when the rod is at rest: where it is now.
export fn rodCarry(point: RodPoint, offset: vec3f) -> vec3f { return point.place + rodTurn(point.turn, offset); }

struct RodSkin { place: vec3f, across: vec3f, whole: f32 }
// A vertex of `breakableRodsSkin`, moved with its rod. `width` is the share of its thickness the rod still has.
// Every point carries the skin halfway to the next one; where they broke apart, both ends close to a splinter.
export fn rodSkin(shown: texture_2d<f32>, piece: u32, offset: vec3f, across: vec3f, stride: vec3f, width: f32) -> RodSkin {
  let own = rodPoint(shown, piece / 4u);
  let out = rodTurn(own.turn, across);
  let side = i32(piece % 4u) - 1;
  let place = rodCarry(own, offset);
  if (side == 0) { return RodSkin(place - (1.0 - width) * out, out, 1.0); }
  let joined = select(rodPoint(shown, u32(i32(piece / 4u) + side)).joined, own.joined, side > 0) > 0.5;
  if (joined) { return RodSkin(place - (1.0 - width) * out, out, 1.0); }
  return RodSkin(place - (1.0 - 0.12 * width) * out, out, 0.0);
}
