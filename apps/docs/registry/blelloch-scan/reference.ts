/**
 * The scan of `blelloch-scan` on the CPU, written from the paper (Blelloch, "Prefix Sums and Their
 * Applications", 1990, section 1.4: the up-sweep and down-sweep over a balanced tree), not from the
 * shaders, so the GPU tests can compare with it. Test support and a CPU twin for users.
 *
 *   exclusive: out[i] = in[0] + ... + in[i - 1] (out[0] = 0)      inclusive: out[i] = in[0] + ... + in[i]
 *   sums of u32 wrap modulo 2^32, as the GPU's do.
 *
 * The array is padded with zeros to a power of two n. Up-sweep, for d = 0 .. log2(n) - 1:
 *   a[i + 2^(d+1) - 1] += a[i + 2^d - 1] for i = 0, 2^(d+1), ...
 * then a[n - 1] = 0, and the down-sweep, for d = log2(n) - 1 .. 0:
 *   t = a[i + 2^d - 1]; a[i + 2^d - 1] = a[i + 2^(d+1) - 1]; a[i + 2^(d+1) - 1] += t
 */

/** The exclusive (default) or inclusive prefix sums of `values`, modulo 2^32. Does not modify `values`. */
export function blellochScanCpu(values: Uint32Array, options: { inclusive?: boolean } = {}): Uint32Array {
  if (!(values instanceof Uint32Array)) throw new TypeError(`blellochScanCpu: values must be a Uint32Array, got ${Object.prototype.toString.call(values)}.`);
  const count = values.length;
  let n = 1;
  while (n < count) n *= 2;
  const a = new Uint32Array(n);
  a.set(values);
  for (let step = 1; step < n; step *= 2) {
    for (let i = 0; i + 2 * step - 1 < n; i += 2 * step) a[i + 2 * step - 1] = (a[i + 2 * step - 1]! + a[i + step - 1]!) >>> 0;
  }
  if (n > 0) a[n - 1] = 0;
  for (let step = n / 2; step >= 1; step /= 2) {
    for (let i = 0; i + 2 * step - 1 < n; i += 2 * step) {
      const t = a[i + step - 1]!;
      a[i + step - 1] = a[i + 2 * step - 1]!;
      a[i + 2 * step - 1] = (a[i + 2 * step - 1]! + t) >>> 0;
    }
  }
  const out = a.slice(0, count);
  if (options.inclusive) for (let i = 0; i < count; i++) out[i] = (out[i]! + values[i]!) >>> 0;
  return out;
}
