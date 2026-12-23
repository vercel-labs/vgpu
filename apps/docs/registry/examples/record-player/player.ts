import { armAngle, leadIn, runOut, type Pose } from './scene';

export const speeds = { '33': (100 / 3 / 60) * 2 * Math.PI, '45': (45 / 60) * 2 * Math.PI } as const;
export type Speed = keyof typeof speeds;

/** The motor, the arm and a hand on the record. Knows nothing about the GPU or the page. */
export function createPlayer(start: Partial<Pose> & { playing?: boolean } = {}) {
  const pose: Pose = { turn: 0.55, arm: 0, lift: 0, ...start };
  let playing = start.playing ?? false;
  let speed: Speed = '33';
  let velocity = playing ? speeds[speed] : 0;
  // A quick flick can be over before the next step, so what the hand did outlasts its grip.
  let held = false,
    turned = 0;
  return {
    pose,
    get playing() {
      return playing;
    },
    get speed() {
      return speed;
    },
    set speed(next: Speed) {
      speed = next;
    },
    toggle() {
      playing = !playing;
    },
    /** Turn the record by hand, by an angle since the last call. */
    push(angle: number) {
      held = true;
      turned += angle;
    },
    /** Let go. The motor takes over from whatever speed the hand left. */
    release() {
      held = false;
    },
    /** Move on by some seconds. Returns whether anything is still moving. */
    step(seconds: number) {
      const dt = Math.min(0.1, Math.max(0, seconds));
      if (held || turned) {
        pose.turn += turned;
        // The first step after a rest knows no time. Take it for one frame.
        velocity = Math.max(-12, Math.min(12, -turned / (dt || 1 / 60)));
        turned = 0;
      } else {
        // The platter is heavy: it takes about a second to come up to speed, longer to stop.
        const wanted = playing ? speeds[speed] : 0;
        velocity += (wanted - velocity) * (1 - Math.exp(-dt * (playing ? 3.2 : 1.7)));
        if (Math.abs(velocity) < 0.004 && !playing) velocity = 0;
        pose.turn -= velocity * dt;
      }
      const over = pose.arm !== 0 && pose.arm <= armAngle(leadIn) + 0.002;
      const goal = playing ? (over ? pose.arm : armAngle(leadIn)) : 0;
      const away = goal - pose.arm;
      if (Math.abs(away) > 0.0015) {
        // Up first, then across, then down.
        if (pose.lift < 1) pose.lift = Math.min(1, pose.lift + dt / 0.35);
        else pose.arm += away * (1 - Math.exp(-dt * 3.4));
      } else {
        if (away) pose.arm = goal;
        if (pose.lift > 0) pose.lift = Math.max(0, pose.lift - dt / 0.6);
        else if (playing && !held) {
          // One side takes four minutes here, then the arm goes home.
          pose.arm -= ((armAngle(leadIn) - armAngle(runOut)) * dt) / 240;
          if (pose.arm < armAngle(runOut)) playing = false;
        }
      }
      return playing || held || velocity !== 0 || pose.lift > 0 || pose.arm !== goal;
    },
  };
}
