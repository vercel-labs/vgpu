import { scaledByDprInvalidError } from "./errors.ts";

export interface ScaledByDprOptions {
  /** DPR the constant was originally tuned at. Required so tuning assumptions stay explicit. */
  readonly referenceDpr: number;
  /** Optional rounding mode applied after scaling and before `min`. */
  readonly round?: "round" | "floor" | "ceil";
  /** Optional lower bound applied after scaling and rounding. */
  readonly min?: number;
}

/**
 * Rescales a constant tuned at `opts.referenceDpr` to the active `dpr`.
 *
 * Application order is fixed: `value * (dpr / referenceDpr)`, then `opts.round`, then `opts.min`.
 * Throws `VGPU-SCALED-BY-DPR-INVALID` on invalid inputs rather than falling back silently.
 */
export function scaledByDpr(value: number, dpr: number, opts: ScaledByDprOptions): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw scaledByDprInvalidError(
      `value received ${String(value)}; expected a finite number.`,
      "Pass a finite numeric constant as the first argument.",
    );
  }
  if (typeof dpr !== "number" || !Number.isFinite(dpr) || dpr <= 0) {
    throw scaledByDprInvalidError(
      `dpr received ${String(dpr)}; expected a finite positive number.`,
      "Pass a finite DPR > 0 (for example, surface.dpr).",
    );
  }
  if (opts === null || typeof opts !== "object") {
    throw scaledByDprInvalidError(
      `opts received ${String(opts)}; expected an options object with referenceDpr.`,
      "Pass { referenceDpr } specifying the DPR the constant was tuned at.",
    );
  }
  const { referenceDpr, round, min } = opts;
  if (typeof referenceDpr !== "number" || !Number.isFinite(referenceDpr) || referenceDpr <= 0) {
    throw scaledByDprInvalidError(
      `opts.referenceDpr received ${String(referenceDpr)}; expected a finite positive number.`,
      "Pass a finite referenceDpr > 0 (for example, { referenceDpr: 2 }).",
    );
  }
  if (round !== undefined && round !== "round" && round !== "floor" && round !== "ceil") {
    throw scaledByDprInvalidError(
      `opts.round received ${String(round)}; expected "round", "floor", or "ceil".`,
      'Use round: "round" | "floor" | "ceil", or omit it for unrounded scaling.',
    );
  }
  if (min !== undefined && (typeof min !== "number" || !Number.isFinite(min))) {
    throw scaledByDprInvalidError(
      `opts.min received ${String(min)}; expected a finite number.`,
      "Pass a finite number for min, or omit it.",
    );
  }

  let result = value * (dpr / referenceDpr);
  if (round !== undefined) result = Math[round](result);
  if (min !== undefined) result = Math.max(min, result);
  return result === 0 ? 0 : result;
}

