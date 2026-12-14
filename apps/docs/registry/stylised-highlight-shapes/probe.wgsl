import { highlightLocal, highlightLocalAuto, HighlightShapeParams, highlightTranslate, highlightRotate, highlightScale, highlightSplit, highlightSquare, highlightHalfVector, highlightMask } from "./stylised-highlight-shapes.wgsl";
@fragment fn fs_main(@builtin(position) pixel:vec4f)->@location(0) vec4f {
  let i = floor(pixel.x);
  let h = normalize(vec3f(i/32.-1.,.25,1.));
  let p = HighlightShapeParams(vec2f(.15,-.12),vec2f(.4,.15),vec2f(.1,.07),.3,.7);
  if (pixel.y>=9.) {
    return vec4f(highlightLocalAuto(vec3f(0,0,1),h,-h),highlightMask(1.,.25,0.));
  }
  if (pixel.y>=8.) {
    return vec4f(highlightScale(vec3f(1,0,0),vec2f(1,0)),highlightMask(.75,.25,0.));
  }
  let results = array(highlightTranslate(h,p.shift),highlightRotate(h,p.angle),highlightScale(h,p.scale),
    highlightSplit(h,p.split),highlightSquare(h,p.square),highlightHalfVector(h,p),
    highlightLocal(vec3f(0,0,1),vec3f(0,1,1),h,vec3f(0,0,1)),
    highlightLocalAuto(vec3f(0,1,0),h,vec3f(0,1,0)));
  return vec4f(results[u32(pixel.y)],highlightMask(.93+i*.001,.04,.02));
}
