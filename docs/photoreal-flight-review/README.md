# Photoreal pass across all thirteen worlds

The aim: every world looks like a photograph wherever you fly in it, and the eagle stops flying like a toy. This folder holds the evidence. Nothing here is released: the live game is unchanged.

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

- **Every world:** the closest ground and slopes turn soft or streaky when you fly very low.
- **The eagle:** the head is too round with little neck, and the tail looks ribbed up close.
- **Keene:** a strip of ground below the dam glows orange, near leaves look smeared sideways, some riprap is too blue, and far buildings and parked cars are plain.
- **Yosemite:** the meadow is blotchy yellow in places.
- **Alaska:** the gaps in the ice front are too blue, and the low ground has flat streaks in the middle distance.
- **Switzerland:** yellow patches sit on the slope above the eastern cliff, near slopes smear in places, and the river delta is dim.
- **Horseshoe Bend:** the flat land far beyond the rim still looks smooth.
- **Lofoten:** the light is a little pink, and one near slope is streaked.
- **Yellowstone:** the cone of Old Faithful is faint from the launch, and the inn's east wing is too red in evening sun.
- **Dixville Notch:** the nearest wall is smooth, and the hotel windows are flat.
- **Crater Lake:** the near slope is a blotchy orange and black when you fly low.
- **Moosehead:** boulders right beside the camera can show broken patches, and near birches are a little grainy.
- **Lac Berté:** the shore stones are flat and bluish.
- **Acadia:** the cracks in the granite run too parallel.

## What was not checked

- **Frame rate has not been measured on a real computer or phone.** The pictures come from a machine without a graphics card. Near trees and the lighting steps both cost more than before.
- Pictures cover a few views a world. Recorded flights cover Horseshoe Bend, Crater Lake, Switzerland and Yellowstone, from builds before the last fixes. Other launches need a person to fly them.
- Some late changes were seen only in test pictures, not in the full game: Yellowstone's cabins, inn and geyser cone, the newest ground in Alaska and Horseshoe Bend, Lac Berté's cloud shade, and Yosemite's oaks.
- The picture sheets above are from an earlier stage of this branch.
- The side-by-side browser check (`tools/check_landscape_flights.cjs`) could not run here. The old build alone took longer to load than its time limit.
- `tools/check_lodge_grounds.cjs` fails on Alaska, exactly as it does in 0.42.2. The other checks that run without a browser pass.
- The eagle strip is from the first round of this work. The wings were refined again afterwards.
