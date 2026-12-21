// Independent two-ray reference. Split at the derivative zero and bisect
// monotone pieces instead of classifying roots by control-point signs.
export function reference(curves: readonly (readonly number[])[], x: number, y: number, scale: number) {
  function ray(axis: number) {
    let winding = 0;
    const point = [x,y];
    for (const curve of curves) {
      const ordinate = 1-axis;
      const a = curve[ordinate]!, b = curve[ordinate+2]!, c = curve[ordinate+4]!;
      const turn = (a-b)/(a-2*b+c);
      const cuts = turn > 0 && turn < 1 ? [0,turn,1] : [0,1];
      function at(k: number,t: number) {
        const s = 1-t;
        return s*s*curve[k]! + 2*s*t*curve[k+2]! + t*t*curve[k+4]! - point[k]!;
      }
      for (let i=1;i<cuts.length;i++) {
        let lo = cuts[i-1]!, hi = cuts[i]!;
        const positive = at(ordinate,lo)>0;
        if (positive === (at(ordinate,hi)>0)) continue;
        for (let j=0;j<50;j++) {
          const mid = (lo+hi)/2;
          if ((at(ordinate,mid)>0) === positive) lo = mid;
          else hi = mid;
        }
        winding += (positive ? 1 : -1)*Math.min(1,Math.max(0,0.5+scale*at(axis,(lo+hi)/2)));
      }
    }
    return Math.abs(winding);
  }
  return Math.min(1,(ray(0)+ray(1))/2);
}
