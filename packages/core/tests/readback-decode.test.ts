import { expect, test } from "vitest";
import { decodeTextureFloats } from "../src/readback.ts";

/** Copy of the per-component formula `decodeTextureFloats` used before the half-float table. */
function referenceHalfToFloat(bits: number): number {
  const sign = bits & 0x8000 ? -1 : 1;
  const exponent = (bits >> 10) & 0x1f;
  const mantissa = bits & 0x3ff;
  if (exponent === 0) return sign * mantissa * 2 ** -24;
  if (exponent === 0x1f) return mantissa === 0 ? sign * Number.POSITIVE_INFINITY : Number.NaN;
  return sign * (mantissa + 1024) * 2 ** (exponent - 25);
}

/** `bytes` placed at `byteOffset` inside a larger buffer, so the view is aligned or not on purpose. */
function viewAt(source: Uint8Array, byteOffset: number): Uint8Array {
  const view = new Uint8Array(new ArrayBuffer(byteOffset + source.length + 3), byteOffset, source.length);
  view.set(source);
  return view;
}

function allHalfPatterns(): Uint8Array {
  const halves = new Uint16Array(0x10000);
  for (let bits = 0; bits < halves.length; bits++) halves[bits] = bits;
  return new Uint8Array(halves.buffer);
}

function expectSameValues(actual: Float32Array, expected: readonly number[]): void {
  expect(actual).toHaveLength(expected.length);
  const different = [...actual].flatMap((value, i) => (Object.is(value, expected[i]) ? [] : [`${i}: ${value} vs ${expected[i]}`]));
  expect(different).toEqual([]);
}

const reference = Array.from({ length: 0x10000 }, (_, bits) => Math.fround(referenceHalfToFloat(bits)));

test("float16 decodes all 65536 half patterns like the per-value formula", () => {
  const floats = decodeTextureFloats(allHalfPatterns(), "r16float");

  expectSameValues(floats, reference);
  expect(Object.is(floats[0x8000], -0)).toBe(true);
  expect(floats[0x0001]).toBe(2 ** -24);
  expect(floats[0x7c00]).toBe(Number.POSITIVE_INFINITY);
  expect(floats[0xfc00]).toBe(Number.NEGATIVE_INFINITY);
  expect(floats[0x7e00]).toBeNaN();
  expect(floats[0x3c00]).toBe(1);
});

test("float16 decodes the same values from every byte offset", () => {
  const bytes = allHalfPatterns();
  for (const byteOffset of [0, 1, 2, 3]) {
    expectSameValues(decodeTextureFloats(viewAt(bytes, byteOffset), "r16float"), reference);
  }
});

test("float16 keeps component order across channels and ignores a trailing partial component", () => {
  const bytes = viewAt(new Uint8Array([0x00, 0x3c, 0x00, 0xbc, 0x00, 0x40, 0x00, 0x00, 0xff]), 1);
  expectSameValues(decodeTextureFloats(bytes, "rg16float"), [1, -1, 2, 0]);
});

test("unorm8 normalizes every byte by 255 for aligned and unaligned views", () => {
  const bytes = new Uint8Array(256 * 4);
  for (let i = 0; i < bytes.length; i++) bytes[i] = i % 256;
  const expected = Array.from(bytes, (byte) => Math.fround(byte / 255));
  for (const byteOffset of [0, 1]) {
    for (const format of ["rgba8unorm", "rgba8unorm-srgb", "bgra8unorm"] as const) {
      expectSameValues(decodeTextureFloats(viewAt(bytes, byteOffset), format), expected);
    }
  }
  expectSameValues(decodeTextureFloats(new Uint8Array([0, 255, 51]), "r8unorm"), [0, 1, Math.fround(51 / 255)]);
});

test("float32 copies every component, including signed zero, infinities, NaN, and subnormals", () => {
  const values = [0, -0, 1, -1.5, 3.4028234663852886e38, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NaN, 1e-45, -1e-45, 0.1, 123456.789];
  const source = new Uint8Array(new Float32Array(values).buffer);
  const expected = Array.from(new Float32Array(values));
  for (const byteOffset of [0, 1, 2, 4]) {
    expectSameValues(decodeTextureFloats(viewAt(source, byteOffset), "rgba32float"), expected);
  }
  expectSameValues(decodeTextureFloats(source, "r32float"), expected);
});
