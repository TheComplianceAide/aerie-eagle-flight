# Aerie 0.41.0 private flight review

At Moosehead Lake, the branches separate as the camera passes a 24-metre conifer. At Horseshoe Bend, the middle of a smooth canyon bank now has a broken rock face with visible ledges. The difference is clearest down low. On a wide pass the improvements are quieter, particularly over open water, and some slopes and repeated tree shapes still look computer-generated. Randy’s visual review is open.

![Three ordinary departures in both private builds](ordinary-before-after.webp)

[Watch 19.2 seconds of ordinary flight](ordinary-flights.mp4) · [Watch the three closer passes](flight-objects.mp4) · [Three matching close-up frames](objects-before-after.webp) · [Download the interactive all-world comparison](compare.html?raw=1)

[See two normal departures against the original cloud update](from-cloud-update.webp)

## Compare a whole flight

Open the downloaded HTML in a browser and drag the divider. It opens on the normal Moosehead Lake departure. **Highlight detail** marks the area to watch as the divider moves. Choose **Cloud update · 0.39.0** to see the full change since the clouds and water you saw before. Choose **Previous private build · 0.40.1** to isolate the latest 3D-object work. Every destination has three matched gameplay frames and a geo-referenced aerial or satellite photograph. Twelve have an embedded ground photograph. Lac Berté links to the outfitter’s photographs. The gallery names the photographer and licence where applicable. The field photographs come from different positions, times and weather. [Photography and licence records](../landscape-flight-review/photograph-sources.json)

In the site photographs, Mount Kineo has a nearly continuous canopy against its pale cliffs, and the sides of the Horseshoe Bend butte have long, distinct bedding lines. Aerie still shows more repetition within the trees and smoother stretches between its canyon outcrops. The Lac Berté departure looks across open water and had no detailed tree or rock inside the normal camera at the sampled moment. The shoreline and aerial reference are visible in its gallery entry.

The two movies follow the player and the nearby objects at different distances. The ordinary gameplay movie follows the eagle for 96 matched poses in each of three regions. The close movie travels around a tree at Moosehead Lake, a roughly 47-metre outcrop at Horseshoe Bend and a roughly nine-metre boulder in Yosemite Valley. Both builds use the same 36 camera positions around each subject. At the midpoint of those passes the active close meshes contained 3,830 triangles for the Moosehead tree, 8,400 for the canyon rock and 3,799 for the Yosemite boulder. On the gallery’s **Wireframe** setting you can see the actual edges of the in-game geometry. The object plate below shows the same packed assets in neutral light. [Camera paths, frame hashes and flight observations](checks.json)

![Triangle detail in the conifer and the cliff scan](mesh-detail.webp)

## What the player sees

The previous regional forest used a four-triangle, camera-facing portrait for each crown. Aerie already had individual close tree models at particular sites. Version 0.41.0 adds three-dimensional stems, limbs and foliage clusters to the regional forest and gives distant crowns a fixed shape as the eagle turns. Eight varieties cover broadleaf and conifer forms. As a tree grows on the screen it moves from a 36-, 68- or 124-triangle crown to middle detail of 488–912 triangles. Up close the models have 2,386–3,830 triangles. The renderer shares the geometry between trees. The private build reserves up to 164,000 close-tree triangles on desktop and 62,000 in the touch configuration. The Aerie client graphics changes in this draft define those performance limits. Distant tree detail is selected separately by projected size.

Exposed slopes now carry scanned cliff faces and boulders at suitable dry locations. The closest cliffs carry 8,397–8,400 triangles and the closest boulders 3,799–3,800. Each replaces its distant, simpler version as the eagle approaches. The rock follows measured terrain under its footprint, uses the scan’s surface colour and normals and supplies contact height to flight physics. Ground between exposures also uses photographed mineral colour, normals and relief. Forest cover, managed sites, ice and water affect placement. The game’s existing sky and water reflections still run during flight. [Rock models and source scans](../../tools/flight-scan-sources.json) · [Tree mesh counts](../../tools/flight-crown-forms.json) · [Art and survey credits](../../game/credits.txt)

In the ordinary Moosehead frame, 177 detailed tree crowns intersect the camera’s view. At Horseshoe Bend, 44 rock instances intersect it. These counts include instances partly or wholly hidden by foreground terrain. Terrain and forest coverage use geographically registered surveys. Individual branch layouts and rock locations are inferred, and the CC0 rock scans are representative of the material. [Recent X demonstrations and the original flight-rendering presentation](recent-world-rendering.md)

## Coverage and performance

Both versions entered play through the menu in all 13 worlds on desktop and again with touch emulation. The comparison holds time, camera, eagle position, heading and lens constant. Each destination contributed 12 synchronized, warmed redraws with reflections enabled. The median across world medians moved from 7.3 to 6.8 ms on desktop and 6.1 to 6.4 ms with touch emulation. The slowest measured desktop destination in the new build was Lake Winnipesaukee at 15.8 ms. Comparing each world to itself, the median change was +0.3 ms on desktop and +0.2 ms on the touch configuration. The per-world figures below show the variation in this run. These timings measure drawing a fixed frame on a Windows RTX 4060 Ti. Simulation, downloads and the limits of a physical phone are outside that measurement.

| Destination | Desktop, previous → updated (ms) | Touch emulation, previous → updated (ms) | Detailed trees in view | Rocks in view |
| --- | ---: | ---: | ---: | ---: |
| Horseshoe Bend | 6.0 → 6.0 | 4.7 → 5.0 | 0 | 44 |
| Moosehead Lake | 9.1 → 9.4 | 8.2 → 8.4 | 177 | 11 |
| Yosemite Valley | 6.7 → 6.8 | 5.7 → 5.5 | 167 | 17 |
| Reinefjorden | 5.4 → 5.6 | 5.5 → 4.6 | 0 | 37 |
| Oeschinensee | 7.3 → 8.5 | 6.1 → 6.5 | 0 | 25 |
| Dixville Notch | 7.6 → 9.1 | 7.2 → 8.2 | 165 | 6 |
| Mendenhall Glacier | 8.7 → 9.6 | 6.5 → 7.1 | 0 | 34 |
| Acadia National Park | 8.3 → 6.0 | 4.8 → 5.1 | 220 | 1 |
| Crater Lake | 6.0 → 6.2 | 4.9 → 4.7 | 0 | 9 |
| Lac Berté | 7.0 → 6.5 | 6.9 → 6.4 | 0 | 0 |
| Surry Mountain Lake | 10.6 → 11.3 | 8.7 → 8.9 | 213 | 1 |
| Lake Winnipesaukee | 14.9 → 15.8 | 13.2 → 15.3 | 244 | 9 |
| Upper Geyser Basin | 4.5 → 5.2 | 5.5 → 5.1 | 121 | 2 |

The ordinary-flight film also timed two consecutive game steps per sample for 96 samples at each location. Each step ran flight physics, streaming updates, HUD updates and the game renderer. GPU readback synchronized the start and end. Screenshot encoding, disk writes, startup and monitor refresh are outside this number. The table gives the median and 95th percentile of the observed per-step cost.

| Moving flight | 0.40.1 median / p95 (ms) | 0.41.0 median / p95 (ms) |
| --- | ---: | ---: |
| Horseshoe Bend | 5.0 / 6.7 | 5.1 / 6.7 |
| Moosehead Lake | 5.7 / 7.0 | 6.2 / 7.5 |
| Yosemite Valley | 4.7 / 5.8 | 5.0 / 5.8 |

All 26 principal candidate flights loaded their nine object and surface assets. Those files total 2.44–2.65 MiB per destination on desktop and 2.12–2.17 MiB on the touch path, before any HTTP compression. The complete offline player grew by 5.65 MiB compared with 0.40.1. Three alternate departures flew at Horseshoe Bend, Moosehead Lake and Yellowstone. With its regional landscape pack deliberately unavailable, Lofoten fell back to its native terrain and flew. At Moosehead Lake, individually withholding the forest geometry, cliff geometry or fractured-rock map produced a warning and still entered flight. Restoring the assets brought back the complete model set.

The local web player and the standalone player both launched through the normal controls and loaded the measured granite at Lower Yosemite Fall Footbridge. The standalone player flew all 13 destinations both with HTTP intercepted and with Chrome set offline. It confirmed consumption of the embedded graphics in both runs. In a separate connected-browser check with sound enabled and the forecast endpoint blocked, the optional live-weather request for audio failed and the flight continued. A fully offline browser uses the built-in regional weather for sound. The gallery decoded 39 ordinary gameplay images, 12 close or wireframe images, 13 aerial surveys, 12 field photographs and both videos. The game’s driver-reported shader notices are retained in the raw results, including warnings about terrain lighting and field blending. Physical iPhone and Safari hardware were untested. [Raw observations and hashes](checks.json)

## Sources and release state

The private comparison starts with [Aerie 0.40.1](../landscape-flight-review/README.md). It follows the [high-cirrus merge](https://github.com/TheComplianceAide/aerie-eagle-flight/pull/151), [close-cliff work](https://github.com/TheComplianceAide/aerie-eagle-flight/pull/149), [localized flight detail](https://github.com/TheComplianceAide/aerie-eagle-flight/pull/148) and [water-rendering changes](https://github.com/TheComplianceAide/aerie-eagle-flight/pull/145). The public game returned **0.38.0** over HTTP 200 on 2026-12-01. Aerie 0.41.0 is a private review build. The public release remains gated. The changes apply to Aerie desktop, touch and standalone. ComplianceAide commercial, staging, Government, MSP and MCP services are outside the game’s release scope.

The standalone HTML is 1,384,505,077 bytes. Its SHA-256 is `bbe2cd58b4cc11632e15aebcf0b88023376eca8c231506aa17580955d5ae5868`. The game can be reproduced from the [tested gameplay source](https://github.com/TheComplianceAide/aerie-eagle-flight/tree/bf7e6bb51bae15560a9362679418c72cf37e582f) using the repository’s offline builder. No paid assets or metered generation services were used.
