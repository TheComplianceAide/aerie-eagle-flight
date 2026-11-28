# Lower Yosemite Fall Footbridge

The dry cliff and creek material includes parts of the National Park Service photograph of Lower Yosemite Fall from the viewing area, credited by NPS to C. Jacoby. The source frame was cropped, masked and partly de-lit. A bridge-constrained camera fitted the falling sheet's surveyed release and impact points. Only rock with a compatible sightline and first surface depth receives that photographic projection. Two other dry-rock samples represent uncovered rock on nearby facets. Their individual cracks are inferred. [NPS field photograph and site description](https://www.nps.gov/places/000/yosemite-falls.htm).

The close mineral detail uses the National Park Service sample of Half Dome Granodiorite published by the U.S. Geological Survey. The USGS record explicitly marks it public domain. The crop excludes the penny, arrows and labels. The sample represents local granitic minerals. It does not identify the formation of every creek boulder. [USGS photograph and rights](https://www.usgs.gov/media/images/granite-rock-yosemite).

No claim to original U.S. Government works. [National Park Service ownership notice](https://www.nps.gov/aboutus/disclaimer.htm).

## Laser and aerial sources

- National Center for Airborne Laser Mapping for Greg Stock and the National Park Service. *Yosemite, CA: El Portal, Mariposa Grove, Yosemite Canyon & Tuolumne Meadows*, September 2006. Distributed by OpenTopography. NSF EAR-1043051. Local return neighborhoods were clipped and registered. [Dataset](https://doi.org/10.5069/G9GQ6VP3), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- National Center for Airborne Laser Mapping for Valerie Zimmer, University of California, Berkeley. *Yosemite National Park, CA: Rockfall Studies*, August 6, 2010. Distributed by OpenTopography. NSF EAR-1043051. Counterpart clipped neighborhoods were fitted to compare independent local surface orientations, reject weak agreement, and locate persistent exposed rock highs. The modeled small fragment silhouettes use those observations and the game's existing dry ground. [Dataset](https://doi.org/10.5069/G9D798B8), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- U.S. Geological Survey. California Yosemite National Park 2019 D19, 1 m bare-earth elevation. The site crop provides terrain relief and a first-surface depth test for photographic registration. [Source elevation tile](https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1m/Projects/CA_YosemiteNP_2019_D19/TIFF/USGS_1M_11_x27y419_CA_YosemiteNP_2019_D19.tif).
- U.S. Department of Agriculture. California 2022 National Agriculture Imagery Program, four bands at 60 cm. Local near-infrared and visible bands help distinguish exposed alluvium from vegetation. No private orthophotography or map tile imagery is included. [USDA NAIP](https://www.fsa.usda.gov/resources/programs/national-agriculture-imagery-program).

## Method

Wan, Han, Zhai and Gan (2026) separated vegetated rock slopes and used point neighborhoods to extract discontinuity orientations. This implementation independently combines aerial NDVI, two registered laser surveys and local plane fitting. No trained weights or paper assets are included. Its 2006 and 2010 samples support 6,073 of the original 18,064 creek rock vertices above a 0.25 confidence threshold. Fragment silhouettes and surface material between observations are inferred. [Remote Sensing paper](https://doi.org/10.3390/rs18020357).

Stock et al. (2011) combined photographic and laser imaging on granitic faces in Yosemite Valley. This private field uses only an oblique public photograph and bare-earth survey and cannot recover overhangs or exact hidden joints. [USGS paper](https://www.usgs.gov/publications/high-resolution-three-dimensional-imaging-and-analysis-rock-falls-yosemite-valley).
