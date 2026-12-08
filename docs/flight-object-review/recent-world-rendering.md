# How other teams are rendering realistic worlds

Randy’s Chrome profile showed these posts on X during a search at approximately 23:06 UTC on December 1, 2026. Each post below falls within the preceding 48 hours. The timestamps are the publication times shown by X.

| Published (UTC) | What the creator showed | How it informed Aerie |
| --- | --- | --- |
| Dec 1, 19:29 | AK linked the *Ace Combat 8* developers’ Unreal Fest Tokyo presentation. The developers describe streaming detailed geometry in a 100 × 100 km flight environment and managing the cost of shadows. | Aerie chooses rock and tree geometry by its size on the player’s screen. Foreground objects have a silhouette that changes during a bank. Farther away, fewer triangles describe the same form. [X post](https://x.com/andkalysh/status/2127847456566300826) · [Original developer presentation](https://www.docswell.com/s/EpicGamesJapan/ZJWJ4V-2026-12-01-154627) |
| Nov 30, 01:00 | DEXTUNE demonstrated Reall3dViewer. Its maintainers describe preset detail levels and streaming large Gaussian-splat scenes in Three.js. | Only the two rock models needed by the chosen region are opened, with the same source meshes shared by many placements. The browser measurements in this review are from Aerie. [X post](https://x.com/dextune/status/2127205981386084827) · [Renderer and documentation](https://github.com/reall3d-com/Reall3dViewer) |
| Nov 30, 20:01 | Ryan demonstrated a captured forest relit across a day-to-night cycle in Blender. The video shows the appearance from different lighting directions. It provides no browser frame-time measurement. | Aerie’s tree branches and rock normals respond to the sun direction of their own world. [Creator’s forest demo](https://x.com/rotellatech/status/2127493220385079464) |
| Dec 1, 06:00 | 3DroneMapping showed a three-metre cross-section of a real stand, with separately identified ground returns beneath tree crowns. | Ground elevation anchors the tree roots. The canopy survey supplies heights. The additional branch structure and the rock placements are inferred. [Survey demonstration](https://x.com/3dronemap/status/2127643861845426181) |

Aerie uses triangle meshes for these trees and rocks. It uses the four CC0 rock models credited in the game and retains the existing geographic surveys. The techniques above informed the choice of geometry, streaming and lighting.
