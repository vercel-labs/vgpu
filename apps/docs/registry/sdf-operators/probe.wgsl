import { sdfOperatorsSphere, sdfOperatorsBox, sdfOperatorsRoundedBox, sdfOperatorsCapsule, sdfOperatorsTorus, sdfOperatorsCone, sdfOperatorsPlane, sdfOperatorsUnion, sdfOperatorsIntersection, sdfOperatorsSubtract, sdfOperatorsSmoothUnion, sdfOperatorsSmoothIntersection, sdfOperatorsSmoothSubtract, sdfOperatorsRepeat, sdfOperatorsMirror, sdfOperatorsTwist, sdfOperatorsTwistBound, sdfOperatorsNormal, sdfOperatorsNormalTetra } from "./sdf-operators.wgsl";

@fragment fn fs_main(@builtin(position) f: vec4f) -> @location(0) vec4f {
  let x = (floor(f.x) - 128.0) / 64.0;
  let p = vec3f(x, x * 0.5 + 0.25, x * x - 0.5);
  let h = vec3f(1, 0.75, 1.5);
  let a = p.x;
  let b = p.y;
  switch u32(f.y) {
    case 0u: { return vec4f(sdfOperatorsSphere(p, 1.0), sdfOperatorsBox(p, h), sdfOperatorsRoundedBox(p, h, 0.25), sdfOperatorsCapsule(p, -h, h, 0.5)); }
    case 1u: { return vec4f(sdfOperatorsTorus(p, 1.0, 0.5), sdfOperatorsCone(p, 1.0, 2.0), sdfOperatorsPlane(p, vec3f(0,1,0), 0.25), sdfOperatorsCapsule(p,h,h,0.25)); }
    case 2u: { return vec4f(sdfOperatorsUnion(a,b), sdfOperatorsIntersection(a,b), sdfOperatorsSubtract(a,b), sdfOperatorsSmoothUnion(a,b,0.0)); }
    case 3u: { return vec4f(sdfOperatorsSmoothUnion(a,b,0.5), sdfOperatorsSmoothIntersection(a,b,0.5), sdfOperatorsSmoothSubtract(a,b,0.5), sdfOperatorsTwistBound(-2.0,3.0)); }
    case 4u: { return vec4f(sdfOperatorsTwist(p,-2.0), 0); }
    case 5u: { return vec4f(sdfOperatorsRepeat(p,h), 0); }
    case 6u: { return vec4f(sdfOperatorsMirror(p), 0); }
    case 7u: { return vec4f(sdfOperatorsNormal(p,h), 0); }
    default: { return vec4f(sdfOperatorsNormalTetra(vec4f(p,1)), 0); }
  }
}
