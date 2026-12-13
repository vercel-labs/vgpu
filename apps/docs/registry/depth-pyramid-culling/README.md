# depth-pyramid-culling

Keep only instances that might be visible behind opaque surfaces.
The test follows [Hierarchical Z-Buffer Visibility](https://www.cs.cmu.edu/afs/cs/academic/class/15869-f11/www/readings/greene93_hierarchicalz.pdf), section 3.2.

## Use
Give the pass a colour copy of the current depth buffer and conservative screen rectangles.

## Keep in mind
- Depth increases away from the camera; clear empty pixels to one.
- Round the top left outwards and include the last covered pixel.
- Equal depth stays visible.

## Check
Compare the surviving indices with a pixel-by-pixel visibility test.
