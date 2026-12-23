import type { Lamp, Material, Studio, V } from './scene';

/** A colour picked on screen, as the linear light the renderer works in. */
export const linear = (hex: string): V =>
  [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as V;

const wax = { weight: 1, baseColor: [0.6, 0.6, 0.6] as V, anisotropy: 0, shine: 0.04, roughness: 0.25 };
export const materials = {
  Jade: { ...wax, color: [0.17, 0.5, 0.2], radius: [0.62, 1, 0.5], scale: 1.8, shine: 0.05, roughness: 0.22 },
  Marble: { ...wax, color: [0.83, 0.79, 0.73], radius: [1, 0.72, 0.54], scale: 1, roughness: 0.3 },
  Wax: { ...wax, color: [0.86, 0.6, 0.3], radius: [1, 0.55, 0.25], scale: 2.2, shine: 0.035, roughness: 0.42 },
  Skin: { ...wax, color: [0.62, 0.36, 0.26], radius: [1, 0.37, 0.19], scale: 1.8, shine: 0.028, roughness: 0.38 },
  Soap: { ...wax, color: [0.8, 0.62, 0.7], radius: [1, 0.7, 0.8], scale: 3.2, shine: 0.045, roughness: 0.18 },
  Lime: { ...wax, color: [0.17, 0.62, 0.05], radius: [0.97, 0.62, 0.11], scale: 1, roughness: 0.16 },
} satisfies Record<string, Material>;

const lamps = (...set: [Partial<Lamp>, Partial<Lamp>, Partial<Lamp>]): [Lamp, Lamp, Lamp] => {
  const lamp: Lamp = { angle: 0, height: 2, distance: 2.4, size: 0.6, power: 8, colour: [1, 1, 1] };
  return set.map((changes) => ({ ...lamp, ...changes })) as [Lamp, Lamp, Lamp];
};
/** Lamp angles count from where the camera starts, so every statue is lit from the same sides. */
export const studios = {
  /** Two lights behind the statue, warm and cool, shine through everything thin; the rest stays quiet. */
  Dark: {
    exposure: 1.2,
    pitch: 0.14,
    floor: [0.05, 0.05, 0.055],
    ambient: [0, 0, 0],
    lamps: lamps(
      { angle: 0.55, height: 3, distance: 2.3, size: 1.1, power: 9, colour: [1, 0.97, 0.93] },
      { angle: -2.7, height: 2.1, distance: 3.2, size: 0.7, power: 70, colour: [1, 0.86, 0.7] },
      { angle: 2.38, height: 2.2, distance: 3, size: 1, power: 40, colour: [0.72, 0.86, 1] }
    ),
  },
  /** A white cove and large softboxes, to judge a material by itself. */
  Bright: {
    exposure: 1.15,
    pitch: 0.26,
    floor: [0.4, 0.4, 0.41],
    ambient: [0.5, 0.5, 0.52],
    lamps: lamps(
      { angle: -1.85, height: 4, distance: 2, size: 1.8, power: 34 },
      { angle: 2.33, height: 2.6, distance: 3.2, size: 1.4, power: 12, colour: [1, 0.96, 0.9] },
      { angle: 0.35, height: 2.6, distance: 3.6, size: 1.6, power: 9, colour: [0.92, 0.96, 1] }
    ),
  },
} satisfies Record<string, Pick<Studio, 'exposure' | 'pitch' | 'floor' | 'ambient' | 'lamps'>>;

/**
 * Where each statue's packed model is, the side it shows first, and how wide a view must be, over its height, to
 * show all of it from `distance`. `demo/model.py` makes the files.
 */
export const statues = {
  Eagle: { file: '/models/translucent-statues/eagle.mesh', yaw: 1.32, distance: 4.85, wide: 0.63, look: [0, 0.79, 0] },
  Serpent: {
    file: '/models/translucent-statues/serpent.mesh',
    yaw: 1.45,
    distance: 4.8,
    wide: 0.7,
    look: [0, 0.78, 0],
  },
  Goat: { file: '/models/translucent-statues/goat.mesh', yaw: -0.22, distance: 4.9, wide: 1, look: [0, 0.6, 0] },
} satisfies Record<string, { file: string; wide: number } & Pick<Studio, 'yaw' | 'distance' | 'look'>>;

export type StatueName = keyof typeof statues;
export type StudioName = keyof typeof studios;
export type MaterialName = keyof typeof materials;

/** Everything the scene needs to start with, as a copy that is safe to edit. */
export function studioOf(statue: StatueName, studio: StudioName, material: MaterialName): Studio {
  const { yaw, distance, look } = statues[statue];
  const set = structuredClone(studios[studio]) as Omit<Studio, 'yaw' | 'distance' | 'look' | 'fov' | 'material'>;
  for (const lamp of set.lamps) lamp.angle += yaw;
  return { ...set, yaw, distance, look: [...look] as V, fov: 0.42, material: structuredClone(materials[material]) };
}
