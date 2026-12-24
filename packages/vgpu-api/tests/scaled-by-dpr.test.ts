import { expect, test } from "vitest";
import { VGPUError, scaledByDpr } from "../src/mock.ts";
import { scaledByDpr as scaledByDprBrowser } from "../src/index.ts";
import { scaledByDpr as scaledByDprNode } from "../src/node.ts";

function expectInvalidDprError(fn: () => unknown): void {
  let caught: unknown;
  try {
    fn();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(VGPUError);
  expect(caught).toMatchObject({
    code: "VGPU-SCALED-BY-DPR-INVALID",
    where: "scaledByDpr",
  });
}

test("rescales value linearly by dpr / referenceDpr without rounding by default", () => {
  expect(scaledByDpr(16, 1, { referenceDpr: 2 })).toBe(8);
  expect(scaledByDpr(16, 2, { referenceDpr: 2 })).toBe(16);
  expect(scaledByDpr(16, 3, { referenceDpr: 2 })).toBe(24);
  expect(scaledByDpr(5, 1.5, { referenceDpr: 2 })).toBe(3.75);
});

test("supports zero and negative values and normalizes -0 to 0", () => {
  expect(scaledByDpr(0, 2, { referenceDpr: 1 })).toBe(0);
  expect(Object.is(scaledByDpr(-0, 2, { referenceDpr: 1 }), 0)).toBe(true);
  expect(scaledByDpr(-10, 2, { referenceDpr: 1 })).toBe(-20);
  expect(Object.is(scaledByDpr(-0.1, 1, { referenceDpr: 1, round: "round" }), 0)).toBe(true);
});

test("applies rounding modes after scaling", () => {
  expect(scaledByDpr(5, 1.5, { referenceDpr: 2, round: "round" })).toBe(4);
  expect(scaledByDpr(5, 1.5, { referenceDpr: 2, round: "floor" })).toBe(3);
  expect(scaledByDpr(5, 1.5, { referenceDpr: 2, round: "ceil" })).toBe(4);
});

test("applies min after scaling and rounding", () => {
  expect(scaledByDpr(1, 0.5, { referenceDpr: 2, round: "floor", min: 1 })).toBe(1);
  expect(scaledByDpr(1.6, 1, { referenceDpr: 2, round: "floor", min: 1 })).toBe(1);
  expect(scaledByDpr(0.4, 1, { referenceDpr: 2, round: "round", min: 0 })).toBe(0);
  expect(scaledByDpr(16, 3, { referenceDpr: 2, round: "round", min: 4 })).toBe(24);
});

test("throws VGPU-SCALED-BY-DPR-INVALID on non-finite or non-positive dpr and referenceDpr", () => {
  for (const bad of [0, -1, NaN, Infinity, -Infinity]) {
    expectInvalidDprError(() => scaledByDpr(16, bad, { referenceDpr: 2 }));
    expectInvalidDprError(() => scaledByDpr(16, 2, { referenceDpr: bad }));
  }
});

test("throws VGPU-SCALED-BY-DPR-INVALID on invalid value, opts, round, or min", () => {
  for (const badValue of [NaN, Infinity, -Infinity]) {
    expectInvalidDprError(() => scaledByDpr(badValue, 2, { referenceDpr: 2 }));
  }
  // @ts-expect-error testing runtime guard for missing opts
  expectInvalidDprError(() => scaledByDpr(16, 2, undefined));
  // @ts-expect-error testing runtime guard for invalid round mode
  expectInvalidDprError(() => scaledByDpr(16, 2, { referenceDpr: 2, round: "trunc" }));
  expectInvalidDprError(() => scaledByDpr(16, 2, { referenceDpr: 2, min: NaN }));
  expectInvalidDprError(() => scaledByDpr(16, 2, { referenceDpr: 2, min: Infinity }));
});

test("is exported identically across browser, mock, and node entrypoints", () => {
  expect(scaledByDprBrowser).toBe(scaledByDpr);
  expect(scaledByDprNode).toBe(scaledByDpr);
});
