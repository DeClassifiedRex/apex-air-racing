# Terrain review

Use `node scripts/terrain-review.mjs before` on the baseline revision and `node scripts/terrain-review.mjs final` on this revision to reproduce the 1080p views. Compare the original and refined world from the same surveyed positions. The original heightfields, water, flight and camera remain authoritative.

- [x] Diagnose and capture the baseline. 481² samples, 31.25 m spacing, three LODs. Medium tiles morph fully to 125 m before appearing. Smooth normals ignore morphing. A single 256² uncompressed texture provides all slopes, colour variation and roughness. Its mipmaps blur details near the ground. The 125 m horizon sweep misses local shadows. Simple faceted objects, sparse vegetation and flat contact cards expose the base mesh. Reviewed all 80 views.
- [x] Refine relief, normals, edge continuity and projected error.
- [x] Add geological features, cliffs, erosion and talus.
- [x] Source and document licensed scans.
- [x] Check PBR shading across all biomes.
- [x] Add species, understory, ground cover and wind.
- [x] Check placement, scale, shadows and lighting.
- [x] Verify predictive refinement and moving views.
- [x] Validate all routes and new geometry.
- [x] Profile GPU, CPU, streaming costs and memory.
- [x] Inspect all ten courses, refine and compare.
- [x] Run tests, build and playtest.

## Reproducing the terrain

Run `npm run bake:relief` to rebuild the visual layer from the existing survey, or pass a course ID after `--` to bake only one circuit. `npm run bake` regenerates the underlying survey and visual layers together. Validate flight clearance after a full bake. For material and model processing use the Poly Haven sources in [the manifest](../public/world/materials/LICENSES.md) under test-results/terrain. The asset script requires the catalog JSON and 2K JPEGs named by asset and channel. Models use the 1K glTF directory layout. Run `python scripts/terrain-assets.py` and `python scripts/terrain-canopy.py` with NumPy, SciPy and Pillow.

The visual layer stores 1,921² height samples at 7.8125 m and a 961² material field with wetness, cavity and runoff/deposition. The alpha channel is populated at runtime by a horizon sweep over the detailed elevations. Seven mesh levels use 1.95–125 m spacing and a shared displacement shader for color and near-field shadows. `node scripts/terrain-review.mjs surface --surface` captures ground, overhead, cliff and race views for every circuit.

Use `npx tsx scripts/terrain-clearance.ts` for an independent pass over the visual heightfield and object placements. It uses 4 m route spacing, offsets for both wings, and 180 rim samples per gate. The browser review records 1080p gameplay clips, timed GPU queries, CPU submission costs and per-view counts. The isolation runs are comparative measurements with the same camera. They include other render passes and cannot be added together.

## Visual reference notes

The [Swiss Alpine Club panorama](https://www.sac-cas.ch/en/huts-and-tours/sac-route-portal/rautispitz-1477/ski-touring/) and [Jannu East photography](https://www.lemonde.fr/sport/article/2025/12/27/ensemble-ils-font-des-etincelles-nicolas-jean-et-benjamin-vedrines-le-duo-d-alpinistes-qui-a-conquis-la-face-nord-du-jannu-est-dans-l-himalaya_6659530_3242.html) informed the Alpine and Himalaya snowlines. The [Svalbard fjord](https://www.visitnorway.no/listings/fjordsafari-til-nordenskioldbreen-svalbard-adventures/199731/) guided dark rock streaks and exposed ice.

The [Arizona sandstone buttes](https://www.getyourguide.es/las-vegas-l58/grupo-reducido-de-4-dias-en-el-gran-canon-y-el-canon-del-antilope-desde-los-angeles-t762153/) and [Namib aerial photographs](https://www.edwardburtynsky.com/projects/photographs/african-studies) informed the contrast between eroded strata and open sand. [Iceland’s lava fields](https://adventures.is/iceland/day-tours/helicopter-tours/helicopter-tour-over-volcano-eruption/) guided charcoal basalt and mineral weathering.

The [Scottish rainforest](https://savingscotlandsrainforest.org.uk/projects), [Solomon Islands lagoon](https://www.airbnb.com/rooms/5050622) and [Atlantic cliffs](https://www.thecuriousadventurers.com/blog/the-wild-atlantic-way) informed canopy density, beach transitions and coastal vegetation. The [Tokyo Bay waterfront](https://tokyotokyo.jp/ja/sustainable/article7/) informed the pavement, trees and park strips. These images are references only.

## Limits

The renderer uses local projections and a horizon sweep for shadows. Close inspection can reveal foliage cards and repeated strata. Outcrops and plants are visual scenery. The collision model uses the original survey. Full cascaded shadows, GPU block compression and continuous texture streaming are absent.
