// The view of `owen-scrambled-sobol` (page and card): the first `shown` points of the sequence as dots in
// three square panels: dimensions 0 and 1, dimensions 2 and 3, and pcg-hash random numbers to compare
// (they clump and leave holes; the sequence fills the square evenly at every count). The newest point
// is drawn brighter. A faint grid of 1 / sqrt(shown) cells shows the stratification.
struct View { size: vec2f, shown: u32, _pad: u32 }

@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<storage, read> points: array<vec4f>;
@group(0) @binding(2) var<storage, read> random: array<vec2f>;

const PANEL_COLOURS = array<vec3f, 3>(vec3f(1.0, 0.62, 0.25), vec3f(0.35, 0.8, 1.0), vec3f(0.75, 0.75, 0.78));

@fragment
fn fs_main(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let side = min(view.size.x / 3.2, view.size.y * 0.86);
  let gap = (view.size.x - 3.0 * side) / 4.0;
  let top = (view.size.y - side) * 0.5;
  var colour = vec3f(0.012, 0.014, 0.02);
  for (var panel = 0u; panel < 3u; panel += 1u) {
    let origin = vec2f(gap + f32(panel) * (side + gap), top);
    let local = (frag.xy - origin) / side;
    if (any(local < vec2f(0.0)) || any(local > vec2f(1.0))) { continue; }
    colour = vec3f(0.03, 0.034, 0.045);
    let cells = sqrt(f32(view.shown));
    let grid = abs(fract(local * cells + 0.5) - 0.5) * side / cells;
    colour += vec3f(0.025) * (1.0 - smoothstep(0.0, 1.2, min(grid.x, grid.y)));
    let radius = clamp(side / cells * 0.22, 1.6, 7.0);
    var dot = 0.0;
    var newest = 0.0;
    for (var i = 0u; i < view.shown; i += 1u) {
      var p: vec2f;
      if (panel == 0u) { p = points[i].xy; } else if (panel == 1u) { p = points[i].zw; } else { p = random[i]; }
      let d = length((local - p) * side);
      let a = 1.0 - smoothstep(radius - 0.8, radius + 0.8, d);
      dot = max(dot, a);
      if (i + 1u == view.shown) { newest = a; }
    }
    colour = mix(colour, PANEL_COLOURS[panel], dot);
    colour = mix(colour, vec3f(1.0), newest);
  }
  return vec4f(colour * colour, 1.0);
}
