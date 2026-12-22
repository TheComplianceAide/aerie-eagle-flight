# Photoreal pass across all thirteen worlds

Randy asked for every world to look like a photograph wherever you fly in it, and for an eagle that stops flying like a toy. This folder holds the evidence. Nothing here is released: the live game is unchanged.

## Opening views: 0.42.2 on the left, this branch on the right

![All thirteen worlds, before and after](all-worlds-before-after.webp)

## Low, close and off the opening path: this branch

These are the views that used to give the game away.

![A second view in each world](close-views.webp)

## What you will notice

- **Rock.** Switzerland's falls, Dixville Notch, the canyon and Alaska's shore have bedding, joints and stains instead of blurred paint.
- **Trees.** Near conifers are dense, with needles and proper tops. Broken limbs, bright outlines and sprigs hanging in the air are gone from every view checked.
- **Water.** Lakes reflect the far shore, waterlines are wet, and shallow water shows its bed.
- **Ground.** Meadows have standing grass, beaches have wet sand, and Yellowstone's basin has crust and runoff.
- **Towns.** Keene's street has worn asphalt, plain walks and neutral shade. The Weirs has shingle roofs and a real shore.
- **Alaska.** The glacier is white ice with blue only in its cracks.
- **The eagle.** Each wing moves on its own, the hands flex, and glides are joined by short runs of wingbeats.

![Twelve moments of the same glide, before and after](eagle-glide-before-after.webp)

One fault from the old game is also fixed: if a phone took the graphics away and gave them back, the last lighting steps could stay off until a reload. Losing and restoring the graphics in Lofoten now returns the full picture.

## What still looks like a game

- **Keene:** parked cars and shop fronts are plain models, and some flat roofs look like stretched photographs.
- **Near trees:** at wingtip distance the spruces look alike, and some foliage reads as flat pieces.
- **Alaska:** the front of the ice is still shallow, and the low ground is evenly mottled.
- **Dixville Notch:** the slab across the road is softer and browner than the near wall.
- **Crater Lake:** the trees along the far ridge are light green and evenly spaced, and a hemlock may change shape as you close in.
- **Switzerland:** by the falls, one stretch of the near shoreline is jagged.
- **Lofoten:** the far meadow shows a faint repeating pattern.
- **Moosehead:** has no yellow birch any more. The model was broken, and spruce and fir stand in its place.

## What was not checked

- **Frame rate has not been measured on a real computer or phone.** The pictures come from a machine without a graphics card. Near trees and the lighting steps both cost more than before.
- These are still pictures at two views a world. Other launches and motion need a person to fly them.
- The side-by-side browser check (`tools/check_landscape_flights.cjs`) could not run here. The old build alone took longer to load than its time limit.
- `tools/check_lodge_grounds.cjs` fails on Alaska, exactly as it does in 0.42.2. The other checks that run without a browser pass.
- The eagle strip is from the first round of this work. The wings were refined again afterwards.
