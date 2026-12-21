/**
 * Frees a target a page view created for itself (an HDR intermediate), for when the `Gpu` stays alive
 * after the view is disposed. Release its consumers first. Never call it on the caller's output.
 */
import type { Target } from 'vgpu';

export function releaseTarget(target: Target): void {
  // The public `Target` type has no destroy; offscreen targets implement it, and it also notifies
  // anything still bound to them. Fall back to the textures for any other Target.
  const destroyable = target as Target & { destroy?: () => void };
  if (destroyable.destroy) destroyable.destroy();
  else for (const texture of target.colors) texture.destroy();
}
