# Moosehead Lake forest in motion

Randy saw artificial-looking trees appear during flight in private build 0.41.0. The comparison follows the same camera and eagle in 0.41.0 and 0.41.1, then moves the camera through the woods and back along the same path. [Watch both flights](moosehead-motion.mp4)

![The same Moosehead Lake view with the earlier rounded crowns and the new mixed woodland, followed by the same foreground at full pixel size](moosehead-comparison.webp)

The earlier forest chose individual trees from a camera-dependent triangle allowance and changed the mesh when the tree’s rank or the block’s detail changed. Its native tree cards also disappeared at a hard distance. The replacement keeps the same fixed layers of a maple, beech, birch, aspen, spruce, fir or pine along the approach. Actual tree crowns and open spaces remain visible through the layers. Nearby native trees take over gradually. The detail and colour follow the game’s regional forest observations. [Source specimens](../../tools/woodland-models.json) · [Woodland renderer](../../game/woodland.js)

The diagnostic renders each camera position immediately before and after refreshing woodland at that identical position. The Moosehead path contains 144 camera poses and crosses four 320-metre streaming cells. In 0.41.0 we counted 912 changes in nearby visible detail-tree membership or model, summed across the frames. In 0.41.1 we counted zero. At the worst individual refresh the earlier frame changed 987 of 82,944 sampled pixels by more than 32 RGB levels. The new frame changed 12. An extra render without an update changed zero pixels by that threshold in both versions. This measures abrupt refresh changes on this path. Gradual foliage transitions and the motion of the landscape remain visible. [Frame-by-frame measurements](moosehead-motion.json) · [Reproducible test](../../tools/check_woodland_transitions.cjs)

