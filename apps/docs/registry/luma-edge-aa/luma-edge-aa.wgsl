// Perceptually encoded RGB. The paper ignores blue to save one multiply.
export fn lumaEdgeLuma(rgb: vec3f) -> f32 {
  return rgb.r + rgb.g * (0.587 / 0.299);
}

fn lumaEdgeRead(src: texture_2d<f32>, p: vec2i) -> vec3f {
  return textureLoad(src, clamp(p, vec2i(0), vec2i(textureDimensions(src)) - 1), 0).rgb;
}

fn lumaEdgeEnd(src: texture_2d<f32>, p: vec2i, side: vec2i, along: vec2i, level: f32, threshold: f32) -> vec2f {
  for (var i = 1; i <= 8; i++) {
    let q = p + i * along;
    let mean = (lumaEdgeRead(src,q) + lumaEdgeRead(src,q + side)) * 0.5;
    let delta = lumaEdgeLuma(mean) - level;
    if (abs(delta) >= threshold) { return vec2f(f32(i), delta); }
  }
  return vec2f(9.0,0.0);
}

fn lumaEdgeScore(a: vec3f, b: vec3f, c: vec3f) -> f32 {
  return dot(abs(a + c - b * 2.0), vec3f(1,2,1));
}

export fn lumaEdgeAa(src: texture_2d<f32>, pixel: vec2i) -> vec4f {
  let dx = vec2i(1,0);
  let dy = vec2i(0,1);
  let base = textureLoad(src, pixel, 0);
  let m = lumaEdgeLuma(base.rgb);
  let n = lumaEdgeRead(src, pixel - dy);
  let s = lumaEdgeRead(src, pixel + dy);
  let w = lumaEdgeRead(src, pixel - dx);
  let e = lumaEdgeRead(src, pixel + dx);
  let ns = vec2f(lumaEdgeLuma(n), lumaEdgeLuma(s));
  let we = vec2f(lumaEdgeLuma(w), lumaEdgeLuma(e));
  let high = max(ns,we);
  let low = min(ns,we);
  let peak = max(m,max(high.x,high.y));
  let span = peak - min(m,min(low.x,low.y));
  if (span < max(0.0625, peak * 0.125)) { return base; }

  let nw = lumaEdgeRead(src,pixel - dx - dy);
  let ne = lumaEdgeRead(src,pixel + dx - dy);
  let sw = lumaEdgeRead(src,pixel - dx + dy);
  let se = lumaEdgeRead(src,pixel + dx + dy);
  let top = vec3f(lumaEdgeLuma(nw),ns.x,lumaEdgeLuma(ne));
  let bottom = vec3f(lumaEdgeLuma(sw),ns.y,lumaEdgeLuma(se));
  let h = lumaEdgeScore(top,vec3f(we.x,m,we.y),bottom);
  let v = lumaEdgeScore(vec3f(top.x,we.x,bottom.x),vec3f(ns.x,m,ns.y),vec3f(top.z,we.y,bottom.z));
  let horizontal = h >= v;
  let along = select(dy,dx,horizontal);
  let normal = select(dx,dy,horizontal);
  let contrast = abs(select(we,ns,horizontal) - m);
  let positive = contrast.y > contrast.x;
  let side = select(-normal,normal,positive);
  let pair = select(select(w,n,horizontal),select(e,s,horizontal),positive);
  let level = 0.5 * (m + lumaEdgeLuma(pair));
  let threshold = 0.25 * max(contrast.x,contrast.y);
  let a = lumaEdgeEnd(src,pixel,side,-along,level,threshold);
  let b = lumaEdgeEnd(src,pixel,side,along,level,threshold);
  let nearer = select(a,b,b.x < a.x);
  let shift = select(0.0, 0.5 - nearer.x / (a.x + b.x), nearer.y * (m - level) < 0.0);
  let crossSum = n + s + e + w;
  let box = (crossSum + base.rgb + nw + ne + sw + se) / 9.0;
  let ratio = abs(m - lumaEdgeLuma(crossSum * 0.25)) / span;
  let weight = clamp((ratio - 0.25) / 0.75, 0.0, 0.75);
  return vec4f(mix(mix(base.rgb,pair,shift),box,weight),base.a);
}
