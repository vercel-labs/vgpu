"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  deviceMotionNeedsPermission,
  listenToDeviceMotion,
  requestDeviceMotion,
  supportsDeviceMotion,
} from "./device-motion";
import type { PrismBackdrop } from "./prism-stage";
import type {
  SnowGlobe,
  SnowGlobeRendition,
} from "./scene/snow-globe-scene";

/**
 * The holiday edition of the homepage hero: the hero's own glass prism with a
 * winter scene inside it in place of the light. The prism, wall, shadow and
 * glass passes are imported from `prism-background`; see `prism-stage.ts`.
 */

const ASSETS = {
  mesh: "/hero/holiday/scene.bin",
  day: "/hero/holiday/scene-day.bin",
  night: "/hero/holiday/scene-night.bin",
} as const;

const MOBILE_QUERY = "(max-width: 767px)";
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

const LOOKS: readonly { readonly id: SnowGlobeRendition; readonly label: string }[] =
  [
    { id: "color", label: "Color" },
    { id: "greyscale", label: "Greyscale" },
    { id: "gold", label: "Gold accents" },
    { id: "geist", label: "Geist accents" },
  ];
const DEFAULT_LOOK: SnowGlobeRendition = "color";

const BACKDROPS: readonly { readonly id: PrismBackdrop; readonly label: string }[] =
  [
    { id: "wall", label: "Wall" },
    { id: "white", label: "White" },
    { id: "snow", label: "Snow" },
  ];

const DEFAULT_BACKDROP: PrismBackdrop = "wall";

/** `?wall=white` or `?wall=snow` picks a backdrop; otherwise the wall. */
function backdropFromUrl(): PrismBackdrop {
  const asked = new URLSearchParams(window.location.search).get("wall");
  return BACKDROPS.find((backdrop) => backdrop.id === asked)?.id ?? DEFAULT_BACKDROP;
}

/** `?look=greyscale` picks a look; anything else falls back to the default. */
function lookFromUrl(): SnowGlobeRendition {
  const asked = new URLSearchParams(window.location.search).get("look");
  return LOOKS.find((look) => look.id === asked)?.id ?? DEFAULT_LOOK;
}

function currentTheme(): "light" | "dark" {
  return document.documentElement.classList.contains("light")
    ? "light"
    : "dark";
}

interface HolidayPrismProps {
  readonly enabled: boolean;
}

export function HolidayPrism({ enabled }: HolidayPrismProps) {
  if (!enabled) return null;
  return <HolidayCanvas />;
}

function HolidayCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const globeRef = useRef<SnowGlobe | null>(null);
  const [look, setLook] = useState<SnowGlobeRendition>(DEFAULT_LOOK);
  // The look switcher only shows with `?debug` in the URL.
  const [showControls, setShowControls] = useState(false);
  const [backdrop, setBackdrop] = useState<PrismBackdrop>(DEFAULT_BACKDROP);

  useEffect(() => {
    setLook(lookFromUrl());
    const query = new URLSearchParams(window.location.search);
    setShowControls(query.has("debug"));
    setBackdrop(backdropFromUrl());
  }, []);
  useEffect(() => {
    globeRef.current?.setBackdrop(backdrop);
  }, [backdrop]);
  useEffect(() => {
    globeRef.current?.setRendition(look);
  }, [look]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const abort = new AbortController();
    const { signal } = abort;
    const slotElement = canvas
      .closest<HTMLElement>("[data-hero-theme]")
      ?.querySelector<HTMLElement>("[data-triangle-container]");
    const reducedMotion = window.matchMedia(REDUCED_MOTION_QUERY);
    const mobile = window.matchMedia(MOBILE_QUERY);
    let globe: SnowGlobe | null = null;
    let onScreen = true;

    const placeSlot = () => {
      if (!globe) return;
      const bounds = canvas.getBoundingClientRect();
      if (bounds.width === 0 || bounds.height === 0) return;
      const slot = slotElement?.getBoundingClientRect();
      if (!slot || slot.width < 1 || slot.height < 1) {
        // Some layouts collapse the slot. The prism then takes the hero's
        // default centered framing, as the regular hero does.
        const side = Math.min(bounds.width, bounds.height) * 0.7;
        globe.setSlot(
          0.5 - side / bounds.width / 2,
          0.5 - side / bounds.height / 2,
          side / bounds.width,
          side / bounds.height,
          false
        );
        return;
      }
      globe.setSlot(
        (slot.left - bounds.left) / bounds.width,
        (slot.top - bounds.top) / bounds.height,
        slot.width / bounds.width,
        slot.height / bounds.height,
        true
      );
    };
    const syncRunning = () => {
      if (!globe) return;
      if (onScreen && document.visibilityState === "visible") globe.resume();
      else globe.pause();
    };

    const resized = new ResizeObserver(placeSlot);
    resized.observe(canvas);
    if (slotElement) resized.observe(slotElement);
    const seen = new IntersectionObserver(
      (entries) => {
        onScreen = entries.at(-1)?.isIntersecting ?? true;
        syncRunning();
      },
      { rootMargin: "256px" }
    );
    seen.observe(canvas);
    document.addEventListener("visibilitychange", syncRunning, { signal });
    const themeObserver = new MutationObserver(() => {
      globe?.setTheme(currentTheme());
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    reducedMotion.addEventListener(
      "change",
      () => globe?.setStill(reducedMotion.matches),
      { signal }
    );
    window.addEventListener(
      "pointermove",
      (event) => {
        if (!globe || mobile.matches || event.pointerType === "touch") return;
        globe.setPointer(
          (event.clientX / window.innerWidth) * 2 - 1,
          (event.clientY / window.innerHeight) * 2 - 1
        );
      },
      { signal, passive: true }
    );

    // On phones, tilting moves the camera and shaking stirs the snow. iOS
    // only allows asking from a tap, so a tap on the prism asks once.
    if (supportsDeviceMotion()) {
      const motionTarget = {
        setPointer: (x: number, y: number) => globe?.setPointer(x, y),
        shake: (x: number, z: number, strength: number) =>
          globe?.shake(x, z, strength),
      };
      if (!deviceMotionNeedsPermission()) {
        listenToDeviceMotion(motionTarget, signal);
      } else {
        const asking = new AbortController();
        signal.addEventListener("abort", () => asking.abort());
        window.addEventListener(
          "click",
          (event) => {
            const area = (slotElement ?? canvas).getBoundingClientRect();
            const inside =
              event.clientX >= area.left &&
              event.clientX <= area.right &&
              event.clientY >= area.top &&
              event.clientY <= area.bottom;
            if (!inside) return;
            // Asked once: iOS remembers the answer for the session.
            asking.abort();
            void requestDeviceMotion().then((granted) => {
              if (granted && !signal.aborted) {
                listenToDeviceMotion(motionTarget, signal);
              }
            });
          },
          { signal: asking.signal }
        );
      }
    }

    void import("./scene/snow-globe-scene")
      .then(({ createSnowGlobe }) =>
        createSnowGlobe(canvas, {
          assets: ASSETS,
          theme: currentTheme(),
          rendition: lookFromUrl(),
          still: reducedMotion.matches,
          signal,
        })
      )
      .then((created) => {
        if (!created) return;
        if (signal.aborted) {
          created.dispose();
          return;
        }
        globe = created;
        globeRef.current = created;
        created.setBackdrop(backdropFromUrl());
        placeSlot();
        globe.setTheme(currentTheme());
        syncRunning();
      })
      .catch((error: unknown) => {
        if (signal.aborted) return;
        console.error("Holiday hero failed to render.", error);
      });

    return () => {
      abort.abort();
      resized.disconnect();
      seen.disconnect();
      themeObserver.disconnect();
      globe?.dispose();
      globe = null;
      globeRef.current = null;
    };
  }, []);

  return (
    <div data-prism-background className="absolute inset-0 overflow-hidden">
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="block h-full w-full touch-none"
      />
      {showControls
        ? createPortal(
            <div
              role="group"
              aria-label="Scene look"
              className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 gap-1 rounded-full border border-white/15 bg-black/80 p-1 text-xs text-white shadow-lg backdrop-blur"
            >
              {LOOKS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={look === option.id}
                  onClick={() => setLook(option.id)}
                  className={`rounded-full px-3 py-1.5 ${look === option.id ? "bg-white text-black" : "text-white/70 hover:text-white"}`}
                >
                  {option.label}
                </button>
              ))}
              <span className="mx-1 w-px self-stretch bg-white/15" />
              {BACKDROPS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={backdrop === option.id}
                  onClick={() => setBackdrop(option.id)}
                  className={`rounded-full px-3 py-1.5 ${backdrop === option.id ? "bg-white text-black" : "text-white/70 hover:text-white"}`}
                >
                  {option.label}
                </button>
              ))}
            </div>,
            document.body
          )
        : null}
    </div>
  );
}
