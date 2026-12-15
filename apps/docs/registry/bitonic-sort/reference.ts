/** Independent CPU reference: ascending unsigned key, then ascending unsigned payload. */
export function bitonicSortCpu(input: Uint32Array): Uint32Array {
  if (input.length % 2) throw new RangeError('Expected complete key/value pairs.');
  const pairs = Array.from({ length: input.length / 2 }, (_, i) => [input[i * 2]!, input[i * 2 + 1]!] as const);
  pairs.sort(([a, x], [b, y]) => a - b || x - y);
  return new Uint32Array(pairs.flat());
}
