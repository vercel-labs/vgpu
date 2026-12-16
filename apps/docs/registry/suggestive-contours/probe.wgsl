import { SuggestiveContourCurvature, suggestiveContourValue, suggestiveContourTest } from "./suggestive-contours.wgsl";
@fragment fn fs_main(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let angle = floor(p.x)*0.17;
  let c = SuggestiveContourCurvature(vec3f(1,0,0), 2, vec3f(0,1,0), -1, vec4f(3,-2,4,1));
  let n = vec3f(0,0,1);
  let view = select(vec3f(cos(angle),sin(angle),floor(p.y)-1),n,p.x>=40);
  let result = suggestiveContourTest(n,view,c,0.6);
  return vec4f(suggestiveContourValue(n,view,c),result.derivative,select(0.,1.,result.accepted),1.);
}
