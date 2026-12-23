import type { Pattern, Pose } from './scene';

/** The motor, a hand on the rim, and cabins that lag behind when the wheel speeds up or slows down. */
export function createWheel(start: Pick<Pose, 'turn'>, { speed = 0.16 } = {}) {
  const pose: Pose = { turn: start.turn, sway: 0, pattern: 'Waves', seconds: 0 };
  let velocity = speed,
    swing = 0,
    // A quick flick can be over before the next step, so what the hand did outlasts its grip.
    held = false,
    turned = 0;
  return {
    pose,
    /** Radians a second that the motor aims for. Zero stops the wheel. */
    speed,
    set pattern(next: Pattern) {
      pose.pattern = next;
    },
    /** Turn the wheel by hand, by an angle since the last call. */
    push(angle: number) {
      held = true;
      turned += angle;
    },
    /** Let go. It keeps its swing and eases back to the motor's pace. */
    release() {
      held = false;
    },
    /** Move on by some seconds. Returns whether anything is still moving. */
    step(seconds: number) {
      const dt = Math.min(0.05, Math.max(0, seconds));
      const before = velocity;
      if (held || turned) {
        pose.turn += turned;
        // The first step after a rest knows no time. Take it for one frame.
        const span = dt || 1 / 60;
        velocity += (Math.max(-3, Math.min(3, turned / span)) - velocity) * Math.min(1, span * 14);
        turned = 0;
      } else {
        velocity += (this.speed - velocity) * (1 - Math.exp(-dt * 0.55));
        if (!this.speed && Math.abs(velocity) < 0.0015) velocity = 0;
        pose.turn += velocity * dt;
      }
      // A pendulum pushed by the change of pace.
      const pull = dt > 0 ? (velocity - before) / dt : 0;
      swing += (-34 * pose.sway - 1.5 * swing - 3.2 * Math.max(-4, Math.min(4, pull))) * dt;
      pose.sway = Math.max(-0.6, Math.min(0.6, pose.sway + swing * dt));
      if (Math.abs(swing) < 0.002 && Math.abs(pose.sway) < 0.0004 && !pull) pose.sway = swing = 0;
      pose.seconds += dt;
      return this.speed !== 0 || velocity !== 0 || held || pose.sway !== 0 || pose.pattern !== 'Steady';
    },
  };
}
