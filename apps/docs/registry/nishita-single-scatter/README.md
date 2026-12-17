# Nishita single scattering

Trace the light scattered once by air and haze around a planet, from space or inside the atmosphere.
This follows [Nishita et al., SIGGRAPH 1993, section 4](http://nishitalab.org/user/nis/cdrom/sig93_nis.pdf).

## Use

```wgsl
import { nishitaEarth, nishitaSingleScatter } from "./nishita-single-scatter.wgsl";
let light = nishitaSingleScatter(vec3f(0, 6370, 2000), vec3f(0, 0, -1), vec3f(0, 1, 0), nishitaEarth(), 64u, 32u);
```

```ts
import { nishitaEarthCpu, nishitaSingleScatterCpu } from './nishita-single-scatter';
const light = nishitaSingleScatterCpu([0, 6370, 2000], [0, 0, -1], [0, 1, 0], nishitaEarthCpu(), 64, 32);
```

## Options

| Field | Earth preset | What it changes |
| --- | --- | --- |
| ground, top | 6360, 6460 | Planet and outer air radii in km, larger one last. |
| heights | 8, 1.2 | Positive distances in km over which air and haze thin to 37%. |
| rayleigh, mie | (0.0058, 0.0135, 0.0331), 0.004 | Sea-level scattering per km for RGB air and grey haze. |
| g | 0.8 | Haze directionality, strictly between −1 and 1; positive favours the sun. |
| viewSteps, sunSteps | required | Whole samples along each path; raise both for accuracy near the horizon. |

## Keep in mind

- Put the planet at zero, give the eye in km and use unit vectors towards the scene and the sun.
- Multiply the linear RGB result by sunlight intensity; the ground and sun disc are not drawn.
- A miss, an eye underground or either count set to zero returns black.
- Each lit view sample traces a full sun ray, so use smaller counts for live previews.

## Check

`pnpm registry:check nishita-single-scatter`
