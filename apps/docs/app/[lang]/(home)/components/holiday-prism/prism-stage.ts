import {
  bundle,
  draw,
  effect,
  sampler,
  target,
  type Bundle,
  type Frame,
  type Gpu,
  type Surface,
  type Target,
} from "vgpu";

import {
  destroyLightAssetTextures,
  loadLightAssetTextures,
} from "../prism-background/pipelines/light/assets/loader";
import type { LightAssetTextures } from "../prism-background/pipelines/light/assets/types";
import glassAccentWgsl from "../prism-background/pipelines/light/passes/glass-accent/glass-accent.wgsl";
import { lightGlassAccentUniforms } from "../prism-background/pipelines/light/passes/glass-accent/uniforms";
import presentWgsl from "../prism-background/pipelines/light/passes/presentation/present.wgsl";
import shadowWgsl from "../prism-background/pipelines/light/passes/shadow/shadow.wgsl";
import {
  createPrismShadowGeometry,
  prismShadowUniforms,
} from "../prism-background/pipelines/light/passes/shadow/tuning";
import wallWgsl from "../prism-background/pipelines/light/passes/wall/wall.wgsl";
import {
  lightPresentUniforms,
  lightWallUniforms,
} from "../prism-background/pipelines/light/uniforms";
import {
  createPrismRuntime,
  destroyPrismRuntime,
  prepareRuntimeEnvironment,
} from "../prism-background/runtime/resources";
import {
  resizeRuntime,
  setRuntimeControls,
  setRuntimeFramingViewport,
  setRuntimeOrbit,
} from "../prism-background/runtime/state";
import {
  glassUniforms,
  runtimeWallExtent,
} from "../prism-background/runtime/uniforms";
import type { NormalizedViewport } from "../prism-background/scene/framing";
import { PRISM_TRIANGLE } from "../prism-background/types";
import { presentationRevealUniforms } from "../prism-background/pipelines/shared/presentation/index";
import portalWgsl from "./scene/portal.wgsl";
import snowWallWgsl from "./scene/snow-wall.wgsl";

/**
 * The hero's real prism, as a portal into a picture in place of the light.
 *
 * Everything the visitor recognises is the hero's own: the plaster wall, the
 * cast shadow, the prism mesh, the glass highlights and the tone mapping are
 * imported from `prism-background` unchanged. The front glass is the hero's
 * front glass shader with one lookup swapped: it shows the winter picture where
 * the original shows what is behind the prism. That leaves nothing to resolve
 * behind the glass, so the stage is one pass into one target, with no back
 * face pass. Everything to do with the beam is left out as well.
 */

const WALL_COLOR = "#d2ccc2";
/**
 * How much of the hero's studio reflection the glass keeps, in the light theme
 * and in the dark. The reflection is bright panels with gaps between them; over
 * the daytime scene the gaps read as a shadow lying across the picture, so the
 * light theme keeps only a trace.
 */
const REFLECTION = { light: 0.12, dark: 0.5 } as const;
/**
 * The plain backdrop, as light before tone mapping: ACES turns this into the
 * page's own near-white, so the hero has no edge against the page.
 */
const PLAIN_WALL = 3.05;
/**
 * What the prism sits on. `wall` is the hero's own: plaster in the light theme,
 * black in the dark. `white` and `snow` swap the plaster for the page's white or
 * a snowfield. The dark theme is always black.
 */
export type PrismBackdrop = "wall" | "white" | "snow";

export type PictureCorners = readonly [
  readonly [number, number],
  readonly [number, number],
  readonly [number, number],
];

export interface PrismStage {
  /**
   * Settles once the wall textures and reflections are loaded and every
   * pipeline is compiled, so the first frame does not stall on either.
   */
  readonly ready: Promise<void>;
  /** Where on the canvas the prism is framed, as the hero frames its own. */
  setViewport(viewport: NormalizedViewport | undefined): void;
  /** Pointer position, each axis in -1..1. Turns the camera around the prism. */
  setOrbit(x: number, y: number): void;
  /**
   * Draws the stage to the surface. `dark` picks the black backdrop over the
   * lit wall; it switches at once, as the page does. `corners` are where the
   * picture's own triangle falls in it, in UV: bottom left, bottom right, apex.
   * `reveal` runs 0 to 1 as the hero fades up from the page colour.
   */
  render(
    frame: Frame,
    dark: boolean,
    corners: PictureCorners,
    time: number,
    reveal: number
  ): void;
  setBackdrop(backdrop: PrismBackdrop): void;
  dispose(): void;
}

export function createPrismStage(
  gpu: Gpu,
  surface: Surface,
  picture: Target
): PrismStage {
  const label = "holiday-prism";
  const runtime = createPrismRuntime(gpu, surface.size, label);
  setRuntimeControls(runtime, { ...runtime.controls, wallColor: WALL_COLOR });

  const size: [number, number] = [surface.size[0], surface.size[1]];
  const scene = target(gpu, {
    size: [size[0], size[1]],
    format: "rgba16float",
    msaa: gpu.device.isCompatibilityMode ? undefined : 4,
    label: `${label}.scene`,
  });
  const shadowGeometry = createPrismShadowGeometry(
    gpu,
    `${label}.shadow-geometry`
  );
  const wall = draw(gpu, {
    shader: wallWgsl,
    vertices: 6,
    cull: "back",
    depth: false,
    label: `${label}.wall`,
  });
  const shadow = draw(gpu, {
    shader: shadowWgsl,
    geometry: shadowGeometry,
    blend: "premultiplied",
    cull: "none",
    depth: false,
    label: `${label}.shadow`,
  });
  // The snowfield is an option, not the default: its pipeline is only built
  // if it is asked for, and the wall stands in until it has compiled.
  let snowWall: typeof wall | undefined;
  let snowWallReady = false;
  const snowUniform = {
    viewProjection: runtime.view.viewProjection,
    cameraPosition: runtime.view.position,
    wallHalfExtent: runtimeWallExtent(runtime),
    time: 0,
  };
  const portal = draw(gpu, {
    shader: portalWgsl,
    geometry: runtime.prism,
    cull: "back",
    depth: false,
    label: `${label}.portal`,
  });
  const glassAccent = draw(gpu, {
    shader: glassAccentWgsl,
    geometry: runtime.prism,
    cull: "back",
    depth: false,
    blend: "premultiplied",
    label: `${label}.glass-accent`,
  });
  const present = effect(gpu, presentWgsl, { label: `${label}.present` });
  const materialSampler = sampler(gpu, {
    minFilter: "linear",
    magFilter: "linear",
    mipmapFilter: "linear",
    addressModeU: "repeat",
    addressModeV: "repeat",
  });
  const pictureSampler = sampler(gpu, {
    minFilter: "linear",
    magFilter: "linear",
  });

  let assets: LightAssetTextures | undefined;
  let disposed = false;
  const ready = Promise.all([
    loadLightAssetTextures(gpu),
    prepareRuntimeEnvironment(runtime),
    wall.compile(scene),
    shadow.compile(scene),
    portal.compile(scene),
    glassAccent.compile(scene),
    present.compile(surface),
  ]).then(([loaded]) => {
    if (disposed) {
      destroyLightAssetTextures(loaded);
      return;
    }
    assets = loaded;
  });

  // The hero's accent pass lays a dark, smoky band inside the left edge and a
  // faint veil over the whole face. They give its empty glass some body; over
  // a picture they read as a scrim. Only the bright rims are kept.
  const accentUniform = {
    ...lightGlassAccentUniforms(),
    baseReflection: 0,
    bandStrength: 0,
  };
  const portalUniform = {
    prismA: PRISM_TRIANGLE.a,
    prismB: PRISM_TRIANGLE.b,
    prismC: PRISM_TRIANGLE.c,
    pictureA: [0, 0] as [number, number],
    pictureB: [0, 0] as [number, number],
    pictureC: [0, 0] as [number, number],
  };
  const scenePass = {
    target: scene,
    clear: [0, 0, 0, 1] as [number, number, number, number],
  };
  const presentPass = { target: surface };
  let dark = false;
  let backdropKind: PrismBackdrop = "wall";

  // What the scene pass draws depends only on the theme and the backdrop, so
  // each combination is recorded once and replayed. A recording holds the
  // targets it was made with: all of them are dropped when one is resized.
  const recordings = new Map<string, Bundle>();
  const pictureSize: [number, number] = [0, 0];
  const backdropNow = (): PrismBackdrop =>
    backdropKind === "snow" && !snowWallReady ? "wall" : backdropKind;
  const recordScene = (shown: PrismBackdrop): Bundle =>
    bundle(
      gpu,
      { target: scene, label: `${label}.scene-bundle` },
      (recorded) => {
        if (!dark) {
          if (shown === "wall") recorded.draw(wall);
          if (shown === "snow" && snowWall) recorded.draw(snowWall);
          recorded.draw(shadow);
        }
        recorded.draw(portal);
        // The edge highlights belong to the lit room.
        if (!dark) recorded.draw(glassAccent);
      }
    );
  const drawScene = (pass: { bundles(recorded: Bundle): void }): void => {
    const shown = backdropNow();
    const key = dark ? "dark" : shown;
    let recorded = recordings.get(key);
    if (!recorded) {
      recorded = recordScene(shown);
      recordings.set(key, recorded);
    }
    pass.bundles(recorded);
  };

  return {
    ready,
    setViewport(viewport) {
      setRuntimeFramingViewport(runtime, viewport);
    },
    setOrbit(x, y) {
      setRuntimeOrbit(runtime, x, y);
    },
    render(frame, darkNow, corners, time, reveal) {
      const studio = runtime.studioEnvironment;
      if (disposed || !assets || !studio) return;
      dark = darkNow;
      const backdropLight =
        !dark && backdropKind === "white" ? PLAIN_WALL : 0;
      scenePass.clear[0] = backdropLight;
      scenePass.clear[1] = backdropLight;
      scenePass.clear[2] = backdropLight;
      const width = surface.size[0];
      const height = surface.size[1];
      if (width !== size[0] || height !== size[1]) {
        size[0] = width;
        size[1] = height;
        scene.resize([width, height]);
        recordings.clear();
      }
      if (
        picture.size[0] !== pictureSize[0] ||
        picture.size[1] !== pictureSize[1]
      ) {
        pictureSize[0] = picture.size[0];
        pictureSize[1] = picture.size[1];
        recordings.clear();
      }
      resizeRuntime(runtime, surface.size);

      const viewProjection = runtime.view.viewProjection;
      // The winter scene's own light replaces what the glass would absorb.
      const glass = glassUniforms(runtime, dark ? "dark" : "light");
      const glassParams = {
        ...glass,
        absorption: [0, 0, 0],
        reflectionStrength:
          (glass.reflectionStrength as number) *
          (dark ? REFLECTION.dark : REFLECTION.light),
      };
      const environment = {
        studioEnvironment: studio.texture,
        debugEnvironment: studio.texture,
        environmentSampler: runtime.environmentSampler,
      };
      if (!dark && snowWall && backdropNow() === "snow") {
        snowUniform.viewProjection = viewProjection;
        snowUniform.cameraPosition = runtime.view.position;
        snowUniform.wallHalfExtent = runtimeWallExtent(runtime);
        snowUniform.time = time;
        snowWall.set({ snow: snowUniform });
        shadow.set({ shadow: prismShadowUniforms(viewProjection) });
      } else if (!dark) {
        wall.set({
          params: lightWallUniforms(runtime),
          wallMaterial: assets.wallMaterial,
          wallLighting: assets.wallLighting,
          materialSampler,
        });
        shadow.set({ shadow: prismShadowUniforms(viewProjection) });
      }
      // The picture names its corners bottom left, bottom right, apex.
      portalUniform.pictureA[0] = corners[2][0];
      portalUniform.pictureA[1] = corners[2][1];
      portalUniform.pictureB[0] = corners[0][0];
      portalUniform.pictureB[1] = corners[0][1];
      portalUniform.pictureC[0] = corners[1][0];
      portalUniform.pictureC[1] = corners[1][1];
      portal.set({
        params: glassParams,
        portal: portalUniform,
        picture,
        pictureSampler,
        ...environment,
      });
      glassAccent.set({
        params: glassParams,
        accent: accentUniform,
        ...environment,
      });
      present.set({
        sceneTexture: scene,
        params: {
          ...lightPresentUniforms(runtime, reveal),
          // The reveal fades up from the page's own colour in either theme.
          ...presentationRevealUniforms(dark ? "dark" : "light", reveal),
        },
      });

      frame.pass(scenePass, drawScene);
      frame.pass(presentPass, present);
    },
    setBackdrop(next) {
      backdropKind = next;
      if (next !== "snow" || snowWall) return;
      const created = draw(gpu, {
        shader: snowWallWgsl,
        vertices: 6,
        cull: "back",
        depth: false,
        label: `${label}.snow-wall`,
      });
      snowWall = created;
      void created.compile(scene).then(() => {
        snowWallReady = true;
      });
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      shadowGeometry.destroy();
      destroyLightAssetTextures(assets);
      assets = undefined;
      destroyPrismRuntime(runtime);
    },
  };
}
