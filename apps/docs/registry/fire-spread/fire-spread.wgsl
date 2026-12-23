// How fire creeps over a surface: points warm up in the gas around them, catch, burn their fuel away and char.
// Pure module: structs and functions. State of a point: x heat above the air (K), y fuel left (1 to 0),
// z how strongly it burns (0 to 1), w a number of its own (0 to 1) that keeps neighbours out of step.

export struct FireSpreadRules {
  ignition: f32, catchTime: f32, coolTime: f32, burnTime: f32,
  variety: f32, dt: f32, count: u32, sparks: u32,
  // 1 right after a reset, when the picture of the neighbours is still the old one.
  reach: f32, fresh: f32, pad0: f32, pad1: f32,
}

// The state texture holds 256 points a row.
export fn fireSpreadTexel(index: u32) -> vec2u { return vec2u(index % 256u, index / 256u); }

// Seconds of full flame in this point, from its own number.
export fn fireSpreadBurnTime(rules: FireSpreadRules, own: f32) -> f32 {
  return rules.burnTime * (1.0 + rules.variety * (own - 0.5));
}

// One step.
// `around` is the gas; `touch` (0 to 1) is how much burning surface lies against this point, itself included.
export fn fireSpreadStep(state: vec4f, around: f32, touch: f32, rules: FireSpreadRules) -> vec4f {
  let gas = max(max(around, 0.0), 900.0 * touch);
  // Quick to take up heat from a flame, slow to give it back.
  let rate = select(1.0 / rules.coolTime, 1.0 / rules.catchTime, gas > state.x);
  let heat = gas + (state.x - gas) * exp(-rate * rules.dt);
  // Hotter than its ignition point it burns, and the flame sinks as the last quarter of the fuel goes.
  let burning = smoothstep(rules.ignition, rules.ignition + 120.0, heat) * smoothstep(0.0, 0.25, state.y);
  let fuel = max(state.y - burning * rules.dt / fireSpreadBurnTime(rules, state.w), 0.0);
  return vec4f(heat, fuel, burning, state.w);
}

// 0 for fresh wood, 1 once it has burnt through.
export fn fireSpreadChar(state: vec4f) -> f32 { return smoothstep(0.0, 0.35, 1.0 - state.y); }
