# Aerie 0.40.1 private flight review

At Moosehead Lake, openings in the forest now run between groups of trees of different heights. In Yosemite, the valley canopy climbs the shaded slope and gives way to exposed granite. The eagle still flies over the same water and reflections. The clearest comparison with the first private landscape build is the two-flight sheet below.

[Moosehead Lake and Yosemite Valley before and after the forest update](frames/forest-flights.webp)

## Fly and compare

- [Compare all 13 destinations](compare.html). Download the HTML and open it locally. Choose **Compare with** to switch between the original 0.39.0 flight and the first private 0.40.0 landscape pass. Each comparison uses the same camera and eagle position.
- [Watch 19 seconds of matched flight](flight-comparison.mp4). Lofoten, Yosemite and Horseshoe Bend replay the same 288 camera positions in both builds. The labels sit outside the game pictures.
- [Mountain flights](frames/mountains.webp), [lake and basin flights](frames/water.webp), [forest and coastal flights](frames/forest.webp). The earlier 0.39.0 flight is on the left of each sheet.
- Each destination in the gallery includes a north-up aerial or satellite photograph with the camera position and direction marked. Twelve also include a field photograph. Lac Berté links to the local outfitter’s on-site photographs beside the registered satellite view. The photographers used different stations, seasons and weather from the flights. [Photographers, survey sources and licences](photograph-sources.json)

## What changed in the flight

All 13 landscapes use geographically registered imagery. Ten popular approaches have finer aerial detail. Three mountainous regions have more detailed ridge geometry. Field photographs supply visible rock structure at Reinefjorden and Tunnel View. Their projected contrast follows the game’s lighting across the edges of the photographed area.

The revised forest combines full-length photographed trees with aerial views of individual crowns. As the eagle looks down, the branch profile gives way to the crown top. Regional canopy-height estimates drive the height, spacing and gaps in the larger stands. The existing WorldCover classification checks inferred placements, along with the game’s ice, water and shoreline geometry. At Horseshoe Bend this removes false tree returns from the river overlook. Where a tree already exists in the flight, its detailed near model retains its position and interactive branches. The land receives shade traced from tree heights and terrain toward the local light. The tree heights are modeled estimates. Individual tree and species placements are representative. [Regional height measurements](../../tools/forest-height-sources.json) · [Crown photographs and locations](../../tools/forest-crown-sources.json) · [Regional imagery and elevations](../../tools/landscape-sources.json) · [Placement regression checks](../../tools/check_forest_placement.cjs)

The photographs expose differences that are still visible. At Moosehead the nearest tree outlines can repeat. The close low-poly rock shapes at Dixville and the visible layers of terrain in some distant views still read as game geometry. The gallery includes the night flight at Acadia and the exposed desert at Horseshoe Bend alongside the wooded destinations.

## Flight and performance measurements

The previous build was the 0.39.0 merge of the high-cirrus sky (#151), at 03264ff. The first private landscape build was f30df4e. The playable source of 0.40.1 is [0733e004](https://github.com/TheComplianceAide/aerie-eagle-flight/tree/0733e004ffcb14c918aea54d135558b10df9adce). All captures started through the normal world and departure menus. The benchmark then held simulation time, replayed 75 fixed steps of 1/30 second, and restored the earlier camera and eagle pose for both frames. The moving comparison also restores each frame’s recorded camera and eagle pose.

Desktop captures ran at 1280 × 720. Touch emulation ran at 844 × 390 on the same RTX 4060 Ti. Each build rendered 12 synchronized frames per destination with water reflections enabled. The median desktop world took 4.8 ms in 0.39.0 and 5.2 ms in 0.40.1. The touch-emulation comparison was 3.7 ms and 4.8 ms. These measurements exclude simulation, loading, network transfer and physical phone GPU limits.

| Destination | Desktop, 0.39.0 → 0.40.1 (ms) | Touch emulation, 0.39.0 → 0.40.1 (ms) |
| --- | ---: | ---: |
| Reinefjorden, Lofoten | 4.7 → 5.2 | 2.8 → 11.9 |
| Yosemite Valley | 8.2 → 5.0 | 2.9 → 3.6 |
| Horseshoe Bend | 8.2 → 6.1 | 3.2 → 4.8 |
| Lake Winnipesaukee | 7.7 → 8.8 | 6.2 → 13.8 |
| Oeschinen Lake | 4.2 → 4.8 | 6.8 → 6.0 |
| Yellowstone | 2.5 → 4.6 | 2.2 → 3.3 |
| Mendenhall Glacier | 5.4 → 6.7 | 4.3 → 7.2 |
| Crater Lake | 3.4 → 3.8 | 4.6 → 2.7 |
| Dixville Notch | 4.8 → 5.4 | 3.7 → 4.0 |
| Lac Berté | 3.6 → 4.0 | 3.5 → 5.2 |
| Moosehead Lake | 5.5 → 6.1 | 3.8 → 4.2 |
| Surry Mountain Lake | 5.4 → 6.2 | 4.3 → 8.5 |
| Acadia National Park | 3.2 → 4.0 | 2.4 → 3.2 |

All 26 principal candidate flights entered play with a working WebGL context and loaded their regional imagery, canopy heights and tree portraits. Lofoten, Oeschinensee and Yellowstone completed alternate departures. The private HTTP player and standalone player launched and flew without the capture harness. The standalone player also entered all 13 worlds with HTTP blocked and consumed the expected embedded assets. Both players loaded the surveyed granite at the Lower Yosemite Fall footbridge. The gallery decoded 39 matched game frames, 13 aerial surveys and 12 field photographs. Both comparison baselines and the keyboard divider worked. [Per-flight diagnostics, camera checksums and gallery checks](checks.json)

The browser retained driver shader notices in the diagnostics. Stock tree portraits were missing from the earlier source checkout in Acadia and Oeschinensee. The private player includes the original twelve shipped plates. Removing the optional landscape pack exercised the original terrain fallback. The automated close-tree check decoded 704 detailed trees and shrubs across the eleven regions that supply those meshes. Physical phone hardware was not tested. [Original tree portrait sources](hosted-tree-plates.json) · [Capture tool](../../tools/check_landscape_flights.cjs) · [Standalone flight checker](../../tools/check_offline_flights.cjs)

The public player returned 0.38.0 on December 1. This work is on the Aerie draft branch and in the private playable file. Public Aerie production remains gated. The change is confined to Aerie’s local desktop, touch and portable game builds. ComplianceAide commercial, staging, Government, MSP and MCP services are outside its scope. No paid assets or metered generation were used.
