import { vercelAdapter } from "@flags-sdk/vercel";
import { flag } from "flags/next";

const heroCanvasDecision = process.env.FLAGS
  ? { adapter: vercelAdapter() }
  : { decide: () => true };

export const heroCanvas = flag<boolean>({
  key: "hero-canvas",
  ...heroCanvasDecision,
  defaultValue: true,
  description: "Release the prism hero canvas",
  options: [
    { value: false, label: "Hidden" },
    { value: true, label: "Released" },
  ],
});

/**
 * What the holiday hero falls back to where Vercel Flags is not connected:
 * off, unless `HOLIDAY_HERO=on` asks for it, for local development.
 */
export function holidayHeroFallback(): boolean {
  return process.env.HOLIDAY_HERO === "on";
}

const holidayHeroDecision = process.env.FLAGS
  ? { adapter: vercelAdapter() }
  : { decide: holidayHeroFallback };

export const holidayHero = flag<boolean>({
  key: "holiday-hero",
  ...holidayHeroDecision,
  defaultValue: false,
  description: "Show the holiday edition of the prism hero",
  options: [
    { value: false, label: "Regular hero" },
    { value: true, label: "Holiday hero" },
  ],
});

export const homepageFlags = [heroCanvas, holidayHero] as const;

export const flagDefinitions = { heroCanvas, holidayHero };
