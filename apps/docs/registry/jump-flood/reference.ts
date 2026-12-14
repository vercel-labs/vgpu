// Exhaustive Euclidean transform. No propagation, grid padding or shader arithmetic.
export function reference(width: number, height: number, mask: readonly number[]) {
  return mask.map((_, i) => {
    let foreground = Math.hypot(width, height);
    let background = foreground;
    for (const [j, value] of mask.entries()) {
      const d = Math.hypot(i % width - j % width, Math.floor(i / width) - Math.floor(j / width));
      if (value >= 0.5) foreground = Math.min(foreground, d);
      else background = Math.min(background, d);
    }
    return [foreground, foreground - background] as const;
  });
}
