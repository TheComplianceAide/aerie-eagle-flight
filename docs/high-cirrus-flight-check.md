# Photographed cirrus flight check

December 1, 2026. All 13 destinations opened from the flight menu and rendered the new cloud photograph in desktop Chrome and Chrome touch emulation. The Lofoten sunset shows ice filaments over the fjord and in its planar water reflection. Acadia's night sky shows stars through a dimmer veil. The Crater Lake storm shelf and Lac Berté rainbow remain in front of the cirrus. [Matched pictures of all 13 worlds](media/high-cirrus-flights.webp)

## Source and builds

The cloud density comes from a CC0 photograph of cirrus taken in Indiana by Shocksingularity. The 59,432-byte file repeats with each world's wind. Daylight and moonlight use the world's light direction. [Source photograph](https://commons.wikimedia.org/wiki/File:Cirrus_clouds_on_a_sunny_day.jpg)

The comparison uses Aerie 0.38.1 at `0fc5e3cc53` and the 0.39.0 graphics commit `8e592b9907`. The November 28 merges added surveyed low-flight scenery and photographed cliff faces. The November 24 merge reduced lake and terrain drawing costs. [Surveyed scenery](https://github.com/TheComplianceAide/aerie-eagle-flight/pull/148) · [Low cliff scenery](https://github.com/TheComplianceAide/aerie-eagle-flight/pull/149) · [Lake frame times](https://github.com/TheComplianceAide/aerie-eagle-flight/pull/145)

## Matched flights

Each pair renders the previous and updated sky from the same eagle position, camera and simulation time in the same loaded scene. The previous sky runs the weather code from the base commit, with the same regional optics and precipitation. Both views redraw the planar mirror where present. The columns report the share of the entire frame where at least one 8-bit RGB channel changed by 8 levels or more.

| World | Departure ID | Desktop, 1120 × 630 | Touch, 844 × 390 |
| --- | --- | ---: | ---: |
| Acadia | `lake` | 7.7% | 7.7% |
| Mendenhall Glacier | `spray` | 17.6% | 18.3% |
| Horseshoe Bend | `lake` | 19.6% | 20.8% |
| Crater Lake | `lake` | 4.3% | 5.0% |
| Dixville Notch | `dawn` | 28.1% | 26.7% |
| Lac Berté | `rainbow` | 51.6% | 53.3% |
| Lofoten | `lake` | 30.4% | 30.9% |
| Moosehead Lake | `lake` | 25.0% | 26.2% |
| Surry Mountain Dam | `lake` | 22.6% | 21.8% |
| Oeschinen Lake | `lake` | 19.8% | 17.2% |
| Lake Winnipesaukee | `mount-major` | 30.7% | 29.7% |
| Yellowstone | `faithful` | 22.5% | 22.0% |
| Yosemite Valley | `lake` | 23.1% | 19.6% |

## Playback and limits

- Windows Chrome 159.0.8154.34 used the NVIDIA GeForce RTX 4060 Ti and ANGLE/D3D11. All 26 flights loaded the 1024 × 512 texture and returned WebGL `NO_ERROR` after capture. Touch checks used a coarse pointer and the game's mobile scenery path. Physical iPhone and Safari performance remain unmeasured.
- An ordinary Lofoten flight in the source build ran with the new photo, outside the comparison harness. With the photo request deliberately failed, Mount Major and Acadia both opened, rendered their existing sky and emitted the fallback warning.
- The standard offline builder embedded the exact photo and weather script. A standalone Lofoten flight consumed the embedded photo and flew with web requests blocked. The offline shell also logged missing join-page styles, scripts and manifest, and an invalid URL in ancillary JavaScript. Offline verification covers the Lofoten flight.
- Acadia requested a missing optional veteran-tree image, `canopy-data/veterans/acadia.webp`, on desktop and touch. The same 404 occurred with the previous sky, and the tree code kept its fallback. [Existing tree loader](https://github.com/TheComplianceAide/aerie-eagle-flight/blob/0fc5e3cc53/game/veteran-trees.js#L133)
- The public play page returned `application-version=0.38.0` and `range-loader.js?v=0.38.0` during verification. Its response body had SHA-256 `828fa178857aacf2152bc4566a9e05479a55837d204a80f7aaa3e592c57a1e3b`. Production promotion requires owner approval. [Public game](https://playaerie.com/?play=1)
