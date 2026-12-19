// Pass 1: the moulded surface as a height field, one texel per canvas CSS px.
// Every DOM control is a record in a storage buffer (surfaces.ts packs them);
// each adds its relief to the flat tabletop: panels and keys rise, slider
// grooves and switch tracks sink, thumbs, switch knobs and the big knob rise
// out of them.
//
// Output: r = height (CSS px), g = accent (0 plastic → 1 orange),
//         b = emission (lit LEDs and fills, with their glow on the plastic),
//         a = gloss: 0 is the matte tabletop, 0.2 satin panels, up to 1 polished caps.

const KIND_PANEL = 0u;
const KIND_KEY = 1u;
const KIND_SLIDER = 2u;
const KIND_SWITCH = 3u;
const KIND_KNOB = 4u;
const TAU = 6.2831853;
const PANEL_GLOSS = 0.2;

struct Surface {
  rect: vec4f,  // centre.xy, half size.xy (canvas CSS px)
  shape: vec4f, // kind, corner radius, elevation, bevel
  state: vec4f, // hover, press, value, active
  extra: vec4f, // slider: thumb radius, thumb height, groove half height
                // switch: knob radius, knob height, inset
                // knob:   LED ring radius, LED count
}

struct Scene {
  size: vec2f,
  count: u32,
  depth: f32,
}

@group(0) @binding(0) var<storage, read> surfaces: array<Surface>;
@group(0) @binding(1) var<uniform> scene: Scene;

struct Relief {
  height: f32,
  accent: f32,
  emission: f32,
  gloss: f32,
}

fn sdRoundRect(p: vec2f, half: vec2f, radius: f32) -> f32 {
  let r = min(radius, min(half.x, half.y));
  let q = abs(p) - half + r;
  return length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - r;
}

// Rounded shoulder from 0 at the edge to 1 a bevel inside it: a crisp crease
// where it meets the surface below, flat on top.
fn shoulder(inside: f32, bevel: f32) -> f32 {
  let t = clamp(inside / max(bevel, 1e-3), 0.0, 1.0);
  return t * (2.0 - t);
}

// Quarter-sine fillet for the big panels: a soft rounded top, but still a
// visible crease where the moulding meets the tabletop.
fn fillet(inside: f32, bevel: f32) -> f32 {
  let t = clamp(inside / max(bevel, 1e-3), 0.0, 1.0);
  return sin(t * 1.5707963);
}

// 1 inside a disc of `radius`, with a one-pixel antialiased rim.
fn disc(d: f32) -> f32 {
  return clamp(0.5 - d, 0.0, 1.0);
}

fn addPanel(relief: ptr<function, Relief>, p: vec2f, s: Surface) {
  let d = sdRoundRect(p - s.rect.xy, s.rect.zw, s.shape.y);
  (*relief).height += s.shape.z * scene.depth * fillet(-d, s.shape.w);
  // Panels are satin plastic; anything with gloss 0 is the tabletop.
  (*relief).gloss = max((*relief).gloss, PANEL_GLOSS * clamp(0.5 - d, 0.0, 1.0));
}

fn addKey(relief: ptr<function, Relief>, p: vec2f, s: Surface) {
  let local = p - s.rect.xy;
  let d = sdRoundRect(local, s.rect.zw, s.shape.y);
  if (d > 0.0) {
    return;
  }
  let hover = s.state.x;
  let press = s.state.y;
  let lit = s.state.w;
  // Pressed, the key sinks to a sliver above the panel; hovered, it lifts.
  let rise = s.shape.z * scene.depth * (1.0 - 0.78 * press) + 2.5 * hover * (1.0 - press);
  // A shallow dish on top, deeper while pressed.
  let uvKey = local / max(s.rect.zw - vec2f(s.shape.w), vec2f(1.0));
  let dish = (1.0 - min(dot(uvKey, uvKey), 1.0)) * (0.9 + 1.4 * press);
  let top = shoulder(-d, s.shape.w);
  (*relief).height += rise * top - dish * top;
  // An LED slot near the top edge, orange when the preset is selected.
  let ledCenter = vec2f(0.0, -s.rect.w + s.shape.w + 4.0);
  let led = sdRoundRect(local - ledCenter, vec2f(7.0, 1.6), 1.6);
  let slot = disc(led);
  (*relief).height -= 0.8 * slot;
  (*relief).accent = max((*relief).accent, slot * (0.35 + 0.65 * lit));
  (*relief).emission = max((*relief).emission, slot * lit * 1.6 + lit * 0.22 * exp(-max(led, 0.0) / 7.0));
  (*relief).gloss = max((*relief).gloss, 0.55 * top);
}

fn addSlider(relief: ptr<function, Relief>, p: vec2f, s: Surface) {
  let local = p - s.rect.xy;
  let thumbRadius = s.extra.x;
  let grooveHalf = s.extra.z;
  let travel = max(s.rect.z - thumbRadius, 0.0);
  let thumbX = -travel + 2.0 * travel * s.state.z;
  // The groove spans the input; its floor is lit orange up to the thumb.
  let groove = sdRoundRect(local, vec2f(s.rect.z, grooveHalf), grooveHalf);
  let sunk = shoulder(-groove, s.shape.w);
  let recess = s.shape.z * sunk * mix(1.0, scene.depth, 0.5);
  (*relief).height += recess;
  let fill = sunk * step(local.x, thumbX);
  (*relief).accent = max((*relief).accent, fill);
  (*relief).emission = max((*relief).emission, fill * 0.55);
  // Eleven engraved ticks under the groove, one per tenth of the travel.
  let spacing = max(2.0 * travel / 10.0, 1.0);
  let toTick = abs(fract((local.x + travel) / spacing + 0.5) - 0.5) * spacing;
  let tickBand = step(abs(local.y - (grooveHalf + 9.0)), 3.0) * step(abs(local.x), travel + 1.0);
  (*relief).height -= 0.7 * disc(toTick - 0.6) * tickBand;
  // The thumb: a domed cap with a finger dimple that dips while dragged and
  // lifts while hovered.
  let toThumb = length(local - vec2f(thumbX, 0.0));
  let thumb = toThumb - thumbRadius;
  if (thumb < 0.0) {
    let cap = shoulder(-thumb, thumbRadius * 0.55);
    let lift = s.extra.y * scene.depth * (1.0 - 0.3 * s.state.y) + 1.5 * s.state.x;
    let dimple = 0.8 * (1.0 - smoothstep(0.0, 5.0, toThumb));
    // The cap stands on the panel, not in the groove it covers.
    (*relief).height += cap * (lift - dimple - recess);
    (*relief).accent *= 1.0 - cap;
    (*relief).emission *= 1.0 - cap;
    (*relief).gloss = max((*relief).gloss, 0.8 * cap);
  }
}

fn addSwitch(relief: ptr<function, Relief>, p: vec2f, s: Surface) {
  let local = p - s.rect.xy;
  let track = sdRoundRect(local, s.rect.zw, s.shape.y);
  if (track > 1.0) {
    return;
  }
  let sunk = shoulder(-track, s.shape.w);
  let lit = s.state.w;
  (*relief).height += s.shape.z * sunk * mix(1.0, scene.depth, 0.5);
  (*relief).accent = max((*relief).accent, sunk * lit);
  (*relief).emission = max((*relief).emission, sunk * lit * 0.4);
  let knobRadius = s.extra.x;
  let inset = s.extra.z;
  let travel = max(s.rect.z - knobRadius - inset, 0.0);
  let knobCenter = vec2f(-travel + 2.0 * travel * s.state.z, 0.0);
  let knob = length(local - knobCenter) - knobRadius;
  if (knob < 0.0) {
    let cap = shoulder(-knob, knobRadius * 0.6);
    let lift = s.extra.y * scene.depth * (1.0 - 0.25 * s.state.y) + 1.2 * s.state.x;
    (*relief).height += cap * (lift - s.shape.z * mix(1.0, scene.depth, 0.5) * sunk);
    (*relief).accent *= 1.0 - cap;
    (*relief).emission *= 1.0 - cap;
    (*relief).gloss = max((*relief).gloss, 0.7 * cap);
  }
}

fn addKnob(relief: ptr<function, Relief>, p: vec2f, s: Surface) {
  let local = p - s.rect.xy;
  let radius = s.rect.z;
  let r = length(local);
  let value = s.state.z;
  // Angles run clockwise from 12 o'clock (canvas y points down). The dial
  // sweeps 270°, from 7:30 (value 0) to 4:30 (value 1).
  let sweep = 0.75 * TAU;
  let start = -0.375 * TAU;
  let angle = start + sweep * value;
  let theta = atan2(local.x, -local.y);
  // LED dots around the dial; the ones up to the value glow.
  let ledRing = s.extra.x;
  let leds = s.extra.y;
  let ledStep = sweep / max(leds - 1.0, 1.0);
  var fromStart = fract((theta - start) / TAU) * TAU;
  // Fold the gap at the bottom onto its nearer end.
  fromStart -= select(0.0, TAU, fromStart > 0.5 * (sweep + TAU));
  let index = clamp(round(fromStart / ledStep), 0.0, leds - 1.0);
  let dotAngle = start + index * ledStep;
  let dotDistance = length(local - vec2f(sin(dotAngle), -cos(dotAngle)) * ledRing) - 3.2;
  let dotLit = step(index, value * (leds - 1.0) + 0.5);
  let dotMask = disc(dotDistance);
  (*relief).height -= 0.9 * dotMask;
  (*relief).accent = max((*relief).accent, dotMask * (0.25 + 0.75 * dotLit));
  (*relief).emission = max((*relief).emission, dotLit * (dotMask + 0.22 * exp(-max(dotDistance, 0.0) / 6.0)));
  if (r > radius + 1.0) {
    return;
  }
  let body = r - radius;
  let side = shoulder(-body, s.shape.w);
  // Held, the dial sinks a little into the panel, as if pushed while turned.
  let press = s.state.y;
  var height = side * (s.shape.z * scene.depth * (1.0 - 0.22 * press) + 1.2 * s.state.x * (1.0 - press));
  // Knurled skirt: fine ridges that turn with the dial.
  let spin = angle * 1.0;
  let knurl = smoothstep(radius - 16.0, radius - 12.0, r) * (1.0 - smoothstep(radius - 3.0, radius, r));
  height += 0.9 * knurl * cos(48.0 * (theta - spin));
  // A shallow dished cap inside the skirt.
  let capR = radius - 17.0;
  let capT = clamp(r / max(capR, 1.0), 0.0, 1.0);
  height -= 2.2 * (1.0 - capT * capT) * step(r, capR) - 0.6 * smoothstep(capR - 1.5, capR + 0.5, r) * step(r, capR + 3.0);
  // The pointer groove from the cap towards the edge, orange-filled.
  let dir = vec2f(sin(angle), -cos(angle));
  let along = dot(local, dir);
  let across = abs(dot(local, vec2f(-dir.y, dir.x)));
  let groove = max(across - 2.4, max(capR * 0.35 - along, along - (capR - 6.0)));
  let groovePaint = disc(groove);
  height -= 1.6 * groovePaint;
  (*relief).height += height;
  (*relief).accent = max((*relief).accent * (1.0 - side), groovePaint);
  (*relief).emission = max((*relief).emission * (1.0 - side), groovePaint * 0.6);
  (*relief).gloss = max((*relief).gloss, 0.6 * side);
}

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let p = uv * scene.size;
  var relief = Relief(0.0, 0.0, 0.0, 0.0);
  let count = min(scene.count, arrayLength(&surfaces));
  for (var i = 0u; i < count; i++) {
    let s = surfaces[i];
    // Skip records whose box (plus LED rings and glow) is far from this texel.
    let margin = select(14.0, s.extra.x + 18.0 - s.rect.z, u32(s.shape.x) == KIND_KNOB);
    let outside = abs(p - s.rect.xy) - s.rect.zw - vec2f(max(margin, 14.0));
    if (max(outside.x, outside.y) > 0.0) {
      continue;
    }
    switch u32(s.shape.x) {
      case KIND_PANEL: { addPanel(&relief, p, s); }
      case KIND_KEY: { addKey(&relief, p, s); }
      case KIND_SLIDER: { addSlider(&relief, p, s); }
      case KIND_SWITCH: { addSwitch(&relief, p, s); }
      case KIND_KNOB: { addKnob(&relief, p, s); }
      default: {}
    }
  }
  return vec4f(relief.height, relief.accent, relief.emission, relief.gloss);
}
