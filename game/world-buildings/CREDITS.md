# Building scenery

The architecture loads locally with the selected world. Three-dimensional building detail combines mapped footprints and surveyed surfaces with modeled exterior elements. Individual windows, floor counts, gables and wall finishes are reconstructions unless identified as measured in the regional notes.

## Settlement and visitor footprints

The footprint coordinates derive from [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/). The record identifier in each district JSON is its OSM way ID. The distributable settlement footprint data in this directory retain that license. Tile boundaries follow the game’s native geographic reference for each region.

The district image tiles for Maine, California, Oregon, New Hampshire and Arizona use [USDA National Agriculture Imagery Program imagery via USGS](https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer). Their ground elevation grids use the [USGS 3D Elevation Program](https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer). The Swiss settlement tiles use [SWISSIMAGE, Federal Office of Topography swisstopo](https://www.swisstopo.admin.ch/en/orthoimage-swissimage), supplied by its public map service. The campground tent and roof silhouettes, hangar doors, storefronts, dormers and typical joinery are interpretations on those mapped structures.

## Mendenhall and Horseshoe Bend

The Mendenhall visitor-center footprint is OSM way 227450525. Its curved lake-facing glazing and cast-concrete exterior draw on the [Forest Service architectural history](https://npshistory.com/publications/usfs/em-7310-8/chap2.htm). Bedrock elevations use USGS 3DEP. The photographed floor and sampled roof use the [City and Borough of Juneau 2013 colorized lidar served by NOAA](https://portal.opentopography.org/noaaDataset?noaaID=4813) and identified in the game's Steep Creek survey source manifest. The adapted window strip in mendenhall-window-band.webp is a cropped and rectified portion of [Mendenhall Visitor Center by Reywas92](https://commons.wikimedia.org/wiki/File:Mendenhall_Visitor_Center.JPG), distributed under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). Exterior bay divisions are modeled. The Horseshoe Bend complex uses mapped building footprints. The City of Page photographs its parking-lot shades and attended fee plaza. Additional shade structures stand along the walking trail. [City of Page budget, p. 166](https://cityofpage.org/wp-content/uploads/2023/12/FY2021-Budget-Document-Final.pdf#page=166) · [National Park Service trail guide](https://www.nps.gov/thingstodo/take-a-stroll-to-horseshoe-bend-overlook.htm)

## Individual architecture and regional assets

- [Keene school, inn and church](keene-relations/SOURCES.md)
- [Eastern building measurements, roof imagery and exterior materials](eastern/SOURCES.md)
- [Western building surveys and photographs](western/SOURCES.md)
- [Landmark architecture, materials and reference sources](architecture/SOURCES.md)
- [The Ahwahnee, Yosemite](ahwahnee/SOURCES.md)
- [The Acadia Hotel, Bar Harbor](acadia-hotel/SOURCES.md)
- [Skaters Cabin, Mendenhall](skaters/SOURCES.md)
- [Hamnøy historic harbor and roof survey](hamnoy/SOURCES.md)
- [Lucknow elevation and imagery source hashes](lucknow/site.json). Exterior dimensions follow New Hampshire GRANIT lidar, USGS bare earth, NAIP imagery, and the National Historic Landmark documentation for Lucknow referenced in the estate survey.
- The Yosemite Valley Chapel uses its mapped footprint and the [National Park Service description and photographs](https://www.nps.gov/places/000/yosemite-chapel.htm). The roof, tower and glazing use generated materials.
- Old Faithful Inn uses the game's mapped exterior and the NPS historic structure report. Its log porch, roof outline and rows of dormers are modeled. [Yellowstone National Park, Old Faithful Inn](https://www.nps.gov/yell/planyourvisit/lodging.htm)

The Lac Berté cabin uses original generated sheet, spruce, screen and ground materials. A historical reference informed its exterior shape.

The trailhead building at Horseshoe Bend uses OpenStreetMap relation 14724253. Its two exterior ways form one 70.9 m² footprint. The entrance, fittings and height are architectural estimates. [Mapped footprint](https://www.openstreetmap.org/relation/14724253).

The Surry gatehouse uses the existing measured footprint, native granite sample, stone window surrounds and reconstructed masonry courses. The Army Corps of Engineers identifies its granite construction. [Surry Mountain Lake project](https://www.nae.usace.army.mil/Missions/Civil-Works/Flood-Risk-Management/New-Hampshire/Surry/).

Old Faithful Inn’s cedar shakes and diamond sash use perspective-corrected details from Jim Peaco’s July 2013 National Park Service photograph. The projecting ridge logs, recessed dormers and eight flagpoles follow the park’s exterior photographs. Pole heights and cloth shapes are estimates. Both images are listed as public domain in the NPS archive. [Close exterior photograph](https://npgallery.nps.gov/AssetDetail/56a85afb-155d-451f-679e-6009015fc5bf). [North elevation](https://npgallery.nps.gov/AssetDetail/56434473-155d-451f-6778-10c7dbb0ab83).

### Measured settlement roofs

The Bar Harbor roof reconstruction matches 227 OpenStreetMap footprints to returns from the 2021 USGS MidCoast Maine survey. Roof shapes, wall tops and flight clearance use the resulting triangles. Tree cover, discontinuous returns or an uncertain fit can prevent a reconstruction. Window placement and the light visible through individual panes are architectural estimates. The sixteen illuminated sash patterns use original generated artwork. [USGS survey](https://s3-us-west-2.amazonaws.com/usgs-lidar-public/ME_MidCoast_1_2021/ept.json)

The Oeschinensee reconstruction fits 82 OpenStreetMap footprints to roof planes from the 2020 swissBUILDINGS3D 2.0 editions. Heights use swissALTI3D bare-earth elevations. Geodata © Swiss Federal Office of Topography swisstopo, with footprint data © OpenStreetMap contributors. [2020 roof survey, east tile](https://data.geo.admin.ch/ch.swisstopo.swissbuildings3d_2/swissbuildings3d_2_2020-03_1248-31/swissbuildings3d_2_2020-03_1248-31_2056_5728.dxf.zip) · [2020 roof survey, west tile](https://data.geo.admin.ch/ch.swisstopo.swissbuildings3d_2/swissbuildings3d_2_2020-10_1247-42/swissbuildings3d_2_2020-10_1247-42_2056_5728.dxf.zip) · [2025 terrain sample](https://data.geo.admin.ch/ch.swisstopo.swissalti3d/swissalti3d_2025_2619-1149/swissalti3d_2025_2619-1149_2_2056_5728.tif) · [OpenStreetMap licensing](https://www.openstreetmap.org/copyright)

## Camp buildings, visitor facilities and villages

- The entrance at Horseshoe Bend has three transaction booths, a shared canopy, lanes and curb islands. The Page city budget documents the booths and five double-vault restroom buildings. Roof shapes and road alignment use the game's orthophoto and OSM footprints. Kiosk dimensions, signals, stairs and detailed fittings are reconstructions. The two single-post shades in the parking area are separate from the trail pavilions. [City of Page budget, p. 166](https://cityofpage.org/wp-content/uploads/2023/12/FY2021-Budget-Document-Final.pdf#page=166)
- The steps at Mendenhall follow the existing mapped stair alignments and local terrain. The observation gallery, stone piers, step widths and fittings are modeled from photographs. The adapted masonry texture `mendenhall-foundation.webp` uses a cropped and tiled portion of Joe Mabel's August 2023 photograph under CC BY-SA 4.0. The adapted siding texture `mendenhall-gallery-cladding.webp` uses a cropped and tiled portion of Reywas92's photograph under CC BY-SA 3.0. Each adaptation retains its source license. [Mabel photograph](https://commons.wikimedia.org/wiki/File:Mendenhall_Glacier_Visitor_Center_01.jpg) · [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) · [Reywas92 photograph](https://commons.wikimedia.org/wiki/File:Mendenhall_Visitor_Center.JPG) · [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) · [Forest Service site access](https://rosap.ntl.bts.gov/view/dot/8943/dot_8943_DS1.pdf#page=14)
- [Reine village and Sakrisøy fishing cabins](western/NORWAY.md)
- [Yosemite camps, Munson Valley housing and the Old Faithful Lodge cabins](districts/PARKS.md)
- [New England roof and window reconstruction](eastern/NEIGHBORHOODS.md)
- [St. Saviour’s crossing tower in Bar Harbor and the Underbärgli hut and shed](districts/ACADIA-SWISS.md)
