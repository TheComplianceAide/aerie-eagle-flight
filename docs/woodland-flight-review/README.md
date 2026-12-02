# Moosehead Lake forest in motion

Randy saw rounded, artificial trees pop into the foreground of private build 0.41.0. Look just below the eagle’s left wing. In 0.41.1 you can distinguish broadleaf crowns, narrow spruce, trunks and gaps between branches as the eagle passes. The movie pairs the same flight cameras in both builds, first in a straight glide and then while banking left and right using the flight controls. Both clips show the water reflections. [Watch the matched flights](moosehead-motion.mp4)

![The identical Moosehead Lake view in both builds, with the wooded foreground repeated below at its original pixel size](moosehead-comparison.webp)

The earlier forest picked its closest tree models from a triangle budget that changed when the camera turned. An entire block could also change shape at one distance, and the previous native tree cards cut off abruptly. The new forest keeps each tree at its own fixed location and orientation. It represents its leaves and branches with depth layers from scanned and botanically modelled specimens. A nearby interactive tree takes over gradually, and scenery beyond the forest’s visible range loads ahead of the eagle. Local canopy observations guide crown spacing, size and colour. [Source specimens](../../tools/woodland-models.json) · [Asset credits and licences](../../game/credits.txt) · [Woodland renderer](../../game/woodland.js)

## Where the popping happened

A separate diagnostic moved the camera low over the Moosehead forest and turned back through four 320-metre scenery cells. At each of 144 camera positions the test rendered once, refreshed the woodland, then rendered again without moving the camera. It repeated the render once more to measure ordinary frame variation. The bird, scanned rocks and reflection updates were disabled for this diagnostic. The two gameplay films above include all three.

| Measure on the identical path | 0.41.0 | 0.41.1 |
| --- | ---: | ---: |
| Nearby tree model changes, summed across the 144 refreshes | 912 | 0 |
| Largest number of pixels changing by more than 32 of 255 RGB levels in one refresh | 987 | 12 |
| Largest number changing that much on an extra render without a refresh | 0 | 0 |

The pixel comparison used 384 × 216 samples. The tree count follows crowns between 12 and 390 metres whose bounds intersect the view. It can include crowns obscured by terrain and count the same tree on multiple frames. The pixel measure records changes that actually reached the image. [Frame-by-frame measurements and camera poses](moosehead-motion.json) · [Reproducible test](../../tools/check_woodland_transitions.cjs)

## The other flight views

The all-world comparison pairs identical eagle and camera positions at ordinary takeoffs. The forest change is most apparent in wooded foregrounds. At Horseshoe Bend the takeoff survey produced no trees, and bare cliffs and some open slopes still look game-rendered. [All 13 before-and-after views](all-worlds.webp) · [Photographs of the real locations](../landscape-flight-review/photograph-sources.json) · [Recent rendering demonstrations](../flight-object-review/recent-world-rendering.md)
