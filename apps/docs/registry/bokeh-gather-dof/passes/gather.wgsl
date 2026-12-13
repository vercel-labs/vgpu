import { bokehGatherDofDistance } from "../bokeh-gather-dof.wgsl";
struct Field { sign: f32, blades: f32, area: f32, reach: i32 }
@group(0) @binding(0) var<uniform> field: Field;
@group(0) @binding(1) var packedLens: texture_2d<f32>;
@group(0) @binding(2) var tiles: texture_2d<f32>;
@group(0) @binding(3) var samp: sampler;

// At the 16 px cap no source reaches past two 8 px tiles. Dilate
// before skipping, so a blurred neighbour still spills into sharp tiles.
fn rangeInTiles(tile: vec2i) -> vec2f {
  let last = vec2i(textureDimensions(tiles))-1;
  var bounds = vec2f(-16.);
  for (var j = -2; j <= 2; j++) {
    for (var i = -2; i <= 2; i++) {
      let q = clamp(tile + vec2i(i,j), vec2i(0), last);
      bounds = max(bounds,textureLoad(tiles,q,0).rg * vec2f(-1.,1.));
    }
  }
  return bounds;
}

@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let last = vec2i(textureDimensions(packedLens)) - 1;
  let center = vec2i(p.xy)*2;
  let bounds = rangeInTiles(center/8);
  let limit = select(bounds.x,bounds.y,field.sign > 0.);
  if (limit <= 0.5) { return vec4f(0.); }
  let reach = min(field.reach, i32(ceil(limit*0.5)));
  // When the entire source neighbourhood has one signed radius all four
  // taps have identical weights. One bilinear sample is their exact mean.
  if (-bounds.x == bounds.y) {
    let texel = 1. / vec2f(textureDimensions(packedLens));
    var result = vec4f(0.);
    for (var y = -reach; y <= reach; y++) {
      for (var x = -reach; x <= reach; x++) {
        let offset = vec2f(vec2i(x,y)*2);
        let d = bokehGatherDofDistance(offset,field.blades);
        let weight = saturate(0.5 * (limit+1.-d));
        let uv = (vec2f(center)+1.-offset)*texel;
        let rgb = textureSampleLevel(packedLens,samp,uv,0.).rgb;
        result += vec4f(rgb,1.)*weight;
      }
    }
    return vec4f(result.rgb/result.w,1.);
  }
  // Within the far field CoC increases with depth. Use the nearest far
  // receiver in this footprint. A near-only cell needs a background estimate.
  var receiver = limit;
  if (field.sign > 0.) {
    for (var k = 0; k < 4; k++) {
      let r = textureLoad(packedLens, min(center + vec2i(k & 1, k >> 1),last), 0).a;
      if (r > 0.5) { receiver = min(receiver,r); }
    }
  }
  var sum = vec4f(0.0);
  for (var y = -reach; y <= reach; y++) {
    for (var x = -reach; x <= reach; x++) {
      let delta = vec2i(x,y) * 2;
      if (dot(vec2f(delta),vec2f(delta)) > (limit+1.)*(limit+1.)) { continue; }
      let d = bokehGatherDofDistance(vec2f(delta), field.blades);
      let base = vec2i(p.xy) * 2 - delta;
      // Do not average signed CoCs: a silhouette can bisect this footprint.
      for (var k = 0; k < 4; k++) {
        let xy = clamp(base + vec2i(k & 1, k >> 1), vec2i(0), last);
        let tap = textureLoad(packedLens, xy, 0);
        let r = tap.a * field.sign;
        if (r > 0.5) {
          let visibility = saturate(1.0 + receiver - r);
          let overlap = visibility * saturate(0.5 * (r + 1.0 - d));
          sum += vec4f(tap.rgb, 1.0) * (overlap / max(4.0, field.area * r * r));
        }
      }
    }
  }
  return vec4f(sum.rgb / max(sum.w, 1.0), saturate(sum.w));
}
