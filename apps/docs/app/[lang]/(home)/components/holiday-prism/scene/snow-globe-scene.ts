import {
  bundle,
  draw,
  effect,
  frame,
  geometry,
  init,
  sampler,
  surface as createSurface,
  target,
  timer as createTimer,
} from 'vgpu';
import {
  createCameraState,
  projectToUv,
  updateCamera,
  type CameraSource,
  type Vec3,
} from './camera';
import bloomBlurShader from './bloom-blur.wgsl';
import bloomThresholdShader from './bloom-threshold.wgsl';
import glassShader from './glass.wgsl';
import { growNeedles, NEEDLE_STRIDE, type NeedleSource } from './needles';
import sceneManifest from './scene-manifest.json';
import sceneShader from './scene.wgsl';
import smokeShader from './smoke.wgsl';
import snowfallShader from './snowfall.wgsl';
import { heroRevealProgress } from '../../prism-background/pipelines/shared/presentation/index';
import { createPrismStage, type PrismBackdrop } from '../prism-stage';

/**
 * The snow globe as a plain scene: no React, no Next.js. Create it with a
 * canvas, feed it inputs, dispose it. Geometry comes from the runtime export of
 * `scripts/snow-globe/build-scene.py`.
 */

export type SnowGlobeTheme = 'light' | 'dark';

export interface SnowGlobeOptions {
  /**
   * URLs of the files written alongside `scene-manifest.json`: the mesh, and the
   * baked light of each theme.
   */
  readonly assets: Readonly<Record<SceneFile, string>>;
  readonly theme: SnowGlobeTheme;
  /**
   * Freezes time at this many seconds and disables easing, so captures of two
   * revisions compare like for like.
   */
  readonly fixedTime?: number;
  /**
   * Abandons a start that is still loading. Without it, a start that finishes
   * after its replacement would dispose the canvas the replacement is using.
   */
  readonly signal?: AbortSignal;
  readonly rendition?: SnowGlobeRendition;
  /** Start as a single still frame, for visitors who prefer reduced motion. */
  readonly still?: boolean;
  /**
   * Measurement only. Receives GPU time per pass, in milliseconds, for every
   * frame. Needs the `timestamp-query` device feature; without it the callback
   * is never called.
   */
  readonly onGpuTimings?: (spans: Readonly<Record<string, number>>) => void;
  /** Measurement only. Leaves these draws out, to isolate what each one costs. */
  readonly skip?: ReadonlySet<SnowGlobePart>;
}

export type SceneFile = 'mesh' | 'day' | 'night';

export type SnowGlobePart = 'mesh' | 'smoke' | 'snow';

export interface SnowGlobe {
  setTheme(theme: SnowGlobeTheme): void;
  /** Pointer position across the canvas, each axis in -1..1. */
  setPointer(x: number, y: number): void;
  setRendition(rendition: SnowGlobeRendition): void;
  /** What the prism sits on: the hero's wall, plain white, or snow. */
  setBackdrop(backdrop: PrismBackdrop): void;
  /**
   * Where the glass sits on the canvas: left, top, width and height, each as a
   * fraction of the canvas. With `framed`, the prism is fitted to it; without,
   * the prism takes the hero's default centered framing and the slot only
   * sets how large the winter picture is drawn.
   */
  setSlot(
    x: number,
    y: number,
    width: number,
    height: number,
    framed: boolean,
  ): void;
  /**
   * Shows one still frame and stops the frame loop, or returns to motion. A
   * still globe redraws only when its size or theme changes.
   */
  setStill(still: boolean): void;
  /**
   * Stirs the snow, as shaking a snow globe does. `x` and `z` are the unit
   * direction the snow is thrown in (world right and up), `strength` is 0 to 1.
   */
  shake(x: number, z: number, strength: number): void;
  pause(): void;
  resume(): void;
  dispose(): void;
  /**
   * Measurement only. Renders frames back to back, without waiting for the
   * display, and resolves to the average milliseconds per frame. Running the
   * GPU flat out keeps it out of its low-power states, so runs are comparable.
   */
  benchmark(frames: number): Promise<number>;
  /** Settles if the GPU device is lost without `dispose`. */
  readonly lost: Promise<unknown>;
}

interface SceneManifest extends NeedleSource {
  readonly vertexStride: number;
  readonly indexCount: number;
  readonly vertexCount: number;
  /**
   * Each downloaded file: its size once unzipped, and the sizes of the encoded
   * parts inside it.
   */
  readonly files: Readonly<
    Record<
      SceneFile,
      { readonly byteLength: number; readonly parts: readonly number[] }
    >
  >;
  readonly positionMin: Vec3;
  readonly positionSize: Vec3;
  /** Packed positions count from 0 to this across the bounding box, per axis. */
  readonly positionSteps: Vec3;
  /** How baked light is quantized: brightness levels, then the size of a color step and the color the steps count from, each for day then night. */
  readonly light: {
    readonly lumaLevels: number;
    readonly chromaStep: readonly [number, number];
    readonly chromaCenter: readonly [
      readonly [number, number],
      readonly [number, number],
    ];
  };
  readonly camera: CameraSource;
  readonly sunDirection: Vec3;
  readonly glass: {
    readonly halfWidth: number;
    readonly height: number;
    readonly halfDepth: number;
    readonly cornerRadius: number;
  };
  readonly lights: {
    readonly window: Vec3;
    readonly chimney: Vec3;
  };
}

/**
 * How the scene is colored. `greyscale` is black and white throughout.
 * `gold` is black and white with gold ornaments and lights, warm windows
 * and dark timber. `geist` is the same with accents in Geist's own shades.
 */
export type SnowGlobeRendition = 'color' | 'greyscale' | 'gold' | 'geist';

/**
 * For each rendition: how much color is removed, how much of it accents keep,
 * and which palette the scene shader recolors surfaces with.
 */
const TONES: Record<SnowGlobeRendition, readonly [number, number, number]> = {
  color: [0, 0, 0],
  greyscale: [1, 0, 0],
  gold: [1, 1, 1],
  geist: [1, 1, 2],
};

const PARAMS = {
  dpr: [1, 2] as const,
  snowflakes: 900,
  /** More flakes that only take to the air while the globe is shaken. */
  stirredSnowflakes: 500,
  /** The moment shown as a still frame. */
  stillTime: 6,
  /** Seconds for stirred snow to lose about two thirds of its energy. */
  stirSettle: 5,
  /** How quickly a shake takes hold, per second. Lower is a softer start. */
  stirRise: 2.5,
  /** Radians per second the swirl turns when fully stirred. */
  stirSpeed: 2,
  /** The snow lags the glass like a damped spring: kick, stiffness, damping, limit in world units. */
  slosh: [0.7, 20, 5, 0.12] as const,
  /**
   * Shaking the browser window shakes the globe. Only a deliberate shake
   * counts: the window has to move faster than `speed` (pixels per second),
   * turn back on itself within `turn` seconds, and do that `turns` times in a
   * row. Each turn after that adds `strength` to the stir.
   */
  windowShake: { speed: 1000, turn: 0.4, turns: 2, strength: 0.3 },
  /** How much closer the prism crops the winter picture than the globe did. */
  pictureZoom: 1.12,
  smokePuffs: 56,
  /** Largest depth-of-field blur radius, as a fraction of the canvas height. */
  focusBlur: 0.011,
  /** Bloom: brightness above which light spills, and how much is added back. Day, then night. */
  bloomThreshold: [4.2, 2.4] as const,
  bloomStrength: [0.12, 0.3] as const,
  /** Bloom is computed at this fraction of the canvas resolution. */
  bloomScale: 0.25,
  /** Tap spacing of the two blur rounds, in bloom texels. */
  bloomSpread: [1, 2.6] as const,
  /** Stop-motion frame rate for smoke, window flicker and bulb twinkle. */
  stepRate: 12,
  /** Eye travel in world units at the edge of the canvas. */
  parallax: [0.34, 0.16] as const,
  pointerEase: 4,
  /**
   * View speeds, in pointer widths per second, between which the snow's
   * glitter fades from full to none.
   */
  glitterSpeed: [0.2, 0.9] as const,
  themeEase: 2.2,
  /** Half width, height, half depth and floor of the snowfall volume, in world units. */
  snowVolume: [1.5, 1.9, 1.1, 0.12] as const,
};

/** Centers of the circles that round the triangle's corners, on the front face. */
function cornerCenters(glass: SceneManifest['glass']): Vec3[] {
  const corners: [number, number][] = [
    [-glass.halfWidth, 0],
    [glass.halfWidth, 0],
    [0, glass.height],
  ];
  return corners.map((corner, index) => {
    const previous = corners[(index + 2) % 3];
    const next = corners[(index + 1) % 3];
    const toPrevious = unit([previous[0] - corner[0], previous[1] - corner[1]]);
    const toNext = unit([next[0] - corner[0], next[1] - corner[1]]);
    const bisector = unit([
      toPrevious[0] + toNext[0],
      toPrevious[1] + toNext[1],
    ]);
    const halfAngle =
      Math.acos(toPrevious[0] * toNext[0] + toPrevious[1] * toNext[1]) / 2;
    const reach = glass.cornerRadius / Math.sin(halfAngle);
    return [
      corner[0] + bisector[0] * reach,
      -glass.halfDepth,
      corner[1] + bisector[1] * reach,
    ] as const;
  });
}

function unit(v: [number, number]): [number, number] {
  const length = Math.hypot(v[0], v[1]) || 1;
  return [v[0] / length, v[1] / length];
}

/**
 * Where each byte of a downloaded column goes in the record it belongs to.
 * Keep in sync with scripts/snow-globe/pack-mesh.mjs, which splits them.
 */
const MESH_COLUMNS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const SPRAY_COLUMNS = Array.from({ length: 24 }, (_, index) => index);
const LIGHT_COLUMNS = {
  // Day light has no fourth channel; night's is the firelight.
  day: { vertex: [12, 13, 14, 15], spray: [24, 25, 26, 27, 32, 33, 34, 35] },
  night: { vertex: [16, 17, 18, 19], spray: [28, 29, 30, 31, 36, 37, 38, 39] },
} as const;

/** Copies a decoded column into its place in every record. */
function weave(
  column: Uint8Array,
  records: Uint8Array,
  stride: number,
  offsets: readonly number[],
): void {
  const width = offsets.length;
  const count = column.length / width;
  for (let index = 0; index < count; index++) {
    for (let byte = 0; byte < width; byte++) {
      records[index * stride + offsets[byte]] = column[index * width + byte];
    }
  }
}

/** Downloads one scene file, unzips it, and returns its encoded parts. */
async function loadFile(
  assets: Readonly<Record<SceneFile, string>>,
  file: SceneFile,
  manifest: SceneManifest,
  signal: AbortSignal | undefined,
  priority: RequestPriority = 'auto',
): Promise<Uint8Array[]> {
  const response = await fetch(assets[file], { signal, priority });
  if (!response.ok) {
    throw new Error(
      `Snow globe ${file} file failed to load (${response.status})`,
    );
  }
  // pack-mesh.mjs gzips the files itself, so the download is small whether or
  // not the server compresses binary files.
  const packed = await new Response(
    response.body?.pipeThrough(new DecompressionStream('gzip')),
  ).arrayBuffer();
  const { byteLength, parts } = manifest.files[file];
  if (packed.byteLength !== byteLength) {
    // Most often an unresolved Git LFS pointer or an HTML page served in its place.
    throw new Error(
      `Snow globe ${file} file is ${packed.byteLength} bytes, expected ${byteLength} (${response.headers.get('content-type') ?? 'unknown type'})`,
    );
  }
  let offset = 0;
  return parts.map((length) => {
    const part = new Uint8Array(packed, offset, length);
    offset += length;
    return part;
  });
}

export async function createSnowGlobe(
  canvas: HTMLCanvasElement,
  options: SnowGlobeOptions,
): Promise<SnowGlobe | null> {
  if (!navigator.gpu) return null;

  const manifest = sceneManifest as unknown as SceneManifest;
  // Only the theme on screen is needed for the first frame. The other theme's
  // light is fetched once the globe is running.
  const firstLight: SceneFile = options.theme === 'dark' ? 'night' : 'day';
  const [meshParts, lightParts, { MeshoptDecoder }] = await Promise.all([
    loadFile(options.assets, 'mesh', manifest, options.signal),
    loadFile(options.assets, firstLight, manifest, options.signal),
    import('three/examples/jsm/libs/meshopt_decoder.module.js'),
  ]);
  await MeshoptDecoder.ready;
  const decode = (
    source: Uint8Array,
    count: number,
    stride: number,
  ): Uint8Array => {
    const out = new Uint8Array(count * stride);
    MeshoptDecoder.decodeVertexBuffer(out, count, stride, source);
    return out;
  };

  // The GPU reads one interleaved record per vertex and the needles grow from
  // one record per spray, so the files' columns are woven back together here.
  const vertexData = new Uint8Array(
    manifest.vertexCount * manifest.vertexStride,
  );
  const sprayData = new Uint8Array(manifest.sprayCount * manifest.sprayStride);
  weave(
    decode(meshParts[0], manifest.vertexCount, MESH_COLUMNS.length),
    vertexData,
    manifest.vertexStride,
    MESH_COLUMNS,
  );
  weave(
    decode(meshParts[2], manifest.sprayCount, SPRAY_COLUMNS.length),
    sprayData,
    manifest.sprayStride,
    SPRAY_COLUMNS,
  );
  const indexData = new Uint32Array(manifest.indexCount);
  MeshoptDecoder.decodeIndexBuffer(
    new Uint8Array(indexData.buffer),
    manifest.indexCount,
    4,
    meshParts[1],
  );
  const addLight = (
    file: 'day' | 'night',
    parts: readonly Uint8Array[],
  ): void => {
    const columns = LIGHT_COLUMNS[file];
    weave(
      decode(parts[0], manifest.vertexCount, columns.vertex.length),
      vertexData,
      manifest.vertexStride,
      columns.vertex,
    );
    weave(
      decode(parts[1], manifest.sprayCount, columns.spray.length),
      sprayData,
      manifest.sprayStride,
      columns.spray,
    );
  };
  addLight(firstLight, lightParts);

  const adapter = options.onGpuTimings
    ? await navigator.gpu.requestAdapter()
    : null;
  const canTime = adapter?.features.has('timestamp-query') === true;
  const gpu = await init({
    label: 'snow-globe',
    requiredFeatures: canTime ? ['timestamp-query'] : [],
  });
  try {
    if (options.signal?.aborted) {
      gpu.dispose();
      return null;
    }
    const surface = createSurface(gpu, canvas, {
      autoResize: true,
      dpr: PARAMS.dpr,
      label: 'snow-globe',
    });
    const slot: [number, number, number, number] = [0, 0, 1, 1];
    // The globe's own size in pixels. The scene, its bloom and the glass are
    // drawn at this size, so only the slot pays for them, not the whole hero.
    const globeSize: [number, number] = [surface.size[0], surface.size[1]];
    const sceneTarget = target(gpu, {
      size: [globeSize[0], globeSize[1]],
      // Color, plus a sharpness channel the glass pass reads for depth of field.
      colors: [{ format: 'rgba16float' }, { format: 'r8unorm' }],
      depth: true,
      msaa: true,
      label: 'snow-globe-scene',
    });

    // Built again when the second theme's light arrives, since both draws read
    // their light from the buffers they were created with.
    const buildDraws = (): {
      scene: ReturnType<typeof draw>;
      needle: ReturnType<typeof draw>;
    } => {
      const grown = growNeedles(sprayData, manifest);
      const mesh = geometry(gpu, {
        buffers: [
          {
            // Locations are explicit: shader minification renames vertex inputs.
            attributes: {
              packedPosition: { format: 'unorm16x4', offset: 0, location: 0 },
              packedNormal: { format: 'snorm8x2', offset: 6, location: 1 },
              color: { format: 'unorm8x4', offset: 8, location: 2 },
              lightDay: { format: 'unorm8x4', offset: 12, location: 3 },
              lightNight: { format: 'unorm8x4', offset: 16, location: 4 },
            },
            data: vertexData,
            stride: manifest.vertexStride,
          },
        ],
        indices: indexData,
        label: 'snow-globe-mesh',
      });

      const scene = draw(gpu, {
        shader: sceneShader,
        entry: { vertex: 'vs_main' },
        geometry: mesh,
        cull: 'none',
        label: 'snow-globe-scene',
      });
      // Tree needles are not in the download: they are grown from the trees'
      // sprays, and each is one instance of a single triangle.
      const needle = draw(gpu, {
        shader: sceneShader,
        entry: { vertex: 'vs_needle' },
        geometry: geometry(gpu, {
          buffers: [
            {
              attributes: {
                packedBase: { format: 'unorm16x4', offset: 0, location: 0 },
                packedTip: { format: 'unorm16x4', offset: 8, location: 1 },
                color: { format: 'unorm8x4', offset: 16, location: 2 },
                lightDay: { format: 'unorm8x4', offset: 20, location: 3 },
                lightNight: { format: 'unorm8x4', offset: 24, location: 4 },
              },
              data: grown.data,
              stride: NEEDLE_STRIDE,
              stepMode: 'instance',
            },
          ],
          vertexCount: 3,
          instanceCount: grown.count,
          label: 'snow-globe-needles',
        }),
        cull: 'none',
        label: 'snow-globe-needles',
      });
      return { scene, needle };
    };
    let { scene: sceneDraw, needle: needleDraw } = buildDraws();

    const snowDraw = draw(gpu, {
      shader: snowfallShader,
      vertices: 6,
      instances: PARAMS.snowflakes + PARAMS.stirredSnowflakes,
      blend: 'premultiplied',
      depth: { write: false },
      label: 'snow-globe-snowfall',
    });
    const smokeDraw = draw(gpu, {
      shader: smokeShader,
      vertices: 6,
      instances: PARAMS.smokePuffs,
      blend: 'premultiplied',
      depth: { write: false },
      label: 'snow-globe-smoke',
    });
    const linear = sampler(gpu, { minFilter: 'linear', magFilter: 'linear' });
    // Bloom ping-pongs between two quarter-resolution targets: threshold into
    // `glowA`, then two rounds of horizontal (A to B) and vertical (B to A) blur.
    const bloomSize = (): [number, number] => [
      Math.max(1, Math.round(globeSize[0] * PARAMS.bloomScale)),
      Math.max(1, Math.round(globeSize[1] * PARAMS.bloomScale)),
    ];
    const glowA = target(gpu, {
      size: bloomSize(),
      format: 'rgba16float',
      label: 'snow-globe-glow-a',
    });
    const glowB = target(gpu, {
      size: bloomSize(),
      format: 'rgba16float',
      label: 'snow-globe-glow-b',
    });
    const bloomThreshold = effect(gpu, bloomThresholdShader, {
      set: { source: sceneTarget, sourceSampler: linear },
      label: 'snow-globe-bloom-threshold',
    });
    const bloomBlurs = PARAMS.bloomSpread.flatMap((spread) => [
      {
        spread,
        axis: 0,
        output: glowB,
        pass: effect(gpu, bloomBlurShader, {
          set: { source: glowA, sourceSampler: linear },
          label: 'snow-globe-bloom-blur-x',
        }),
      },
      {
        spread,
        axis: 1,
        output: glowA,
        pass: effect(gpu, bloomBlurShader, {
          set: { source: glowB, sourceSampler: linear },
          label: 'snow-globe-bloom-blur-y',
        }),
      },
    ]);
    const glass = effect(gpu, glassShader, {
      set: {
        scene: sceneTarget,
        focus: sceneTarget.colors[1],
        glow: glowA,
        sceneSampler: linear,
      },
      label: 'snow-globe-glass',
    });
    // The finished winter picture. The stage shows it inside the real prism.
    const globeTarget = target(gpu, {
      size: [globeSize[0], globeSize[1]],
      format: 'rgba8unorm',
      label: 'snow-globe-picture',
    });
    const stage = createPrismStage(gpu, surface, globeTarget);

    const camera = createCameraState();
    const centers = cornerCenters(manifest.glass);
    const sunDirection = manifest.sunDirection;
    // Positions are read as fractions of 65535 but count only to positionSteps.
    const positionSize = manifest.positionSize.map(
      (size, axis) => (size * 65535) / manifest.positionSteps[axis],
    );
    const lightScale = [
      255 / manifest.light.lumaLevels,
      ...manifest.light.chromaStep,
    ];
    const chromaCenter = manifest.light.chromaCenter
      .flat()
      .map((value) => value / 255);
    const fixed = options.fixedTime !== undefined;
    const gpuTimer = canTime ? createTimer(gpu) : null;
    if (gpuTimer && options.onGpuTimings) {
      gpuTimer.onResults(options.onGpuTimings);
    }
    const skip = options.skip ?? new Set<SnowGlobePart>();

    let nightTarget = options.theme === 'dark' ? 1 : 0;
    let night = nightTarget;
    const pointerTarget: [number, number] = [0, 0];
    const pointer: [number, number] = [0, 0];
    // Starts at the moment the poster shows, so the poster hands over to the
    // live scene without a jump.
    let time = options.fixedTime ?? PARAMS.stillTime;
    let tone = TONES[options.rendition ?? 'color'];
    let still = options.still === true && !fixed;
    let visible = true;
    // Stirred snow. `energy` is what shakes have put in; `shown` follows it
    // without snapping.
    let energy = 0;
    let shown = 0;
    let swirl = 0;
    let sloshX = 0;
    let sloshZ = 0;
    let sloshSpeedX = 0;
    let sloshSpeedZ = 0;
    // The window's last position and speed on screen, to notice it being shaken.
    let screenKnown = false;
    let screenX = 0;
    let screenY = 0;
    // The direction of the window's last fast stroke, when it happened, and how
    // many times in a row it has turned back on itself.
    let strokeX = 0;
    let strokeY = 0;
    let strokeAt = -1;
    let turns = 0;
    // Set by the window's resize event, so the frame loop has nothing to read.
    let windowResized = false;
    const onWindowResize = (): void => {
      windowResized = true;
    };
    window.addEventListener('resize', onWindowResize);
    const shake = (x: number, z: number, strength: number): void => {
      if (still || fixed) return;
      const amount = Math.max(0, Math.min(1, strength));
      energy = Math.min(1, energy + amount);
      sloshSpeedX += x * amount * PARAMS.slosh[0];
      sloshSpeedZ += z * amount * PARAMS.slosh[0];
    };
    let last = 0;
    let raf = 0;
    let running = false;
    let disposed = false;

    // Everything the frame hands to the GPU is made once here and written into
    // each frame, so the loop itself allocates nothing.
    const eyeOffset: [number, number] = [0, 0];
    const cameraUniform = {
      viewProjection: camera.viewProjection,
      position: camera.position,
      time: 0,
    };
    const lighting = {
      sunDirection,
      night: 0,
      windowLight: manifest.lights.window,
      stepTime: 0,
      eyeOffset,
      eyeDepth: manifest.camera.location[1],
      glassDepth: -manifest.glass.halfDepth,
      positionMin: manifest.positionMin,
      positionSize,
      needleWidthRange: manifest.needleWidthRange,
      lightScale,
      chromaCenter,
      palette: 0,
      glitter: 1,
    };
    const sceneUniforms = { camera: cameraUniform, lighting };
    const smoke = {
      right: camera.right,
      night: 0,
      up: camera.up,
      origin: manifest.lights.chimney,
    };
    const smokeUniforms = { camera: cameraUniform, smoke };
    const stir: [number, number, number, number] = [0, 0, 0, 0];
    const snowfall = {
      right: camera.right,
      night: 0,
      up: camera.up,
      calmFlakes: PARAMS.snowflakes,
      bounds: PARAMS.snowVolume,
      stir,
    };
    const snowUniforms = { camera: cameraUniform, snowfall };
    const corners: [number, number][] = [
      [0, 0],
      [0, 0],
      [0, 0],
    ];
    const resolution: [number, number] = [0, 0];
    const glassTone: [number, number] = [0, 0];
    const glassUniform = {
      cornerA: corners[0],
      cornerB: corners[1],
      cornerC: corners[2],
      resolution,
      radius: 0,
      night: 0,
      time: 0,
      blur: PARAMS.focusBlur,
      tone: glassTone,
      bloom: 0,
    };
    const glassUniforms = { glass: glassUniform };
    const bloomTexel: [number, number] = [0, 0];
    const bloomUniform = { texel: bloomTexel, threshold: 0 };
    const bloomUniforms = { bloom: bloomUniform };

    type Span = ReturnType<NonNullable<typeof gpuTimer>['span']> | undefined;
    const noSpan = undefined as Span;
    const scenePass = {
      target: sceneTarget,
      clear: [0, 0, 0, 0] as [number, number, number, number],
      timer: noSpan,
    };
    const thresholdPass = { target: glowA, timer: noSpan };
    const blurPasses = bloomBlurs.map((blur, index) => ({
      pass: blur.pass,
      name: `bloom-blur-${index}`,
      descriptor: { target: blur.output, timer: noSpan },
    }));
    // The glass triangle's sharp corners, and where they fall in the picture.
    const outline: Vec3[] = [
      [-manifest.glass.halfWidth, -manifest.glass.halfDepth, 0],
      [manifest.glass.halfWidth, -manifest.glass.halfDepth, 0],
      [0, -manifest.glass.halfDepth, manifest.glass.height],
    ];
    const pictureCorners: [
      [number, number],
      [number, number],
      [number, number],
    ] = [
      [0, 0],
      [0, 0],
      [0, 0],
    ];
    // The backdrop follows the page's theme at once; only the scene eases.
    let wantedDark = options.theme === 'dark';
    let orbitX = 0;
    let orbitY = 0;
    const glassPass = {
      target: globeTarget,
      clear: [0, 0, 0, 0] as [number, number, number, number],
      timer: noSpan,
    };
    // The scene pass issues the same four draws every frame, so they are
    // recorded once and replayed. A recording holds the target it was made for
    // and the draws it was made from: it is dropped when either is replaced.
    let sceneBundle: ReturnType<typeof bundle> | undefined;
    const drawScene = (pass: {
      draw(item: typeof snowDraw | typeof sceneDraw): void;
      bundles(recorded: NonNullable<typeof sceneBundle>): void;
    }): void => {
      if (skip.size === 0) {
        sceneBundle ??= bundle(
          gpu,
          { target: sceneTarget, label: 'snow-globe-scene-bundle' },
          (recorded) => {
            recorded.draw(sceneDraw);
            recorded.draw(needleDraw);
            recorded.draw(smokeDraw);
            recorded.draw(snowDraw);
          },
        );
        pass.bundles(sceneBundle);
        return;
      }
      if (!skip.has('mesh')) {
        pass.draw(sceneDraw);
        pass.draw(needleDraw);
      }
      if (!skip.has('smoke')) pass.draw(smokeDraw);
      if (!skip.has('snow')) pass.draw(snowDraw);
    };

    // The size the size-dependent uniforms were last written for.
    let uniformsWidth = 0;
    let uniformsHeight = 0;
    const drawFrame = (
      current: Parameters<NonNullable<Parameters<typeof frame>[1]>>[0],
    ): void => {
      const canvasWidth = surface.size[0];
      const canvasHeight = surface.size[1];
      const width = Math.max(1, Math.round(slot[2] * canvasWidth));
      const height = Math.max(1, Math.round(slot[3] * canvasHeight));
      if (width !== globeSize[0] || height !== globeSize[1]) {
        globeSize[0] = width;
        globeSize[1] = height;
        sceneTarget.resize([width, height]);
        globeTarget.resize([width, height]);
        sceneBundle = undefined;
        // A resize replaces the target's textures. Bindings made with the
        // target itself follow it; this one names a single attachment.
        glass.set({ focus: sceneTarget.colors[1] });
      }
      if (width !== uniformsWidth || height !== uniformsHeight) {
        uniformsWidth = width;
        uniformsHeight = height;
        const glowSize = bloomSize();
        glowA.resize(glowSize);
        glowB.resize(glowSize);
        bloomTexel[0] = 1 / width;
        bloomTexel[1] = 1 / height;
        resolution[0] = width;
        resolution[1] = height;
        for (const blur of bloomBlurs) {
          blur.pass.set({
            blur: {
              direction:
                blur.axis === 0
                  ? [blur.spread / glowSize[0], 0]
                  : [0, blur.spread / glowSize[1]],
            },
          });
        }
      }
      bloomUniform.threshold =
        PARAMS.bloomThreshold[0] +
        (PARAMS.bloomThreshold[1] - PARAMS.bloomThreshold[0]) * night;
      bloomThreshold.set(bloomUniforms);

      const aspect = width / height;
      eyeOffset[0] = pointer[0] * PARAMS.parallax[0];
      eyeOffset[1] = -pointer[1] * PARAMS.parallax[1];
      updateCamera(camera, manifest.camera, aspect, eyeOffset);

      cameraUniform.time = time;
      lighting.night = night;
      lighting.stepTime = Math.floor(time * PARAMS.stepRate) / PARAMS.stepRate;
      lighting.palette = tone[2];
      sceneDraw.set(sceneUniforms);
      needleDraw.set(sceneUniforms);
      smoke.night = night;
      smokeDraw.set(smokeUniforms);
      snowfall.night = night;
      stir[0] = swirl;
      stir[1] = shown;
      stir[2] = sloshX;
      stir[3] = sloshZ;
      snowDraw.set(snowUniforms);

      for (let i = 0; i < 3; i++) {
        projectToUv(camera, centers[i], corners[i]);
        corners[i][0] *= aspect;
      }
      // World units to the glass pass's units, measured along the base.
      const scale =
        Math.hypot(
          corners[1][0] - corners[0][0],
          corners[1][1] - corners[0][1],
        ) /
        (centers[1][0] - centers[0][0]);
      glassUniform.radius = manifest.glass.cornerRadius * scale;
      glassUniform.night = night;
      glassUniform.time = time;
      glassTone[0] = tone[0];
      glassTone[1] = tone[1];
      glassUniform.bloom =
        PARAMS.bloomStrength[0] +
        (PARAMS.bloomStrength[1] - PARAMS.bloomStrength[0]) * night;
      glass.set(glassUniforms);

      for (let i = 0; i < 3; i++) {
        projectToUv(camera, outline[i], pictureCorners[i]);
      }
      // The prism shows a closer crop of the picture, held on the snow line.
      const centerX =
        (pictureCorners[0][0] + pictureCorners[1][0]) * 0.3 +
        pictureCorners[2][0] * 0.4;
      const centerY =
        (pictureCorners[0][1] + pictureCorners[1][1]) * 0.36 +
        pictureCorners[2][1] * 0.28;
      for (let i = 0; i < 3; i++) {
        pictureCorners[i][0] =
          centerX + (pictureCorners[i][0] - centerX) / PARAMS.pictureZoom;
        pictureCorners[i][1] =
          centerY + (pictureCorners[i][1] - centerY) / PARAMS.pictureZoom;
      }
      if (pointer[0] !== orbitX || pointer[1] !== orbitY) {
        orbitX = pointer[0];
        orbitY = pointer[1];
        stage.setOrbit(orbitX, orbitY);
      }

      // Timing spans exist only while measuring with `?perf`.
      if (gpuTimer) {
        scenePass.timer = gpuTimer.span('scene');
        thresholdPass.timer = gpuTimer.span('bloom-threshold');
        glassPass.timer = gpuTimer.span('glass');
      }
      current.pass(scenePass, drawScene);
      current.pass(thresholdPass, bloomThreshold);
      for (const blur of blurPasses) {
        if (gpuTimer) blur.descriptor.timer = gpuTimer.span(blur.name);
        current.pass(blur.descriptor, blur.pass);
      }
      current.pass(glassPass, glass);
      stage.render(current, wantedDark, pictureCorners, time, reveal);
    };

    let inFlight = 0;
    // The hero fades up from the page colour on the regular hero's own curve.
    // A still frame, as reduced motion asks for, appears at once.
    let revealStart = -1;
    let reveal = 0;
    // Set when the cap below skips a frame that nothing else will redraw.
    let frameOwed = false;
    const frameLanded = (): void => {
      inFlight -= 1;
      if (frameOwed) {
        frameOwed = false;
        renderOnce();
      }
    };
    const render = (now: number): void => {
      if (disposed) return;
      const delta = last === 0 ? 0 : Math.min((now - last) / 1000, 0.1);
      last = now;
      if (fixed) {
        night = nightTarget;
        pointer[0] = pointerTarget[0];
        pointer[1] = pointerTarget[1];
      } else if (still) {
        time = PARAMS.stillTime;
        night = nightTarget;
        pointer[0] = 0;
        pointer[1] = 0;
      } else {
        time += delta;
        if (delta > 0) {
          // Resizing from the left or top edge also moves the window's origin.
          // Only a window that moves at a constant size is being dragged.
          const dragged = !windowResized;
          windowResized = false;
          if (screenKnown && dragged) {
            const speedX = (window.screenX - screenX) / delta;
            const speedY = (window.screenY - screenY) / delta;
            const speed = Math.hypot(speedX, speedY);
            const shaking = PARAMS.windowShake;
            if (speed > shaking.speed) {
              const x = speedX / speed;
              const y = speedY / speed;
              if (time - strokeAt > shaking.turn) {
                turns = 0;
                strokeX = x;
                strokeY = y;
              } else if (x * strokeX + y * strokeY < -0.5) {
                turns += 1;
                strokeX = x;
                strokeY = y;
                // The snow is thrown the opposite way to the glass. Screen Y
                // points down and world Z up, so that sign is already flipped.
                if (turns >= shaking.turns) shake(-x, y, shaking.strength);
              }
              strokeAt = time;
            }
          }
          screenKnown = true;
          screenX = window.screenX;
          screenY = window.screenY;

          energy *= Math.exp(-delta / PARAMS.stirSettle);
          // The stir builds over about half a second, so a shake eases the
          // snow off its path, and then follows the energy down as it settles.
          const follow = energy > shown ? PARAMS.stirRise : 10;
          shown += (energy - shown) * (1 - Math.exp(-delta * follow));
          // The swirl keeps most of its pace as it fades, so the snow dies away
          // by drifting less far, not by slowing to a crawl.
          if (shown > 0.001) {
            swirl += delta * PARAMS.stirSpeed * (0.45 + 0.55 * shown);
          }
          const stiffness = PARAMS.slosh[1];
          const damping = PARAMS.slosh[2];
          const limit = PARAMS.slosh[3];
          sloshSpeedX += (-stiffness * sloshX - damping * sloshSpeedX) * delta;
          sloshSpeedZ += (-stiffness * sloshZ - damping * sloshSpeedZ) * delta;
          sloshX = Math.max(
            -limit,
            Math.min(limit, sloshX + sloshSpeedX * delta),
          );
          sloshZ = Math.max(
            -limit,
            Math.min(limit, sloshZ + sloshSpeedZ * delta),
          );
        }
        const pointerBlend = 1 - Math.exp(-delta * PARAMS.pointerEase);
        const pointerStepX = (pointerTarget[0] - pointer[0]) * pointerBlend;
        const pointerStepY = (pointerTarget[1] - pointer[1]) * pointerBlend;
        pointer[0] += pointerStepX;
        pointer[1] += pointerStepY;
        // The snow's glitter is lovely while the view drifts and a flicker
        // while it swings, so it fades out with speed and eases back in.
        const slow = PARAMS.glitterSpeed[0];
        const fast = PARAMS.glitterSpeed[1];
        const speed =
          delta > 0 ? Math.hypot(pointerStepX, pointerStepY) / delta : 0;
        const calm = 1 - Math.max(0, Math.min(1, (speed - slow) / (fast - slow)));
        const glitterRate = calm < lighting.glitter ? 14 : 2.5;
        lighting.glitter +=
          (calm - lighting.glitter) * (1 - Math.exp(-delta * glitterRate));
        night +=
          (nightTarget - night) * (1 - Math.exp(-delta * PARAMS.themeEase));
      }

      // A slow GPU must not be handed frames faster than it finishes them:
      // the backlog stalls the page and can lose the device. Past two frames
      // in flight, this tick only advances the state.
      if (inFlight < 2) {
        if (still || fixed) {
          reveal = 1;
        } else if (reveal < 1) {
          if (revealStart < 0) revealStart = now;
          reveal = heroRevealProgress((now - revealStart) / 1000).opacity;
        }
        inFlight += 1;
        frame(gpu, drawFrame);
        void gpu.settled().then(frameLanded, frameLanded);
      } else if (!running) {
        // The loop would draw again on its next tick. A one-off frame, for a
        // still or paused globe, has no next tick: it is drawn once a frame in
        // flight lands, so a resize or theme change is never left undrawn.
        frameOwed = true;
      }

      if (running) raf = requestAnimationFrame(render);
    };

    const start = (): void => {
      if (running || disposed || still || !visible) return;
      running = true;
      last = 0;
      screenKnown = false;
      raf = requestAnimationFrame(render);
    };
    // One frame, for when the loop is not running: a still globe, or a paused
    // one whose size or theme changed.
    let onceQueued = false;
    const renderOnce = (): void => {
      if (running || disposed || onceQueued) return;
      onceQueued = true;
      requestAnimationFrame((now) => {
        onceQueued = false;
        if (running) return;
        last = 0;
        render(now);
      });
    };
    const resized = new ResizeObserver(renderOnce);
    resized.observe(canvas);
    const stop = (): void => {
      running = false;
      cancelAnimationFrame(raf);
    };
    const dispose = (): void => {
      if (disposed) return;
      stop();
      disposed = true;
      resized.disconnect();
      window.removeEventListener('resize', onWindowResize);
      stage.dispose();
      // The device takes the surface, targets, buffers and pipelines with it.
      gpu.dispose();
    };
    void gpu.lost.then(() => {
      stop();
      disposed = true;
    });

    // The theme asked for last. The scene only turns toward it once its light
    // is here; until then it holds the theme it can draw.
    let wanted = options.theme;
    wantedDark = wanted === 'dark';
    let bothLoaded = false;
    const applyTheme = (): void => {
      if (bothLoaded) nightTarget = wanted === 'dark' ? 1 : 0;
      renderOnce();
    };
    const secondLight: 'day' | 'night' = firstLight === 'day' ? 'night' : 'day';
    void loadFile(options.assets, secondLight, manifest, options.signal, 'low')
      .then((parts) => {
        if (disposed) return;
        addLight(secondLight, parts);
        const rebuilt = buildDraws();
        // Compiled before they are swapped in, so the swap frame does not hitch.
        return Promise.all([
          rebuilt.scene.compile(sceneTarget),
          rebuilt.needle.compile(sceneTarget),
        ]).then(() => {
          if (disposed) return;
          sceneDraw = rebuilt.scene;
          needleDraw = rebuilt.needle;
          sceneBundle = undefined;
          bothLoaded = true;
          applyTheme();
        });
      })
      .catch((error: unknown) => {
        if (disposed || options.signal?.aborted) return;
        // The globe keeps running in the theme it started with.
        // eslint-disable-next-line no-console -- surfaced for the prototype.
        console.error('Snow globe could not load its other theme', error);
      });

    // Every pipeline is compiled against the target it draws into before the
    // first frame, so that frame does not stall on shader compilation.
    await Promise.all([
      sceneDraw.compile(sceneTarget),
      needleDraw.compile(sceneTarget),
      smokeDraw.compile(sceneTarget),
      snowDraw.compile(sceneTarget),
      bloomThreshold.compile(glowA),
      ...bloomBlurs.map((blur) => blur.pass.compile(blur.output)),
      glass.compile(globeTarget),
      stage.ready,
    ]);
    if (disposed || options.signal?.aborted) {
      dispose();
      return null;
    }

    start();
    // Whether or not the loop runs, the first frame is always drawn.
    renderOnce();
    return {
      setTheme(theme) {
        wanted = theme;
        wantedDark = theme === 'dark';
        applyTheme();
      },
      setPointer(x, y) {
        pointerTarget[0] = Math.max(-1, Math.min(1, x));
        pointerTarget[1] = Math.max(-1, Math.min(1, y));
      },
      setBackdrop(backdrop) {
        stage.setBackdrop(backdrop);
        renderOnce();
      },
      setRendition(rendition) {
        tone = TONES[rendition];
        renderOnce();
      },
      setSlot(x, y, width, height, framed) {
        slot[0] = x;
        slot[1] = y;
        slot[2] = width;
        slot[3] = height;
        stage.setViewport(
          framed
            ? { left: x, top: y, right: x + width, bottom: y + height }
            : undefined,
        );
        renderOnce();
      },
      setStill(value) {
        if (fixed || still === value) return;
        still = value;
        if (still) {
          stop();
          energy = 0;
          shown = 0;
          sloshX = 0;
          sloshZ = 0;
          sloshSpeedX = 0;
          sloshSpeedZ = 0;
          renderOnce();
        } else {
          start();
        }
      },
      shake,
      pause() {
        visible = false;
        stop();
      },
      async benchmark(frames) {
        const wasRunning = running;
        stop();
        const batch = 8;
        const started = performance.now();
        for (let done = 0; done < frames; done += batch) {
          for (let i = 0; i < batch; i++) {
            render(performance.now());
          }
          // eslint-disable-next-line no-await-in-loop -- each batch must finish on the GPU before the next is queued.
          await gpu.settled();
        }
        const elapsed = performance.now() - started;
        if (wasRunning) start();
        return elapsed / (Math.ceil(frames / batch) * batch);
      },
      resume() {
        visible = true;
        start();
      },
      dispose,
      lost: gpu.lost,
    };
  } catch (error) {
    gpu.dispose();
    throw error;
  }
}
