# blackbody-color

The colour and brightness of anything hot enough to glow: embers, flames, molten metal, lamps and stars.
It is fitted to Planck's law seen through the [CIE observer of Wyman, Sloan and Shirley (2013)](https://jcgt.org/published/0002/02/01/).

## Use
```wgsl
import { blackbodyColor, blackbodyChroma } from "./blackbody-color.wgsl";
let ember = blackbodyColor(1150.0, 1500.0) * exposure; // linear light; 1500 K has brightness 1
let starTint = blackbodyChroma(9500.0);                // colour only, always brightness 1
```
```ts
import { blackbodyColorCpu } from "./blackbody-color";
lamp.color = blackbodyColorCpu(2700, 2700); // the same numbers, for a uniform
```
## Options
| Name | What it changes |
| --- | --- |
| `kelvin` | Temperature. Colour holds from 700 to 20000 K; outside it stays at the nearest end. |
| `reference` | The temperature that gets brightness 1. Pick the hottest thing in your scene. |

## Keep in mind
- Brightness climbs very fast: 2000 K is 60 times as bright as 1500 K. Mix temperatures, not colours, or gradients turn muddy.
- The result is linear Rec. 709. Tone-map it: a flame looks yellow in a photo because its red clips first.
- Below about 1900 K the true colour is redder than a screen can show, so blue is clipped to zero.
- Flames are thin: multiply by how much soot the ray passes through.

## Check
```sh
pnpm exec vitest run apps/docs/registry/blackbody-color
```
