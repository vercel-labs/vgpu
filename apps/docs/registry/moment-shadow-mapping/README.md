# moment-shadow-mapping

Soften shadows by blurring four powers of depth before testing how much light reaches a surface.
This uses [Peters and Klein (2015)](https://momentsingraphics.de/I3D2015.html), Algorithm 3.

## Use
Supply a square colour map with the nearest light depth in red, increasing from zero to one.

## Keep in mind
- Clear uncovered texels to one.
- Compare the receiver and the shadow map in the same depth convention.
- Three or more overlapping depths under one filter can let light through a shadow.
