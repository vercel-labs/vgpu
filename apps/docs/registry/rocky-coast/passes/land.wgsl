import { coastGrid } from "../rocky-coast.wgsl";
import { simplexNoise2 } from "../../simplex-noise/simplex-noise.wgsl";
import { octEncodePrecise } from "../../octahedral-encoding/octahedral-encoding.wgsl";

fn ridge(p: vec2f, center: vec2f, size: vec2f, height: f32) -> f32 {
  let q = p - center;
  let a = abs(vec2f(q.x + 0.34 * q.y, q.y - 0.24 * q.x) / size);
  let r = max(max(a.x, a.y), 0.76 * (a.x + a.y));
  return height * (1.0 - 0.29 * r - 0.84 * smoothstep(0.62, 1.09, r)) - max(0.0, r - 1.0) * 2.0;
}

fn heightAt(point: vec2f) -> f32 {
  let d = -point.y;
  let scale = 0.66 + d * 0.024;
  let p = point + scale * vec2f(simplexNoise2(point * 0.21, 5u), simplexNoise2(point * 0.15, 13u)) * 0.35;
  let massif = p + vec2f(6.5,4.4) * simplexNoise2(p * 0.047, 113u);
  var h = ridge(massif, vec2f(-136,-184), vec2f(88,48), 30);
  h = max(h, ridge(massif, vec2f(-76,-127), vec2f(41,31), 19));
  h = max(h, ridge(massif, vec2f(-53,-122), vec2f(16,16), 14));
  h *= 0.86 + 0.2 * simplexNoise2(point * 0.031, 21u) - 0.14 * sin(0.12 * point.x);
  h = max(h, ridge(p, vec2f(-29,-93), vec2f(5.1,9), 10.2));
  h = max(h, ridge(p, vec2f(-24,-91), vec2f(3.3,6), 7.1));
  h = max(h, ridge(p, vec2f(-18,-84), vec2f(1.7,3), 3.8));
  h = max(h, ridge(p, vec2f(-24,-40), vec2f(8,6), 3.3));
  h = max(h, ridge(p, vec2f(-19,-38), vec2f(6,3), 2.2));
  h = max(h, ridge(p, vec2f(-12,-35), vec2f(3,2), 1.2));
  h = max(h, ridge(p, vec2f(20,-31), vec2f(5,3.9), 1.5));
  h = max(h, ridge(p, vec2f(6,-18), vec2f(2.7,2.5), 1.1));
  h = max(h, ridge(p, vec2f(3.4,-17), vec2f(1.7,1.9), 0.67));
  h = max(h, ridge(p, vec2f(-4.9,-8), vec2f(3.6,2.3), 2.1));
  h = max(h, ridge(p, vec2f(-2.8,-4), vec2f(3.2,2.4), 2.85));
  h = max(h, ridge(p, vec2f(3.9,-5.5), vec2f(2.7,2.4), 2.3));
  h = max(h, ridge(p, vec2f(1,-3.5), vec2f(1.5,1), 2.3));
  let q = vec2f(point.x + 0.39 * point.y, point.y - 0.25 * point.x);
  let folds = abs(simplexNoise2(q * vec2f(0.46, 0.26), 37u));
  let cracks = abs(simplexNoise2(q * vec2f(1.3, 1.7), 17u));
  let grain = simplexNoise2(q * 4.5, 19u);
  let shear = simplexNoise2(q * 0.34, 651u);
  let joint = abs(fract(q.x * 0.74 + q.y * 0.31 + 0.13 * cracks + 0.42 * shear) - 0.5);
  let split = abs(fract(q.y * 0.72 + 0.12 * folds + 0.36 * shear) - 0.5);
  let cut = min(joint, split);
  let fault = q.y * 0.61 - q.x * 0.39 + 0.18 * folds - 0.35 * shear;
  let step = fract(fault);
  let block = (0.43 + 0.25 * shear) * (step - smoothstep(0.86, 1.0, step) - 0.43) + 0.15 * joint - 0.22 * exp(-31.0 * cut);
  return max(-5.0, h + block + scale * (0.16 * folds - 0.15 * exp(-10.0 * folds) - 0.13) + 0.042 * cracks + 0.017 * grain);
}

@fragment fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let p = coastGrid((frag.xy - 0.5) / vec2f(640, 512));
  let h = heightAt(p);
  let e = max(0.018, -p.y * 0.004);
  let dx = vec2f(e, 0);
  let l = heightAt(p - dx);
  let r = heightAt(p + dx);
  let b = heightAt(p - dx.yx);
  let t = heightAt(p + dx.yx);
  let normal = normalize(vec3f(l - r, 2.0 * e, b - t));
  let cavity = clamp(0.77 + (4.0 * h - l - r - b - t) / (6.0 * e), 0.12, 1.0);
  return vec4f(h, octEncodePrecise(normal, 8u), cavity);
}
