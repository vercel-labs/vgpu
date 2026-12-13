import { HighlightShapeParams, highlightTranslate, highlightRotate, highlightScale, highlightSplit, highlightSquare, highlightHalfVector, highlightMask } from "./stylised-highlight-shapes.wgsl";
@fragment fn fs_main(@builtin(position) pixel:vec4f)->@location(0) vec4f {
  let i = floor(pixel.x);
  let h = normalize(vec3f(i/32.-1.,.25,1.));
  let p = HighlightShapeParams(vec2f(.15,-.12),vec2f(.4,.15),vec2f(.1,.07),.3,.7);
  let results = array(highlightTranslate(h,p.shift),highlightRotate(h,p.angle),highlightScale(h,p.scale),
    highlightSplit(h,p.split),highlightSquare(h,p.square),highlightHalfVector(h,p));
  return vec4f(results[u32(pixel.y)],highlightMask(.93+i*.001,.04,.02));
}
