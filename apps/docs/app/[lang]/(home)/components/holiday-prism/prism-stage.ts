import {
  draw,
  effect,
  sampler,
  target,
  type Frame,
  type Gpu,
  type Surface,
  type Target,
} from "vgpu";

import copyLinearWgsl from "../prism-background/pipelines/shared/presentation/copy-linear.wgsl";
import glassBackWgsl from "../prism-background/pipelines/shared/glass/glass-back.wgsl";
import glassWgsl from "../prism-background/pipelines/shared/glass/glass.wgsl";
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
import { PRISM_BEVEL_RADIUS } from "../prism-background/scene/prism-mesh";
import {
  PRISM_BACK_Z,
  PRISM_FRONT_Z,
  PRISM_TRIANGLE,
} from "../prism-background/types";
import dioramaWgsl from "./scene/diorama.wgsl";
import snowWallWgsl from "./scene/snow-wall.wgsl";

/**
 * The hero's real prism, with a picture inside it in place of the light.
 *
 * Everything the visitor recognises is the hero's own: the plaster wall, the
 * cast shadow, the prism mesh, both glass passes and the tone mapping are
 * imported from `prism-background` unchanged. What is left out is everything
 * to do with the beam: the traced light mesh, the caustic, bloom and dust.
 */

const WALL_COLOR = "#d2ccc2";
/**
 * The plain backdrop, as light before tone mapping: ACES turns this into the
 * page's own near-white, so the hero has no edge against the page.
 */
const PLAIN_WALL = 3.05;
/** How deep in the glass the picture sits: 0 on its back face, 1 on its front. */
const PICTURE_DEPTH = 0;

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
  /** Settles once the wall textures and reflections are ready to draw. */
  readonly ready: Promise<void>;
  /** Where on the canvas the prism is framed, as the hero frames its own. */
  setViewport(viewport: NormalizedViewport | undefined): void;
  /** Pointer position, each axis in -1..1. Turns the camera around the prism. */
  setOrbit(x: number, y: number): void;
  /**
   * Draws the stage to the surface. `dark` picks the black backdrop over the
   * lit wall; it switches at once, as the page does. `corners` are where the
   * picture's own triangle falls in it, in UV: bottom left, bottom right, apex.
   */
  render(
    frame: Frame,
    dark: boolean,
    corners: PictureCorners,
    time: number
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
  const backdrop = target(gpu, {
    size: [size[0], size[1]],
    format: "rgba16float",
    label: `${label}.backdrop`,
  });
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
  const snowWall = draw(gpu, {
    shader: snowWallWgsl,
    vertices: 6,
    cull: "back",
    depth: false,
    label: `${label}.snow-wall`,
  });
  const snowUniform = {
    viewProjection: runtime.view.viewProjection,
    cameraPosition: runtime.view.position,
    wallHalfExtent: runtimeWallExtent(runtime),
    time: 0,
  };
  const diorama = draw(gpu, {
    shader: dioramaWgsl,
    vertices: 6,
    cull: "none",
    depth: false,
    label: `${label}.diorama`,
  });
  const glassBack = draw(gpu, {
    shader: glassBackWgsl,
    geometry: runtime.prism,
    cull: "front",
    depth: false,
    blend: "premultiplied",
    label: `${label}.glass-back`,
  });
  const copyBackdrop = effect(gpu, copyLinearWgsl, {
    label: `${label}.copy-backdrop`,
  });
  const glassFront = draw(gpu, {
    shader: glassWgsl,
    geometry: runtime.prism,
    cull: "back",
    depth: false,
    label: `${label}.glass-front`,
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
  ]).then(([loaded]) => {
    if (disposed) {
      destroyLightAssetTextures(loaded);
      return;
    }
    assets = loaded;
  });

  const dioramaUniform = {
    viewProjection: runtime.view.viewProjection,
    prismA: PRISM_TRIANGLE.a,
    prismB: PRISM_TRIANGLE.b,
    prismC: PRISM_TRIANGLE.c,
    pictureA: [0, 0] as [number, number],
    pictureB: [0, 0] as [number, number],
    pictureC: [0, 0] as [number, number],
    planeZ: PRISM_BACK_Z + (PRISM_FRONT_Z - PRISM_BACK_Z) * PICTURE_DEPTH,
    cornerRadius: PRISM_BEVEL_RADIUS,
  };
  const backdropPass = {
    target: backdrop,
    clear: [0, 0, 0, 1] as [number, number, number, number],
  };
  const scenePass = {
    target: scene,
    clear: [0, 0, 0, 1] as [number, number, number, number],
  };
  const presentPass = { target: surface };
  let dark = false;
  let backdropKind: PrismBackdrop = "wall";

  const drawBackdrop = (pass: {
    draw(item: typeof wall | typeof copyBackdrop): void;
  }): void => {
    if (!dark) {
      if (backdropKind === "wall") pass.draw(wall);
      if (backdropKind === "snow") pass.draw(snowWall);
      pass.draw(shadow);
    }
    pass.draw(diorama);
    pass.draw(glassBack);
  };
  const drawScene = (pass: {
    draw(item: typeof wall | typeof copyBackdrop): void;
  }): void => {
    pass.draw(copyBackdrop);
    pass.draw(glassFront);
    // The edge highlights belong to the lit room.
    if (!dark) pass.draw(glassAccent);
  };

  return {
    ready,
    setViewport(viewport) {
      setRuntimeFramingViewport(runtime, viewport);
    },
    setOrbit(x, y) {
      setRuntimeOrbit(runtime, x, y);
    },
    render(frame, darkNow, corners, time) {
      const studio = runtime.studioEnvironment;
      if (disposed || !assets || !studio) return;
      dark = darkNow;
      const backdropLight =
        !dark && backdropKind === "white" ? PLAIN_WALL : 0;
      backdropPass.clear[0] = backdropLight;
      backdropPass.clear[1] = backdropLight;
      backdropPass.clear[2] = backdropLight;
      const width = surface.size[0];
      const height = surface.size[1];
      if (width !== size[0] || height !== size[1]) {
        size[0] = width;
        size[1] = height;
        backdrop.resize([width, height]);
        scene.resize([width, height]);
      }
      resizeRuntime(runtime, surface.size);

      const viewProjection = runtime.view.viewProjection;
      // The winter scene's own light replaces what the glass would absorb.
      const glassParams = {
        ...glassUniforms(runtime, dark ? "dark" : "light"),
        absorption: [0, 0, 0],
      };
      const environment = {
        studioEnvironment: studio.texture,
        debugEnvironment: studio.texture,
        environmentSampler: runtime.environmentSampler,
      };
      if (!dark && backdropKind === "snow") {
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
      dioramaUniform.viewProjection = viewProjection;
      // The picture names its corners bottom left, bottom right, apex.
      dioramaUniform.pictureA[0] = corners[2][0];
      dioramaUniform.pictureA[1] = corners[2][1];
      dioramaUniform.pictureB[0] = corners[0][0];
      dioramaUniform.pictureB[1] = corners[0][1];
      dioramaUniform.pictureC[0] = corners[1][0];
      dioramaUniform.pictureC[1] = corners[1][1];
      diorama.set({ diorama: dioramaUniform, picture, pictureSampler });
      glassBack.set({ params: glassParams, ...environment });
      copyBackdrop.set({ sceneTexture: backdrop });
      glassFront.set({
        params: glassParams,
        sceneTexture: backdrop,
        sceneSampler: runtime.sceneSampler,
        ...environment,
      });
      glassAccent.set({
        params: glassParams,
        accent: lightGlassAccentUniforms(),
        ...environment,
      });
      present.set({
        sceneTexture: scene,
        params: lightPresentUniforms(runtime, 1),
      });

      frame.pass(backdropPass, drawBackdrop);
      frame.pass(scenePass, drawScene);
      frame.pass(presentPass, present);
    },
    setBackdrop(next) {
      backdropKind = next;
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
