export struct ClipmapGrid { camera: vec2f, size: u32, levels: u32 }
export struct ClipmapPoint { xz: vec2f, relative: vec2f, level: u32, blend: f32 }

export fn clipmapBlend(distance: f32, size: u32) -> f32 {
  let n = f32(size);
  return smoothstep(0.375*n, 0.5*n-2.0, distance);
}

// Compact row-major index to physical cell. Rows crossing the child
// are half as long; the skipped square follows the child's own snap.
fn ringCell(i: u32, n: u32, hole: vec2u) -> vec2u {
  let first = n * hole.y;
  let area = n*n/4u;
  var j = i;
  if (i >= first + area) {
    j += area;
  } else if (i >= first) {
    let x = (i-first) % (n/2u);
    return vec2u(select(x,x+n/2u,x>=hole.x), hole.y+(i-first)/(n/2u));
  }
  return vec2u(j%n,j/n);
}

export fn clipmapVertex(grid: ClipmapGrid, index: u32) -> ClipmapPoint {
  let n = grid.size;
  let i = index/6u;
  let ring = n*n*3u/4u;
  let level = select(0u, 1u + (i-n*n)/ring, i>=n*n);
  let s = f32(1u << level);
  let eye = grid.camera/s;
  let center = 2.0 * floor(eye*0.5);
  var cell = vec2u(i%n,i/n);
  if (level > 0u) {
    let hole = vec2u(floor(eye)-center) + n/4u;
    cell = ringCell((i-n*n)%ring,n,hole);
  }
  let corners = array<vec2f,6>(vec2f(0),vec2f(0,1),vec2f(1),vec2f(0),vec2f(1),vec2f(1,0));
  let p = center + vec2f(cell) + corners[index%6u] - f32(n/2u);
  let d = abs(p-eye);
  let a = select(clipmapBlend(max(d.x,d.y),n),0.0,level+1u==grid.levels);
  // Subtract before morphing so a small shift is not rounded at world scale.
  let shift = a * (2.0*floor(p*0.5)-p);
  return ClipmapPoint(s*(p+shift),s*((p-eye)+shift),level,a);
}
