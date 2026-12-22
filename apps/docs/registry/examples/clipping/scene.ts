import type { Draw, Frame, Geometry, Gpu, Target } from "vgpu";
import { draw, geometry } from "vgpu";
import { disk, icosphere } from "vgpu/scene";

import { cameraMatrices } from "./camera";
import type { OrbitRig } from "vgpu/scene";
import { rigEye, rigFocus } from "./orbit-controls";
import clippedWgsl from "./clipped.wgsl";

/** Straight-on view of the sphere; the sphere turns by itself, so the camera does not spin. */
export const CAMERA = {
  rig: { yaw: 0, pitch: 0, distance: 4.2 },
  limits: { minPitch: -1.35, maxPitch: 1.35, minDistance: 2.4, maxDistance: 9 },
} as const;

export interface ClippingScene {
  readonly geometries: readonly [Geometry, Geometry];
  readonly body: Draw;
  readonly cap: Draw;
}

export function createScene(gpu: Gpu): ClippingScene {
  const geometries: Geometry[] = [];
  try {
    const bodyGeometry = geometry(
      gpu,
      icosphere({ radius: 1, subdivisions: 4, shading: "flat" })
    );
    geometries.push(bodyGeometry);
    const capGeometry = geometry(gpu, disk({ radius: 1, segments: 64 }));
    geometries.push(capGeometry);

    // Draws are GPU-owned and have no separate destroy method.
    const body = draw(gpu, {
      shader: clippedWgsl,
      geometry: bodyGeometry,
      cull: "back",
    });
    const cap = draw(gpu, {
      shader: clippedWgsl,
      geometry: capGeometry,
      cull: "back",
    });
    return { geometries: [bodyGeometry, capGeometry], body, cap };
  } catch (error) {
    try {
      destroyGeometries(geometries);
    } catch {
      // Geometry rollback must not replace the construction failure.
    }
    throw error;
  }
}

export function destroyScene(scene: ClippingScene): void {
  destroyGeometries(scene.geometries);
}

export function renderScene(
  currentFrame: Frame,
  scene: ClippingScene,
  output: Target,
  time: number,
  view?: OrbitRig
): void {
  const camera = cameraMatrices({
    fov: 36,
    aspect: output.size[0] / Math.max(1, output.size[1]),
    near: 0.1,
    far: 20,
    position: view ? rigEye(view) : [0, 0, CAMERA.rig.distance],
    target: view ? rigFocus(view) : [0, 0, 0],
  });
  const clip = 0.08 + Math.sin(time * 0.72) * 0.46;
  const uniforms = { view_projection: camera.viewProjection, time, clip };
  scene.body.set({ scene: { ...uniforms, cap: 0 } });
  scene.cap.set({ scene: { ...uniforms, cap: 1 } });
  currentFrame.pass(output, (pass) => {
    pass.draw(scene.body);
    pass.draw(scene.cap);
  });
}

function destroyGeometries(geometries: readonly Geometry[]): void {
  let firstError: unknown;
  for (const item of geometries) {
    try {
      item.destroy();
    } catch (error) {
      firstError ??= error;
    }
  }
  if (firstError) throw firstError;
}
