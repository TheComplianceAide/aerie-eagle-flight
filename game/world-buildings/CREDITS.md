# Building scenery

The architecture loads locally with the selected world. Three-dimensional building detail combines mapped footprints and surveyed surfaces with modeled exterior elements. Individual windows, floor counts, gables and wall finishes are reconstructions unless identified as measured in the regional notes.

## Settlement and visitor footprints

The footprint coordinates derive from [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/). The record identifier in each district JSON is its OSM way ID. The distributable settlement footprint data in this directory retain that license. Tile boundaries follow the game’s native geographic reference for each region.

The district image tiles for Maine, California, Oregon, New Hampshire and Arizona use [USDA National Agriculture Imagery Program imagery via USGS](https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer). Their ground elevation grids use the [USGS 3D Elevation Program](https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer). The Swiss settlement tiles use [SWISSIMAGE, Federal Office of Topography swisstopo](https://www.swisstopo.admin.ch/en/orthoimage-swissimage), supplied by its public map service. The campground tent and roof silhouettes, hangar doors, storefronts, dormers and typical joinery are interpretations on those mapped structures.

## Mendenhall and Horseshoe Bend

The Mendenhall visitor-center footprint is OSM way 227450525. Its curved lake-facing glazing and cast-concrete exterior draw on the [Forest Service architectural history](https://npshistory.com/publications/usfs/em-7310-8/chap2.htm). Bedrock elevations use USGS 3DEP. The photographed floor and sampled roof use the [City and Borough of Juneau 2013 colorized lidar served by NOAA](https://portal.opentopography.org/noaaDataset?noaaID=4813) and identified in the game's Steep Creek survey source manifest. The adapted window strip in mendenhall-window-band.webp is a cropped and rectified portion of [Mendenhall Visitor Center by Reywas92](https://commons.wikimedia.org/wiki/File:Mendenhall_Visitor_Center.JPG), distributed under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). Exterior bay divisions are modeled. The Horseshoe Bend complex reproduces mapped building footprints and the [two shade structures along the park trail](https://www.nps.gov/thingstodo/take-a-stroll-to-horseshoe-bend-overlook.htm). Roofs, benches and service doors are modeled.

## Individual architecture and regional assets

- [Eastern building measurements, roof imagery and exterior materials](eastern/SOURCES.md)
- [Western building surveys and photographs](western/SOURCES.md)
- [Landmark architecture, adapted photographs and private review material](architecture/SOURCES.md)
- [Hamnøy historic harbor and roof survey](hamnoy/SOURCES.md)
- [Lucknow elevation and imagery source hashes](lucknow/site.json). Exterior dimensions follow New Hampshire GRANIT lidar, USGS bare earth, NAIP imagery, and the National Historic Landmark documentation for Lucknow referenced in the estate survey.
- The Yosemite Valley Chapel uses its mapped footprint and the [National Park Service description and photographs](https://www.nps.gov/places/000/yosemite-chapel.htm). The roof, tower and glazing use generated materials.
- Old Faithful Inn uses the game's mapped exterior and the NPS historic structure report. Its log porch, roof outline and rows of dormers are modeled. [Yellowstone National Park, Old Faithful Inn](https://www.nps.gov/yell/planyourvisit/lodging.htm)

The Lac Berté exterior includes small material crops from the private family reference used for the local review. Public redistribution rights for those crops have not been established.
