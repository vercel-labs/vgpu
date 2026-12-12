# scalable-ambient-obscurance

Darken the ambient light where visible surfaces meet, using only linear camera depth.
This follows [McGuire, Mara and Luebke (2012)](https://research.nvidia.com/sites/default/files/pubs/2012-06_Scalable-Ambient-Obscurance/McGuire12SAO.pdf).

## Use
Supply positive camera distance along the view axis in metres, zero for sky.

## Keep in mind
- Multiply ambient light only by the red channel; one is fully open.
- Off-screen objects cannot contribute.
