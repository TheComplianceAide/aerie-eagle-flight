# Aerie landscape flight review

Aerie 0.40.0 changes the land visible from ordinary flight across all thirteen destinations. Reinefjorden and Yosemite Valley use photographs registered to visible mountain faces. Ten principal approaches resolve the local aerial survey at approximately 1.7–2.2 metres per desktop pixel. Foliage uses the existing tree locations, with shaded crowns and close survey colour. The recorded water reflections remain in the flight renderer.

Randy’s original feedback concerned the whole frame. The shaded wall on the right in Reinefjorden now shows rock and gullies. At Mount Major and Yosemite, some nearby trees still show repeated silhouettes. Whole-scene photorealism remains a visual judgment.

## Matched flights

Open the sheets at full size to compare the same camera across every destination. The previous build is on the left. The review build is on the right.

- [Reinefjorden, Yosemite, Horseshoe Bend and Mount Major](frames/mountains.webp)
- [Oeschinen Lake, Yellowstone, Mendenhall, Crater Lake and Dixville Notch](frames/water.webp)
- [Lac Berté, Moosehead, Surry and Acadia](frames/forest.webp)
- [19-second matched flyover of Reinefjorden, Yosemite Valley and Horseshoe Bend](flight-comparison.mp4)
- [All thirteen flights with a comparison slider and the two field photographs](compare.html). Download the HTML and open it in a browser. It works offline.

The Reinefjorden field photograph was made at Reinebringen by Siegfried Rabanser. The Yosemite field photograph was made from Tunnel View by NPS photographer C. Jacoby. Their time of day and weather differ from the flights. [Reinebringen photograph and licence](https://commons.wikimedia.org/wiki/File:Blick_vom_Reinebringen.jpg) · [NPS Tunnel View photograph](https://www.nps.gov/places/000/tunnel-view.htm)

## Flight and rendering checks

The previous build was main at 03264ff, the merge of #151. The landscape rendering is at 3b29e8c and the complete playable source is at 5d59a5b. The runtime game files in the previous capture match that main revision. Both builds launched through their menu. The comparison replayed 75 fixed 1/30-second steps, then copied the previous camera, field of view, and eagle pose into the updated shot. Comparison frames are the WebGL canvas as rendered by each build. The gallery adds labels outside the pictures.

The desktop run used 1280 × 720. The touch run used 844 × 390 with Chrome mobile and coarse-pointer emulation on the same RTX 4060 Ti. Twelve synchronized redraws, with reflections enabled, were timed per build and world after warm-up. These are render times in milliseconds. They exclude simulation, network and first-load work. Across worlds the median of desktop world medians was 4.2 ms before and 4.8 ms after. Physical phone frame rates and memory limits require device testing.

| Destination | Desktop, previous → updated (ms) | Touch emulation, previous → updated (ms) |
| --- | ---: | ---: |
| Reinefjorden, Lofoten | 3.0 → 4.8 | 2.8 → 2.5 |
| Yosemite Valley | 4.2 → 4.7 | 2.9 → 3.5 |
| Horseshoe Bend | 4.5 → 5.5 | 3.2 → 3.5 |
| Lake Winnipesaukee | 7.7 → 7.6 | 6.2 → 6.0 |
| Oeschinen Lake | 4.2 → 4.6 | 6.8 → 3.7 |
| Yellowstone | 2.5 → 4.1 | 2.2 → 2.2 |
| Mendenhall Glacier | 5.4 → 6.0 | 4.3 → 4.2 |
| Crater Lake | 3.4 → 3.7 | 4.6 → 3.2 |
| Dixville Notch | 4.8 → 5.4 | 3.7 → 3.6 |
| Lac Berté | 3.6 → 3.8 | 3.5 → 3.2 |
| Moosehead Lake | 5.5 → 6.2 | 3.8 → 4.3 |
| Surry Mountain Lake | 5.4 → 5.8 | 4.3 → 4.5 |
| Acadia National Park | 3.2 → 3.3 | 2.4 → 2.7 |

All 26 principal candidate flights entered play and reported a valid WebGL context. Reinefjorden, Oeschinen Lake and Yellowstone also completed alternate departures. Both the private player and the standalone HTML flew Lofoten without test instrumentation. The standalone player also flew each of the 13 worlds with HTTP blocked, consumed the expected survey assets and reported no failed requests. Both players loaded the surveyed rock at Lower Yosemite Fall when the eagle flew to the footbridge. The interactive gallery was tested with all 26 gameplay frames, both field photographs and its keyboard-operated comparison slider. [Diagnostics, timings and frame digests](checks.json)

The public player returned version 0.38.0 when probed on December 1. Removing the candidate’s optional landscape pack exercised its original-survey fallback. The previous source build lacked some tree portraits referenced in Acadia and Oeschinen Lake. The private build includes the twelve original plates recovered from the shipped game. Driver shader information messages appeared in the previous and updated flights and are retained in the diagnostics. [Original tree portraits and checksums](hosted-tree-plates.json)

The cross-build capture and benchmark can be repeated with the previous checkout’s game directory, a persistent QA browser profile and an output directory. The offline checker opens the standalone player and enters the same launch menu with network access blocked. [Capture and benchmark tool](../../tools/check_landscape_flights.cjs) · [Standalone flight checker](../../tools/check_offline_flights.cjs)

## Source and scope

The Aerie review build and its portable player are the affected surfaces. Public Aerie production is gated. ComplianceAide commercial, staging, Government, MSP and MCP services are outside this game change. No paid assets or metered generation services were used.

The input record contains the data URLs, hashes, bounds, resolutions and derived output hashes by destination. The credits set out the individual image licences. [Survey source record](../../tools/landscape-sources.json) · [Game credits](../../game/credits.txt)
