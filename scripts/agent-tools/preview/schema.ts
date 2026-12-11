// Input schema of the preview capture CLI (cli.ts): what a step and a capture request may contain.
import { z } from "zod";

const point = z.object({ x: z.number(), y: z.number() });
const anchor = z.union([
  point,
  z.object({ selector: z.string(), at: point.optional().describe("Point inside the element box, 0–1 per axis; default centre.") }),
]).describe("Viewport point in CSS px, or { selector, at? } resolved when the step runs.");
const pointer = z.enum(["mouse", "touch"]).optional().describe("Default mouse. Touch needs `touch: true`.");
const clip = z.union([
  z.object({ x: z.number(), y: z.number(), width: z.number(), height: z.number() }),
  z.object({ selector: z.string(), pad: z.number().optional() }),
]);

export const step = z.discriminatedUnion("type", [
  z.object({ type: z.literal("wait"), ms: z.number().int().min(0).max(30_000) }),
  z.object({ type: z.literal("screenshot"), label: z.string().max(60).optional(), clip: clip.optional(), scale: z.number().min(0.1).max(4).optional().describe("Output scale in device pixels: default 1/dpr (CSS-sized, fits the result); 1 = device pixels; 2+ zooms a clip.") }),
  z.object({
    type: z.literal("burst"),
    count: z.number().int().min(2).max(24),
    everyMs: z.number().int().min(0).max(2000).describe("Real-time spacing; capture latency floors it at ~20–40 ms."),
    columns: z.number().int().min(1).max(8).optional(),
    clip: clip.optional(),
    label: z.string().max(60).optional(),
  }),
  z.object({ type: z.literal("move"), to: anchor, durationMs: z.number().int().min(0).max(10_000).optional(), pointer }),
  z.object({ type: z.literal("down"), at: anchor.optional(), pointer }),
  z.object({ type: z.literal("up"), at: anchor.optional(), pointer }),
  z.object({ type: z.literal("click"), at: anchor.optional(), selector: z.string().optional(), pointer }),
  z.object({
    type: z.literal("drag"),
    points: z.array(anchor).min(2).max(64).optional(),
    from: anchor.optional(),
    to: anchor.optional(),
    by: z.object({ dx: z.number(), dy: z.number() }).optional(),
    durationMs: z.number().int().min(16).max(10_000).optional(),
    release: z.boolean().optional(),
    pointer,
  }),
  z.object({ type: z.literal("wheel"), at: anchor, deltaY: z.number(), deltaX: z.number().optional() }),
  z.object({ type: z.literal("key"), key: z.string(), modifiers: z.array(z.enum(["Alt", "Control", "Meta", "Shift"])).optional() }),
  z.object({ type: z.literal("eval"), expression: z.string().max(20_000), label: z.string().max(60).optional() }),
  z.object({ type: z.literal("rects"), selectors: z.array(z.string()).min(1).max(16), props: z.array(z.string()).max(16).optional(), label: z.string().max(60).optional() }),
  z.object({ type: z.literal("perf"), ms: z.number().int().min(250).max(10_000), runs: z.number().int().min(1).max(5).optional().describe("Windows to measure after a warm-up (default 3); queueCompletionP95MedianMs is diagnostic queue latency, not GPU execution time."), label: z.string().max(60).optional() }),
  z.object({ type: z.literal("hide"), selector: z.string() }),
  z.object({ type: z.literal("show"), selector: z.string() }),
  z.object({ type: z.literal("media"), reducedMotion: z.boolean() }),
  z.object({ type: z.literal("resize"), width: z.number().int().min(320).max(2560), height: z.number().int().min(240).max(1600) }),
  z.object({ type: z.literal("gui"), set: z.record(z.string(), z.union([z.number(), z.boolean(), z.string(), z.null()])).describe("lil-gui controllers by visible label; option controllers take the option label; null clicks a button. Fires the controller's onChange like a user edit.") }),
]);

export const maxImages = 8;

export const captureInputSchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]+$/).describe("Example slug, e.g. \"fluid\"."),
  path: z.string().startsWith("/").optional().describe("Override the URL path, e.g. \"/examples/fluid\" for the gallery page."),
  width: z.number().int().min(320).max(2560).optional().describe("Viewport width in CSS px (default 1280)."),
  height: z.number().int().min(240).max(1600).optional().describe("Viewport height in CSS px (default 720)."),
  dpr: z.number().min(1).max(3).optional().describe("Device pixel ratio (default 1). Match the target device and keep it fixed across comparisons."),
  touch: z.boolean().optional().describe("Emulate a touch screen (needed for pointer: \"touch\")."),
  settleMs: z.number().int().min(0).max(30_000).optional().describe("Wait after ready before the steps run (default 2500)."),
  waitFor: z.string().optional().describe("CSS selector that marks the page ready (default \"canvas\")."),
  reducedMotion: z.boolean().optional().describe("Start with prefers-reduced-motion: reduce."),
  steps: z.array(step).max(80).optional(),
});
