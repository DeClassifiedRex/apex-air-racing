# What player words mean in APEX

Values were read from the code on 2026-12-31. Read the code again before relying on one.

## "It feels slow" / "no sense of speed"
Speed is judged from what moves past the eye, not from the number on the HUD.
- Field of view: `FlightWorld.frameStep` in `src/scene.ts`. Base 54 (chase) or 66 (cockpit),
  up to +13 from speed (105 to 285 m/s), +8 on boost, eased at 3.8/s.
- Things near the path to fly past: course `clearance` (175 to 270 m) in `src/data.ts`,
  vegetation and landmarks in `src/landscape.ts` and `src/landmarks.ts`.
- Radial blur: `src/finish.ts`.
- Sound: one engine tone, pitch 45 to 95 Hz by speed (`src/main.ts`, `frame`). No wind noise.
- Try these before top speed, which affects balance tests and server limits.

## "Like a boat" / "it slides" / "drifts" / "won't turn"
The nose turns but the jet keeps travelling the old way. In `Aircraft.step` (`src/physics.ts`),
stability assist cancels spare lift and only a weak slip damping (0.75) brings the flight path
round to the nose. Measure the angle between the nose and the velocity during a banked pull by
stepping `Aircraft` in a short script. Screenshots do not show it.

## "Floaty" / "sluggish" / "doesn't respond"
- `Aircraft.step` in `src/physics.ts`: turn rates ease at 4/s; pitch 0.48, roll 1.25, yaw 0.38,
  scaled by agility and airspeed.
- Keyboard input is all or nothing (`getInput` in `src/main.ts`), so easing is the only ramp.
- The chase camera eases at 6/s and can make a responsive jet look late. Separate the two:
  compare nose direction, travel direction and camera direction to see which one lags.
- Measure the time from key press to visible change.

## "Twitchy" / "hard to control" / "I keep crashing"
The same levers in the other direction, plus stability assist in `Aircraft.step` (slip damping,
roll levelling) and the gate radius in `crossedGate` (150 m).

## "Boost is boring"
Boost multiplies acceleration by 1.65 and top speed by 1.3, widens FOV by 8, raises engine pitch
by 30 Hz and adds heat haze. There is no onset moment: no kick, no burst of sound, no shake.

## "Crashing / hitting the ground feels like nothing"
Contact calls `spawn()` at once and shows a toast (`src/scene.ts`, `onCrash` in `src/main.ts`).
Missing: impact flash, sound, a short beat before respawn. Online, the server validates the
respawn point, so keep the server's timing rules.

## "Checkpoints aren't satisfying"
`onGate` only shows the word CHECKPOINT. No sound, no gate reaction, no split time.

## "Sound is weak" / "no atmosphere"
A single sawtooth oscillator through a low-pass filter, off until the player turns it on
(`soundInit` in `src/main.ts`). Wind, boost, gate, crash and warning sounds do not exist.

## "Looks fake" / "boring scenery"
Ask which of these, or screenshot and judge: aircraft (`src/jet.ts`, `src/aircraft-skin.ts`),
ground (`src/landscape.ts`, `scripts/bake.ts`), water (`src/ocean.ts`), sky and light
(`src/atmosphere.ts`, `src/environment.ts`), final image (`src/finish.ts`).

## "Lag" / "stutter"
Measure first with `npm run playtest -- --quality high`. Quality tiers are in `setQuality`
(pixel ratio and cloud steps). History is in `test-results/performance.md` when present.

## "The AI is dumb / too easy / too hard"
Rivals slide along the route spline at a fixed 174 to 186 m/s with a side offset
(`startRace` and `frameStep` in `src/scene.ts`). They have no physics, do not boost, do not
react to the player and cannot crash.

## "Races are boring" / "there is nothing to do"
The only decision today is when to boost. Candidates: slipstream, risk rewards for low flying,
shortcuts, ghost of your best lap, split times. These change the game, so agree the direction
with Abhiram first. Online versions need server rules.

## "Menus / HUD look bad or confuse"
`src/main.ts` and `src/styles.css`. Use the `impeccable` skill.

## "Friends can't join"
Public multiplayer needs the Vercel and Redis setup in `DEPLOYMENT.md`.

## "Make it work with a controller / on a phone"
Neither gamepad nor touch input exists. `getInput` in `src/main.ts` is the place to add them.
