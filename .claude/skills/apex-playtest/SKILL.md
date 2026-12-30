---
name: apex-playtest
description: Runs APEX in a real browser and captures screenshots, console errors and frame times. Use after any change a player can see, hear or feel, before saying it works, and to measure the current game before changing it.
---

# APEX playtest

Passing tests show the rules hold. Only the running game shows what the player gets.

```sh
npm run playtest
npm run playtest -- --map canyon --jet eagle --quality high --seconds 12
```

The script starts its own Vite server, opens Chrome or Edge without a window (`--headed` shows
it), starts a practice race with three rivals, holds boost, banks, switches to the cockpit, and
writes `test-results/playtest/`: five screenshots and `report.json`.

## How to use the result

1. Run it **before** the change and copy the folder to `test-results/playtest-before/`.
2. Run it after, with the same options.
3. **Open the screenshots and look at them.** Compare against the "Player experience" line of
   the brief. A clean run with a wrong picture is a failed change.
4. Check `errors` is empty. Compare `frameMs.median` and `p95` with the run before. A software
   renderer (a `gpu` value naming SwiftShader, usual in cloud sessions) makes frame times
   meaningless; say that performance was not measured.

## What it cannot check

It cannot hear sound, judge whether flying feels good, show handling problems such as sliding
(step `Aircraft` from `src/physics.ts` in a script and measure), or fly a full lap (use
`npm run validate:flight`, which rewrites `src/lap-times.json`). For anything about feel, end your report with what
Abhiram should try and what to tell you: "too much", "not enough" or "not what I meant".

For a situation the script does not reach (a crash, the menus, a room), copy it to a temporary
file and change the key presses, or drive the built-in browser.
