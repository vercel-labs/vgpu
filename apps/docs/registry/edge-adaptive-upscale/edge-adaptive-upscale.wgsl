/*
Copyright (c) 2021 Advanced Micro Devices, Inc. All rights reserved.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.  IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
*/
// Float spatial filter. Original source and licence details in meta.ts.
fn edgeAdaptiveRead(src: texture_2d<f32>, p: vec2i) -> vec3f {
  return textureLoad(src,clamp(p,vec2i(0),vec2i(textureDimensions(src))-1),0).rgb;
}

fn edgeAdaptiveGradient(lo: vec2f, centre: f32, hi: vec2f) -> vec3f {
  let magnitude = max(abs(hi-centre),abs(lo-centre));
  let ratio = saturate(abs(hi-lo) / max(magnitude,vec2f(1e-6)));
  return vec3f(hi-lo,dot(ratio,ratio));
}

fn edgeAdaptiveWeight(offset: vec2f, dir: vec2f, stretch: vec2f, b: f32) -> f32 {
  let v = vec2f(dot(offset,dir),dot(offset,vec2f(-dir.y,dir.x))) * stretch;
  let r = min(dot(v,v),1.0/b);
  let kernel = 0.4*r - 1.0;
  let window = b*r - 1.0;
  return (25.0*kernel*kernel - 9.0) * window*window / 16.0;
}

export fn edgeAdaptiveUpsample(src: texture_2d<f32>, pixel: vec2i, size: vec2u) -> vec3f {
  let p = (vec2f(pixel)+0.5) * vec2f(textureDimensions(src)) / vec2f(size) - 0.5;
  let base = vec2i(floor(p));
  let f = fract(p);
  // Leave four corners blank. Central indices 5,6,9,10 have a complete cross.
  var colours: array<vec3f,16>;
  var luma: array<f32,16>;
  for (var i = 1; i < 15; i++) {
    if (i == 3 || i == 12) { continue; }
    let offset = vec2i(i%4,i/4)-1;
    colours[i] = edgeAdaptiveRead(src,base+offset);
    luma[i] = dot(colours[i],vec3f(0.5,1,0.5));
  }
  var field = vec3f(0);
  var lo = vec3f(1);
  var hi = vec3f(0);
  for (var j = 0; j < 4; j++) {
    let q = vec2i(j%2,j/2);
    let i = 5 + q.x + 4*q.y;
    lo = min(lo,colours[i]);
    hi = max(hi,colours[i]);
    let w = 1.0 - abs(f-vec2f(q));
    field += w.x*w.y*edgeAdaptiveGradient(vec2f(luma[i-1],luma[i-4]),luma[i],vec2f(luma[i+1],luma[i+4]));
  }
  var dir = vec2f(1,0);
  if (dot(field.xy,field.xy) >= 1.0/32768.0) { dir = normalize(field.xy); }
  let s = 0.25*field.z*field.z;
  let stretch = mix(vec2f(1),vec2f(1.0/max(abs(dir.x),abs(dir.y)),0.5),s);
  let b = 0.5 - 0.29*s;
  var sum = vec4f(0);
  for (var i = 1; i < 15; i++) {
    if (i == 3 || i == 12) { continue; }
    let offset = vec2f(vec2i(i%4,i/4)-1)-f;
    sum += vec4f(colours[i],1)*edgeAdaptiveWeight(offset,dir,stretch,b);
  }
  return clamp(sum.rgb/max(sum.a,1e-6),lo,hi);
}

export fn edgeAdaptiveSharpen(src: texture_2d<f32>, pixel: vec2i, strength: f32) -> vec3f {
  let dx = vec2i(1,0);
  let dy = vec2i(0,1);
  let n = edgeAdaptiveRead(src,pixel-dy);
  let s = edgeAdaptiveRead(src,pixel+dy);
  let e = edgeAdaptiveRead(src,pixel+dx);
  let w = edgeAdaptiveRead(src,pixel-dx);
  let m = edgeAdaptiveRead(src,pixel);
  let lo = min(min(n,s),min(e,w));
  let hi = max(max(n,s),max(e,w));
  let dark = min(lo,m)/max(4.0*hi,vec3f(1e-6));
  let bright = (1.0-max(hi,m))/max(4.0*(1.0-lo),vec3f(1e-6));
  let limit = min(dark,bright);
  let k = -strength*min(0.1875,min(limit.x,min(limit.y,limit.z)));
  return saturate((m+k*(n+s+e+w))/(1.0+4.0*k));
}
