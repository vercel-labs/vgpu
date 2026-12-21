import { pcgHash2d, pcgHash3d } from "../pcg-hash/pcg-hash.wgsl";

export struct CellularNoise { f1: f32, f2: f32, id: u32 }

// Both nearest points are within sqrt(3): consider the home cell and the
// cell across the closest face. Reject boxes before hashing their points.
fn scan2(p: vec2f, period: vec2i, tiled: bool) -> CellularNoise {
  let home = vec2i(floor(p));
  let tile = max(period, vec2i(1));
  var best = 4.0;
  var second = 4.0;
  var id = 0u;
  for (var y = -2; y <= 2; y++) {
    for (var x = -2; x <= 2; x++) {
      let stepCell = vec2i(x, y);
      let delta = vec2f(stepCell) - fract(p);
      let gap = max(abs(delta + 0.5) - 0.5, vec2f(0.0));
      if (dot(gap, gap) > second) { continue; }
      var cell = home + stepCell;
      if (tiled) { cell = (cell % tile + tile) % tile; }
      let h = pcgHash2d(bitcast<vec2u>(cell));
      let v = delta + vec2f(h >> vec2u(16u)) / 65536.0;
      let d = dot(v, v);
      second = min(second, max(best, d));
      if (d < best) { best = d; id = h.x; }
    }
  }
  return CellularNoise(sqrt(best), sqrt(second), id);
}

export fn cellularNoise2(p: vec2f) -> CellularNoise {
  return scan2(p, vec2i(1), false);
}

export fn cellularNoise2Tiled(p: vec2f, period: vec2i) -> CellularNoise {
  return scan2(p, period, true);
}
fn scan3(p: vec3f, period: vec3i, tiled: bool) -> CellularNoise {
  let home = vec3i(floor(p));
  let tile = max(period, vec3i(1));
  var best = 4.0;
  var second = 4.0;
  var id = 0u;
  for (var z = -2; z <= 2; z++) {
  for (var y = -2; y <= 2; y++) {
    for (var x = -2; x <= 2; x++) {
      let stepCell = vec3i(x, y, z);
      let delta = vec3f(stepCell) - fract(p);
      let gap = max(abs(delta + 0.5) - 0.5, vec3f(0.0));
      if (dot(gap, gap) > second) { continue; }
      var cell = home + stepCell;
      if (tiled) { cell = (cell % tile + tile) % tile; }
      let h = pcgHash3d(bitcast<vec3u>(cell));
      let v = delta + vec3f(h >> vec3u(16u)) / 65536.0;
      let d = dot(v, v);
      second = min(second, max(best, d));
      if (d < best) { best = d; id = h.x; }
    }
  }
  }
  return CellularNoise(sqrt(best), sqrt(second), id);
}

export fn cellularNoise3(p: vec3f) -> CellularNoise {
  return scan3(p, vec3i(1), false);
}

export fn cellularNoise3Tiled(p: vec3f, period: vec3i) -> CellularNoise {
  return scan3(p, period, true);
}
