# APEX — Air Racing

A playable desktop browser air-racing game built with TypeScript, Three.js and Vite, with a Vercel room API and an Upstash Redis adapter.

A production build has been deployed to https://apex-air-racing.vercel.app.
Vercel Authentication and the Redis connection still need setup before public
multiplayer is available. See [DEPLOYMENT.md](DEPLOYMENT.md) for the current status.

## Play locally

Requires Node.js 22+ and a desktop browser with WebGL 2 and hardware acceleration.

```sh
npm install
npm run dev
```

Open the URL printed by Vite. **Quick Flight** starts a practice race. **Create a Room** and **Join a Room** work between browsers on the same development server, using an in-memory room store. Invite links include the room code.

Use **World Circuits → Race Options** to choose a map, 1–10 laps, 0–7 AI rivals, weather, time of day, stability assistance and terrain collisions. Online hosts can configure room capacity from 2–8 players; AI rivals are exclusive to practice. Preferences control graphics quality, clouds, speed blur and engine audio. Aircraft, callsign, preferences and local best times persist on the device.

## Controls

| Key | Action |
| --- | --- |
| W / S | Pitch down / pull up |
| A / D | Roll left / right |
| Q / E | Yaw left / right |
| Up / Down | Increase / decrease throttle |
| Shift | Hold for stamina-powered boost |
| Space | Airbrake |
| R | Respawn at last checkpoint; three-second cooldown |
| C | Chase / cockpit viewpoint |
| M | Toggle mouse steering |
| Escape | Pause practice / open online race menu |

Bank to turn when stability assistance is enabled. Follow the green checkpoint rings **in order and in the forward direction**. The bar recharges while not boosting; exhausting it requires recovery to 22% before boosting again. Respawning preserves at most 45% boost and costs position. Online races continue while the menu is open. The interface adapts to narrower screens, but flight currently requires keyboard or mouse input; there are no touch flight controls.

## Deploy on Vercel

The frontend and room API deploy together. The workspace is linked to the
dedicated `apex-air-racing` Vercel project; credentials are not stored in this
repository. The steps below also support deploying another copy.

1. Import this repository in Vercel, or run `npx vercel login` followed by `npm run deploy` from this directory.
2. Select **Vite**, build command **`npm run build`**, output directory **`dist`**. The committed `vercel.json` already declares these settings and the API function.
3. Add an **Upstash Redis** database through the Vercel Marketplace. Use a nearby region to reduce room latency.
4. Make these **server-only** environment variables available to your deployment:

   ```text
   UPSTASH_REDIS_REST_URL
   UPSTASH_REDIS_REST_TOKEN
   ```

   `KV_REST_API_URL` and `KV_REST_API_TOKEN` are also accepted for integrations that use those names. Never prefix these secrets with `VITE_`, include them in client code, or commit them. See `.env.example`.

5. Redeploy after adding variables. Create a room on the deployed URL, open its invite link in a second browser, ready the guest, and start the race.

Practice works without Redis. Production room creation returns a descriptive 503 if Redis is missing: it never silently falls back to isolated function memory. `npm run preview` serves the static production build for visual checks; use `npm run dev` or a Vercel deployment for the room API.

Deployment references: [Vercel Redis integration](https://vercel.com/docs/redis), [Vercel Vite projects](https://vercel.com/docs/frameworks/frontend/vite).

## Aircraft balance

Speeds and dynamics are **race tuned**, rather than replicas of classified or published military performance. Every aircraft has the same 28-point budget and a tradeoff between speed, handling, acceleration and boost reserve. No airframe is equal or superior to another in all four stats. Tests enforce both constraints.

| Aircraft | Speed | Handling | Acceleration | Boost |
| --- | ---: | ---: | ---: | ---: |
| F/A-18C Hornet | 6 | 8 | 7 | 7 |
| MiG-29 Fulcrum | 7 | 7 | 8 | 6 |
| F-20 Tigershark | 7 | 8 | 8 | 5 |
| F-16 Falcon | 7 | 8 | 7 | 6 |
| F-22 Raptor | 8 | 7 | 6 | 7 |
| Su-27 Flanker | 7 | 6 | 6 | 9 |
| Eurofighter Typhoon | 6 | 9 | 7 | 6 |
| Dassault Rafale | 6 | 8 | 8 | 6 |
| F-15 Eagle | 9 | 5 | 7 | 7 |
| JAS 39 Gripen | 5 | 9 | 8 | 6 |
| F-35 Lightning | 7 | 6 | 7 | 8 |
| Su-47 Berkut | 6 | 9 | 6 | 7 |
| Mirage 2000 | 8 | 6 | 9 | 5 |

Top-speed targets span 210–234 m/s before the soft limiter, handling scales angular authority, acceleration scales thrust, and reserves provide 6.1–8.0 seconds of continuous boost. Boost increases the speed target by 30% with the same multiplier on every aircraft. All aircraft share regeneration, gravity, atmosphere and aerodynamic coefficients. Equal budgets and non-dominance are a starting balance guarantee; competitive lap-time parity still needs human playtesting across the different circuits.

## Ten circuits

Alpine Run, Redline Canyon, Pacific Break, Polar Drift, Ember Circuit, Dolomite Dash, Fjord Runner, Dune Runner, Jade Horizon and Midnight Sun each have a distinct seed, route, scale, altitude profile and biome palette. Every course has twenty ordered gates, a closed spline and terrain clearance verified by automated tests. These are stylized fictional courses inspired by their named regions, not surveyed geographical reproductions.

## Rendering and simulation

Choose Day, Afternoon, Evening or Night in Race Options. Each preset controls the light direction, sky, water reflections and terrain shadows. Night uses moonlight and stars. Dynamic field of view is enabled by default and can be disabled in Preferences. Speed adds up to 13 degrees and boost adds another 8 degrees.

The MiG-29 uses the FlightGear airframe described in [the model credits](public/aircraft/NOTICE.txt). The other aircraft use original, type-specific geometry.

- Six-octave fractal and ridged noise, domain warping, seven material-conserving thermal erosion passes, carved race valleys, altitude-dependent terrain colors and snow.
- Physically based metallic/roughness materials, glass-like canopies, a generated environment map and procedural geometry. Jets are recognizable stylized airframes, not licensed CAD models.
- Animated multi-frequency wave displacement, Fresnel water and sun highlights.
- A procedural atmosphere with approximate Rayleigh and Mie phase functions, distance fog and a sun disc.
- Volumetric cloud density sampled by a raymarch through a world-space altitude slab, with approximate sunlight occlusion. Quality changes sample count and render resolution.
- Speed-dependent radial motion blur, vignette and ACES output tone mapping. This is an economical speed effect, not per-object velocity-buffer motion blur.
- Body-axis quaternion attitude, angular response, altitude-dependent density, dynamic-pressure lift and drag, induced drag, gravity, stall loss and wind-relative velocity. Stability augmentation adds trim, slip damping, roll leveling and coordinated rudder. The model is physically inspired and tuned for racing; it is not an engineering-grade six-degree-of-freedom aircraft simulator.
- Procedural engine audio uses an oscillator and filter. No music or remote image assets are required. The only third-party model is the bundled MiG-29. Optional Google Fonts load with local fallback fonts.

## Multiplayer architecture and limits

Clients simulate flight and exchange position/orientation snapshots at roughly 5 Hz over HTTPS. Remote aircraft use interpolation and bounded extrapolation. Lobby presence polls at 1 Hz. A shared server timestamp synchronizes the starting countdown. Out-of-order responses are ignored using room revisions. Heartbeats continue independently of rendering.

Redis stores rooms for two hours from their last update. A Lua compare-and-set transaction retries concurrent changes to avoid lost joins or race state. Per-pilot random session tokens authorize mutations and never appear in public pilot lists. Host migration follows departures or 35-second presence expiry. The server owns settings, readiness, race start and checkpoint/lap progression, rejects malformed packets and large unexplained teleports, and validates respawns near the last authoritative checkpoint. Hosts can open a rematch.

This is a casual private-room implementation. It does **not** provide a fully authoritative flight server, ranked anti-cheat, account matchmaking, player-to-player collisions, reconnect persistence after a full reload, or distributed abuse throttling. Aircraft never carry weapons. Rooms have at most eight human pilots. Frequent snapshots consume Vercel requests and Redis commands; monitor provider quotas before opening the game to a large public audience. Deployed Redis behavior and internet latency require verification against the actual configured service.

## Verification

```sh
npm test
npm run build
```

Tests cover all 13 aircraft and 10 courses, aerodynamic stability, boost/airbrake behavior, stall/gravity, directional gate detection, credential privacy, permissions, concurrent capacity enforcement, host migration, invalid packets, teleport rejection, and missing production storage. A two-tab local browser smoke test verified room creation, invite joining, readiness, synchronized start, remote pilot presence and clean exit.

Source layout: `src/data.ts` (balance/maps), `src/physics.ts` (flight), `src/terrain.ts` (terrain/routes), `src/jet.ts` (models), `src/scene.ts` (render/race), `src/main.ts` (interface), `src/network.ts` (client), `server/rooms.ts` (room service), `api/room.ts` (Vercel endpoint).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, checks and project rules, and
[SECURITY.md](SECURITY.md) for reporting vulnerabilities.

## License

No license has been chosen for this project yet. The MiG-29 model in
`public/aircraft` is by its FlightGear authors under GNU GPL version 2; see
[the notice](public/aircraft/NOTICE.txt).
