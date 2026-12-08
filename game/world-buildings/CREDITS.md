# Building scenery

The architecture loads locally with the selected world. Three-dimensional building detail combines mapped footprints and surveyed surfaces with modeled exterior elements. Individual windows, floor counts, gables and wall finishes are reconstructions unless identified as measured in the regional notes.

## Settlement and visitor footprints

The footprint coordinates derive from [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/). The record identifier in each district JSON is its OSM way ID. The distributable settlement footprint data in this directory retain that license. Tile boundaries follow the game’s native geographic reference for each region.

The district image tiles for Maine, California, Oregon, New Hampshire and Arizona use [USDA National Agriculture Imagery Program imagery via USGS](https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer). Their ground elevation grids use the [USGS 3D Elevation Program](https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer). The Swiss settlement tiles use [SWISSIMAGE, Federal Office of Topography swisstopo](https://www.swisstopo.admin.ch/en/orthoimage-swissimage), supplied by its public map service. The campground tent and roof silhouettes, hangar doors, storefronts, dormers and typical joinery are interpretations on those mapped structures.

## Mendenhall and Horseshoe Bend

The Mendenhall visitor-center footprint is OSM way 227450525. Its curved lake-facing glazing and cast-concrete exterior draw on the [Forest Service architectural history](https://npshistory.com/publications/usfs/em-7310-8/chap2.htm). Bedrock elevations use USGS 3DEP. The photographed floor and sampled roof use the [City and Borough of Juneau 2013 colorized lidar served by NOAA](https://portal.opentopography.org/noaaDataset?noaaID=4813) and identified in the game's Steep Creek survey source manifest. The adapted window strip in mendenhall-window-band.webp is a cropped and rectified portion of [Mendenhall Visitor Center by Reywas92](https://commons.wikimedia.org/wiki/File:Mendenhall_Visitor_Center.JPG), distributed under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). Exterior bay divisions are modeled. The Horseshoe Bend complex reproduces mapped building footprints and the [two shade structures along the park trail](https://www.nps.gov/thingstodo/take-a-stroll-to-horseshoe-bend-overlook.htm). Roofs, benches and service doors are modeled.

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
