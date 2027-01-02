# APEX — Air Racing

A desktop browser air-racing game: TypeScript, Three.js r180 (no React, no game engine),
custom flight physics and GLSL, Vite, a Vercel room API with Upstash Redis.

## Who you work for

Abhiram has the game ideas and describes them in everyday language. They are not an experienced
developer and should not have to be. You own the engineering: translate their idea, make the
technical choices, and prove the result by showing what a player gets.

## Skills are required

Load the matching skill **before** you read further code or edit. Use every one that fits.

| When | Skill |
| --- | --- |
| A request about how the game looks, sounds, feels, plays or behaves, in plain language | `game-brief` (always first) |
| Any change a player can see, hear or feel, before calling it done | `apex-playtest` |
| Something broken, failing, slow or stuttering | `diagnosing-bugs` |
| Flight rules, physics, scoring, room logic | `tdd` |
| Unsure how something should feel or look | `prototype` |
| Menus, HUD, any HTML or CSS | `impeccable` |
| Shaders, post effects, lighting, audio, frame time in Three.js | the matching `threejs-*` skill |
| Splitting or reshaping modules (`scene.ts`, `main.ts`) | `codebase-design` |
| A question that needs sources outside the repository | `research` |
| Polish pass or "is this finished?" | `game-detail-bar` |
| Editing this file or a skill | `writing-for-agents` |

Typed by Abhiram only: `/grill-me`, `/wait-what`, `/teach`, `/cinetic-studio` (trailers).

In your final report, name the skills you used.

## Working with third-party skills

- They assume a developer. When one says to ask the user a technical question (test seams,
  architecture, tools), decide it yourself and say what you chose. Ask only about what the
  player should experience, or before something hard to undo.
- The `threejs-*` skills target r188. This game has r180: confirm an API in
  `node_modules/three/src` or `node_modules/three/examples/jsm` before using it.
- `impeccable`: the product description is `PRODUCT.md`. Do not run its `init`.
- This game's sound is generated in code. Keep it that way unless Abhiram asks for audio files,
  whatever a skill says.
- Add an asset only if its licence allows redistribution; record author, source and licence
  beside it.

## Commands

| Command | Use |
| --- | --- |
| `npm ci` | First, if `node_modules` is missing |
| `npm run dev` | Play locally; rooms work without secrets |
| `npm test` | Flight, circuits, rooms, lighting |
| `npm run build` | Type check and production bundle |
| `npm run playtest` | Screenshots, errors and frame times from the running game |
| `npm run validate:world` / `validate:flight` | Circuit clearance / assisted laps (rewrites `src/lap-times.json`) |
| `npm run bake` | Rebuild terrain after changing routes or terrain |

## Rules that must stay true

- Aircraft: 28 stat points each; no airframe equal or better than another in all four.
- Circuits keep twenty ordered gates.
- The server decides settings, readiness and lap progress. Never trust client claims or
  expose session tokens.
- No secrets in the client, in commits or with a `VITE_` prefix.
- Abhiram has approved production releases for requested game changes. Start the Vercel
  production deployment as soon as the game update is ready, unless he asks to hold it.
  Deploy the exact tested commit and verify it at https://apex-air-racing.vercel.app.
  Get separate approval for changes to Vercel or Redis settings.

## Done means

1. `npm test` and `npm run build` pass.
2. For anything visible or audible: `npm run playtest`, and you looked at the screenshots.
3. You made the smallest change that delivers the request, and listed any other improvement as
   a suggestion instead of doing it.
4. The report is in plain language: what they will notice, how to try it, what you assumed,
   and what you did not test.

Work on a branch and open a pull request; do not push to `main`.

The source map is at the end of the README's verification section.
