import { sdfSphere, sdfBox, sdfRoundedBox, sdfCapsule, sdfTorus, sdfCone, sdfPlane, sdfUnion, sdfIntersection, sdfSubtract, sdfSmoothUnion, sdfSmoothIntersection, sdfSmoothSubtract, sdfRepeat, sdfMirror, sdfTwist, sdfTwistBound, sdfNormal, sdfNormalTetra } from "./sdf-operators.wgsl";

@fragment fn fs_main(@builtin(position) f: vec4f) -> @location(0) vec4f {
  let x = (floor(f.x) - 128.0) / 64.0;
  let p = vec3f(x, x * 0.5 + 0.25, x * x - 0.5);
  let h = vec3f(1, 0.75, 1.5);
  let a = p.x;
  let b = p.y;
  switch u32(f.y) {
    case 0u: { return vec4f(sdfSphere(p, 1.0), sdfBox(p, h), sdfRoundedBox(p, h, 0.25), sdfCapsule(p, -h, h, 0.5)); }
    case 1u: { return vec4f(sdfTorus(p, 1.0, 0.5), sdfCone(p, 1.0, 2.0), sdfPlane(p, vec3f(0,1,0), 0.25), sdfCapsule(p,h,h,0.25)); }
    case 2u: { return vec4f(sdfUnion(a,b), sdfIntersection(a,b), sdfSubtract(a,b), sdfSmoothUnion(a,b,0.0)); }
    case 3u: { return vec4f(sdfSmoothUnion(a,b,0.5), sdfSmoothIntersection(a,b,0.5), sdfSmoothSubtract(a,b,0.5), sdfTwistBound(-2.0,3.0)); }
    case 4u: { return vec4f(sdfTwist(p,-2.0), 0); }
    case 5u: { return vec4f(sdfRepeat(p,h), 0); }
    case 6u: { return vec4f(sdfMirror(p), 0); }
    case 7u: { return vec4f(sdfNormal(p,h), 0); }
    default: { return vec4f(sdfNormalTetra(vec4f(p,1)), 0); }
  }
}
