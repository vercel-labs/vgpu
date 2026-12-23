import { breakableRodsSkin } from '../../breakable-rods/breakable-rods';
import model from './stag.model.json';

const bytes = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

/** The branch paths that `demo/model.py` stored, with knotty bark around them. */
export function stagModel() {
  const { counts } = model, path = Float32Array.from(new Int16Array(bytes(model.path).buffer), (v) => v / 1e4), sky = bytes(model.sky);
  const bark = breakableRodsSkin(path, counts, { shape: (stick, along, angle) =>
    1 + 0.13 * Math.sin(2 * angle + stick) * Math.sin(1.7 * along + stick * 2.1) + 0.08 * Math.sin(3 * angle + 2.3 * along) });
  const sticks = counts.flatMap((count, stick) => new Array<number>(count).fill(stick));
  // A tone per branch, and twice how open to the sky each spot is.
  const looks = Float32Array.from(bark.pieces, (piece) => ((sticks[piece >> 2]! * 0.6180339887) % 1) + 2 * sky[piece >> 2]!);
  return { path, counts, ...bark, looks };
}
