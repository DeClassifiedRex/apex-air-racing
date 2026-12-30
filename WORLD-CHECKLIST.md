# APEX world overhaul

- [x] Audit Three.js, WebGL2, Vite, maps, physics, room protocol, camera, HUD, audio, aircraft, sky, post-processing, storage and assets. The old path generator and thumbnail share one radial formula. Terrain and its erosion run on every load. Shadow and reflection probes rebake on lighting changes.
- [x] Capture baseline views, settings, load and frame timings.
- [x] Author and compare 10 paths, all 45 pairs, gate and spawn checks.
- [x] Bake terrain, hydraulic and talus erosion, drainage, collision, LOD and masks.
- [x] Validate clearance and flight feasibility.
- [x] Inspect terrain, materials, scenery and aircraft shading.
- [x] Unify solar and lunar lighting, shadows, sky, reflections and clock settings.
- [x] Inspect water, shoreline, wake, clouds, atmospheric shafts and post-processing.
- [x] Capture actual previews and route/elevation sheets.
- [x] Measure, optimize, repeat captures, test and document limitations.

Scope locks include aircraft handling, input, camera, scoring, game modes and audio. Keep the original 20 gate progression on client and server.

Baseline at 1080p high in Brave, 120 timed frames after warmup. Median GPU 5.75 ms, CPU 2.8 ms, 194 calls, 566004 triangles. The baseline had a large scheduling stall. Screenshots in test-results/before-*.jpg. Routes use closed uniform cubic B-splines. Offline bake runs with node --import tsx scripts/bake.ts.

Baked all 10 fields at 481² with 1,000,000 droplets each. scripts/validate.ts checks all 45 shape pairs and 200 gate rims, all eight spawn slots, dense wing clearance, slope and turns. Minimum gate margin 26 m, minimum sampled radius 415 m. Updated the mountain route after examining the first plot. Initial cloud tests exposed a false horizon cutout and the water test showed square spray. Corrected both. The 1080p per-pass benchmark identified output conversion as expensive, so ACES and sRGB conversion now run in FinishPass. Check device timings, preview assets and controls before closing.

Final verification
- Production build and 21 tests passed. All 10 assisted Hornet laps completed, 200 gates crossed. The route checks include eight slots per grid and all pair rotations, reflections and reversals. Collision sampling uses the same triangle split as the baked surface.
- Verified the UI presets, Random, minute steps, 23:59, 120× persistence on reload, reset and a six-plane midnight practice start. The solar continuity test covers a full day. Captured the five-preset matrix, water and cloud sequences, and offline shutter sample.
- Evidence in test-results/world-review.zip. Rendered previews and the 10 baked height fields are in public/world. The map comparison, clock and interaction scripts use npm run review.
- Performance target still open. The final browser mean was 29.02 FPS at 1080p high, and median GPU time was 6.34 ms. The GPU identity is masked. Neither a stable 60 FPS result nor a long-duration multiplayer memory soak has been established. See test-results/performance.md.
- Limitations include grouped rendering timings, a single local aircraft wake, simplified city and coastal assets, approximate cloud reflections, limited terrain shadow resolution, and no temporal cloud history. The offline shutter samples a deterministic spline segment. No production deployment was requested for this revision.


