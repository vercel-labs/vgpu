# pcss-shadows

Filter a shadow map with a fixed radius or let shadows sharpen where objects touch.
The variable radius follows [Fernando (2005)](https://developer.download.nvidia.com/shaderlibrary/docs/shadow_PCSS.pdf).

## Use
Supply a square orthographic light footprint and positive linear light distances in metres.

## Keep in mind
- Store distance in the red channel and clear to the far distance.
- Use nearest sampling with clamp-to-edge; filtering depth before comparison changes the result.
- Leave a margin around casters so the search does not repeat texels at the edge.
