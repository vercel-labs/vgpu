// Earth scene and browser lifecycle.
import GUI from "lil-gui";
import type { Frame, Gpu, Surface, Target } from "vgpu";
import {
  clock,
  draw,
  effect,
  frame,
  frameLoop,
  geometry,
  sampler,
  surface,
  target,
  texture,
} from "vgpu";
import { sphere } from "vgpu/scene";

import {
  EARTH_TUNING,
  LATITUDE_GUIDES,
  PRIME_MERIDIAN,
  GRID_LINES,
  GRID_SPACINGS,
  referenceLineMask,
  bloomSize,
  cameraBasis,
  earthModelMatrix,
  guideAnchor,
  meridianAnchor,
  normalizeSize,
  orbitPosition,
  posterOrbit,
  sunDirection,
  seasonLabel,
  SEASONS,
  type GuideAnchor,
  type OrbitState,
  type ReferenceLineKey,
} from "./planet";
import { cameraMatrices } from "./camera";

import atmosphereWgsl from "./atmosphere.wgsl";
import axisWgsl from "./axis.wgsl";
import bakeCloudsWgsl from "./bake-clouds.wgsl";
import bakeSurfaceWgsl from "./bake-surface.wgsl";
import blurWgsl from "./blur.wgsl";
import brightPassWgsl from "./bright-pass.wgsl";
import compositeWgsl from "./composite.wgsl";
import earthWgsl from "./earth.wgsl";
import overlayWgsl from "./overlay.wgsl";
import skyWgsl from "./sky.wgsl";

type Output = Surface | Target;
export type Maps = ReturnType<typeof createMaps>;
export type Scene = ReturnType<typeof createScene>;
export type Targets = ReturnType<typeof createTargets>;

interface RendererOptions {
  readonly canvas: HTMLCanvasElement;
}

const EARTH_DAY_URL = "/examples/earth/day.jpg";
const EARTH_NIGHT_URL = "/examples/earth/night.jpg";

async function loadEarthImage(
  gpu: Gpu,
  url: string,
  label: string
): Promise<ReturnType<typeof texture> | undefined> {
  if (typeof createImageBitmap !== "function") return undefined;
  try {
    const response = await fetch(url);
    if (!response.ok) {
      console.warn(`[earth] ${url} returned ${response.status}; using the procedural bake.`);
      return undefined;
    }
    const bitmap = await createImageBitmap(await response.blob());
    try {
      const width = bitmap.width;
      const height = bitmap.height;
      const canvas =
        typeof OffscreenCanvas === "undefined"
          ? Object.assign(document.createElement("canvas"), { width, height })
          : new OffscreenCanvas(width, height);
      const context = canvas.getContext("2d", { willReadFrequently: true }) as unknown as
        | { drawImage(image: ImageBitmap, x: number, y: number): void; getImageData(x: number, y: number, width: number, height: number): { data: Uint8ClampedArray<ArrayBuffer> } }
        | null;
      if (!context) return undefined;
      context.drawImage(bitmap, 0, 0);
      const pixels = context.getImageData(0, 0, width, height).data;
      const photo = texture(gpu, {
        kind: "2d",
        size: [width, height],
        format: "rgba8unorm-srgb",
        usage: ["texture_binding", "copy_dst"],
        label,
      });
      gpu.gpu.queue.writeTexture(
        { texture: photo.gpu },
        pixels,
        { bytesPerRow: width * 4, rowsPerImage: height },
        { width, height }
      );
      return photo;
    } finally {
      bitmap.close();
    }
  } catch (error) {
    console.warn(`[earth] failed to load ${url}; using the procedural bake.`, error);
    return undefined;
  }
}

const HDR_FORMAT: GPUTextureFormat = "rgba16float";
// The planet caps at 0.7, so an 8-bit sRGB MSAA target is sufficient.
const PLANET_FORMAT: GPUTextureFormat = "rgba8unorm-srgb";
const OPAQUE_BLACK = [0, 0, 0, 1] as const;
const TRANSPARENT = [0, 0, 0, 0] as const;
// The latitude guides' gold, under the 0.7 planet cap so the axis never blooms.
const AXIS_COLOR = [0.7, 0.63, 0.4, 1] as const;
// Matches the latitude lines: about 1.3 pixels wide, poking out past both poles.
const AXIS_LINE = { halfWidth: 0.65, halfLength: 1.35 } as const;

export function createRenderer({ canvas }: RendererOptions) {
  let disposed = false;
  const { poster } = EARTH_TUNING;
  const controls = {
    sunDegrees: poster.sunDegrees as number,
    // Earth's own turn; it opens on California and starts turning from there.
    spinDegrees: 0,
    spinAutoRotate: true,
    // Degrees around the orbit from the March equinox; it opens on the December solstice.
    yearDegrees: poster.yearDegrees as number,
    // Reference lines and grids all start off; people switch on the ones they want.
    showAxis: false,
    // Every reference line has its own switch.
    lines: {
      arcticCircle: false,
      tropicOfCancer: false,
      equator: false,
      tropicOfCapricorn: false,
      antarcticCircle: false,
      primeMeridian: false,
      latitudeGrid: false,
      longitudeGrid: false,
    },
    gridStep: GRID_SPACINGS["10°"] as number,
  };
  // Earth's live turn; its slider only catches up when auto rotate stops.
  let spinDegrees: number = controls.spinDegrees;
  let dayMapReady = false;
  let nightMapReady = false;
  let gpu: Gpu | undefined;
  let canvasSurface: Surface | undefined;
  let scene: Scene | undefined;
  let targets: Targets | undefined;
  let orbit: ReturnType<typeof installOrbitInput> | undefined;
  let gui: GUI | undefined;
  let labels: ReturnType<typeof installGuideLabels> | undefined;
  let observer: ResizeObserver | undefined;
  let resizeFrame = 0;
  let pendingSize: readonly [number, number] | undefined;
  let lastDpr = typeof window === "undefined" ? 1 : window.devicePixelRatio;

  const applyResize = () => {
    resizeFrame = 0;
    const size = pendingSize;
    pendingSize = undefined;
    if (disposed || !size || !scene || !targets) return;
    try {
      resizeTargets(targets, size);
      setSizeBindings(scene, targets);
    } catch (error) {
      fail(error);
    }
  };
  const measure = () => {
    const { width, height } = canvas.getBoundingClientRect();
    if (disposed || width <= 0 || height <= 0) return;
    const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    pendingSize = [
      Math.max(1, Math.round(width * dpr)),
      Math.max(1, Math.round(height * dpr)),
    ];
    if (!resizeFrame) resizeFrame = requestAnimationFrame(applyResize);
  };
  const onWindowResize = () => {
    if (window.devicePixelRatio === lastDpr) return;
    lastDpr = window.devicePixelRatio;
    measure();
  };
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    if (resizeFrame) cancelAnimationFrame(resizeFrame);
    observer?.disconnect();
    if (typeof window !== "undefined")
      window.removeEventListener("resize", onWindowResize);
    orbit?.dispose();
    gui?.destroy();
    labels?.dispose();
    gpu?.dispose();
  };
  const fail = (error: unknown) => {
    dispose();
    throw error;
  };
  const initialize = async () => {
    const { init } = await import("vgpu");
    if (disposed) return;
    const nextGpu = await init();
    if (disposed) {
      nextGpu.dispose();
      return;
    }
    gpu = nextGpu;
    canvasSurface = surface(gpu, canvas, { dpr: [1, 2] });
    const maps = createMaps(gpu);
    scene = createScene(gpu);
    targets = createTargets(gpu, canvasSurface.size);
    setStaticBindings(scene, maps, targets);
    // The photo fetches and decodes run alongside the bake, not before it.
    const [earthDay, earthNight] = await Promise.all([
      loadEarthImage(gpu, EARTH_DAY_URL, "earth-day"),
      loadEarthImage(gpu, EARTH_NIGHT_URL, "earth-night"),
      bakeMaps(gpu, maps),
      prewarm(scene, targets, canvasSurface),
    ]);
    if (earthDay) {
      scene.earth.set({ dayMap: earthDay });
      dayMapReady = true;
    }
    if (earthNight) {
      scene.earth.set({ nightMap: earthNight });
      nightMapReady = true;
    }
    if (disposed) return;
    orbit = installOrbitInput(canvas, posterOrbit());
    gui = new GUI({
      title: "Controls",
      container: canvas.parentElement ?? undefined,
      width: 260,
    });
    Object.assign(gui.domElement.style, {
      position: "absolute",
      top: "16px",
      right: "16px",
      zIndex: "10",
    });

    // The Sun and Earth menus open by default; the rest start folded to keep the panel short.
    const sunFolder = gui.addFolder("Sun");
    // Moves the sun around the planet, sweeping day and night across the ground.
    sunFolder
      .add(controls, "sunDegrees", 0, 360, 0.5)
      .decimals(1)
      .name("Time of day");

    const earthFolder = gui.addFolder("Earth");
    const spinAutoController = earthFolder
      .add(controls, "spinAutoRotate")
      .name("Auto rotate")
      .onChange((enabled: boolean) => {
        if (!enabled) showSpinStop();
      });
    // Like the original example, the slider holds still while auto rotate runs.
    const spinController = earthFolder
      .add(controls, "spinDegrees", 0, 360, 0.5)
      .decimals(1)
      .name("Rotate")
      .onChange((value: number) => {
        spinDegrees = value;
        controls.spinAutoRotate = false;
        spinAutoController.updateDisplay();
      });
    // When auto rotate stops, the slider catches up once to where Earth stopped, so nothing jumps.
    function showSpinStop() {
      controls.spinDegrees = spinDegrees;
      spinController.updateDisplay();
    }
    // Moves Earth around its orbit; the axis keeps its 23.44° lean and direction in space.
    const yearController = earthFolder
      .add(controls, "yearDegrees", 0, 360, 1)
      .name(seasonLabel(controls.yearDegrees))
      .onChange((value: number) => {
        yearController.name(seasonLabel(value));
      });

    // Quick jumps around the orbit, one per northern-hemisphere season.
    const seasonsFolder = gui.addFolder("Seasons").close();
    const seasonButtons = Object.fromEntries(
      SEASONS.map((season) => [
        season.key,
        () => {
          controls.yearDegrees = season.yearDegrees;
          yearController.name(seasonLabel(season.yearDegrees));
          yearController.updateDisplay();
        },
      ])
    );
    for (const season of SEASONS) {
      seasonsFolder.add(seasonButtons, season.key).name(season.name);
    }

    const linesFolder = gui.addFolder("Reference lines").close();
    linesFolder.add(controls, "showAxis").name("Earth's axis");
    for (const line of [...LATITUDE_GUIDES, PRIME_MERIDIAN]) {
      linesFolder.add(controls.lines, line.key).name(line.name);
    }

    const gridFolder = gui.addFolder("Grid").close();
    for (const grid of GRID_LINES) {
      gridFolder.add(controls.lines, grid.key).name(grid.name);
    }
    gridFolder.add(controls, "gridStep", GRID_SPACINGS).name("Spacing");
    labels = installGuideLabels(canvas.parentElement);
    observer =
      typeof ResizeObserver === "undefined"
        ? undefined
        : new ResizeObserver(measure);
    observer?.observe(canvas);
    window.addEventListener("resize", onWindowResize);
    measure();
    const time = clock(gpu);
    frameLoop(gpu, (currentFrame) => {
      if (disposed || !canvasSurface || !scene || !targets || !orbit) return;
      try {
        const deltaTime = Math.min(0.05, time.deltaTime);
        if (controls.spinAutoRotate) {
          spinDegrees =
            (spinDegrees + deltaTime * EARTH_TUNING.spin.degreesPerSecond) % 360;
        }
        const view = setFrameUniforms(
          scene,
          canvasSurface,
          orbit.step(deltaTime),
          controls.sunDegrees,
          controls.yearDegrees,
          time.time,
          dayMapReady ? 1 : 0,
          nightMapReady ? 1 : 0,
          referenceLineMask(controls.lines),
          controls.gridStep,
          spinDegrees
        );
        labels?.update(controls.lines, view, canvas.getBoundingClientRect());
        render(currentFrame, scene, targets, canvasSurface, controls.showAxis);
      } catch (error) {
        fail(error);
      }
    });
  };
  const ready = initialize().catch((error: unknown) => {
    if (disposed) return;
    fail(error);
  });

  return { ready, dispose };
}

export function createMaps(gpu: Gpu) {
  return createResourceGraph((own) => {
    const size = EARTH_TUNING.maps.size;
    return {
      // sRGB preserves precision in dark oceans while alpha stays linear.
      surface: own(target(gpu, { size, format: PLANET_FORMAT })),
      clouds: own(target(gpu, { size, format: "r8unorm" })),
    };
  });
}

export function createScene(gpu: Gpu) {
  return createResourceGraph((own) => {
    const earthGeometry = own(geometry(gpu, sphere(EARTH_TUNING.planet)));
    const atmosphereGeometry = own(
      geometry(gpu, sphere(EARTH_TUNING.atmosphere))
    );
    return {
      earthGeometry,
      atmosphereGeometry,
      earth: draw(gpu, { shader: earthWgsl, geometry: earthGeometry }),
      // Four vertices built in the shader as a screen-space strip.
      axis: draw(gpu, {
        shader: axisWgsl,
        geometry: { topology: "triangle-strip", vertexCount: 4 },
      }),
      // Alpha blending turns the shell's fresnel into a rim glow.
      atmosphere: draw(gpu, {
        shader: atmosphereWgsl,
        geometry: atmosphereGeometry,
        blend: "alpha",
      }),
      sky: effect(gpu, skyWgsl),
      overlay: effect(gpu, overlayWgsl, { blend: "premultiplied" }),
      bright: effect(gpu, brightPassWgsl),
      // Each encoded blur needs its own uniform buffer.
      blur: [
        effect(gpu, blurWgsl),
        effect(gpu, blurWgsl),
        effect(gpu, blurWgsl),
        effect(gpu, blurWgsl),
      ] as const,
      composite: effect(gpu, compositeWgsl),
      mapSampler: sampler(gpu, {
        minFilter: "linear",
        magFilter: "linear",
        // Longitude wraps, latitude does not.
        addressModeU: "repeat",
        addressModeV: "clamp-to-edge",
      }),
      linearSampler: sampler(gpu, { minFilter: "linear", magFilter: "linear" }),
    };
  });
}

export function createTargets(gpu: Gpu, size: readonly [number, number]) {
  return createResourceGraph((own) => {
    const full = normalizeSize(size);
    const bloom = bloomSize(full);
    return {
      beauty: own(target(gpu, { size: full, format: HDR_FORMAT })),
      planet: own(
        target(gpu, {
          size: full,
          format: PLANET_FORMAT,
          msaa: true,
          depth: true,
        })
      ),
      bloomA: own(target(gpu, { size: bloom, format: HDR_FORMAT })),
      bloomB: own(target(gpu, { size: bloom, format: HDR_FORMAT })),
    };
  });
}

export function setStaticBindings(
  scene: Scene,
  maps: Maps,
  targets: Targets
): void {
  const { bloom } = EARTH_TUNING;
  scene.earth.set({
    surfaceMap: maps.surface,
    cloudMap: maps.clouds,
    mapSampler: scene.mapSampler,
    // Rendered from the procedural bake until the photo map loads.
    dayMap: maps.surface,
    nightMap: maps.surface,
  });
  scene.overlay.set({
    planetTexture: targets.planet,
    samp: scene.linearSampler,
  });
  scene.bright.set({ samp: scene.linearSampler });
  const directions = [
    [1, 0],
    [0, 1],
  ] as const;
  scene.blur.forEach((pass, index) => {
    pass.set({
      samp: scene.linearSampler,
      blur: {
        texelSize: (index % 2 === 0 ? targets.bloomA : targets.bloomB).texelSize,
        direction: directions[index % 2]!,
        radius: bloom.radii[Math.floor(index / 2)],
      },
    });
  });
  scene.composite.set({
    samp: scene.linearSampler,
    bloom: targets.bloomA,
  });
  setSizeBindings(scene, targets);
}

function setSizeBindings(scene: Scene, targets: Targets): void {
  scene.bright.set({ src: targets.beauty });
  const sources = [targets.bloomA, targets.bloomB] as const;
  scene.blur.forEach((pass, index) => {
    const src = sources[index % 2]!;
    pass.set({ src, blur: { texelSize: src.texelSize } });
  });
  scene.composite.set({ beauty: targets.beauty });
}

// The procedural maps are baked once in a single submit.
export async function bakeMaps(gpu: Gpu, maps: Maps): Promise<void> {
  const surfacePass = effect(gpu, bakeSurfaceWgsl);
  const cloudPass = effect(gpu, bakeCloudsWgsl);
  await Promise.all([
    surfacePass.compile(maps.surface),
    cloudPass.compile(maps.clouds),
  ]);
  frame(gpu, (currentFrame) => {
    currentFrame.pass({ target: maps.surface, clear: TRANSPARENT }, (pass) =>
      pass.draw(surfacePass)
    );
    currentFrame.pass({ target: maps.clouds, clear: TRANSPARENT }, (pass) =>
      pass.draw(cloudPass)
    );
  });
}

export async function prewarm(
  scene: Scene,
  targets: Targets,
  output: Output
): Promise<void> {
  await Promise.all([
    scene.sky.compile(targets.beauty),
    scene.earth.compile(targets.planet),
    scene.axis.compile(targets.planet),
    scene.atmosphere.compile(targets.planet),
    scene.overlay.compile(targets.beauty),
    scene.bright.compile(targets.bloomA),
    ...scene.blur.map((pass, index) =>
      pass.compile(index % 2 === 0 ? targets.bloomB : targets.bloomA)
    ),
    scene.composite.compile({ colors: [output.format] }),
  ]);
}

export function setFrameUniforms(
  scene: Scene,
  output: Output,
  orbit: OrbitState,
  sunDegrees: number,
  yearDegrees: number,
  time: number,
  dayMapMix = 0,
  nightMapMix = 0,
  lines = 0,
  gridStep: number = GRID_SPACINGS["10°"],
  spinDegrees = 0
) {
  const { camera, atmosphere } = EARTH_TUNING;
  const size = output.size;
  const aspect = size[0] / Math.max(1, size[1]);
  const position = orbitPosition(orbit);
  // The sun circles Earth's tilted axis; the axis direction comes from the time of year.
  const light = sunDirection(sunDegrees, yearDegrees);
  const model = earthModelMatrix(yearDegrees, spinDegrees);
  const view = cameraMatrices({
    fov: camera.fov,
    aspect,
    near: camera.near,
    far: camera.far,
    position,
    target: [0, 0, 0],
  });
  const basis = cameraBasis(position, [0, 0, 0], camera.fov);

  scene.earth.set({
    earth: {
      viewProjection: view.viewProjection,
      cameraPosition: position,
      time,
      lightDirection: light,
      dayMapMix,
      nightMapMix,
      lines,
      gridStep,
      model,
    },
  });
  scene.axis.set({
    axis: {
      viewProjection: view.viewProjection,
      model,
      color: AXIS_COLOR,
      viewport: [size[0], size[1]],
      ...AXIS_LINE,
    },
  });
  scene.atmosphere.set({
    atmosphere: {
      viewProjection: view.viewProjection,
      cameraPosition: position,
      strength: atmosphere.strength,
      lightDirection: light,
      _pad: 0,
    },
  });
  scene.sky.set({
    sky: {
      right: basis.right,
      tanHalfFov: basis.tanHalfFov,
      up: basis.up,
      aspect,
      forward: basis.forward,
      lightDirection: light,
    },
  });
  return { viewProjection: view.viewProjection, position, model };
}

export function render(
  currentFrame: Frame,
  scene: Scene,
  targets: Targets,
  output: Output,
  showAxis = false
): void {
  // Sky first, then the planet into its own MSAA target, then lay it over the sky.
  currentFrame.pass({ target: targets.beauty, clear: OPAQUE_BLACK }, (pass) =>
    pass.draw(scene.sky)
  );
  currentFrame.pass({ target: targets.planet, clear: TRANSPARENT }, (pass) => {
    pass.draw(scene.earth);
    if (showAxis) pass.draw(scene.axis);
    pass.draw(scene.atmosphere);
  });
  currentFrame.pass({ target: targets.beauty, clear: false }, (pass) =>
    pass.draw(scene.overlay)
  );

  currentFrame.pass({ target: targets.bloomA, clear: OPAQUE_BLACK }, (pass) =>
    pass.draw(scene.bright)
  );
  const bloomTargets = [targets.bloomB, targets.bloomA] as const;
  scene.blur.forEach((blurPass, index) => {
    currentFrame.pass(
      { target: bloomTargets[index % 2]!, clear: OPAQUE_BLACK },
      (pass) => {
        pass.draw(blurPass);
      }
    );
  });

  currentFrame.pass({ target: output, clear: OPAQUE_BLACK }, (pass) =>
    pass.draw(scene.composite)
  );
}

function resizeTargets(
  targets: Targets,
  size: readonly [number, number]
): void {
  const full = normalizeSize(size);
  const bloom = bloomSize(full);
  targets.beauty.resize(full);
  targets.planet.resize(full);
  targets.bloomA.resize(bloom);
  targets.bloomB.resize(bloom);
}

export function destroyScene(scene: Scene): void {
  destroyResources([scene.earthGeometry, scene.atmosphereGeometry]);
}

export function destroyTargets(targets: Targets): void {
  destroyResources([
    targets.beauty,
    targets.planet,
    targets.bloomA,
    targets.bloomB,
  ]);
}

export function destroyMaps(maps: Maps): void {
  destroyResources([maps.surface, maps.clouds]);
}

function createResourceGraph<T>(
  build: (own: <R extends object>(resource: R) => R) => T
): T {
  const resources: object[] = [];
  try {
    return build((resource) => {
      resources.push(resource);
      return resource;
    });
  } catch (error) {
    try {
      destroyResources(resources);
    } catch {
      // Preserve the construction failure after attempting every rollback.
    }
    throw error;
  }
}

function destroyResources(resources: readonly object[]): void {
  let firstError: unknown;
  let failed = false;
  for (let i = resources.length - 1; i >= 0; i--) {
    try {
      (resources[i] as { destroy?: () => void }).destroy?.();
    } catch (error) {
      if (!failed) firstError = error;
      failed = true;
    }
  }
  if (failed) throw firstError;
}

/** Text labels for the reference lines, pinned where each line passes nearest the camera. */
function installGuideLabels(container: HTMLElement | null) {
  if (!container || typeof document === "undefined") return undefined;
  const layer = document.createElement("div");
  Object.assign(layer.style, {
    position: "absolute",
    inset: "0",
    overflow: "hidden",
    pointerEvents: "none",
  });
  const makeLabel = (text: string) => {
    const label = document.createElement("div");
    label.textContent = text;
    Object.assign(label.style, {
      position: "absolute",
      left: "0",
      top: "0",
      whiteSpace: "nowrap",
      font: "600 11px/1 system-ui, sans-serif",
      letterSpacing: "0.12em",
      textTransform: "uppercase",
      color: "rgba(240, 228, 190, 0.92)",
      // A tight dark halo keeps the text readable against the planet.
      textShadow: "0 0 2px rgba(0, 0, 0, 0.95), 0 0 2px rgba(0, 0, 0, 0.95), 0 1px 3px rgba(0, 0, 0, 0.9)",
    });
    layer.append(label);
    return label;
  };
  const latitudes = LATITUDE_GUIDES.map((guide) => ({ guide, label: makeLabel(guide.name) }));
  const meridian = makeLabel(PRIME_MERIDIAN.name);
  const place = (label: HTMLElement, anchor: GuideAnchor) => {
    // Sit the text just under its line, turned to follow it.
    label.style.transform = `translate(${anchor.x}px, ${anchor.y}px) rotate(${anchor.angle}rad) translate(-50%, 25%)`;
    label.style.opacity = String(anchor.opacity);
  };
  container.append(layer);
  return {
    update(
      visible: Readonly<Record<ReferenceLineKey, boolean>>,
      view: ReturnType<typeof setFrameUniforms>,
      rect: { width: number; height: number }
    ) {
      const size = [rect.width, rect.height] as const;
      for (const { guide, label } of latitudes) {
        label.style.display = visible[guide.key] ? "" : "none";
        if (visible[guide.key]) place(label, guideAnchor(guide.degrees, view.model, view.viewProjection, view.position, size));
      }
      meridian.style.display = visible.primeMeridian ? "" : "none";
      if (visible.primeMeridian) place(meridian, meridianAnchor(view.model, view.viewProjection, view.position, size));
    },
    dispose() {
      layer.remove();
    },
  };
}

function installOrbitInput(canvas: HTMLCanvasElement, initial: OrbitState) {
  let { yaw, pitch, radius } = initial;
  let targetYaw = yaw;
  let targetPitch = pitch;
  let targetRadius = radius;
  let activePointer: number | undefined;
  let lastX = 0;
  let lastY = 0;
  const previousTouchAction = canvas.style.touchAction;
  canvas.style.touchAction = "none";

  const down = (event: PointerEvent) => {
    if (!event.isPrimary || activePointer !== undefined) return;
    activePointer = event.pointerId;
    lastX = event.clientX;
    lastY = event.clientY;
    canvas.setPointerCapture?.(event.pointerId);
  };
  const move = (event: PointerEvent) => {
    if (!event.isPrimary || event.pointerId !== activePointer) return;
    const rect = canvas.getBoundingClientRect();
    targetYaw -=
      ((event.clientX - lastX) / Math.max(1, rect.width)) * Math.PI * 2;
    targetPitch +=
      ((event.clientY - lastY) / Math.max(1, rect.height)) * Math.PI;
    targetPitch = Math.max(-1.45, Math.min(1.45, targetPitch));
    lastX = event.clientX;
    lastY = event.clientY;
  };
  const up = (event: PointerEvent) => {
    if (event.pointerId !== activePointer) return;
    if (canvas.hasPointerCapture?.(event.pointerId)) {
      canvas.releasePointerCapture(event.pointerId);
    }
    activePointer = undefined;
  };
  const wheel = (event: WheelEvent) => {
    event.preventDefault();
    const { minRadius, maxRadius } = EARTH_TUNING.camera;
    targetRadius = Math.max(
      minRadius,
      Math.min(maxRadius, targetRadius * Math.exp(event.deltaY * 0.0012))
    );
  };
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);
  canvas.addEventListener("wheel", wheel, { passive: false });

  return {
    step(deltaTime: number): OrbitState {
      const blend = 1 - Math.exp(-deltaTime * 9);
      yaw += (targetYaw - yaw) * blend;
      pitch += (targetPitch - pitch) * blend;
      radius += (targetRadius - radius) * blend;
      return { yaw, pitch, radius };
    },
    dispose() {
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
      canvas.removeEventListener("wheel", wheel);
      if (
        activePointer !== undefined &&
        canvas.hasPointerCapture?.(activePointer)
      ) {
        canvas.releasePointerCapture(activePointer);
      }
      canvas.style.touchAction = previousTouchAction;
    },
  };
}
